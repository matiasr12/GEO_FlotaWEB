// POST /api/privacidad/solicitudes/:id/eliminar-equipos
// Solicitud de cancelación: borra del sistema los equipos elegidos (con sus
// lecturas, alertas e historial) y deja constancia en la bitácora de la
// solicitud y en auditoría.
import { NextResponse } from "next/server";
import { z } from "zod";
import { obtenerSesion } from "@/lib/auth/session";
import { tienePermiso } from "@/lib/auth/rbac";
import {
  agregarNota,
  esIdSolicitudValido,
  listarNotas,
  obtenerSolicitud,
} from "@/lib/data-subject-requests";
import { eliminarEquipos } from "@/lib/devices";
import { registrarAuditoria } from "@/lib/audit";

const bodySchema = z.object({
  equipoIds: z.array(z.string().min(1).max(100)).min(1).max(50),
});

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const user = await obtenerSesion();
  if (!user || !tienePermiso(user.role, "privacidad:gestionar")) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { id } = await params;
  if (!esIdSolicitudValido(id)) {
    return NextResponse.json({ error: "Id de solicitud inválido" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Elige al menos un equipo" }, { status: 400 });
  }

  const solicitud = await obtenerSolicitud(id);
  if (!solicitud) {
    return NextResponse.json({ error: "La solicitud no existe" }, { status: 404 });
  }
  if (solicitud.tipoSolicitud !== "cancelacion") {
    return NextResponse.json(
      { error: "Solo una solicitud de cancelación permite eliminar equipos" },
      { status: 400 }
    );
  }
  if (solicitud.estado === "rechazada") {
    return NextResponse.json({ error: "La solicitud está rechazada" }, { status: 400 });
  }

  let resultado;
  try {
    resultado = await eliminarEquipos([...new Set(parsed.data.equipoIds)]);
  } catch (err) {
    console.error("[privacidad] no se pudieron eliminar los equipos:", err);
    const motivo = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: `No se eliminó nada. Motivo: ${motivo}` }, { status: 500 });
  }

  if (resultado.hostnames.length === 0) {
    return NextResponse.json({ error: "Esos equipos ya no existen" }, { status: 404 });
  }

  const personas =
    resultado.personasEliminadas > 0
      ? ` También se borró su registro de personal (${resultado.personasEliminadas}).`
      : "";
  await agregarNota(id, user, {
    tipo: "comentario",
    comentario:
      `Equipos eliminados del sistema con sus lecturas de ubicación y alertas: ` +
      `${resultado.hostnames.join(", ")}.${personas}`,
  });
  await registrarAuditoria({
    user,
    action: "eliminar_equipo",
    detalle: `${resultado.hostnames.join(", ")} · cancelación solicitada por ${solicitud.solicitanteNombre}`,
  });

  return NextResponse.json({
    eliminados: resultado.hostnames,
    personasEliminadas: resultado.personasEliminadas,
    notas: await listarNotas(id),
  });
}
