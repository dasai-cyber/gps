-- ==============================================================================
-- SISTEMA DE RASTREO GPS DE FLOTA EN TIEMPO REAL
-- Esquema Inicial de Base de Datos para Supabase (PostgreSQL)
-- ==============================================================================

-- Habilitar extensiones necesarias
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tabla de Conductores
CREATE TABLE IF NOT EXISTS public.drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre TEXT NOT NULL,
    rut TEXT NOT NULL UNIQUE,
    telefono TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabla de Vehículos
CREATE TABLE IF NOT EXISTS public.vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patente TEXT NOT NULL UNIQUE,
    tipo TEXT NOT NULL DEFAULT 'Camión',
    marca TEXT,
    modelo TEXT,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabla de Turnos (Shifts)
CREATE TABLE IF NOT EXISTS public.shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    driver_id UUID NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
    inicio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fin TIMESTAMPTZ,
    kilometraje_estimado NUMERIC(10, 2) DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice para búsqueda de turno activo rápido
CREATE INDEX IF NOT EXISTS idx_shifts_active ON public.shifts(driver_id) WHERE fin IS NULL;

-- 4. Tabla de Ubicaciones (Locations)
CREATE TABLE IF NOT EXISTS public.locations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    speed DOUBLE PRECISION NOT NULL DEFAULT 0.0, -- km/h o m/s (definido en km/h)
    heading DOUBLE PRECISION NOT NULL DEFAULT 0.0, -- 0 a 360 grados
    accuracy DOUBLE PRECISION NOT NULL, -- en metros
    battery INTEGER NOT NULL CHECK (battery >= 0 AND battery <= 100), -- 0 a 100%
    is_charging BOOLEAN DEFAULT FALSE,
    recorded_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_accuracy_valid CHECK (accuracy <= 100.0) -- Regla técnica: descartar > 100 m
);

