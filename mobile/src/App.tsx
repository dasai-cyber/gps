import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Network } from '@capacitor/network';
import { Device } from '@capacitor/device';
import { 
  Navigation, 
  BadgeCheck, 
  Battery, 
  Wifi, 
  WifiOff, 
  AlertTriangle, 
  HelpCircle, 
  LogOut, 
  Play, 
  Square, 
  Truck, 
  ShieldAlert,
  Package,
  Plus,
  Trash2,
  RotateCw,
  CheckCircle2
} from 'lucide-react';
import logoImg from './assets/logo.png';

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

function readStoredJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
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

export default function App() {
  // Hidratación síncrona desde localStorage (cero parpadeo de Login o "Iniciar Turno" al reabrir)
  const initialSession = readStoredJSON<StoredSession>('gps_driver_session');
  const initialShift = readStoredJSON<StoredShift>('gps_active_shift');

  // Estado de Sesión
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => Boolean(initialSession?.driverId && initialSession?.driverRut));
  const [driverRut, setDriverRut] = useState<string>(() => initialSession?.driverRut || '');
  const [driverPin, setDriverPin] = useState('');
  const [driverName, setDriverName] = useState<string>(() => initialSession?.driverName || 'Conductor');
  const [driverId, setDriverId] = useState<string>(() => initialSession?.driverId || '');
  const [loginError, setLoginError] = useState('');

  // Estado de Turno y Vehículos (Patente fija asignada por sistema)
  const [isShiftActive, setIsShiftActive] = useState<boolean>(() => Boolean(initialShift?.shiftId));
  const [activeShiftId, setActiveShiftId] = useState<string | null>(() => initialShift?.shiftId || null);
  const [selectedPatente, setSelectedPatente] = useState<string>(() => initialSession?.selectedPatente || initialShift?.patente || '');
  const [vehiculoTipo, setVehiculoTipo] = useState<string>(() => initialSession?.vehiculoTipo || 'Vehículo de Flota');

  // Telemetría & Diagnóstico
  const [gpsAccuracy, setGpsAccuracy] = useState<number>(5.2);
  const [speedKmh, setSpeedKmh] = useState<number>(0);
  const [batteryLevel, setBatteryLevel] = useState<number>(85);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(0);
  const [lastTransmittedTime, setLastTransmittedTime] = useState<string>('Nunca');

  // Modales y auto-actualización APK
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showBatteryGuide, setShowBatteryGuide] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState<'samsung' | 'xiaomi' | 'huawei' | 'motorola'>('samsung');
  const [updateAvailable, setUpdateAvailable] = useState<{ versionName: string; apkUrl: string; notes?: string } | null>(null);

  // Control de Vueltas y SG del Turno
  const [vueltas, setVueltas] = useState<ShiftVuelta[]>([]);
  const [sgInput, setSgInput] = useState<string>('');
  const [obsInput, setObsInput] = useState<string>('');
  const [savingVuelta, setSavingVuelta] = useState<boolean>(false);
  const [vueltaFeedback, setVueltaFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Referencias para timers
  const trackingIntervalRef = useRef<any>(null);
  const lastLocationRef = useRef<{ lat: number; lng: number; time: number } | null>(null);

  // Guardar sesión y turno de forma persistente (Web + Servicio Nativo Android)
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

    if (HAS_NATIVE_BG_SERVICE) {
      try {
        await GpsBackground.stopTracking();
      } catch (_) {}
    }
  };

  // Verificar y sincronizar turno activo contra almacenamiento nativo + Supabase
  const syncActiveShift = async () => {
    let resolvedDriverId = readStoredJSON<StoredSession>('gps_driver_session')?.driverId || driverId;
    let resolvedDriverRut = readStoredJSON<StoredSession>('gps_driver_session')?.driverRut || driverRut;
    let resolvedDriverName = readStoredJSON<StoredSession>('gps_driver_session')?.driverName || driverName;
    let resolvedPatente = readStoredJSON<StoredSession>('gps_driver_session')?.selectedPatente || selectedPatente;
    let resolvedTipo = readStoredJSON<StoredSession>('gps_driver_session')?.vehiculoTipo || vehiculoTipo;
    let localShift = readStoredJSON<StoredShift>('gps_active_shift');

    // 1. Restaurar desde SharedPreferences nativo de Android (sobrevive limpieza de WebView)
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
          }
          setSpeedKmh(Math.round(nativeState.lastSpeed || 0));
          setGpsAccuracy(nativeState.lastAccuracy || 5);
          setBatteryLevel(nativeState.lastBattery || 100);
          setPendingQueueCount(nativeState.pendingCount || 0);
        }
      } catch (_) {}
    }

    if (!resolvedDriverId) return;

    // Refrescar patente oficial desde tecnicos (si se actualizó en base de datos)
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
          localStorage.setItem('gps_driver_session', JSON.stringify({
            driverId: resolvedDriverId,
            driverRut: resolvedDriverRut,
            driverName: resolvedDriverName,
            selectedPatente: resolvedPatente,
            vehiculoTipo: resolvedTipo,
          }));
        }
      }
    } catch (_) {}

    // 2. Sincronizar con Supabase (si hay turno abierto en servidor, mantenerlo activo siempre)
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
        // Solo cerrar localmente si Supabase confirma explícitamente que ese turno ya tiene fin
        const { data: specificShift } = await supabase
          .from('shifts')
          .select('fin')
          .eq('id', localShift.shiftId)
          .maybeSingle();
        if (specificShift && specificShift.fin) {
          await clearShiftPersistence();
        }
      }
    } catch (_) {
      // Si no hay internet, JAMÁS cerrar el turno local
    }
  };

  // Inicialización de red, cola local y restauración de sesión/turno activo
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

    // Cargar cola offline existente
    const queue = JSON.parse(localStorage.getItem('offline_gps_queue') || '[]');
    setPendingQueueCount(queue.length);

    syncActiveShift();

    // Comprobar si existe una versión nativa más reciente en Vercel (solo si la APK soporta getAppVersion)
    if (HAS_NATIVE_BG_SERVICE) {
      Promise.all([
        GpsBackground.getAppVersion().catch(() => null),
        fetch(`/version.json?t=${Date.now()}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]).then(([localVer, remoteVer]) => {
        if (
          localVer &&
          typeof localVer.versionCode === 'number' &&
          remoteVer &&
          typeof remoteVer.versionCode === 'number' &&
          remoteVer.versionCode > localVer.versionCode
        ) {
          setUpdateAvailable({
            versionName: remoteVer.versionName || 'Nueva',
            apkUrl: remoteVer.apkUrl || 'https://mobile-ten-wine.vercel.app/GPS-Conductor.apk',
            notes: remoteVer.notes,
          });
        }
      });
    }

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
    if (point.accuracy > 500.0) return;

    try {
      const net = await Network.getStatus();
      if (net.connected) {
        const { error } = await supabase.from('locations').insert(point);
        if (!error) {
          setLastTransmittedTime(new Date().toLocaleTimeString('es-CL'));
          return;
        }
      }
    } catch (_) {}

    const queue: TelemetryPoint[] = JSON.parse(localStorage.getItem('offline_gps_queue') || '[]');
    queue.push(point);
    localStorage.setItem('offline_gps_queue', JSON.stringify(queue));
    setPendingQueueCount(queue.length);
  };

  // Vaciar cola offline al recuperar internet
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

  // Motor de rastreo en segundo plano (Nativo Android o fallback Web)
  useEffect(() => {
    if (!isShiftActive || !activeShiftId) {
      if (trackingIntervalRef.current) clearInterval(trackingIntervalRef.current);
      return;
    }

    if (HAS_NATIVE_BG_SERVICE) {
      // En APK Android v1.3+: el servicio nativo GpsTrackingService captura GPS satelital cada 1s (velocidad Doppler real)
      // y envía cada 5s en movimiento incluso con app cerrada. La pantalla refresca el velocímetro cada 1.5s.
      const pollNativeMetrics = async () => {
        try {
          const st = await GpsBackground.getState();
          setSpeedKmh(Math.round(st.lastSpeed || 0));
          setGpsAccuracy(st.lastAccuracy || 5);
          if (st.lastBattery) setBatteryLevel(st.lastBattery);
          if (st.lastSentTime && st.lastSentTime !== 'Nunca') {
            setLastTransmittedTime(st.lastSentTime);
          }
          setPendingQueueCount(st.pendingCount || 0);
        } catch (_) {}
      };

      pollNativeMetrics();
      trackingIntervalRef.current = setInterval(pollNativeMetrics, 1500);

      return () => {
        if (trackingIntervalRef.current) clearInterval(trackingIntervalRef.current);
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

    const handleCoords = async (coords: { latitude: number; longitude: number; accuracy: number; speed: number | null; heading: number | null }, forceSend = false) => {
      if (isCancelled) return;
      const lat = coords.latitude;
      const lng = coords.longitude;
      const acc = coords.accuracy || 6.0;
      const { speed, heading } = computeMovement(lat, lng, coords.speed, coords.heading);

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

    // Flujo continuo watchPosition para obtener velocidad Doppler real instantánea
    Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 1000 },
      (position, err) => {
        if (!err && position) {
          handleCoords(position.coords, false);
        }
      }
    ).then((id) => {
      if (isCancelled) {
        Geolocation.clearWatch({ id }).catch(() => {});
      } else {
        watchId = id;
      }
    }).catch(() => {});

    // Latido de respaldo si watchPosition no dispara estando estacionado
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
      if (watchId) {
        Geolocation.clearWatch({ id: watchId }).catch(() => {});
      }
    };
  }, [isShiftActive, activeShiftId]);

  // Manejar Login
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

      // Buscar conductor por RUT (flexible: con puntos, sin puntos o limpio)
      const { data: d, error: dErr } = await supabase
        .from('drivers')
        .select('id, nombre, rut')
        .or(`rut.eq.${withoutDots},rut.eq.${withDots},rut.eq.${clean}`)
        .maybeSingle();

      if (dErr || !d) {
        setLoginError('RUT no encontrado en la lista de conductores autorizados.');
        return;
      }

      // Validar PIN de seguridad (1234 predeterminado)
      if (driverPin !== '1234') {
        setLoginError('PIN de seguridad incorrecto. (PIN asignado: 1234)');
        return;
      }

      setDriverId(d.id);
      setDriverName(d.nombre);

      // Buscar si el conductor tiene una patente habitual asignada en tecnicos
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

      // Guardar sesión persistente (Web + Nativo Android)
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

      // Comprobar de inmediato si ya tiene un turno abierto en Supabase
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

  // Iniciar Turno (Usa únicamente la patente oficial asignada por sistema)
  const handleStartShift = async () => {
    const finalPatente = selectedPatente.toUpperCase().trim();
    if (!finalPatente || finalPatente === 'SIN ASIGNAR') {
      alert('Atención: No tienes una patente de vehículo asignada en el sistema. Contacta a operaciones.');
      return;
    }

    if (!driverId || driverId === 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') {
      alert('Error: Sesión de conductor no válida. Por favor vuelva a iniciar sesión.');
      setIsLoggedIn(false);
      return;
    }

    try {
      const perm = await Geolocation.requestPermissions();
      if (perm.location === 'denied') {
        alert('Debe conceder permiso de ubicación para iniciar el turno.');
        return;
      }

      // Si ya existía un turno abierto sin finalizar en Supabase, reanudarlo sin duplicar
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
        return;
      }

      // Buscar si el vehículo ya existe en vehicles, si no crearlo
      let { data: v } = await supabase.from('vehicles').select('id').eq('patente', finalPatente).maybeSingle();
      if (!v) {
        try {
          const { data: newV } = await supabase.from('vehicles').insert({ patente: finalPatente, tipo: vehiculoTipo, activo: true }).select('id').single();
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
        alert('Error al iniciar turno en el servidor: ' + (shiftErr?.message || 'No se pudo crear el turno'));
        return;
      }

      await activateShiftPersistence(newShift.id, {
        driverId,
        driverRut,
        driverName,
        patente: finalPatente,
        vehiculoTipo,
      });
    } catch (err: any) {
      alert('Error iniciando turno: ' + (err?.message || err));
    }
  };

  // Cargar vueltas registradas en el turno activo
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

  // Sincronizar automáticamente las vueltas y SG con la tabla public.servicios de OpsDasai (V1..V7, SG1..SG7, PUNTOS, HORARIO)
  const syncVueltasToOpsDasai = async (
    currentVueltas: ShiftVuelta[],
    options?: { isClosingShift?: boolean; latestObs?: string }
  ): Promise<boolean> => {
    try {
      const now = new Date();
      const todayCl = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santiago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now);
      const horaCl = new Intl.DateTimeFormat('es-CL', {
        timeZone: 'America/Santiago',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(now);

      const plateClean = selectedPatente.toUpperCase().trim();
      const nameClean = (driverName || '').toUpperCase().trim();

      // Ordenar vueltas por número y armar campos v1..v7 y sg1..sg7 que lee OpsDasai
      const sorted = [...currentVueltas].sort((a, b) => a.numero_vuelta - b.numero_vuelta);
      const vFields: Record<string, string> = {};
      let totalSg = 0;
      for (let i = 1; i <= 7; i++) {
        const item = sorted[i - 1];
        if (item) {
          vFields[`v${i}`] = 'OK';
          vFields[`sg${i}`] = String(item.cantidad_sg);
          totalSg += item.cantidad_sg || 0;
        } else {
          vFields[`v${i}`] = '';
          vFields[`sg${i}`] = '';
        }
      }

      // Buscar si ya existe un servicio de hoy en OpsDasai para esta patente o conductor
      const { data: todayRows } = await supabase
        .from('servicios')
        .select('id, data')
        .eq('data->>fecha', todayCl);

      const existing = (todayRows || []).find((row: any) => {
        const rp = (row.data?.patente || '').toUpperCase().trim();
        const rn = (row.data?.asignadoA || '').toUpperCase().trim();
        return (plateClean && rp === plateClean) || (nameClean && rn === nameClean);
      });

      if (existing) {
        const updatedData = {
          ...existing.data,
          ...vFields,
          sg: vFields.sg1 || existing.data?.sg || '',
          puntos: String(totalSg),
          horaInicio: existing.data?.horaInicio || horaCl,
          ...(options?.isClosingShift ? { horaTermino: horaCl } : {}),
        };
        const { error: updErr } = await supabase
          .from('servicios')
          .update({ data: updatedData })
          .eq('id', existing.id);
        return !updErr;
      }

      // Si no existía servicio de hoy en OpsDasai y hay vueltas registradas, crearlo automáticamente
      if (sorted.length === 0) return false;

      // Detectar categoría oficial del técnico (Paquetería / DHL / Supermercado)
      let categoria = 'coordinacion';
      let prefix = 'coord';
      let defaultLocal = options?.latestObs || 'SUPERMERCADO';
      let comunaTech = '';
      try {
        const cleanRut = (driverRut || '').replace(/[^0-9kK]/g, '').toUpperCase();
        const { data: tecnicos } = await supabase.from('tecnicos').select('data').limit(100);
        const match = (tecnicos || []).find(
          (t: any) => (t.data?.rut || '').replace(/[^0-9kK]/g, '').toUpperCase() === cleanRut
        );
        const tipoServ = (match?.data?.tipoServicio || '').toLowerCase();
        comunaTech = match?.data?.comuna || '';
        if (tipoServ.includes('paquet')) {
          categoria = 'paqueteria';
          prefix = 'paq';
          defaultLocal = options?.latestObs || 'PAQUETERIA';
        } else if (tipoServ.includes('dhl')) {
          categoria = 'dhl';
          prefix = 'dhl';
          defaultLocal = options?.latestObs || 'DHL';
        }
      } catch (_) {}

      const newId = `${prefix}-${Date.now()}`;
      const newServiceData = {
        ...vFields,
        sg: vFields.sg1 || '',
        type: categoria,
        categoria,
        fecha: todayCl,
        folio: '',
        local: defaultLocal,
        comuna: comunaTech,
        puntos: String(totalSg),
        patente: plateClean,
        vueltas: String(sorted.length),
        valorDia: '',
        vehiculo: vehiculoTipo || 'Furgón',
        adicional: '',
        asignadoA: nameClean,
        horaInicio: horaCl,
        horaTermino: options?.isClosingShift ? horaCl : '',
      };

      const { error: insErr } = await supabase
        .from('servicios')
        .insert({ id: newId, data: newServiceData });
      return !insErr;
    } catch (e) {
      console.warn('Error sincronizando vueltas con OpsDasai:', e);
      return false;
    }
  };

  const handleAddVuelta = async (e: React.FormEvent) => {
    e.preventDefault();
    setVueltaFeedback(null);

    if (!activeShiftId || !driverId) {
      setVueltaFeedback({ type: 'err', text: 'Primero debes iniciar tu turno.' });
      return;
    }

    const sgNum = parseInt(sgInput, 10);
    if (Number.isNaN(sgNum) || sgNum < 0) {
      setVueltaFeedback({ type: 'err', text: 'Ingresa una cantidad válida de SG.' });
      return;
    }

    const nextVueltaNum = vueltas.length > 0
      ? Math.max(...vueltas.map((v) => v.numero_vuelta)) + 1
      : 1;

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
        setVueltaFeedback({
          type: 'err',
          text: 'No se pudo guardar la vuelta. Verifica conexión o avisa a central.',
        });
      } else {
        const nextList = [...vueltas, data as ShiftVuelta];
        setVueltas(nextList);
        setSgInput('');
        setObsInput('');
        const syncedOps = await syncVueltasToOpsDasai(nextList, { latestObs: obsClean });
        setVueltaFeedback({
          type: 'ok',
          text: syncedOps
            ? `Vuelta #${nextVueltaNum} guardada (${sgNum} SG) • Sincronizado en OpsDasai`
            : `Vuelta #${nextVueltaNum} guardada (${sgNum} SG)`,
        });
        setTimeout(() => setVueltaFeedback(null), 4000);
      }
    } catch (err: any) {
      setVueltaFeedback({ type: 'err', text: 'Error de red al guardar vuelta.' });
    } finally {
      setSavingVuelta(false);
    }
  };

  const handleDeleteVuelta = async (vuelta: ShiftVuelta) => {
    if (!window.confirm(`¿Eliminar Vuelta #${vuelta.numero_vuelta} (${vuelta.cantidad_sg} SG)?`)) return;
    try {
      const { error } = await supabase.from('shift_vueltas').delete().eq('id', vuelta.id);
      if (!error) {
        const remaining = vueltas.filter((v) => v.id !== vuelta.id);
        setVueltas(remaining);
        await syncVueltasToOpsDasai(remaining);
      }
    } catch (_) {}
  };

  const totalSgTurno = vueltas.reduce((acc, v) => acc + (v.cantidad_sg || 0), 0);

  // Terminar Turno (ÚNICA forma de cerrar el turno y detener el rastreo en segundo plano)
  const handleStopShift = async () => {
    const resumen = vueltas.length > 0
      ? `\n\nResumen del turno: ${vueltas.length} ${vueltas.length === 1 ? 'vuelta' : 'vueltas'} y ${totalSgTurno} SG registrados.`
      : '\n\n(No registraste vueltas en este turno todavía.)';
    if (!window.confirm(`¿Seguro que deseas finalizar el turno? El rastreo se detendrá inmediatamente.${resumen}`)) {
      return;
    }

    try {
      const now = new Date().toISOString();
      if (activeShiftId) {
        await supabase.from('shifts').update({ fin: now }).eq('id', activeShiftId);
      }
      if (driverId) {
        // Cerrar cualquier turno restante para este conductor
        await supabase.from('shifts').update({ fin: now }).eq('driver_id', driverId).is('fin', null);
      }
      if (vueltas.length > 0) {
        await syncVueltasToOpsDasai(vueltas, { isClosingShift: true });
      }
    } catch (_) {}

    await flushOfflineQueue();
    await clearShiftPersistence();
  };

  const handleLogout = async () => {
    if (isShiftActive) {
      alert('Tienes un turno activo. Primero presiona "TERMINAR TURNO" antes de cerrar sesión.');
      return;
    }
    localStorage.removeItem('gps_driver_session');
    localStorage.removeItem('gps_active_shift');
    if (HAS_NATIVE_BG_SERVICE) {
      try {
        await GpsBackground.clearSession();
      } catch (_) {}
    }
    setIsLoggedIn(false);
  };

  const finalDisplayPatente = selectedPatente.toUpperCase().trim();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {updateAvailable && (
        <div className="bg-gradient-to-r from-blue-600 to-purple-600 px-3 py-2.5 flex items-center justify-between gap-2 text-xs text-white shadow-lg">
          <div className="min-w-0 flex-1">
            <div className="font-bold">Nueva versión v{updateAvailable.versionName} disponible</div>
            {updateAvailable.notes && <div className="text-[10px] text-blue-100 truncate">{updateAvailable.notes}</div>}
          </div>
          <button
            type="button"
            onClick={() => {
              const win = window.open(updateAvailable.apkUrl, '_system');
              if (!win) {
                window.location.href = updateAvailable.apkUrl;
              }
            }}
            className="shrink-0 bg-white text-blue-700 font-bold px-3 py-1.5 rounded-lg text-[11px] shadow active:scale-95"
          >
            Actualizar
          </button>
          <button
            type="button"
            onClick={() => setUpdateAvailable(null)}
            aria-label="Cerrar aviso"
            className="shrink-0 w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold flex items-center justify-center text-sm"
          >
            ✕
          </button>
        </div>
      )}
      {!isLoggedIn ? (
        /* Pantalla de Login */
        <div className="flex-1 flex flex-col justify-center items-center px-6 py-12 max-w-md mx-auto w-full">
          <div className="flex flex-col items-center mb-6 text-center">
            <div className="w-24 h-24 rounded-3xl overflow-hidden shadow-2xl shadow-purple-500/25 border-2 border-purple-500/30 mb-3 bg-white p-1 flex items-center justify-center">
              <img src={logoImg} alt="Dasai Logo" className="w-full h-full object-contain rounded-2xl" />
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white mb-0.5">GPS Conductor</h1>
            <p className="text-xs text-slate-400">Dasai • Calidad & Servicio</p>
          </div>

          <form onSubmit={handleLogin} className="w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">RUT del Conductor</label>
              <input
                type="text"
                value={driverRut}
                onChange={(e) => setDriverRut(formatRutInput(e.target.value))}
                placeholder="Ingresa tu RUT"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm font-semibold tracking-wide focus:border-blue-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">PIN Numérico</label>
              <input
                type="password"
                maxLength={6}
                value={driverPin}
                onChange={(e) => setDriverPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm font-semibold tracking-widest focus:border-blue-500 focus:outline-none"
                required
              />
            </div>

            {loginError && (
              <div className="p-3 bg-red-950/60 border border-red-800 rounded-xl text-xs text-red-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-bold py-3.5 rounded-xl shadow-lg transition-all text-sm tracking-wide"
            >
              INGRESAR AL SISTEMA
            </button>
          </form>
        </div>
      ) : (
        /* Pantalla Principal del Conductor */
        <div className="flex-1 flex flex-col max-w-md mx-auto w-full p-4 space-y-4">
          {/* Header */}
          <header className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center space-x-3">
              <img src={logoImg} alt="Dasai" className="w-10 h-10 rounded-xl object-contain bg-white p-0.5 shadow border border-purple-500/30" />
              <div>
                <h2 className="font-bold text-sm text-white">{driverName}</h2>
                <p className="text-[11px] font-mono text-slate-400">RUT: {driverRut}</p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={() => setShowBatteryGuide(true)}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-amber-400 hover:bg-slate-800"
                title="Guía de batería"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
              <button
                onClick={handleLogout}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
                title="Cerrar sesión"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Banner de Estado de Turno */}
          <div className={`p-4 rounded-2xl border transition-all ${
            isShiftActive 
              ? 'bg-emerald-950/30 border-emerald-500/50 shadow-lg shadow-emerald-950/40' 
              : 'bg-slate-900 border-slate-800'
          }`}>
            <div className="flex items-center space-x-3 mb-2">
              <div className={`w-3.5 h-3.5 rounded-full ${isShiftActive ? 'bg-emerald-400 animate-ping' : 'bg-slate-600'}`} />
              <span className={`text-xs font-bold uppercase tracking-wider ${isShiftActive ? 'text-emerald-400' : 'text-slate-400'}`}>
                {isShiftActive ? `En Turno • Patente ${finalDisplayPatente}` : 'Sin Turno Activo'}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              {isShiftActive 
                ? (HAS_NATIVE_BG_SERVICE
                    ? 'Turno protegido en 2do plano: el GPS sigue activo aunque cierres la app o bloquees el teléfono.'
                    : 'Transmitiendo posición en vivo. El turno permanecerá abierto hasta presionar Terminar Turno.')
                : 'Verifique su patente asignada e inicie su turno para comenzar.'}
            </p>
          </div>

          {/* Tarjeta de Vehículo Asignado Oficial (Fijo, Inmodificable) */}
          <div className="p-4 bg-slate-900 border border-slate-800 rounded-2xl shadow-md space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 font-semibold flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-purple-400" />
                Vehículo Asignado
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2.5 py-0.5 rounded-full">
                <BadgeCheck className="w-3.5 h-3.5" />
                Oficial Central
              </span>
            </div>

            <div className="flex items-center justify-between bg-slate-950 border border-slate-800/80 rounded-xl px-4 py-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block mb-0.5">Patente Registrada</span>
                <span className="font-mono text-2xl font-black text-white tracking-widest">
                  {selectedPatente || 'SIN ASIGNAR'}
                </span>
              </div>
              <div className="text-right">
                <span className="text-xs font-semibold text-slate-200 block">
                  {vehiculoTipo}
                </span>
                <span className="text-[10px] text-slate-500 flex items-center justify-end gap-1">
                  <ShieldAlert className="w-3 h-3 text-slate-400" />
                  Inmodificable
                </span>
              </div>
            </div>
          </div>

          {/* Control de Vueltas y SG por Vuelta (visible durante el turno activo) */}
          {isShiftActive && (
            <div className="p-4 bg-slate-900 border border-indigo-500/40 rounded-2xl shadow-lg space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center">
                    <RotateCw className="w-4 h-4 text-indigo-400" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-white leading-tight">Vueltas y SG del Turno</h3>
                    <p className="text-[10px] text-slate-400">Registra cada vuelta que realizas</p>
                  </div>
                </div>
                <span className="text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 px-2.5 py-1 rounded-full">
                  {vueltas.length} {vueltas.length === 1 ? 'vuelta' : 'vueltas'} • {totalSgTurno} SG
                </span>
              </div>

              <form onSubmit={handleAddVuelta} className="space-y-2.5 bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-semibold text-indigo-300">
                    Nueva Vuelta #{vueltas.length > 0 ? Math.max(...vueltas.map((v) => v.numero_vuelta)) + 1 : 1}
                  </span>
                  <span>Patente: {finalDisplayPatente}</span>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Cantidad SG</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={999}
                      value={sgInput}
                      onChange={(e) => setSgInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="Ej: 25"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm font-bold focus:border-indigo-500 focus:outline-none"
                      required
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="block text-[10px] font-semibold text-slate-400 mb-1">Nota (opcional)</label>
                    <input
                      type="text"
                      maxLength={80}
                      value={obsInput}
                      onChange={(e) => setObsInput(e.target.value)}
                      placeholder="Ej: Comuna / cliente"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                {vueltaFeedback && (
                  <div className={`px-3 py-2 rounded-lg text-[11px] font-medium flex items-center gap-1.5 ${
                    vueltaFeedback.type === 'ok'
                      ? 'bg-emerald-950/70 border border-emerald-700/60 text-emerald-300'
                      : 'bg-red-950/70 border border-red-700/60 text-red-300'
                  }`}>
                    {vueltaFeedback.type === 'ok' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{vueltaFeedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingVuelta || !sgInput}
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {savingVuelta
                      ? 'Guardando...'
                      : `Registrar Vuelta #${vueltas.length > 0 ? Math.max(...vueltas.map((v) => v.numero_vuelta)) + 1 : 1}`}
                  </span>
                </button>
              </form>

              {vueltas.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                  {vueltas.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between bg-slate-950/80 border border-slate-800/80 rounded-xl px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0 font-mono font-bold text-[11px] bg-indigo-950 text-indigo-300 border border-indigo-800/70 px-2 py-0.5 rounded-md">
                          V{v.numero_vuelta}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-white flex items-center gap-1.5">
                            <Package className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{v.cantidad_sg} SG</span>
                            <span className="text-[10px] font-normal text-slate-500">
                              • {new Date(v.created_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          {v.observacion && (
                            <p className="text-[10px] text-slate-400 truncate">{v.observacion}</p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteVuelta(v)}
                        className="p-1.5 text-slate-500 hover:text-red-400 transition-colors shrink-0"
                        title="Eliminar vuelta"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Grilla de Telemetría */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl">
              <div className="flex items-center space-x-1.5 text-slate-400 text-[11px] mb-1">
                <Navigation className="w-3.5 h-3.5 text-blue-400" />
                <span>Velocímetro</span>
              </div>
              <div className="text-lg font-bold text-white">{speedKmh} <span className="text-xs text-slate-400 font-normal">km/h</span></div>
            </div>

            <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl">
              <div className="flex items-center space-x-1.5 text-slate-400 text-[11px] mb-1">
                <BadgeCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Precisión GPS</span>
              </div>
              <div className="text-lg font-bold text-white">±{gpsAccuracy.toFixed(0)} <span className="text-xs text-slate-400 font-normal">metros</span></div>
            </div>

            <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl">
              <div className="flex items-center space-x-1.5 text-slate-400 text-[11px] mb-1">
                <Battery className="w-3.5 h-3.5 text-amber-400" />
                <span>Batería</span>
              </div>
              <div className="text-lg font-bold text-white">{batteryLevel}%</div>
            </div>

            <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl">
              <div className="flex items-center space-x-1.5 text-slate-400 text-[11px] mb-1">
                {isOnline ? <Wifi className="w-3.5 h-3.5 text-emerald-400" /> : <WifiOff className="w-3.5 h-3.5 text-red-400" />}
                <span>Red & Cola</span>
              </div>
              <div className="text-xs font-bold text-white mt-1">
                {isOnline ? 'En línea' : 'Sin Señal'} {pendingQueueCount > 0 && `(${pendingQueueCount} p.)`}
              </div>
            </div>
          </div>

          <div className="text-[11px] text-center text-slate-500 space-y-0.5">
            <div>Último reporte exitoso: <span className="text-slate-400">{lastTransmittedTime}</span></div>
            <div className="text-[10px] text-slate-600">
              v1.4 • {HAS_NATIVE_BG_SERVICE ? 'Servicio 2do Plano Nativo' : 'Modo Web'}
            </div>
          </div>

          <div className="flex-1" />

          {/* Botón Principal INICIAR / TERMINAR */}
          <button
            onClick={isShiftActive ? handleStopShift : handleStartShift}
            className={`w-full py-4 rounded-2xl font-bold text-base flex items-center justify-center space-x-2 shadow-xl transition-all ${
              isShiftActive
                ? 'bg-red-600 hover:bg-red-500 text-white shadow-red-600/30'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30'
            }`}
          >
            {isShiftActive ? (
              <>
                <Square className="w-5 h-5 fill-current" />
                <span>TERMINAR TURNO</span>
              </>
            ) : (
              <>
                <Play className="w-5 h-5 fill-current" />
                <span>INICIAR TURNO</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Modal Consentimiento de Privacidad (Chile) */}
      {showPrivacyModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-sm w-full space-y-4">
            <div className="flex items-center space-x-2 text-blue-400">
              <ShieldAlert className="w-6 h-6" />
              <h3 className="font-bold text-base text-white">Privacidad y Telemetría</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              En conformidad con la legislación laboral chilena sobre privacidad:
              <br /><br />
              • La geolocalización satelital se recopila **únicamente** durante el turno activo.
              <br />
              • Al presionar "TERMINAR TURNO", el rastreo se detiene inmediatamente.
              <br />
              • Solo el personal de despacho y logística tiene acceso a las coordenadas.
            </p>
            <button
              onClick={async () => {
                localStorage.setItem('chile_privacy_consent', 'true');
                setShowPrivacyModal(false);
                await completeUserLogin();
              }}
              className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 rounded-xl text-xs"
            >
              ACEPTO Y COMPRENDO
            </button>
          </div>
        </div>
      )}

      {/* Modal Guía de Batería por Marca */}
      {showBatteryGuide && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-sm w-full space-y-4 max-h-[85vh] overflow-y-auto">
            <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
              <HelpCircle className="w-4 h-4 text-amber-400" />
              Ahorro de Batería por Fabricante
            </h3>
            
            <div className="flex space-x-1 bg-slate-950 p-1 rounded-xl">
              {(['samsung', 'xiaomi', 'huawei', 'motorola'] as const).map((brand) => (
                <button
                  key={brand}
                  onClick={() => setSelectedBrand(brand)}
                  className={`flex-1 py-1 text-[11px] font-bold rounded-lg capitalize ${
                    selectedBrand === brand ? 'bg-blue-600 text-white' : 'text-slate-400'
                  }`}
                >
                  {brand}
                </button>
              ))}
            </div>

            <div className="text-xs text-slate-300 space-y-2 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              {selectedBrand === 'samsung' && (
                <>
                  <p>1. Ajustes &gt; Cuidado del dispositivo &gt; Batería.</p>
                  <p>2. "Límites de uso en segundo plano" &gt; "Aplicaciones que nunca se suspenden".</p>
                  <p>3. Agregar **GPS Conductor**.</p>
                </>
              )}
              {selectedBrand === 'xiaomi' && (
                <>
                  <p>1. Ajustes &gt; Aplicaciones &gt; GPS Conductor.</p>
                  <p>2. Activar **Inicio Automático**.</p>
                  <p>3. En Ahorro de batería, seleccionar **Sin restricciones**.</p>
                </>
              )}
              {selectedBrand === 'huawei' && (
                <>
                  <p>1. Ajustes &gt; Batería &gt; Inicio de aplicaciones.</p>
                  <p>2. Desactivar automático en GPS Conductor.</p>
                  <p>3. Activar manualmente: Ejecutar en segundo plano.</p>
                </>
              )}
              {selectedBrand === 'motorola' && (
                <>
                  <p>1. Ajustes &gt; Apps &gt; GPS Conductor &gt; Batería.</p>
                  <p>2. Seleccionar opción **Sin restricciones**.</p>
                </>
              )}
            </div>

            <button
              onClick={() => setShowBatteryGuide(false)}
              className="w-full bg-slate-800 hover:bg-slate-700 text-white font-semibold py-2.5 rounded-xl text-xs"
            >
              Cerrar Guía
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
