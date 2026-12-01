'use client';

import { useState, useEffect, useMemo } from 'react';
import { FleetLiveVehicle, ShiftVueltaItem } from '@/types/fleet';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import * as XLSX from 'xlsx';
import {
  X,
  Download,
  RotateCw,
  Package,
  Calendar,
  Users,
  TrendingUp,
  RefreshCw,
} from 'lucide-react';

interface VueltasReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  vehicles: FleetLiveVehicle[];
  initialDriverId?: string | null;
}

function getTodaySantiago(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch (_) {}
  return new Date().toISOString().slice(0, 10);
}

export default function VueltasReportModal({
  isOpen,
  onClose,
  vehicles,
  initialDriverId = null,
}: VueltasReportModalProps) {
  const [selectedDate, setSelectedDate] = useState<string>(getTodaySantiago);
  const [filterDriverId, setFilterDriverId] = useState<string>(initialDriverId || 'all');
  const [viewMode, setViewMode] = useState<'resumen' | 'detalle'>('resumen');
  const [rows, setRows] = useState<ShiftVueltaItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFilterDriverId(initialDriverId || 'all');
    }
  }, [isOpen, initialDriverId]);

  const fetchVueltas = async () => {
    if (!isSupabaseConfigured || !supabase) return;
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from('shift_vueltas')
        .select('*')
        .eq('fecha', selectedDate)
        .order('created_at', { ascending: false });

      if (error) {
        setLoadError('La tabla shift_vueltas aún no está creada en Supabase o no se pudo consultar.');
        setRows([]);
      } else {
        setRows((data || []) as ShiftVueltaItem[]);
      }
    } catch (_) {
      setLoadError('Error de conexión al consultar vueltas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchVueltas();
    }
  }, [isOpen, selectedDate]);

  const driverMap = useMemo(() => {
    const m = new Map<string, FleetLiveVehicle>();
    vehicles.forEach((v) => m.set(v.driver_id, v));
    return m;
  }, [vehicles]);

  const filteredRows = useMemo(() => {
    if (filterDriverId === 'all') return rows;
    return rows.filter((r) => r.driver_id === filterDriverId);
  }, [rows, filterDriverId]);

  const summaryByDriver = useMemo(() => {
    const acc = new Map<
      string,
      { driverId: string; nombre: string; rut: string; patente: string; vueltas: number; totalSg: number; ultimaHora: string }
    >();

    filteredRows.forEach((r) => {
      const drv = driverMap.get(r.driver_id);
      const existing = acc.get(r.driver_id);
      const hora = new Date(r.created_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
      if (existing) {
        existing.vueltas += 1;
        existing.totalSg += r.cantidad_sg || 0;
      } else {
        acc.set(r.driver_id, {
          driverId: r.driver_id,
          nombre: drv?.conductor_nombre || 'Conductor',
          rut: drv?.conductor_rut || 'N/A',
          patente: r.patente || drv?.vehiculo_patente || 'SIN PATENTE',
          vueltas: 1,
          totalSg: r.cantidad_sg || 0,
          ultimaHora: hora,
        });
      }
    });

    return Array.from(acc.values()).sort((a, b) => b.totalSg - a.totalSg);
  }, [filteredRows, driverMap]);

  if (!isOpen) return null;

  const totalVueltas = filteredRows.length;
  const totalSg = filteredRows.reduce((s, r) => s + (r.cantidad_sg || 0), 0);
  const avgSg = totalVueltas > 0 ? (totalSg / totalVueltas).toFixed(1) : '0';

  const handleExportExcel = () => {
    const resumenSheet = summaryByDriver.map((d, idx) => ({
      '#': idx + 1,
      Fecha: selectedDate,
      Conductor: d.nombre,
      RUT: d.rut,
      Patente: d.patente,
      'Total Vueltas': d.vueltas,
      'Total SG': d.totalSg,
      'Promedio SG/Vuelta': Number((d.totalSg / Math.max(1, d.vueltas)).toFixed(1)),
      'Último Registro': d.ultimaHora,
    }));

    const detalleSheet = filteredRows.map((r, idx) => {
      const drv = driverMap.get(r.driver_id);
      return {
        '#': idx + 1,
        Fecha: r.fecha,
        Hora: new Date(r.created_at).toLocaleTimeString('es-CL'),
        Conductor: drv?.conductor_nombre || 'Conductor',
        RUT: drv?.conductor_rut || 'N/A',
        Patente: r.patente || drv?.vehiculo_patente || 'SIN PATENTE',
        'N° Vuelta': r.numero_vuelta,
        'Cantidad SG': r.cantidad_sg,
        Observación: r.observacion || '',
      };
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumenSheet), 'Resumen_por_Chofer');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detalleSheet), 'Detalle_Vueltas');
    XLSX.writeFile(wb, `Vueltas_SG_Dasai_${selectedDate}.xlsx`);
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl max-h-[92dvh] text-slate-100 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow">
              <RotateCw className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm sm:text-base text-white">Control de Vueltas y SG</h2>
              <p className="text-[11px] text-slate-400">Producción diaria registrada desde la app de conductores</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Filtros y Exportación */}
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-white text-xs outline-none"
              />
            </div>

            <select
              value={filterDriverId}
              onChange={(e) => setFilterDriverId(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-xs outline-none max-w-[200px]"
            >
              <option value="all">Todos los conductores</option>
              {vehicles.map((v) => (
                <option key={v.driver_id} value={v.driver_id}>
                  {v.vehiculo_patente} — {v.conductor_nombre}
                </option>
              ))}
            </select>

            <button
              onClick={fetchVueltas}
              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg border border-slate-700"
              title="Actualizar"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <button
            onClick={handleExportExcel}
            disabled={filteredRows.length === 0}
            className="px-3.5 py-2 sm:py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 shadow transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Exportar Excel (.xlsx)</span>
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-4 border-b border-slate-800/80 bg-slate-950/40">
          <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl">
            <div className="text-[10px] text-slate-400 flex items-center gap-1 mb-0.5">
              <Users className="w-3.5 h-3.5 text-blue-400" />
              Choferes con vueltas
            </div>
            <div className="text-lg font-black text-white">{summaryByDriver.length}</div>
          </div>

          <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl">
            <div className="text-[10px] text-slate-400 flex items-center gap-1 mb-0.5">
              <RotateCw className="w-3.5 h-3.5 text-indigo-400" />
              Total Vueltas
            </div>
            <div className="text-lg font-black text-indigo-300">{totalVueltas}</div>
          </div>

          <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl">
            <div className="text-[10px] text-slate-400 flex items-center gap-1 mb-0.5">
              <Package className="w-3.5 h-3.5 text-emerald-400" />
              Total SG
            </div>
            <div className="text-lg font-black text-emerald-400">{totalSg}</div>
          </div>

          <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl">
            <div className="text-[10px] text-slate-400 flex items-center gap-1 mb-0.5">
              <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
              Prom. SG / Vuelta
            </div>
            <div className="text-lg font-black text-amber-300">{avgSg}</div>
          </div>
        </div>

        {/* Selector de Vista */}
        <div className="px-4 pt-3 flex items-center gap-2">
          <button
            onClick={() => setViewMode('resumen')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              viewMode === 'resumen' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Resumen por Chofer ({summaryByDriver.length})
          </button>
          <button
            onClick={() => setViewMode('detalle')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              viewMode === 'detalle' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Detalle Vuelta a Vuelta ({filteredRows.length})
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-4">
          {loadError ? (
            <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-700/60 text-amber-200 text-xs">
              {loadError}
            </div>
          ) : loading ? (
            <div className="text-center py-10 text-xs text-slate-400">Cargando registros de vueltas...</div>
          ) : filteredRows.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-500">
              No hay vueltas registradas para el {selectedDate}.
            </div>
          ) : viewMode === 'resumen' ? (
            <div className="space-y-2">
              {summaryByDriver.map((d) => (
                <div
                  key={d.driverId}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs bg-slate-900 border border-slate-700 px-2 py-0.5 rounded text-white">
                        {d.patente}
                      </span>
                      <span className="font-semibold text-xs text-white truncate">{d.nombre}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      RUT: {d.rut} • Último registro: {d.ultimaHora}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black text-emerald-400">{d.totalSg} SG</div>
                    <div className="text-[11px] text-indigo-300 font-semibold">
                      {d.vueltas} {d.vueltas === 1 ? 'vuelta' : 'vueltas'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredRows.map((r) => {
                const drv = driverMap.get(r.driver_id);
                return (
                  <div
                    key={r.id}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[11px] bg-indigo-950 text-indigo-300 border border-indigo-800 px-2 py-0.5 rounded">
                          Vuelta #{r.numero_vuelta}
                        </span>
                        <span className="font-mono font-bold text-xs text-white">{r.patente}</span>
                        <span className="text-xs text-slate-300 truncate">{drv?.conductor_nombre || 'Conductor'}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {new Date(r.created_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                        {r.observacion ? ` • ${r.observacion}` : ''}
                      </div>
                    </div>
                    <div className="shrink-0 font-black text-sm text-emerald-400 bg-emerald-950/50 border border-emerald-800/60 px-3 py-1 rounded-lg">
                      {r.cantidad_sg} SG
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
