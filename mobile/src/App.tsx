import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Network } from '@capacitor/network';
import { Device } from '@capacitor/device';
import {
  Battery,
  Wifi,
  WifiOff,
  AlertTriangle,
  HelpCircle,
  LogOut,
  Truck,
  ShieldAlert,
  Package,
  Plus,
  Trash2,
  RotateCw,
  CheckCircle2,
  Map as MapIcon,
  LayoutGrid,
  Settings,
  MessageSquare,
  Camera,
  MapPin,
  Gauge,
  Mail,
  Target,
  X,
  Send,
  Pencil,
  Copy,
  Check,
  Play,
  Square,
  Image as ImageIcon,
} from 'lucide-react';
import logoImg from './assets/logo.png';
import DriverMapView from './components/DriverMapView';

interface GpsBackgroundPlugin {
  saveSession(options: {
    driverId: string;
    driverRut: string;
    driverName: string;
    patente: string;
    vehiculoTipo: string;
  }): Promise<void>;
  clearSession(): Promise<void>;
  startTracking(options: {
    shiftId: string;
    patente: string;
    supabaseUrl: string;
    supabaseKey: string;
    driverId: string;
    driverRut: string;
    driverName: string;
    vehiculoTipo: string;
  }): Promise<{ started: boolean; needsPermission?: boolean; shiftId?: string }>;
  stopTracking(): Promise<{ stopped: boolean }>;
  showChatNotification(options: { id: string; title: string; body: string }): Promise<{ shown: boolean }>;
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  getAppVersion(): Promise<{ versionCode: number; versionName: string }>;
  getState(): Promise<{
    isActive: boolean;
    shiftId: string;
    driverId: string;
    driverRut: string;
    driverName: string;
    patente: string;
    vehiculoTipo: string;
    lastSpeed: number;
    lastAccuracy: number;
    lastBattery: number;
    lastSentTime: string;
    pendingCount: number;
  }>;
}

const GpsBackground = registerPlugin<GpsBackgroundPlugin>('GpsBackground');
const HAS_NATIVE_BG_SERVICE =
  Capacitor.isNativePlatform() &&
  Capacitor.getPlatform() === 'android' &&
  Capacitor.isPluginAvailable('GpsBackground');

const SUPABASE_URL = 'https://leywfiyfluizgkhjxtxl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_voRcDIR5lq7u9Wv6Sv86-Q_r2lhk8N-';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

interface StoredSession {
  driverId: string;
  driverRut: string;
  driverName: string;
  selectedPatente: string;
  vehiculoTipo: string;
}

interface StoredShift {
  shiftId: string;
  driverId: string;
  patente: string;
  startedAt: string;
}

interface ShiftVuelta {
  id: string;
  shift_id: string;
  driver_id: string;
  patente: string;
  numero_vuelta: number;
  cantidad_sg: number;
  observacion?: string;
  created_at: string;
}

interface TelemetryPoint {
  shift_id: string;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  accuracy: number;
  battery: number;
  is_charging: boolean;
  recorded_at: string;
}

const DRIVER_STATES = [
  { id: 'En ruta', label: 'En ruta', desc: 'Circulando hacia destino', color: 'bg-emerald-500' },
  { id: 'Cargando', label: 'Cargando', desc: 'En bodega o local cargando', color: 'bg-blue-500' },
  { id: 'En entrega', label: 'En entrega', desc: 'Entregando pedidos al cliente', color: 'bg-purple-500' },
  { id: 'Colación', label: 'Colación / Pausa', desc: 'Detención temporal autorizada', color: 'bg-amber-500' },
  { id: 'Incidencia', label: 'Incidencia en ruta', desc: 'Tráfico, falla o demora', color: 'bg-red-500' },
];

function readStoredJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

// Validación Módulo 11 de RUT Chileno
function validarRutChileno(rutCompleto: string): boolean {
  const clean = rutCompleto.replace(/[^0-9kK]/g, '').toUpperCase();
  if (clean.length < 8) return false;
  const cuerpo = clean.slice(0, -1);
  const dv = clean.slice(-1);

  let suma = 0;
  let mul = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += parseInt(cuerpo[i], 10) * mul;
    mul = mul < 7 ? mul + 1 : 2;
  }
  const res = 11 - (suma % 11);
  const dvEsperado = res === 11 ? '0' : res === 10 ? 'K' : res.toString();
  return dv === dvEsperado;
}

function formatRutInput(val: string): string {
  const clean = val.replace(/[^0-9kK]/g, '').toUpperCase();
  if (clean.length <= 1) return clean;
  const dv = clean.slice(-1);
  const cuerpo = clean.slice(0, -1);
  let formatted = '';
  for (let i = 0; i < cuerpo.length; i++) {
    if (i > 0 && (cuerpo.length - i) % 3 === 0) formatted += '.';
    formatted += cuerpo[i];
  }
  return `${formatted}-${dv}`;
}

// Fecha y hora exacta de Chile (America/Santiago)
function getChileDateTime(dateInput?: Date | string) {
  const d = dateInput ? new Date(dateInput) : new Date();
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const fecha = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(validDate);
  const hora = new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(validDate);
  const horaExacta = new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(validDate);
  return { fecha, hora, horaExacta, iso: validDate.toISOString() };
}

// Comprimir foto para guardarla liviana en el registro de OpsDasai (categoría gps)
function compressImageToBase64(file: File, maxDim = 640, quality = 0.65): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            let w = img.width;
            let h = img.height;
            if (w > maxDim || h > maxDim) {
              if (w >= h) {
                h = Math.round((h * maxDim) / w);
                w = maxDim;
              } else {
                w = Math.round((w * maxDim) / h);
                h = maxDim;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(null);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch (_) {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = String(reader.result || '');
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    } catch (_) {
      resolve(null);
    }
  });
}

