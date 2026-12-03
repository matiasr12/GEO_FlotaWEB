import "server-only";
import { listarEquipos } from "@/lib/daemon-api";
import { dbDisponible, getPool, sql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { actualizarMockDevice, crearMockDevice, eliminarMockDevice } from "@/lib/mock-data";
import type { Device, DeviceInput } from "@/types/device";

// TODO: cuando el backend exponga POST/PUT /api/devices para el inventario
// (hoy solo recibe lecturas de posición del daemon), reemplazar estas dos
// funciones por llamadas reales vía daemon-api.ts, igual que listarEquipos().

export { listarEquipos };

export async function crearEquipo(input: DeviceInput): Promise<Device> {
  return crearMockDevice(input);
}

export async function editarEquipo(
  id: string,
  cambios: Partial<DeviceInput>
): Promise<Device | null> {
  return actualizarMockDevice(id, cambios);
}

export interface ResultadoEliminacion {
  // Hostname de cada equipo borrado (los ids que no existían se ignoran).
  hostnames: string[];
  // Personas de dbo.Personal borradas porque ya no tenían ningún equipo.
  personasEliminadas: number;
}

// Borra equipos del sistema por una solicitud de cancelación (Ley 21.719):
// el equipo, todas sus lecturas de ubicación, sus alertas con su bitácora y
// su historial de asignaciones. Si su responsable queda sin equipos, se
// borra también de dbo.Personal. Todo en una transacción: o se borra todo
// o no se borra nada.
//
// AccionesAlerta tiene un trigger que bloquea DELETE (bitácora de solo
// inserción). Solo para este borrado legal se desactiva dentro de la misma
// transacción y se vuelve a activar antes del COMMIT; si algo falla, el
// ROLLBACK lo deja activo igual. El borrado queda registrado en AuditLog.
export async function eliminarEquipos(ids: string[]): Promise<ResultadoEliminacion> {
  if (!dbDisponible()) {
    if (!getEnv().USE_MOCK_DATA) {
      throw new Error("Eliminar equipos requiere la base de datos (AZURE_SQL_*).");
    }
    const hostnames = ids.map(eliminarMockDevice).filter((h): h is string => h !== null);
    return { hostnames, personasEliminadas: 0 };
  }

  const numeros = ids.map(Number);
  if (numeros.some((n) => !Number.isInteger(n) || n <= 0)) {
    throw new Error("Id de equipo inválido");
  }

  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  const req = () => new sql.Request(tx);

  try {
    const hostnames: string[] = [];
    const personas = new Set<number>();
    // Triggers de AccionesAlerta desactivados en esta transacción (null = aún no).
    let triggers: string[] | null = null;

    for (const id of numeros) {
      const equipo = (
        await req()
          .input("id", sql.Int, id)
          .query("SELECT ComputerName, CodigoActivo, PersonalId FROM dbo.Equipos WITH (UPDLOCK) WHERE Id = @id")
      ).recordset[0];
      if (!equipo) continue;
      hostnames.push(equipo.ComputerName || equipo.CodigoActivo || `Equipo ${id}`);
      if (equipo.PersonalId) personas.add(equipo.PersonalId);

      const { n } = (
        await req().input("id", sql.Int, id).query(`
          SELECT COUNT(*) AS n
          FROM dbo.AccionesAlerta ac
          JOIN dbo.Alertas al ON al.Id = ac.AlertaId
          WHERE al.EquipoId = @id
        `)
      ).recordset[0];

      if (n > 0 && triggers === null) {
        triggers = (
          await req().query(`
            SELECT name FROM sys.triggers
            WHERE parent_id = OBJECT_ID('dbo.AccionesAlerta') AND is_disabled = 0
          `)
        ).recordset.map((r) => r.name as string);
        for (const t of triggers) {
          await req().query(`DISABLE TRIGGER ${corchetes(t)} ON dbo.AccionesAlerta`);
        }
      }

      await req().input("id", sql.Int, id).query(`
        DELETE ac FROM dbo.AccionesAlerta ac
        JOIN dbo.Alertas al ON al.Id = ac.AlertaId
        WHERE al.EquipoId = @id;

        DELETE FROM dbo.Alertas WHERE EquipoId = @id;
        DELETE FROM dbo.DeviceRecords WHERE EquipoId = @id;

        IF OBJECT_ID('dbo.HistorialAsignaciones', 'U') IS NOT NULL
          EXEC sp_executesql N'DELETE FROM dbo.HistorialAsignaciones WHERE EquipoId = @id', N'@id INT', @id = @id;

        DELETE FROM dbo.Equipos WHERE Id = @id;
      `);
    }

    let personasEliminadas = 0;
    for (const personalId of personas) {
      const r = await req().input("pid", sql.Int, personalId).query(`
        DECLARE @enUso BIT = 0;
        IF EXISTS (SELECT 1 FROM dbo.Equipos WHERE PersonalId = @pid) SET @enUso = 1;
        IF @enUso = 0 AND OBJECT_ID('dbo.HistorialAsignaciones', 'U') IS NOT NULL
          EXEC sp_executesql
            N'IF EXISTS (SELECT 1 FROM dbo.HistorialAsignaciones WHERE PersonalId = @pid) SET @enUso = 1',
            N'@pid INT, @enUso BIT OUTPUT', @pid = @pid, @enUso = @enUso OUTPUT;
        IF @enUso = 0 DELETE FROM dbo.Personal WHERE Id = @pid;
        SELECT CASE WHEN @enUso = 0 THEN 1 ELSE 0 END AS borrada;
      `);
      personasEliminadas += r.recordset[0].borrada;
    }

    for (const t of triggers ?? []) {
      await req().query(`ENABLE TRIGGER ${corchetes(t)} ON dbo.AccionesAlerta`);
    }

    await tx.commit();
    return { hostnames, personasEliminadas };
  } catch (err) {
    await tx.rollback().catch(() => {});
    throw err;
  }
}

// Nombre de objeto SQL entre corchetes (equivale a QUOTENAME).
function corchetes(nombre: string) {
  return `[${nombre.replace(/]/g, "]]")}]`;
}
