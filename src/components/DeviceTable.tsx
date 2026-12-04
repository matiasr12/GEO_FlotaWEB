"use client";

// Tabla de equipos (se usa en el dashboard y en Equipos): filtros, páginas,
// descarga en Excel/PDF y la nota de cada equipo. Al tocar un equipo se
// ubica en el mapa.

import { useEffect, useId, useMemo, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  ChevronDown,
  Pencil,
  RotateCw,
  Download,
  FileText,
  Check,
  Monitor,
  MapPin,
  User,
  X,
  FilterX,
  ArrowRight,
} from "lucide-react";
import type { Device, DeviceStatus } from "@/types/device";
import { StatusBadge } from "./StatusBadge";

const ESTADO_LABEL: Record<DeviceStatus, string> = {
  normal: "Normal",
  alerta: "Alerta",
  sin_senal: "Sin señal",
  fuera_de_turno: "Fuera de turno",
  suspendido: "Suspendido",
};

const MAX_SUGERENCIAS = 8;

// Sin tildes ni mayúsculas: "matias" encuentra a "Matías".
function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const claseCampo =
  "h-9 w-full rounded-lg border border-border bg-surface-alt text-sm text-foreground outline-none transition placeholder:text-muted/70 focus:border-accent";

// Input de búsqueda con sugerencias: mientras se escribe muestra los
// valores que coinciden y al elegir uno se autocompleta.
function CampoBusqueda({
  icono,
  placeholder,
  valor,
  onChange,
  opciones,
}: {
  icono: ReactNode;
  placeholder: string;
  valor: string;
  onChange: (v: string) => void;
  opciones: string[];
}) {
  const [abierto, setAbierto] = useState(false);
  const [resaltado, setResaltado] = useState(0);
  const listaId = useId();

  const sugerencias = useMemo(() => {
    const q = normalizar(valor.trim());
    if (!q) return [];
    return opciones
      .filter((o) => normalizar(o).includes(q) && o !== valor)
      .slice(0, MAX_SUGERENCIAS);
  }, [valor, opciones]);

  const mostrar = abierto && sugerencias.length > 0;

  function elegir(o: string) {
    onChange(o);
    setAbierto(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!mostrar) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setResaltado((i) => (i + 1) % sugerencias.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setResaltado((i) => (i - 1 + sugerencias.length) % sugerencias.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      elegir(sugerencias[resaltado]);
    } else if (e.key === "Escape") {
      setAbierto(false);
    }
  }

  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
        {icono}
      </span>
      <input
        value={valor}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={mostrar}
        aria-controls={listaId}
        onChange={(e) => {
          onChange(e.target.value);
          setAbierto(true);
          setResaltado(0);
        }}
        onFocus={() => setAbierto(true)}
        onBlur={() => setAbierto(false)}
        onKeyDown={onKeyDown}
        className={`${claseCampo} pl-9 ${valor ? "pr-8" : "pr-3"}`}
      />
      {valor && (
        <button
          type="button"
          onClick={() => onChange("")}
          title="Borrar"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      {mostrar && (
        <ul
          id={listaId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-border bg-surface py-1 shadow-xl"
        >
          {sugerencias.map((o, i) => (
            <li
              key={o}
              role="option"
              aria-selected={i === resaltado}
              // mousedown en vez de click: el click llega después del blur
              // del input, que ya cerró la lista.
              onMouseDown={(e) => {
                e.preventDefault();
                elegir(o);
              }}
              onMouseEnter={() => setResaltado(i)}
              className={`cursor-pointer truncate px-3 py-1.5 text-sm ${
                i === resaltado ? "bg-accent/15 text-foreground" : "text-muted"
              }`}
            >
              {o}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CampoSelect({
  valor,
  onChange,
  children,
}: {
  valor: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="relative">
      <select
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className={`${claseCampo} cursor-pointer appearance-none pl-3 pr-8 ${valor ? "" : "text-muted"}`}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
    </div>
  );
}

// Área asignada al equipo: la que usan el filtro y la lista de áreas.
function areaAsignada(d: Device) {
  return d.area ?? d.faena ?? "—";
}

// Lo que se muestra: el área asignada y, si el PC está detectado en otra,
// dónde está. Ej.: "E 165 (en CIO)".
function areaTexto(d: Device) {
  const asignada = areaAsignada(d);
  return d.areaDetectada && d.areaDetectada !== d.area
    ? `${asignada} (en ${d.areaDetectada})`
    : asignada;
}

// "Fuera de turno" + "Dormitorios" → "fuera-de-turno_dormitorios", para que
// el nombre del archivo diga qué filtros se usaron.
function parteNombreArchivo(texto: string) {
  return normalizar(texto).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// Arma el Excel con los equipos filtrados y lo descarga.
async function descargarExcel(devices: Device[], filtros: string[]) {
  // Import perezoso: exceljs es pesado, no tiene por qué ir en el bundle
  // inicial de la tabla — solo se carga cuando alguien realmente exporta.
  const ExcelJS = (await import("exceljs")).default;

  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet("Equipos");

  hoja.columns = [
    { header: "Nombre del equipo", key: "hostname", width: 22 },
    { header: "Trabajador", key: "trabajador", width: 28 },
    { header: "Área", key: "area", width: 24 },
    { header: "Estado", key: "estado", width: 16 },
    { header: "Faena", key: "faena", width: 18 },
    { header: "Código de activo", key: "codigoActivo", width: 18 },
    { header: "Turno", key: "turno", width: 16 },
    { header: "Teléfono", key: "telefono", width: 16 },
    { header: "Correo", key: "correo", width: 30 },
  ];
  hoja.getRow(1).font = { bold: true };

  for (const d of devices) {
    hoja.addRow({
      hostname: d.hostname,
      trabajador: d.custodioNombre,
      area: areaTexto(d),
      estado: ESTADO_LABEL[d.estado],
      faena: d.faena ?? "",
      codigoActivo: d.codigoActivo ?? "",
      turno: d.turno ?? "",
      telefono: d.telefono ?? "",
      correo: d.correo ?? "",
    });
  }

  const buffer = await libro.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  const sufijo = filtros.map(parteNombreArchivo).filter(Boolean).join("_");
  enlace.download = `equipos_${sufijo ? `${sufijo}_` : ""}${new Date().toISOString().slice(0, 10)}.xlsx`;
  enlace.click();
  URL.revokeObjectURL(url);
}

// Celda de la nota de un equipo: se escribe ahí mismo y se guarda al salir del campo.
function ComentarioCell({ device, editable }: { device: Device; editable: boolean }) {
  const [valor, setValor] = useState(device.comentario ?? "");
  const [guardado, setGuardado] = useState(device.comentario ?? "");
  const [guardando, setGuardando] = useState(false);
  const [confirmado, setConfirmado] = useState(false);

  async function guardar() {
    if (valor === guardado) return;
    setGuardando(true);
    try {
      await fetch(`/api/devices/${device.id}/comentario`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comentario: valor }),
      });
      setGuardado(valor);
      setConfirmado(true);
      setTimeout(() => setConfirmado(false), 1500);
    } finally {
      setGuardando(false);
    }
  }

  if (!editable) {
    return <span className="text-muted">{device.comentario || "—"}</span>;
  }

  return (
    <div className="flex items-center gap-2">
      <input
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        onBlur={guardar}
        placeholder="Agregar comentario..."
        maxLength={500}
        className="w-full border-b border-border bg-transparent py-1 text-xs text-foreground placeholder:text-muted/60 focus:outline-none focus:border-accent"
      />
      {guardando && <span className="shrink-0 text-[10px] text-muted">…</span>}
      {!guardando && confirmado && <Check className="h-3.5 w-3.5 shrink-0 text-success" />}
    </div>
  );
}

// Selector "Cambiar área" (solo admin): cambia el área asignada del
// responsable del equipo. Antes pide confirmar en una ventana del panel
// y, si sale bien, recarga los datos de la pantalla.
function CambiarAreaSelect({ device, areas }: { device: Device; areas: string[] }) {
  const router = useRouter();
  const [pendiente, setPendiente] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actual = device.area ?? "";
  // Si el área actual no está en la lista, igual se muestra como elegida.
  const opciones = actual && !areas.includes(actual) ? [actual, ...areas] : areas;

  function elegir(area: string) {
    if (!area || area === actual) return;
    setError(null);
    setPendiente(area);
  }

  function cerrar() {
    if (!guardando) setPendiente(null);
  }

  async function confirmar() {
    if (!pendiente) return;
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch(`/api/devices/${encodeURIComponent(device.id)}/area`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area: pendiente }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "No se pudo cambiar el área");
        return;
      }
      setPendiente(null);
      router.refresh();
    } catch {
      setError("Sin conexión con el servidor");
    } finally {
      setGuardando(false);
    }
  }

  // Esc cierra la ventana.
  useEffect(() => {
    if (!pendiente) return;
    const alPresionar = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !guardando) setPendiente(null);
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [pendiente, guardando]);

  return (
    // El clic en el selector o la ventana no debe abrir el mapa (la celda sí).
    <div className="mt-1" onClick={(e) => e.stopPropagation()}>
      <select
        value={actual}
        disabled={guardando}
        onChange={(e) => elegir(e.target.value)}
        title="Cambiar área"
        aria-label={`Cambiar área de ${device.hostname}`}
        className="w-full max-w-[12rem] rounded-md border border-border bg-surface px-2 py-1 text-xs text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
      >
        {!actual && <option value="">Cambiar área…</option>}
        {opciones.map((a) => (
          <option key={a} value={a} className="bg-surface text-foreground">
            {a}
          </option>
        ))}
      </select>

      {pendiente &&
        createPortal(
          // En un portal para quedar sobre todo (también sobre el mapa).
          <div
            className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/50 p-4"
            onClick={cerrar}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="titulo-cambiar-area"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-border bg-surface p-6 text-left shadow-2xl"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                  <MapPin className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h2 id="titulo-cambiar-area" className="font-semibold text-foreground">
                    Cambiar área asignada
                  </h2>
                  <p className="mt-0.5 text-sm text-muted">
                    {device.hostname} · {device.custodioNombre}
                  </p>
                </div>
              </div>

              {/* Antes → después */}
              <div className="mt-5 flex items-center gap-3">
                <div className="min-w-0 flex-1 rounded-lg border border-border bg-surface-alt px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wide text-muted">Área actual</p>
                  <p className="truncate text-sm text-foreground">{actual || "Sin área"}</p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted" />
                <div className="min-w-0 flex-1 rounded-lg border border-accent/60 bg-accent/10 px-3 py-2">
                  <p className="text-[11px] uppercase tracking-wide text-accent">Área nueva</p>
                  <p className="truncate text-sm font-medium text-foreground">{pendiente}</p>
                </div>
              </div>

              <p className="mt-4 text-xs text-muted">
                El área es del trabajador: se aplica a todos sus equipos y la geocerca
                la usa desde la próxima lectura. El cambio queda registrado en la auditoría.
              </p>

              {error && (
                <p className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
                  {error}
                </p>
              )}

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={cerrar}
                  disabled={guardando}
                  className="rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-alt disabled:opacity-60"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmar}
                  disabled={guardando}
                  autoFocus
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/90 disabled:opacity-60"
                >
                  {guardando ? "Guardando…" : "Cambiar área"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

const SIN_AREAS: string[] = [];

export function DeviceTable({
  devices,
  areas = SIN_AREAS,
  pageSize = 4,
  onEdit,
  puedeComentar = false,
  puedeEditar = false,
  onFiltrados,
  onSeleccionar,
  seleccionadoId,
}: {
  devices: Device[];
  areas?: string[];
  pageSize?: number;
  onEdit?: (device: Device) => void;
  puedeComentar?: boolean;
  // Solo admin: muestra el selector "Cambiar área" en cada fila.
  puedeEditar?: boolean;
  // Avisa hacia afuera qué equipos quedaron visibles tras los filtros —
  // el dashboard lo usa para que el mapa muestre solo lo que se buscó.
  onFiltrados?: (devices: Device[]) => void;
  // Clic en hostname/trabajador/área: ubicar el equipo en el mapa.
  onSeleccionar?: (device: Device) => void;
  seleccionadoId?: string | null;
}) {
  const [pagina, setPagina] = useState(1);
  const [filtroHostname, setFiltroHostname] = useState("");
  const [filtroCustodio, setFiltroCustodio] = useState("");
  const [filtroArea, setFiltroArea] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"" | DeviceStatus>("");
  const router = useRouter();
  const [refrescando, startTransition] = useTransition();

  function recargar() {
    startTransition(() => router.refresh());
  }

  // Al cambiar un filtro se vuelve a la página 1 (si no, podrías quedar en
  // una página que ya no existe).
  function conReinicioDePagina<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setPagina(1);
    };
  }

  // Todas las áreas registradas (dbo.Areas) más las que traen los equipos,
  // por si alguna solo viene del backend.
  const areasDisponibles = useMemo(() => {
    const set = new Set([...areas, ...devices.map((d) => areaAsignada(d)).filter((a) => a !== "—")]);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "es"));
  }, [areas, devices]);

  const hostnamesDisponibles = useMemo(
    () => Array.from(new Set(devices.map((d) => d.hostname))).sort((a, b) => a.localeCompare(b, "es")),
    [devices]
  );
  const custodiosDisponibles = useMemo(
    () =>
      Array.from(new Set(devices.map((d) => d.custodioNombre)))
        .filter((n) => n !== "Sin asignar")
        .sort((a, b) => a.localeCompare(b, "es")),
    [devices]
  );

  const hayFiltros = Boolean(filtroHostname || filtroCustodio || filtroArea || filtroEstado);

  function limpiarFiltros() {
    setFiltroHostname("");
    setFiltroCustodio("");
    setFiltroArea("");
    setFiltroEstado("");
    setPagina(1);
  }

  // Los equipos que cumplen todos los filtros a la vez.
  const filtrados = useMemo(() => {
    const h = normalizar(filtroHostname.trim());
    const c = normalizar(filtroCustodio.trim());
    return devices.filter(
      (d) =>
        (!h || normalizar(d.hostname).includes(h)) &&
        (!c || normalizar(d.custodioNombre).includes(c)) &&
        (!filtroArea || areaAsignada(d) === filtroArea) &&
        (!filtroEstado || d.estado === filtroEstado)
    );
  }, [devices, filtroHostname, filtroCustodio, filtroArea, filtroEstado]);

  useEffect(() => {
    onFiltrados?.(filtrados);
  }, [filtrados, onFiltrados]);

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / pageSize));

  // Solo los de la página actual.
  const visibles = useMemo(() => {
    const inicio = (pagina - 1) * pageSize;
    return filtrados.slice(inicio, inicio + pageSize);
  }, [filtrados, pagina, pageSize]);

  return (
    <div className="rounded-xl border border-border bg-surface">
      <div className="flex flex-col gap-3 border-b border-border p-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <CampoBusqueda
            icono={<Monitor className="h-4 w-4" />}
            placeholder="Buscar nombre del equipo..."
            valor={filtroHostname}
            onChange={conReinicioDePagina(setFiltroHostname)}
            opciones={hostnamesDisponibles}
          />
          <CampoBusqueda
            icono={<User className="h-4 w-4" />}
            placeholder="Buscar trabajador..."
            valor={filtroCustodio}
            onChange={conReinicioDePagina(setFiltroCustodio)}
            opciones={custodiosDisponibles}
          />
          <CampoSelect valor={filtroArea} onChange={conReinicioDePagina(setFiltroArea)}>
            <option value="" className="bg-surface text-foreground">Todas las áreas</option>
            {areasDisponibles.map((area) => (
              <option key={area} value={area} className="bg-surface text-foreground">
                {area}
              </option>
            ))}
          </CampoSelect>
          <CampoSelect
            valor={filtroEstado}
            onChange={(v) => conReinicioDePagina(setFiltroEstado)(v as "" | DeviceStatus)}
          >
            <option value="" className="bg-surface text-foreground">Todos los estados</option>
            {(Object.keys(ESTADO_LABEL) as DeviceStatus[]).map((estado) => (
              <option key={estado} value={estado} className="bg-surface text-foreground">
                {ESTADO_LABEL[estado]}
              </option>
            ))}
          </CampoSelect>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 text-xs text-muted">
            <span>
              {filtrados.length === devices.length
                ? `${devices.length} equipos`
                : `${filtrados.length} de ${devices.length} equipos`}
            </span>
            {hayFiltros && (
              <button
                type="button"
                onClick={limpiarFiltros}
                className="inline-flex items-center gap-1 text-accent hover:underline"
              >
                <FilterX className="h-3.5 w-3.5" />
                Limpiar filtros
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={recargar}
              disabled={refrescando}
              title="Actualizar dispositivos y mapa"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-muted hover:bg-surface-alt hover:text-foreground disabled:opacity-50"
            >
              <RotateCw className={`h-3.5 w-3.5 ${refrescando ? "animate-spin" : ""}`} />
              Actualizar
            </button>
            <button
              onClick={() =>
                descargarExcel(filtrados, [
                  filtroEstado ? ESTADO_LABEL[filtroEstado] : "",
                  filtroArea,
                  filtroCustodio,
                  filtroHostname,
                ])
              }
              title={hayFiltros ? "Descargar en Excel los equipos filtrados" : "Descargar en Excel todos los equipos"}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-muted hover:bg-surface-alt hover:text-foreground"
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </button>
            {/* El PDF lo arma el servidor (pdfkit) con los mismos filtros
                de la tabla: ver /api/reportes/equipos-pdf. */}
            <a
              href={`/api/reportes/equipos-pdf?${new URLSearchParams({
                hostname: filtroHostname,
                trabajador: filtroCustodio,
                area: filtroArea,
                estado: filtroEstado,
              }).toString()}`}
              title={hayFiltros ? "Exportar a PDF los equipos filtrados" : "Exportar a PDF todos los equipos"}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-muted hover:bg-surface-alt hover:text-foreground"
            >
              <FileText className="h-3.5 w-3.5" />
              Exportar PDF
            </a>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead>
          <tr className="border-b border-border text-muted">
            <th className="px-5 py-3 font-medium">Nombre del equipo</th>
            <th className="px-5 py-3 font-medium">Trabajador</th>
            <th className="px-5 py-3 font-medium">Área</th>
            <th className="px-5 py-3 font-medium">Estado</th>
            <th className="px-5 py-3 font-medium">Comentario</th>
            {onEdit && <th className="px-5 py-3 font-medium" />}
          </tr>
        </thead>
        <tbody>
          {visibles.map((d) => {
            const ubicable = Boolean(onSeleccionar && d.ubicacion);
            // Solo estas tres celdas: el comentario y el lápiz tienen sus
            // propios clics.
            const celdaUbicable = ubicable
              ? {
                  onClick: () => onSeleccionar!(d),
                  title: "Ver en el mapa",
                  className: "cursor-pointer",
                }
              : { title: onSeleccionar ? "Este equipo no tiene ubicación" : undefined, className: "" };
            return (
            <tr
              key={d.id}
              className={`group border-b border-border last:border-0 ${
                seleccionadoId === d.id
                  ? "bg-accent/10"
                  : d.estado === "alerta"
                    ? "bg-danger/10"
                    : ""
              } ${ubicable ? "hover:bg-surface-alt" : ""}`}
            >
              <td
                onClick={celdaUbicable.onClick}
                title={celdaUbicable.title}
                className={`px-5 py-3 font-medium ${celdaUbicable.className}`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {ubicable && (
                    <MapPin
                      className={`h-3.5 w-3.5 shrink-0 ${
                        seleccionadoId === d.id ? "text-accent" : "text-muted group-hover:text-accent"
                      }`}
                    />
                  )}
                  {d.hostname}
                  {d.estado === "alerta" && <span title="Alerta">⚠️</span>}
                </span>
              </td>
              <td
                onClick={celdaUbicable.onClick}
                title={celdaUbicable.title}
                className={`px-5 py-3 text-muted ${celdaUbicable.className}`}
              >
                {d.custodioNombre}
                {d.turno && <div className="text-xs text-muted/70">{d.turno}</div>}
              </td>
              <td
                onClick={celdaUbicable.onClick}
                title={celdaUbicable.title}
                className={`px-5 py-3 text-muted ${celdaUbicable.className}`}
              >
                {areaTexto(d)}
                {puedeEditar && <CambiarAreaSelect device={d} areas={areas} />}
              </td>
              <td className="px-5 py-3">
                <StatusBadge estado={d.estado} />
                {d.suspension && (
                  <p
                    className="mt-1 text-xs text-muted"
                    title={[d.suspension.motivo, d.suspension.por && `por ${d.suspension.por}`]
                      .filter(Boolean)
                      .join(" · ")}
                  >
                    De baja desde {new Date(d.suspension.fecha).toLocaleDateString("es-CL")}
                  </p>
                )}
              </td>
              <td className="px-5 py-3">
                <ComentarioCell device={d} editable={puedeComentar} />
              </td>
              {onEdit && (
                <td className="px-5 py-3 text-right">
                  <button
                    onClick={() => onEdit(d)}
                    className="rounded-md p-1.5 text-muted hover:bg-surface-alt hover:text-foreground"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </td>
              )}
            </tr>
            );
          })}
          {visibles.length === 0 && (
            <tr>
              <td colSpan={onEdit ? 6 : 5} className="px-5 py-8 text-center text-muted">
                Ningún equipo coincide con los filtros.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3 text-sm text-muted">
        <button onClick={() => setPagina(1)} disabled={pagina === 1} className="disabled:opacity-30">
          <ChevronsLeft className="h-4 w-4" />
        </button>
        <button
          onClick={() => setPagina((p) => Math.max(1, p - 1))}
          disabled={pagina === 1}
          className="disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span>
          Página {pagina} de {totalPaginas}
        </span>
        <button
          onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
          disabled={pagina === totalPaginas}
          className="disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          onClick={() => setPagina(totalPaginas)}
          disabled={pagina === totalPaginas}
          className="disabled:opacity-30"
        >
          <ChevronsRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
