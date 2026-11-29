// GET /api/alerts/pulso: la lista corta de equipos en alerta ahora mismo.
// La consulta el panel cada ~30 s (VigilanteAlertas.tsx) para avisar
// apenas un equipo sale de su área, sin recargar la página.
// Ojo: proxy.ts NO renueva la sesión en esta ruta, para que la consulta
// automática no mantenga la sesión abierta para siempre.
import { NextResponse } from "next/server";
import { obtenerSesion } from "@/lib/auth/session";
import { listarEquipos } from "@/lib/daemon-api";

export async function GET() {
  const user = await obtenerSesion();
  if (!user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const devices = await listarEquipos();
  const enAlerta = devices.filter((d) => d.estado === "alerta");
  return NextResponse.json(
    { enAlerta, revisadoEn: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
