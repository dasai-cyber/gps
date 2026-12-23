'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { FleetLiveVehicle, AlertItem } from '@/types/fleet';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { X, Send, MessageSquare, Search, ChevronLeft, Truck } from 'lucide-react';

interface DriverChatDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  vehicles: FleetLiveVehicle[];
  initialDriverId: string | null;
  allAlerts: AlertItem[];
  onSendCentralMessage: (vehicle: FleetLiveVehicle, text: string) => Promise<boolean>;
}

interface ChatBubble {
  id: string;
  sender: 'driver' | 'central';
  text: string;
  createdAt: string;
  imageUrl?: string | null;
}

export default function DriverChatDrawer({
  isOpen,
  onClose,
  vehicles,
  initialDriverId,
  allAlerts,
  onSendCentralMessage,
}: DriverChatDrawerProps) {
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(initialDriverId);
  const [searchDriver, setSearchDriver] = useState<string>('');
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedDriverId(initialDriverId || null);
    }
  }, [isOpen, initialDriverId]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.driver_id === selectedDriverId) || null,
    [vehicles, selectedDriverId]
  );

  // Resumen de última actividad de chat por conductor (desde alerts)
  const chatMetaByDriver = useMemo(() => {
    const map = new Map<string, { lastText: string; lastTime: string; unread: number }>();
    allAlerts.forEach((a) => {
      const origen = a.detalle?.origen;
      if (
        !a.driver_id ||
        (origen !== 'chat_conductor' && origen !== 'respuesta_central' && origen !== 'foto_conductor')
      ) {
        return;
      }
      const cur = map.get(a.driver_id);
      const isUnread = (origen === 'chat_conductor' || origen === 'foto_conductor') && !a.atendida;
      if (!cur) {
        map.set(a.driver_id, {
          lastText: (origen === 'respuesta_central' ? 'Tú: ' : '') + (a.detalle?.alerta || ''),
          lastTime: a.created_at,
          unread: isUnread ? 1 : 0,
        });
      } else {
        if (isUnread) cur.unread += 1;
        if (new Date(a.created_at).getTime() > new Date(cur.lastTime).getTime()) {
          cur.lastText = (origen === 'respuesta_central' ? 'Tú: ' : '') + (a.detalle?.alerta || '');
          cur.lastTime = a.created_at;
        }
      }
    });
    return map;
  }, [allAlerts]);

  // Lista de conductores ordenada: primero los que tienen chat reciente / sin leer, luego en ruta
  const sortedDrivers = useMemo(() => {
    const q = searchDriver.trim().toLowerCase();
    return vehicles
      .filter((v) => {
        if (!q) return true;
        return (
          (v.conductor_nombre || '').toLowerCase().includes(q) ||
          (v.vehiculo_patente || '').toLowerCase().includes(q) ||
          (v.conductor_rut || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ma = chatMetaByDriver.get(a.driver_id);
        const mb = chatMetaByDriver.get(b.driver_id);
        const ua = ma?.unread || 0;
        const ub = mb?.unread || 0;
        if (ua !== ub) return ub - ua;
        const ta = ma?.lastTime ? new Date(ma.lastTime).getTime() : 0;
        const tb = mb?.lastTime ? new Date(mb.lastTime).getTime() : 0;
        if (ta !== tb) return tb - ta;
        const aa = a.shift_activo ? 1 : 0;
        const ab = b.shift_activo ? 1 : 0;
        if (aa !== ab) return ab - aa;
        return (a.conductor_nombre || '').localeCompare(b.conductor_nombre || '');
      });
  }, [vehicles, searchDriver, chatMetaByDriver]);

  // Cargar conversación completa del conductor seleccionado
  useEffect(() => {
    if (!isOpen || !selectedDriverId || !isSupabaseConfigured || !supabase) {
      setMessages([]);
      return;
    }

    const loadThread = async () => {
      setLoadingMsgs(true);
      try {
        const { data, error } = await supabase!
          .from('alerts')
          .select('id, detalle, created_at')
          .eq('driver_id', selectedDriverId)
          .order('created_at', { ascending: false })
          .limit(80);

        if (!error && data) {
          const thread: ChatBubble[] = data
            .filter(
              (row: any) =>
                row.detalle?.origen === 'chat_conductor' ||
                row.detalle?.origen === 'respuesta_central' ||
                row.detalle?.origen === 'foto_conductor'
            )
            .reverse()
            .map((row: any) => ({
              id: String(row.id),
              sender: row.detalle?.origen === 'respuesta_central' ? 'central' : 'driver',
              text: String(row.detalle?.alerta || ''),
              createdAt: row.created_at,
              imageUrl: row.detalle?.imagenBase64 || row.detalle?.previewBase64 || null,
            }));
          setMessages(thread);
        }
      } finally {
        setLoadingMsgs(false);
      }
    };

    loadThread();
    const poll = setInterval(loadThread, 5000);

    const ch = supabase
      .channel(`central-chat-${selectedDriverId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'alerts', filter: `driver_id=eq.${selectedDriverId}` },
        (payload: any) => {
          const row = payload.new;
          if (
            row?.detalle?.origen === 'chat_conductor' ||
            row?.detalle?.origen === 'respuesta_central' ||
            row?.detalle?.origen === 'foto_conductor'
          ) {
            loadThread();
          }
        }
      )
      .subscribe();

    return () => {
      clearInterval(poll);
      supabase?.removeChannel(ch);
    };
  }, [isOpen, selectedDriverId]);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  }, [messages.length, selectedDriverId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || !selectedVehicle) return;
    setSending(true);
    try {
      const ok = await onSendCentralMessage(selectedVehicle, clean);
      if (ok) {
        setMessages((prev) => [
          ...prev,
          { id: `local-${Date.now()}`, sender: 'central', text: clean, createdAt: new Date().toISOString() },
        ]);
        setDraft('');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1150] flex justify-end bg-black/55 backdrop-blur-xs">
      <div className="w-full max-w-md h-full bg-slate-900 border-l border-slate-800 text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Cabecera */}
        <div className="p-4 border-b border-slate-800 bg-gradient-to-r from-[#5B14E5]/35 via-[#A824C9]/30 to-[#FF4FA3]/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {selectedVehicle && (
              <button
                type="button"
                onClick={() => setSelectedDriverId(null)}
                className="p-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 text-slate-200 shrink-0"
                title="Ver todos los chats"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#5B14E5] to-[#FF4FA3] flex items-center justify-center text-white shrink-0 shadow">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-white truncate">
                {selectedVehicle ? selectedVehicle.conductor_nombre : 'Chats con Conductores'}
              </h3>
              <p className="text-[11px] text-purple-200/80 truncate">
                {selectedVehicle
                  ? `${selectedVehicle.vehiculo_patente} • ${selectedVehicle.shift_activo ? 'En ruta' : 'Sin turno'}`
                  : 'Historial guardado • Escribe a cualquier chofer'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Vista 1: Lista de Conductores / Conversaciones */}
        {!selectedVehicle ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="p-3 border-b border-slate-800 bg-slate-950/60">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchDriver}
                  onChange={(e) => setSearchDriver(e.target.value)}
                  placeholder="Buscar chofer o patente..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF4FA3]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70 p-2 space-y-1">
              {sortedDrivers.map((v) => {
                const meta = chatMetaByDriver.get(v.driver_id);
                return (
                  <button
                    key={v.driver_id}
                    type="button"
                    onClick={() => setSelectedDriverId(v.driver_id)}
                    className="w-full p-3 rounded-xl bg-slate-950/50 hover:bg-slate-800/80 border border-transparent hover:border-[#A824C9]/40 text-left flex items-center justify-between gap-2.5 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[11px] bg-slate-900 border border-slate-700 px-1.5 py-0.5 rounded text-purple-200 shrink-0">
                          {v.vehiculo_patente}
                        </span>
                        <span className="font-bold text-xs text-white truncate">{v.conductor_nombre}</span>
                        {v.shift_activo && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="En turno" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-1">
                        {meta?.lastText || 'Sin mensajes todavía • Toca para iniciar chat'}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {meta?.lastTime && (
                        <span className="text-[10px] text-slate-500">
                          {new Date(meta.lastTime).toLocaleTimeString('es-CL', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                      {meta && meta.unread > 0 ? (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#FF4FA3] text-white text-[10px] font-black flex items-center justify-center">
                          {meta.unread}
                        </span>
                      ) : (
                        <Truck className="w-3.5 h-3.5 text-slate-600" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* Vista 2: Hilo de conversación 2-vías */
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-950/50">
              {loadingMsgs && messages.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">Cargando conversación...</div>
              ) : messages.length === 0 ? (
                <div className="text-center py-10 px-4 text-xs text-slate-400">
                  Aún no hay mensajes con <strong>{selectedVehicle.conductor_nombre}</strong>. Escribe abajo y le llegará en vivo a su app móvil.
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.sender === 'central' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs shadow ${
                        m.sender === 'central'
                          ? 'bg-gradient-to-r from-[#5B14E5] to-[#A824C9] text-white rounded-br-sm'
                          : 'bg-slate-800 border border-slate-700 text-slate-100 rounded-bl-sm'
                      }`}
                    >
                      {m.sender === 'driver' && (
                        <div className="text-[10px] font-bold text-[#FF4FA3] mb-0.5">
                          {selectedVehicle.conductor_nombre}
                        </div>
                      )}
                      {m.imageUrl && (
                        <button
                          type="button"
                          onClick={() => setZoomImageUrl(m.imageUrl || null)}
                          className="block mb-1.5 rounded-xl overflow-hidden border border-slate-600/80 hover:opacity-95 transition-opacity"
                          title="Clic para ampliar imagen"
                        >
                          <img
                            src={m.imageUrl}
                            alt="Imagen enviada por conductor"
                            className="max-h-56 w-full object-cover rounded-xl"
                          />
                        </button>
                      )}
                      <div className="break-words">{m.text}</div>
                      <div
                        className={`text-[10px] text-right mt-1 ${
                          m.sender === 'central' ? 'text-white/75' : 'text-slate-400'
                        }`}
                      >
                        {new Date(m.createdAt).toLocaleString('es-CL', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-3 border-t border-slate-800 bg-slate-900 flex items-center gap-2"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Escribir a ${selectedVehicle.conductor_nombre.split(' ')[0]}...`}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#FF4FA3]"
                required
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] hover:opacity-95 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1.5 shadow"
              >
                <Send className="w-4 h-4" />
                <span>{sending ? '...' : 'Enviar'}</span>
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Lightbox para ampliar imagen enviada por el conductor */}
      {zoomImageUrl && (
        <div
          onClick={() => setZoomImageUrl(null)}
          className="fixed inset-0 z-[1250] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="relative max-w-2xl w-full flex flex-col items-center">
            <button
              type="button"
              onClick={() => setZoomImageUrl(null)}
              className="self-end mb-2 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={zoomImageUrl}
              alt="Imagen ampliada"
              className="max-h-[84dvh] max-w-full object-contain rounded-2xl shadow-2xl border border-slate-700"
            />
          </div>
        </div>
      )}
    </div>
  );
}
