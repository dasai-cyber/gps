import { FleetLiveVehicle, AlertItem, RouteHistoryData } from '@/types/fleet';

// Timestamps estáticos base para evitar errores de prerenderizado en Next.js 16
const BASE_TIME = '2026-11-30T16:00:00.000Z';
const BASE_TIME_MINUS_10S = '2026-11-30T15:59:50.000Z';
const BASE_TIME_MINUS_40S = '2026-11-30T15:59:20.000Z';
const BASE_TIME_MINUS_14M = '2026-11-30T15:46:00.000Z';
const BASE_TIME_MINUS_3H = '2026-11-30T13:00:00.000Z';
const BASE_TIME_MINUS_4H = '2026-11-30T12:00:00.000Z';
const BASE_TIME_MINUS_5H = '2026-11-30T11:00:00.000Z';
const BASE_TIME_MINUS_1D = '2026-11-29T16:00:00.000Z';

export const INITIAL_FLEET_VEHICLES: FleetLiveVehicle[] = [
  {
    driver_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    conductor_nombre: 'Juan Carlos Pérez',
    conductor_rut: '15.489.321-4',
    conductor_telefono: '+56 9 8765 4321',
    vehicle_id: '11111111-1111-1111-1111-111111111111',
    vehiculo_patente: 'CJPL-42',
    vehiculo_tipo: 'Furgón Mercedes Sprinter',
    shift_id: 's1111111-1111-1111-1111-111111111111',
    shift_inicio: BASE_TIME_MINUS_3H,
    shift_activo: true,
    lat: -33.4580,
    lng: -70.6655,
    speed: 56.4,
    heading: 182,
    accuracy: 6.5,
    battery: 78,
    ultima_ubicacion: BASE_TIME_MINUS_10S,
    device_os: 'android',
    version_app: '1.2.0',
    permiso_ubicacion: 'always',
    ahorro_bateria: 'ignoring_battery_optimizations',
    gps_enabled: true,
    ultimo_heartbeat: BASE_TIME_MINUS_10S,
    estado_operativo: 'en_movimiento',
  },
  {
    driver_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    conductor_nombre: 'Rodrigo Andrés Morales',
    conductor_rut: '17.234.890-K',
    conductor_telefono: '+56 9 7654 3210',
    vehicle_id: '22222222-2222-2222-2222-222222222222',
    vehiculo_patente: 'GKRT-89',
    vehiculo_tipo: 'Camión 3/4 Hyundai HD78',
    shift_id: 's2222222-2222-2222-2222-222222222222',
    shift_inicio: BASE_TIME_MINUS_4H,
    shift_activo: true,
    lat: -33.3610,
    lng: -70.7300,
    speed: 0.0,
    heading: 90,
    accuracy: 4.8,
    battery: 92,
    ultima_ubicacion: BASE_TIME_MINUS_40S,
    device_os: 'android',
    version_app: '1.2.0',
    permiso_ubicacion: 'always',
    ahorro_bateria: 'ignoring_battery_optimizations',
    gps_enabled: true,
    ultimo_heartbeat: BASE_TIME_MINUS_40S,
    estado_operativo: 'detenido',
  },
  {
    driver_id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
    conductor_nombre: 'Esteban Silva Lagos',
    conductor_rut: '16.890.123-2',
    conductor_telefono: '+56 9 6543 2109',
    vehicle_id: '33333333-3333-3333-3333-333333333333',
    vehiculo_patente: 'LXBW-15',
    vehiculo_tipo: 'Camioneta Toyota Hilux 4x4',
    shift_id: 's3333333-3333-3333-3333-333333333333',
    shift_inicio: BASE_TIME_MINUS_5H,
    shift_activo: true,
    lat: -33.3780,
    lng: -70.6150,
    speed: 0.0,
    heading: 45,
    accuracy: 18.0,
    battery: 18,
    ultima_ubicacion: BASE_TIME_MINUS_14M,
    device_os: 'ios',
    version_app: '1.1.9',
    permiso_ubicacion: 'always',
    ahorro_bateria: 'normal',
    gps_enabled: true,
    ultimo_heartbeat: BASE_TIME_MINUS_14M,
    estado_operativo: 'sin_senal',
  },
  {
    driver_id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
    conductor_nombre: 'Claudio Valenzuela Muñoz',
    conductor_rut: '14.567.891-8',
    conductor_telefono: '+56 9 5432 1098',
    vehicle_id: '44444444-4444-4444-4444-444444444444',
    vehiculo_patente: 'PZSF-63',
    vehiculo_tipo: 'Camión Aljibe Volvo FM 420',
    shift_id: null,
    shift_inicio: null,
    shift_activo: false,
    lat: -33.5100,
    lng: -70.7550,
    speed: 0.0,
    heading: 0,
    accuracy: 10.0,
    battery: 84,
    ultima_ubicacion: BASE_TIME_MINUS_1D,
    device_os: 'android',
    version_app: '1.2.0',
    permiso_ubicacion: 'while_in_use',
    ahorro_bateria: 'battery_saver_on',
    gps_enabled: false,
    ultimo_heartbeat: BASE_TIME_MINUS_1D,
    estado_operativo: 'fuera_de_turno',
  },
  {
    driver_id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
    conductor_nombre: 'Mauricio Fuentes Castro',
    conductor_rut: '18.345.678-3',
    conductor_telefono: '+56 9 4321 0987',
    vehicle_id: '55555555-5555-5555-5555-555555555555',
    vehiculo_patente: 'RHVY-90',
    vehiculo_tipo: 'Furgón Eléctrico Maxus eDeliver',
    shift_id: 's5555555-5555-5555-5555-555555555555',
    shift_inicio: BASE_TIME_MINUS_3H,
    shift_activo: true,
    lat: -33.4150,
    lng: -70.5850,
    speed: 42.0,
    heading: 265,
    accuracy: 5.0,
    battery: 64,
    ultima_ubicacion: BASE_TIME_MINUS_10S,
    device_os: 'android',
    version_app: '1.2.0',
    permiso_ubicacion: 'always',
    ahorro_bateria: 'ignoring_battery_optimizations',
    gps_enabled: true,
    ultimo_heartbeat: BASE_TIME_MINUS_10S,
    estado_operativo: 'en_movimiento',
  },
];

