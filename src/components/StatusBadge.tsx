// La etiqueta de color que muestra el estado de un equipo (Normal, Crítico,
// Sin señal, Fuera de turno, Suspendido).
import { CheckCircle2, XCircle, WifiOff, Moon, Ban } from "lucide-react";
import type { DeviceStatus } from "@/types/device";

const CONFIG: Record<DeviceStatus, { label: string; className: string; icon: typeof CheckCircle2 }> = {
  normal: {
    label: "NORMAL",
    className: "bg-success/15 text-success",
    icon: CheckCircle2,
  },
  alerta: {
    label: "CRÍTICO",
    className: "bg-warning/15 text-warning",
    icon: XCircle,
  },
  sin_senal: {
    label: "SIN SEÑAL",
    className: "bg-danger/15 text-danger",
    icon: WifiOff,
  },
  fuera_de_turno: {
    label: "FUERA DE TURNO",
    className: "bg-muted/20 text-muted",
    icon: Moon,
  },
  suspendido: {
    label: "SUSPENDIDO",
    className: "border border-dashed border-muted/60 text-muted",
    icon: Ban,
  },
};

export function StatusBadge({ estado }: { estado: DeviceStatus }) {
  const { label, className, icon: Icon } = CONFIG[estado];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}
    >
      {label}
      <Icon className="h-3.5 w-3.5" />
    </span>
  );
}
