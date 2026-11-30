import 'dart:async';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:battery_plus/battery_plus.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../models/telemetry_model.dart';
import 'sqlite_queue_service.dart';

class BackgroundTrackingService {
  static final BackgroundTrackingService _instance = BackgroundTrackingService._internal();
  factory BackgroundTrackingService() => _instance;
  BackgroundTrackingService._internal();

  final Battery _battery = Battery();
  final SqliteQueueService _queueService = SqliteQueueService();
  
  StreamSubscription<Position>? _positionSubscription;
  Timer? _stationaryHeartbeatTimer;
  Timer? _syncQueueTimer;
  
  String? _activeShiftId;
  String? _activeVehiclePatente;
  String? _driverId;

  bool _isTracking = false;
  Position? _lastPosition;
  DateTime? _lastTransmissionTime;

  bool get isTracking => _isTracking;

  // Iniciar Foreground Service e inicialización de canales nativos
  Future<void> initForegroundTask() async {
    FlutterForegroundTask.init(
      androidNotificationOptions: AndroidNotificationOptions(
        channelId: 'gps_fleet_tracking_channel',
        channelName: 'Servicio de Rastreo de Flota GPS',
        channelDescription: 'Transmisión continua de telemetría y seguridad en ruta.',
        channelImportance: NotificationChannelImportance.MAX,
        priority: NotificationPriority.HIGH,
        iconData: const NotificationIconData(
          resType: ResourceType.mipmap,
          resPrefix: ResourcePrefix.ic,
          name: 'launcher',
        ),
      ),
      iosNotificationOptions: const IOSNotificationOptions(
        showNotification: true,
        playSound: false,
      ),
      foregroundTaskOptions: ForegroundTaskOptions(
        eventAction: ForegroundTaskEventAction.repeat(10000), // 10 segundos
        autoRunOnBoot: true,
        allowWakeLock: true,
        allowWifiLock: true,
      ),
    );
  }

