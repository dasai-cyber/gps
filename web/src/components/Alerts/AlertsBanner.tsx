'use client';

import { useState, useEffect } from 'react';
import { AlertItem } from '@/types/fleet';
import {
  AlertTriangle,
  WifiOff,
  BatteryLow,
  Gauge,
  ChevronDown,
  ChevronUp,
  Check,
  Bell,
  MessageSquare,
  Camera,
  Send,
  Reply,
} from 'lucide-react';

interface AlertsBannerProps {
  alerts: AlertItem[];
  onAcknowledgeAlert: (alertId: string) => void;
  onReplyToAlert: (alert: AlertItem, replyText: string) => Promise<boolean>;
}

export default function AlertsBanner({
  alerts,
  onAcknowledgeAlert,
  onReplyToAlert,
}: AlertsBannerProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [replyingAlertId, setReplyingAlertId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<string>('');
  const [sendingReply, setSendingReply] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const activeAlerts = alerts.filter(
    (a) => !a.atendida && a.detalle?.origen !== 'respuesta_central'
  );

  // Abrir automáticamente si llega un nuevo mensaje o SOS
  useEffect(() => {
    if (activeAlerts.some((a) => a.detalle?.origen === 'chat_conductor' || a.detalle?.origen === 'sos')) {
      setIsExpanded(true);
    }
  }, [activeAlerts.length]);

  if (activeAlerts.length === 0) return null;

  const hasSos = activeAlerts.some((a) => a.detalle?.origen === 'sos');
  const hasOnlyMessages = activeAlerts.every((a) => a.detalle?.origen === 'chat_conductor');

  const handleSendReply = async (e: React.FormEvent, alert: AlertItem) => {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean) return;
    setSendingReply(true);
    try {
      const ok = await onReplyToAlert(alert, clean);
      if (ok) {
        setReplyText('');
        setReplyingAlertId(null);
        setFeedbackMsg('Respuesta enviada al chofer');
        setTimeout(() => setFeedbackMsg(null), 3000);
      }
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="absolute top-14 left-3 right-3 md:left-auto md:top-4 md:right-4 z-[1000] md:max-w-md md:w-full">
      <div
        className={`bg-slate-900/95 backdrop-blur-md border rounded-xl shadow-2xl overflow-hidden text-slate-100 ${
          hasSos
            ? 'border-red-500/70'
            : hasOnlyMessages
            ? 'border-[#A824C9]/70'
            : 'border-red-500/40'
        }`}
      >
        {/* Barra superior de Alertas / Mensajes */}
        <div
          onClick={() => setIsExpanded(!isExpanded)}
          className={`p-3 border-b flex items-center justify-between cursor-pointer transition-colors ${
            hasSos
              ? 'bg-red-950/60 border-red-500/40 hover:bg-red-950/80'
              : hasOnlyMessages
              ? 'bg-gradient-to-r from-[#5B14E5]/40 via-[#A824C9]/35 to-[#FF4FA3]/30 border-[#A824C9]/40 hover:opacity-95'
              : 'bg-red-950/40 border-red-500/30 hover:bg-red-950/60'
          }`}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0 ${
                hasOnlyMessages
                  ? 'bg-gradient-to-br from-[#5B14E5] to-[#FF4FA3]'
                  : 'bg-red-600 animate-pulse'
              }`}
            >
              {hasOnlyMessages ? (
                <MessageSquare className="w-3.5 h-3.5" />
              ) : (
                <Bell className="w-3.5 h-3.5" />
              )}
            </div>
            <div className="min-w-0">
              <span className="font-bold text-xs text-white block">
                {activeAlerts.length}{' '}
                {hasOnlyMessages
                  ? activeAlerts.length === 1
                    ? 'Mensaje de conductor'
                    : 'Mensajes de conductores'
                  : activeAlerts.length === 1
                  ? 'Alerta activa'
                  : 'Alertas activas'}
              </span>
              <p className="text-[11px] text-slate-200/85 truncate">
                {activeAlerts[0]?.detalle?.motivo ||
                  activeAlerts[0]?.detalle?.alerta ||
                  'Incidentes de telemetría'}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-1 text-slate-300 shrink-0 ml-2">
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </div>

        {/* Confirmación rápida */}
        {feedbackMsg && (
          <div className="px-3 py-1.5 bg-emerald-950/80 border-b border-emerald-700/50 text-[11px] text-emerald-300 font-semibold">
            ✓ {feedbackMsg}
          </div>
        )}

        {/* Lista expandida */}
        {isExpanded && (
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-800 p-2 space-y-2">
            {activeAlerts.map((alert) => {
              const origen = alert.detalle?.origen;
              const isChat = origen === 'chat_conductor';
              const isSos = origen === 'sos';
              const isPhoto = origen === 'foto_conductor';
              const canReply = Boolean(alert.driver_id);
              const isReplying = replyingAlertId === alert.id;

              const icon = isSos ? (
                <AlertTriangle className="w-4 h-4 text-red-400 animate-pulse" />
              ) : isChat ? (
                <MessageSquare className="w-4 h-4 text-[#FF4FA3]" />
              ) : isPhoto ? (
                <Camera className="w-4 h-4 text-pink-400" />
              ) : alert.tipo === 'sin_senal' ? (
                <WifiOff className="w-4 h-4 text-red-400" />
              ) : alert.tipo === 'bateria_baja' ? (
                <BatteryLow className="w-4 h-4 text-amber-400" />
              ) : alert.tipo === 'exceso_velocidad' ? (
                <Gauge className="w-4 h-4 text-purple-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-400" />
              );

              const title = isSos
                ? alert.detalle?.motivo || '🚨 EMERGENCIA SOS'
                : isChat
                ? alert.detalle?.motivo || '💬 Mensaje de conductor'
                : isPhoto
                ? alert.detalle?.motivo || '📷 Foto registrada'
                : alert.tipo.replace('_', ' ');

              return (
                <div
                  key={alert.id}
                  className={`p-2.5 rounded-xl space-y-2 ${
                    isSos
                      ? 'bg-red-950/40 border border-red-700/50'
                      : isChat
                      ? 'bg-[#5B14E5]/15 border border-[#A824C9]/40'
                      : 'bg-slate-800/40 border border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start space-x-2.5 min-w-0">
                      <div className="mt-0.5 shrink-0">{icon}</div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-white truncate">{title}</div>
                        <div className="text-xs text-slate-100 mt-0.5 break-words bg-slate-950/60 rounded-lg px-2.5 py-1.5 border border-slate-800/80">
                          {alert.detalle?.alerta || alert.detalle?.motivo || 'Detalle no disponible'}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1">
                          {new Date(alert.created_at).toLocaleTimeString('es-CL')}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 shrink-0">
                      {canReply && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isReplying) {
                              setReplyingAlertId(null);
                              setReplyText('');
                            } else {
                              setReplyingAlertId(alert.id);
                              setReplyText('');
                            }
                          }}
                          className="px-2.5 py-1.5 bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] hover:opacity-95 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 shadow"
                          title="Responder al chofer"
                        >
                          <Reply className="w-3.5 h-3.5" />
                          <span>Responder</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(alert.id)}
                        className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-[11px] flex items-center justify-center gap-1 border border-slate-700 transition-colors"
                        title="Marcar como atendida sin responder"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Atender</span>
                      </button>
                    </div>
                  </div>

                  {/* Caja inline de respuesta directa al chofer */}
                  {isReplying && (
                    <form
                      onSubmit={(e) => handleSendReply(e, alert)}
                      className="flex items-center gap-1.5 pt-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Escribe respuesta para el chofer..."
                        className="flex-1 bg-slate-950 border border-[#A824C9]/70 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF4FA3]"
                        required
                      />
                      <button
                        type="submit"
                        disabled={sendingReply || !replyText.trim()}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] hover:opacity-95 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1 shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{sendingReply ? '...' : 'Enviar'}</span>
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
