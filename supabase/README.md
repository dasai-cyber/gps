# Configuración de Base de Datos y Supabase

Este directorio contiene las migraciones y datos de prueba para el sistema de **Rastreo GPS de Flota en Tiempo Real**.

## 1. Archivos
- `migrations/20261130_init_gps_fleet.sql`: Esquema completo de tablas, índices, vistas (`v_fleet_live`), funciones de retención y publicación de Realtime.
- `seed.sql`: Datos de prueba para Chile con patentes nacionales, RUTs válidos, turnos activos, ubicaciones en Santiago y estados de dispositivos.

## 2. Aplicación en Supabase Cloud
1. Entra a tu proyecto en [Supabase Console](https://supabase.com/dashboard).
2. Ve a **SQL Editor**.
3. Copia y ejecuta el contenido de `migrations/20261130_init_gps_fleet.sql`.
4. Copia y ejecuta el contenido de `seed.sql` si deseas datos iniciales para pruebas.

## 3. Publicación Realtime
La migración añade automáticamente las siguientes tablas a la publicación `supabase_realtime`:
- `locations`
- `shifts`
- `device_status`
- `alerts`

Asegúrate de que en el panel de Supabase (**Database > Publications > supabase_realtime**) los eventos `INSERT` y `UPDATE` estén habilitados para estas tablas.
