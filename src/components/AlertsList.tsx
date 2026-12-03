"use client";

// Lista de alertas con filtros (equipo o trabajador con autocompletado,
// estado, fechas y orden) y botones para descargar lo filtrado en Excel o
// PDF, igual que en Auditoría. Cada alerta es una tarjeta con botones para
// reconocerla, comentarla y ver su historial (bitácora).

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import {
  MapPin,
  Clock,
  CheckCircle2,
  History,
  Send,
  Search,
  X,
  CalendarDays,
  ChevronDown,
  Download,
  FileText,
  FilterX,
  Monitor,
  User,
} from "lucide-react";
import type { Alert, AccionAlerta, EstadoAlerta } from "@/types/alert";
import { normalizar } from "@/lib/filtro-auditoria";
import {
  coordenadas,
  dondeEstaba,
  ESTADO_ALERTA_LABEL,
  filtrarAlertas,
  filtrarAlertasSinEstado,
  formatearDuracion,
  ORDEN_LABEL,
  type FiltroAlertas,
  type OrdenAlertas,
} from "@/lib/filtro-alertas";

const ESTADO_CONFIG: Record<EstadoAlerta, { label: string; className: string }> = {
  abierta: { label: "ABIERTA", className: "bg-danger/15 text-danger" },
  revisada: { label: "REVISADA", className: "bg-warning/15 text-warning" },
  cerrada: { label: "CERRADA", className: "bg-muted/20 text-muted" },
};

const MAX_SUGERENCIAS = 8;
const DIA_MS = 24 * 60 * 60 * 1000;

const claseCampo =
  "h-9 w-full rounded-lg border border-border bg-surface-alt text-sm text-foreground outline-none transition placeholder:text-muted/70 focus:border-accent";

// "2026-11-02" (input type=date) → inicio de ese día en hora local.
function inicioDelDia(fecha: string) {
  const [a, m, d] = fecha.split("-").map(Number);
  return new Date(a, m - 1, d).getTime();
}

// Arma el Excel en el mismo navegador y lo descarga.
async function descargarExcel(alertas: Alert[]) {
  // Import perezoso: exceljs es pesado, solo se carga al exportar.
  const ExcelJS = (await import("exceljs")).default;
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet("Alertas");
  hoja.columns = [
    { header: "Inicio", key: "inicio", width: 22 },
    { header: "Equipo", key: "equipo", width: 22 },
    { header: "Trabajador", key: "trabajador", width: 26 },
    { header: "Área asignada", key: "area", width: 30 },
    { header: "Dónde estaba", key: "donde", width: 30 },
    { header: "Faena", key: "faena", width: 22 },
    { header: "Estado", key: "estado", width: 12 },
    { header: "Cierre", key: "cierre", width: 22 },
    { header: "Duración", key: "duracion", width: 14 },
    { header: "Latitud", key: "lat", width: 12 },
    { header: "Longitud", key: "lng", width: 12 },
  ];
  hoja.getRow(1).font = { bold: true };
  for (const a of alertas) {
    hoja.addRow({
      inicio: new Date(a.fechaInicio).toLocaleString("es-CL"),
      equipo: a.hostname,
      trabajador: a.custodioNombre,
      area: a.area ?? "",
      donde: dondeEstaba(a),
      faena: a.faena ?? "",
      estado: ESTADO_ALERTA_LABEL[a.estado],
      cierre: a.fechaCierre ? new Date(a.fechaCierre).toLocaleString("es-CL") : "",
      duracion: formatearDuracion(a.duracionMinutos),
      lat: a.ubicacion?.lat ?? "",
      lng: a.ubicacion?.lng ?? "",
    });
  }
  const buffer = await libro.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
  );
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = `alertas_${new Date().toISOString().slice(0, 10)}.xlsx`;
  enlace.click();
  URL.revokeObjectURL(url);
}

interface Sugerencia {
  valor: string;
  tipo: "equipo" | "trabajador";
}

