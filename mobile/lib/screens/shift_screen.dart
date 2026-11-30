import 'dart:async';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:battery_plus/battery_plus.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:uuid/uuid.dart';
import '../services/background_tracking_service.dart';
import '../services/sqlite_queue_service.dart';
import '../services/battery_optimization_guide.dart';
import 'login_screen.dart';

class ShiftScreen extends StatefulWidget {
  final String driverId;
  final String driverName;
  final String driverRut;

  const ShiftScreen({
    super.key,
    required this.driverId,
    required this.driverName,
    required this.driverRut,
  });

  @override
  State<ShiftScreen> createState() => _ShiftScreenState();
}

class _ShiftScreenState extends State<ShiftScreen> {
  final _trackingService = BackgroundTrackingService();
  final _queueService = SqliteQueueService();
  final _battery = Battery();

  bool _isShiftActive = false;
  String? _currentShiftId;
  String _selectedPatente = 'CJPL-42';
  final List<String> _vehiculosDisponibles = ['CJPL-42', 'GKRT-89', 'LXBW-15', 'PZSF-63', 'RHVY-90'];

  // Estados de telemetría y sensores
  int _batteryLevel = 100;
  bool _isGpsEnabled = true;
  bool _hasInternet = true;
  int _pendingQueueCount = 0;
  double _lastGpsAccuracy = 5.0;
  Timer? _statusRefreshTimer;

  @override
  void initState() {
    super.initState();
    _checkInitialStatus();
    _statusRefreshTimer = Timer.periodic(const Duration(seconds: 4), (_) => _refreshStatus());
  }

  @override
  void dispose() {
    _statusRefreshTimer?.cancel();
    super.dispose();
  }

  Future<void> _checkInitialStatus() async {
    final battery = await _battery.batteryLevel;
    final gpsOn = await Geolocator.isLocationServiceEnabled();
    final connectivity = await Connectivity().checkConnectivity();
    final queueCount = await _queueService.getPendingCount();

    if (mounted) {
      setState(() {
        _batteryLevel = battery;
        _isGpsEnabled = gpsOn;
        _hasInternet = !connectivity.contains(ConnectivityResult.none);
        _pendingQueueCount = queueCount;
      });
    }
  }

  Future<void> _refreshStatus() async {
    final battery = await _battery.batteryLevel;
    final gpsOn = await Geolocator.isLocationServiceEnabled();
    final connectivity = await Connectivity().checkConnectivity();
    final queueCount = await _queueService.getPendingCount();

    if (_isShiftActive && !gpsOn && _isGpsEnabled) {
      _showGpsDisabledAlert();
    }

    if (mounted) {
      setState(() {
        _batteryLevel = battery;
        _isGpsEnabled = gpsOn;
        _hasInternet = !connectivity.contains(ConnectivityResult.none);
        _pendingQueueCount = queueCount;
      });
    }
  }

