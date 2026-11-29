// Los tres tipos de usuario del panel. Lo que puede hacer cada uno está en
// lib/auth/rbac.ts.
export type Role = "admin" | "supervisor" | "auditor";

// El usuario que tiene la sesión abierta.
export interface SessionUser {
  id: string;
  email: string;
  nombre: string;
  role: Role;
  turno?: string;
}
