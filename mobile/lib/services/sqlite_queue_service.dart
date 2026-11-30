import 'package:sqflite/sqflite.dart';
import 'package:path/path.dart' as p;
import '../models/telemetry_model.dart';

class SqliteQueueService {
  static final SqliteQueueService _instance = SqliteQueueService._internal();
  factory SqliteQueueService() => _instance;
  SqliteQueueService._internal();

  Database? _db;

  Future<Database> get database async {
    if (_db != null) return _db!;
    _db = await _initDb();
    return _db!;
  }

  Future<Database> _initDb() async {
    final dbPath = await getDatabasesPath();
    final path = p.join(dbPath, 'flota_gps_offline_queue.db');

    return await openDatabase(
      path,
      version: 1,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE offline_locations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            shift_id TEXT NOT NULL,
            lat REAL NOT NULL,
            lng REAL NOT NULL,
            speed REAL NOT NULL,
            heading REAL NOT NULL,
            accuracy REAL NOT NULL,
            battery INTEGER NOT NULL,
            is_charging INTEGER NOT NULL DEFAULT 0,
            recorded_at TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        ''');

        await db.execute(
          'CREATE INDEX idx_offline_shift_recorded ON offline_locations(shift_id, recorded_at)',
        );
      },
    );
  }

  // Encolar punto offline si falla la conexión
  Future<int> enqueueLocation(LocationPointModel point) async {
    if (!point.isValidAccuracy) {
      // Descartar según regla técnica de precisión > 100m
      return 0;
    }
    final db = await database;
    return await db.insert('offline_locations', point.toMap());
  }

  // Obtener puntos pendientes para sincronización en lote
  Future<List<LocationPointModel>> getPendingLocations({int limit = 50}) async {
    final db = await database;
    final List<Map<String, dynamic>> maps = await db.query(
      'offline_locations',
      orderBy: 'recorded_at ASC',
      limit: limit,
    );
    return maps.map((m) => LocationPointModel.fromMap(m)).toList();
  }

  // Eliminar puntos ya sincronizados exitosamente con Supabase
  Future<int> deleteSyncedLocations(List<int> ids) async {
    if (ids.isEmpty) return 0;
    final db = await database;
    final placeholders = List.filled(ids.length, '?').join(',');
    return await db.delete(
      'offline_locations',
      where: 'id IN ($placeholders)',
      whereArgs: ids,
    );
  }

  // Contar registros pendientes en cola
  Future<int> getPendingCount() async {
    final db = await database;
    final result = await db.rawQuery('SELECT COUNT(*) as total FROM offline_locations');
    return Sqflite.firstIntValue(result) ?? 0;
  }

  // Limpiar cola al cerrar sesión o terminar turno
  Future<void> clearQueue() async {
    final db = await database;
    await db.delete('offline_locations');
  }
}
