import type { Role } from "@/types/user";

// Aquí se decide qué puede hacer cada rol. Si quieres darle o quitarle algo
// a un rol, basta con cambiar su lista en PERMISOS_POR_ROL.

// Cada permiso es "sección:acción" (por ejemplo, ver o editar el inventario).
export type Permission =
  | "dashboard:ver"
  | "mapa:ver"
  | "alertas:ver"
  | "alertas:gestionar"
  | "inventario:ver"
  | "inventario:editar"
  | "reportes:ver"
  | "auditoria:ver"
  | "privacidad:gestionar";

const PERMISOS_POR_ROL: Record<Role, Permission[]> = {
  admin: [
    "dashboard:ver",
    "mapa:ver",
    "alertas:ver",
    "alertas:gestionar",
    "inventario:ver",
    "inventario:editar",
    "reportes:ver",
    "auditoria:ver",
    "privacidad:gestionar",
  ],
  supervisor: [
    "dashboard:ver",
    "mapa:ver",
    "alertas:ver",
    "alertas:gestionar",
    "inventario:ver",
    "reportes:ver",
  ],
  auditor: [
    "dashboard:ver",
    "mapa:ver",
    "alertas:ver",
    "inventario:ver",
    "reportes:ver",
    "auditoria:ver",
  ],
};

// Responde sí o no: ¿este rol puede hacer esto?
export function tienePermiso(role: Role, permiso: Permission): boolean {
  return PERMISOS_POR_ROL[role]?.includes(permiso) ?? false;
}

export function permisosDe(role: Role): Permission[] {
  return PERMISOS_POR_ROL[role] ?? [];
}
