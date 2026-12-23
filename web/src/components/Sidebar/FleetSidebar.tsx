'use client';

import { useState } from 'react';
import { 
  FleetLiveVehicle, 
  OperationalState 
} from '@/types/fleet';
import { 
  Search, 
  Navigation, 
  Clock, 
  Battery, 
  BatteryLow, 
  WifiOff, 
  Smartphone, 
  FileSpreadsheet, 
  Radio,
  RotateCw,
  Package,
  MessageSquare
} from 'lucide-react';

interface FleetSidebarProps {
  vehicles: FleetLiveVehicle[];
  selectedVehicleId: string | null;
  onSelectVehicle: (driverId: string) => void;
  onOpenHistory: (vehicle: FleetLiveVehicle) => void;
  onOpenDeviceStatus: (vehicle: FleetLiveVehicle) => void;
  onOpenVueltas: (driverId?: string | null) => void;
  onOpenChat: (driverId?: string | null) => void;
  isSimulating: boolean;
  onToggleSimulation: () => void;
}

const FILTER_LABELS: Record<'all' | OperationalState, string> = {
  all: 'Todos',
  en_movimiento: 'En ruta',
  detenido: 'Detenidos',
  sin_senal: 'Sin señal',
  fuera_de_turno: 'Sin turno',
};

function getDriverCustomDotClass(estado?: string | null): string {
  if (estado === 'Cargando') return 'bg-blue-400 animate-pulse';
  if (estado === 'En entrega') return 'bg-purple-400 animate-pulse';
  if (estado === 'En pausa') return 'bg-amber-400';
  if (estado === 'Incidente') return 'bg-red-500 animate-ping';
  return 'bg-emerald-400 animate-pulse';
}

function getDriverCustomTextClass(estado?: string | null): string {
  if (estado === 'Cargando') return 'text-blue-300';
  if (estado === 'En entrega') return 'text-purple-300';
  if (estado === 'En pausa') return 'text-amber-300';
  if (estado === 'Incidente') return 'text-red-400 font-bold';
  return 'text-emerald-300';
}

function formatRelativeTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'hace poco';
    return d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return 'hace poco';
  }
}

