// Pantalla de Equipos: la tabla con todo el inventario.
import { obtenerSesion } from "@/lib/auth/session";
import { listarEquipos } from "@/lib/devices";
import { tienePermiso } from "@/lib/auth/rbac";
import { obtenerComentarios } from "@/lib/device-comments";
import { listarAreas } from "@/lib/areas";
import { normalizarRut, obtenerContactos } from "@/lib/personal";
import { DevicesClient } from "@/components/DevicesClient";
import { ActualizacionEnVivo } from "@/components/ActualizacionEnVivo";

export default async function DevicesPage() {
  const user = await obtenerSesion();
  const [devicesRaw, comentarios, areas, contactos] = await Promise.all([
    listarEquipos(),
    obtenerComentarios(),
    listarAreas(),
    obtenerContactos(),
  ]);
  // A cada equipo le suma su nota y el correo/teléfono de su trabajador.
  const devices = devicesRaw.map((d) => ({
    ...d,
    comentario: comentarios[d.id] ?? null,
    ...contactos.get(normalizarRut(d.custodioId)),
  }));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <ActualizacionEnVivo />
      </div>
      <DevicesClient
        devicesIniciales={devices}
        areas={areas}
        puedeEditar={user ? tienePermiso(user.role, "inventario:editar") : false}
      />
    </div>
  );
}
