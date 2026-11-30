-- ==============================================================================
-- SISTEMA DE RASTREO GPS DE FLOTA EN TIEMPO REAL
-- PROYECTO: dasai-cyber's Project (https://leywfiyfluizgkhjxtxl.supabase.co)
-- SCRIPT DE INSTALACIÓN COMPLETO (ESQUEMA + RLS + REALTIME + DATOS INICIALES)
-- ==============================================================================

-- 1. Extensiones
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. Limpieza previa (por si se vuelve a ejecutar)
DROP VIEW IF EXISTS public.v_fleet_live CASCADE;

-- 3. Tabla de Conductores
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

-- 4. Tabla de Vehículos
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

-- 5. Tabla de Turnos (Shifts)
CREATE TABLE IF NOT EXISTS public.shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    driver_id UUID NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE RESTRICT,
    inicio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fin TIMESTAMPTZ,
    kilometraje_estimado NUMERIC(10, 2) DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shifts_active ON public.shifts(driver_id) WHERE fin IS NULL;

-- 6. Tabla de Ubicaciones (Locations)
CREATE TABLE IF NOT EXISTS public.locations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    speed DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    heading DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    accuracy DOUBLE PRECISION NOT NULL,
    battery INTEGER NOT NULL CHECK (battery >= 0 AND battery <= 100),
    is_charging BOOLEAN DEFAULT FALSE,
    recorded_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_accuracy_valid CHECK (accuracy <= 100.0) -- Descartar puntos > 100m
);

