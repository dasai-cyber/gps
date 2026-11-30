import 'dart:io';
import 'package:device_info_plus/device_info_plus.dart';
import 'package:permission_handler/permission_handler.dart';

class BatteryOptimizationGuide {
  static final DeviceInfoPlugin _deviceInfo = DeviceInfoPlugin();

  static Future<String> getDeviceManufacturer() async {
    if (!Platform.isAndroid) return 'ios';
    try {
      final androidInfo = await _deviceInfo.androidInfo;
      return (androidInfo.manufacturer ?? 'generic').toLowerCase();
    } catch (_) {
      return 'generic';
    }
  }

  // Verificar si la app ya está excluida de la optimización de batería
  static Future<bool> isIgnoringBatteryOptimizations() async {
    if (!Platform.isAndroid) return true;
    return await Permission.ignoreBatteryOptimizations.isGranted;
  }

  // Solicitar al sistema excluir la app de Doze Mode
  static Future<bool> requestIgnoreBatteryOptimizations() async {
    if (!Platform.isAndroid) return true;
    final status = await Permission.ignoreBatteryOptimizations.request();
    return status.isGranted;
  }

  // Guía paso a paso según la marca del teléfono
  static Map<String, dynamic> getBrandInstructions(String manufacturer) {
    if (manufacturer.contains('samsung')) {
      return {
        'brand': 'Samsung (OneUI)',
        'steps': [
          'Ve a Ajustes > Cuidado del dispositivo > Batería.',
          'Selecciona "Límites de uso en segundo plano".',
          'Toca "Aplicaciones que nunca se suspenden".',
          'Presiona el símbolo "+" y selecciona "GPS Conductor".',
          'En Ajustes > Aplicaciones > GPS Conductor > Batería, marca "Sin restricciones".'
        ],
        'note': 'Evita que el sistema suspenda el GPS cuando el vehículo se detenga en un semáforo o cliente.'
      };
    } else if (manufacturer.contains('xiaomi') || manufacturer.contains('redmi') || manufacturer.contains('poco')) {
      return {
        'brand': 'Xiaomi / Redmi / POCO (MIUI / HyperOS)',
        'steps': [
          'Mantén presionado el icono de la app y toca "Información de la aplicación" (o ve a Ajustes > Aplicaciones).',
          'Activa la casilla "Inicio automático".',
          'Baja hasta "Ahorro de batería" y cámbialo a "Sin restricciones".',
          'En "Permisos de la app", asegúrate de que Ubicación tenga seleccionado "Permitir siempre".'
        ],
        'note': 'MIUI cierra agresivamente aplicaciones en segundo plano si no se configura "Sin restricciones".'
      };
    } else if (manufacturer.contains('huawei') || manufacturer.contains('honor')) {
      return {
        'brand': 'Huawei / Honor (EMUI)',
        'steps': [
          'Abre Ajustes > Batería > Inicio de aplicaciones.',
          'Busca "GPS Conductor" y desactiva el interruptor automático.',
          'En la ventana que aparece, ACTIVA manualmente las 3 opciones: "Inicio automático", "Inicio secundario" y "Ejecutar en segundo plano".',
          'Guarda los cambios.'
        ],
        'note': 'Obligatorio en EMUI para permitir que el Foreground Service no sea eliminado de la memoria.'
      };
    } else if (manufacturer.contains('motorola') || manufacturer.contains('lenovo')) {
      return {
        'brand': 'Motorola (Moto)',
        'steps': [
          'Abre Ajustes > Aplicaciones > GPS Conductor.',
          'Toca "Batería" (o "Uso de batería de la aplicación").',
          'Selecciona la opción "Sin restricciones".',
          'Verifica que el "Ahorro de batería" general no esté activado durante el turno.'
        ],
        'note': 'Garantiza precisión en ruta con la pantalla apagada durante todo el turno laboral.'
      };
    } else {
      return {
        'brand': 'Configuración General (Android)',
        'steps': [
          'Abre Ajustes del teléfono > Aplicaciones > GPS Conductor.',
          'Selecciona "Batería" y cámbialo a "Sin restricciones" o "No optimizar".',
          'En Permisos > Ubicación, selecciona "Permitir siempre".'
        ],
        'note': 'El rastreo no consumirá batería excesiva ya que se apaga automáticamente cuando el vehículo se detiene.'
      };
    }
  }
}
