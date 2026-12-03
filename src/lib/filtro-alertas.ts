import type { Alert, EstadoAlerta } from "@/types/alert";
import { normalizar } from "@/lib/filtro-auditoria";

// Filtros de la pantalla de Alertas. Compartido entre la lista (navegador)
// y el PDF (servidor) para que ambos muestren exactamente lo mismo.

export const ESTADO_ALERTA_LABEL: Record<EstadoAlerta, string> = {
  abierta: "Abierta",
  revisada: "Revisada",
  cerrada: "Cerrada",
};

// estado = abiertas primero (como antes); recientes/antiguas = solo por fecha.
export type OrdenAlertas = "estado" | "recientes" | "antiguas";

export const ORDEN_LABEL: Record<OrdenAlertas, string> = {
  estado: "Abiertas primero",
  recientes: "Más recientes primero",
  antiguas: "Más antiguas primero",
};

export interface FiltroAlertas {
  // Busca en el hostname y en el nombre del trabajador.
  texto?: string;
  estado?: EstadoAlerta;
  // Rango en ms desde epoch sobre la fecha de inicio de la alerta. Lo calcula
  // el navegador (hora local) para que el servidor no dependa de su zona.
  desdeMs?: number;
  hastaMs?: number; // exclusivo
  orden?: OrdenAlertas;
}

export function formatearDuracion(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`;
}

export function coordenadas(a: Alert): string | null {
  return a.ubicacion ? `${a.ubicacion.lat.toFixed(4)}, ${a.ubicacion.lng.toFixed(4)}` : null;
}

// Dónde estaba el equipo cuando salió: el área en que se detectó o, si no
// cayó en ninguna área registrada, sus coordenadas.
export function dondeEstaba(a: Alert): string {
  return a.areaDetectada ?? coordenadas(a) ?? "Sin ubicación";
}

const PESO_ESTADO: Record<EstadoAlerta, number> = { abierta: 0, revisada: 1, cerrada: 2 };

// Todas las condiciones menos el estado: así los contadores de los botones
// Abiertas/Revisadas/Cerradas reflejan la búsqueda y las fechas.
export function filtrarAlertasSinEstado(alertas: Alert[], f: FiltroAlertas): Alert[] {
  const q = normalizar(f.texto?.trim() ?? "");
  const min = f.desdeMs ?? -Infinity;
  const max = f.hastaMs ?? Infinity;
  return alertas.filter((a) => {
    const t = new Date(a.fechaInicio).getTime();
    return (
      (!q || normalizar(a.hostname).includes(q) || normalizar(a.custodioNombre).includes(q)) &&
      t >= min &&
      t < max
    );
  });
}

export function ordenarAlertas(alertas: Alert[], orden: OrdenAlertas = "estado"): Alert[] {
  return [...alertas].sort((a, b) => {
    if (orden === "estado" && a.estado !== b.estado) return PESO_ESTADO[a.estado] - PESO_ESTADO[b.estado];
    return orden === "antiguas"
      ? a.fechaInicio.localeCompare(b.fechaInicio)
      : b.fechaInicio.localeCompare(a.fechaInicio);
  });
}

// Aplica todos los filtros y el orden.
export function filtrarAlertas(alertas: Alert[], f: FiltroAlertas): Alert[] {
  const filtradas = filtrarAlertasSinEstado(alertas, f).filter((a) => !f.estado || a.estado === f.estado);
  return ordenarAlertas(filtradas, f.orden);
}
