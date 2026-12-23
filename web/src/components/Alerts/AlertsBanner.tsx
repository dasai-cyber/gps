'use client';

import { useState, useEffect, useRef } from 'react';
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
  BellRing,
  MessageSquare,
  Camera,
  Send,
  Reply,
  Volume2,
} from 'lucide-react';

interface AlertsBannerProps {
  alerts: AlertItem[];
  onAcknowledgeAlert: (alertId: string) => void;
  onReplyToAlert: (alert: AlertItem, replyText: string) => Promise<boolean>;
  onOpenChat: (driverId?: string | null) => void;
}

function playWebAlertChime(isSos: boolean) {
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isSos ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(isSos ? 980 : 784, ctx.currentTime);
    osc.frequency.setValueAtTime(isSos ? 660 : 1046.5, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch (_) {}
}

export default function AlertsBanner({
  alerts,
  onAcknowledgeAlert,
  onReplyToAlert,
  onOpenChat,
}: AlertsBannerProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<'pendientes' | 'historial'>('pendientes');
  const [replyingAlertId, setReplyingAlertId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<string>('');
  const [sendingReply, setSendingReply] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<string>('default');

  const seenActiveIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotifPermission(Notification.permission);
    }
  }, []);

  const visibleAlerts = alerts.filter((a) => a.detalle?.origen !== 'respuesta_central');
  const activeAlerts = visibleAlerts.filter((a) => !a.atendida);
  const historyAlerts = visibleAlerts.filter((a) => a.atendida).slice(0, 15);

  // Detectar llegada de nuevas notificaciones reales (sonido + abrir panel + notificación de escritorio)
  useEffect(() => {
    if (!initializedRef.current) {
      activeAlerts.forEach((a) => seenActiveIdsRef.current.add(a.id));
      if (activeAlerts.length > 0) {
        setIsExpanded(true);
        setActiveTab('pendientes');
      }
      initializedRef.current = true;
      return;
    }

    const newlyArrived = activeAlerts.filter((a) => !seenActiveIdsRef.current.has(a.id));
    if (newlyArrived.length > 0) {
      newlyArrived.forEach((a) => seenActiveIdsRef.current.add(a.id));
      const latest = newlyArrived[0];
      const isSos = latest.detalle?.origen === 'sos';
      setIsExpanded(true);
      setActiveTab('pendientes');
      playWebAlertChime(isSos);

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(latest.detalle?.motivo || 'Nueva alerta GPS Dasai', {
            body: latest.detalle?.alerta || 'Tienes una notificación nueva de un conductor.',
          });
        } catch (_) {}
      }
    }
  }, [activeAlerts]);

  const requestDesktopNotifications = async () => {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        const res = await Notification.requestPermission();
        setNotifPermission(res);
        playWebAlertChime(false);
        if (res === 'granted') {
          setFeedbackMsg('Avisos de escritorio y sonido activados');
          setTimeout(() => setFeedbackMsg(null), 3000);
        }
      }
    } catch (_) {}
  };

  const hasSos = activeAlerts.some((a) => a.detalle?.origen === 'sos');
  const hasOnlyMessages =
    activeAlerts.length > 0 && activeAlerts.every((a) => a.detalle?.origen === 'chat_conductor');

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

  const listToRender = activeTab === 'pendientes' ? activeAlerts : historyAlerts;

  return (
    <div className="absolute top-14 right-3 md:top-3 md:right-3 z-[1000] max-w-[92vw] sm:max-w-md">
      {/* Estado compacto cuando no hay pendientes y el panel está cerrado */}
      {!isExpanded && activeAlerts.length === 0 ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenChat(null)}
            className="flex items-center gap-1.5 bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] hover:opacity-95 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xl transition-opacity"
            title="Abrir historial de chats con conductores"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Chats</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsExpanded(true);
              setActiveTab(activeAlerts.length > 0 ? 'pendientes' : 'historial');
            }}
            className="flex items-center gap-2 bg-slate-900/90 hover:bg-slate-800 backdrop-blur-md border border-slate-700/80 text-slate-100 text-xs font-semibold px-3.5 py-2 rounded-xl shadow-xl transition-colors"
            title="Ver notificaciones y mensajes de conductores"
          >
            <Bell className="w-4 h-4 text-[#FF4FA3]" />
            <span>Notificaciones</span>
            {historyAlerts.length > 0 && (
              <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded-full">
                {historyAlerts.length}
              </span>
            )}
          </button>
        </div>
      ) : (
        <div
          className={`w-[340px] sm:w-[390px] max-w-[92vw] bg-slate-900/95 backdrop-blur-md border rounded-xl shadow-2xl overflow-hidden text-slate-100 ${
            hasSos
              ? 'border-red-500/70'
              : activeAlerts.length > 0
              ? 'border-[#FF4FA3]/70'
              : 'border-slate-700/90'
          }`}
        >
          {/* Barra superior */}
          <div
            onClick={() => setIsExpanded(!isExpanded)}
            className={`p-3 border-b flex items-center justify-between cursor-pointer transition-colors ${
              hasSos
                ? 'bg-red-950/60 border-red-500/40 hover:bg-red-950/80'
                : activeAlerts.length > 0
                ? 'bg-gradient-to-r from-[#5B14E5]/45 via-[#A824C9]/40 to-[#FF4FA3]/35 border-[#A824C9]/40'
                : 'bg-slate-950/80 border-slate-800 hover:bg-slate-900'
            }`}
          >
            <div className="flex items-center space-x-2.5 min-w-0">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0 ${
                  hasSos
                    ? 'bg-red-600 animate-pulse'
                    : activeAlerts.length > 0
                    ? 'bg-gradient-to-br from-[#5B14E5] to-[#FF4FA3] animate-pulse'
                    : 'bg-slate-800 text-[#FF4FA3]'
                }`}
              >
                {activeAlerts.length > 0 ? (
                  hasOnlyMessages ? (
                    <MessageSquare className="w-3.5 h-3.5" />
                  ) : (
                    <BellRing className="w-3.5 h-3.5" />
                  )
                ) : (
                  <Bell className="w-3.5 h-3.5 text-[#FF4FA3]" />
                )}
              </div>
              <div className="min-w-0">
                <span className="font-bold text-xs text-white block">
                  {activeAlerts.length > 0
                    ? `${activeAlerts.length} ${
                        hasOnlyMessages
                          ? activeAlerts.length === 1
                            ? 'Mensaje nuevo de chofer'
                            : 'Mensajes nuevos de choferes'
                          : activeAlerts.length === 1
                          ? 'Notificación pendiente'
                          : 'Notificaciones pendientes'
                      }`
                    : 'Notificaciones y Mensajes'}
                </span>
                <p className="text-[11px] text-slate-200/80 truncate">
                  {activeAlerts[0]?.detalle?.motivo ||
                    activeAlerts[0]?.detalle?.alerta ||
                    'Sin alertas pendientes • Escuchando en vivo'}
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

          {/* Panel expandido */}
          {isExpanded && (
            <div>
              {/* Pestañas + botón activar avisos/sonido */}
              <div className="px-2.5 py-2 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-950/50">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('pendientes')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      activeTab === 'pendientes'
                        ? 'bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Pendientes ({activeAlerts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('historial')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      activeTab === 'historial'
                        ? 'bg-slate-700 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    Recientes ({historyAlerts.length})
                  </button>
                </div>

                {notifPermission !== 'granted' && (
                  <button
                    type="button"
                    onClick={requestDesktopNotifications}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-pink-300 flex items-center gap-1 border border-slate-700"
                    title="Activar sonido y avisos de escritorio cuando un chofer escriba"
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>Activar avisos</span>
                  </button>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto p-2 space-y-2">
                {listToRender.length === 0 ? (
                  <div className="text-center py-6 px-3 text-xs text-slate-400">
                    {activeTab === 'pendientes'
                      ? 'No hay mensajes ni alertas sin atender. Cuando un chofer escriba desde la APK aparecerá aquí al instante.'
                      : 'Todavía no hay historial reciente de mensajes.'}
                  </div>
                ) : (
                  listToRender.map((alert) => {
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
                              {(alert.detalle?.imagenBase64 || alert.detalle?.previewBase64) && (
                                <button
                                  type="button"
                                  onClick={() => onOpenChat(alert.driver_id || null)}
                                  className="block mt-1.5 rounded-lg overflow-hidden border border-slate-700 hover:opacity-90"
                                  title="Abrir en el chat para ver en grande"
                                >
                                  <img
                                    src={alert.detalle.imagenBase64 || alert.detalle.previewBase64}
                                    alt="Foto enviada por chofer"
                                    className="max-h-32 w-full object-cover"
                                  />
                                </button>
                              )}
                              <div className="text-xs text-slate-100 mt-0.5 break-words bg-slate-950/60 rounded-lg px-2.5 py-1.5 border border-slate-800/80">
                                {alert.detalle?.alerta || alert.detalle?.motivo || 'Detalle no disponible'}
                              </div>
                              {alert.detalle?.respuesta_central && (
                                <div className="text-[11px] text-emerald-300 mt-1">
                                  ↳ Respondido: &ldquo;{alert.detalle.respuesta_central}&rdquo;
                                </div>
                              )}
                              <div className="text-[10px] text-slate-400 mt-1">
                                {new Date(alert.created_at).toLocaleString('es-CL', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col gap-1.5 shrink-0">
                            {canReply && (
                              <>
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
                                  title="Responder rápido aquí mismo"
                                >
                                  <Reply className="w-3.5 h-3.5" />
                                  <span>Responder</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onOpenChat(alert.driver_id || null)}
                                  className="px-2.5 py-1 bg-[#5B14E5]/25 hover:bg-[#A824C9]/40 text-purple-200 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 border border-[#A824C9]/50 transition-colors"
                                  title="Abrir historial completo de chat con este chofer"
                                >
                                  <MessageSquare className="w-3 h-3" />
                                  <span>Chat</span>
                                </button>
                              </>
                            )}

                            {!alert.atendida && (
                              <button
                                type="button"
                                onClick={() => onAcknowledgeAlert(alert.id)}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-[11px] flex items-center justify-center gap-1 border border-slate-700 transition-colors"
                                title="Marcar como atendida"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Atender</span>
                              </button>
                            )}
                          </div>
                        </div>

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
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
