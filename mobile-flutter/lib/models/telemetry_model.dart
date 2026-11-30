class LocationPointModel {
  final int? id;
  final String shiftId;
  final double lat;
  final double lng;
  final double speed; // km/h
  final double heading; // 0 - 360 grados
  final double accuracy; // metros
  final int battery; // 0 - 100%
  final bool isCharging;
  final DateTime recordedAt;

  LocationPointModel({
    this.id,
    required this.shiftId,
    required this.lat,
    required this.lng,
    required this.speed,
    required this.heading,
    required this.accuracy,
    required this.battery,
    this.isCharging = false,
    required this.recordedAt,
  });

  // Regla técnica: Descartar puntos con precisión > 100 metros
  bool get isValidAccuracy => accuracy <= 100.0;

  Map<String, dynamic> toMap() {
    return {
      if (id != null) 'id': id,
      'shift_id': shiftId,
      'lat': lat,
      'lng': lng,
      'speed': speed,
      'heading': heading,
      'accuracy': accuracy,
      'battery': battery,
      'is_charging': isCharging ? 1 : 0,
      'recorded_at': recordedAt.toIso8601String(),
    };
  }

  factory LocationPointModel.fromMap(Map<String, dynamic> map) {
    return LocationPointModel(
      id: map['id'],
      shiftId: map['shift_id'],
      lat: (map['lat'] as num).toDouble(),
      lng: (map['lng'] as num).toDouble(),
      speed: (map['speed'] as num).toDouble(),
      heading: (map['heading'] as num).toDouble(),
      accuracy: (map['accuracy'] as num).toDouble(),
      battery: map['battery'] as int,
      isCharging: map['is_charging'] == 1,
      recordedAt: DateTime.parse(map['recorded_at']),
    );
  }

  Map<String, dynamic> toSupabaseJson() {
    return {
      'shift_id': shiftId,
      'lat': lat,
      'lng': lng,
      'speed': speed,
      'heading': heading,
      'accuracy': accuracy,
      'battery': battery,
      'is_charging': isCharging,
      'recorded_at': recordedAt.toUtc().toIso8601String(),
    };
  }
}
