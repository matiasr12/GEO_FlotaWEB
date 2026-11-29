"use client";

// Revisa cada 30 s si algún equipo salió de su área, sin recargar la
// página. Si aparece uno nuevo: muestra un aviso abajo a la derecha, suena
// un "bip" y, si la pestaña está en segundo plano y el usuario lo
// permitió, manda una notificación del sistema.

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BellRing, MapPin, X } from "lucide-react";
import type { Device } from "@/types/device";

// Con la pestaña a la vista se revisa cada 30 s; en segundo plano cada
// 60 s (los navegadores igual frenan los timers de pestañas ocultas).
const CADA_MS_VISIBLE = 30_000;
const CADA_MS_OCULTA = 60_000;
// El backend puede tardar hasta ~70 s si la base está despertando.
const TIMEOUT_MS = 80_000;

// Bip corto con Web Audio (sin archivo de sonido). Si el navegador no deja
// sonar todavía (el usuario no ha tocado la página), simplemente no suena.
function sonarBip() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.frequency.value = 880;
    vol.gain.setValueAtTime(0.15, ctx.currentTime);
    vol.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(vol).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
    osc.onended = () => ctx.close();
  } catch {
    // sin sonido, no pasa nada
  }
}

function notificarSistema(recien: Device[]) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  if (!document.hidden) return; // a la vista ya está el aviso en pantalla
  const titulo =
    recien.length === 1
      ? `${recien[0].hostname} salió de su área`
      : `${recien.length} equipos salieron de su área`;
  const cuerpo = recien
    .slice(0, 3)
    .map((d) => `${d.hostname} · ${d.custodioNombre}`)
    .join("\n");
  try {
    const n = new Notification(titulo, { body: cuerpo, tag: "geoflota-alerta" });
    n.onclick = () => {
      window.focus();
      // Carga completa a propósito: así la pantalla de Alertas llega con
      // todo al día, venga de la pestaña que venga.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/alerts";
    };
  } catch {
    // algunos navegadores móviles no permiten `new Notification`
  }
}

// Devuelve la lista de equipos en alerta (null hasta la primera revisión)
// y los que se sumaron desde que se abrió el panel y aún no se descartan.
export function useAlertasEnVivo() {
  const [enAlerta, setEnAlerta] = useState<Device[] | null>(null);
  const [nuevos, setNuevos] = useState<Device[]>([]);
  // Ids ya vistos. La primera revisión solo los anota (no avisa de lo que
  // ya estaba en alerta al abrir el panel).
  const conocidos = useRef<Set<string> | null>(null);

  useEffect(() => {
    let cancelado = false;
    let enCurso = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function programar() {
      clearTimeout(timer);
      if (cancelado) return;
      timer = setTimeout(revisar, document.hidden ? CADA_MS_OCULTA : CADA_MS_VISIBLE);
    }

    async function revisar() {
      if (enCurso) return;
      enCurso = true;
      try {
        const res = await fetch("/api/alerts/pulso", {
          cache: "no-store",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        // 401 = sesión vencida: de eso se encarga AvisoSesion.
        if (!res.ok || cancelado) return;
        const { enAlerta: lista } = (await res.json()) as { enAlerta: Device[] };
        if (cancelado) return;

        const ids = new Set(lista.map((d) => d.id));
        const previos = conocidos.current;
        const recien = previos ? lista.filter((d) => !previos.has(d.id)) : [];
        conocidos.current = ids;

        setEnAlerta(lista);
        // Los que volvieron a su área salen del aviso solos.
        setNuevos((prev) => [
          ...recien,
          ...prev.filter((p) => ids.has(p.id) && !recien.some((r) => r.id === p.id)),
        ]);
        if (recien.length > 0) {
          sonarBip();
          notificarSistema(recien);
        }
      } catch {
        // sin red o backend lento: se reintenta en la próxima vuelta
      } finally {
        enCurso = false;
        programar();
      }
    }

    // Al volver a la pestaña se revisa al tiro en vez de esperar la vuelta.
    function alCambiarVisibilidad() {
      if (!document.hidden && !enCurso) {
        clearTimeout(timer);
        revisar();
      }
    }

    revisar();
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    return () => {
      cancelado = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
    };
  }, []);

  return { enAlerta, nuevos, descartarNuevos: () => setNuevos([]) };
}

// El aviso de abajo a la derecha con los equipos que recién salieron.
export function AvisoAlertasNuevas({
  nuevos,
  onCerrar,
}: {
  nuevos: Device[];
  onCerrar: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  if (nuevos.length === 0) return null;

  function verAlertas() {
    onCerrar();
    // Si ya está en /alerts, push no hace nada: refresh trae lo nuevo.
    if (pathname !== "/alerts") router.push("/alerts");
    router.refresh();
  }

  function actualizarPantalla() {
    onCerrar();
    router.refresh();
  }

  return (
    <div
      role="alert"
      className="fixed bottom-4 right-4 z-[1300] w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-danger/40 bg-surface p-4 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger/15">
          <BellRing className="h-5 w-5 text-danger" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {nuevos.length === 1
              ? "Un equipo salió de su área"
              : `${nuevos.length} equipos salieron de su área`}
          </p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {nuevos.slice(0, 3).map((d) => (
              <li key={d.id} className="text-xs">
                <span className="font-medium">{d.hostname}</span>{" "}
                <span className="text-muted">· {d.custodioNombre}</span>
                <span className="flex items-center gap-1 text-warning">
                  <MapPin className="h-3 w-3" />
                  {d.areaDetectada ?? d.area ?? "Fuera del área asignada"}
                </span>
              </li>
            ))}
            {nuevos.length > 3 && (
              <li className="text-xs text-muted">y {nuevos.length - 3} más…</li>
            )}
          </ul>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={verAlertas}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent/90"
            >
              Ver alertas
            </button>
            <button
              type="button"
              onClick={actualizarPantalla}
              className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted hover:bg-surface-alt hover:text-foreground"
            >
              Actualizar pantalla
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar aviso"
          className="rounded-md p-1 text-muted hover:bg-surface-alt hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