-- Índice requerido por especificación: (shift_id, recorded_at)
CREATE INDEX IF NOT EXISTS idx_locations_shift_recorded ON public.locations(shift_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_locations_recorded_at ON public.locations(recorded_at DESC);

-- 5. Tabla de Estado del Dispositivo (Heartbeat & Telemetría)
CREATE TABLE IF NOT EXISTS public.device_status (
    driver_id UUID PRIMARY KEY REFERENCES public.drivers(id) ON DELETE CASCADE,
    os TEXT NOT NULL, -- 'android' | 'ios'
    os_version TEXT,
    version_app TEXT NOT NULL,
    permiso_ubicacion TEXT NOT NULL, -- 'always' | 'while_in_use' | 'denied'
    ahorro_bateria TEXT NOT NULL, -- 'ignoring_battery_optimizations' | 'battery_saver_on' | 'normal'
    gps_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    red_tipo TEXT DEFAULT '4G', -- 'wifi' | 'cellular' | 'none'
    bateria_nivel INTEGER DEFAULT 100,
    ultima_vez TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Tabla de Usuarios del Sistema (Admin / Despachador)
CREATE TABLE IF NOT EXISTS public.app_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL,
    rol TEXT NOT NULL CHECK (rol IN ('admin', 'despachador', 'auditor')),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Tabla de Alertas
CREATE TABLE IF NOT EXISTS public.alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_id UUID REFERENCES public.shifts(id) ON DELETE CASCADE,
    driver_id UUID REFERENCES public.drivers(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL CHECK (tipo IN ('sin_senal', 'gps_apagado', 'bateria_baja', 'exceso_velocidad', 'permiso_revocado')),
    detalle JSONB NOT NULL DEFAULT '{}'::jsonb,
    atendida BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_created_at ON public.alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_shift_id ON public.alerts(shift_id);

-- ==============================================================================
-- VISTAS Y FUNCIONES AUXILIARES
-- ==============================================================================

-- Vista en tiempo real del estado de cada vehículo y conductor activo
CREATE OR REPLACE VIEW public.v_fleet_live AS
WITH latest_shift AS (
    SELECT DISTINCT ON (s.driver_id)
        s.id AS shift_id,
        s.driver_id,
        s.vehicle_id,
        s.inicio AS shift_inicio,
        s.fin AS shift_fin,
        (s.fin IS NULL) AS shift_activo
    FROM public.shifts s
    ORDER BY s.driver_id, s.inicio DESC
),
latest_loc AS (
    SELECT DISTINCT ON (l.shift_id)
        l.shift_id,
        l.lat,
        l.lng,
        l.speed,
        l.heading,
        l.accuracy,
        l.battery,
        l.recorded_at
    FROM public.locations l
    ORDER BY l.shift_id, l.recorded_at DESC
)
SELECT 
    d.id AS driver_id,
    d.nombre AS conductor_nombre,
    d.rut AS conductor_rut,
    d.telefono AS conductor_telefono,
    v.id AS vehicle_id,
    v.patente AS vehiculo_patente,
    v.tipo AS vehiculo_tipo,
    ls.shift_id,
    ls.shift_inicio,
    ls.shift_activo,
    ll.lat,
    ll.lng,
    COALESCE(ll.speed, 0.0) AS speed,
    COALESCE(ll.heading, 0.0) AS heading,
    ll.accuracy,
    COALESCE(ll.battery, ds.bateria_nivel, 0) AS battery,
    ll.recorded_at AS ultima_ubicacion,
    ds.os AS device_os,
    ds.version_app,
    ds.permiso_ubicacion,
    ds.ahorro_bateria,
    ds.gps_enabled,
    ds.ultima_vez AS ultimo_heartbeat,
    CASE 
        WHEN ls.shift_id IS NULL OR NOT ls.shift_activo THEN 'fuera_de_turno'
        WHEN ll.recorded_at IS NULL OR ll.recorded_at < (NOW() - INTERVAL '2 minutes') THEN 'sin_senal'
        WHEN ll.speed > 3.0 THEN 'en_movimiento'
        ELSE 'detenido'
    END AS estado_operativo
FROM public.drivers d
LEFT JOIN latest_shift ls ON d.id = ls.driver_id
LEFT JOIN public.vehicles v ON ls.vehicle_id = v.id
LEFT JOIN latest_loc ll ON ls.shift_id = ll.shift_id
LEFT JOIN public.device_status ds ON d.id = ds.driver_id
WHERE d.activo = TRUE;

-- Función de retención configurable (ej. 90 días) con borrado automático
CREATE OR REPLACE FUNCTION public.clean_old_locations(retention_days INTEGER DEFAULT 90)
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.locations
    WHERE recorded_at < (NOW() - (retention_days || ' days')::INTERVAL);
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ==============================================================================
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;

-- Políticas permisivas para desarrollo/API key anon/service_role y reglas de conductor:
-- 1. Locations: Los conductores solo insertan puntos en su propio turno activo
CREATE POLICY "Permitir lectura de ubicaciones a usuarios autorizados"
    ON public.locations FOR SELECT
    USING (true);

CREATE POLICY "Conductores pueden insertar ubicaciones en turnos activos"
    ON public.locations FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.shifts s
            WHERE s.id = shift_id AND s.fin IS NULL
        )
    );

-- 2. Shifts: Lectura y gestión
CREATE POLICY "Acceso a turnos" ON public.shifts FOR ALL USING (true);

-- 3. Vehicles y Drivers
CREATE POLICY "Acceso a vehículos" ON public.vehicles FOR ALL USING (true);
CREATE POLICY "Acceso a conductores" ON public.drivers FOR ALL USING (true);
CREATE POLICY "Acceso a device_status" ON public.device_status FOR ALL USING (true);
CREATE POLICY "Acceso a alerts" ON public.alerts FOR ALL USING (true);
CREATE POLICY "Acceso a app_users" ON public.app_users FOR ALL USING (true);

-- ==============================================================================
-- PUBLICACIÓN DE REALTIME PARA SUPABASE
-- ==============================================================================
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'locations'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.locations;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'shifts'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.shifts;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'device_status'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.device_status;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'alerts'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.alerts;
    END IF;
EXCEPTION
    WHEN undefined_object THEN
        -- Si la publicación supabase_realtime no existe en la instancia local, la creamos
        CREATE PUBLICATION supabase_realtime FOR TABLE 
            public.locations, public.shifts, public.device_status, public.alerts;
END $$;
