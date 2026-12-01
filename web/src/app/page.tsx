'use client';

import { useState, useEffect, useCallback } from 'react';
import FleetMapDynamic from '@/components/Map/FleetMapDynamic';
import FleetSidebar from '@/components/Sidebar/FleetSidebar';
import RouteHistoryModal from '@/components/History/RouteHistoryModal';
import DeviceStatusDrawer from '@/components/DeviceStatus/DeviceStatusDrawer';
import AlertsBanner from '@/components/Alerts/AlertsBanner';
import { FleetLiveVehicle, RouteHistoryData, AlertItem } from '@/types/fleet';
import { INITIAL_FLEET_VEHICLES, INITIAL_ALERTS } from '@/lib/mockData';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

export default function DashboardPage() {
  const [vehicles, setVehicles] = useState<FleetLiveVehicle[]>(INITIAL_FLEET_VEHICLES);
  const [alerts, setAlerts] = useState<AlertItem[]>(INITIAL_ALERTS);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  // Modales y vistas secundarias
  const [historyVehicle, setHistoryVehicle] = useState<FleetLiveVehicle | null>(null);
  const [deviceStatusVehicle, setDeviceStatusVehicle] = useState<FleetLiveVehicle | null>(null);
  const [activeHistoryOnMap, setActiveHistoryOnMap] = useState<RouteHistoryData | null>(null);

  // Estado del simulador demo (desactivado por defecto para usar 100% GPS real)
  const [isSimulating, setIsSimulating] = useState<boolean>(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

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

        if (!error && data && data.length > 0) {
          const enriched = data.map((v) => {
            const cleanRut = (v.conductor_rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
            const techInfo = plateByRut.get(cleanRut);
            return {
              ...v,
              vehiculo_patente: v.vehiculo_patente || techInfo?.patente || 'SIN ASIGNAR',
              vehiculo_tipo: v.vehiculo_tipo || techInfo?.tipo || 'Vehículo de Flota',
              // Mientras el chofer tenga turno activo, siempre permanece En Ruta hasta Terminar Turno
              estado_operativo: v.shift_activo ? 'en_movimiento' : 'fuera_de_turno',
            };
          });
          setVehicles(enriched as FleetLiveVehicle[]);
        }

        const { data: alertsData } = await supabase!
          .from('alerts')
          .select('*')
          .eq('atendida', false)
          .order('created_at', { ascending: false });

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
        { event: 'INSERT', schema: 'public', table: 'alerts' },
        (payload) => {
          setAlerts((prev) => [payload.new as AlertItem, ...prev]);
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
    setSelectedVehicleId((prev) => (prev === driverId ? null : driverId));
  }, []);

  const handleAcknowledgeAlert = useCallback((alertId: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, atendida: true } : a)));
  }, []);

  if (!isMounted) {
    return (
      <main className="flex w-screen h-screen items-center justify-center bg-slate-950 text-slate-400">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-sm font-medium">Iniciando panel de rastreo GPS de flota...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="relative flex w-screen h-screen overflow-hidden bg-slate-950 font-sans">
      {/* Barra Lateral de Control y Flota */}
      <FleetSidebar
        vehicles={vehicles}
        selectedVehicleId={selectedVehicleId}
        onSelectVehicle={handleSelectVehicle}
        onOpenHistory={(v) => setHistoryVehicle(v)}
        onOpenDeviceStatus={(v) => setDeviceStatusVehicle(v)}
        isSimulating={isSimulating}
        onToggleSimulation={() => setIsSimulating((prev) => !prev)}
      />

      {/* Área del Mapa en Pantalla Completa */}
      <section className="relative flex-1 h-full">
        {/* Banner de Alertas en Tiempo Real */}
        <AlertsBanner
          alerts={alerts}
          onAcknowledgeAlert={handleAcknowledgeAlert}
        />

        {/* Indicador de Trazado Histórico Activo */}
        {activeHistoryOnMap && (
          <div className="absolute top-4 left-4 z-20 bg-slate-900/90 border border-blue-500/60 rounded-xl px-4 py-2 text-white shadow-xl flex items-center space-x-3 backdrop-blur-sm">
            <div>
              <span className="text-xs font-bold text-blue-400">Trazado Histórico Activo:</span>
              <p className="text-[11px] text-slate-300">
                {activeHistoryOnMap.vehiculo_patente} • {activeHistoryOnMap.conductor_nombre}
              </p>
            </div>
            <button
              onClick={() => setActiveHistoryOnMap(null)}
              className="text-xs px-2.5 py-1 bg-blue-600 hover:bg-blue-500 rounded font-medium text-white transition-colors"
            >
              Volver a Vista en Vivo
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
    </main>
  );
}
