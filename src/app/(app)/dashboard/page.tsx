// Pantalla principal (dashboard): resumen de equipos, mapa y gráficos.
import { obtenerSesion } from "@/lib/auth/session";
import { listarEquipos } from "@/lib/daemon-api";
import { tienePermiso } from "@/lib/auth/rbac";
import { obtenerComentarios } from "@/lib/device-comments";
import { listarAreas } from "@/lib/areas";
import { normalizarRut, obtenerContactos } from "@/lib/personal";
import { DashboardClient } from "@/components/DashboardClient";
import { ActualizacionEnVivo } from "@/components/ActualizacionEnVivo";

export default async function DashboardPage() {
  const user = await obtenerSesion();
  // Pide las 4 cosas al mismo tiempo (no una detrás de otra) para que cargue más rápido.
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

  const activos = devices.filter(
    (d) => d.estado !== "sin_senal" && d.estado !== "suspendido",
  ).length;
  const alertas = devices.filter((d) => d.estado === "alerta").length;
  // Los equipos en alerta van primero en la lista.
  const ordenados = [...devices].sort((a, b) =>
    a.estado === "alerta" ? -1 : b.estado === "alerta" ? 1 : 0,
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <ActualizacionEnVivo />
      </div>
      <DashboardClient
        devices={devices}
        areas={areas}
        ordenados={ordenados}
        activos={activos}
        alertas={alertas}
        puedeComentar={
          user ? tienePermiso(user.role, "inventario:editar") : false
        }
      />
    </div>
  );
}
