import { NextResponse } from "next/server";
import { respuestaErrorReporte } from "@/lib/error-reporte";
import { obtenerSesion } from "@/lib/auth/session";
import { tienePermiso } from "@/lib/auth/rbac";
import { listarAlertas } from "@/lib/alerts";
import { registrarAuditoria } from "@/lib/audit";
import {
  dondeEstaba,
  ESTADO_ALERTA_LABEL,
  filtrarAlertas,
  formatearDuracion,
  ORDEN_LABEL,
  type OrdenAlertas,
} from "@/lib/filtro-alertas";
import { fechaHora, generarPdfTabla } from "@/lib/pdf-tabla";
import type { Alert, EstadoAlerta } from "@/types/alert";

function numero(valor: string | null): number | undefined {
  const n = Number(valor);
  return valor && Number.isFinite(n) ? n : undefined;
}

// "29-11-2026 17:03": formato corto de 24 h para que la fecha quepa entera.
function fechaCorta(fecha: string) {
  return new Date(fecha).toLocaleString("es-CL", {
    timeZone: "America/Santiago",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).replace(",", "");
}

const COLOR_ESTADO: Record<EstadoAlerta, string> = {
  abierta: "#dc2626",
  revisada: "#d97706",
  cerrada: "#64748b",
};

// GET /api/reportes/alertas-pdf?texto=&estado=&desdeMs=&hastaMs=&orden=
// Mismos filtros que la pantalla de Alertas. Sin filtros: todas las
// alertas registradas, abiertas y cerradas.
async function generar(req: Request) {
  const user = await obtenerSesion();
  if (!user || !tienePermiso(user.role, "alertas:ver")) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const q = new URL(req.url).searchParams;
  const texto = q.get("texto")?.trim() || undefined;
  const estadoParam = q.get("estado");
  const estado = estadoParam && estadoParam in ESTADO_ALERTA_LABEL ? (estadoParam as EstadoAlerta) : undefined;
  const desdeMs = numero(q.get("desdeMs"));
  const hastaMs = numero(q.get("hastaMs"));
  const ordenParam = q.get("orden");
  const orden = ordenParam && ordenParam in ORDEN_LABEL ? (ordenParam as OrdenAlertas) : "estado";

  const alertas = filtrarAlertas(await listarAlertas(), { texto, estado, desdeMs, hastaMs, orden });

  const filtros = [
    texto && `Equipo o trabajador: "${texto}"`,
    estado && `Estado: ${ESTADO_ALERTA_LABEL[estado]}`,
    desdeMs !== undefined && `Desde: ${fechaHora(new Date(desdeMs))}`,
    // hastaMs es exclusivo (inicio del día siguiente): se muestra el último ms incluido.
    hastaMs !== undefined && `Hasta: ${fechaHora(new Date(hastaMs - 1))}`,
  ].filter(Boolean) as string[];

  const contar = (e: EstadoAlerta) => alertas.filter((a) => a.estado === e).length;
  const generadoEn = new Date();
  const pdf = await generarPdfTabla<Alert>({
    titulo: "Reporte de alertas",
    subtitulo: `GeoFlota · Salidas de equipos de su área asignada · Orden: ${ORDEN_LABEL[orden]}`,
    generadoPor: `${user.nombre} (${user.email})`,
    generadoEn,
    filtros,
    textoSinFiltros: "ninguno (todas las alertas registradas)",
    resumen: [
      { etiqueta: "Alertas", valor: alertas.length, color: "#1e40af" },
      { etiqueta: "Abiertas", valor: contar("abierta"), color: COLOR_ESTADO.abierta },
      { etiqueta: "Revisadas", valor: contar("revisada"), color: COLOR_ESTADO.revisada },
      { etiqueta: "Cerradas", valor: contar("cerrada"), color: COLOR_ESTADO.cerrada },
    ],
    columnas: [
      { titulo: "Inicio", ancho: 85, valor: (a) => fechaCorta(a.fechaInicio) },
      { titulo: "Equipo", ancho: 105, valor: (a) => a.hostname, negrita: true },
      { titulo: "Trabajador", ancho: 110, valor: (a) => a.custodioNombre },
      { titulo: "Área asignada", ancho: 120, valor: (a) => a.area ?? "—" },
      { titulo: "Dónde estaba", ancho: 155, valor: dondeEstaba },
      {
        titulo: "Estado",
        ancho: 55,
        valor: (a) => ESTADO_ALERTA_LABEL[a.estado],
        color: (a) => COLOR_ESTADO[a.estado],
      },
      { titulo: "Cierre", ancho: 85, valor: (a) => (a.fechaCierre ? fechaCorta(a.fechaCierre) : "—") },
      { titulo: "Duración", ancho: 55, valor: (a) => formatearDuracion(a.duracionMinutos) },
    ],
    filas: alertas,
    textoVacio: "Ninguna alerta coincide con los filtros.",
  });

  await registrarAuditoria({
    user,
    action: "exportar_pdf_alertas",
    detalle: `${alertas.length} alertas${filtros.length ? ` · ${filtros.join(" · ")}` : ""}`,
  });

  const fecha = generadoEn.toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="alertas_${fecha}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(req: Request) {
  try {
    return await generar(req);
  } catch (err) {
    return respuestaErrorReporte("el PDF de alertas", err);
  }
}
