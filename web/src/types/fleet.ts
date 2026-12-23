export type OperationalState = 'en_movimiento' | 'detenido' | 'sin_senal' | 'fuera_de_turno';

export interface Driver {
  id: string;
  nombre: string;
  rut: string;
  telefono: string;
  activo: boolean;
}

export interface Vehicle {
  id: string;
  patente: string;
  tipo: string;
  marca?: string;
  modelo?: string;
  activo: boolean;
}

export interface Shift {
  id: string;
  driver_id: string;
  vehicle_id: string;
  inicio: string;
  fin?: string | null;
  kilometraje_estimado?: number;
}

export interface LocationPoint {
  id?: number | string;
  shift_id: string;
  lat: number;
  lng: number;
  speed: number; // km/h
  heading: number; // 0-360 grados
  accuracy: number; // metros
  battery: number; // 0-100
  is_charging?: boolean;
  recorded_at: string;
}

export interface DeviceStatus {
  driver_id: string;
  os: 'android' | 'ios';
  os_version?: string;
  version_app: string;
  permiso_ubicacion: 'always' | 'while_in_use' | 'denied';
  ahorro_bateria: 'ignoring_battery_optimizations' | 'battery_saver_on' | 'normal';
  gps_enabled: boolean;
  red_tipo?: string;
  bateria_nivel?: number;
  ultima_vez: string;
}

export interface AlertItem {
  id: string;
  shift_id?: string;
  driver_id?: string;
  tipo: 'sin_senal' | 'gps_apagado' | 'bateria_baja' | 'exceso_velocidad' | 'permiso_revocado';
  detalle: {
    motivo?: string;
    bateria?: number;
    velocidad?: number;
    limite?: number;
    alerta?: string;
    [key: string]: any;
  };
  atendida: boolean;
  created_at: string;
}

export interface FleetLiveVehicle {
  driver_id: string;
  conductor_nombre: string;
  conductor_rut: string;
  conductor_telefono: string;
  vehicle_id: string;
  vehiculo_patente: string;
  vehiculo_tipo: string;
  shift_id?: string | null;
  shift_inicio?: string | null;
  shift_activo: boolean;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  accuracy: number;
  battery: number;
  ultima_ubicacion: string;
  device_os?: 'android' | 'ios';
  version_app?: string;
  permiso_ubicacion?: string;
  ahorro_bateria?: string;
  gps_enabled?: boolean;
  ultimo_heartbeat?: string;
  estado_operativo: OperationalState;
  vueltas_hoy?: number;
  sg_hoy?: number;
  tiene_gps_real?: boolean;
  estado_chofer?: string | null;
}

export interface ShiftVueltaItem {
  id: string;
  shift_id: string;
  driver_id: string;
  patente: string;
  numero_vuelta: number;
  cantidad_sg: number;
  observacion?: string;
  fecha: string;
  created_at: string;
}

export interface HistoricalStop {
  id: string;
  lat: number;
  lng: number;
  inicio: string;
  fin: string;
  duracion_minutos: number;
  direccion_aproximada?: string;
}

export interface RouteHistoryData {
  driver_id: string;
  conductor_nombre: string;
  vehiculo_patente: string;
  fecha: string;
  total_km: number;
  tiempo_movimiento_minutos: number;
  tiempo_detenido_minutos: number;
  velocidad_promedio: number;
  velocidad_maxima: number;
  puntos: LocationPoint[];
  paradas: HistoricalStop[];
}