CREATE INDEX IF NOT EXISTS idx_locations_shift_recorded ON public.locations(shift_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_locations_recorded_at ON public.locations(recorded_at DESC);

-- 7. Tabla de Estado del Dispositivo (Heartbeat)
CREATE TABLE IF NOT EXISTS public.device_status (
    driver_id UUID PRIMARY KEY REFERENCES public.drivers(id) ON DELETE CASCADE,
    os TEXT NOT NULL, -- 'android' | 'ios'
    os_version TEXT,
    version_app TEXT NOT NULL,
    permiso_ubicacion TEXT NOT NULL, -- 'always' | 'while_in_use' | 'denied'
    ahorro_bateria TEXT NOT NULL, -- 'ignoring_battery_optimizations' | 'battery_saver_on' | 'normal'
    gps_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    red_tipo TEXT DEFAULT '4G',
    bateria_nivel INTEGER DEFAULT 100,
    ultima_vez TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Tabla de Usuarios del Sistema (Admin / Despachador)
CREATE TABLE IF NOT EXISTS public.app_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL,
    rol TEXT NOT NULL CHECK (rol IN ('admin', 'despachador', 'auditor')),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Tabla de Alertas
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

-- 10. Vista en Tiempo Real de la Flota (v_fleet_live)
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
    COALESCE(ls.shift_activo, false) AS shift_activo,
    COALESCE(ll.lat, -33.4489) AS lat,
    COALESCE(ll.lng, -70.6693) AS lng,
    COALESCE(ll.speed, 0.0) AS speed,
    COALESCE(ll.heading, 0.0) AS heading,
    COALESCE(ll.accuracy, 5.0) AS accuracy,
    COALESCE(ll.battery, ds.bateria_nivel, 100) AS battery,
    COALESCE(ll.recorded_at, NOW()) AS ultima_ubicacion,
    COALESCE(ds.os, 'android') AS device_os,
    ds.version_app,
    ds.permiso_ubicacion,
    ds.ahorro_bateria,
    COALESCE(ds.gps_enabled, true) AS gps_enabled,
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

-- 11. Función de Limpieza de Historial Antiguo (Retención 90 días)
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

-- 12. Políticas de Seguridad RLS
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;

-- Permisos de lectura y escritura para API pública / anónima
CREATE POLICY "Permitir lectura general" ON public.drivers FOR SELECT USING (true);
CREATE POLICY "Permitir lectura vehiculos" ON public.vehicles FOR SELECT USING (true);
CREATE POLICY "Permitir lectura turnos" ON public.shifts FOR SELECT USING (true);
CREATE POLICY "Permitir insertar turnos" ON public.shifts FOR INSERT WITH CHECK (true);
CREATE POLICY "Permitir actualizar turnos" ON public.shifts FOR UPDATE USING (true);
CREATE POLICY "Permitir lectura ubicaciones" ON public.locations FOR SELECT USING (true);
CREATE POLICY "Permitir insertar ubicaciones" ON public.locations FOR INSERT WITH CHECK (true);
CREATE POLICY "Permitir todo device_status" ON public.device_status FOR ALL USING (true);
CREATE POLICY "Permitir todo alerts" ON public.alerts FOR ALL USING (true);
CREATE POLICY "Permitir lectura app_users" ON public.app_users FOR SELECT USING (true);

-- 13. Habilitar Publicación Realtime para Supabase
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.locations, public.shifts, public.device_status, public.alerts;
EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN
        CREATE PUBLICATION supabase_realtime FOR TABLE public.locations, public.shifts, public.device_status, public.alerts;
END $$;

-- 14. DATOS DE PRUEBA INICIALES (Flota de Chile)
INSERT INTO public.vehicles (id, patente, tipo, marca, modelo, activo) VALUES
('11111111-1111-1111-1111-111111111111', 'CJPL-42', 'Furgón', 'Mercedes-Benz', 'Sprinter 314', true),
('22222222-2222-2222-2222-222222222222', 'GKRT-89', 'Camión 3/4', 'Hyundai', 'HD78', true),
('33333333-3333-3333-3333-333333333333', 'LXBW-15', 'Camioneta', 'Toyota', 'Hilux 4x4', true),
('44444444-4444-4444-4444-444444444444', 'PZSF-63', 'Camión Aljibe', 'Volvo', 'FM 420', true),
('55555555-5555-5555-5555-555555555555', 'RHVY-90', 'Furgón Eléctrico', 'Maxus', 'eDeliver 3', true)
ON CONFLICT (patente) DO NOTHING;

INSERT INTO public.drivers (id, nombre, rut, telefono, pin_hash, activo) VALUES
('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Juan Carlos Pérez', '15.489.321-4', '+56987654321', crypt('1234', gen_salt('bf')), true),
('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Rodrigo Andrés Morales', '17.234.890-K', '+56976543210', crypt('1234', gen_salt('bf')), true),
('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Esteban Silva Lagos', '16.890.123-2', '+56965432109', crypt('1234', gen_salt('bf')), true),
('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Claudio Valenzuela Muñoz', '14.567.891-8', '+56954321098', crypt('1234', gen_salt('bf')), true),
('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'Mauricio Fuentes Castro', '18.345.678-3', '+56943210987', crypt('1234', gen_salt('bf')), true)
ON CONFLICT (rut) DO NOTHING;

INSERT INTO public.app_users (email, nombre, rol, activo) VALUES
('admin@flotagps.cl', 'Administrador General', 'admin', true),
('despacho@flotagps.cl', 'Mesa de Despacho Central', 'despachador', true)
ON CONFLICT (email) DO NOTHING;

-- Turnos activos
INSERT INTO public.shifts (id, driver_id, vehicle_id, inicio, fin) VALUES
('s1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', NOW() - INTERVAL '3 hours', NULL),
('s2222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', NOW() - INTERVAL '2 hours', NULL),
('s3333333-3333-3333-3333-333333333333', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '33333333-3333-3333-3333-333333333333', NOW() - INTERVAL '4 hours', NULL)
ON CONFLICT (id) DO NOTHING;

-- Puntos de ubicación iniciales en Santiago
INSERT INTO public.locations (shift_id, lat, lng, speed, heading, accuracy, battery, is_charging, recorded_at) VALUES
('s1111111-1111-1111-1111-111111111111', -33.4580, -70.6655, 56.4, 182.0, 6.5, 78, true, NOW() - INTERVAL '10 seconds'),
('s2222222-2222-2222-2222-222222222222', -33.3610, -70.7300, 0.0, 90.0, 4.8, 92, false, NOW() - INTERVAL '40 seconds'),
('s3333333-3333-3333-3333-333333333333', -33.3780, -70.6150, 0.0, 45.0, 18.0, 18, false, NOW() - INTERVAL '14 minutes');

-- Estados de dispositivo
INSERT INTO public.device_status (driver_id, os, version_app, permiso_ubicacion, ahorro_bateria, gps_enabled, bateria_nivel, ultima_vez) VALUES
('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'android', '1.0.0', 'always', 'ignoring_battery_optimizations', true, 78, NOW() - INTERVAL '10 seconds'),
('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'android', '1.0.0', 'always', 'ignoring_battery_optimizations', true, 92, NOW() - INTERVAL '40 seconds'),
('cccccccc-cccc-cccc-cccc-cccccccccccc', 'ios', '1.0.0', 'always', 'normal', true, 18, NOW() - INTERVAL '14 minutes')
ON CONFLICT (driver_id) DO UPDATE 
SET ultima_vez = EXCLUDED.ultima_vez, bateria_nivel = EXCLUDED.bateria_nivel;
