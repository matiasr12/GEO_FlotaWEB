// Lo que queda anotado en la auditoría: quién hizo qué y cuándo.

// Todas las acciones que se pueden registrar. Si agregas una nueva acción
// al panel, también hay que sumarla aquí.
export type AuditAction =
  | "login"
  | "logout"
  | "ver_dashboard"
  | "ver_mapa"
  | "ver_alertas"
  | "ver_inventario"
  | "crear_equipo"
  | "editar_equipo"
  | "comentar_equipo"
  | "eliminar_equipo"
  | "suspender_equipo"
  | "reconocer_alerta"
  | "comentar_alerta"
  | "solicitud_titular_datos"
  | "ver_solicitud_titular"
  | "estado_solicitud_titular"
  | "comentar_solicitud_titular"
  | "avisar_titular"
  | "exportar_pdf_equipos"
  | "exportar_pdf_auditoria"
  | "exportar_pdf_alertas"
  | "cambiar_area";

// Una fila de la auditoría. "detalle" explica sobre qué se hizo la acción.
export interface AuditLogEntry {
  id: string;
  userId: string;
  userEmail: string;
  role: string;
  action: AuditAction;
  detalle?: string;
  timestamp: string;
  ip?: string;
}
