package cl.flotagps.conductor;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class GpsTrackingService extends Service {
    private static final String TAG = "GpsTrackingService";
    public static final String PREFS_NAME = "gps_bg_tracking_prefs";
    private static final String CHANNEL_ID = "gps_conductor_turno_channel";
    public static final String CHAT_CHANNEL_ID = "gps_conductor_chat_channel";
    private static final int NOTIFICATION_ID = 4201;
    private static final int CHAT_NOTIFICATION_BASE_ID = 5200;
    private static final long INTERVAL_MOVING_MS = 5000L;
    private static final long INTERVAL_IDLE_MS = 10000L;
    private static final long CHAT_POLL_INTERVAL_MS = 10000L;

    public static final String ACTION_START = "cl.flotagps.conductor.ACTION_START";
    public static final String ACTION_STOP = "cl.flotagps.conductor.ACTION_STOP";

    private LocationManager locationManager;
    private LocationListener locationListener;
    private Handler handler;
    private Runnable periodicRunnable;
    private ExecutorService networkExecutor;
    private PowerManager.WakeLock wakeLock;

    private volatile Location latestLocation = null;
    private volatile Location previousSentLocation = null;
    private volatile long previousSentTimeMs = 0L;
    private volatile long lastFixWallTimeMs = 0L;
    private volatile long lastGpsFixWallTimeMs = 0L;
    private volatile long lastChatPollWallTimeMs = 0L;
    private volatile double lastRealSpeedKmh = 0.0;
    private boolean isRunning = false;

    @Override
    public void onCreate() {
        super.onCreate();
        handler = new Handler(Looper.getMainLooper());
        networkExecutor = Executors.newSingleThreadExecutor();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            String action = intent != null ? intent.getAction() : null;

            if (ACTION_STOP.equals(action)) {
                stopTrackingInternal();
                stopSelf();
                return START_NOT_STICKY;
            }

            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            boolean active = prefs.getBoolean("is_active", false);
            String shiftId = prefs.getString("shift_id", null);
            String patente = prefs.getString("patente", "Vehículo");

            if (!active || shiftId == null || shiftId.isEmpty()) {
                stopSelf();
                return START_NOT_STICKY;
            }

            // Verificar permiso de ubicación antes de iniciar foreground service tipo location (Android 14)
            boolean hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            boolean hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;

            if (!hasFine && !hasCoarse) {
                Log.w(TAG, "Sin permisos de ubicación para iniciar servicio en primer plano");
                stopSelf();
                return START_NOT_STICKY;
            }

            Notification notification = buildNotification(patente, "Turno activo • Enviando GPS en tiempo real");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }

            if (!isRunning) {
                startTrackingInternal();
            }

            return START_STICKY;
        } catch (Throwable t) {
            Log.e(TAG, "Error controlado en onStartCommand: " + t.getMessage(), t);
            stopTrackingInternal();
            stopSelf();
            return START_NOT_STICKY;
        }
    }

    private void startTrackingInternal() {
        isRunning = true;

        // Adquirir WakeLock parcial para evitar que la CPU duerma el rastreo con pantalla bloqueada
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && wakeLock == null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "GPSConductor::TrackingWakeLock");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(12 * 60 * 60 * 1000L); // Máximo 12 horas por turno
            }
        } catch (Exception e) {
            Log.w(TAG, "No se pudo adquirir WakeLock: " + e.getMessage());
        }

        // Seed inicial con última ubicación conocida del teléfono
        latestLocation = getBestLastKnownLocation();
        lastFixWallTimeMs = System.currentTimeMillis();

        locationListener = new LocationListener() {
            @Override
            public void onLocationChanged(@NonNull Location location) {
                boolean isGps = LocationManager.GPS_PROVIDER.equals(location.getProvider());
                if (isGps) {
                    lastGpsFixWallTimeMs = System.currentTimeMillis();
                }
                if (isBetterLocation(location, latestLocation)) {
                    latestLocation = location;
                    lastFixWallTimeMs = System.currentTimeMillis();
                    double instantSpeed = -1.0;
                    if (isGps && location.hasSpeed()) {
                        double kmh = location.getSpeed() * 3.6;
                        instantSpeed = kmh < 2.0 ? 0.0 : kmh;
                        lastRealSpeedKmh = instantSpeed;
                    }
                    saveLastLocationMetrics(location, instantSpeed);
                }
            }

            @Override
            public void onStatusChanged(String provider, int status, Bundle extras) {}

            @Override
            public void onProviderEnabled(@NonNull String provider) {
                attachLocationListeners();
            }

            @Override
            public void onProviderDisabled(@NonNull String provider) {}
        };

        attachLocationListeners();

        periodicRunnable = new Runnable() {
            @Override
            public void run() {
                if (!isRunning) return;
                // Si pasaron más de 25s sin callback GPS nuevo, re-enganchar proveedores automáticamente
                if (System.currentTimeMillis() - lastFixWallTimeMs > 25000L) {
                    attachLocationListeners();
                }
                sendCurrentLocation();
                if (System.currentTimeMillis() - lastChatPollWallTimeMs >= CHAT_POLL_INTERVAL_MS) {
                    lastChatPollWallTimeMs = System.currentTimeMillis();
                    checkCentralChatReplies();
                }
                long nextDelay = lastRealSpeedKmh >= 3.0 ? INTERVAL_MOVING_MS : INTERVAL_IDLE_MS;
                handler.postDelayed(this, nextDelay);
            }
        };

        // Primer envío casi inmediato (2 segundos para dar tiempo al fix)
        handler.postDelayed(periodicRunnable, 2000L);
    }

    private void attachLocationListeners() {
        if (locationManager == null || locationListener == null) return;
        try {
            locationManager.removeUpdates(locationListener);
        } catch (Exception ignored) {}

        try {
            boolean hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            boolean hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;

            // GPS satelital cada 1 segundo (velocidad Doppler real instantánea estilo Waze/Maps)
            if (hasFine && locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    1000L,
                    0f,
                    locationListener,
                    Looper.getMainLooper()
                );
            }
            // Respaldo por red móvil/Wi-Fi solo si se pierde señal satelital
            if ((hasFine || hasCoarse) && locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER,
                    8000L,
                    0f,
                    locationListener,
                    Looper.getMainLooper()
                );
            }
        } catch (Exception e) {
            Log.e(TAG, "Error solicitando actualizaciones de ubicación: " + e.getMessage());
        }
    }

    private void stopTrackingInternal() {
        isRunning = false;
        if (handler != null && periodicRunnable != null) {
            handler.removeCallbacks(periodicRunnable);
        }
        if (locationManager != null && locationListener != null) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (Exception ignored) {}
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
            wakeLock = null;
        }
        try {
            stopForeground(true);
        } catch (Exception ignored) {}
    }

    @Override
    public void onDestroy() {
        stopTrackingInternal();
        if (networkExecutor != null) {
            networkExecutor.shutdownNow();
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Location getBestLastKnownLocation() {
        Location best = null;
        try {
            boolean hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            boolean hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            if (!hasFine && !hasCoarse) return null;

            String[] providers = new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER};
            for (String p : providers) {
                try {
                    Location loc = locationManager.getLastKnownLocation(p);
                    if (loc != null && isBetterLocation(loc, best)) {
                        best = loc;
                    }
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
        return best;
    }

    private boolean isBetterLocation(Location candidate, Location current) {
        if (candidate == null) return false;
        if (current == null) return true;

        boolean candIsGps = LocationManager.GPS_PROVIDER.equals(candidate.getProvider());
        boolean currIsGps = LocationManager.GPS_PROVIDER.equals(current.getProvider());

        // Priorizar siempre GPS satelital sobre red/antenas mientras haya señal GPS reciente (<15s)
        if (!candIsGps && currIsGps && (System.currentTimeMillis() - lastGpsFixWallTimeMs) < 15000L) {
            return false;
        }
        if (candIsGps && !currIsGps) {
            return true;
        }

        long timeDelta = candidate.getTime() - current.getTime();
        if (timeDelta > 15000L) return true;
        if (timeDelta < -15000L) return false;
        if (candIsGps && currIsGps && timeDelta >= 0) return true;
        return candidate.getAccuracy() <= current.getAccuracy() + 20f;
    }

    private void saveLastLocationMetrics(Location loc, double computedSpeedKmh) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        double speedKmh = computedSpeedKmh >= 0.0
            ? computedSpeedKmh
            : (loc.hasSpeed() ? Math.max(0.0, loc.getSpeed() * 3.6) : 0.0);
        prefs.edit()
            .putFloat("last_lat", (float) loc.getLatitude())
            .putFloat("last_lng", (float) loc.getLongitude())
            .putFloat("last_accuracy", loc.hasAccuracy() ? loc.getAccuracy() : 10f)
            .putFloat("last_speed", (float) speedKmh)
            .apply();
    }

    private int getBatteryPercentage() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(BATTERY_SERVICE);
            if (bm != null) {
                int level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                if (level >= 0 && level <= 100) return level;
            }
        } catch (Exception ignored) {}
        return 100;
    }

    private boolean isCharging() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(BATTERY_SERVICE);
            if (bm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                return bm.isCharging();
            }
        } catch (Exception ignored) {}
        return false;
    }

    private String getIsoNow() {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(new Date());
    }

    private void sendCurrentLocation() {
        final SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (!prefs.getBoolean("is_active", false)) {
            stopTrackingInternal();
            stopSelf();
            return;
        }

        final String shiftId = prefs.getString("shift_id", null);
        final String supabaseUrl = prefs.getString("supabase_url", null);
        final String supabaseKey = prefs.getString("supabase_key", null);

        if (shiftId == null || supabaseUrl == null || supabaseKey == null) return;

        Location loc = latestLocation != null ? latestLocation : getBestLastKnownLocation();
        if (loc == null) return;

        final double lat = loc.getLatitude();
        final double lng = loc.getLongitude();
        long nowMs = System.currentTimeMillis();
        boolean isGpsProvider = LocationManager.GPS_PROVIDER.equals(loc.getProvider());
        double speedKmh = 0.0;
        boolean hasTrustedHardwareSpeed = isGpsProvider && loc.hasSpeed();
        if (hasTrustedHardwareSpeed) {
            double rawKmh = loc.getSpeed() * 3.6;
            speedKmh = rawKmh < 2.0 ? 0.0 : rawKmh;
        } else if (loc.hasSpeed() && loc.getSpeed() > 0.5f) {
            speedKmh = loc.getSpeed() * 3.6;
        }
        int heading = loc.hasBearing() ? Math.round(loc.getBearing()) : 0;

        // Solo calcular velocidad por distancia/tiempo si NO tenemos velocidad Doppler satelital
        if (previousSentLocation != null && previousSentTimeMs > 0L) {
            float distMeters = previousSentLocation.distanceTo(loc);
            double deltaSec = (nowMs - previousSentTimeMs) / 1000.0;
            if (distMeters > 5.0f && deltaSec >= 2.0 && deltaSec <= 120.0) {
                if (!hasTrustedHardwareSpeed && speedKmh < 1.0) {
                    double estKmh = (distMeters / deltaSec) * 3.6;
                    if (estKmh <= 220.0) speedKmh = estKmh;
                }
                if (heading == 0) {
                    float b = previousSentLocation.bearingTo(loc);
                    heading = Math.round((b + 360f) % 360f);
                }
            }
        }
        previousSentLocation = new Location(loc);
        previousSentTimeMs = nowMs;
        lastRealSpeedKmh = speedKmh;

        final double finalSpeedKmh = speedKmh;
        final int finalHeading = heading;
        final double accuracy = loc.hasAccuracy() ? loc.getAccuracy() : 10.0;
        final int battery = getBatteryPercentage();
        final boolean charging = isCharging();
        final String recordedAt = getIsoNow();

        saveLastLocationMetrics(loc, finalSpeedKmh);

        networkExecutor.execute(() -> {
            try {
                JSONObject point = new JSONObject();
                point.put("shift_id", shiftId);
                point.put("lat", lat);
                point.put("lng", lng);
                point.put("speed", Math.round(finalSpeedKmh * 10.0) / 10.0);
                point.put("heading", finalHeading);
                point.put("accuracy", Math.round(accuracy * 10.0) / 10.0);
                point.put("battery", battery);
                point.put("is_charging", charging);
                point.put("recorded_at", recordedAt);

                // Combinar con puntos en cola offline si existen
                String queueStr = prefs.getString("offline_queue", "[]");
                JSONArray batch = new JSONArray(queueStr);
                batch.put(point);

                boolean ok = postToSupabase(supabaseUrl, supabaseKey, batch.toString());
                if (ok) {
                    String timeLabel = new SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(new Date());
                    prefs.edit()
                        .putString("offline_queue", "[]")
                        .putString("last_sent_time", timeLabel)
                        .putInt("pending_count", 0)
                        .putInt("last_battery", battery)
                        .apply();
                } else {
                    // Limitar cola a 500 puntos
                    while (batch.length() > 500) {
                        batch.remove(0);
                    }
                    prefs.edit()
                        .putString("offline_queue", batch.toString())
                        .putInt("pending_count", batch.length())
                        .putInt("last_battery", battery)
                        .apply();
                }
            } catch (Exception e) {
                Log.e(TAG, "Error preparando telemetría: " + e.getMessage());
            }
        });
    }

    private boolean postToSupabase(String supabaseUrl, String supabaseKey, String jsonPayload) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(supabaseUrl + "/rest/v1/locations");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("apikey", supabaseKey);
            conn.setRequestProperty("Authorization", "Bearer " + supabaseKey);
            conn.setRequestProperty("Prefer", "return=minimal");

            byte[] out = jsonPayload.getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(out);
            }

            int code = conn.getResponseCode();
            return code >= 200 && code < 300;
        } catch (Exception e) {
            Log.w(TAG, "Fallo envío HTTP a Supabase (se guarda offline): " + e.getMessage());
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    // Consultar en segundo plano si Central respondió un mensaje (funciona incluso con pantalla apagada)
    private void checkCentralChatReplies() {
        final SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        final String supabaseUrl = prefs.getString("supabase_url", "");
        final String supabaseKey = prefs.getString("supabase_key", "");
        final String driverId = prefs.getString("driver_id", "");

        if (supabaseUrl == null || supabaseUrl.isEmpty() || supabaseKey == null || supabaseKey.isEmpty() || driverId == null || driverId.isEmpty()) {
            return;
        }

        networkExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(supabaseUrl + "/rest/v1/alerts?driver_id=eq." + driverId + "&select=id,detalle,created_at&order=created_at.desc&limit=8");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setRequestProperty("apikey", supabaseKey);
                conn.setRequestProperty("Authorization", "Bearer " + supabaseKey);

                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) return;

                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) {
                        sb.append(line);
                    }
                }

                JSONArray rows = new JSONArray(sb.toString());
                boolean alreadySeeded = prefs.getBoolean("chat_notif_seeded", false);

                if (!alreadySeeded) {
                    Set<String> seedSet = new HashSet<>(prefs.getStringSet("notified_chat_ids", new HashSet<>()));
                    for (int i = 0; i < rows.length(); i++) {
                        JSONObject row = rows.optJSONObject(i);
                        if (row == null) continue;
                        JSONObject det = row.optJSONObject("detalle");
                        if (det != null && "respuesta_central".equals(det.optString("origen"))) {
                            String id = row.optString("id", "");
                            if (!id.isEmpty()) seedSet.add(id);
                        }
                    }
                    prefs.edit()
                        .putBoolean("chat_notif_seeded", true)
                        .putStringSet("notified_chat_ids", seedSet)
                        .apply();
                    return;
                }

                // Recorrer de más antiguo a más nuevo para notificar en orden
                for (int i = rows.length() - 1; i >= 0; i--) {
                    JSONObject row = rows.optJSONObject(i);
                    if (row == null) continue;
                    JSONObject det = row.optJSONObject("detalle");
                    if (det == null || !"respuesta_central".equals(det.optString("origen"))) continue;
                    String msgId = row.optString("id", "");
                    String body = det.optString("alerta", "");
                    if (!msgId.isEmpty() && !body.isEmpty()) {
                        postChatNotification(getApplicationContext(), msgId, "💬 Central Operaciones", body);
                    }
                }
            } catch (Throwable t) {
                Log.w(TAG, "Error consultando chat en segundo plano: " + t.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    public static void ensureChatNotificationChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager == null) return;
                NotificationChannel channel = new NotificationChannel(
                    CHAT_CHANNEL_ID,
                    "Mensajes de Central",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Notificaciones emergentes con sonido cuando Central responde un mensaje.");
                channel.enableVibration(true);
                channel.setVibrationPattern(new long[]{0, 280, 120, 280});
                channel.setShowBadge(true);
                manager.createNotificationChannel(channel);
            } catch (Throwable ignored) {}
        }
    }

    public static synchronized boolean postChatNotification(Context context, String msgId, String title, String body) {
        try {
            if (context == null || body == null || body.trim().isEmpty()) return false;

            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            Set<String> prevSet = prefs.getStringSet("notified_chat_ids", null);
            Set<String> notified = prevSet != null ? new HashSet<>(prevSet) : new HashSet<>();

            if (msgId != null && !msgId.isEmpty()) {
                if (notified.contains(msgId)) {
                    return false;
                }
                notified.add(msgId);
                // Evitar crecimiento ilimitado
                if (notified.size() > 80) {
                    notified.clear();
                    notified.add(msgId);
                }
                prefs.edit()
                    .putBoolean("chat_notif_seeded", true)
                    .putStringSet("notified_chat_ids", notified)
                    .apply();
            }

            if (Build.VERSION.SDK_INT >= 33) {
                if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    Log.w(TAG, "Sin permiso POST_NOTIFICATIONS para mostrar notificación de chat");
                    return false;
                }
            }

            ensureChatNotificationChannel(context);

            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pendingIntent = PendingIntent.getActivity(context, 101, openIntent, flags);

            Notification notification = new NotificationCompat.Builder(context, CHAT_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_email)
                .setContentTitle(title != null && !title.isEmpty() ? title : "💬 Central Operaciones")
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)
                .build();

            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                int notifId = CHAT_NOTIFICATION_BASE_ID + Math.abs((msgId != null ? msgId : body).hashCode() % 500);
                manager.notify(notifId, notification);
                return true;
            }
        } catch (Throwable t) {
            Log.e(TAG, "Error publicando notificación de chat: " + t.getMessage(), t);
        }
        return false;
    }

    private void createNotificationChannel() {
        ensureChatNotificationChannel(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Rastreo GPS en Turno",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Mantiene activo el turno laboral y el envío de GPS con pantalla bloqueada o app cerrada.");
            channel.setShowBadge(false);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification(String patente, String contentText) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(this, 0, openIntent, flags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("GPS Conductor Dasai • " + patente)
            .setContentText(contentText)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(pendingIntent)
            .build();
    }
}
