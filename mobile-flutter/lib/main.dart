import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'screens/login_screen.dart';
import 'services/background_tracking_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Inicializar Supabase con tu proyecto
  try {
    await Supabase.initialize(
      url: 'https://leywfiyfluizgkhjxtxl.supabase.co',
      anonKey: 'sb_publishable_voRcDIR5lq7u9Wv6Sv86-Q_r2lhk8N-',
    );
  } catch (e) {
    debugPrint('Supabase no inicializado en entorno local: $e');
  }

  // Inicializar servicio en primer plano para rastreo continuo
  await BackgroundTrackingService().initForegroundTask();

  runApp(const GpsFleetDriverApp());
}

class GpsFleetDriverApp extends StatelessWidget {
  const GpsFleetDriverApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'GPS Conductor Flota',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        primarySwatch: Colors.blue,
        scaffoldBackgroundColor: const Color(0xFF0F172A),
        fontFamily: 'Roboto',
      ),
      home: const LoginScreen(),
    );
  }
}
