"use client";

// Pantalla de Equipos: la tabla y el botón para agregar o editar un equipo.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import type { Device } from "@/types/device";
import { DeviceTable } from "./DeviceTable";
import { DeviceFormModal } from "./DeviceFormModal";

export function DevicesClient({
  devicesIniciales,
  areas,
  puedeEditar,
}: {
  devicesIniciales: Device[];
  areas: string[];
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const [devices, setDevices] = useState(devicesIniciales);
  // Si el servidor manda una lista nueva (al actualizar la pantalla), se usa esa.
  const [ultimosDelServidor, setUltimosDelServidor] = useState(devicesIniciales);
  if (ultimosDelServidor !== devicesIniciales) {
    setUltimosDelServidor(devicesIniciales);
    setDevices(devicesIniciales);
  }
  const [editando, setEditando] = useState<Device | null>(null);
  const [modalAbierto, setModalAbierto] = useState(false);

  // Al guardar: si el equipo ya estaba, lo reemplaza; si es nuevo, lo pone primero.
  function onSaved(equipo: Device) {
    setDevices((prev) => {
      const existe = prev.some((d) => d.id === equipo.id);
      return existe ? prev.map((d) => (d.id === equipo.id ? equipo : d)) : [equipo, ...prev];
    });
    setModalAbierto(false);
    setEditando(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Inventario de equipos</h1>
          <p className="text-sm text-muted">{devices.length} equipos registrados</p>
        </div>
        {puedeEditar && (
          <button
            onClick={() => {
              setEditando(null);
              setModalAbierto(true);
            }}
            className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/90"
          >
            <Plus className="h-4 w-4" />
            Agregar equipo
          </button>
        )}
      </div>

      <DeviceTable
        devices={devices}
        areas={areas}
        pageSize={10}
        // Esta página no tiene mapa: se abre /map enfocado en el equipo.
        onSeleccionar={(d) => router.push(`/map?equipo=${encodeURIComponent(d.id)}`)}
        puedeComentar={puedeEditar}
        puedeEditar={puedeEditar}
        onEdit={
          puedeEditar
            ? (d) => {
                setEditando(d);
                setModalAbierto(true);
              }
            : undefined
        }
      />

      {modalAbierto && (
        <DeviceFormModal
          device={editando}
          onClose={() => setModalAbierto(false)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}