export function AlertsList({
  alertasIniciales,
  puedeGestionar,
}: {
  alertasIniciales: Alert[];
  puedeGestionar: boolean;
}) {
  const [alertas, setAlertas] = useState(alertasIniciales);
  // Cuando el servidor manda alertas nuevas (botón "Actualizar pantalla"
  // del aviso), se reemplaza la lista sin perder los filtros elegidos.
  const [ultimasDelServidor, setUltimasDelServidor] = useState(alertasIniciales);
  if (ultimasDelServidor !== alertasIniciales) {
    setUltimasDelServidor(alertasIniciales);
    setAlertas(alertasIniciales);
  }
  const [estado, setEstado] = useState<EstadoAlerta | "todas">("todas");
  const [texto, setTexto] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [orden, setOrden] = useState<OrdenAlertas>("estado");
  const [abierto, setAbierto] = useState(false);
  const [resaltado, setResaltado] = useState(0);
  const listaId = useId();

  // Hostnames y trabajadores distintos, para el autocompletado.
  const opcionesBusqueda = useMemo(() => {
    const equipos = new Set(alertas.map((a) => a.hostname));
    const trabajadores = new Set(alertas.map((a) => a.custodioNombre).filter((n) => n !== "Sin asignar"));
    const porNombre = (a: string, b: string) => a.localeCompare(b, "es");
    return [
      ...[...trabajadores].sort(porNombre).map((valor): Sugerencia => ({ valor, tipo: "trabajador" })),
      ...[...equipos].sort(porNombre).map((valor): Sugerencia => ({ valor, tipo: "equipo" })),
    ];
  }, [alertas]);

  const sugerencias = useMemo(() => {
    const q = normalizar(texto.trim());
    if (!q) return [];
    return opcionesBusqueda
      .filter((o) => normalizar(o.valor).includes(q) && o.valor !== texto)
      .slice(0, MAX_SUGERENCIAS);
  }, [texto, opcionesBusqueda]);
  const mostrar = abierto && sugerencias.length > 0;

  // "hasta" incluye el día completo (límite exclusivo = inicio del día siguiente).
  const filtro = useMemo<FiltroAlertas>(
    () => ({
      texto: texto.trim() || undefined,
      estado: estado === "todas" ? undefined : estado,
      desdeMs: desde ? inicioDelDia(desde) : undefined,
      hastaMs: hasta ? inicioDelDia(hasta) + DIA_MS : undefined,
      orden,
    }),
    [texto, estado, desde, hasta, orden]
  );
  const visibles = useMemo(() => filtrarAlertas(alertas, filtro), [alertas, filtro]);
  // Para los contadores de cada estado: todo filtro menos el estado.
  const sinEstado = useMemo(() => filtrarAlertasSinEstado(alertas, filtro), [alertas, filtro]);

  // El PDF lo arma el servidor con los mismos filtros (ver /api/reportes/alertas-pdf).
  const urlPdf = useMemo(() => {
    const q = new URLSearchParams();
    if (filtro.texto) q.set("texto", filtro.texto);
    if (filtro.estado) q.set("estado", filtro.estado);
    if (filtro.desdeMs !== undefined) q.set("desdeMs", String(filtro.desdeMs));
    if (filtro.hastaMs !== undefined) q.set("hastaMs", String(filtro.hastaMs));
    q.set("orden", orden);
    return `/api/reportes/alertas-pdf?${q.toString()}`;
  }, [filtro, orden]);

  const hayFiltros = Boolean(texto || desde || hasta || estado !== "todas");

  function elegir(valor: string) {
    setTexto(valor);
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
      elegir(sugerencias[resaltado].valor);
    } else if (e.key === "Escape") {
      setAbierto(false);
    }
  }

  function limpiar() {
    setTexto("");
    setDesde("");
    setHasta("");
    setEstado("todas");
  }

  // Avisa al servidor que la alerta ya se vio y la marca "revisada" en pantalla.
  async function reconocer(id: number, comentario: string) {
    const res = await fetch(`/api/alerts/${id}/acknowledge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comentario: comentario || undefined }),
    });
    if (res.ok) {
      setAlertas((prev) => prev.map((a) => (a.id === id ? { ...a, estado: "revisada" } : a)));
    }
    return res.ok;
  }

  async function comentar(id: number, comentario: string) {
    const res = await fetch(`/api/alerts/${id}/comment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comentario }),
    });
    return res.ok;
  }

  if (alertas.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
        No hay alertas registradas en este momento.
      </div>
    );
  }

  const opciones: { valor: EstadoAlerta | "todas"; label: string; activo: string }[] = [
    { valor: "todas", label: "Todas", activo: "bg-accent/15 text-accent border-accent/40" },
    { valor: "abierta", label: "Abiertas", activo: `${ESTADO_CONFIG.abierta.className} border-danger/40` },
    { valor: "revisada", label: "Revisadas", activo: `${ESTADO_CONFIG.revisada.className} border-warning/40` },
    { valor: "cerrada", label: "Cerradas", activo: `${ESTADO_CONFIG.cerrada.className} border-muted/40` },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {/* Equipo o trabajador con autocompletado */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={texto}
              placeholder="Buscar equipo o trabajador..."
              autoComplete="off"
              role="combobox"
              aria-expanded={mostrar}
              aria-controls={listaId}
              onChange={(e) => {
                setTexto(e.target.value);
                setAbierto(true);
                setResaltado(0);
              }}
              onFocus={() => setAbierto(true)}
              onBlur={() => setAbierto(false)}
              onKeyDown={onKeyDown}
              className={`${claseCampo} pl-9 ${texto ? "pr-8" : "pr-3"}`}
            />
            {texto && (
              <button
                type="button"
                onClick={() => setTexto("")}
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
                {sugerencias.map((s, i) => {
                  const Icono = s.tipo === "equipo" ? Monitor : User;
                  return (
                    <li
                      key={`${s.tipo}-${s.valor}`}
                      role="option"
                      aria-selected={i === resaltado}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        elegir(s.valor);
                      }}
                      onMouseEnter={() => setResaltado(i)}
                      className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm ${
                        i === resaltado ? "bg-accent/15 text-foreground" : "text-muted"
                      }`}
                    >
                      <Icono className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{s.valor}</span>
                      <span className="ml-auto shrink-0 text-[10px] uppercase opacity-60">{s.tipo}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Fechas (fecha de inicio de la alerta) */}
          <label className="relative block">
            <span className="sr-only">Desde</span>
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="date"
              value={desde}
              max={hasta || undefined}
              onChange={(e) => setDesde(e.target.value)}
              title="Desde"
              className={`${claseCampo} pl-9 pr-2 ${desde ? "" : "text-muted"}`}
            />
          </label>
          <label className="relative block">
            <span className="sr-only">Hasta</span>
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="date"
              value={hasta}
              min={desde || undefined}
              onChange={(e) => setHasta(e.target.value)}
              title="Hasta"
              className={`${claseCampo} pl-9 pr-2 ${hasta ? "" : "text-muted"}`}
            />
          </label>

          {/* Orden */}
          <div className="relative">
            <select
              value={orden}
              onChange={(e) => setOrden(e.target.value as OrdenAlertas)}
              aria-label="Ordenar"
              className={`${claseCampo} cursor-pointer appearance-none pl-3 pr-8`}
            >
              {(Object.keys(ORDEN_LABEL) as OrdenAlertas[]).map((o) => (
                <option key={o} value={o} className="bg-surface text-foreground">
                  {ORDEN_LABEL[o]}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
            <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
              {opciones.map((o) => {
                const cantidad =
                  o.valor === "todas" ? sinEstado.length : sinEstado.filter((a) => a.estado === o.valor).length;
                const seleccionado = estado === o.valor;
                return (
                  <button
                    key={o.valor}
                    type="button"
                    aria-pressed={seleccionado}
                    onClick={() => setEstado(o.valor)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      seleccionado ? o.activo : "border-border text-muted hover:text-foreground"
                    }`}
                  >
                    {o.label} <span className="opacity-70">({cantidad})</span>
                  </button>
                );
              })}
            </div>
            <span>
              {visibles.length === alertas.length
                ? `${alertas.length} alertas`
                : `${visibles.length} de ${alertas.length} alertas`}
            </span>
            {hayFiltros && (
              <button
                type="button"
                onClick={limpiar}
                className="inline-flex items-center gap-1 text-accent hover:underline"
              >
                <FilterX className="h-3.5 w-3.5" />
                Limpiar filtros
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => descargarExcel(visibles)}
              title={hayFiltros ? "Descargar en Excel las alertas filtradas" : "Descargar en Excel todas las alertas"}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-muted hover:bg-surface-alt hover:text-foreground"
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </button>
            <a
              href={urlPdf}
              title={hayFiltros ? "Exportar a PDF las alertas filtradas" : "Exportar a PDF todas las alertas"}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-muted hover:bg-surface-alt hover:text-foreground"
            >
              <FileText className="h-3.5 w-3.5" />
              Exportar PDF
            </a>
          </div>
        </div>
      </div>

      {visibles.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
          Ninguna alerta coincide con los filtros.
        </div>
      ) : (
        visibles.map((a) => (
          <AlertCard
            key={a.id}
            alerta={a}
            puedeGestionar={puedeGestionar}
            onReconocer={reconocer}
            onComentar={comentar}
          />
        ))
      )}
    </div>
  );
}

