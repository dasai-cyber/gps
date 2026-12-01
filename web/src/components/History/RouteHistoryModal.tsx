'use client';

import { useState } from 'react';
import { RouteHistoryData, FleetLiveVehicle } from '@/types/fleet';
import { generateMockHistory } from '@/lib/mockData';
import * as XLSX from 'xlsx';
import { 
  X, 
  Download, 
  MapPin, 
  Gauge, 
  Clock, 
  TrendingUp, 
  Calendar,
  Layers
} from 'lucide-react';

interface RouteHistoryModalProps {
  vehicle: FleetLiveVehicle | null;
  isOpen: boolean;
  onClose: () => void;
  onShowOnMap: (history: RouteHistoryData) => void;
}

export default function RouteHistoryModal({
  vehicle,
  isOpen,
  onClose,
  onShowOnMap,
}: RouteHistoryModalProps) {
  const [selectedDate, setSelectedDate] = useState<string>('2026-11-30');

  if (!isOpen || !vehicle) return null;

  const historyData = generateMockHistory(vehicle);

  // Función para exportar a Excel / CSV
  const handleExportExcel = () => {
    // Formato de tabla plana para exportación profesional
    const rows = historyData.puntos.map((pt, idx) => ({
      '#': idx + 1,
      'Conductor': historyData.conductor_nombre,
      'Patente': historyData.vehiculo_patente,
      'Fecha/Hora': new Date(pt.recorded_at).toLocaleString('es-CL'),
      'Latitud': pt.lat,
      'Longitud': pt.lng,
      'Velocidad (km/h)': pt.speed,
      'Rumbo (°)': pt.heading,
      'Precisión (m)': pt.accuracy,
      'Batería (%)': pt.battery,
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Ruta_GPS');

    // Descargar archivo
    const filename = `Rastreo_${vehicle.vehiculo_patente}_${selectedDate}.xlsx`;
    XLSX.writeFile(workbook, filename);
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-mono font-bold text-sm bg-slate-900 px-2 py-0.5 rounded border border-slate-700 text-white">
                {vehicle.vehiculo_patente || 'Sin Patente'}
              </span>
              <h2 className="font-bold text-base text-white">Historial de Ruta y Telemetría</h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Conductor: {vehicle.conductor_nombre} ({vehicle.conductor_rut})
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Filtro de Fecha */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-800/80 bg-slate-900/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center space-x-2 text-xs">
            <Calendar className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="text-slate-300 font-medium">Fecha:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="flex-1 sm:flex-initial bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-white text-xs focus:ring-1 focus:ring-blue-500 outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                onShowOnMap(historyData);
                onClose();
              }}
              className="flex-1 sm:flex-initial justify-center px-3 py-2 sm:py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium flex items-center space-x-1.5 shadow transition-colors"
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span>Ver en Mapa</span>
            </button>

            <button
              onClick={handleExportExcel}
              className="flex-1 sm:flex-initial justify-center px-3 py-2 sm:py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-medium flex items-center space-x-1.5 shadow transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Excel</span>
            </button>
          </div>
        </div>

        {/* Resumen Métricas */}
        <div className="p-5 grid grid-cols-4 gap-3 bg-slate-950/40 border-b border-slate-800">
          <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/50">
            <div className="flex items-center space-x-1.5 text-slate-400 text-xs mb-1">
              <TrendingUp className="w-3.5 h-3.5 text-blue-400" />
              <span>Distancia</span>
            </div>
            <div className="text-lg font-bold text-white">{historyData.total_km} km</div>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/50">
            <div className="flex items-center space-x-1.5 text-slate-400 text-xs mb-1">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>En movimiento</span>
            </div>
            <div className="text-lg font-bold text-white">{historyData.tiempo_movimiento_minutos} min</div>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/50">
            <div className="flex items-center space-x-1.5 text-slate-400 text-xs mb-1">
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>Tiempo detenido</span>
            </div>
            <div className="text-lg font-bold text-white">{historyData.tiempo_detenido_minutos} min</div>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/50">
            <div className="flex items-center space-x-1.5 text-slate-400 text-xs mb-1">
              <Gauge className="w-3.5 h-3.5 text-purple-400" />
              <span>Vel. Máx / Prom</span>
            </div>
            <div className="text-sm font-bold text-white mt-1">
              {historyData.velocidad_maxima} / {historyData.velocidad_promedio} <span className="text-[10px] text-slate-400">km/h</span>
            </div>
          </div>
        </div>

        {/* Lista de Paradas Detectadas */}
        <div className="p-5 overflow-y-auto flex-1">
          <h3 className="font-semibold text-xs uppercase tracking-wider text-slate-400 mb-3">
            Paradas Registradas ({historyData.paradas.length})
          </h3>

          <div className="space-y-2">
            {historyData.paradas.map((parada, idx) => (
              <div
                key={parada.id}
                className="bg-slate-800/50 border border-slate-700/60 p-3 rounded-xl flex items-center justify-between"
              >
                <div className="flex items-center space-x-3">
                  <div className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-xs border border-amber-500/30">
                    {idx + 1}
                  </div>
                  <div>
                    <div className="font-medium text-xs text-white">
                      {parada.direccion_aproximada || 'Parada prolongada'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Llegada: {new Date(parada.inicio).toLocaleTimeString('es-CL')} - Salida: {new Date(parada.fin).toLocaleTimeString('es-CL')}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <span className="inline-block px-2 py-0.5 rounded bg-amber-950 text-amber-400 border border-amber-800 text-xs font-semibold">
                    {parada.duracion_minutos} min detenido
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