  // Iniciar Turno y Rastreo en Segundo Plano
  Future<bool> startTracking({
    required String shiftId,
    required String vehiclePatente,
    required String driverId,
  }) async {
    _activeShiftId = shiftId;
    _activeVehiclePatente = vehiclePatente;
    _driverId = driverId;

    // Verificar permisos
    LocationPermission permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) return false;
    }

    if (permission == LocationPermission.deniedForever) {
      return false;
    }

    // Iniciar Foreground Service de Android
    if (Platform.isAndroid) {
      if (!await FlutterForegroundTask.isRunningService) {
        await FlutterForegroundTask.startService(
          notificationTitle: 'Rastreo Activo • $vehiclePatente',
          notificationText: 'Turno en curso. Transmitiendo telemetría en segundo plano.',
        );
      }
    }

    _isTracking = true;

    // Configuración de ubicación nativa (GPS continuo con filtro dinámico)
    const LocationSettings locationSettings = LocationSettings(
      accuracy: LocationAccuracy.high,
      distanceFilter: 10, // cada 10 metros en movimiento
    );

    _positionSubscription = Geolocator.getPositionStream(
      locationSettings: locationSettings,
    ).listen((Position position) {
      _handlePositionUpdate(position);
    });

    // Heartbeat cada 60s para cuando el vehículo está detenido
    _stationaryHeartbeatTimer = Timer.periodic(const Duration(seconds: 60), (_) async {
      if (_lastPosition != null && _isTracking) {
        final now = DateTime.now();
        // Si no se ha transmitido en los últimos 45 segundos, enviar heartbeat de estacionario
        if (_lastTransmissionTime == null || now.difference(_lastTransmissionTime!).inSeconds >= 45) {
          final currentBattery = await _battery.batteryLevel;
          final point = LocationPointModel(
            shiftId: _activeShiftId!,
            lat: _lastPosition!.latitude,
            lng: _lastPosition!.longitude,
            speed: 0.0,
            heading: _lastPosition!.heading,
            accuracy: _lastPosition!.accuracy,
            battery: currentBattery,
            recordedAt: now,
          );
          await _transmitOrEnqueue(point);
        }
      }
    });

    // Temporizador periódico de sincronización de cola offline
    _syncQueueTimer = Timer.periodic(const Duration(seconds: 20), (_) async {
      await flushOfflineQueue();
    });

    return true;
  }

  // Procesar punto de posición recibido del sensor GPS
  Future<void> _handlePositionUpdate(Position position) async {
    if (!_isTracking || _activeShiftId == null) return;

    // Regla técnica: descartar puntos con precisión > 100 m
    if (position.accuracy > 100.0) {
      debugPrint('[GPS] Punto descartado por baja precisión: ${position.accuracy} m');
      return;
    }

    _lastPosition = position;
    final now = DateTime.now();

    // Convertir velocidad de m/s a km/h
    final speedKmh = position.speed >= 0 ? (position.speed * 3.6) : 0.0;
    final isMoving = speedKmh > 3.0;

    // Control de tasa de envío: cada 10-15s en movimiento, cada 60s detenido
    final minIntervalSeconds = isMoving ? 10 : 60;
    if (_lastTransmissionTime != null && 
        now.difference(_lastTransmissionTime!).inSeconds < minIntervalSeconds) {
      return;
    }

    int batteryLevel = 100;
    try {
      batteryLevel = await _battery.batteryLevel;
    } catch (_) {}

    final point = LocationPointModel(
      shiftId: _activeShiftId!,
      lat: position.latitude,
      lng: position.longitude,
      speed: speedKmh,
      heading: position.heading,
      accuracy: position.accuracy,
      battery: batteryLevel,
      recordedAt: now,
    );

    await _transmitOrEnqueue(point);
  }

  // Transmitir a Supabase o guardar en SQLite si falla la red
  Future<void> _transmitOrEnqueue(LocationPointModel point) async {
    _lastTransmissionTime = DateTime.now();

    // Verificar conectividad a internet
    final connectivity = await Connectivity().checkConnectivity();
    final hasInternet = !connectivity.contains(ConnectivityResult.none);

    if (hasInternet) {
      try {
        final client = Supabase.instance.client;
        await client.from('locations').insert(point.toSupabaseJson());

        // Actualizar tabla device_status con heartbeat
        if (_driverId != null) {
          await client.from('device_status').upsert({
            'driver_id': _driverId,
            'os': Platform.isAndroid ? 'android' : 'ios',
            'version_app': '1.0.0',
            'permiso_ubicacion': 'always',
            'ahorro_bateria': 'ignoring_battery_optimizations',
            'gps_enabled': true,
            'bateria_nivel': point.battery,
            'ultima_vez': DateTime.now().toUtc().toIso8601String(),
          });
        }
        return;
      } catch (err) {
        debugPrint('[GPS] Error de envío a Supabase, guardando en cola offline: $err');
      }
    }

    // Si falló el envío o no hay internet, guardar en SQLite
    await _queueService.enqueueLocation(point);
  }

  // Sincronizar puntos almacenados en la cola local
  Future<void> flushOfflineQueue() async {
    final connectivity = await Connectivity().checkConnectivity();
    if (connectivity.contains(ConnectivityResult.none)) return;

    final pending = await _queueService.getPendingLocations(limit: 50);
    if (pending.isEmpty) return;

    try {
      final client = Supabase.instance.client;
      final payload = pending.map((p) => p.toSupabaseJson()).toList();
      await client.from('locations').insert(payload);

      // Eliminar de la base de datos local los sincronizados
      final idsToDelete = pending.map((p) => p.id!).toList();
      await _queueService.deleteSyncedLocations(idsToDelete);
      debugPrint('[GPS] Sincronizados ${idsToDelete.length} puntos offline.');
    } catch (err) {
      debugPrint('[GPS] Error sincronizando cola offline: $err');
    }
  }

  // Terminar Turno y Detener Rastreo (Sin turno activo NO se envía ninguna ubicación)
  Future<void> stopTracking() async {
    _isTracking = false;
    _activeShiftId = null;
    _activeVehiclePatente = null;

    await _positionSubscription?.cancel();
    _positionSubscription = null;

    _stationaryHeartbeatTimer?.cancel();
    _stationaryHeartbeatTimer = null;

    _syncQueueTimer?.cancel();
    _syncQueueTimer = null;

    // Sincronizar cola remanente antes de cerrar
    await flushOfflineQueue();

    // Detener Foreground Service
    if (Platform.isAndroid && await FlutterForegroundTask.isRunningService) {
      await FlutterForegroundTask.stopService();
    }
  }
}