export const INITIAL_ALERTS: AlertItem[] = [
  {
    id: 'alt-1',
    driver_id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
    tipo: 'sin_senal',
    detalle: {
      motivo: 'Dispositivo sin comunicación de telemetría hace más de 10 minutos',
      ultima_transmision: 'Huechuraba (Túnel San Cristóbal)',
    },
    atendida: false,
    created_at: BASE_TIME_MINUS_14M,
  },
  {
    id: 'alt-2',
    driver_id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
    tipo: 'bateria_baja',
    detalle: {
      bateria: 18,
      alerta: 'Nivel crítico de batería (< 20%)',
    },
    atendida: false,
    created_at: BASE_TIME_MINUS_14M,
  },
  {
    id: 'alt-3',
    driver_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    tipo: 'exceso_velocidad',
    detalle: {
      velocidad: 104,
      limite: 100,
      alerta: 'Exceso registrado en Autopista Central tramo San Bernardo',
    },
    atendida: false,
    created_at: BASE_TIME_MINUS_40S,
  },
];

// Generador de ruta histórica para demostración
export function generateMockHistory(driver: FleetLiveVehicle): RouteHistoryData {
  const baseLat = driver.lat;
  const baseLng = driver.lng;
  const puntos = [];
  const count = 45;

  let currentLat = baseLat - 0.08;
  let currentLng = baseLng - 0.04;

  for (let i = 0; i < count; i++) {
    const isStopping = i >= 18 && i <= 24;
    const speed = isStopping ? 0 : Math.round(35 + Math.random() * 35);
    const heading = isStopping ? 0 : Math.round((i * 12) % 360);
    currentLat += isStopping ? 0 : (0.08 / count) + (Math.random() - 0.5) * 0.001;
    currentLng += isStopping ? 0 : (0.04 / count) + (Math.random() - 0.5) * 0.001;

    puntos.push({
      shift_id: driver.shift_id || 'shift-demo',
      lat: Number(currentLat.toFixed(5)),
      lng: Number(currentLng.toFixed(5)),
      speed,
      heading,
      accuracy: 6 + Math.round(Math.random() * 5),
      battery: Math.max(15, 95 - Math.round(i * 0.5)),
      is_charging: false,
      recorded_at: new Date(Date.parse(BASE_TIME) - (count - i) * 60 * 1000).toISOString(),
    });
  }

  return {
    driver_id: driver.driver_id,
    conductor_nombre: driver.conductor_nombre,
    vehiculo_patente: driver.vehiculo_patente,
    fecha: '30/11/2026',
    total_km: 32.4,
    tiempo_movimiento_minutos: 38,
    tiempo_detenido_minutos: 15,
    velocidad_promedio: 41.2,
    velocidad_maxima: 82.5,
    puntos,
    paradas: [
      {
        id: 'stop-1',
        lat: puntos[20].lat,
        lng: puntos[20].lng,
        inicio: puntos[18].recorded_at,
        fin: puntos[24].recorded_at,
        duracion_minutos: 15,
        direccion_aproximada: 'Av. Américo Vespucio Sur #1820',
      },
    ],
  };
}
