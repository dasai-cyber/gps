-- ==============================================================================
-- DATOS DE PRUEBA (SEED) PARA CHILE
-- ==============================================================================

-- 1. Insertar Vehículos de Flota
INSERT INTO public.vehicles (id, patente, tipo, marca, modelo, activo) VALUES
('11111111-1111-1111-1111-111111111111', 'CJPL-42', 'Furgón', 'Mercedes-Benz', 'Sprinter 314', true),
('22222222-2222-2222-2222-222222222222', 'GKRT-89', 'Camión 3/4', 'Hyundai', 'HD78', true),
('33333333-3333-3333-3333-333333333333', 'LXBW-15', 'Camioneta', 'Toyota', 'Hilux 4x4', true),
('44444444-4444-4444-4444-444444444444', 'PZSF-63', 'Camión Aljibe', 'Volvo', 'FM 420', true),
('55555555-5555-5555-5555-555555555555', 'RHVY-90', 'Furgón Eléctrico', 'Maxus', 'eDeliver 3', true)
ON CONFLICT (patente) DO NOTHING;

-- 2. Insertar Conductores (con PIN '1234' hasheado con pgcrypto crypt('1234', gen_salt('bf')))
INSERT INTO public.drivers (id, nombre, rut, telefono, pin_hash, activo) VALUES
('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Juan Carlos Pérez', '15.489.321-4', '+56987654321', crypt('1234', gen_salt('bf')), true),
('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Rodrigo Andrés Morales', '17.234.890-K', '+56976543210', crypt('1234', gen_salt('bf')), true),
('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Esteban Silva Lagos', '16.890.123-2', '+56965432109', crypt('1234', gen_salt('bf')), true),
('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Claudio Valenzuela Muñoz', '14.567.891-8', '+56954321098', crypt('1234', gen_salt('bf')), true),
('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'Mauricio Fuentes Castro', '18.345.678-3', '+56943210987', crypt('1234', gen_salt('bf')), true)
ON CONFLICT (rut) DO NOTHING;

-- 3. Usuarios de Administración / Despacho
INSERT INTO public.app_users (email, nombre, rol, activo) VALUES
('admin@flotagps.cl', 'Administrador General', 'admin', true),
('despacho@flotagps.cl', 'Mesa de Despacho Central', 'despachador', true)
ON CONFLICT (email) DO NOTHING;

-- 4. Turnos Activos e Históricos
-- Juan Carlos Pérez (En movimiento por Autopista Central)
INSERT INTO public.shifts (id, driver_id, vehicle_id, inicio, fin) VALUES
('s1111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', NOW() - INTERVAL '3 hours', NULL),
-- Rodrigo Morales (Detenido en bodega Quilicura)
('s2222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', NOW() - INTERVAL '2 hours', NULL),
-- Esteban Silva (Sin señal > 10 min, en túnel o zona de descarga)
('s3333333-3333-3333-3333-333333333333', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '33333333-3333-3333-3333-333333333333', NOW() - INTERVAL '4 hours', NULL),
-- Claudio Valenzuela (Turno Finalizado ayer)
('s4444444-4444-4444-4444-444444444444', 'dddddddd-dddd-dddd-dddd-dddddddddddd', '44444444-4444-4444-4444-444444444444', NOW() - INTERVAL '1 day', NOW() - INTERVAL '16 hours')
ON CONFLICT (id) DO NOTHING;

-- 5. Puntos de Ubicación Recientes (Santiago de Chile)
-- Juan Carlos: Santiago Centro -> Autopista Central (En movimiento, 58 km/h)
INSERT INTO public.locations (shift_id, lat, lng, speed, heading, accuracy, battery, is_charging, recorded_at) VALUES
('s1111111-1111-1111-1111-111111111111', -33.4560, -70.6650, 45.0, 180.0, 8.5, 76, true, NOW() - INTERVAL '45 seconds'),
('s1111111-1111-1111-1111-111111111111', -33.4600, -70.6652, 52.0, 182.0, 7.2, 76, true, NOW() - INTERVAL '30 seconds'),
('s1111111-1111-1111-1111-111111111111', -33.4645, -70.6655, 58.0, 181.0, 6.0, 75, true, NOW() - INTERVAL '10 seconds');

-- Rodrigo Morales: Quilicura - Centro de Distribución (Detenido, 0 km/h)
INSERT INTO public.locations (shift_id, lat, lng, speed, heading, accuracy, battery, is_charging, recorded_at) VALUES
('s2222222-2222-2222-2222-222222222222', -33.3610, -70.7300, 0.0, 90.0, 5.0, 91, false, NOW() - INTERVAL '35 seconds');

-- Esteban Silva: Huechuraba / Ciudad Empresarial (Última transmisión hace 12 minutos -> Sin señal)
INSERT INTO public.locations (shift_id, lat, lng, speed, heading, accuracy, battery, is_charging, recorded_at) VALUES
('s3333333-3333-3333-3333-333333333333', -33.3780, -70.6150, 12.0, 45.0, 15.0, 18, false, NOW() - INTERVAL '12 minutes');

-- 6. Estado del Dispositivo (Heartbeat y compatibilidad)
INSERT INTO public.device_status (driver_id, os, os_version, version_app, permiso_ubicacion, ahorro_bateria, gps_enabled, red_tipo, bateria_nivel, ultima_vez) VALUES
('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'android', 'Android 14 (Samsung OneUI 6.0)', '1.0.0', 'always', 'ignoring_battery_optimizations', true, '4G', 75, NOW() - INTERVAL '10 seconds'),
('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'android', 'Android 13 (Xiaomi MIUI 14)', '1.0.0', 'always', 'ignoring_battery_optimizations', true, 'wifi', 91, NOW() - INTERVAL '35 seconds'),
('cccccccc-cccc-cccc-cccc-cccccccccccc', 'ios', 'iOS 17.4 (iPhone 13)', '1.0.0', 'always', 'normal', true, 'none', 18, NOW() - INTERVAL '12 minutes'),
('dddddddd-dddd-dddd-dddd-dddddddddddd', 'android', 'Android 12 (Motorola)', '1.0.0', 'while_in_use', 'battery_saver_on', false, '4G', 45, NOW() - INTERVAL '1 day')
ON CONFLICT (driver_id) DO UPDATE 
SET ultima_vez = EXCLUDED.ultima_vez, bateria_nivel = EXCLUDED.bateria_nivel;

-- 7. Alertas Activas
INSERT INTO public.alerts (shift_id, driver_id, tipo, detalle, atendida) VALUES
('s3333333-3333-3333-3333-333333333333', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'sin_senal', '{"motivo": "Sin reporte de telemetría hace más de 10 minutos", "nivel_bateria": 18}'::jsonb, false),
('s3333333-3333-3333-3333-333333333333', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 'bateria_baja', '{"bateria": 18, "alerta": "Nivel crítico de batería en dispositivo móvil"}'::jsonb, false);