export default function FleetSidebar({
  vehicles,
  selectedVehicleId,
  onSelectVehicle,
  onOpenHistory,
  onOpenDeviceStatus,
  onOpenVueltas,
  onOpenChat,
  isSimulating,
  onToggleSimulation,
}: FleetSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | OperationalState>('all');

  const counts = {
    all: vehicles.length,
    en_movimiento: vehicles.filter((v) => v.estado_operativo === 'en_movimiento').length,
    detenido: vehicles.filter((v) => v.estado_operativo === 'detenido').length,
    sin_senal: vehicles.filter((v) => v.estado_operativo === 'sin_senal').length,
    fuera_de_turno: vehicles.filter((v) => v.estado_operativo === 'fuera_de_turno').length,
  };

  const filteredVehicles = vehicles
    .filter((v) => {
      const matchesFilter = activeFilter === 'all' || v.estado_operativo === activeFilter;
      const query = searchQuery.toLowerCase().trim();
      const nombre = (v.conductor_nombre || '').toLowerCase();
      const patente = (v.vehiculo_patente || '').toLowerCase();
      const rut = (v.conductor_rut || '').toLowerCase();
      const matchesSearch = nombre.includes(query) || patente.includes(query) || rut.includes(query);
      return matchesFilter && matchesSearch;
    })
    .sort((a, b) => {
      // Conductores En Ruta siempre primeros en la lista
      const aActive = a.shift_activo || a.estado_operativo === 'en_movimiento' ? 1 : 0;
      const bActive = b.shift_activo || b.estado_operativo === 'en_movimiento' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      return (a.conductor_nombre || '').localeCompare(b.conductor_nombre || '');
    });

  return (
    <aside className="w-full h-full flex flex-col bg-slate-900 md:border-r border-slate-800 text-slate-100 z-10 shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-slate-800">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] flex items-center justify-center text-white shadow-md shadow-[#5B14E5]/30">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h1 className="font-bold text-base leading-tight tracking-tight text-white">GPS Dasai</h1>
              <p className="text-[11px] text-purple-200/75">Panel Central de Monitoreo</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => onOpenVueltas(null)}
              title="Ver registros GPS, vueltas y SG"
              className="px-2.5 py-1 text-xs rounded-full font-semibold transition-all flex items-center gap-1 border bg-gradient-to-r from-[#5B14E5]/30 to-[#FF4FA3]/30 text-pink-200 border-[#FF4FA3]/50 hover:opacity-90"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>GPS / Vueltas</span>
            </button>

            <button
              onClick={onToggleSimulation}
              title={isSimulating ? 'Volver a GPS real en vivo' : 'Activar simulación de demostración'}
              className={`px-2.5 py-1 text-xs rounded-full font-medium transition-all flex items-center gap-1.5 border ${
                isSimulating
                  ? 'bg-amber-500/20 text-amber-400 border-amber-500/50 hover:bg-amber-500/30'
                  : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50 hover:bg-emerald-500/30'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isSimulating ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400 animate-ping'}`} />
              {isSimulating ? 'Demo' : 'En Vivo'}
            </button>
          </div>
        </div>

        {/* Buscador */}
        <div className="relative">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por conductor, patente o RUT..."
            className="w-full pl-9 pr-3 py-2 bg-slate-800/80 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
          />
        </div>

        {/* Filtros rápidos por estado */}
        <div className="flex flex-wrap items-center gap-1.5 mt-3">
          {(['all', 'en_movimiento', 'detenido', 'sin_senal', 'fuera_de_turno'] as const).map((filterKey) => {
            const isActive = activeFilter === filterKey;
            return (
              <button
                key={filterKey}
                onClick={() => setActiveFilter(filterKey)}
                className={`px-2.5 py-1 text-xs rounded-md whitespace-nowrap font-medium transition-all flex items-center gap-1 ${
                  isActive
                    ? 'bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] text-white shadow'
                    : 'bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                }`}
              >
                <span>{FILTER_LABELS[filterKey]}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? 'bg-black/25 text-white' : 'bg-slate-900 text-slate-400'}`}>
                  {counts[filterKey]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Lista de Vehículos */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60 p-2 space-y-1">
        {filteredVehicles.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-xs">
            No se encontraron vehículos o conductores con los criterios actuales.
          </div>
        ) : (
          filteredVehicles.map((vehicle) => {
            const isSelected = vehicle.driver_id === selectedVehicleId;

            return (
              <div
                key={vehicle.driver_id}
                onClick={() => onSelectVehicle(vehicle.driver_id)}
                className={`p-3 rounded-xl cursor-pointer transition-all ${
                  isSelected
                    ? 'bg-[#5B14E5]/20 border border-[#FF4FA3]/55 shadow-lg'
                    : 'bg-slate-800/40 border border-transparent hover:bg-slate-800/80'
                }`}
              >
                {/* Cabecera Tarjeta: Patente y Estado */}
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center space-x-2">
                    <span className="font-mono font-bold text-sm bg-slate-950 px-2 py-0.5 rounded border border-slate-700 text-white tracking-wider">
                      {vehicle.vehiculo_patente || 'SIN PATENTE'}
                    </span>
                    <span className="text-xs text-slate-400 truncate max-w-[140px]">
                      {vehicle.vehiculo_tipo || 'Vehículo de Flota'}
                    </span>
                  </div>

                  {/* Badge de Estado Operativo */}
                  <div className="flex items-center space-x-1.5">
                    {vehicle.shift_activo && vehicle.tiene_gps_real === false ? (
                      <>
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
                        <span className="text-[11px] font-semibold text-amber-300">
                          {vehicle.estado_chofer && vehicle.estado_chofer !== 'En ruta'
                            ? `${vehicle.estado_chofer} • GPS...`
                            : 'Esperando GPS'}
                        </span>
                      </>
                    ) : vehicle.shift_activo && vehicle.estado_chofer ? (
                      <>
                        <span className={`w-2.5 h-2.5 rounded-full ${getDriverCustomDotClass(vehicle.estado_chofer)}`} />
                        <span className={`text-[11px] font-semibold ${getDriverCustomTextClass(vehicle.estado_chofer)}`}>
                          {vehicle.estado_chofer}
                        </span>
                      </>
                    ) : (
                      <>
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${
                            vehicle.estado_operativo === 'en_movimiento'
                              ? 'bg-emerald-400 animate-pulse'
                              : vehicle.estado_operativo === 'detenido'
                              ? 'bg-amber-400'
                              : vehicle.estado_operativo === 'sin_senal'
                              ? 'bg-red-400'
                              : 'bg-slate-500'
                          }`}
                        />
                        <span className="text-[11px] font-semibold text-slate-300 capitalize">
                          {FILTER_LABELS[vehicle.estado_operativo]}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Info Conductor */}
                <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
                  <div className="truncate font-medium">{vehicle.conductor_nombre}</div>
                  <div className="text-[11px] font-mono text-slate-400">{vehicle.conductor_rut}</div>
                </div>

                {/* Telemetría rápida: Velocidad, Batería, Reporte */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                  <div className="flex items-center space-x-1">
                    <Navigation className="w-3.5 h-3.5 text-blue-400 transform" style={{ transform: `rotate(${vehicle.heading}deg)` }} />
                    <span className="font-semibold text-white">{vehicle.speed.toFixed(0)} km/h</span>
                  </div>

                  <div className="flex items-center space-x-1">
                    {vehicle.battery < 20 ? (
                      <BatteryLow className="w-3.5 h-3.5 text-red-400 animate-bounce" />
                    ) : (
                      <Battery className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span className={vehicle.battery < 20 ? 'text-red-400 font-bold' : 'text-slate-300'}>
                      {vehicle.battery}%
                    </span>
                  </div>

                  <div className="flex items-center space-x-1 justify-end">
                    {vehicle.estado_operativo === 'sin_senal' ? (
                      <WifiOff className="w-3.5 h-3.5 text-red-400" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <span className="truncate">{formatRelativeTime(vehicle.ultima_ubicacion)}</span>
                  </div>
                </div>

                {/* Acciones de Tarjeta */}
                <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-800/60">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenVueltas(vehicle.driver_id);
                    }}
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 border transition-colors ${
                      (vehicle.vueltas_hoy || 0) > 0
                        ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 hover:bg-indigo-500/30'
                        : 'bg-slate-800/60 text-slate-400 border-slate-700/60 hover:text-slate-200'
                    }`}
                    title="Ver vueltas y SG registrados hoy"
                  >
                    <Package className="w-3 h-3" />
                    <span>{vehicle.vueltas_hoy || 0} v. • {vehicle.sg_hoy || 0} SG</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenChat(vehicle.driver_id);
                      }}
                      className="p-1 px-2 text-pink-300 hover:text-white bg-[#5B14E5]/25 hover:bg-[#A824C9]/40 border border-[#FF4FA3]/40 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors"
                      title="Abrir chat con este conductor"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Chat</span>
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDeviceStatus(vehicle);
                      }}
                      className="p-1 text-slate-400 hover:text-white hover:bg-slate-700/60 rounded text-[11px] flex items-center gap-1 transition-colors"
                      title="Diagnóstico de dispositivo y batería"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenHistory(vehicle);
                      }}
                      className="p-1 px-2 text-blue-400 hover:text-blue-300 hover:bg-blue-900/40 rounded text-[11px] font-medium flex items-center gap-1 transition-colors"
                      title="Ver historial de ruta y paradas"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Historial</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer de Estado de Sistema */}
      <div className="p-3 bg-slate-950 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
        <div className="flex items-center space-x-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>Red Supabase Realtime</span>
        </div>
        <span className="text-slate-500">v1.0.0 (Chile)</span>
      </div>
    </aside>
  );
}