export default function App() {
  // Hidratación síncrona desde localStorage (cero parpadeo al reabrir)
  const initialSession = readStoredJSON<StoredSession>('gps_driver_session');
  const initialShift = readStoredJSON<StoredShift>('gps_active_shift');

  // Estado de Sesión
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => Boolean(initialSession?.driverId && initialSession?.driverRut));
  const [driverRut, setDriverRut] = useState<string>(() => initialSession?.driverRut || '');
  const [driverPin, setDriverPin] = useState('');
  const [driverName, setDriverName] = useState<string>(() => initialSession?.driverName || 'Conductor');
  const [driverId, setDriverId] = useState<string>(() => initialSession?.driverId || '');
  const [loginError, setLoginError] = useState('');

  // Estado de Turno y Vehículo
  const [isShiftActive, setIsShiftActive] = useState<boolean>(() => Boolean(initialShift?.shiftId));
  const [activeShiftId, setActiveShiftId] = useState<string | null>(() => initialShift?.shiftId || null);
  const [selectedPatente, setSelectedPatente] = useState<string>(() => initialSession?.selectedPatente || initialShift?.patente || '');
  const [vehiculoTipo, setVehiculoTipo] = useState<string>(() => initialSession?.vehiculoTipo || 'Vehículo de Flota');
  const [driverStatus, setDriverStatus] = useState<string>(() => localStorage.getItem('gps_driver_status') || 'En ruta');

  // Vista activa: Widgets vs Mapa (estilo WiaTag)
  const [activeView, setActiveView] = useState<'widgets' | 'map'>('widgets');

  // Telemetría & Posición en Vivo
  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number }>({ lat: -33.4489, lng: -70.6693 });
  const [gpsAccuracy, setGpsAccuracy] = useState<number>(6);
  const [speedKmh, setSpeedKmh] = useState<number>(0);
  const [batteryLevel, setBatteryLevel] = useState<number>(95);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(0);
  const [lastSentTimestamp, setLastSentTimestamp] = useState<number | null>(null);
  const [secondsSinceLastMsg, setSecondsSinceLastMsg] = useState<number | null>(null);
  const [lastTransmittedTime, setLastTransmittedTime] = useState<string>('Sin envíos');

  // Hojas / Modales
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [showBatteryGuide, setShowBatteryGuide] = useState(false);
  const [showVueltasSheet, setShowVueltasSheet] = useState(false);
  const [showEstadoSheet, setShowEstadoSheet] = useState(false);
  const [showChatSheet, setShowChatSheet] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState<'samsung' | 'xiaomi' | 'huawei' | 'motorola'>('samsung');

  // Toast de confirmación rápida
  const [toastMsg, setToastMsg] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);

  // Control de Vueltas y SG
  const [vueltas, setVueltas] = useState<ShiftVuelta[]>([]);
  const [sgInput, setSgInput] = useState<string>('');
  const [obsInput, setObsInput] = useState<string>('');
  const [savingVuelta, setSavingVuelta] = useState<boolean>(false);
  const [editingVueltaId, setEditingVueltaId] = useState<string | null>(null);
  const [editSgVal, setEditSgVal] = useState<string>('');
  const [editObsVal, setEditObsVal] = useState<string>('');

  // Chat / Mensaje a Central (bidireccional en tiempo real con lectura persistente + fotos)
  const [chatText, setChatText] = useState<string>('');
  const [sendingChat, setSendingChat] = useState<boolean>(false);
  const [chatMessages, setChatMessages] = useState<
    Array<{ id: string; sender: 'driver' | 'central'; text: string; time: string; imageUrl?: string | null }>
  >([]);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [showPhotoSourceSheet, setShowPhotoSourceSheet] = useState<boolean>(false);
  const [pendingPhoto, setPendingPhoto] = useState<{
    fileName: string;
    tamanoKb: number;
    previewBase64: string;
    caption: string;
  } | null>(null);
  const [sendingPhoto, setSendingPhoto] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [latestUnreadCentral, setLatestUnreadCentral] = useState<{ id: string; text: string; time: string } | null>(null);

  // Referencias
  const trackingIntervalRef = useRef<any>(null);
  const lastLocationRef = useRef<{ lat: number; lng: number; time: number } | null>(null);
  const lastNativeTimeStrRef = useRef<string>('');
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const lastOpsLocSyncRef = useRef<number>(0);
  const alertedCentralIdsRef = useRef<Set<string>>(new Set());
  const chatSheetOpenRef = useRef<boolean>(false);
  const chatScrollEndRef = useRef<HTMLDivElement | null>(null);
  const refreshChatRef = useRef<(() => Promise<void>) | null>(null);
  const audioCtxRef = useRef<any>(null);

  // Desbloquear AudioContext en el primer toque del conductor (requerido por Android WebView)
  useEffect(() => {
    const unlockAudio = () => {
      try {
        const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
      } catch (_) {}
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('touchstart', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
    };
  }, []);

  const playChimeAndVibrate = () => {
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([280, 110, 280, 110, 220]);
      }
    } catch (_) {}
    try {
      const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.setValueAtTime(1046.5, now + 0.11);
      osc.frequency.setValueAtTime(1318.5, now + 0.22);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.48);
    } catch (_) {}
  };

  const markCentralMessagesRead = (msgs: Array<{ id: string; sender: 'driver' | 'central' }>, drvId: string) => {
    if (!drvId) return;
    try {
      const key = `gps_read_central_ids_${drvId}`;
      const prev: string[] = JSON.parse(localStorage.getItem(key) || '[]');
      const set = new Set<string>(prev);
      msgs.forEach((m) => {
        if (m.sender === 'central') set.add(m.id);
      });
      localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-120)));
    } catch (_) {}
    setUnreadChatCount(0);
    setLatestUnreadCentral(null);
  };

  useEffect(() => {
    chatSheetOpenRef.current = showChatSheet;
    if (showChatSheet) {
      refreshChatRef.current?.();
      markCentralMessagesRead(chatMessages, driverId);
      setTimeout(() => chatScrollEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 120);
    }
  }, [showChatSheet, chatMessages.length, driverId]);

  const showToast = (text: string, type: 'ok' | 'err' | 'warn' = 'ok') => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Contador vivo "Mensaje enviado hace X s" (estilo WiaTag)
  useEffect(() => {
    if (!isShiftActive || !lastSentTimestamp) {
      setSecondsSinceLastMsg(null);
      return;
    }
    const updateSec = () => {
      const diff = Math.max(0, Math.floor((Date.now() - lastSentTimestamp) / 1000));
      setSecondsSinceLastMsg(diff);
    };
    updateSec();
    const timer = setInterval(updateSec, 1000);
    return () => clearInterval(timer);
  }, [isShiftActive, lastSentTimestamp]);

  // Guardar sesión y turno de forma persistente (Web + Servicio Nativo Android v1.2)
  const activateShiftPersistence = async (
    shiftId: string,
    meta: { driverId: string; driverRut: string; driverName: string; patente: string; vehiculoTipo: string }
  ) => {
    const shiftRecord: StoredShift = {
      shiftId,
      driverId: meta.driverId,
      patente: meta.patente,
      startedAt: new Date().toISOString(),
    };
    localStorage.setItem('gps_active_shift', JSON.stringify(shiftRecord));
    setActiveShiftId(shiftId);
    setIsShiftActive(true);

    if (HAS_NATIVE_BG_SERVICE) {
      try {
        const res = await GpsBackground.startTracking({
          shiftId,
          patente: meta.patente,
          supabaseUrl: SUPABASE_URL,
          supabaseKey: SUPABASE_KEY,
          driverId: meta.driverId,
          driverRut: meta.driverRut,
          driverName: meta.driverName,
          vehiculoTipo: meta.vehiculoTipo,
        });
        if (res?.needsPermission) {
          const perm = await Geolocation.requestPermissions();
          if (perm.location === 'granted' || perm.coarseLocation === 'granted') {
            await GpsBackground.startTracking({
              shiftId,
              patente: meta.patente,
              supabaseUrl: SUPABASE_URL,
              supabaseKey: SUPABASE_KEY,
              driverId: meta.driverId,
              driverRut: meta.driverRut,
              driverName: meta.driverName,
              vehiculoTipo: meta.vehiculoTipo,
            });
          }
        }
      } catch (e) {
        console.warn('No se pudo iniciar servicio nativo:', e);
      }
    }
  };

  const clearShiftPersistence = async () => {
    localStorage.removeItem('gps_active_shift');
    setIsShiftActive(false);
    setActiveShiftId(null);
    setSpeedKmh(0);
    setLastSentTimestamp(null);
    setSecondsSinceLastMsg(null);

    if (HAS_NATIVE_BG_SERVICE) {
      try {
        await GpsBackground.stopTracking();
      } catch (_) {}
    }
  };

  // Sincronización con almacenamiento nativo + Supabase
  const syncActiveShift = async () => {
    let resolvedDriverId = readStoredJSON<StoredSession>('gps_driver_session')?.driverId || driverId;
    let resolvedDriverRut = readStoredJSON<StoredSession>('gps_driver_session')?.driverRut || driverRut;
    let resolvedDriverName = readStoredJSON<StoredSession>('gps_driver_session')?.driverName || driverName;
    let resolvedPatente = readStoredJSON<StoredSession>('gps_driver_session')?.selectedPatente || selectedPatente;
    let resolvedTipo = readStoredJSON<StoredSession>('gps_driver_session')?.vehiculoTipo || vehiculoTipo;
    let localShift = readStoredJSON<StoredShift>('gps_active_shift');

    if (HAS_NATIVE_BG_SERVICE) {
      try {
        const nativeState = await GpsBackground.getState();
        if (nativeState.driverId && nativeState.driverRut) {
          resolvedDriverId = nativeState.driverId;
          resolvedDriverRut = nativeState.driverRut;
          resolvedDriverName = nativeState.driverName || resolvedDriverName;
          resolvedPatente = nativeState.patente || resolvedPatente;
          resolvedTipo = nativeState.vehiculoTipo || resolvedTipo;

          const restoredSession: StoredSession = {
            driverId: resolvedDriverId,
            driverRut: resolvedDriverRut,
            driverName: resolvedDriverName,
            selectedPatente: resolvedPatente,
            vehiculoTipo: resolvedTipo,
          };
          localStorage.setItem('gps_driver_session', JSON.stringify(restoredSession));
          setIsLoggedIn(true);
          setDriverId(resolvedDriverId);
          setDriverRut(resolvedDriverRut);
          setDriverName(resolvedDriverName);
          setSelectedPatente(resolvedPatente);
          setVehiculoTipo(resolvedTipo);
        }

        if (nativeState.isActive && nativeState.shiftId) {
          localShift = {
            shiftId: nativeState.shiftId,
            driverId: resolvedDriverId,
            patente: resolvedPatente,
            startedAt: new Date().toISOString(),
          };
          localStorage.setItem('gps_active_shift', JSON.stringify(localShift));
          setActiveShiftId(nativeState.shiftId);
          setIsShiftActive(true);
          if (nativeState.lastSentTime && nativeState.lastSentTime !== 'Nunca') {
            setLastTransmittedTime(nativeState.lastSentTime);
            if (lastNativeTimeStrRef.current !== nativeState.lastSentTime) {
              lastNativeTimeStrRef.current = nativeState.lastSentTime;
              setLastSentTimestamp(Date.now());
            }
          }
          setSpeedKmh(Math.round(nativeState.lastSpeed || 0));
          setGpsAccuracy(nativeState.lastAccuracy || 6);
          setBatteryLevel(nativeState.lastBattery || 100);
          setPendingQueueCount(nativeState.pendingCount || 0);
        }
      } catch (_) {}
    }

    if (!resolvedDriverId) return;

    // Refrescar patente oficial desde tabla tecnicos
    try {
      const cleanRut = (resolvedDriverRut || '').replace(/[^0-9kK]/g, '').toUpperCase();
      if (cleanRut) {
        const { data: tecnicos } = await supabase.from('tecnicos').select('data').limit(100);
        const match = (tecnicos || []).find((t) => (t.data?.rut || '').replace(/[^0-9kK]/g, '').toUpperCase() === cleanRut);
        if (match?.data?.patente) {
          resolvedPatente = match.data.patente.toUpperCase().trim();
          resolvedTipo = match.data.tipoVehiculo || resolvedTipo;
          setSelectedPatente(resolvedPatente);
          setVehiculoTipo(resolvedTipo);
          localStorage.setItem(
            'gps_driver_session',
            JSON.stringify({
              driverId: resolvedDriverId,
              driverRut: resolvedDriverRut,
              driverName: resolvedDriverName,
              selectedPatente: resolvedPatente,
              vehiculoTipo: resolvedTipo,
            })
          );
        }
      }
    } catch (_) {}

    // Verificar turno abierto en Supabase
    try {
      const { data: openShift, error } = await supabase
        .from('shifts')
        .select('id, vehicle_id, inicio')
        .eq('driver_id', resolvedDriverId)
        .is('fin', null)
        .order('inicio', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && openShift?.id) {
        await activateShiftPersistence(openShift.id, {
          driverId: resolvedDriverId,
          driverRut: resolvedDriverRut,
          driverName: resolvedDriverName,
          patente: resolvedPatente,
          vehiculoTipo: resolvedTipo,
        });
      } else if (!error && !openShift && localShift?.shiftId) {
        const { data: specificShift } = await supabase
          .from('shifts')
          .select('fin')
          .eq('id', localShift.shiftId)
          .maybeSingle();
        if (specificShift && specificShift.fin) {
          await clearShiftPersistence();
        }
      }
    } catch (_) {}
  };

  // Inicialización de red, batería, posición inicial del mapa y sesión
  useEffect(() => {
    Network.getStatus().then((status) => setIsOnline(status.connected));
    Network.addListener('networkStatusChange', (status) => {
      setIsOnline(status.connected);
      if (status.connected) {
        flushOfflineQueue();
        syncActiveShift();
      }
    });

    Device.getBatteryInfo().then((info) => {
      if (info.batteryLevel) setBatteryLevel(Math.round(info.batteryLevel * 100));
    });

    const queue = JSON.parse(localStorage.getItem('offline_gps_queue') || '[]');
    setPendingQueueCount(queue.length);

    // Capturar ubicación inicial para centrar el mapa
    Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 })
      .then((pos) => {
        setCurrentCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (pos.coords.accuracy) setGpsAccuracy(pos.coords.accuracy);
      })
      .catch(() => {});

    syncActiveShift();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncActiveShift();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Enviar a Supabase o guardar en cola local
  const transmitOrEnqueue = async (point: TelemetryPoint) => {
    if (point.accuracy > 2000.0) return false;

    try {
      const net = await Network.getStatus();
      if (net.connected) {
        const { error } = await supabase.from('locations').insert(point);
        if (!error) {
          setLastTransmittedTime(new Date().toLocaleTimeString('es-CL'));
          setLastSentTimestamp(Date.now());
          return true;
        }
      }
    } catch (_) {}

    const queue: TelemetryPoint[] = JSON.parse(localStorage.getItem('offline_gps_queue') || '[]');
    queue.push(point);
    localStorage.setItem('offline_gps_queue', JSON.stringify(queue));
    setPendingQueueCount(queue.length);
    return false;
  };

  // Obtener fix GPS real inmediato (alta precisión con respaldo rápido de red/Wi-Fi en interiores)
  const captureAndSendInstantFix = async (targetShiftId: string) => {
    let pos: any = null;
    try {
      pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 8000, maximumAge: 5000 });
    } catch (_) {
      try {
        pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 6000, maximumAge: 15000 });
      } catch (_) {}
    }
    if (!pos?.coords) return null;

    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const acc = pos.coords.accuracy || 15;
    const rawSpd = pos.coords.speed;
    const spd = rawSpd !== null && rawSpd !== undefined && rawSpd >= 0 ? (rawSpd * 3.6 < 2 ? 0 : rawSpd * 3.6) : 0;

    setCurrentCoords({ lat, lng });
    setGpsAccuracy(acc);
    setSpeedKmh(Math.round(spd));

    let bat = batteryLevel;
    try {
      const info = await Device.getBatteryInfo();
      if (info.batteryLevel) bat = Math.round(info.batteryLevel * 100);
      setBatteryLevel(bat);
    } catch (_) {}

    await transmitOrEnqueue({
      shift_id: targetShiftId,
      lat,
      lng,
      speed: Number(spd.toFixed(1)),
      heading: Math.round(pos.coords.heading || 0),
      accuracy: Number(acc.toFixed(1)),
      battery: bat,
      is_charging: false,
      recorded_at: new Date().toISOString(),
    });

    return { lat, lng, acc, spd, bat };
  };

  const flushOfflineQueue = async () => {
    const queue: TelemetryPoint[] = JSON.parse(localStorage.getItem('offline_gps_queue') || '[]');
    if (queue.length === 0) return;

    try {
      const { error } = await supabase.from('locations').insert(queue);
      if (!error) {
        localStorage.removeItem('offline_gps_queue');
        setPendingQueueCount(0);
      }
    } catch (_) {}
  };

  // Motor de rastreo en segundo plano (Nativo Android v1.2 o fallback Web)
  useEffect(() => {
    if (!isShiftActive || !activeShiftId) {
      if (trackingIntervalRef.current) clearInterval(trackingIntervalRef.current);
      return;
    }

    if (HAS_NATIVE_BG_SERVICE) {
      let lastNativeSentWallMs = 0;
      let lastJsFallbackSentMs = 0;

      const pollNativeMetrics = async () => {
        try {
          const st = await GpsBackground.getState();
          if (st.lastSentTime && st.lastSentTime !== 'Nunca') {
            setLastTransmittedTime(st.lastSentTime);
            if (lastNativeTimeStrRef.current !== st.lastSentTime) {
              lastNativeTimeStrRef.current = st.lastSentTime;
              lastNativeSentWallMs = Date.now();
              setLastSentTimestamp(Date.now());
              setSpeedKmh(Math.round(st.lastSpeed || 0));
              setGpsAccuracy(st.lastAccuracy || 6);
            }
          }
          if (st.lastBattery) setBatteryLevel(st.lastBattery);
          setPendingQueueCount(st.pendingCount || 0);
        } catch (_) {}
      };

      // Fix inmediato al activar/reanudar turno (evita quedar en coordenada por defecto de Santiago)
      captureAndSendInstantFix(activeShiftId).then((fix) => {
        if (fix) lastJsFallbackSentMs = Date.now();
      });

      // Actualizar pin del mapa en vivo + respaldo automático a Supabase si el servicio nativo aún no fijó satélite (ej. interiores)
      let mapWatchId: string | null = null;
      let cancelled = false;
      Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 2000 },
        (pos, err) => {
          if (!cancelled && !err && pos) {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            const acc = pos.coords.accuracy || 15;
            const rawSpd = pos.coords.speed;
            const kmh = rawSpd !== null && rawSpd !== undefined && rawSpd >= 0 ? (rawSpd * 3.6 < 2 ? 0 : rawSpd * 3.6) : 0;

            setCurrentCoords({ lat, lng });
            setGpsAccuracy(acc);
            setSpeedKmh(Math.round(kmh));

            const now = Date.now();
            const nativeIsStale = now - lastNativeSentWallMs > 12000;
            const canSendFallback = now - lastJsFallbackSentMs >= 7000;
            if (nativeIsStale && canSendFallback) {
              lastJsFallbackSentMs = now;
              transmitOrEnqueue({
                shift_id: activeShiftId,
                lat,
                lng,
                speed: Number(kmh.toFixed(1)),
                heading: Math.round(pos.coords.heading || 0),
                accuracy: Number(acc.toFixed(1)),
                battery: batteryLevel,
                is_charging: false,
                recorded_at: new Date().toISOString(),
              });
            }
          }
        }
      )
        .then((id) => {
          if (cancelled) Geolocation.clearWatch({ id }).catch(() => {});
          else mapWatchId = id;
        })
        .catch(() => {});

      pollNativeMetrics();
      trackingIntervalRef.current = setInterval(pollNativeMetrics, 1500);

      return () => {
        cancelled = true;
        if (trackingIntervalRef.current) clearInterval(trackingIntervalRef.current);
        if (mapWatchId) Geolocation.clearWatch({ id: mapWatchId }).catch(() => {});
      };
    }

    let lastSentMs = 0;
    let watchId: string | null = null;
    let isCancelled = false;

    const computeMovement = (lat: number, lng: number, rawSpeedMs: number | null, rawHeading: number | null) => {
      const now = Date.now();
      const hasHwSpeed = rawSpeedMs !== null && rawSpeedMs !== undefined && !Number.isNaN(rawSpeedMs) && rawSpeedMs >= 0;
      let speed = hasHwSpeed ? (rawSpeedMs! * 3.6 < 2.0 ? 0 : rawSpeedMs! * 3.6) : 0;
      let heading = rawHeading || 0;
      const prev = lastLocationRef.current;

      if (prev) {
        const dLat = ((lat - prev.lat) * Math.PI) / 180;
        const dLng = ((lng - prev.lng) * Math.PI) / 180;
        const lat1 = (prev.lat * Math.PI) / 180;
        const lat2 = (lat * Math.PI) / 180;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
        const distM = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const dtSec = (now - prev.time) / 1000;

        if (distM > 5 && dtSec >= 1.5 && dtSec <= 120) {
          if (!hasHwSpeed && speed < 1) {
            const est = (distM / dtSec) * 3.6;
            if (est <= 220) speed = est;
          }
          if (!heading) {
            const y = Math.sin(dLng) * Math.cos(lat2);
            const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
            heading = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
          }
        }
      }
      lastLocationRef.current = { lat, lng, time: now };
      return { speed, heading };
    };

    const handleCoords = async (
      coords: { latitude: number; longitude: number; accuracy: number; speed: number | null; heading: number | null },
      forceSend = false
    ) => {
      if (isCancelled) return;
      const lat = coords.latitude;
      const lng = coords.longitude;
      const acc = coords.accuracy || 6.0;
      const { speed, heading } = computeMovement(lat, lng, coords.speed, coords.heading);

      setCurrentCoords({ lat, lng });
      setGpsAccuracy(acc);
      setSpeedKmh(Math.round(speed));

      const now = Date.now();
      const minInterval = speed >= 3 ? 5000 : 10000;
      if (!forceSend && now - lastSentMs < minInterval) return;
      lastSentMs = now;

      let bat = batteryLevel;
      try {
        const info = await Device.getBatteryInfo();
        if (info.batteryLevel) bat = Math.round(info.batteryLevel * 100);
        setBatteryLevel(bat);
      } catch (_) {}

      const point: TelemetryPoint = {
        shift_id: activeShiftId,
        lat,
        lng,
        speed: Number(speed.toFixed(1)),
        heading: Math.round(heading),
        accuracy: Number(acc.toFixed(1)),
        battery: bat,
        is_charging: false,
        recorded_at: new Date().toISOString(),
      };

      await transmitOrEnqueue(point);
    };

    Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 1000 },
      (position, err) => {
        if (!err && position) {
          handleCoords(position.coords, false);
        }
      }
    )
      .then((id) => {
        if (isCancelled) Geolocation.clearWatch({ id }).catch(() => {});
        else watchId = id;
      })
      .catch(() => {});

    const fallbackPoll = async () => {
      if (Date.now() - lastSentMs < 9500) return;
      try {
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 3000,
        });
        await handleCoords(pos.coords, true);
      } catch (_) {}
    };

    fallbackPoll();
    trackingIntervalRef.current = setInterval(fallbackPoll, 10000);

    return () => {
      isCancelled = true;
      if (trackingIntervalRef.current) clearInterval(trackingIntervalRef.current);
      if (watchId) Geolocation.clearWatch({ id: watchId }).catch(() => {});
    };
  }, [isShiftActive, activeShiftId]);

  // Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!validarRutChileno(driverRut)) {
      setLoginError('El RUT ingresado no es válido.');
      return;
    }
    if (driverPin.length < 4) {
      setLoginError('El PIN debe tener al menos 4 dígitos.');
      return;
    }

    const accepted = localStorage.getItem('chile_privacy_consent');
    if (!accepted) {
      setShowPrivacyModal(true);
      return;
    }

    await completeUserLogin();
  };

  const completeUserLogin = async () => {
    try {
      const clean = driverRut.replace(/[^0-9kK]/g, '').toUpperCase();
      const dv = clean.slice(-1);
      const cuerpo = clean.slice(0, -1);
      const withDots = cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + dv;
      const withoutDots = cuerpo + '-' + dv;

      const { data: d, error: dErr } = await supabase
        .from('drivers')
        .select('id, nombre, rut')
        .or(`rut.eq.${withoutDots},rut.eq.${withDots},rut.eq.${clean}`)
        .maybeSingle();

      if (dErr || !d) {
        setLoginError('RUT no encontrado en la lista de conductores autorizados.');
        return;
      }

      if (driverPin !== '1234') {
        setLoginError('PIN de seguridad incorrecto. (PIN asignado: 1234)');
        return;
      }

      setDriverId(d.id);
      setDriverName(d.nombre);

      const { data: tecnicos } = await supabase.from('tecnicos').select('data').limit(100);
      let assignedPlate = 'SIN ASIGNAR';
      let assignedType = 'Vehículo de Flota';
      if (tecnicos) {
        const match = tecnicos.find((t) => (t.data?.rut || '').replace(/[^0-9kK]/g, '').toUpperCase() === clean);
        if (match && match.data?.patente) {
          assignedPlate = match.data.patente.toUpperCase().trim();
          assignedType = match.data.tipoVehiculo || 'Vehículo de Flota';
        }
      }

      setSelectedPatente(assignedPlate);
      setVehiculoTipo(assignedType);

      const sessionObj: StoredSession = {
        driverId: d.id,
        driverRut,
        driverName: d.nombre,
        selectedPatente: assignedPlate,
        vehiculoTipo: assignedType,
      };
      localStorage.setItem('gps_driver_session', JSON.stringify(sessionObj));
      if (HAS_NATIVE_BG_SERVICE) {
        try {
          await GpsBackground.saveSession({
            driverId: d.id,
            driverRut,
            driverName: d.nombre,
            patente: assignedPlate,
            vehiculoTipo: assignedType,
          });
        } catch (_) {}
      }

      const { data: openShift } = await supabase
        .from('shifts')
        .select('id, vehicle_id, inicio')
        .eq('driver_id', d.id)
        .is('fin', null)
        .order('inicio', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (openShift) {
        await activateShiftPersistence(openShift.id, {
          driverId: d.id,
          driverRut,
          driverName: d.nombre,
          patente: assignedPlate,
          vehiculoTipo: assignedType,
        });
      }

      setIsLoggedIn(true);
    } catch (err: any) {
      setLoginError('Error al conectar con la central: ' + (err?.message || 'Fallo de red'));
    }
  };

  // Sincronización integral con categoría exclusiva "gps" de OpsDasai (tabla public.servicios)
  // Guarda: fecha y hora exacta de inicio/término de turno, duración, vueltas/SG con timestamp,
  // cambios de estado, mensajes de chat, fotos (con vista previa), señales SOS, última ubicación y bitácora completa.
  const syncVueltasToOpsDasai = async (
    currentVueltas: ShiftVuelta[],
    options?: {
      shiftIdOverride?: string;
      isStartingShift?: boolean;
      isClosingShift?: boolean;
      latestObs?: string;
      statusOverride?: string;
      event?: {
        tipo: 'inicio_turno' | 'fin_turno' | 'vuelta_agregada' | 'vuelta_eliminada' | 'estado' | 'sos' | 'chat' | 'foto' | 'ubicacion';
        detalle: string;
        lat?: number;
        lng?: number;
      };
      sosEntry?: { fecha: string; hora: string; lat: number; lng: number; detalle: string };
      chatEntry?: { fecha: string; hora: string; texto: string; lat: number; lng: number };
      fotoEntry?: { fecha: string; hora: string; nombre: string; tamanoKb: number; lat: number; lng: number; previewBase64?: string | null };
      ubicacionUpdate?: { lat: number; lng: number; velocidad: number; precision: number; bateria: number; fecha: string; hora: string };
    }
  ): Promise<boolean> => {
    try {
      const { fecha: todayCl, hora: horaCl, horaExacta: horaExactaCl, iso: nowIso } = getChileDateTime();
      const targetShiftId = options?.shiftIdOverride || activeShiftId;
      const cleanRut = (driverRut || '').replace(/[^0-9kK]/g, '').toUpperCase() || 'SINRUT';
      const recordId = targetShiftId ? `gps-${targetShiftId}` : `gps-dia-${todayCl}-${cleanRut}`;

      const plateClean = selectedPatente.toUpperCase().trim() || 'SIN ASIGNAR';
      const nameClean = (driverName || '').toUpperCase().trim() || 'CONDUCTOR';

      const sorted = [...currentVueltas].sort((a, b) => a.numero_vuelta - b.numero_vuelta);
      const vFields: Record<string, string> = {};
      const notasList: string[] = [];
      let totalSg = 0;

      const vueltasDetalle = sorted.map((item) => {
        const dt = getChileDateTime(item.created_at);
        return {
          numero: item.numero_vuelta,
          cantidad_sg: item.cantidad_sg,
          observacion: item.observacion || '',
          fecha: dt.fecha,
          hora: dt.horaExacta,
        };
      });

      for (let i = 1; i <= 7; i++) {
        const item = sorted[i - 1];
        if (item) {
          vFields[`v${i}`] = 'OK';
          vFields[`sg${i}`] = String(item.cantidad_sg);
          totalSg += item.cantidad_sg || 0;
          if (item.observacion) notasList.push(`V${item.numero_vuelta}: ${item.observacion}`);
        } else {
          vFields[`v${i}`] = '';
          vFields[`sg${i}`] = '';
        }
      }

      const { data: existing } = await supabase
        .from('servicios')
        .select('id, data')
        .eq('id', recordId)
        .maybeSingle();

      const prevData = (existing?.data || {}) as Record<string, any>;
      const obsResumen = notasList.join(' | ') || options?.latestObs || prevData.observacion || '';

      // Acumular historiales sin sobreescribir entradas anteriores
      const prevEventos: any[] = Array.isArray(prevData.historialEventos) ? prevData.historialEventos : [];
      const nextEventos = options?.event
        ? [
            ...prevEventos,
            {
              tipo: options.event.tipo,
              fecha: todayCl,
              hora: horaExactaCl,
              detalle: options.event.detalle,
              lat: options.event.lat ?? currentCoords.lat,
              lng: options.event.lng ?? currentCoords.lng,
            },
          ].slice(-100)
        : prevEventos;

      const prevMensajes: any[] = Array.isArray(prevData.mensajes) ? prevData.mensajes : [];
      const nextMensajes = options?.chatEntry ? [...prevMensajes, options.chatEntry].slice(-50) : prevMensajes;

      const prevFotos: any[] = Array.isArray(prevData.fotos) ? prevData.fotos : [];
      const nextFotos = options?.fotoEntry ? [...prevFotos, options.fotoEntry].slice(-15) : prevFotos;

      const prevSos: any[] = Array.isArray(prevData.alertasSos) ? prevData.alertasSos : [];
      const nextSos = options?.sosEntry ? [...prevSos, options.sosEntry].slice(-20) : prevSos;

      // Calcular duración del turno en minutos cuando finaliza
      const inicioISO = prevData.inicioISO || (options?.isStartingShift ? nowIso : targetShiftId ? nowIso : undefined);
      let duracionMinutos = prevData.duracionMinutos ?? null;
      if (options?.isClosingShift && inicioISO) {
        const diffMs = Date.now() - new Date(inicioISO).getTime();
        if (Number.isFinite(diffMs) && diffMs >= 0) {
          duracionMinutos = Math.max(1, Math.round(diffMs / 60000));
        }
      }

      const nextEstado = options?.isClosingShift
        ? 'Finalizado'
        : options?.statusOverride || prevData.estado || driverStatus || 'En ruta';

      const payloadData = {
        ...prevData,
        ...vFields,
        sg: vFields.sg1 || prevData.sg || '',
        type: 'gps',
        categoria: 'gps',
        shift_id: targetShiftId || prevData.shift_id || null,
        driver_id: driverId || prevData.driver_id || null,
        rut: driverRut || prevData.rut || '',
        patente: plateClean,
        asignadoA: nameClean,
        vehiculo: vehiculoTipo || prevData.vehiculo || 'Vehículo de Flota',

        // Fechas y horas exactas de inicio y término de turno (America/Santiago)
        fecha: prevData.fecha || todayCl,
        fechaInicio: prevData.fechaInicio || todayCl,
        horaInicio: prevData.horaInicio || horaCl,
        horaInicioExacta: prevData.horaInicioExacta || horaExactaCl,
        inicioISO: inicioISO || nowIso,

        fechaTermino: options?.isClosingShift ? todayCl : prevData.fechaTermino || '',
        horaTermino: options?.isClosingShift ? horaCl : prevData.horaTermino || '',
        horaTerminoExacta: options?.isClosingShift ? horaExactaCl : prevData.horaTerminoExacta || '',
        terminoISO: options?.isClosingShift ? nowIso : prevData.terminoISO || '',
        duracionMinutos,

        // Vueltas y SG
        vueltas: String(sorted.length),
        puntos: String(totalSg),
        vueltasDetalle,
        observacion: obsResumen,
        local: obsResumen || prevData.local || 'GPS EN RUTA',

        // Estado actual del chofer
        estado: nextEstado,
        estadoActualizadoFecha: options?.statusOverride || options?.isClosingShift || options?.isStartingShift ? todayCl : prevData.estadoActualizadoFecha || todayCl,
        estadoActualizadoHora: options?.statusOverride || options?.isClosingShift || options?.isStartingShift ? horaExactaCl : prevData.estadoActualizadoHora || horaExactaCl,

        // Telemetría / última ubicación
        ultimaUbicacion: options?.ubicacionUpdate || prevData.ultimaUbicacion || {
          lat: currentCoords.lat,
          lng: currentCoords.lng,
          velocidad: speedKmh,
          precision: Math.round(gpsAccuracy),
          bateria: batteryLevel,
          fecha: todayCl,
          hora: horaExactaCl,
        },

        // Mensajes, fotos, SOS y bitácora completa del turno
        mensajes: nextMensajes,
        totalMensajes: nextMensajes.length,
        fotos: nextFotos,
        totalFotos: nextFotos.length,
        alertasSos: nextSos,
        tieneSos: nextSos.length > 0,
        ultimoSos: nextSos.length > 0 ? nextSos[nextSos.length - 1] : prevData.ultimoSos || null,
        historialEventos: nextEventos,

        ultimaActualizacionFecha: todayCl,
        ultimaActualizacionHora: horaExactaCl,
        ultimaActualizacionISO: nowIso,
      };

      const { error } = await supabase.from('servicios').upsert({ id: recordId, data: payloadData });
      return !error;
    } catch (_) {
      return false;
    }
  };

  // Actualizar última ubicación/velocidad/batería en categoría "gps" de OpsDasai cada 60 s mientras el turno esté activo
  useEffect(() => {
    if (!isShiftActive || !activeShiftId) return;
    const now = Date.now();
    if (now - lastOpsLocSyncRef.current < 60000) return;
    lastOpsLocSyncRef.current = now;
    const dt = getChileDateTime();
    syncVueltasToOpsDasai(vueltas, {
      ubicacionUpdate: {
        lat: currentCoords.lat,
        lng: currentCoords.lng,
        velocidad: speedKmh,
        precision: Math.round(gpsAccuracy),
        bateria: batteryLevel,
        fecha: dt.fecha,
        hora: dt.horaExacta,
      },
    });
  }, [isShiftActive, activeShiftId, currentCoords.lat, currentCoords.lng]);

  // Iniciar Turno (Switch Rastreador ON)
  const handleStartShift = async () => {
    const finalPatente = selectedPatente.toUpperCase().trim();
    if (!finalPatente || finalPatente === 'SIN ASIGNAR') {
      showToast('No tienes una patente asignada. Contacta a operaciones.', 'err');
      return;
    }

    if (!driverId) {
      setIsLoggedIn(false);
      return;
    }

    try {
      const perm = await Geolocation.requestPermissions();
      if (perm.location === 'denied') {
        showToast('Debes permitir la ubicación para encender el rastreador.', 'err');
        return;
      }

      const { data: existingShift } = await supabase
        .from('shifts')
        .select('id')
        .eq('driver_id', driverId)
        .is('fin', null)
        .order('inicio', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingShift) {
        await activateShiftPersistence(existingShift.id, {
          driverId,
          driverRut,
          driverName,
          patente: finalPatente,
          vehiculoTipo,
        });
        const instantFix = await captureAndSendInstantFix(existingShift.id);
        const dtRes = getChileDateTime();
        await syncVueltasToOpsDasai(vueltas, {
          shiftIdOverride: existingShift.id,
          statusOverride: driverStatus || 'En ruta',
          event: {
            tipo: 'inicio_turno',
            detalle: `Turno reanudado • Patente ${finalPatente}`,
            lat: instantFix?.lat ?? currentCoords.lat,
            lng: instantFix?.lng ?? currentCoords.lng,
          },
          ubicacionUpdate: instantFix
            ? {
                lat: instantFix.lat,
                lng: instantFix.lng,
                velocidad: Math.round(instantFix.spd),
                precision: Math.round(instantFix.acc),
                bateria: instantFix.bat,
                fecha: dtRes.fecha,
                hora: dtRes.horaExacta,
              }
            : undefined,
        });
        showToast('Rastreador encendido • Turno reanudado', 'ok');
        return;
      }

      let { data: v } = await supabase.from('vehicles').select('id').eq('patente', finalPatente).maybeSingle();
      if (!v) {
        try {
          const { data: newV } = await supabase
            .from('vehicles')
            .insert({ patente: finalPatente, tipo: vehiculoTipo, activo: true })
            .select('id')
            .single();
          v = newV;
        } catch (_) {}
      }

      const vehicleId = v?.id || '11111111-1111-1111-1111-111111111111';

      const { data: newShift, error: shiftErr } = await supabase
        .from('shifts')
        .insert({
          driver_id: driverId,
          vehicle_id: vehicleId,
          inicio: new Date().toISOString(),
        })
        .select('id')
        .single();

      if (shiftErr || !newShift?.id) {
        showToast('Error iniciando turno en el servidor.', 'err');
        return;
      }

      await activateShiftPersistence(newShift.id, {
        driverId,
        driverRut,
        driverName,
        patente: finalPatente,
        vehiculoTipo,
      });

      const instantFix = await captureAndSendInstantFix(newShift.id);
      const dtStart = getChileDateTime();
      await syncVueltasToOpsDasai([], {
        shiftIdOverride: newShift.id,
        isStartingShift: true,
        statusOverride: 'En ruta',
        event: {
          tipo: 'inicio_turno',
          detalle: `Inició turno a las ${dtStart.horaExacta} • Patente ${finalPatente}`,
          lat: instantFix?.lat ?? currentCoords.lat,
          lng: instantFix?.lng ?? currentCoords.lng,
        },
        ubicacionUpdate: {
          lat: instantFix?.lat ?? currentCoords.lat,
          lng: instantFix?.lng ?? currentCoords.lng,
          velocidad: Math.round(instantFix?.spd ?? speedKmh),
          precision: Math.round(instantFix?.acc ?? gpsAccuracy),
          bateria: instantFix?.bat ?? batteryLevel,
          fecha: dtStart.fecha,
          hora: dtStart.horaExacta,
        },
      });
      setLastSentTimestamp(Date.now());
      showToast(`Rastreador activado • Inicio ${dtStart.hora}`, 'ok');
    } catch (err: any) {
      showToast('Error iniciando rastreador: ' + (err?.message || err), 'err');
    }
  };

  // Terminar Turno (Switch Rastreador OFF)
  const handleStopShift = async () => {
    const totalSg = vueltas.reduce((acc, v) => acc + (v.cantidad_sg || 0), 0);
    const resumen =
      vueltas.length > 0
        ? `\n\nResumen del turno: ${vueltas.length} ${vueltas.length === 1 ? 'vuelta' : 'vueltas'} y ${totalSg} SG registrados.`
        : '\n\n(No registraste vueltas en este turno todavía.)';
    if (!window.confirm(`¿Apagar el rastreador y finalizar tu turno?${resumen}`)) {
      return;
    }

    const dtEnd = getChileDateTime();
    try {
      const now = new Date().toISOString();
      if (activeShiftId) {
        await supabase.from('shifts').update({ fin: now }).eq('id', activeShiftId);
      }
      if (driverId) {
        await supabase.from('shifts').update({ fin: now }).eq('driver_id', driverId).is('fin', null);
      }
      if (activeShiftId) {
        await syncVueltasToOpsDasai(vueltas, {
          isClosingShift: true,
          event: {
            tipo: 'fin_turno',
            detalle: `Finalizó turno a las ${dtEnd.horaExacta} (${vueltas.length} vueltas, ${totalSg} SG)`,
          },
          ubicacionUpdate: {
            lat: currentCoords.lat,
            lng: currentCoords.lng,
            velocidad: 0,
            precision: Math.round(gpsAccuracy),
            bateria: batteryLevel,
            fecha: dtEnd.fecha,
            hora: dtEnd.horaExacta,
          },
        });
      }
    } catch (_) {}

    await flushOfflineQueue();
    await clearShiftPersistence();
    showToast(`Turno finalizado (${dtEnd.hora}) y guardado en OpsDasai.`, 'warn');
  };

  // Cargar vueltas del turno activo
  const loadShiftVueltas = async (shiftIdToLoad: string) => {
    try {
      const { data, error } = await supabase
        .from('shift_vueltas')
        .select('*')
        .eq('shift_id', shiftIdToLoad)
        .order('numero_vuelta', { ascending: true });
      if (!error && data) {
        setVueltas(data as ShiftVuelta[]);
      }
    } catch (_) {}
  };

  useEffect(() => {
    if (isShiftActive && activeShiftId) {
      loadShiftVueltas(activeShiftId);
    } else {
      setVueltas([]);
    }
  }, [isShiftActive, activeShiftId]);

  const handleAddVuelta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShiftId || !driverId) {
      showToast('Primero enciende el Rastreador para iniciar turno.', 'err');
      return;
    }

    const sgNum = parseInt(sgInput, 10);
    if (Number.isNaN(sgNum) || sgNum < 0) {
      showToast('Ingresa una cantidad válida de SG.', 'err');
      return;
    }

    const nextVueltaNum = vueltas.length > 0 ? Math.max(...vueltas.map((v) => v.numero_vuelta)) + 1 : 1;
    setSavingVuelta(true);
    try {
      const obsClean = obsInput.trim();
      const { data, error } = await supabase
        .from('shift_vueltas')
        .insert({
          shift_id: activeShiftId,
          driver_id: driverId,
          patente: selectedPatente.toUpperCase().trim() || 'SIN ASIGNAR',
          numero_vuelta: nextVueltaNum,
          cantidad_sg: sgNum,
          observacion: obsClean,
        })
        .select('*')
        .single();

      if (error || !data) {
        showToast('No se pudo guardar la vuelta. Verifica tu señal.', 'err');
      } else {
        const nextList = [...vueltas, data as ShiftVuelta];
        setVueltas(nextList);
        setSgInput('');
        setObsInput('');
        await syncVueltasToOpsDasai(nextList, {
          latestObs: obsClean,
          event: {
            tipo: 'vuelta_agregada',
            detalle: `Vuelta #${nextVueltaNum}: ${sgNum} SG${obsClean ? ` (${obsClean})` : ''}`,
          },
        });
        showToast(`Vuelta #${nextVueltaNum} guardada en GPS (${sgNum} SG)`, 'ok');
      }
    } catch (_) {
      showToast('Error de red al guardar vuelta.', 'err');
    } finally {
      setSavingVuelta(false);
    }
  };

  const handleStartEditVuelta = (vuelta: ShiftVuelta) => {
    setEditingVueltaId(vuelta.id);
    setEditSgVal(String(vuelta.cantidad_sg));
    setEditObsVal(vuelta.observacion || '');
  };

  const handleSaveEditVuelta = async (vuelta: ShiftVuelta) => {
    const sgNum = parseInt(editSgVal, 10);
    if (Number.isNaN(sgNum) || sgNum < 0) {
      showToast('Ingresa una cantidad válida de SG.', 'err');
      return;
    }
    const obsClean = editObsVal.trim();
    try {
      const { error } = await supabase
        .from('shift_vueltas')
        .update({ cantidad_sg: sgNum, observacion: obsClean })
        .eq('id', vuelta.id);
      if (error) {
        showToast('No se pudo editar la vuelta.', 'err');
      } else {
        const updatedList = vueltas.map((v) =>
          v.id === vuelta.id ? { ...v, cantidad_sg: sgNum, observacion: obsClean } : v
        );
        setVueltas(updatedList);
        setEditingVueltaId(null);
        await syncVueltasToOpsDasai(updatedList, {
          latestObs: obsClean,
          event: {
            tipo: 'vuelta_agregada',
            detalle: `Editó Vuelta #${vuelta.numero_vuelta}: ${sgNum} SG${obsClean ? ` (${obsClean})` : ''}`,
          },
        });
        showToast(`Vuelta #${vuelta.numero_vuelta} actualizada`, 'ok');
      }
    } catch (_) {
      showToast('Error de red al editar vuelta.', 'err');
    }
  };

  const handleDuplicateVuelta = async (vuelta: ShiftVuelta) => {
    if (!activeShiftId || !driverId) return;
    const nextNum = vueltas.length > 0 ? Math.max(...vueltas.map((v) => v.numero_vuelta)) + 1 : 1;
    try {
      const { data, error } = await supabase
        .from('shift_vueltas')
        .insert({
          shift_id: activeShiftId,
          driver_id: driverId,
          patente: selectedPatente.toUpperCase().trim() || vuelta.patente || 'SIN ASIGNAR',
          numero_vuelta: nextNum,
          cantidad_sg: vuelta.cantidad_sg,
          observacion: vuelta.observacion || '',
        })
        .select('*')
        .single();
      if (error || !data) {
        showToast('No se pudo duplicar la vuelta.', 'err');
      } else {
        const nextList = [...vueltas, data as ShiftVuelta];
        setVueltas(nextList);
        await syncVueltasToOpsDasai(nextList, {
          event: {
            tipo: 'vuelta_agregada',
            detalle: `Duplicó Vuelta #${vuelta.numero_vuelta} → #${nextNum} (${vuelta.cantidad_sg} SG)`,
          },
        });
        showToast(`Vuelta duplicada como #${nextNum} (${vuelta.cantidad_sg} SG)`, 'ok');
      }
    } catch (_) {
      showToast('Error de red al duplicar vuelta.', 'err');
    }
  };

  const handleDeleteVuelta = async (vuelta: ShiftVuelta) => {
    if (!window.confirm(`¿Eliminar Vuelta #${vuelta.numero_vuelta} (${vuelta.cantidad_sg} SG)?`)) return;
    try {
      const { error } = await supabase.from('shift_vueltas').delete().eq('id', vuelta.id);
      if (!error) {
        const remaining = vueltas.filter((v) => v.id !== vuelta.id);
        setVueltas(remaining);
        await syncVueltasToOpsDasai(remaining, {
          event: {
            tipo: 'vuelta_eliminada',
            detalle: `Eliminó Vuelta #${vuelta.numero_vuelta} (${vuelta.cantidad_sg} SG)`,
          },
        });
        showToast(`Vuelta #${vuelta.numero_vuelta} eliminada`, 'warn');
      }
    } catch (_) {}
  };

  // Widget: Enviar señal SOS real a central (tabla alerts + categoría gps OpsDasai)
  const handleSendSOS = async () => {
    if (!window.confirm('¿Enviar señal de emergencia SOS a la central con tu ubicación actual?')) return;
    try {
      let lat = currentCoords.lat;
      let lng = currentCoords.lng;
      try {
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 6000 });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
        setCurrentCoords({ lat, lng });
      } catch (_) {}

      const dt = getChileDateTime();
      const detalleTexto = `Emergencia SOS enviada por ${driverName} (${selectedPatente}) a las ${dt.horaExacta} en ${lat.toFixed(5)}, ${lng.toFixed(5)}`;

      await supabase.from('alerts').insert({
        shift_id: activeShiftId || null,
        driver_id: driverId || null,
        tipo: 'sin_senal',
        detalle: {
          origen: 'sos',
          motivo: `🚨 SEÑAL SOS • ${selectedPatente || 'Sin patente'}`,
          alerta: detalleTexto,
          lat,
          lng,
          patente: selectedPatente,
          conductor: driverName,
          fecha: dt.fecha,
          hora: dt.horaExacta,
        },
        atendida: false,
      });

      await syncVueltasToOpsDasai(vueltas, {
        sosEntry: { fecha: dt.fecha, hora: dt.horaExacta, lat, lng, detalle: detalleTexto },
        event: { tipo: 'sos', detalle: `🚨 Señal SOS (${dt.horaExacta})`, lat, lng },
      });

      showToast('🚨 Señal SOS enviada y registrada en GPS', 'err');
    } catch (_) {
      showToast('No se pudo enviar SOS. Revisa tu conexión.', 'err');
    }
  };

  // Widget: Cambiar Estado del Conductor (guardado con fecha y hora en categoría gps)
  const handleChangeEstado = async (nuevoEstado: string) => {
    setDriverStatus(nuevoEstado);
    localStorage.setItem('gps_driver_status', nuevoEstado);
    setShowEstadoSheet(false);
    await syncVueltasToOpsDasai(vueltas, {
      statusOverride: nuevoEstado,
      event: {
        tipo: 'estado',
        detalle: `Cambió estado a: ${nuevoEstado}`,
      },
    });
    showToast(`Estado actualizado: ${nuevoEstado}`, 'ok');
  };

  // Widget: Enviar Ubicación Inmediata (tabla locations + categoría gps OpsDasai)
  const handleSendLocationNow = async () => {
    if (!isShiftActive || !activeShiftId) {
      showToast('Enciende primero el Rastreador abajo.', 'warn');
      return;
    }
    try {
      const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const acc = pos.coords.accuracy || 6;
      const spd = pos.coords.speed && pos.coords.speed > 0.3 ? pos.coords.speed * 3.6 : 0;
      const dt = getChileDateTime();
      setCurrentCoords({ lat, lng });
      setGpsAccuracy(acc);
      setSpeedKmh(Math.round(spd));

      await transmitOrEnqueue({
        shift_id: activeShiftId,
        lat,
        lng,
        speed: Number(spd.toFixed(1)),
        heading: Math.round(pos.coords.heading || 0),
        accuracy: Number(acc.toFixed(1)),
        battery: batteryLevel,
        is_charging: false,
        recorded_at: new Date().toISOString(),
      });

      await syncVueltasToOpsDasai(vueltas, {
        ubicacionUpdate: {
          lat,
          lng,
          velocidad: Math.round(spd),
          precision: Math.round(acc),
          bateria: batteryLevel,
          fecha: dt.fecha,
          hora: dt.horaExacta,
        },
        event: {
          tipo: 'ubicacion',
          detalle: `📍 Reporte manual (${Math.round(spd)} km/h • ±${Math.round(acc)} m)`,
          lat,
          lng,
        },
      });

      showToast('📍 Ubicación enviada y guardada en GPS', 'ok');
    } catch (_) {
      showToast('No se pudo obtener señal GPS en este momento.', 'err');
    }
  };

  // Cargar historial de chat y escuchar respuestas de central en tiempo real
  useEffect(() => {
    if (!isLoggedIn || !driverId) return;

    const loadChatHistory = async () => {
      try {
        const { data, error } = await supabase
          .from('alerts')
          .select('id, detalle, created_at')
          .eq('driver_id', driverId)
          .order('created_at', { ascending: false })
          .limit(60);

        if (error || !data) return;

        const relevant = data
          .filter(
            (row: any) =>
              row.detalle?.origen === 'chat_conductor' ||
              row.detalle?.origen === 'respuesta_central' ||
              row.detalle?.origen === 'foto_conductor'
          )
          .reverse();

        const mapped = relevant.map((row: any) => {
          const dt = getChileDateTime(row.created_at);
          return {
            id: String(row.id),
            sender: (row.detalle?.origen === 'respuesta_central' ? 'central' : 'driver') as 'driver' | 'central',
            text: String(row.detalle?.alerta || ''),
            time: dt.hora,
            imageUrl: row.detalle?.imagenBase64 || row.detalle?.previewBase64 || null,
          };
        });

        setChatMessages(mapped);

        const centralMsgs = mapped.filter((m) => m.sender === 'central');
        const latestCentral = centralMsgs.length > 0 ? centralMsgs[centralMsgs.length - 1] : null;

        if (chatSheetOpenRef.current) {
          if (latestCentral && !alertedCentralIdsRef.current.has(latestCentral.id)) {
            alertedCentralIdsRef.current.add(latestCentral.id);
            playChimeAndVibrate();
          }
          markCentralMessagesRead(mapped, driverId);
        } else {
          let readSet = new Set<string>();
          try {
            const saved: string[] = JSON.parse(localStorage.getItem(`gps_read_central_ids_${driverId}`) || '[]');
            readSet = new Set(saved);
          } catch (_) {}

          const unreadCentral = centralMsgs.filter((m) => !readSet.has(m.id));
          setUnreadChatCount(unreadCentral.length);

          if (unreadCentral.length > 0) {
            const latest = unreadCentral[unreadCentral.length - 1];
            setLatestUnreadCentral({ id: latest.id, text: latest.text, time: latest.time });

            if (!alertedCentralIdsRef.current.has(latest.id)) {
              alertedCentralIdsRef.current.add(latest.id);
              playChimeAndVibrate();
              if (HAS_NATIVE_BG_SERVICE) {
                GpsBackground.showChatNotification({
                  id: latest.id,
                  title: '💬 Central Operaciones',
                  body: latest.text,
                }).catch(() => {});
              }
            }
          } else {
            setLatestUnreadCentral(null);
          }
        }
      } catch (_) {}
    };

    if (HAS_NATIVE_BG_SERVICE) {
      GpsBackground.requestNotificationPermission().catch(() => {});
    }

    refreshChatRef.current = loadChatHistory;
    loadChatHistory();
    const poll = setInterval(loadChatHistory, 3000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        loadChatHistory();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', loadChatHistory);

    const chatChannel = supabase
      .channel(`driver-chat-${driverId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'alerts', filter: `driver_id=eq.${driverId}` },
        (payload: any) => {
          const row = payload.new;
          if (
            row?.detalle?.origen === 'respuesta_central' ||
            row?.detalle?.origen === 'chat_conductor' ||
            row?.detalle?.origen === 'foto_conductor'
          ) {
            loadChatHistory();
          }
        }
      )
      .subscribe();

    return () => {
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', loadChatHistory);
      supabase.removeChannel(chatChannel);
    };
  }, [isLoggedIn, driverId]);

  // Widget: Enviar Chat / Nota a Central (tabla alerts + categoría gps OpsDasai)
  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = chatText.trim();
    if (!msg) return;
    setSendingChat(true);
    try {
      const dt = getChileDateTime();
      const baseDetalle = {
        origen: 'chat_conductor',
        motivo: `💬 Mensaje de ${driverName} (${selectedPatente})`,
        alerta: msg,
        lat: currentCoords.lat,
        lng: currentCoords.lng,
        fecha: dt.fecha,
        hora: dt.horaExacta,
      };

      let { data: inserted, error: insertErr } = await supabase
        .from('alerts')
        .insert({
          shift_id: activeShiftId || null,
          driver_id: driverId || null,
          tipo: 'sin_senal',
          detalle: baseDetalle,
          atendida: false,
        })
        .select('id')
        .single();

      // Si falló por shift_id vencido o FK, reintentar inmediatamente con shift_id = null
      if (insertErr) {
        const retry = await supabase
          .from('alerts')
          .insert({
            shift_id: null,
            driver_id: driverId || null,
            tipo: 'sin_senal',
            detalle: baseDetalle,
            atendida: false,
          })
          .select('id')
          .single();
        inserted = retry.data;
        insertErr = retry.error;
      }

      if (insertErr) {
        showToast('No se pudo entregar el mensaje a central: ' + insertErr.message, 'err');
        return;
      }

      await syncVueltasToOpsDasai(vueltas, {
        chatEntry: {
          fecha: dt.fecha,
          hora: dt.horaExacta,
          texto: msg,
          lat: currentCoords.lat,
          lng: currentCoords.lng,
        },
        event: {
          tipo: 'chat',
          detalle: `💬 ${msg}`,
          lat: currentCoords.lat,
          lng: currentCoords.lng,
        },
      });

      setChatMessages((prev) => {
        const nextId = String(inserted?.id || Date.now());
        if (prev.some((m) => m.id === nextId)) return prev;
        return [...prev, { id: nextId, sender: 'driver', text: msg, time: dt.hora }];
      });
      setChatText('');
      showToast('Mensaje enviado a central', 'ok');
    } catch (_) {
      showToast('Error al enviar mensaje. Revisa tu conexión.', 'err');
    } finally {
      setSendingChat(false);
    }
  };

  // Paso 1: Capturar/elegir foto y mostrar vista previa de confirmación ANTES de enviar
  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setShowPhotoSourceSheet(false);
    try {
      const tamanoKb = Math.max(1, Math.round(file.size / 1024));
      const previewBase64 = await compressImageToBase64(file);
      if (!previewBase64) {
        showToast('No se pudo procesar la imagen seleccionada.', 'err');
        return;
      }
      setPendingPhoto({
        fileName: file.name || `foto_${Date.now()}.jpg`,
        tamanoKb,
        previewBase64,
        caption: '',
      });
    } catch (_) {
      showToast('Error al leer la foto.', 'err');
    } finally {
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  // Paso 2: Confirmar y enviar la foto (tabla alerts con imagen visible en chat + categoría gps OpsDasai)
  const handleConfirmSendPhoto = async () => {
    if (!pendingPhoto) return;
    setSendingPhoto(true);
    try {
      const dt = getChileDateTime();
      const { fileName, tamanoKb, previewBase64, caption } = pendingPhoto;
      const cleanCaption = caption.trim();
      const displayText = cleanCaption ? `📷 ${cleanCaption}` : `📷 Foto: ${fileName} (${tamanoKb} KB)`;

      const photoDetalle = {
        origen: 'foto_conductor',
        motivo: `📷 Foto enviada por ${driverName} (${selectedPatente})`,
        alerta: displayText,
        imagenBase64: previewBase64,
        nombreArchivo: fileName,
        tamanoKb,
        lat: currentCoords.lat,
        lng: currentCoords.lng,
        fecha: dt.fecha,
        hora: dt.horaExacta,
      };

      let { data: inserted, error: insertErr } = await supabase
        .from('alerts')
        .insert({
          shift_id: activeShiftId || null,
          driver_id: driverId || null,
          tipo: 'sin_senal',
          detalle: photoDetalle,
          atendida: false,
        })
        .select('id')
        .single();

      if (insertErr) {
        const retry = await supabase
          .from('alerts')
          .insert({
            shift_id: null,
            driver_id: driverId || null,
            tipo: 'sin_senal',
            detalle: photoDetalle,
            atendida: false,
          })
          .select('id')
          .single();
        inserted = retry.data;
        insertErr = retry.error;
      }

      if (insertErr) {
        showToast('No se pudo enviar la foto: ' + insertErr.message, 'err');
        return;
      }

      await syncVueltasToOpsDasai(vueltas, {
        fotoEntry: {
          fecha: dt.fecha,
          hora: dt.horaExacta,
          nombre: cleanCaption || fileName,
          tamanoKb,
          lat: currentCoords.lat,
          lng: currentCoords.lng,
          previewBase64,
        },
        event: {
          tipo: 'foto',
          detalle: displayText,
          lat: currentCoords.lat,
          lng: currentCoords.lng,
        },
      });

      setChatMessages((prev) => {
        const nextId = String(inserted?.id || Date.now());
        if (prev.some((m) => m.id === nextId)) return prev;
        return [
          ...prev,
          { id: nextId, sender: 'driver', text: displayText, time: dt.hora, imageUrl: previewBase64 },
        ];
      });

      setPendingPhoto(null);
      showToast('📷 Foto enviada al chat y guardada en GPS', 'ok');
    } catch (_) {
      showToast('No se pudo enviar la foto. Revisa tu conexión.', 'err');
    } finally {
      setSendingPhoto(false);
    }
  };

  const handleLogout = async () => {
    if (isShiftActive) {
      showToast('Primero apaga el Rastreador para terminar tu turno.', 'warn');
      return;
    }
    localStorage.removeItem('gps_driver_session');
    localStorage.removeItem('gps_active_shift');
    if (HAS_NATIVE_BG_SERVICE) {
      try {
        await GpsBackground.clearSession();
      } catch (_) {}
    }
    setShowSettingsSheet(false);
    setIsLoggedIn(false);
  };

  const finalDisplayPatente = selectedPatente.toUpperCase().trim();
  const totalSgTurno = vueltas.reduce((acc, v) => acc + (v.cantidad_sg || 0), 0);

  // ========================== PANTALLA DE LOGIN (COLORES LOGO DASAI) ==========================
  if (!isLoggedIn) {
    return (
      <div className="min-h-[100dvh] bg-[#F7F3FC] text-[#2B1055] flex flex-col justify-center items-center px-5 py-10 font-sans relative overflow-hidden">
        {/* Aura superior sutil con degradado oficial Dasai */}
        <div className="absolute -top-28 left-1/2 -translate-x-1/2 w-[140%] h-64 rounded-b-[50%] bg-gradient-to-r from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] opacity-95 pointer-events-none" />

        <div className="w-full max-w-sm relative z-10">
          <div className="flex flex-col items-center mb-6 text-center">
            <div className="w-24 h-24 rounded-full p-[3px] bg-gradient-to-tr from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] shadow-xl shadow-[#5B14E5]/25 mb-3">
              <div className="w-full h-full rounded-full bg-white p-1.5 flex items-center justify-center overflow-hidden">
                <img src={logoImg} alt="Dasai Logo" className="w-full h-full object-contain rounded-full" />
              </div>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white drop-shadow-sm">GPS Dasai</h1>
            <p className="text-xs text-white/90 font-medium mt-0.5">Calidad & Servicio • Acceso Conductores</p>
          </div>

          <form onSubmit={handleLogin} className="w-full bg-white border border-[#EAE0FA] rounded-3xl p-6 shadow-xl shadow-[#5B14E5]/10 space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#4A2574] mb-1.5">RUT del Conductor</label>
              <input
                type="text"
                value={driverRut}
                onChange={(e) => setDriverRut(formatRutInput(e.target.value))}
                placeholder="Ingresa tu RUT"
                className="w-full bg-[#F7F3FC] border border-[#E2D4F8] rounded-xl px-4 py-3 text-[#2B1055] text-sm font-semibold tracking-wide focus:border-[#A824C9] focus:bg-white focus:outline-none transition-colors"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A2574] mb-1.5">PIN Numérico</label>
              <input
                type="password"
                maxLength={6}
                value={driverPin}
                onChange={(e) => setDriverPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full bg-[#F7F3FC] border border-[#E2D4F8] rounded-xl px-4 py-3 text-[#2B1055] text-sm font-semibold tracking-widest focus:border-[#A824C9] focus:bg-white focus:outline-none transition-colors"
                required
              />
            </div>

            {loginError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full bg-gradient-to-r from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] hover:opacity-95 text-white font-bold py-3.5 rounded-2xl shadow-lg shadow-[#A824C9]/30 transition-all text-sm tracking-wide active:scale-[0.98]"
            >
              INGRESAR AL SISTEMA
            </button>
          </form>
        </div>

        {/* Modal Consentimiento de Privacidad (Chile) */}
        {showPrivacyModal && (
          <div className="fixed inset-0 bg-[#1B0836]/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white border border-[#EAE0FA] rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-2xl">
              <div className="flex items-center space-x-2 text-[#5B14E5]">
                <ShieldAlert className="w-6 h-6" />
                <h3 className="font-bold text-base text-[#2B1055]">Privacidad y Telemetría</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                En conformidad con la legislación laboral chilena sobre privacidad:
                <br /><br />
                • La geolocalización satelital se recopila <strong>únicamente</strong> mientras el Rastreador está encendido.
                <br />
                • Al apagar el Rastreador, el envío de ubicación se detiene inmediatamente.
                <br />
                • Solo el personal de operaciones tiene acceso a tus coordenadas.
              </p>
              <button
                onClick={async () => {
                  localStorage.setItem('chile_privacy_consent', 'true');
                  setShowPrivacyModal(false);
                  await completeUserLogin();
                }}
                className="w-full bg-gradient-to-r from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] text-white font-bold py-3 rounded-xl text-xs shadow-md"
              >
                ACEPTO Y COMPRENDO
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ========================== APP PRINCIPAL ESTILO WIATAG + PALETA LOGO DASAI ==========================
  return (
    <div className="h-[100dvh] w-full bg-[#F7F3FC] text-[#2B1055] flex flex-col font-sans overflow-hidden">
      {/* Inputs ocultos separados: Cámara directa y Galería */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoSelected}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoSelected}
        className="hidden"
      />

      {/* Toast flotante */}
      {toastMsg && (
        <div className="fixed top-16 left-4 right-4 z-[900] flex justify-center pointer-events-none">
          <div
            className={`px-4 py-2.5 rounded-2xl shadow-xl text-xs font-bold text-white flex items-center gap-2 max-w-sm ${
              toastMsg.type === 'err'
                ? 'bg-red-600'
                : toastMsg.type === 'warn'
                ? 'bg-[#A824C9]'
                : 'bg-[#2B1055]'
            }`}
          >
            <span>{toastMsg.text}</span>
          </div>
        </div>
      )}

      {/* Header Superior con degradado oficial del logo Dasai */}
      <header className="shrink-0 bg-gradient-to-r from-[#5B14E5] via-[#9E24C6] to-[#FF4FA3] px-4 pt-3 pb-2.5 flex items-center justify-between shadow-md shadow-[#5B14E5]/20 z-20 text-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-white p-0.5 shadow-md shrink-0 flex items-center justify-center overflow-hidden">
            <img src={logoImg} alt="Dasai" className="w-full h-full rounded-full object-contain" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-lg font-black tracking-tight text-white leading-none">GPS Dasai</span>
              <span className="font-mono text-[10px] font-bold bg-white/20 backdrop-blur-sm border border-white/30 text-white px-1.5 py-0.5 rounded-md">
                {finalDisplayPatente || 'SIN PAT.'}
              </span>
            </div>
            <p className="text-[11px] text-white/85 truncate mt-0.5">{driverName}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSettingsSheet(true)}
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
            title="Ajustes y cuenta"
          >
            <Settings className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveView((prev) => (prev === 'widgets' ? 'map' : 'widgets'))}
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
            title={activeView === 'widgets' ? 'Ver Mapa en Vivo' : 'Ver Widgets'}
          >
            {activeView === 'widgets' ? <MapIcon className="w-5 h-5" /> : <LayoutGrid className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Notificación emergente tipo Push arriba de la pantalla cuando responde Central */}
      {latestUnreadCentral && !showChatSheet && (
        <div className="fixed top-3 left-3 right-3 z-[950] flex justify-center">
          <div className="w-full max-w-md bg-white rounded-2xl p-3.5 shadow-[0_12px_36px_rgba(91,20,229,0.35)] border-2 border-[#FF4FA3] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowChatSheet(true)}
              className="flex items-center gap-3 min-w-0 flex-1 text-left"
            >
              <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] flex items-center justify-center shrink-0 shadow-md animate-bounce">
                <MessageSquare className="w-5 h-5 text-white" />
              </span>
              <div className="min-w-0">
                <div className="text-[11px] font-black text-[#C81D77] uppercase tracking-wide leading-tight">
                  Central respondió • {latestUnreadCentral.time}
                </div>
                <div className="text-sm font-bold text-[#2B1055] truncate mt-0.5">
                  {latestUnreadCentral.text}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowChatSheet(true)}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] text-white text-xs font-bold shadow"
              >
                Ver
              </button>
              <button
                type="button"
                onClick={() => markCentralMessagesRead(chatMessages, driverId)}
                className="p-1.5 rounded-full bg-[#F7F3FC] text-[#6B548A]"
                title="Cerrar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contenido Principal: Widgets o Mapa en Vivo */}
      {activeView === 'widgets' ? (
        <main className="flex-1 overflow-y-auto px-4 pt-3 pb-5 space-y-3 max-w-md mx-auto w-full">
          <h2 className="text-2xl font-bold text-[#2B1055] tracking-tight px-0.5">Widgets</h2>

          {/* Widget 1: SOS Full-width (rojo emergencia por seguridad) */}
          <button
            type="button"
            onClick={handleSendSOS}
            className="w-full bg-white rounded-2xl p-4 shadow-[0_2px_12px_rgba(91,20,229,0.06)] border border-[#EAE0FA] text-left active:scale-[0.98] transition-transform flex flex-col gap-2.5"
          >
            <div className="w-10 h-10 rounded-full bg-[#EF4444] text-white font-black text-xs flex items-center justify-center shadow-sm">
              SOS
            </div>
            <span className="text-[15px] font-semibold text-[#2B1055]">Enviar señal SOS</span>
          </button>

          {/* Fila 2: Estado + Chat */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setShowEstadoSheet(true)}
              className="bg-white rounded-2xl p-4 shadow-[0_2px_12px_rgba(91,20,229,0.06)] border border-[#EAE0FA] text-left active:scale-[0.98] transition-transform flex flex-col gap-2.5"
            >
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#5B14E5] to-[#7E22CE] text-white flex items-center justify-center shadow-sm shadow-[#5B14E5]/25">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#2B1055] leading-tight">Estado</div>
                <div className="text-xs text-[#6B548A] mt-0.5 truncate">{driverStatus}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setShowChatSheet(true)}
              className="relative bg-white rounded-2xl p-4 shadow-[0_2px_12px_rgba(91,20,229,0.06)] border border-[#EAE0FA] text-left active:scale-[0.98] transition-transform flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between w-full">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#9C27B0] to-[#C835B9] text-white flex items-center justify-center shadow-sm shadow-[#A824C9]/25">
                  <MessageSquare className="w-5 h-5" />
                </div>
                {unreadChatCount > 0 && (
                  <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-[#EF4444] text-white text-[11px] font-black flex items-center justify-center animate-bounce shadow">
                    {unreadChatCount}
                  </span>
                )}
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#2B1055] leading-tight">Chat</div>
                <div className={`text-xs mt-0.5 truncate ${unreadChatCount > 0 ? 'text-[#C81D77] font-bold' : 'text-[#6B548A]'}`}>
                  {latestUnreadCentral ? `Central: ${latestUnreadCentral.text}` : 'Mensaje a central'}
                </div>
              </div>
            </button>
          </div>

          {/* Widget 3: Vueltas y SG Full-width (fucsia oficial Dasai) */}
          <button
            type="button"
            onClick={() => setShowVueltasSheet(true)}
            className="w-full bg-white rounded-2xl p-4 shadow-[0_2px_12px_rgba(91,20,229,0.06)] border border-[#EAE0FA] text-left active:scale-[0.98] transition-transform flex items-center justify-between gap-3"
          >
            <div className="flex flex-col gap-2.5">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#E62E8A] to-[#FF4FA3] text-white flex items-center justify-center shadow-sm shadow-[#FF4FA3]/30">
                <RotateCw className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#2B1055] leading-tight">Vueltas y SG</div>
                <div className="text-xs text-[#6B548A] mt-0.5">
                  {vueltas.length > 0
                    ? `${vueltas.length} ${vueltas.length === 1 ? 'vuelta' : 'vueltas'} • ${totalSgTurno} SG hoy`
                    : 'Registrar vueltas del turno'}
                </div>
              </div>
            </div>
            <div className="shrink-0 bg-[#FFF0F7] border border-[#FBC7E1] text-[#C81D77] font-bold text-xs px-3 py-1.5 rounded-full">
              + Ingresar
            </div>
          </button>

          {/* Fila 4: Enviar foto + Enviar ubicación */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setShowPhotoSourceSheet(true)}
              className="bg-white rounded-2xl p-4 shadow-[0_2px_12px_rgba(91,20,229,0.06)] border border-[#EAE0FA] text-left active:scale-[0.98] transition-transform flex flex-col gap-2.5"
            >
              <div className="w-10 h-10 rounded-full bg-[#2B1055] text-white flex items-center justify-center shadow-sm">
                <Camera className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#2B1055] leading-tight">Enviar foto</div>
                <div className="text-xs text-[#6B548A] mt-0.5">Cámara / evidencia</div>
              </div>
            </button>

            <button
              type="button"
              onClick={handleSendLocationNow}
              className="bg-white rounded-2xl p-4 shadow-[0_2px_12px_rgba(91,20,229,0.06)] border border-[#EAE0FA] text-left active:scale-[0.98] transition-transform flex flex-col gap-2.5"
            >
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] text-white flex items-center justify-center shadow-sm shadow-[#A824C9]/25">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#2B1055] leading-tight">Enviar ubicación</div>
                <div className="text-xs text-[#6B548A] mt-0.5">Reportar ahora</div>
              </div>
            </button>
          </div>

          {/* Fila 5: Vehículo Oficial + Velocidad/Red */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white rounded-2xl p-4 shadow-[0_2px_12px_rgba(91,20,229,0.06)] border border-[#EAE0FA] flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#6D1AE8] to-[#9333EA] text-white flex items-center justify-center shadow-sm">
                  <Truck className="w-5 h-5" />
                </div>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" title="Patente oficial" />
              </div>
              <div>
                <div className="font-mono text-base font-black text-[#2B1055] leading-tight tracking-wider">
                  {finalDisplayPatente || 'SIN ASIGNAR'}
                </div>
                <div className="text-[11px] text-[#6B548A] mt-0.5 truncate">{vehiculoTipo} • Oficial</div>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 shadow-[0_2px_12px_rgba(91,20,229,0.06)] border border-[#EAE0FA] flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#C826A4] to-[#FF4FA3] text-white flex items-center justify-center shadow-sm">
                  <Gauge className="w-5 h-5" />
                </div>
                {isOnline ? (
                  <Wifi className="w-4 h-4 text-emerald-500" />
                ) : (
                  <WifiOff className="w-4 h-4 text-red-500" />
                )}
              </div>
              <div>
                <div className="text-base font-black text-[#2B1055] leading-tight">{speedKmh} km/h</div>
                <div className="text-[11px] text-[#6B548A] mt-0.5 flex items-center gap-1.5">
                  <Battery className="w-3.5 h-3.5 text-[#A824C9]" />
                  <span>{batteryLevel}%</span>
                  {pendingQueueCount > 0 && <span className="text-[#E62E8A] font-bold">({pendingQueueCount} p.)</span>}
                </div>
              </div>
            </div>
          </div>
        </main>
      ) : (
        <DriverMapView
          lat={currentCoords.lat}
          lng={currentCoords.lng}
          accuracy={gpsAccuracy}
          patente={finalDisplayPatente}
          vueltasCount={vueltas.length}
          unreadChatCount={unreadChatCount}
          onSendSOS={handleSendSOS}
          onOpenEstado={() => setShowEstadoSheet(true)}
          onOpenChat={() => setShowChatSheet(true)}
          onOpenVueltas={() => setShowVueltasSheet(true)}
          onTriggerPhoto={() => setShowPhotoSourceSheet(true)}
          onSendLocationNow={handleSendLocationNow}
        />
      )}

      {/* Barra Inferior Persistente: RASTREADOR + Botones Iniciar / Terminar Turno */}
      <footer className="shrink-0 bg-white rounded-t-3xl shadow-[0_-6px_26px_rgba(91,20,229,0.10)] border-t border-[#E8DCFA] px-4 pt-2.5 pb-3.5 z-30">
        {/* Indicador superior tipo handle */}
        <div className="w-10 h-1 bg-[#D9C7F5] rounded-full mx-auto mb-2.5" />

        <div className="max-w-md mx-auto space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base font-black text-[#2B1055] tracking-tight">Rastreador GPS</span>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                  isShiftActive
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-[#F7F3FC] text-[#6B548A] border-[#E2D4F8]'
                }`}
              >
                {isShiftActive ? 'En turno' : 'Sin turno'}
              </span>
            </div>

            <span className="text-[11px] font-semibold text-[#5E477D]">
              ±{Math.round(gpsAccuracy)} m • {speedKmh} km/h • {batteryLevel}%
            </span>
          </div>

          {/* Dos botones claros: INICIAR TURNO y TERMINAR TURNO */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleStartShift}
              disabled={isShiftActive}
              className={`py-2.5 px-3 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] ${
                isShiftActive
                  ? 'bg-emerald-50 text-emerald-600 border border-emerald-200 opacity-75 cursor-default'
                  : 'bg-gradient-to-r from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] text-white shadow-md shadow-[#A824C9]/30 hover:opacity-95'
              }`}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{isShiftActive ? 'Turno Iniciado' : 'Iniciar Turno'}</span>
            </button>

            <button
              type="button"
              onClick={handleStopShift}
              disabled={!isShiftActive}
              className={`py-2.5 px-3 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] ${
                isShiftActive
                  ? 'bg-[#EF4444] hover:bg-red-600 text-white shadow-md shadow-red-500/25'
                  : 'bg-[#F3EEF9] text-[#A28EC0] border border-[#E5DAF5] cursor-not-allowed'
              }`}
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Terminar Turno</span>
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#5E477D] px-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <Mail className="w-3.5 h-3.5 text-[#E62E8A] shrink-0" />
              <span className="truncate">
                {!isShiftActive
                  ? 'Presiona Iniciar Turno para activar el GPS'
                  : secondsSinceLastMsg !== null
                  ? `GPS enviado hace ${secondsSinceLastMsg} s`
                  : `Último reporte: ${lastTransmittedTime}`}
              </span>
            </div>
            <Target className="w-3.5 h-3.5 text-[#7C1CE8] shrink-0" />
          </div>
        </div>
      </footer>

      {/* ==================== HOJA: VUELTAS Y SG ==================== */}
      {showVueltasSheet && (
        <div className="fixed inset-0 bg-[#1B0836]/55 backdrop-blur-xs z-[800] flex items-end sm:items-center justify-center">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[88dvh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EFE7FA] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#E62E8A] to-[#FF4FA3] text-white flex items-center justify-center shadow-sm">
                  <RotateCw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-[#2B1055]">Vueltas y SG del Turno</h3>
                  <p className="text-xs text-[#6B548A]">
                    {vueltas.length} {vueltas.length === 1 ? 'vuelta' : 'vueltas'} • {totalSgTurno} SG totales
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowVueltasSheet(false)}
                className="p-2 rounded-full hover:bg-[#F7F3FC] text-[#6B548A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {!isShiftActive ? (
                <div className="p-4 rounded-2xl bg-[#FFF0F7] border border-[#FBC7E1] text-xs text-[#A31662]">
                  Enciende primero el interruptor <strong>Rastreador</strong> abajo para iniciar tu turno y registrar tus vueltas y SG.
                </div>
              ) : (
                <form onSubmit={handleAddVuelta} className="space-y-3 bg-[#F7F3FC] p-4 rounded-2xl border border-[#E8DCFA]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#C81D77]">
                      Nueva Vuelta #{vueltas.length > 0 ? Math.max(...vueltas.map((v) => v.numero_vuelta)) + 1 : 1}
                    </span>
                    <span className="font-mono font-bold text-[#5B14E5]">{finalDisplayPatente}</span>
                  </div>

                  <div className="grid grid-cols-5 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-semibold text-[#5E477D] mb-1">Cantidad SG</label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={999}
                        value={sgInput}
                        onChange={(e) => setSgInput(e.target.value.replace(/\D/g, ''))}
                        placeholder="Ej: 25"
                        className="w-full bg-white border border-[#DCCBF6] rounded-xl px-3 py-2.5 text-[#2B1055] text-sm font-bold focus:border-[#E62E8A] focus:outline-none"
                        required
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[11px] font-semibold text-[#5E477D] mb-1">Nota (opcional)</label>
                      <input
                        type="text"
                        maxLength={80}
                        value={obsInput}
                        onChange={(e) => setObsInput(e.target.value)}
                        placeholder="Ej: Local / comuna"
                        className="w-full bg-white border border-[#DCCBF6] rounded-xl px-3 py-2.5 text-[#2B1055] text-xs focus:border-[#E62E8A] focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingVuelta || !sgInput}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] hover:opacity-95 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-[#A824C9]/25"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {savingVuelta
                        ? 'Guardando...'
                        : `Guardar Vuelta #${vueltas.length > 0 ? Math.max(...vueltas.map((v) => v.numero_vuelta)) + 1 : 1}`}
                    </span>
                  </button>
                </form>
              )}

              {vueltas.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#6B548A] uppercase tracking-wider">Registradas hoy</div>
                  {vueltas.map((v) => {
                    const isEditing = editingVueltaId === v.id;
                    return (
                      <div
                        key={v.id}
                        className="bg-[#F7F3FC] border border-[#E8DCFA] rounded-xl px-3.5 py-2.5 text-xs"
                      >
                        {isEditing ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <span className="shrink-0 font-mono font-bold text-[11px] bg-[#FFF0F7] text-[#C81D77] border border-[#FBC7E1] px-2 py-0.5 rounded-lg">
                                V{v.numero_vuelta}
                              </span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                value={editSgVal}
                                onChange={(e) => setEditSgVal(e.target.value.replace(/\D/g, ''))}
                                placeholder="SG"
                                className="w-20 bg-white border border-[#DCCBF6] rounded-lg px-2 py-1 text-[#2B1055] font-bold focus:border-[#E62E8A] focus:outline-none"
                              />
                              <input
                                type="text"
                                value={editObsVal}
                                onChange={(e) => setEditObsVal(e.target.value)}
                                placeholder="Nota"
                                className="flex-1 bg-white border border-[#DCCBF6] rounded-lg px-2 py-1 text-[#2B1055] focus:border-[#E62E8A] focus:outline-none"
                              />
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingVueltaId(null)}
                                className="px-2.5 py-1 rounded-lg bg-white border border-[#DCCBF6] text-[#6B548A] font-semibold text-[11px]"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEditVuelta(v)}
                                className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] text-white font-bold text-[11px] flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" /> Guardar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="shrink-0 font-mono font-bold text-[11px] bg-[#FFF0F7] text-[#C81D77] border border-[#FBC7E1] px-2 py-0.5 rounded-lg">
                                V{v.numero_vuelta}
                              </span>
                              <div className="min-w-0">
                                <div className="font-bold text-[#2B1055] flex items-center gap-1.5">
                                  <Package className="w-3.5 h-3.5 text-[#5B14E5] shrink-0" />
                                  <span>{v.cantidad_sg} SG</span>
                                  <span className="text-[11px] font-normal text-[#6B548A]">
                                    • {new Date(v.created_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                                {v.observacion && <p className="text-[11px] text-[#6B548A] truncate">{v.observacion}</p>}
                              </div>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditVuelta(v)}
                                className="p-1.5 text-[#5B14E5] hover:bg-[#EAE0FA] rounded-lg"
                                title="Editar vuelta"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDuplicateVuelta(v)}
                                className="p-1.5 text-[#A824C9] hover:bg-[#EAE0FA] rounded-lg"
                                title="Duplicar vuelta"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVuelta(v)}
                                className="p-1.5 text-[#957BB8] hover:text-red-600 hover:bg-red-50 rounded-lg"
                                title="Eliminar vuelta"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== HOJA: ESTADO DEL CHOFER ==================== */}
      {showEstadoSheet && (
        <div className="fixed inset-0 bg-[#1B0836]/55 backdrop-blur-xs z-[800] flex items-end sm:items-center justify-center">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#EFE7FA]">
              <h3 className="font-bold text-base text-[#2B1055]">Seleccionar Estado</h3>
              <button type="button" onClick={() => setShowEstadoSheet(false)} className="p-1.5 rounded-full hover:bg-[#F7F3FC] text-[#6B548A]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2">
              {DRIVER_STATES.map((st) => {
                const active = driverStatus === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => handleChangeEstado(st.id)}
                    className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between transition-colors ${
                      active ? 'bg-[#F5ECFF] border-[#A824C9]' : 'bg-[#F7F3FC] border-transparent hover:border-[#D9C7F5]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={`w-3.5 h-3.5 rounded-full ${st.color}`} />
                      <div>
                        <div className="text-sm font-bold text-[#2B1055]">{st.label}</div>
                        <div className="text-[11px] text-[#6B548A]">{st.desc}</div>
                      </div>
                    </div>
                    {active && <CheckCircle2 className="w-5 h-5 text-[#A824C9]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== HOJA: CHAT / MENSAJE A CENTRAL ==================== */}
      {showChatSheet && (
        <div className="fixed inset-0 bg-[#1B0836]/55 backdrop-blur-xs z-[800] flex items-end sm:items-center justify-center">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 space-y-4 shadow-2xl max-h-[80dvh] flex flex-col">
            <div className="flex items-center justify-between pb-2 border-b border-[#EFE7FA]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#9C27B0] to-[#C835B9] text-white flex items-center justify-center">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-base text-[#2B1055]">Mensaje a Central</h3>
              </div>
              <button type="button" onClick={() => setShowChatSheet(false)} className="p-1.5 rounded-full hover:bg-[#F7F3FC] text-[#6B548A]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 min-h-[160px] pr-1">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-[#8A73A8] text-center py-6">
                  Escribe un aviso o consulta y central te responderá aquí mismo en tiempo real.
                </p>
              ) : (
                chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.sender === 'driver' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs shadow-sm ${
                        m.sender === 'driver'
                          ? 'bg-gradient-to-r from-[#5B14E5] to-[#A824C9] text-white rounded-br-sm'
                          : 'bg-[#F7F3FC] border border-[#DCCBF6] text-[#2B1055] rounded-bl-sm'
                      }`}
                    >
                      {m.sender === 'central' && (
                        <div className="text-[10px] font-black text-[#E62E8A] mb-0.5">Central Operaciones</div>
                      )}
                      {m.imageUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoUrl(m.imageUrl || null)}
                          className="block mb-1.5 rounded-xl overflow-hidden border border-white/25"
                        >
                          <img
                            src={m.imageUrl}
                            alt="Foto enviada"
                            className="max-h-48 w-full object-cover rounded-xl"
                          />
                        </button>
                      )}
                      {m.text && <div className="font-medium break-words">{m.text}</div>}
                      <div
                        className={`text-[10px] text-right mt-1 ${
                          m.sender === 'driver' ? 'text-white/75' : 'text-[#8A73A8]'
                        }`}
                      >
                        {m.time} {m.sender === 'driver' ? '• Enviado' : ''}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <div ref={chatScrollEndRef} />
            </div>

            <form onSubmit={handleSendChat} className="flex items-center gap-2">
              <button
                type="button"
                disabled={sendingChat}
                onClick={() => setShowPhotoSourceSheet(true)}
                className="p-2.5 rounded-xl bg-[#F7F3FC] border border-[#DCCBF6] text-[#5B14E5] hover:bg-[#EFE5FC] disabled:opacity-50 shrink-0"
                title="Adjuntar foto o imagen"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Escribe o envía una foto..."
                className="flex-1 bg-[#F7F3FC] border border-[#E2D4F8] rounded-xl px-3.5 py-2.5 text-xs text-[#2B1055] focus:border-[#A824C9] focus:bg-white focus:outline-none"
                required
              />
              <button
                type="submit"
                disabled={sendingChat || !chatText.trim()}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] hover:opacity-95 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1 shadow-sm"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== HOJA: ELEGIR CÁMARA O GALERÍA ==================== */}
      {showPhotoSourceSheet && (
        <div
          onClick={() => setShowPhotoSourceSheet(false)}
          className="fixed inset-0 bg-[#1B0836]/60 backdrop-blur-xs z-[900] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#EFE7FA]">
              <h3 className="font-bold text-base text-[#2B1055]">Enviar foto o evidencia</h3>
              <button
                type="button"
                onClick={() => setShowPhotoSourceSheet(false)}
                className="p-1.5 rounded-full hover:bg-[#F7F3FC] text-[#6B548A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="p-4 rounded-2xl bg-gradient-to-br from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] text-white font-bold text-xs flex flex-col items-center justify-center gap-2 shadow-lg shadow-[#A824C9]/25 active:scale-[0.98] transition-transform"
              >
                <span className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center">
                  <Camera className="w-6 h-6" />
                </span>
                <span>Tomar foto</span>
                <span className="text-[10px] font-normal text-white/85">Abrir cámara directo</span>
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="p-4 rounded-2xl bg-[#F7F3FC] border-2 border-[#E2D4F8] text-[#2B1055] font-bold text-xs flex flex-col items-center justify-center gap-2 active:scale-[0.98] transition-transform"
              >
                <span className="w-11 h-11 rounded-full bg-[#5B14E5]/10 text-[#5B14E5] flex items-center justify-center">
                  <ImageIcon className="w-6 h-6" />
                </span>
                <span>Desde galería</span>
                <span className="text-[10px] font-normal text-[#6B548A]">Elegir foto guardada</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CONFIRMAR FOTO ANTES DE ENVIAR ==================== */}
      {pendingPhoto && (
        <div className="fixed inset-0 bg-[#1B0836]/75 backdrop-blur-sm z-[940] flex items-end sm:items-center justify-center p-3">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-[#EAE0FA] flex flex-col max-h-[92dvh]">
            <div className="px-5 py-3.5 border-b border-[#EFE7FA] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-[#2B1055]">¿Está bien esta foto para enviar?</h3>
                <p className="text-[11px] text-[#6B548A]">Revisa la imagen antes de enviarla al chat y a central</p>
              </div>
              <button
                type="button"
                disabled={sendingPhoto}
                onClick={() => setPendingPhoto(null)}
                className="p-1.5 rounded-full hover:bg-[#F7F3FC] text-[#6B548A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              <div className="rounded-2xl overflow-hidden bg-[#1B0836] border border-[#E2D4F8] flex items-center justify-center">
                <img
                  src={pendingPhoto.previewBase64}
                  alt="Vista previa antes de enviar"
                  className="max-h-[46dvh] w-full object-contain"
                />
              </div>

              <input
                type="text"
                maxLength={140}
                value={pendingPhoto.caption}
                onChange={(e) => setPendingPhoto({ ...pendingPhoto, caption: e.target.value })}
                placeholder="Agregar comentario (opcional, ej: Entrega realizada)..."
                className="w-full bg-[#F7F3FC] border border-[#E2D4F8] rounded-xl px-3.5 py-2.5 text-xs text-[#2B1055] focus:border-[#A824C9] focus:bg-white focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={sendingPhoto}
                  onClick={() => {
                    setPendingPhoto(null);
                    setShowPhotoSourceSheet(true);
                  }}
                  className="py-3 rounded-2xl bg-[#F7F3FC] border border-[#DCCBF6] text-[#5B14E5] font-bold text-xs active:scale-[0.98]"
                >
                  Tomar / Elegir otra
                </button>

                <button
                  type="button"
                  disabled={sendingPhoto}
                  onClick={handleConfirmSendPhoto}
                  className="py-3 rounded-2xl bg-gradient-to-r from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] hover:opacity-95 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-[#A824C9]/30 active:scale-[0.98]"
                >
                  <Send className="w-4 h-4" />
                  <span>{sendingPhoto ? 'Enviando...' : 'Sí, enviar foto'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox para ver foto del chat en tamaño completo */}
      {previewPhotoUrl && (
        <div
          onClick={() => setPreviewPhotoUrl(null)}
          className="fixed inset-0 bg-black/85 z-[960] flex items-center justify-center p-4"
        >
          <div className="relative max-w-md w-full">
            <button
              type="button"
              onClick={() => setPreviewPhotoUrl(null)}
              className="absolute -top-10 right-0 p-2 rounded-full bg-white/15 text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewPhotoUrl}
              alt="Vista previa"
              className="w-full max-h-[82dvh] object-contain rounded-2xl shadow-2xl"
            />
          </div>
        </div>
      )}

      {/* ==================== HOJA: AJUSTES Y CUENTA ==================== */}
      {showSettingsSheet && (
        <div className="fixed inset-0 bg-[#1B0836]/55 backdrop-blur-xs z-[800] flex items-end sm:items-center justify-center">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#EFE7FA]">
              <h3 className="font-bold text-base text-[#2B1055]">Configuración</h3>
              <button type="button" onClick={() => setShowSettingsSheet(false)} className="p-1.5 rounded-full hover:bg-[#F7F3FC] text-[#6B548A]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#F7F3FC] border border-[#EAE0FA] rounded-2xl p-4 space-y-1.5 text-xs">
              <div className="font-bold text-[#2B1055] text-sm">{driverName}</div>
              <div className="text-[#6B548A] font-mono">RUT: {driverRut}</div>
              <div className="flex items-center justify-between pt-2 border-t border-[#E5D7FA] mt-2">
                <span className="text-[#5E477D]">Patente oficial:</span>
                <span className="font-mono font-black text-[#5B14E5]">{finalDisplayPatente || 'SIN ASIGNAR'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5E477D]">Modo motor GPS:</span>
                <span className="font-semibold text-[#A824C9]">
                  {HAS_NATIVE_BG_SERVICE ? 'Servicio 2do Plano Nativo' : 'Modo Web'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowSettingsSheet(false);
                setShowBatteryGuide(true);
              }}
              className="w-full p-3.5 rounded-2xl bg-[#FFF0F7] border border-[#FBC7E1] text-[#A31662] font-semibold text-xs flex items-center justify-between"
            >
              <span className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#E62E8A]" />
                Guía de batería en segundo plano (Samsung / Xiaomi / etc.)
              </span>
            </button>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full p-3.5 rounded-2xl bg-[#F7F3FC] border border-[#DCCBF6] text-[#5B14E5] font-bold text-xs flex items-center justify-center gap-2"
            >
              <RotateCw className="w-4 h-4" />
              <span>Recargar app / Actualizar pantalla</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 font-bold text-xs flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================== MODAL: GUÍA DE BATERÍA ==================== */}
      {showBatteryGuide && (
        <div className="fixed inset-0 bg-[#1B0836]/55 backdrop-blur-xs z-[850] flex items-center justify-center p-4">
          <div className="bg-white border border-[#EAE0FA] rounded-3xl p-5 max-w-sm w-full space-y-4 max-h-[85dvh] overflow-y-auto shadow-2xl">
            <h3 className="font-bold text-sm text-[#2B1055] flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-[#E62E8A]" />
              Ahorro de Batería por Fabricante
            </h3>

            <div className="flex space-x-1 bg-[#F7F3FC] p-1 rounded-xl">
              {(['samsung', 'xiaomi', 'huawei', 'motorola'] as const).map((brand) => (
                <button
                  key={brand}
                  onClick={() => setSelectedBrand(brand)}
                  className={`flex-1 py-1.5 text-[11px] font-bold rounded-lg capitalize ${
                    selectedBrand === brand
                      ? 'bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] text-white shadow'
                      : 'text-[#6B548A]'
                  }`}
                >
                  {brand}
                </button>
              ))}
            </div>

            <div className="text-xs text-[#4A2574] space-y-2 bg-[#F7F3FC] p-3.5 rounded-xl">
              {selectedBrand === 'samsung' && (
                <>
                  <p className="font-bold text-[#2B1055]">Samsung (One UI):</p>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>Ajustes &gt; Aplicaciones &gt; <strong>GPS Conductor</strong>.</li>
                    <li>Batería &gt; Seleccionar <strong>Sin restricciones</strong>.</li>
                    <li>Permisos &gt; Ubicación &gt; <strong>Permitir todo el tiempo</strong>.</li>
                  </ol>
                </>
              )}
              {selectedBrand === 'xiaomi' && (
                <>
                  <p className="font-bold text-[#2B1055]">Xiaomi / Redmi / Poco:</p>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>Ajustes &gt; Aplicaciones &gt; <strong>GPS Conductor</strong>.</li>
                    <li>Activar <strong>Inicio automático</strong>.</li>
                    <li>Ahorro de batería &gt; <strong>Sin restricciones</strong>.</li>
                  </ol>
                </>
              )}
              {selectedBrand === 'huawei' && (
                <>
                  <p className="font-bold text-[#2B1055]">Huawei / Honor:</p>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>Ajustes &gt; Batería &gt; Inicio de aplicaciones.</li>
                    <li>Desactivar <strong>Gestionar automáticamente</strong> en GPS Conductor.</li>
                    <li>Activar Inicio automático y Ejecución en segundo plano.</li>
                  </ol>
                </>
              )}
              {selectedBrand === 'motorola' && (
                <>
                  <p className="font-bold text-[#2B1055]">Motorola / Android Puro:</p>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>Ajustes &gt; Apps &gt; <strong>GPS Conductor</strong>.</li>
                    <li>Uso de batería &gt; Seleccionar <strong>Sin restricciones</strong>.</li>
                  </ol>
                </>
              )}
            </div>

            <button
              onClick={() => setShowBatteryGuide(false)}
              className="w-full bg-gradient-to-r from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] hover:opacity-95 text-white font-bold py-3 rounded-xl text-xs shadow"
            >
              ENTENDIDO
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
