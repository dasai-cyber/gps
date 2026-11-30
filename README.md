# Sistema de Rastreo GPS de Flota en Tiempo Real (App Nativa + Segundo Plano)

Sistema completo de telemetría, monitoreo y geolocalización de vehículos y conductores en tiempo real, diseñado específicamente para operar con la **pantalla del teléfono bloqueada** y la aplicación en **segundo plano** durante todo el turno laboral, con interfaz localizada en español (Chile).

---

## 📁 Arquitectura del Repositorio

```
gps/
├── supabase/                     # Backend, Base de Datos y Políticas de Seguridad
│   ├── migrations/               # Esquema SQL (tablas, RLS, índices, vistas en tiempo real)
│   ├── seed.sql                  # Datos de prueba para Chile (patentes, RUTs, turnos, alertas)
│   └── README.md                 # Guía de configuración y publicación de Realtime
│
├── web/                          # Panel Web de Despacho y Monitoreo (Next.js + Leaflet)
│   ├── src/app/                  # App Router, Layout y Página Principal
│   ├── src/components/Map/       # Mapa interactivo Leaflet con flechas de rumbo y trazado
│   ├── src/components/Sidebar/   # Lista de flota, filtros de estado y buscador
│   ├── src/components/History/   # Modal de historial de paradas y exportación Excel (.xlsx)
│   ├── src/components/DeviceStatus/ # Diagnóstico de hardware, batería y permisos
│   ├── src/components/Alerts/    # Notificaciones en vivo (sin señal, batería baja, excesos)
│   └── src/types/fleet.ts        # Definiciones TypeScript completas
│
├── mobile/                       # App Conductor (Flutter - Android e iOS)
│   ├── lib/main.dart             # Inicialización y tema
│   ├── lib/screens/              # Pantalla de Login (RUT + PIN) y Control de Turno
│   ├── lib/services/             # Foreground Service, Cola Offline SQLite, Guía de Batería
│   ├── android/                  # AndroidManifest.xml con Foreground Service y WAKE_LOCK
│   └── ios/                      # Info.plist con UIBackgroundModes y Always Location
│
└── scripts/                      # Herramientas de Desarrollo y Pruebas
    └── simulate_telemetry.js     # Generador de telemetría GPS en tiempo real por Santiago
```

---

## 🚀 Puesta en Marcha Rápida

### 1. Base de Datos (Supabase)
1. Crea un proyecto en [Supabase](https://supabase.com).
2. En el **SQL Editor**, ejecuta:
   - `supabase/migrations/20261130_init_gps_fleet.sql`
   - `supabase/seed.sql` (opcional, para cargar datos iniciales de prueba en Santiago).
3. Copia la URL del proyecto y la clave `anon/public` de tu proyecto Supabase.

### 2. Panel Web (Next.js)
```bash
cd web
pnpm install
cp .env.example .env.local
# Completa NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY en .env.local

pnpm dev
```
Abre [http://localhost:3000](http://localhost:3000) en tu navegador.
> **Nota:** Si aún no has configurado tus credenciales de Supabase, el panel incluye un **Simulador en Vivo Integrado** conmutables con un clic en la barra superior.

### 3. App del Conductor (Flutter)
```bash
cd mobile
flutter pub get
flutter run
```
Credenciales de prueba cargadas en el seed:
- **RUT**: `15.489.321-4` (o cualquier RUT válido chileno)
- **PIN**: `1234`
- **Vehículo**: `CJPL-42` (Mercedes-Benz Sprinter)

### 4. Simulador de Telemetría (CLI)
Para simular conductores transmitiendo continuamente por autopistas de Santiago:
```bash
node scripts/simulate_telemetry.js
```

---

## 🛡️ Características Clave

### A. Segundo Plano y Pantalla Bloqueada
- **Android**: Implementa un **Foreground Service** con notificación permanente (`Rastreo activo • Patente`) en un canal de prioridad máxima.
- **Exclusión de Doze Mode**: Solicita `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.
- **Guía por Fabricante**: Pantalla con instrucciones paso a paso para **Samsung (OneUI)**, **Xiaomi (MIUI/HyperOS)**, **Huawei (EMUI)** y **Motorola**.
- **iOS**: Configurado con `UIBackgroundModes: [location, fetch, processing]` e indicador azul en la barra de estado.

### B. Resiliencia de Red y Cola Offline (SQLite)
- Cuando el vehículo entra a un túnel, subterráneo o zona sin señal, las posiciones se encolan automáticamente en una base de datos local SQLite (`offline_locations`).
- Al recuperar cobertura celular (3G/4G/5G/WiFi), los puntos se sincronizan en lotes a Supabase sin duplicar ni perder el orden cronológico.

### C. Reglas Técnicas y Privacidad (Chile)
- **Filtro de Precisión**: Se descartan automáticamente todos los reportes con precisión GPS > 100 metros.
- **Tasa de Transmisión Adaptativa**:
  - En movimiento (> 3 km/h): cada 10 a 15 segundos.
  - Detenido (≤ 3 km/h): cada 60 segundos (heartbeat).
- **Protección de Datos Laborales**: Sin turno activo no se transmite ninguna ubicación ni dato personal. Se solicita consentimiento explícito al primer inicio de sesión.
- **Retención de Datos**: Función `clean_old_locations(90)` para depuración automática tras 90 días.

---

## 📊 Panel de Control Web
- **Mapa en tiempo real**: Marcadores con flecha direccional (`heading`), velocímetro visual y colores por estado (En ruta, Detenido, Sin señal, Fuera de turno).
- **Historial y Paradas**: Trazado histórico sobre el mapa con cálculo automático de paradas, km recorridos, velocidad máxima y promedio.
- **Exportación**: Descarga directa de informes de ruta a **Excel (.xlsx)**.
- **Alertas**: Detección inmediata de vehículos desconectados (> 2 min), baterías críticas (< 20%) y excesos de velocidad.
