// Pantalla de Reportes: cuántos equipos hay en cada estado.
import { connection } from "next/server";
import { listarEquipos } from "@/lib/devices";

export default async function ReportsPage() {
  // Datos en vivo: sin esto Next prerenderiza la página en el build (con
  // 0 equipos) porque ya no lee la sesión acá.
  await connection();
  const devices = await listarEquipos();

  const normal = devices.filter((d) => d.estado === "normal").length;
  const alerta = devices.filter((d) => d.estado === "alerta").length;
  const sinSenal = devices.filter((d) => d.estado === "sin_senal").length;
  const fueraDeTurno = devices.filter((d) => d.estado === "fuera_de_turno").length;
  const suspendidos = devices.filter((d) => d.estado === "suspendido").length;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Reportes</h1>
        <p className="text-sm text-muted">
          Resumen de cumplimiento por estado de equipo. La exportación a
          PDF/Excel queda pendiente para una siguiente iteración.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <ResumenCard label="Equipos normales" valor={normal} color="text-success" />
        <ResumenCard label="Equipos en alerta" valor={alerta} color="text-warning" />
        <ResumenCard label="Sin señal reciente" valor={sinSenal} color="text-danger" />
        <ResumenCard label="Fuera de turno" valor={fueraDeTurno} color="text-muted" />
        <ResumenCard label="Suspendidos (de baja)" valor={suspendidos} color="text-muted" />
      </div>
    </div>
  );
}

function ResumenCard({ label, valor, color }: { label: string; valor: number; color: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-2 text-3xl font-semibold ${color}`}>{valor}</p>
    </div>
  );
}
