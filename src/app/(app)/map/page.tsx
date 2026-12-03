// Pantalla del mapa: muestra dónde está cada equipo.
import { connection } from "next/server";
import { listarEquipos } from "@/lib/daemon-api";
import { MapaEnVivo } from "@/components/MapaEnVivo";

export default async function MapPage({ searchParams }: PageProps<"/map">) {
  // Datos en vivo: sin esto Next prerenderiza la página en el build (con
  // 0 equipos) porque ya no lee la sesión acá.
  await connection();
  const devices = await listarEquipos();
  // /map?equipo=<id>: viene de tocar un equipo en la tabla de Equipos.
  const { equipo } = await searchParams;
  const enfocado = typeof equipo === "string" ? { id: equipo, vez: 1 } : undefined;

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Mapa de faena</h1>
        <p className="text-sm text-muted">
          Posición de cada equipo en tiempo real (se actualiza sola cada 20 s). La línea punteada es el recorrido desde que abriste el mapa.
        </p>
      </div>
      <div className="flex-1">
        <MapaEnVivo inicial={devices} enfocado={enfocado} />
      </div>
    </div>
  );
}
