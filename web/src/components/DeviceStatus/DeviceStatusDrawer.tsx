'use client';

import { FleetLiveVehicle } from '@/types/fleet';
import { 
  X, 
  Smartphone, 
  ShieldCheck, 
  AlertTriangle, 
  BatteryCharging, 
  Cpu, 
  Radio
} from 'lucide-react';

interface DeviceStatusDrawerProps {
  vehicle: FleetLiveVehicle | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function DeviceStatusDrawer({
  vehicle,
  isOpen,
  onClose,
}: DeviceStatusDrawerProps) {
  if (!isOpen || !vehicle) return null;

  const isAndroid = vehicle.device_os === 'android';
  const hasAlwaysPermission = vehicle.permiso_ubicacion === 'always';
  const isBatteryOptimized = vehicle.ahorro_bateria === 'ignoring_battery_optimizations';

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[90dvh] text-slate-100 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-white">Diagnóstico de Dispositivo Móvil</h2>
              <p className="text-[11px] text-slate-400">
                {vehicle.conductor_nombre} • {vehicle.vehiculo_patente || 'Sin vehículo asignado'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Ficha del Dispositivo */}
          <div className="bg-slate-800/60 p-3.5 rounded-xl border border-slate-700/60 space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-slate-400" />
                Sistema Operativo:
              </span>
              <span className="font-semibold text-white capitalize">
                {isAndroid ? '🤖 Android (Foreground Service)' : '🍎 Apple iOS (Location Updates)'}
              </span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-slate-400">Versión de App:</span>
              <span className="font-mono text-slate-200">{vehicle.version_app || '1.0.0'}</span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-slate-400">Último Heartbeat:</span>
              <span className="text-slate-300">
                {vehicle.ultimo_heartbeat ? new Date(vehicle.ultimo_heartbeat).toLocaleTimeString('es-CL') : 'N/A'}
              </span>
            </div>
          </div>

          {/* Permisos de Ubicación */}
          <div className="bg-slate-800/40 p-3.5 rounded-xl border border-slate-700/60">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-300">Permiso de Ubicación:</span>
              {hasAlwaysPermission ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-950 text-emerald-400 border border-emerald-800 gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Concedido ("Permitir Siempre")
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-950 text-rose-400 border border-rose-800 gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Riesgo: Solo al usar app
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Para garantizar que el rastreo continúe con la pantalla bloqueada, el sistema operativo requiere permiso "Permitir siempre".
            </p>
          </div>

          {/* Optimización de Batería */}
          <div className="bg-slate-800/40 p-3.5 rounded-xl border border-slate-700/60">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-300">Ahorro de Batería:</span>
              {isBatteryOptimized ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-950 text-emerald-400 border border-emerald-800 gap-1">
                  <BatteryCharging className="w-3.5 h-3.5" />
                  Excluido (Rastreo Óptimo)
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-950 text-amber-400 border border-amber-800 gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Ahorro Activo (Peligro cierre)
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              En fabricantes como Xiaomi (MIUI), Samsung (OneUI) y Huawei, el sistema cierra procesos en segundo plano a menos que la app esté explícitamente sin restricciones.
            </p>
          </div>

          {/* Estado GPS y Antena */}
          <div className="bg-slate-800/40 p-3.5 rounded-xl border border-slate-700/60 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Radio className="w-4 h-4 text-blue-400" />
              <span className="text-xs text-slate-300">Antena GPS Hardware:</span>
            </div>
            <span className={`text-xs font-semibold ${vehicle.gps_enabled !== false ? 'text-emerald-400' : 'text-red-400'}`}>
              {vehicle.gps_enabled !== false ? 'Encendido y Calibrado' : 'Desactivado por usuario'}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-950 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
