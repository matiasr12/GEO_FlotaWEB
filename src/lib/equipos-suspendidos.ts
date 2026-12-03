// Equipos suspendidos (dados de baja): ya no se usan en la empresa, pero se
// conservan con todas sus lecturas y alertas para auditoría. Nunca se borran.
// Columnas en dbo.Equipos: ver sql/006_equipos_suspension.sql.
import "server-only";
import { dbDisponible, getPool, sql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getMockDevices } from "@/lib/mock-data";
import type { Device, Suspension } from "@/types/device";
import type { SessionUser } from "@/types/user";

// Modo de prueba (sin base): en globalThis porque Next carga páginas y rutas
// de API como módulos separados y una variable normal no se compartiría.
const g = globalThis as { __suspendidosMock?: Map<string, Suspension> };
const suspendidosMock = (g.__suspendidosMock ??= new Map());

// Suspensión de cada equipo suspendido, por id. Si la DB no responde o aún
// no se corrió sql/006, el panel sigue funcionando sin este dato.
export async function obtenerSuspendidos(): Promise<Map<string, Suspension>> {
  const suspendidos = new Map<string, Suspension>();
  if (!dbDisponible()) return new Map(suspendidosMock);

  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT Id, FechaSuspension, SuspendidoPor, MotivoSuspension
      FROM Equipos
      WHERE Suspendido = 1
    `);
    for (const r of result.recordset) {
      suspendidos.set(String(r.Id), {
        fecha: new Date(r.FechaSuspension ?? Date.now()).toISOString(),
        por: r.SuspendidoPor ?? null,
        motivo: r.MotivoSuspension ?? null,
      });
    }
  } catch (err) {
    console.error("[suspendidos] no se pudieron leer (¿falta sql/006?):", err);
  }
  return suspendidos;
}

// Marca los equipos como suspendidos en la lista que verá el panel.
export function aplicarSuspensiones(devices: Device[], suspendidos: Map<string, Suspension>): Device[] {
  if (suspendidos.size === 0) return devices;
  return devices.map((d) => {
    const suspension = suspendidos.get(d.id);
    return suspension ? { ...d, estado: "suspendido", dentroDeArea: true, suspension } : d;
  });
}

export interface ResultadoSuspension {
  suspendidos: string[]; // hostnames suspendidos ahora
  yaSuspendidos: string[]; // hostnames que ya lo estaban (no se tocan)
}

// Suspende equipos. Solo cambia su estado: no borra ninguna lectura, alerta
// ni historial. Un equipo ya suspendido conserva su fecha y motivo original.
export async function suspenderEquipos(
  ids: string[],
  user: SessionUser,
  motivo: string
): Promise<ResultadoSuspension> {
  if (!dbDisponible()) {
    if (!getEnv().USE_MOCK_DATA) {
      throw new Error("Suspender equipos requiere la base de datos (AZURE_SQL_*).");
    }
    const resultado: ResultadoSuspension = { suspendidos: [], yaSuspendidos: [] };
    for (const id of ids) {
      const d = getMockDevices().find((x) => x.id === id);
      if (!d) continue;
      if (suspendidosMock.has(id)) {
        resultado.yaSuspendidos.push(d.hostname);
        continue;
      }
      suspendidosMock.set(id, { fecha: new Date().toISOString(), por: user.email, motivo });
      resultado.suspendidos.push(d.hostname);
    }
    return resultado;
  }

  const numeros = ids.map(Number);
  if (numeros.some((n) => !Number.isInteger(n) || n <= 0)) {
    throw new Error("Id de equipo inválido");
  }

  const pool = await getPool();
  const resultado: ResultadoSuspension = { suspendidos: [], yaSuspendidos: [] };
  for (const id of numeros) {
    const r = await pool
      .request()
      .input("id", sql.Int, id)
      .input("por", sql.NVarChar, user.email)
      .input("motivo", sql.NVarChar, motivo).query(`
        DECLARE @ya BIT = (SELECT Suspendido FROM Equipos WHERE Id = @id);
        UPDATE Equipos
        SET Suspendido = 1, FechaSuspension = SYSUTCDATETIME(),
            SuspendidoPor = @por, MotivoSuspension = @motivo
        WHERE Id = @id AND Suspendido = 0;
        SELECT ComputerName, CodigoActivo, @ya AS Ya FROM Equipos WHERE Id = @id;
      `);
    const fila = r.recordset[0];
    if (!fila) continue;
    const hostname = fila.ComputerName || fila.CodigoActivo || `Equipo ${id}`;
    (fila.Ya ? resultado.yaSuspendidos : resultado.suspendidos).push(hostname);
  }
  return resultado;
}