// Tarjeta de una sola alerta.
function AlertCard({
  alerta: a,
  puedeGestionar,
  onReconocer,
  onComentar,
}: {
  alerta: Alert;
  puedeGestionar: boolean;
  onReconocer: (id: number, comentario: string) => Promise<boolean>;
  onComentar: (id: number, comentario: string) => Promise<boolean>;
}) {
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [mostrarComentario, setMostrarComentario] = useState(false);
  const [bitacora, setBitacora] = useState<AccionAlerta[] | null>(null);
  const [cargandoBitacora, setCargandoBitacora] = useState(false);
  const estadoCfg = ESTADO_CONFIG[a.estado];

  async function manejarReconocer() {
    setEnviando(true);
    try {
      await onReconocer(a.id, comentario);
      setComentario("");
      setMostrarComentario(false);
    } finally {
      setEnviando(false);
    }
  }

  async function manejarComentar() {
    if (!comentario.trim()) return;
    setEnviando(true);
    try {
      const ok = await onComentar(a.id, comentario);
      if (ok) {
        setComentario("");
        setMostrarComentario(false);
        if (bitacora) await cargarBitacora();
      }
    } finally {
      setEnviando(false);
    }
  }

  async function cargarBitacora() {
    setCargandoBitacora(true);
    try {
      const res = await fetch(`/api/alerts/${a.id}/acciones`);
      if (res.ok) setBitacora(await res.json());
    } finally {
      setCargandoBitacora(false);
    }
  }

  // Muestra u oculta el historial. Se pide al servidor solo la primera vez que se abre.
  async function alternarBitacora() {
    if (bitacora === null) await cargarBitacora();
    else setBitacora(null);
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">
            {a.hostname} <span className="font-normal text-muted">· {a.custodioNombre}</span>
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-muted">
            <span className="flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {a.area ? `Salió de ${a.area} · ` : ""}
              {a.areaDetectada
                ? `estaba en ${a.areaDetectada}${coordenadas(a) ? ` (${coordenadas(a)})` : ""}`
                : `estaba fuera de las áreas registradas${coordenadas(a) ? `: ${coordenadas(a)}` : ""}`}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {new Date(a.fechaInicio).toLocaleString("es-CL")} · {formatearDuracion(a.duracionMinutos)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${estadoCfg.className}`}>
            {estadoCfg.label}
          </span>
          {a.estado === "abierta" && puedeGestionar && (
            <button
              onClick={manejarReconocer}
              disabled={enviando}
              className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent/90 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              Reconocer
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-4 text-xs">
        {puedeGestionar && (
          <button
            onClick={() => setMostrarComentario((v) => !v)}
            className="text-accent hover:underline"
          >
            {mostrarComentario ? "Cancelar" : "Agregar comentario"}
          </button>
        )}
        <button onClick={alternarBitacora} className="flex items-center gap-1 text-muted hover:text-foreground">
          <History className="h-3.5 w-3.5" />
          {bitacora === null ? "Ver bitácora" : "Ocultar bitácora"}
        </button>
      </div>

      {mostrarComentario && puedeGestionar && (
        <div className="mt-2 flex items-center gap-2">
          <input
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            placeholder={a.estado === "abierta" ? "Comentario al reconocer (opcional)..." : "Nuevo comentario..."}
            maxLength={1000}
            className="w-full rounded-md border border-border bg-surface-alt px-2 py-1.5 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent"
          />
          {a.estado !== "abierta" && (
            <button
              onClick={manejarComentar}
              disabled={enviando || !comentario.trim()}
              className="flex shrink-0 items-center gap-1 rounded-md bg-accent px-3 py-1.5 text-sm text-white hover:bg-accent/90 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Enviar
            </button>
          )}
        </div>
      )}

      {cargandoBitacora && <p className="mt-2 text-xs text-muted">Cargando bitácora...</p>}

      {bitacora !== null && !cargandoBitacora && (
        <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
          {bitacora.length === 0 ? (
            <p className="text-xs text-muted">Sin acciones registradas todavía.</p>
          ) : (
            bitacora.map((acc) => (
              <div key={acc.id} className="text-xs text-muted">
                <span className="font-medium text-foreground">{acc.usuarioNombre ?? "Usuario"}</span>{" "}
                {acc.estadoNuevo
                  ? `cambió el estado de ${acc.estadoAnterior} a ${acc.estadoNuevo}`
                  : "dejó un comentario"}{" "}
                · {new Date(acc.fecha).toLocaleString("es-CL")}
                {acc.comentario && <p className="mt-0.5 text-foreground">“{acc.comentario}”</p>}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
