// PUT /api/devices/:id/area: cambia el área asignada del equipo (la de su
// responsable). Solo el admin ("inventario:editar"); cada cambio queda en
// la auditoría.
import { NextResponse } from "next/server";
import { z } from "zod";
import { obtenerSesion } from "@/lib/auth/session";
import { tienePermiso } from "@/lib/auth/rbac";
import { cambiarAreaEquipo } from "@/lib/cambiar-area";
import { registrarAuditoria } from "@/lib/audit";

const inputSchema = z.object({
  area: z.string().trim().min(1).max(255),
});

// IP del cliente: la última entrada de x-forwarded-for (la agrega el proxy
// de Azure; las anteriores las puede inventar el cliente).
function ipCliente(req: Request) {
  const ultima = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  if (!ultima) return undefined;
  return /^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ultima) ? ultima.replace(/:\d+$/, "") : ultima;
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  // Protección real: aunque se llame a mano, sin permiso no cambia nada.
  const user = await obtenerSesion();
  if (!user || !tienePermiso(user.role, "inventario:editar")) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { id } = await params;
  const equipoId = Number(id);
  const parsed = inputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !Number.isInteger(equipoId) || equipoId <= 0) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }

  let resultado;
  try {
    resultado = await cambiarAreaEquipo(equipoId, parsed.data.area);
  } catch (err) {
    console.error("[area] no se pudo cambiar el área:", err);
    return NextResponse.json({ error: "No se pudo cambiar el área" }, { status: 500 });
  }

  if ("error" in resultado) {
    const error =
      resultado.error === "sin-responsable" ? "El equipo no tiene responsable" : "El área no existe";
    return NextResponse.json({ error }, { status: 400 });
  }

  const { equipo, persona, anterior, nueva } = resultado;
  await registrarAuditoria({
    user,
    action: "cambiar_area",
    detalle: `${equipo} · ${persona} · ${anterior ?? "Sin área"} → ${nueva}`,
    ip: ipCliente(req),
  });

  return NextResponse.json({ ok: true });
}
