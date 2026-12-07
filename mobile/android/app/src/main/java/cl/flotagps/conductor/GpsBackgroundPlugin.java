package cl.flotagps.conductor;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "GpsBackground")
public class GpsBackgroundPlugin extends Plugin {

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(GpsTrackingService.PREFS_NAME, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void saveSession(PluginCall call) {
        try {
            SharedPreferences.Editor ed = getPrefs().edit();
            ed.putString("driver_id", call.getString("driverId", ""));
            ed.putString("driver_rut", call.getString("driverRut", ""));
            ed.putString("driver_name", call.getString("driverName", ""));
            ed.putString("patente", call.getString("patente", ""));
            ed.putString("vehiculo_tipo", call.getString("vehiculoTipo", "Vehículo de Flota"));
            ed.apply();
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void clearSession(PluginCall call) {
        try {
            SharedPreferences.Editor ed = getPrefs().edit();
            ed.remove("driver_id");
            ed.remove("driver_rut");
            ed.remove("driver_name");
            ed.remove("patente");
            ed.remove("vehiculo_tipo");
            ed.putBoolean("is_active", false);
            ed.remove("shift_id");
            ed.apply();
        } catch (Throwable ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void startTracking(PluginCall call) {
        try {
            String shiftId = call.getString("shiftId", "");
            String patente = call.getString("patente", "Vehículo");
            String supabaseUrl = call.getString("supabaseUrl", "");
            String supabaseKey = call.getString("supabaseKey", "");
            String driverId = call.getString("driverId", "");
            String driverRut = call.getString("driverRut", "");
            String driverName = call.getString("driverName", "");
            String vehiculoTipo = call.getString("vehiculoTipo", "Vehículo de Flota");

            if (shiftId == null || shiftId.isEmpty()) {
                call.reject("shiftId es requerido");
                return;
            }

            // Guardar estado persistente en SharedPreferences siempre (aun antes de iniciar servicio)
            SharedPreferences.Editor ed = getPrefs().edit();
            ed.putBoolean("is_active", true);
            ed.putString("shift_id", shiftId);
            ed.putString("patente", patente);
            ed.putString("supabase_url", supabaseUrl);
            ed.putString("supabase_key", supabaseKey);
            if (driverId != null && !driverId.isEmpty()) ed.putString("driver_id", driverId);
            if (driverRut != null && !driverRut.isEmpty()) ed.putString("driver_rut", driverRut);
            if (driverName != null && !driverName.isEmpty()) ed.putString("driver_name", driverName);
            if (vehiculoTipo != null && !vehiculoTipo.isEmpty()) ed.putString("vehiculo_tipo", vehiculoTipo);
            ed.apply();

            // CRÍTICO Android 8-15: Verificar permiso de ubicación ANTES de llamar startForegroundService
            boolean hasFine = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            boolean hasCoarse = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;

            if (!hasFine && !hasCoarse) {
                JSObject ret = new JSObject();
                ret.put("started", false);
                ret.put("needsPermission", true);
                ret.put("shiftId", shiftId);
                call.resolve(ret);
                return;
            }

            Intent serviceIntent = new Intent(getContext(), GpsTrackingService.class);
            serviceIntent.setAction(GpsTrackingService.ACTION_START);
            boolean started = false;
            try {
                ContextCompat.startForegroundService(getContext(), serviceIntent);
                started = true;
            } catch (Throwable t) {
                try {
                    getContext().startService(serviceIntent);
                    started = true;
                } catch (Throwable ignored) {}
            }

            JSObject ret = new JSObject();
            ret.put("started", started);
            ret.put("shiftId", shiftId);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("error", t.getMessage());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void stopTracking(PluginCall call) {
        try {
            SharedPreferences.Editor ed = getPrefs().edit();
            ed.putBoolean("is_active", false);
            ed.remove("shift_id");
            ed.putString("offline_queue", "[]");
            ed.putInt("pending_count", 0);
            ed.apply();

            Intent serviceIntent = new Intent(getContext(), GpsTrackingService.class);
            serviceIntent.setAction(GpsTrackingService.ACTION_STOP);
            try {
                getContext().stopService(serviceIntent);
            } catch (Throwable ignored) {}
        } catch (Throwable ignored) {}

        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void showChatNotification(PluginCall call) {
        try {
            String msgId = call.getString("id", "");
            String title = call.getString("title", "💬 Central Operaciones");
            String body = call.getString("body", "");
            boolean shown = GpsTrackingService.postChatNotification(getContext(), msgId, title, body);
            JSObject ret = new JSObject();
            ret.put("shown", shown);
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("shown", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        try {
            GpsTrackingService.ensureChatNotificationChannel(getContext());
            if (Build.VERSION.SDK_INT >= 33) {
                boolean granted = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
                if (!granted && getActivity() != null) {
                    ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        4209
                    );
                }
                JSObject ret = new JSObject();
                ret.put("granted", granted);
                call.resolve(ret);
                return;
            }
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
        } catch (Throwable ignored) {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            PackageInfo pInfo = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            long vCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pInfo.getLongVersionCode()
                : pInfo.versionCode;
            ret.put("versionCode", vCode);
            ret.put("versionName", pInfo.versionName != null ? pInfo.versionName : "1.0");
        } catch (Throwable ignored) {
            ret.put("versionCode", 1);
            ret.put("versionName", "1.0");
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            SharedPreferences prefs = getPrefs();
            ret.put("isActive", prefs.getBoolean("is_active", false));
            ret.put("shiftId", prefs.getString("shift_id", ""));
            ret.put("driverId", prefs.getString("driver_id", ""));
            ret.put("driverRut", prefs.getString("driver_rut", ""));
            ret.put("driverName", prefs.getString("driver_name", ""));
            ret.put("patente", prefs.getString("patente", ""));
            ret.put("vehiculoTipo", prefs.getString("vehiculo_tipo", "Vehículo de Flota"));
            ret.put("lastSpeed", prefs.getFloat("last_speed", 0f));
            ret.put("lastAccuracy", prefs.getFloat("last_accuracy", 5f));
            ret.put("lastBattery", prefs.getInt("last_battery", 100));
            ret.put("lastSentTime", prefs.getString("last_sent_time", "Nunca"));
            ret.put("pendingCount", prefs.getInt("pending_count", 0));
        } catch (Throwable ignored) {
            ret.put("isActive", false);
        }
        call.resolve(ret);
    }
}
