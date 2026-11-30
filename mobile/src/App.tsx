import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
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
  ShieldAlert
} from 'lucide-react';
import logoImg from './assets/logo.png';

const SUPABASE_URL = 'https://leywfiyfluizgkhjxtxl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_voRcDIR5lq7u9Wv6Sv86-Q_r2lhk8N-';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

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
  // Estado de Sesión
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [driverRut, setDriverRut] = useState('');
  const [driverPin, setDriverPin] = useState('');
  const [driverName, setDriverName] = useState('Juan Carlos Pérez');
  const [driverId, setDriverId] = useState('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  const [loginError, setLoginError] = useState('');

  // Estado de Turno y Vehículos (Patente fija asignada por sistema)
  const [isShiftActive, setIsShiftActive] = useState(false);
  const [activeShiftId, setActiveShiftId] = useState<string | null>(null);
  const [selectedPatente, setSelectedPatente] = useState('');
  const [vehiculoTipo, setVehiculoTipo] = useState('Vehículo de Flota');

  // Telemetría & Diagnóstico
  const [gpsAccuracy, setGpsAccuracy] = useState<number>(5.2);
  const [speedKmh, setSpeedKmh] = useState<number>(0);
  const [batteryLevel, setBatteryLevel] = useState<number>(85);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(0);
  const [lastTransmittedTime, setLastTransmittedTime] = useState<string>('Nunca');

  // Modales
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showBatteryGuide, setShowBatteryGuide] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState<'samsung' | 'xiaomi' | 'huawei' | 'motorola'>('samsung');

  // Referencias para timers
  const trackingIntervalRef = useRef<any>(null);
  const lastLocationRef = useRef<{ lat: number; lng: number } | null>(null);

  // Inicialización de red, cola local y restauración de sesión activa
  useEffect(() => {
    Network.getStatus().then((status) => setIsOnline(status.connected));
    Network.addListener('networkStatusChange', (status) => {
      setIsOnline(status.connected);
      if (status.connected) {
        flushOfflineQueue();
      }
    });

    Device.getBatteryInfo().then((info) => {
      if (info.batteryLevel) setBatteryLevel(Math.round(info.batteryLevel * 100));
    });

    // Cargar cola offline existente
    const queue = JSON.parse(localStorage.getItem('offline_gps_queue') || '[]');
    setPendingQueueCount(queue.length);

    // Restaurar sesión de conductor persistente
    const savedSession = localStorage.getItem('gps_driver_session');
    if (savedSession) {
      try {
        const session = JSON.parse(savedSession);
        if (session.driverId && session.driverRut) {
          setIsLoggedIn(true);
          setDriverId(session.driverId);
          setDriverRut(session.driverRut);
          setDriverName(session.driverName || 'Conductor');
          setSelectedPatente(session.selectedPatente || 'SIN ASIGNAR');
          setVehiculoTipo(session.vehiculoTipo || 'Vehículo de Flota');

          // Comprobar de inmediato si hay un turno abierto en Supabase para este chofer
          supabase
            .from('shifts')
            .select('id, vehicle_id, inicio')
            .eq('driver_id', session.driverId)
            .is('fin', null)
            .order('inicio', { ascending: false })
            .limit(1)
            .maybeSingle()
            .then(({ data: openShift }) => {
              if (openShift) {
                setActiveShiftId(openShift.id);
                setIsShiftActive(true);
              }
            });
        }
      } catch (_) {}
    }
  }, []);

  // Enviar a Supabase o guardar en cola local
  const transmitOrEnqueue = async (point: TelemetryPoint) => {
    if (point.accuracy > 100.0) return;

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

  // Motor de rastreo en segundo plano
  useEffect(() => {
    if (!isShiftActive || !activeShiftId) {
      if (trackingIntervalRef.current) clearInterval(trackingIntervalRef.current);
      return;
    }

    const capturePosition = async () => {
      try {
        const position = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 10000,
        });

        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const acc = position.coords.accuracy || 6.0;
        const speed = position.coords.speed ? Math.max(0, position.coords.speed * 3.6) : 0;
        const heading = position.coords.heading || 0;

        setGpsAccuracy(acc);
        setSpeedKmh(Math.round(speed));
        lastLocationRef.current = { lat, lng };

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
      } catch (err) {
        console.warn('Error capturando posición GPS:', err);
      }
    };

    capturePosition();
    trackingIntervalRef.current = setInterval(capturePosition, 12000);

    return () => {
      if (trackingIntervalRef.current) clearInterval(trackingIntervalRef.current);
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

      // Guardar sesión persistente
      localStorage.setItem('gps_driver_session', JSON.stringify({
        driverId: d.id,
        driverRut,
        driverName: d.nombre,
        selectedPatente: assignedPlate,
        vehiculoTipo: assignedType,
      }));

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
        setActiveShiftId(openShift.id);
        setIsShiftActive(true);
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

      // Si ya existía un turno abierto sin finalizar en Supabase, reanudarlo
      const { data: existingShift } = await supabase
        .from('shifts')
        .select('id')
        .eq('driver_id', driverId)
        .is('fin', null)
        .order('inicio', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingShift) {
        setActiveShiftId(existingShift.id);
        setIsShiftActive(true);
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

      setActiveShiftId(newShift.id);
      setIsShiftActive(true);
    } catch (err: any) {
      alert('Error iniciando turno: ' + (err?.message || err));
    }
  };

  // Terminar Turno
  const handleStopShift = async () => {
    if (!window.confirm('¿Seguro que deseas finalizar el turno? El rastreo se detendrá inmediatamente.')) {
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
    } catch (_) {}

    await flushOfflineQueue();
    setIsShiftActive(false);
    setActiveShiftId(null);
    setSpeedKmh(0);
  };

  const finalDisplayPatente = selectedPatente.toUpperCase().trim();

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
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
                placeholder="17.422.788-8"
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
                onClick={() => {
                  if (isShiftActive) handleStopShift();
                  localStorage.removeItem('gps_driver_session');
                  setIsLoggedIn(false);
                }}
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
                ? 'Transmitiendo posición cada 12 segundos con la pantalla bloqueada.' 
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

          <div className="text-[11px] text-center text-slate-500">
            Último reporte exitoso: <span className="text-slate-400">{lastTransmittedTime}</span>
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
