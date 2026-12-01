'use client';

import { useState } from 'react';
import { AlertItem } from '@/types/fleet';
import { 
  AlertTriangle, 
  WifiOff, 
  BatteryLow, 
  Gauge, 
  ChevronDown, 
  ChevronUp, 
  Check, 
  Bell 
} from 'lucide-react';

interface AlertsBannerProps {
  alerts: AlertItem[];
  onAcknowledgeAlert: (alertId: string) => void;
}

export default function AlertsBanner({ alerts, onAcknowledgeAlert }: AlertsBannerProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const activeAlerts = alerts.filter((a) => !a.atendida);

  if (activeAlerts.length === 0) return null;

  return (
    <div className="absolute top-14 left-3 right-3 md:left-auto md:top-4 md:right-4 z-[1000] md:max-w-md md:w-full">
      <div className="bg-slate-900/95 backdrop-blur-md border border-red-500/40 rounded-xl shadow-2xl overflow-hidden text-slate-100">
        {/* Barra superior de Alertas */}
        <div 
          onClick={() => setIsExpanded(!isExpanded)}
          className="p-3 bg-red-950/40 border-b border-red-500/30 flex items-center justify-between cursor-pointer hover:bg-red-950/60 transition-colors"
        >
          <div className="flex items-center space-x-2.5">
            <div className="w-6 h-6 rounded-full bg-red-600 flex items-center justify-center text-white animate-pulse">
              <Bell className="w-3.5 h-3.5" />
            </div>
            <div>
              <span className="font-bold text-xs text-red-200">
                {activeAlerts.length} {activeAlerts.length === 1 ? 'Alerta crítica activa' : 'Alertas críticas activas'}
              </span>
              <p className="text-[10px] text-red-300/80">
                {activeAlerts[0]?.detalle?.motivo || activeAlerts[0]?.detalle?.alerta || 'Incidentes de telemetría'}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-1 text-slate-400">
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </div>

        {/* Lista expandida de Alertas */}
        {isExpanded && (
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-800 p-2 space-y-1">
            {activeAlerts.map((alert) => {
              const icon = 
                alert.tipo === 'sin_senal' ? <WifiOff className="w-4 h-4 text-red-400" /> :
                alert.tipo === 'bateria_baja' ? <BatteryLow className="w-4 h-4 text-amber-400" /> :
                alert.tipo === 'exceso_velocidad' ? <Gauge className="w-4 h-4 text-purple-400" /> :
                <AlertTriangle className="w-4 h-4 text-red-400" />;

              return (
                <div key={alert.id} className="p-2.5 rounded-lg bg-slate-800/40 flex items-center justify-between">
                  <div className="flex items-start space-x-2.5">
                    <div className="mt-0.5">{icon}</div>
                    <div>
                      <div className="font-semibold text-xs text-white capitalize">
                        {alert.tipo.replace('_', ' ')}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {alert.detalle?.alerta || alert.detalle?.motivo || 'Detalle no disponible'}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {new Date(alert.created_at).toLocaleTimeString('es-CL')}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => onAcknowledgeAlert(alert.id)}
                    className="p-1 px-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded text-[11px] flex items-center space-x-1 border border-slate-700 transition-colors"
                    title="Marcar como atendida"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Atender</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
