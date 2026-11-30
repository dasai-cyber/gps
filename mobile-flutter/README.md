# App Móvil Conductor (Flutter - Android / iOS)

Aplicación nativa para conductores de flota con capacidad de rastreo satelital continuo en segundo plano y con la pantalla del teléfono bloqueada.

## 1. Características Técnicas
- **Autenticación**: Login por RUT chileno (con algoritmo Módulo 11) + PIN numérico de 4 a 6 dígitos.
- **Gestión de Turno**: Selección de vehículo por patente nacional y activación manual de "INICIAR TURNO" y "TERMINAR TURNO".
- **Sin turno activo**: No se transmite ninguna coordenada (cumplimiento de privacidad según ley chilena).
- **Rastreo en Segundo Plano**:
  - Android: `ForegroundService` con notificación permanente de alta prioridad (`Rastreo activo • Patente`).
  - iOS: `UIBackgroundModes` (`location`, `fetch`), indicador azul de barra de estado activo.
  - Intervalos: 10–15 s en movimiento (> 3 km/h), 60 s detenido.
  - Descarte de puntos con precisión > 100 m.
- **Cola Offline en SQLite**: Almacena puntos localmente ante pérdidas de cobertura y los sincroniza en lotes al recuperar internet, evitando duplicados.
- **Guía de Ahorro de Batería por Fabricante**:
  - Samsung (OneUI): Aplicaciones que nunca se suspenden + sin restricciones.
  - Xiaomi/Redmi (MIUI): Inicio automático + Ahorro de batería sin restricciones.
  - Huawei (EMUI): Gestión manual de inicio en segundo plano.
  - Motorola: Sin restricciones de batería en segundo plano.

## 2. Requisitos y Ejecución
```bash
cd mobile
flutter pub get
flutter run
```

## 3. Configuración de Supabase
En `lib/main.dart`, configurar:
```dart
await Supabase.initialize(
  url: 'https://tu-proyecto.supabase.co',
  anonKey: 'tu-anon-key',
);
```
