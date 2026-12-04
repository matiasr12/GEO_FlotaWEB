"use client";

// Vuelve a pedir los datos de la página cada 20 s sin recargarla
// (router.refresh): estados, semáforo, contadores, tabla y mapa quedan al
// día solos. Los filtros, la página de la tabla y lo que se está
// escribiendo no se pierden. Muestra un indicador "En vivo".

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Radio } from "lucide-react";

const CADA_MS_VISIBLE = 20_000;
const CADA_MS_OCULTA = 60_000;

function haceCuanto(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `hace ${s} s` : `hace ${Math.floor(s / 60)} min`;
}

export function ActualizacionEnVivo() {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const pendienteRef = useRef(false);
  const [actualizado, setActualizado] = useState(() => Date.now());
  const [ahora, setAhora] = useState(() => Date.now());

  // Cuando termina un refresh, se anota la hora (con el reloj de la
  // pantalla, que avanza cada segundo).
  const [pendienteAntes, setPendienteAntes] = useState(pendiente);
  if (pendienteAntes !== pendiente) {
    setPendienteAntes(pendiente);
    if (!pendiente) setActualizado(ahora);
  }
  useEffect(() => {
    pendienteRef.current = pendiente;
  }, [pendiente]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    function refrescar() {
      // Si el anterior aún no termina (backend lento), no se apila otro.
      if (!pendienteRef.current) startTransition(() => router.refresh());
      programar();
    }
    function programar() {
      clearTimeout(timer);
      timer = setTimeout(refrescar, document.hidden ? CADA_MS_OCULTA : CADA_MS_VISIBLE);
    }
    function alCambiarVisibilidad() {
      if (!document.hidden) refrescar();
    }

    programar();
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    const reloj = setInterval(() => setAhora(Date.now()), 1000);
    return () => {
      clearTimeout(timer);
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
    };
  }, [router]);

  return (
    <span
      className="flex items-center gap-1.5 text-xs text-muted"
      title="La pantalla se actualiza sola cada 20 segundos"
    >
      <Radio className={`h-3.5 w-3.5 text-success ${pendiente ? "animate-spin" : "animate-pulse"}`} />
      {pendiente ? "Actualizando…" : `En vivo · actualizado ${haceCuanto(ahora - actualizado)}`}
    </span>
  );
}