  void _showGpsDisabledAlert() {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('⚠️ ATENCIÓN: El GPS del teléfono está desactivado. Actívelo para continuar el turno.'),
        backgroundColor: Colors.red,
        duration: Duration(seconds: 6),
      ),
    );
  }

  // Guía paso a paso de permisos de ubicación "Siempre" y Optimización de Batería
  Future<bool> _verificarYPedirPermisos() async {
    // 1. Permiso de Notificaciones (Android 13+)
    final notifStatus = await Permission.notification.request();
    if (notifStatus.isDenied) {
      debugPrint('Permiso de notificaciones denegado.');
    }

    // 2. Permiso de Ubicación Fina
    LocationPermission locPermission = await Geolocator.checkPermission();
    if (locPermission == LocationPermission.denied) {
      locPermission = await Geolocator.requestPermission();
      if (locPermission == LocationPermission.denied) {
        _mostrarDialogoPermiso(
          'Permiso de Ubicación Necesario',
          'La app requiere acceso a la ubicación para registrar las rutas del vehículo.',
        );
        return false;
      }
    }

    // 3. Permiso en Segundo Plano ("Siempre")
    if (locPermission != LocationPermission.always) {
      final bgStatus = await Permission.locationAlways.request();
      if (bgStatus.isDenied || bgStatus.isPermanentlyDenied) {
        final proceed = await _mostrarDialogoPermiso(
          'Permiso "Permitir Siempre" Requerido',
          'Para que el rastreo continúe con la pantalla bloqueada o mientras usa otra app (Waze/Maps), seleccione "Permitir siempre" en los ajustes de ubicación.',
          showSettingsButton: true,
        );
        if (!proceed) return false;
      }
    }

    // 4. Exclusión de Optimización de Batería (Doze Mode)
    final isIgnoring = await BatteryOptimizationGuide.isIgnoringBatteryOptimizations();
    if (!isIgnoring) {
      await BatteryOptimizationGuide.requestIgnoreBatteryOptimizations();
    }

    return true;
  }

  Future<bool> _mostrarDialogoPermiso(String title, String message, {bool showSettingsButton = false}) async {
    return await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            backgroundColor: const Color(0xFF1E293B),
            title: Text(title, style: const TextStyle(color: Colors.white, fontSize: 16)),
            content: Text(message, style: const TextStyle(color: Colors.white70, fontSize: 13)),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Cancelar', style: TextStyle(color: Colors.grey)),
              ),
              ElevatedButton(
                onPressed: () {
                  if (showSettingsButton) openAppSettings();
                  Navigator.pop(ctx, true);
                },
                style: ElevatedButton.styleFrom(backgroundColor: Colors.blue),
                child: Text(showSettingsButton ? 'Abrir Ajustes' : 'Entendido'),
              ),
            ],
          ),
        ) ??
        false;
  }

  // Iniciar Turno
  Future<void> _iniciarTurno() async {
    final permissionsOk = await _verificarYPedirPermisos();
    if (!permissionsOk) return;

    final shiftId = const Uuid().v4();

    try {
      // Registrar turno en Supabase (si hay conexión)
      await Supabase.instance.client.from('shifts').insert({
        'id': shiftId,
        'driver_id': widget.driverId,
        'inicio': DateTime.now().toUtc().toIso8601String(),
      });
    } catch (_) {
      // Fallback si inicia turno offline
    }

    final success = await _trackingService.startTracking(
      shiftId: shiftId,
      vehiclePatente: _selectedPatente,
      driverId: widget.driverId,
    );

    if (success) {
      setState(() {
        _isShiftActive = true;
        _currentShiftId = shiftId;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('✅ Turno iniciado en vehículo $_selectedPatente. Rastreo activo en segundo plano.'),
          backgroundColor: Colors.green.shade700,
        ),
      );
    }
  }

  // Terminar Turno
  Future<void> _terminarTurno() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF1E293B),
        title: const Text('¿Finalizar Turno?', style: TextStyle(color: Colors.white)),
        content: const Text(
          'El rastreo GPS se detendrá inmediatamente y no se enviará más ubicación hasta el próximo turno.',
          style: TextStyle(color: Colors.white70, fontSize: 13),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Continuar Turno', style: TextStyle(color: Colors.grey)),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red.shade700),
            child: const Text('Sí, Finalizar', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );

    if (confirm != true) return;

    if (_currentShiftId != null) {
      try {
        await Supabase.instance.client.from('shifts').update({
          'fin': DateTime.now().toUtc().toIso8601String(),
        }).eq('id', _currentShiftId!);
      } catch (_) {}
    }

    await _trackingService.stopTracking();

    setState(() {
      _isShiftActive = false;
      _currentShiftId = null;
    });

    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('🛑 Turno finalizado. Telemetría desactivada.'),
        backgroundColor: Colors.blueGrey,
      ),
    );
  }

  void _mostrarGuiaAhorroBateria() async {
    final manufacturer = await BatteryOptimizationGuide.getDeviceManufacturer();
    final info = BatteryOptimizationGuide.getBrandInstructions(manufacturer);

    if (!mounted) return;

    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF1E293B),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(20),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Guía: ${info['brand']}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16)),
                  IconButton(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close, color: Colors.white54)),
                ],
              ),
              const SizedBox(height: 10),
              Text(info['note'] as String, style: const TextStyle(color: Colors.amber, fontSize: 12)),
              const SizedBox(height: 16),
              ...((info['steps'] as List<String>).asMap().entries.map((e) => Padding(
                    padding: const EdgeInsets.only(bottom: 8.0),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        CircleAvatar(
                          radius: 10,
                          backgroundColor: Colors.blue.shade800,
                          child: Text('${e.key + 1}', style: const TextStyle(fontSize: 10, color: Colors.white)),
                        ),
                        const SizedBox(width: 8),
                        Expanded(child: Text(e.value, style: const TextStyle(color: Colors.white70, fontSize: 13))),
                      ],
                    ),
                  ))),
              const SizedBox(height: 16),
              ElevatedButton.icon(
                onPressed: () {
                  Navigator.pop(ctx);
                  BatteryOptimizationGuide.requestIgnoreBatteryOptimizations();
                },
                icon: const Icon(Icons.battery_charging_full),
                label: const Text('Abrir Configuración de Batería'),
                style: ElevatedButton.styleFrom(backgroundColor: Colors.blue.shade600),
              )
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF0F172A),
      appBar: AppBar(
        backgroundColor: const Color(0xFF1E293B),
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.driverName, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white)),
            Text('RUT: ${widget.driverRut}', style: const TextStyle(fontSize: 11, color: Colors.white60)),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.help_outline, color: Colors.amber),
            tooltip: 'Guía de batería por marca',
            onPressed: _mostrarGuiaAhorroBateria,
          ),
          IconButton(
            icon: const Icon(Icons.logout, color: Colors.white70),
            onPressed: () async {
              if (_isShiftActive) await _terminarTurno();
              if (context.mounted) {
                Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => const LoginScreen()));
              }
            },
          ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Estado del Turno Banner
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: _isShiftActive ? Colors.emerald.shade950.withOpacity(0.4) : const Color(0xFF1E293B),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: _isShiftActive ? Colors.green.shade500 : const Color(0xFF334155),
                    width: 1.5,
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(
                        color: _isShiftActive ? Colors.green.shade600 : Colors.slate.shade700,
                        shape: BoxShape.circle,
                      ),
                      child: Icon(_isShiftActive ? Icons.radio_button_checked : Icons.pause_circle_outline, color: Colors.white),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _isShiftActive ? 'TURNO ACTIVO' : 'SIN TURNO ACTIVO',
                            style: TextStyle(
                              color: _isShiftActive ? Colors.greenAccent : Colors.white60,
                              fontWeight: FontWeight.bold,
                              fontSize: 14,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            _isShiftActive
                                ? 'Rastreo activo con pantalla bloqueada'
                                : 'Seleccione vehículo e inicie turno para comenzar',
                            style: const TextStyle(color: Colors.white70, fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),

              // Selección de Vehículo (Patente)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(
                  color: const Color(0xFF1E293B),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFF334155)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.local_shipping, color: Colors.blue),
                    const SizedBox(width: 12),
                    const Text('Vehículo (Patente):', style: TextStyle(color: Colors.white70, fontSize: 13)),
                    const Spacer(),
                    DropdownButton<String>(
                      value: _selectedPatente,
                      dropdownColor: const Color(0xFF1E293B),
                      underline: const SizedBox(),
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14),
                      items: _vehiculosDisponibles
                          .map((p) => DropdownMenuItem(value: p, child: Text(p)))
                          .toList(),
                      onChanged: _isShiftActive ? null : (val) => setState(() => _selectedPatente = val!),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),

              // Grilla de Estado del Dispositivo (GPS, Internet, Batería, Cola)
              const Text('DIAGNÓSTICO DEL DISPOSITIVO', style: TextStyle(color: Colors.white54, fontSize: 11, fontWeight: FontWeight.bold, letterSpacing: 1)),
              const SizedBox(height: 10),
              GridView.count(
                shrinkWrap: true,
                crossAxisCount: 2,
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
                childAspectRatio: 2.2,
                children: [
                  _buildStatusCard(
                    icon: Icons.gps_fixed,
                    title: 'GPS Satelital',
                    value: _isGpsEnabled ? 'Activo (±${_lastGpsAccuracy.toStringAsFixed(0)}m)' : 'Desactivado',
                    color: _isGpsEnabled ? Colors.green : Colors.red,
                  ),
                  _buildStatusCard(
                    icon: Icons.wifi,
                    title: 'Conexión Red',
                    value: _hasInternet ? 'En Línea' : 'Sin Señal',
                    color: _hasInternet ? Colors.green : Colors.amber,
                  ),
                  _buildStatusCard(
                    icon: Icons.battery_charging_full,
                    title: 'Batería Teléfono',
                    value: '$_batteryLevel%',
                    color: _batteryLevel < 20 ? Colors.red : Colors.green,
                  ),
                  _buildStatusCard(
                    icon: Icons.sync,
                    title: 'Cola Offline',
                    value: _pendingQueueCount == 0 ? 'Al día (0)' : '$_pendingQueueCount pend.',
                    color: _pendingQueueCount == 0 ? Colors.blue : Colors.amber,
                  ),
                ],
              ),
              const Spacer(),

              // Botón Principal INICIAR / TERMINAR TURNO
              SizedBox(
                height: 56,
                child: ElevatedButton(
                  onPressed: _isShiftActive ? _terminarTurno : _iniciarTurno,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _isShiftActive ? Colors.red.shade700 : Colors.green.shade600,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(_isShiftActive ? Icons.stop : Icons.play_arrow, size: 28, color: Colors.white),
                      const SizedBox(width: 8),
                      Text(
                        _isShiftActive ? 'TERMINAR TURNO' : 'INICIAR TURNO',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Colors.white),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStatusCard({required IconData icon, required String title, required String value, required Color color}) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: const Color(0xFF1E293B),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFF334155)),
      ),
      child: Row(
        children: [
          Icon(icon, color: color, size: 22),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(title, style: const TextStyle(color: Colors.white54, fontSize: 10)),
                Text(value, style: TextStyle(color: color, fontWeight: FontWeight.bold, fontSize: 12), overflow: TextOverflow.ellipsis),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
