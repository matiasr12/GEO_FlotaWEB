// Cambia el área asignada de un equipo. El área es de la PERSONA
// responsable (Equipos.PersonalId -> Personal.AreaId), la misma que usa el
// backend para la geocerca y las alertas.
import "server-only";
import { dbDisponible, getPool, sql } from "@/lib/db";

export type ResultadoCambioArea =
  | { equipo: string; persona: string; anterior: string | null; nueva: string }
  | { error: "sin-responsable" | "area-no-existe" };

export async function cambiarAreaEquipo(
  equipoId: number,
  areaNueva: string
): Promise<ResultadoCambioArea> {
  if (!dbDisponible()) {
    throw new Error("Cambiar el área requiere la base de datos (AZURE_SQL_*).");
  }

  const pool = await getPool();
  // Una sola consulta parametrizada: lee los datos, busca el área nueva y,
  // solo si existen la persona y el área, actualiza.
  const result = await pool
    .request()
    .input("equipoId", sql.Int, equipoId)
    .input("areaNueva", sql.NVarChar(255), areaNueva).query(`
      DECLARE @personalId INT, @equipo NVARCHAR(255), @persona NVARCHAR(512),
              @anterior NVARCHAR(255), @areaId INT, @nueva NVARCHAR(255);

      SELECT @personalId = p.Id,
             @equipo     = COALESCE(NULLIF(e.ComputerName, ''), e.CodigoActivo),
             @persona    = LTRIM(RTRIM(CONCAT(p.Nombre, ' ', p.Apellido))),
             @anterior   = a.Nombre
      FROM dbo.Equipos e
      LEFT JOIN dbo.Personal p ON p.Id = e.PersonalId
      LEFT JOIN dbo.Areas a    ON a.Id = p.AreaId
      WHERE e.Id = @equipoId;

      SELECT TOP 1 @areaId = Id, @nueva = Nombre
      FROM dbo.Areas
      WHERE Nombre = @areaNueva
      ORDER BY Id;

      IF @personalId IS NOT NULL AND @areaId IS NOT NULL
        UPDATE dbo.Personal SET AreaId = @areaId WHERE Id = @personalId;

      SELECT @personalId AS PersonalId, @equipo AS Equipo, @persona AS Persona,
             @anterior AS Anterior, @areaId AS AreaId, @nueva AS Nueva;
    `);

  const r = result.recordset[0];
  if (!r?.PersonalId) return { error: "sin-responsable" };
  if (!r.AreaId) return { error: "area-no-existe" };
  return {
    equipo: r.Equipo ?? `Equipo ${equipoId}`,
    persona: r.Persona || "Sin nombre",
    anterior: r.Anterior ?? null,
    nueva: r.Nueva,
  };
}
