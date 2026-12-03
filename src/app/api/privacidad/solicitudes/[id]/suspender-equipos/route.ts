// POST /api/privacidad/solicitudes/:id/suspender-equipos
// Solicitud de cancelación: suspende (da de baja) los equipos elegidos. No
// borra nada: el equipo sigue en el inventario como "Suspendido" con todas
// sus lecturas y alertas para auditoría. Queda constancia en la bitácora de
// la solicitud y en auditoría.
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
import { suspenderEquipos } from "@/lib/equipos-suspendidos";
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
      { error: "Solo una solicitud de cancelación permite suspender equipos" },
      { status: 400 }
    );
  }
  if (solicitud.estado === "rechazada") {
    return NextResponse.json({ error: "La solicitud está rechazada" }, { status: 400 });
  }

  const motivo = `Cancelación solicitada por ${solicitud.solicitanteNombre}`;
  let resultado;
  try {
    resultado = await suspenderEquipos([...new Set(parsed.data.equipoIds)], user, motivo);
  } catch (err) {
    console.error("[privacidad] no se pudieron suspender los equipos:", err);
    const texto = err instanceof Error ? err.message : String(err);
    const falta = /Suspendido/i.test(texto) ? " (falta ejecutar sql/006_equipos_suspension.sql en Azure SQL)" : "";
    return NextResponse.json({ error: `No se suspendió ningún equipo${falta}. Motivo: ${texto}` }, { status: 500 });
  }

  if (resultado.suspendidos.length === 0) {
    const error = resultado.yaSuspendidos.length
      ? `Ya estaban suspendidos: ${resultado.yaSuspendidos.join(", ")}`
      : "Esos equipos no existen";
    return NextResponse.json({ error }, { status: 409 });
  }

  await agregarNota(id, user, {
    tipo: "comentario",
    comentario:
      `Equipos suspendidos (dados de baja, se conservan para auditoría): ` +
      `${resultado.suspendidos.join(", ")}.`,
  });
  await registrarAuditoria({
    user,
    action: "suspender_equipo",
    detalle: `${resultado.suspendidos.join(", ")} · ${motivo}`,
  });

  return NextResponse.json({ ...resultado, notas: await listarNotas(id) });
}
