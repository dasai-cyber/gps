'use client';

import { useState, useEffect, useCallback } from 'react';
import { Map as MapIcon, Users, Radio, RotateCw, PanelLeftClose, PanelLeftOpen, Maximize2, Minimize2 } from 'lucide-react';
import FleetMapDynamic from '@/components/Map/FleetMapDynamic';
import FleetSidebar from '@/components/Sidebar/FleetSidebar';
import RouteHistoryModal from '@/components/History/RouteHistoryModal';
import DeviceStatusDrawer from '@/components/DeviceStatus/DeviceStatusDrawer';
import VueltasReportModal from '@/components/Vueltas/VueltasReportModal';
import AlertsBanner from '@/components/Alerts/AlertsBanner';
import DriverChatDrawer from '@/components/Chat/DriverChatDrawer';
import { FleetLiveVehicle, RouteHistoryData, AlertItem } from '@/types/fleet';
import { INITIAL_FLEET_VEHICLES, INITIAL_ALERTS } from '@/lib/mockData';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

export default function DashboardPage() {
  const [vehicles, setVehicles] = useState<FleetLiveVehicle[]>(() =>
    isSupabaseConfigured ? [] : INITIAL_FLEET_VEHICLES
  );
  const [alerts, setAlerts] = useState<AlertItem[]>(() =>
    isSupabaseConfigured ? [] : INITIAL_ALERTS
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  // Modales y vistas secundarias
  const [historyVehicle, setHistoryVehicle] = useState<FleetLiveVehicle | null>(null);
  const [deviceStatusVehicle, setDeviceStatusVehicle] = useState<FleetLiveVehicle | null>(null);
  const [activeHistoryOnMap, setActiveHistoryOnMap] = useState<RouteHistoryData | null>(null);
  const [isVueltasOpen, setIsVueltasOpen] = useState<boolean>(false);
  const [vueltasFilterDriverId, setVueltasFilterDriverId] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [chatDriverId, setChatDriverId] = useState<string | null>(null);

  // Estado del simulador demo (desactivado por defecto para usar 100% GPS real)
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  // Navegación móvil (Mapa vs Lista de Flota) y controles de tamaño del mapa en escritorio
  const [mobileTab, setMobileTab] = useState<'map' | 'list'>('map');
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    setIsMounted(true);
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (_) {}
  };

  // Conexión Supabase Realtime (si está configurado con credenciales válidas)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    // Cargar datos iniciales desde la vista de Supabase
    async function fetchInitialData() {
      try {
        const { data, error } = await supabase!
          .from('v_fleet_live')
          .select('*');

        // Cargar datos de técnicos para asociar patentes habituales
        const { data: tecnicos } = await supabase!.from('tecnicos').select('data');
        const plateByRut = new Map<string, { patente: string; tipo: string }>();
        if (tecnicos) {
          tecnicos.forEach((t) => {
            if (t.data?.rut && t.data?.patente) {
              const cleanRut = t.data.rut.replace(/[^0-9kK]/g, '').toUpperCase();
              plateByRut.set(cleanRut, {
                patente: t.data.patente.toUpperCase().trim(),
                tipo: t.data.tipoVehiculo || 'Furgón',
              });
            }
          });
        }

        // Cargar vueltas y SG del día de hoy (hora Chile)
        const vueltasByDriver = new Map<string, { vueltas: number; sg: number }>();
        try {
          const todayCl = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Santiago',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date());
          const { data: vueltasData } = await supabase!
            .from('shift_vueltas')
            .select('driver_id, cantidad_sg')
            .eq('fecha', todayCl);
          if (vueltasData) {
            vueltasData.forEach((r: any) => {
              const cur = vueltasByDriver.get(r.driver_id) || { vueltas: 0, sg: 0 };
              cur.vueltas += 1;
              cur.sg += Number(r.cantidad_sg || 0);
              vueltasByDriver.set(r.driver_id, cur);
            });
          }
        } catch (_) {}

        if (!error && data && data.length > 0) {
          // Consultar la última ubicación real en `locations` para todos los turnos activos
          const activeShiftIds = data
            .filter((v: any) => v.shift_activo && v.shift_id)
            .map((v: any) => v.shift_id as string);

          const latestLocByShift = new Map<string, any>();
          const estadoByShift = new Map<string, string>();
          if (activeShiftIds.length > 0) {
            try {
              const { data: recentLocs } = await supabase!
                .from('locations')
                .select('shift_id, lat, lng, speed, heading, accuracy, battery, recorded_at')
                .in('shift_id', activeShiftIds)
                .order('recorded_at', { ascending: false })
                .limit(200);
              if (recentLocs) {
                recentLocs.forEach((loc: any) => {
                  if (!latestLocByShift.has(loc.shift_id)) {
                    latestLocByShift.set(loc.shift_id, loc);
                  }
                });
              }
            } catch (_) {}

            // Leer estado real del chofer (En ruta, Cargando, En entrega, En pausa, Incidente) desde categoría gps
            try {
              const gpsIds = activeShiftIds.map((id) => `gps-${id}`);
              const { data: gpsSrvRows } = await supabase!
                .from('servicios')
                .select('id, data')
                .in('id', gpsIds);
              if (gpsSrvRows) {
                gpsSrvRows.forEach((row: any) => {
                  const sid = String(row.id || '').replace(/^gps-/, '');
                  const est = row.data?.estado;
                  if (sid && est) {
                    estadoByShift.set(sid, String(est));
                  }
                });
              }
            } catch (_) {}
          }

          const isDefaultSantiago = (lat?: number | null, lng?: number | null) =>
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            (Math.abs(Number(lat) - -33.4489) < 0.00025 && Math.abs(Number(lng) - -70.6693) < 0.00025);

          const enriched = data.map((v: any) => {
            const cleanRut = (v.conductor_rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
            const techInfo = plateByRut.get(cleanRut);
            const vStats = vueltasByDriver.get(v.driver_id);
            const realLoc = v.shift_id ? latestLocByShift.get(v.shift_id) : null;

            const finalLat = realLoc ? realLoc.lat : v.lat;
            const finalLng = realLoc ? realLoc.lng : v.lng;
            const tieneGpsReal = Boolean(realLoc) || !isDefaultSantiago(finalLat, finalLng);

            return {
              ...v,
              lat: finalLat,
              lng: finalLng,
              speed: realLoc ? Number(realLoc.speed || 0) : Number(v.speed || 0),
              heading: realLoc ? Number(realLoc.heading || 0) : Number(v.heading || 0),
              accuracy: realLoc ? Number(realLoc.accuracy || 10) : Number(v.accuracy || 10),
              battery: realLoc ? Number(realLoc.battery ?? 100) : Number(v.battery ?? 100),
              ultima_ubicacion: realLoc ? realLoc.recorded_at : v.ultima_ubicacion,
              vehiculo_patente: v.vehiculo_patente || techInfo?.patente || 'SIN ASIGNAR',
              vehiculo_tipo: v.vehiculo_tipo || techInfo?.tipo || 'Vehículo de Flota',
              // Mientras el chofer tenga turno activo, siempre permanece activo hasta Terminar Turno
              estado_operativo: v.shift_activo ? 'en_movimiento' : 'fuera_de_turno',
              estado_chofer: v.shift_activo ? (v.shift_id ? estadoByShift.get(v.shift_id) || 'En ruta' : 'En ruta') : null,
              vueltas_hoy: vStats?.vueltas || 0,
              sg_hoy: vStats?.sg || 0,
              tiene_gps_real: tieneGpsReal,
            };
          });
          setVehicles(enriched as FleetLiveVehicle[]);
        }

        const { data: alertsData } = await supabase!
          .from('alerts')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(30);

        if (alertsData) {
          setAlerts(alertsData as AlertItem[]);
        }
      } catch (err) {
        console.warn('Usando datos locales por error al conectar con Supabase:', err);
      }
    }

    fetchInitialData();

    // Sincronización periódica cada 6s para mantener el mapa y telemetría siempre al día
    const syncInterval = setInterval(fetchInitialData, 6000);

    // Suscripción en tiempo real a nuevas ubicaciones, turnos y alertas
    const locationChannel = supabase
      .channel('fleet_telemetry_live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'locations' },
        (payload) => {
          const newLoc = payload.new;
          let matched = false;
          setVehicles((prev) =>
            prev.map((v) => {
              if (v.shift_id === newLoc.shift_id) {
                matched = true;
                return {
                  ...v,
                  lat: newLoc.lat,
                  lng: newLoc.lng,
                  speed: newLoc.speed,
                  heading: newLoc.heading,
                  accuracy: newLoc.accuracy,
                  battery: newLoc.battery,
                  ultima_ubicacion: newLoc.recorded_at,
                  shift_activo: true,
                  estado_operativo: 'en_movimiento',
                  tiene_gps_real: true,
                };
              }
              return v;
            })
          );
          // Si la ubicación pertenece a un nuevo turno no cargado aún, recargar
          if (!matched) {
            fetchInitialData();
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shifts' },
        () => {
          fetchInitialData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shift_vueltas' },
        () => {
          fetchInitialData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'servicios' },
        (payload: any) => {
          const row = payload.new;
          if (row?.id && String(row.id).startsWith('gps-')) {
            fetchInitialData();
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'alerts' },
        (payload) => {
          const item = payload.new as AlertItem;
          if (!item || item.atendida || item.detalle?.origen === 'respuesta_central') return;
          setAlerts((prev) => (prev.some((a) => a.id === item.id) ? prev : [item, ...prev]));
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'alerts' },
        (payload) => {
          const updated = payload.new as AlertItem;
          if (!updated) return;
          setAlerts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        }
      )
      .subscribe();

    return () => {
      clearInterval(syncInterval);
      if (supabase) {
        supabase.removeChannel(locationChannel);
      }
    };
  }, []);

  // Motor de simulación en vivo (cuando está activo para demostración fluida)
  useEffect(() => {
    if (!isSimulating) return;

    const interval = setInterval(() => {
      setVehicles((prevVehicles) =>
        prevVehicles.map((vehicle) => {
          if (vehicle.estado_operativo === 'en_movimiento') {
            // Avanzar a lo largo del rumbo con ligera variación de ángulo
            const speedKmh = Math.max(30, Math.min(85, vehicle.speed + (Math.random() - 0.5) * 8));
            const headingRad = (vehicle.heading * Math.PI) / 180;
            // Desplazamiento aproximado en 3 segundos
            const distDeg = (speedKmh / 3600 / 111) * 3;
            const newLat = vehicle.lat + Math.cos(headingRad) * distDeg;
            const newLng = vehicle.lng + Math.sin(headingRad) * distDeg;

            // Ligera rotación de dirección
            const newHeading = (vehicle.heading + (Math.random() - 0.5) * 4 + 360) % 360;

            return {
              ...vehicle,
              lat: Number(newLat.toFixed(5)),
              lng: Number(newLng.toFixed(5)),
              speed: Number(speedKmh.toFixed(1)),
              heading: Math.round(newHeading),
              ultima_ubicacion: new Date().toISOString(),
              battery: Math.max(10, vehicle.battery - (Math.random() > 0.85 ? 1 : 0)),
            };
          }

          if (vehicle.estado_operativo === 'detenido') {
            // Actualizar heartbeat cada cierto tiempo
            return {
              ...vehicle,
              ultima_ubicacion: new Date().toISOString(),
            };
          }

          return vehicle;
        })
      );
    }, 3000);

    return () => clearInterval(interval);
  }, [isSimulating]);

  const handleSelectVehicle = useCallback((driverId: string) => {
    setSelectedVehicleId(driverId);
    setMobileTab('map');
  }, []);

  const activeRouteCount = vehicles.filter((v) => v.shift_activo || v.estado_operativo === 'en_movimiento').length;

  const handleAcknowledgeAlert = useCallback(async (alertId: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, atendida: true } : a)));
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('alerts').update({ atendida: true }).eq('id', alertId);
      } catch (_) {}
    }
  }, []);

  const handleReplyToAlert = useCallback(async (alert: AlertItem, replyText: string): Promise<boolean> => {
    const cleanReply = replyText.trim();
    if (!cleanReply) return false;

    const now = new Date();
    const fechaCl = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const horaExactaCl = new Intl.DateTimeFormat('es-CL', {
      timeZone: 'America/Santiago',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(now);

    if (isSupabaseConfigured && supabase) {
      try {
        // 1. Insertar respuesta de central para que llegue en vivo a la APK del chofer
        const { error: insertErr } = await supabase.from('alerts').insert({
          shift_id: alert.shift_id || null,
          driver_id: alert.driver_id || null,
          tipo: 'sin_senal',
          detalle: {
            origen: 'respuesta_central',
            motivo: '💬 Respuesta de Central',
            alerta: cleanReply,
            respondido_a: alert.id,
            mensaje_original: alert.detalle?.alerta || '',
            fecha: fechaCl,
            hora: horaExactaCl,
          },
          atendida: true,
        });
        if (insertErr) return false;

        // 2. Marcar la alerta original como atendida en Supabase y guardar referencia de respuesta
        await supabase
          .from('alerts')
          .update({
            atendida: true,
            detalle: {
              ...(alert.detalle || {}),
              respuesta_central: cleanReply,
              respondido_hora: horaExactaCl,
            },
          })
          .eq('id', alert.id);

        // 3. Registrar también la respuesta en la categoría "gps" de OpsDasai si tiene turno asociado
        if (alert.shift_id) {
          try {
            const recordId = `gps-${alert.shift_id}`;
            const { data: existing } = await supabase
              .from('servicios')
              .select('id, data')
              .eq('id', recordId)
              .maybeSingle();
            if (existing?.data) {
              const prevMensajes = Array.isArray(existing.data.mensajes) ? existing.data.mensajes : [];
              const prevEventos = Array.isArray(existing.data.historialEventos) ? existing.data.historialEventos : [];
              await supabase.from('servicios').upsert({
                id: recordId,
                data: {
                  ...existing.data,
                  mensajes: [
                    ...prevMensajes,
                    { fecha: fechaCl, hora: horaExactaCl, remitente: 'central', texto: cleanReply },
                  ].slice(-50),
                  totalMensajes: prevMensajes.length + 1,
                  historialEventos: [
                    ...prevEventos,
                    {
                      tipo: 'chat',
                      fecha: fechaCl,
                      hora: horaExactaCl,
                      detalle: `💬 Central respondió: ${cleanReply}`,
                    },
                  ].slice(-100),
                  ultimaActualizacionISO: now.toISOString(),
                },
              });
            }
          } catch (_) {}
        }
      } catch (_) {
        return false;
      }
    }

    setAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, atendida: true } : a)));
    return true;
  }, []);

  const handleSendCentralMessage = useCallback(
    async (vehicle: FleetLiveVehicle, messageText: string): Promise<boolean> => {
      const cleanMsg = messageText.trim();
      if (!cleanMsg) return false;

      const now = new Date();
      const fechaCl = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santiago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now);
      const horaExactaCl = new Intl.DateTimeFormat('es-CL', {
        timeZone: 'America/Santiago',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(now);

      if (isSupabaseConfigured && supabase) {
        try {
          const { error: insertErr } = await supabase.from('alerts').insert({
            shift_id: vehicle.shift_id || null,
            driver_id: vehicle.driver_id,
            tipo: 'sin_senal',
            detalle: {
              origen: 'respuesta_central',
              motivo: '💬 Mensaje de Central',
              alerta: cleanMsg,
              fecha: fechaCl,
              hora: horaExactaCl,
            },
            atendida: true,
          });
          if (insertErr) return false;

          // Marcar como atendidas las alertas de chat pendientes de ese conductor
          await supabase
            .from('alerts')
            .update({ atendida: true })
            .eq('driver_id', vehicle.driver_id)
            .eq('atendida', false);

          // Respaldar también en la categoría "gps" de OpsDasai si tiene turno activo
          if (vehicle.shift_id) {
            try {
              const recordId = `gps-${vehicle.shift_id}`;
              const { data: existing } = await supabase
                .from('servicios')
                .select('id, data')
                .eq('id', recordId)
                .maybeSingle();
              if (existing?.data) {
                const prevMensajes = Array.isArray(existing.data.mensajes) ? existing.data.mensajes : [];
                const prevEventos = Array.isArray(existing.data.historialEventos) ? existing.data.historialEventos : [];
                await supabase.from('servicios').upsert({
                  id: recordId,
                  data: {
                    ...existing.data,
                    mensajes: [
                      ...prevMensajes,
                      { fecha: fechaCl, hora: horaExactaCl, remitente: 'central', texto: cleanMsg },
                    ].slice(-50),
                    totalMensajes: prevMensajes.length + 1,
                    historialEventos: [
                      ...prevEventos,
                      {
                        tipo: 'chat',
                        fecha: fechaCl,
                        hora: horaExactaCl,
                        detalle: `💬 Central envió: ${cleanMsg}`,
                      },
                    ].slice(-100),
                    ultimaActualizacionISO: now.toISOString(),
                  },
                });
              }
            } catch (_) {}
          }
        } catch (_) {
          return false;
        }
      }

      setAlerts((prev) =>
        prev.map((a) => (a.driver_id === vehicle.driver_id ? { ...a, atendida: true } : a))
      );
      return true;
    },
    []
  );

  if (!isMounted) {
    return (
      <main className="flex w-screen h-[100dvh] items-center justify-center bg-slate-950 text-slate-400">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-sm font-medium">Iniciando panel de rastreo GPS de flota...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="relative flex flex-col md:flex-row w-screen h-[100dvh] overflow-hidden bg-slate-950 font-sans">
      {/* Contenedor principal (en móvil el mapa siempre conserva tamaño real y Flota se superpone) */}
      <div className="relative flex flex-1 min-h-0 w-full md:flex-row overflow-hidden">
        {/* Barra Lateral de Control y Flota */}
        <div
          className={`${
            mobileTab === 'list' ? 'flex' : 'hidden'
          } ${isDesktopSidebarOpen ? 'md:flex' : 'md:hidden'} absolute inset-0 z-[950] md:static md:z-10 w-full md:w-80 lg:w-96 h-full shrink-0`}
        >
          <FleetSidebar
            vehicles={vehicles}
            selectedVehicleId={selectedVehicleId}
            onSelectVehicle={handleSelectVehicle}
            onOpenHistory={(v) => setHistoryVehicle(v)}
            onOpenDeviceStatus={(v) => setDeviceStatusVehicle(v)}
            onOpenVueltas={(driverId) => {
              setVueltasFilterDriverId(driverId || null);
              setIsVueltasOpen(true);
            }}
            onOpenChat={(driverId) => {
              setChatDriverId(driverId || null);
              setIsChatOpen(true);
            }}
            isSimulating={isSimulating}
            onToggleSimulation={() => setIsSimulating((prev) => !prev)}
          />
        </div>

        {/* Área del Mapa en Pantalla Completa (siempre montada y con dimensiones reales) */}
        <section className="relative flex flex-1 min-h-0 h-full w-full">
          {/* Controles flotantes de escritorio: expandir mapa / pantalla completa */}
          <div className="hidden md:flex absolute top-3 left-3 z-[900] items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsDesktopSidebarOpen((prev) => !prev)}
              className="flex items-center gap-1.5 bg-slate-900/90 hover:bg-slate-800 backdrop-blur-md border border-slate-700/80 text-white text-xs font-semibold px-3 py-1.5 rounded-xl shadow-lg transition-colors"
              title={isDesktopSidebarOpen ? 'Ocultar lista para agrandar el mapa' : 'Mostrar lista de flota'}
            >
              {isDesktopSidebarOpen ? <PanelLeftClose className="w-4 h-4 text-[#FF4FA3]" /> : <PanelLeftOpen className="w-4 h-4 text-[#FF4FA3]" />}
              <span>{isDesktopSidebarOpen ? 'Agrandar mapa' : `Flota (${activeRouteCount} en ruta)`}</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="flex items-center gap-1.5 bg-slate-900/90 hover:bg-slate-800 backdrop-blur-md border border-slate-700/80 text-white text-xs font-semibold px-2.5 py-1.5 rounded-xl shadow-lg transition-colors"
              title={isFullscreen ? 'Salir de pantalla completa' : 'Ver mapa en pantalla completa'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4 text-purple-300" /> : <Maximize2 className="w-4 h-4 text-purple-300" />}
            </button>
          </div>
          {/* Cabecera flotante compacta solo en móvil */}
          <div className="md:hidden absolute top-3 left-3 z-[900] flex items-center gap-2 bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-full px-3 py-1.5 shadow-xl pointer-events-auto">
            <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
            <span className="text-xs font-bold text-white">GPS Dasai</span>
            <span className="text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full">
              {activeRouteCount} en ruta
            </span>
          </div>

          {/* Banner de Alertas en Tiempo Real */}
          <AlertsBanner
            alerts={alerts}
            onAcknowledgeAlert={handleAcknowledgeAlert}
            onReplyToAlert={handleReplyToAlert}
            onOpenChat={(driverId) => {
              setChatDriverId(driverId || null);
              setIsChatOpen(true);
            }}
          />

          {/* Indicador de Trazado Histórico Activo */}
          {activeHistoryOnMap && (
            <div className="absolute top-14 md:top-4 left-3 right-3 md:right-auto md:left-4 z-[900] bg-slate-900/90 border border-blue-500/60 rounded-xl px-3.5 py-2 text-white shadow-xl flex items-center justify-between md:justify-start space-x-3 backdrop-blur-sm">
              <div className="min-w-0">
                <span className="text-xs font-bold text-blue-400">Trazado Histórico Activo:</span>
                <p className="text-[11px] text-slate-300 truncate">
                  {activeHistoryOnMap.vehiculo_patente} • {activeHistoryOnMap.conductor_nombre}
                </p>
              </div>
              <button
                onClick={() => setActiveHistoryOnMap(null)}
                className="shrink-0 text-xs px-2.5 py-1 bg-blue-600 hover:bg-blue-500 rounded font-medium text-white transition-colors"
              >
                Volver
              </button>
            </div>
          )}

          {/* Componente del Mapa con Leaflet */}
          <FleetMapDynamic
            vehicles={vehicles}
            selectedVehicleId={selectedVehicleId}
            onSelectVehicle={handleSelectVehicle}
            activeHistory={activeHistoryOnMap}
          />
        </section>
      </div>

      {/* Barra de Navegación Inferior solo en Celulares */}
      <nav className="md:hidden shrink-0 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-2.5 py-2 flex items-center gap-1.5 z-[1000]">
        <button
          onClick={() => setMobileTab('map')}
          className={`flex-1 py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
            mobileTab === 'map'
              ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30'
              : 'bg-slate-800/70 text-slate-400 hover:text-white'
          }`}
        >
          <MapIcon className="w-4 h-4" />
          <span>Mapa</span>
        </button>

        <button
          onClick={() => setMobileTab('list')}
          className={`flex-1 py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
            mobileTab === 'list'
              ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30'
              : 'bg-slate-800/70 text-slate-400 hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Flota</span>
          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
            mobileTab === 'list' ? 'bg-blue-800 text-white' : 'bg-emerald-500/20 text-emerald-400'
          }`}>
            {activeRouteCount}
          </span>
        </button>

        <button
          onClick={() => {
            setVueltasFilterDriverId(null);
            setIsVueltasOpen(true);
          }}
          className="flex-1 py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-all bg-indigo-600/20 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-600/30"
        >
          <RotateCw className="w-4 h-4" />
          <span>Vueltas/SG</span>
        </button>
      </nav>

      {/* Modal de Control Diario de Vueltas y SG */}
      <VueltasReportModal
        isOpen={isVueltasOpen}
        onClose={() => setIsVueltasOpen(false)}
        vehicles={vehicles}
        initialDriverId={vueltasFilterDriverId}
      />

      {/* Modal de Historial y Exportación a Excel */}
      <RouteHistoryModal
        vehicle={historyVehicle}
        isOpen={Boolean(historyVehicle)}
        onClose={() => setHistoryVehicle(null)}
        onShowOnMap={(history) => setActiveHistoryOnMap(history)}
      />

      {/* Drawer de Diagnóstico de Dispositivo y Batería */}
      <DeviceStatusDrawer
        vehicle={deviceStatusVehicle}
        isOpen={Boolean(deviceStatusVehicle)}
        onClose={() => setDeviceStatusVehicle(null)}
      />

      {/* Drawer de Chat Bidireccional Permanente por Conductor */}
      <DriverChatDrawer
        isOpen={isChatOpen}
        onClose={() => setIsChatOpen(false)}
        vehicles={vehicles}
        initialDriverId={chatDriverId}
        allAlerts={alerts}
        onSendCentralMessage={handleSendCentralMessage}
      />
    </main>
  );
}
