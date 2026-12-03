"use client";

// Mapa en vivo: pide los equipos cada 20 s sin recargar la página, mueve
// los puntos a su última posición y dibuja el recorrido de cada equipo
// desde que se abrió el mapa. El agente reporta cada ~1 min, así que en
// menos de un minuto el mapa muestra la nueva posición.

import { useEffect, useRef, useState } from "react";
import { Radio, Pause, Play } from "lucide-react";
import type { Device } from "@/types/device";
import { MapViewClient } from "./MapViewClient";
import type { EquipoEnfocado } from "./MapView";

const CADA_MS_VISIBLE = 20_000;
const CADA_MS_OCULTA = 60_000;
const TIMEOUT_MS = 80_000; // la base puede tardar en despertar
const MAX_PUNTOS_RASTRO = 60; // ~1 hora con el agente de 1 min

type Rastros = Map<string, [number, number][]>;

// Agrega la posición actual de cada equipo a su recorrido, solo si se movió.
function sumarAlRastro(previo: Rastros, devices: Device[]): Rastros {
  const nuevo: Rastros = new Map(previo);
  for (const d of devices) {
    if (!d.ubicacion || d.estado === "suspendido") continue;
    const punto: [number, number] = [d.ubicacion.lat, d.ubicacion.lng];
    const puntos = nuevo.get(d.id) ?? [];
    const ultimo = puntos[puntos.length - 1];
    if (ultimo && ultimo[0] === punto[0] && ultimo[1] === punto[1]) continue;
    nuevo.set(d.id, [...puntos, punto].slice(-MAX_PUNTOS_RASTRO));
  }
  return nuevo;
}

function haceCuanto(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `hace ${s} s`;
  return `hace ${Math.floor(s / 60)} min`;
}

export function MapaEnVivo({
  inicial,
  enfocado,
}: {
  inicial: Device[];
  enfocado?: EquipoEnfocado;
}) {
  const [devices, setDevices] = useState(inicial);
  const [rastros, setRastros] = useState<Rastros>(() => sumarAlRastro(new Map(), inicial));
  const [actualizado, setActualizado] = useState(() => Date.now());
  const [ahora, setAhora] = useState(() => Date.now());
  const [error, setError] = useState(false);
  const [pausado, setPausado] = useState(false);
  const pausadoRef = useRef(false);
  function alternarPausa() {
    pausadoRef.current = !pausadoRef.current;
    setPausado(pausadoRef.current);
  }

  useEffect(() => {
    let cancelado = false;
    let enCurso = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function programar() {
      clearTimeout(timer);
      if (!cancelado) {
        timer = setTimeout(revisar, document.hidden ? CADA_MS_OCULTA : CADA_MS_VISIBLE);
      }
    }

    async function revisar() {
      if (enCurso) return;
      if (pausadoRef.current) return programar();
      enCurso = true;
      try {
        const res = await fetch("/api/devices", {
          cache: "no-store",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        // 401/403 = sesión vencida: de eso se encarga AvisoSesion.
        if (!res.ok) throw new Error(String(res.status));
        const lista = (await res.json()) as Device[];
        if (cancelado) return;
        setDevices(lista);
        setRastros((prev) => sumarAlRastro(prev, lista));
        setActualizado(Date.now());
        setError(false);
      } catch {
        if (!cancelado) setError(true); // se reintenta en la próxima vuelta
      } finally {
        enCurso = false;
        programar();
      }
    }

    function alCambiarVisibilidad() {
      if (!document.hidden && !enCurso) {
        clearTimeout(timer);
        revisar();
      }
    }

    programar();
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    const reloj = setInterval(() => setAhora(Date.now()), 1000);
    return () => {
      cancelado = true;
      clearTimeout(timer);
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
    };
  }, []);

  const conUbicacion = devices.filter((d) => d.ubicacion).length;

  return (
    <div className="relative h-full">
      <MapViewClient
        devices={devices}
        zoom={13}
        altura="100%"
        enfocado={enfocado}
        rastros={rastros}
      />

      <div className="absolute bottom-4 left-4 z-[1000] flex items-center gap-2 rounded-lg bg-surface/90 px-3 py-1.5 text-xs shadow">
        {pausado ? (
          <span className="text-muted">En pausa</span>
        ) : error ? (
          <span className="text-warning">Sin conexión, reintentando…</span>
        ) : (
          <span className="flex items-center gap-1.5">
            <Radio className="h-3.5 w-3.5 animate-pulse text-success" />
            En vivo · actualizado {haceCuanto(ahora - actualizado)}
          </span>
        )}
        <button
          type="button"
          onClick={alternarPausa}
          className="ml-1 rounded p-0.5 text-muted hover:text-foreground"
          title={pausado ? "Reanudar actualización automática" : "Pausar actualización automática"}
        >
          {pausado ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
        </button>
      </div>

      {conUbicacion === 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-14 z-[1000] mx-auto w-fit rounded-lg bg-surface/90 px-3 py-1.5 text-xs text-muted shadow">
          La API todavía no entrega coordenadas por equipo — el mapa queda
          vacío hasta que el backend las resuelva.
        </div>
      )}
    </div>
  );
}
