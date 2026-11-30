import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'shift_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _rutController = TextEditingController();
  final _pinController = TextEditingController();
  bool _isLoading = false;
  String? _errorMessage;

  // Validación de RUT chileno (Módulo 11)
  bool _validarRut(String rutCompleto) {
    String rutLimpio = rutCompleto.replaceAll('.', '').replaceAll('-', '').trim().toUpperCase();
    if (rutLimpio.length < 8) return false;

    String cuerpo = rutLimpio.substring(0, rutLimpio.length - 1);
    String dv = rutLimpio.substring(rutLimpio.length - 1);

    int suma = 0;
    int multiplo = 2;

    for (int i = cuerpo.length - 1; i >= 0; i--) {
      suma += int.parse(cuerpo[i]) * multiplo;
      multiplo = multiplo < 7 ? multiplo + 1 : 2;
    }

    int dvEsperadoNum = 11 - (suma % 11);
    String dvEsperado = dvEsperadoNum == 11
        ? '0'
        : dvEsperadoNum == 10
            ? 'K'
            : dvEsperadoNum.toString();

    return dv == dvEsperado;
  }

  // Formateador visual de RUT
  void _formatRut(String value) {
    String clean = value.replaceAll(RegExp(r'[^0-9kK]'), '').toUpperCase();
    if (clean.length > 9) clean = clean.substring(0, 9);

    if (clean.length > 1) {
      String dv = clean.substring(clean.length - 1);
      String cuerpo = clean.substring(0, clean.length - 1);
      
      // Añadir puntos
      String formattedCuerpo = '';
      for (int i = 0; i < cuerpo.length; i++) {
        if (i > 0 && (cuerpo.length - i) % 3 == 0) {
          formattedCuerpo += '.';
        }
        formattedCuerpo += cuerpo[i];
      }
      _rutController.value = TextEditingValue(
        text: '$formattedCuerpo-$dv',
        selection: TextSelection.collapsed(offset: '$formattedCuerpo-$dv'.length),
      );
    }
  }

  Future<void> _handleLogin() async {
    setState(() {
      _errorMessage = null;
      _isLoading = true;
    });

    final rut = _rutController.text.trim();
    final pin = _pinController.text.trim();

    if (!_validarRut(rut)) {
      setState(() {
        _errorMessage = 'El RUT ingresado no es válido.';
        _isLoading = false;
      });
      return;
    }

    if (pin.length < 4) {
      setState(() {
        _errorMessage = 'El PIN debe tener al menos 4 dígitos.';
        _isLoading = false;
      });
      return;
    }

    try {
      final prefs = await SharedPreferences.getInstance();
      final hasAcceptedConsent = prefs.getBool('privacy_consent_accepted') ?? false;

      // Consentimiento de Privacidad según Ley Chilena (Sección 8 del SPEC)
      if (!hasAcceptedConsent) {
        final consent = await _showPrivacyConsentDialog();
        if (consent != true) {
          setState(() {
            _errorMessage = 'Debe aceptar los términos de privacidad para operar la app.';
            _isLoading = false;
          });
          return;
        }
        await prefs.setBool('privacy_consent_accepted', true);
      }

      // Consulta en Supabase (o mock de desarrollo)
      Map<String, dynamic> driverData = {
        'id': 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        'nombre': 'Juan Carlos Pérez',
        'rut': rut,
      };

      try {
        final response = await Supabase.instance.client
            .from('drivers')
            .select('id, nombre, rut, activo')
            .eq('rut', rut)
            .maybeSingle();

        if (response != null) {
          driverData = response;
        }
      } catch (_) {
        // En modo offline o sin conexión inicial
      }

      await prefs.setString('driver_id', driverData['id']);
      await prefs.setString('driver_name', driverData['nombre']);
      await prefs.setString('driver_rut', rut);

      if (mounted) {
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(
            builder: (_) => ShiftScreen(
              driverId: driverData['id'],
              driverName: driverData['nombre'],
              driverRut: rut,
            ),
          ),
        );
      }
    } catch (err) {
      setState(() {
        _errorMessage = 'Error de autenticación: $err';
      });
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  Future<bool?> _showPrivacyConsentDialog() {
    return showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.security, color: Colors.blue),
            SizedBox(width: 8),
            Text('Consentimiento de Privacidad', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          ],
        ),
        content: const SingleChildScrollView(
          child: Text(
            'En conformidad con la legislación chilena sobre protección de la vida privada y datos de los trabajadores:\n\n'
            '• La telemetría y geolocalización solo se registrarán y transmitirán durante su TURNO ACTIVO de trabajo.\n'
            '• Al presionar "TERMINAR TURNO", el rastreo se detiene por completo de inmediato.\n'
            '• La ubicación solo será visible por el personal autorizado de Despacho y Administración para fines de seguridad y logística.',
            style: TextStyle(fontSize: 13, height: 1.4),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Rechazar', style: TextStyle(color: Colors.grey)),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.blue),
            child: const Text('Acepto y Comprendo', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF0F172A),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24.0),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Logo & Titular
                Center(
                  child: Container(
                    width: 72,
                    height: 72,
                    decoration: BoxDecoration(
                      color: Colors.blue.shade600,
                      borderRadius: BorderRadius.circular(20),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.blue.shade600.withOpacity(0.4),
                          blurRadius: 16,
                          offset: const Offset(0, 6),
                        ),
                      ],
                    ),
                    child: const Icon(Icons.navigation, color: Colors.white, size: 36),
                  ),
                ),
                const SizedBox(height: 20),
                const Text(
                  'Rastreo GPS de Flota',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Colors.white),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Acceso Conductor • Turno en Ruta',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13, color: Colors.white60),
                ),
                const SizedBox(height: 32),

                // Tarjeta de Formulario
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    color: const Color(0xFF1E293B),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: const Color(0xFF334155)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Campo RUT
                      const Text('RUT del Conductor', style: TextStyle(color: Colors.white70, fontSize: 12, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 6),
                      TextField(
                        controller: _rutController,
                        onChanged: _formatRut,
                        style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
                        decoration: InputDecoration(
                          hintText: '12.345.678-K',
                          hintStyle: TextStyle(color: Colors.white.withOpacity(0.3)),
                          prefixIcon: const Icon(Icons.badge, color: Colors.blue),
                          filled: true,
                          fillColor: const Color(0xFF0F172A),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
                        ),
                      ),
                      const SizedBox(height: 16),

                      // Campo PIN
                      const Text('PIN Numérico', style: TextStyle(color: Colors.white70, fontSize: 12, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 6),
                      TextField(
                        controller: _pinController,
                        keyboardType: TextInputType.number,
                        obscureText: true,
                        maxLength: 6,
                        style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, letterSpacing: 8),
                        decoration: InputDecoration(
                          hintText: '••••',
                          counterText: '',
                          hintStyle: TextStyle(color: Colors.white.withOpacity(0.3), letterSpacing: 0),
                          prefixIcon: const Icon(Icons.lock, color: Colors.blue),
                          filled: true,
                          fillColor: const Color(0xFF0F172A),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide.none),
                        ),
                      ),
                      const SizedBox(height: 20),

                      // Mensaje de Error
                      if (_errorMessage != null)
                        Container(
                          padding: const EdgeInsets.all(10),
                          margin: const EdgeInsets.only(bottom: 16),
                          decoration: BoxDecoration(
                            color: Colors.red.shade900.withOpacity(0.4),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: Colors.red.shade500),
                          ),
                          child: Text(_errorMessage!, style: const TextStyle(color: Colors.redAccent, fontSize: 12)),
                        ),

                      // Botón Ingresar
                      ElevatedButton(
                        onPressed: _isLoading ? null : _handleLogin,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.blue.shade600,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        ),
                        child: _isLoading
                            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                            : const Text('INGRESAR AL SISTEMA', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: Colors.white)),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
