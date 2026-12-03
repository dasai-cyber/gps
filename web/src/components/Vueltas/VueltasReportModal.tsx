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
  Pencil,
  Copy,
  Trash2,
  Plus,
  Clock,
  Check,
  ChevronDown,
  ChevronUp,
  Camera,
  MessageSquare,
  AlertTriangle,
  MapPin,
  Search,
} from 'lucide-react';

interface VueltasReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  vehicles: FleetLiveVehicle[];
  initialDriverId?: string | null;
}

interface OpsGpsRecord {
  id: string;
  data: {
    type?: string;
    categoria?: string;
    shift_id?: string | null;
    driver_id?: string | null;
    rut?: string;
    patente?: string;
    asignadoA?: string;
    vehiculo?: string;
    fecha?: string;
    fechaInicio?: string;
    horaInicio?: string;
    horaInicioExacta?: string;
    fechaTermino?: string;
    horaTermino?: string;
    horaTerminoExacta?: string;
    duracionMinutos?: number | null;
    estado?: string;
    local?: string;
    observacion?: string;
    vueltas?: string;
    puntos?: string;
    v1?: string;
    sg1?: string;
    v2?: string;
    sg2?: string;
    v3?: string;
    sg3?: string;
    v4?: string;
    sg4?: string;
    v5?: string;
    sg5?: string;
    v6?: string;
    sg6?: string;
    v7?: string;
    sg7?: string;
    ultimaUbicacion?: {
      lat: number;
      lng: number;
      velocidad: number;
      precision: number;
      bateria: number;
      fecha: string;
      hora: string;
    };
    mensajes?: Array<{ fecha: string; hora: string; texto: string; lat?: number; lng?: number }>;
    fotos?: Array<{
      fecha: string;
      hora: string;
      nombre: string;
      tamanoKb?: number;
      lat?: number;
      lng?: number;
      previewBase64?: string | null;
    }>;
    alertasSos?: Array<{ fecha: string; hora: string; lat?: number; lng?: number; detalle?: string }>;
    tieneSos?: boolean;
    historialEventos?: Array<{ tipo: string; fecha: string; hora: string; detalle: string; lat?: number; lng?: number }>;
    [key: string]: any;
  };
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

function getNowHoraSantiago(): string {
  try {
    return new Intl.DateTimeFormat('es-CL', {
      timeZone: 'America/Santiago',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch (_) {
    return new Date().toTimeString().slice(0, 5);
  }
}

export default function VueltasReportModal({
  isOpen,
  onClose,
  vehicles,
  initialDriverId = null,
}: VueltasReportModalProps) {
  const [selectedDate, setSelectedDate] = useState<string>(getTodaySantiago);
  const [showAllDates, setShowAllDates] = useState<boolean>(false);
  const [filterDriverId, setFilterDriverId] = useState<string>(initialDriverId || 'all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'gps' | 'resumen' | 'detalle'>('gps');

  // Datos de ambas fuentes (categoría gps en servicios + detalle shift_vueltas)
  const [gpsRecords, setGpsRecords] = useState<OpsGpsRecord[]>([]);
  const [rows, setRows] = useState<ShiftVueltaItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  // Acordeón de detalle por registro GPS (fotos, mensajes, bitácora)
  const [expandedGpsId, setExpandedGpsId] = useState<string | null>(null);

  // Editor de Registro GPS (crear o editar)
  const [editingGps, setEditingGps] = useState<OpsGpsRecord | null>(null);
  const [savingGps, setSavingGps] = useState<boolean>(false);

  // Editor inline de Vuelta individual (shift_vueltas)
  const [editingVueltaId, setEditingVueltaId] = useState<string | null>(null);
  const [editVueltaSg, setEditVueltaSg] = useState<string>('');
  const [editVueltaObs, setEditVueltaObs] = useState<string>('');
  const [editVueltaNum, setEditVueltaNum] = useState<string>('');
  const [savingVueltaEdit, setSavingVueltaEdit] = useState<boolean>(false);

  const notify = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(null), 3200);
  };

  useEffect(() => {
    if (isOpen) {
      setFilterDriverId(initialDriverId || 'all');
    }
  }, [isOpen, initialDriverId]);

  const fetchAllData = async () => {
    if (!isSupabaseConfigured || !supabase) return;
    setLoading(true);
    setLoadError(null);
    try {
      // 1. Consultar categoría "gps" en public.servicios
      const { data: srvData, error: srvErr } = await supabase
        .from('servicios')
        .select('id, data')
        .filter('data->>categoria', 'eq', 'gps')
        .limit(500);

      if (!srvErr && srvData) {
        const sortedGps = (srvData as OpsGpsRecord[]).sort((a, b) => {
          const fa = `${a.data?.fecha || ''} ${a.data?.horaInicioExacta || a.data?.horaInicio || ''}`;
          const fb = `${b.data?.fecha || ''} ${b.data?.horaInicioExacta || b.data?.horaInicio || ''}`;
          return fb.localeCompare(fa);
        });
        setGpsRecords(sortedGps);
      }

      // 2. Consultar detalle vuelta a vuelta en shift_vueltas
      let vueltasQuery = supabase.from('shift_vueltas').select('*').order('created_at', { ascending: false });
      if (!showAllDates) {
        vueltasQuery = vueltasQuery.eq('fecha', selectedDate);
      } else {
        vueltasQuery = vueltasQuery.limit(300);
      }
      const { data: vData, error: vErr } = await vueltasQuery;

      if (vErr && srvErr) {
        setLoadError('No se pudieron consultar los registros de GPS ni vueltas en Supabase.');
      } else {
        setRows((vData || []) as ShiftVueltaItem[]);
      }
    } catch (_) {
      setLoadError('Error de conexión al consultar registros GPS.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchAllData();
    }
  }, [isOpen, selectedDate, showAllDates]);

  const driverMap = useMemo(() => {
    const m = new Map<string, FleetLiveVehicle>();
    vehicles.forEach((v) => m.set(v.driver_id, v));
    return m;
  }, [vehicles]);

  const selectedDriverObj = useMemo(() => {
    if (filterDriverId === 'all') return null;
    return driverMap.get(filterDriverId) || null;
  }, [filterDriverId, driverMap]);

  // Filtrar registros de categoría GPS
  const filteredGpsRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return gpsRecords.filter((rec) => {
      const d = rec.data || {};
      if (!showAllDates && d.fecha && d.fecha !== selectedDate) return false;
      if (filterDriverId !== 'all') {
        const matchesId = d.driver_id === filterDriverId;
        const cleanSelRut = (selectedDriverObj?.conductor_rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
        const cleanRecRut = (d.rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
        const matchesRut = Boolean(cleanSelRut && cleanRecRut && cleanSelRut === cleanRecRut);
        if (!matchesId && !matchesRut) return false;
      }
      if (q) {
        const hay = `${d.patente || ''} ${d.asignadoA || ''} ${d.rut || ''} ${d.observacion || ''} ${d.local || ''} ${d.estado || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [gpsRecords, showAllDates, selectedDate, filterDriverId, selectedDriverObj, searchQuery]);

  // Filtrar filas de shift_vueltas
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterDriverId !== 'all' && r.driver_id !== filterDriverId) return false;
      if (q) {
        const drv = driverMap.get(r.driver_id);
        const hay = `${r.patente || ''} ${drv?.conductor_nombre || ''} ${r.observacion || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, filterDriverId, searchQuery, driverMap]);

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

  // ==================== ACCIONES CRUD: CATEGORÍA GPS (public.servicios) ====================
  const handleCreateNewGps = () => {
    const defaultDriver = selectedDriverObj || vehicles[0];
    const today = selectedDate || getTodaySantiago();
    const nowHora = getNowHoraSantiago();
    const newId = `gps-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setEditingGps({
      id: newId,
      data: {
        type: 'gps',
        categoria: 'gps',
        driver_id: defaultDriver?.driver_id || null,
        rut: defaultDriver?.conductor_rut || '',
        patente: (defaultDriver?.vehiculo_patente || '').toUpperCase(),
        asignadoA: (defaultDriver?.conductor_nombre || '').toUpperCase(),
        vehiculo: defaultDriver?.vehiculo_tipo || 'Vehículo de Flota',
        fecha: today,
        fechaInicio: today,
        horaInicio: nowHora,
        horaInicioExacta: `${nowHora}:00`,
        fechaTermino: '',
        horaTermino: '',
        horaTerminoExacta: '',
        estado: 'En ruta',
        local: 'GPS EN RUTA',
        observacion: '',
        vueltas: '0',
        puntos: '0',
        v1: '',
        sg1: '',
        v2: '',
        sg2: '',
        v3: '',
        sg3: '',
        v4: '',
        sg4: '',
        v5: '',
        sg5: '',
        v6: '',
        sg6: '',
        v7: '',
        sg7: '',
      },
    });
  };

  const handleSaveEditingGps = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGps || !supabase) return;
    setSavingGps(true);
    try {
      const d = { ...editingGps.data };
      let vueltasCount = 0;
      let puntosTotal = 0;
      for (let i = 1; i <= 7; i++) {
        const sgStr = String(d[`sg${i}`] ?? '').trim();
        const sgVal = parseInt(sgStr, 10);
        const hasSg = sgStr !== '' && !Number.isNaN(sgVal);
        const hasV = String(d[`v${i}`] ?? '').trim() !== '';
        if (hasSg || hasV) {
          d[`v${i}`] = hasV ? String(d[`v${i}`]).trim().toUpperCase() : 'OK';
          d[`sg${i}`] = hasSg ? String(sgVal) : '0';
          vueltasCount += 1;
          puntosTotal += hasSg ? sgVal : 0;
        } else {
          d[`v${i}`] = '';
          d[`sg${i}`] = '';
        }
      }

      const payload: OpsGpsRecord['data'] = {
        ...d,
        type: 'gps',
        categoria: 'gps',
        patente: (d.patente || '').toUpperCase().trim(),
        asignadoA: (d.asignadoA || '').toUpperCase().trim(),
        fecha: d.fecha || getTodaySantiago(),
        fechaInicio: d.fecha || d.fechaInicio || getTodaySantiago(),
        horaInicio: d.horaInicio || '',
        horaInicioExacta: d.horaInicio ? (d.horaInicio.length === 5 ? `${d.horaInicio}:00` : d.horaInicio) : '',
        horaTermino: d.horaTermino || '',
        horaTerminoExacta: d.horaTermino ? (d.horaTermino.length === 5 ? `${d.horaTermino}:00` : d.horaTermino) : '',
        fechaTermino: d.horaTermino ? d.fechaTermino || d.fecha || getTodaySantiago() : '',
        vueltas: String(vueltasCount),
        puntos: String(puntosTotal),
        sg: d.sg1 || '',
        local: d.local || d.observacion || 'GPS EN RUTA',
        ultimaActualizacionISO: new Date().toISOString(),
      };

      const { error } = await supabase.from('servicios').upsert({ id: editingGps.id, data: payload });
      if (error) {
        notify('Error al guardar registro GPS: ' + error.message);
      } else {
        setGpsRecords((prev) => {
          const exists = prev.some((r) => r.id === editingGps.id);
          const updated: OpsGpsRecord = { id: editingGps.id, data: payload };
          return exists ? prev.map((r) => (r.id === editingGps.id ? updated : r)) : [updated, ...prev];
        });
        setEditingGps(null);
        notify('Registro GPS guardado correctamente.');
      }
    } catch (_) {
      notify('Error de red al guardar el registro GPS.');
    } finally {
      setSavingGps(false);
    }
  };

  const handleDuplicateGps = async (rec: OpsGpsRecord) => {
    if (!supabase) return;
    try {
      const copyId = `gps-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const clonedData: OpsGpsRecord['data'] = {
        ...rec.data,
        type: 'gps',
        categoria: 'gps',
        shift_id: null,
        observacion: rec.data?.observacion ? `${rec.data.observacion} (Copia)` : 'Duplicado desde GPS',
        ultimaActualizacionISO: new Date().toISOString(),
      };
      const { error } = await supabase.from('servicios').upsert({ id: copyId, data: clonedData });
      if (error) {
        notify('Error al duplicar registro: ' + error.message);
      } else {
        const newRec: OpsGpsRecord = { id: copyId, data: clonedData };
        setGpsRecords((prev) => [newRec, ...prev]);
        notify('Registro GPS duplicado. Puedes editar la copia ahora.');
      }
    } catch (_) {
      notify('Error de red al duplicar.');
    }
  };

  const handleDeleteGps = async (rec: OpsGpsRecord) => {
    if (!supabase) return;
    const label = `${rec.data?.patente || 'Sin patente'} — ${rec.data?.asignadoA || 'Conductor'} (${rec.data?.fecha || ''})`;
    if (!window.confirm(`¿Eliminar definitivamente el registro GPS de ${label}?`)) return;
    try {
      const { error } = await supabase.from('servicios').delete().eq('id', rec.id);
      if (error) {
        notify('No se pudo eliminar: ' + error.message);
      } else {
        setGpsRecords((prev) => prev.filter((item) => item.id !== rec.id));
        if (expandedGpsId === rec.id) setExpandedGpsId(null);
        notify('Registro GPS eliminado.');
      }
    } catch (_) {
      notify('Error de red al eliminar.');
    }
  };

  // Re-sincronizar gps-<shift_id> cuando se edita/duplica/elimina una vuelta en shift_vueltas
  const resyncShiftGpsRecord = async (shiftId: string, updatedShiftRows: ShiftVueltaItem[]) => {
    if (!supabase || !shiftId) return;
    try {
      const recordId = `gps-${shiftId}`;
      const { data: existing } = await supabase.from('servicios').select('id, data').eq('id', recordId).maybeSingle();
      if (!existing?.data) return;

      const sorted = [...updatedShiftRows].sort((a, b) => a.numero_vuelta - b.numero_vuelta);
      const vFields: Record<string, string> = {};
      const notas: string[] = [];
      let totalSg = 0;
      for (let i = 1; i <= 7; i++) {
        const item = sorted[i - 1];
        if (item) {
          vFields[`v${i}`] = 'OK';
          vFields[`sg${i}`] = String(item.cantidad_sg);
          totalSg += item.cantidad_sg || 0;
          if (item.observacion) notas.push(`V${item.numero_vuelta}: ${item.observacion}`);
        } else {
          vFields[`v${i}`] = '';
          vFields[`sg${i}`] = '';
        }
      }

      const nextData = {
        ...existing.data,
        ...vFields,
        sg: vFields.sg1 || '',
        vueltas: String(sorted.length),
        puntos: String(totalSg),
        observacion: notas.join(' | ') || existing.data.observacion || '',
        ultimaActualizacionISO: new Date().toISOString(),
      };
      await supabase.from('servicios').upsert({ id: recordId, data: nextData });
      setGpsRecords((prev) => prev.map((r) => (r.id === recordId ? { id: recordId, data: nextData } : r)));
    } catch (_) {}
  };

  // ==================== ACCIONES CRUD: DETALLE VUELTA A VUELTA (shift_vueltas) ====================
  const startEditVuelta = (r: ShiftVueltaItem) => {
    setEditingVueltaId(r.id);
    setEditVueltaNum(String(r.numero_vuelta));
    setEditVueltaSg(String(r.cantidad_sg));
    setEditVueltaObs(r.observacion || '');
  };

  const handleSaveVueltaEdit = async (r: ShiftVueltaItem) => {
    if (!supabase) return;
    const sgVal = parseInt(editVueltaSg, 10);
    const numVal = parseInt(editVueltaNum, 10);
    if (Number.isNaN(sgVal) || sgVal < 0 || Number.isNaN(numVal) || numVal < 1) {
      notify('Ingresa valores numéricos válidos para Vuelta y SG.');
      return;
    }
    setSavingVueltaEdit(true);
    try {
      const { error } = await supabase
        .from('shift_vueltas')
        .update({
          numero_vuelta: numVal,
          cantidad_sg: sgVal,
          observacion: editVueltaObs.trim(),
        })
        .eq('id', r.id);
      if (error) {
        notify('Error al actualizar vuelta: ' + error.message);
      } else {
        const nextRows = rows.map((item) =>
          item.id === r.id ? { ...item, numero_vuelta: numVal, cantidad_sg: sgVal, observacion: editVueltaObs.trim() } : item
        );
        setRows(nextRows);
        setEditingVueltaId(null);
        await resyncShiftGpsRecord(
          r.shift_id,
          nextRows.filter((item) => item.shift_id === r.shift_id)
        );
        notify(`Vuelta #${numVal} actualizada (${sgVal} SG).`);
      }
    } catch (_) {
      notify('Error de red al guardar vuelta.');
    } finally {
      setSavingVueltaEdit(false);
    }
  };

  const handleDuplicateVuelta = async (r: ShiftVueltaItem) => {
    if (!supabase) return;
    try {
      const sameShift = rows.filter((item) => item.shift_id === r.shift_id);
      const nextNum = sameShift.length > 0 ? Math.max(...sameShift.map((v) => v.numero_vuelta)) + 1 : r.numero_vuelta + 1;
      const { data, error } = await supabase
        .from('shift_vueltas')
        .insert({
          shift_id: r.shift_id,
          driver_id: r.driver_id,
          patente: r.patente,
          fecha: r.fecha,
          numero_vuelta: nextNum,
          cantidad_sg: r.cantidad_sg,
          observacion: r.observacion || '',
        })
        .select('*')
        .single();

      if (error || !data) {
        notify('No se pudo duplicar la vuelta.');
      } else {
        const nextRows = [data as ShiftVueltaItem, ...rows];
        setRows(nextRows);
        await resyncShiftGpsRecord(
          r.shift_id,
          nextRows.filter((item) => item.shift_id === r.shift_id)
        );
        notify(`Vuelta duplicada como #${nextNum} (${r.cantidad_sg} SG).`);
      }
    } catch (_) {
      notify('Error de red al duplicar vuelta.');
    }
  };

  const handleDeleteVuelta = async (r: ShiftVueltaItem) => {
    if (!supabase) return;
    if (!window.confirm(`¿Eliminar Vuelta #${r.numero_vuelta} (${r.cantidad_sg} SG) de ${r.patente}?`)) return;
    try {
      const { error } = await supabase.from('shift_vueltas').delete().eq('id', r.id);
      if (error) {
        notify('No se pudo eliminar la vuelta.');
      } else {
        const nextRows = rows.filter((item) => item.id !== r.id);
        setRows(nextRows);
        await resyncShiftGpsRecord(
          r.shift_id,
          nextRows.filter((item) => item.shift_id === r.shift_id)
        );
        notify(`Vuelta #${r.numero_vuelta} eliminada.`);
      }
    } catch (_) {
      notify('Error de red al eliminar vuelta.');
    }
  };

  if (!isOpen) return null;

  const totalVueltas = filteredRows.length;
  const totalSg = filteredRows.reduce((s, r) => s + (r.cantidad_sg || 0), 0);
  const avgSg = totalVueltas > 0 ? (totalSg / totalVueltas).toFixed(1) : '0';

  const handleExportExcel = () => {
    const gpsSheet = filteredGpsRecords.map((rec, idx) => {
      const d = rec.data || {};
      return {
        '#': idx + 1,
        Fecha: d.fecha || '',
        'Hora Inicio': d.horaInicioExacta || d.horaInicio || '',
        'Hora Término': d.horaTerminoExacta || d.horaTermino || '',
        'Duración (min)': d.duracionMinutos ?? '',
        Patente: d.patente || '',
        Conductor: d.asignadoA || '',
        RUT: d.rut || '',
        Estado: d.estado || '',
        Vueltas: d.vueltas || '0',
        'Total SG': d.puntos || '0',
        V1: d.v1 || '',
        SG1: d.sg1 || '',
        V2: d.v2 || '',
        SG2: d.sg2 || '',
        V3: d.v3 || '',
        SG3: d.sg3 || '',
        V4: d.v4 || '',
        SG4: d.sg4 || '',
        V5: d.v5 || '',
        SG5: d.sg5 || '',
        V6: d.v6 || '',
        SG6: d.sg6 || '',
        V7: d.v7 || '',
        SG7: d.sg7 || '',
        Mensajes: Array.isArray(d.mensajes) ? d.mensajes.length : 0,
        Fotos: Array.isArray(d.fotos) ? d.fotos.length : 0,
        SOS: d.tieneSos ? 'SÍ' : 'NO',
        Observación: d.observacion || '',
      };
    });

    const resumenSheet = summaryByDriver.map((d, idx) => ({
      '#': idx + 1,
      Fecha: showAllDates ? 'Todos' : selectedDate,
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
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gpsSheet), 'Registros_GPS');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumenSheet), 'Resumen_por_Chofer');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detalleSheet), 'Detalle_Vueltas');
    XLSX.writeFile(wb, `Registros_GPS_Dasai_${showAllDates ? 'Historial' : selectedDate}.xlsx`);
  };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-5xl max-h-[94dvh] text-slate-100 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-[#5B14E5]/25 via-[#A824C9]/20 to-[#FF4FA3]/20">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#5B14E5] to-[#FF4FA3] flex items-center justify-center text-white shadow">
              <RotateCw className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm sm:text-base text-white">Registros GPS y Vueltas / SG</h2>
              <p className="text-[11px] text-slate-300">
                Categoría GPS (OpsDasai) • Editar, duplicar, eliminar y exportar
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toast interno */}
        {actionToast && (
          <div className="px-4 py-2 bg-[#5B14E5]/30 border-b border-[#A824C9]/50 text-xs text-purple-100 font-semibold flex items-center justify-between">
            <span>{actionToast}</span>
            <button onClick={() => setActionToast(null)} className="text-purple-200 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Barra de Filtros y Acciones */}
        <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/90 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#FF4FA3]" />
              <input
                type="date"
                value={selectedDate}
                disabled={showAllDates}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-white text-xs outline-none disabled:opacity-40"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowAllDates((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                showAllDates
                  ? 'bg-[#A824C9]/30 border-[#FF4FA3] text-pink-200'
                  : 'bg-slate-950 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              {showAllDates ? 'Mostrando todos los días' : 'Ver todos los días'}
            </button>

            <select
              value={filterDriverId}
              onChange={(e) => setFilterDriverId(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-xs outline-none max-w-[190px]"
            >
              <option value="all">Todos los conductores</option>
              {vehicles.map((v) => (
                <option key={v.driver_id} value={v.driver_id}>
                  {v.vehiculo_patente} — {v.conductor_nombre}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Patente, chofer..."
                className="bg-transparent text-white text-xs outline-none w-28 sm:w-36"
              />
            </div>

            <button
              onClick={fetchAllData}
              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg border border-slate-700"
              title="Actualizar"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCreateNewGps}
              className="px-3 py-1.5 bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] hover:opacity-95 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo GPS</span>
            </button>

            <button
              onClick={handleExportExcel}
              disabled={filteredGpsRecords.length === 0 && filteredRows.length === 0}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 border-b border-slate-800/80 bg-slate-950/40">
          <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl">
            <div className="text-[10px] text-slate-400 flex items-center gap-1 mb-0.5">
              <Users className="w-3.5 h-3.5 text-[#FF4FA3]" />
              Registros GPS
            </div>
            <div className="text-lg font-black text-white">{filteredGpsRecords.length}</div>
          </div>

          <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl">
            <div className="text-[10px] text-slate-400 flex items-center gap-1 mb-0.5">
              <RotateCw className="w-3.5 h-3.5 text-purple-400" />
              Total Vueltas
            </div>
            <div className="text-lg font-black text-purple-300">{totalVueltas}</div>
          </div>

          <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl">
            <div className="text-[10px] text-slate-400 flex items-center gap-1 mb-0.5">
              <Package className="w-3.5 h-3.5 text-emerald-400" />
              Total SG
            </div>
            <div className="text-lg font-black text-emerald-400">{totalSg}</div>
          </div>

          <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl">
            <div className="text-[10px] text-slate-400 flex items-center gap-1 mb-0.5">
              <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
              Prom. SG / Vuelta
            </div>
            <div className="text-lg font-black text-amber-300">{avgSg}</div>
          </div>
        </div>

        {/* Selector de Pestañas */}
        <div className="px-4 pt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setViewMode('gps')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              viewMode === 'gps'
                ? 'bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] text-white shadow'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Registros GPS ({filteredGpsRecords.length})
          </button>
          <button
            onClick={() => setViewMode('detalle')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              viewMode === 'detalle' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Vuelta a Vuelta ({filteredRows.length})
          </button>
          <button
            onClick={() => setViewMode('resumen')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              viewMode === 'resumen' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Resumen por Chofer ({summaryByDriver.length})
          </button>
        </div>

        {/* Contenido Principal */}
        <div className="flex-1 overflow-y-auto p-4">
          {loadError ? (
            <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-700/60 text-amber-200 text-xs">{loadError}</div>
          ) : loading ? (
            <div className="text-center py-10 text-xs text-slate-400">Cargando registros de GPS...</div>
          ) : viewMode === 'gps' ? (
            filteredGpsRecords.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500">
                No hay registros en la categoría GPS para {showAllDates ? 'los filtros seleccionados' : `el ${selectedDate}`}.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredGpsRecords.map((rec) => {
                  const d = rec.data || {};
                  const isExpanded = expandedGpsId === rec.id;
                  const fotosCount = Array.isArray(d.fotos) ? d.fotos.length : 0;
                  const msgCount = Array.isArray(d.mensajes) ? d.mensajes.length : 0;
                  const eventosCount = Array.isArray(d.historialEventos) ? d.historialEventos.length : 0;

                  return (
                    <div
                      key={rec.id}
                      className="rounded-xl bg-slate-950/80 border border-slate-800 overflow-hidden transition-colors hover:border-slate-700"
                    >
                      <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-black text-xs bg-[#5B14E5]/25 border border-[#A824C9]/60 px-2 py-0.5 rounded text-purple-100">
                              {d.patente || 'SIN PAT.'}
                            </span>
                            <span className="font-bold text-xs text-white truncate">{d.asignadoA || 'Conductor'}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                d.estado === 'Finalizado'
                                  ? 'bg-slate-800 text-slate-300'
                                  : 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                              }`}
                            >
                              {d.estado || 'En ruta'}
                            </span>
                            {d.tieneSos && (
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-red-600 text-white flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" /> SOS
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-500" />
                              {d.fecha || 'Sin fecha'}
                            </span>
                            <span className="flex items-center gap-1 text-slate-300">
                              <Clock className="w-3 h-3 text-[#FF4FA3]" />
                              Inicio: <strong>{d.horaInicioExacta || d.horaInicio || '--:--'}</strong>
                              {' • '}
                              Término: <strong>{d.horaTerminoExacta || d.horaTermino || 'En curso'}</strong>
                              {d.duracionMinutos ? ` (${d.duracionMinutos} min)` : ''}
                            </span>
                            <span className="text-emerald-400 font-bold">
                              {d.vueltas || '0'} v • {d.puntos || '0'} SG
                            </span>
                            {msgCount > 0 && (
                              <span className="flex items-center gap-0.5 text-indigo-300">
                                <MessageSquare className="w-3 h-3" /> {msgCount}
                              </span>
                            )}
                            {fotosCount > 0 && (
                              <span className="flex items-center gap-0.5 text-pink-300">
                                <Camera className="w-3 h-3" /> {fotosCount}
                              </span>
                            )}
                          </div>

                          {d.observacion && (
                            <p className="text-[11px] text-slate-300 truncate">Nota: {d.observacion}</p>
                          )}
                        </div>

                        {/* Botones: Ver detalle, Editar, Duplicar, Eliminar */}
                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setExpandedGpsId(isExpanded ? null : rec.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1"
                            title="Ver bitácora, fotos y detalle"
                          >
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            <span>Detalle ({eventosCount})</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setEditingGps({ id: rec.id, data: { ...rec.data } })}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-indigo-200 text-[11px] font-semibold flex items-center gap-1"
                            title="Editar registro GPS"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDuplicateGps(rec)}
                            className="px-2.5 py-1.5 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/40 text-purple-200 text-[11px] font-semibold flex items-center gap-1"
                            title="Duplicar registro GPS"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Duplicar</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteGps(rec)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/40 border border-red-500/40 text-red-300 text-[11px] font-semibold flex items-center gap-1"
                            title="Eliminar registro GPS"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Eliminar</span>
                          </button>
                        </div>
                      </div>

                      {/* Panel expandible: V1..V7, Última Ubicación, Fotos, Mensajes y Bitácora */}
                      {isExpanded && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-800/80 bg-slate-900/50 space-y-3 text-xs">
                          {/* Desglose V1..V7 / SG1..SG7 */}
                          <div className="flex flex-wrap gap-1.5">
                            {[1, 2, 3, 4, 5, 6, 7].map((i) => {
                              const v = d[`v${i}`];
                              const sg = d[`sg${i}`];
                              if (!v && !sg) return null;
                              return (
                                <span
                                  key={i}
                                  className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] text-emerald-300"
                                >
                                  V{i}: {v || 'OK'} • <strong>{sg || 0} SG</strong>
                                </span>
                              );
                            })}
                          </div>

                          {/* Última ubicación */}
                          {d.ultimaUbicacion && (
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 text-[11px]">
                              <span className="flex items-center gap-1.5 text-slate-300">
                                <MapPin className="w-3.5 h-3.5 text-[#FF4FA3]" />
                                Última pos: {d.ultimaUbicacion.fecha} {d.ultimaUbicacion.hora} • {d.ultimaUbicacion.velocidad} km/h • Bat {d.ultimaUbicacion.bateria}%
                              </span>
                              <a
                                href={`https://www.google.com/maps?q=${d.ultimaUbicacion.lat},${d.ultimaUbicacion.lng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-purple-300 hover:underline font-semibold"
                              >
                                Abrir en Google Maps
                              </a>
                            </div>
                          )}

                          {/* Fotos */}
                          {Array.isArray(d.fotos) && d.fotos.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-bold text-pink-300">Fotos ({d.fotos.length})</div>
                              <div className="flex flex-wrap gap-2">
                                {d.fotos.map((f, idx) => (
                                  <div key={idx} className="bg-slate-950 border border-slate-800 rounded-lg p-1.5 w-32">
                                    {f.previewBase64 ? (
                                      <img
                                        src={f.previewBase64}
                                        alt={f.nombre}
                                        className="w-full h-20 object-cover rounded mb-1"
                                      />
                                    ) : (
                                      <div className="w-full h-20 bg-slate-900 rounded mb-1 flex items-center justify-center text-slate-600">
                                        <Camera className="w-5 h-5" />
                                      </div>
                                    )}
                                    <div className="text-[10px] text-slate-300 truncate">{f.nombre}</div>
                                    <div className="text-[9px] text-slate-500">
                                      {f.fecha} {f.hora}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Bitácora cronológica */}
                          {Array.isArray(d.historialEventos) && d.historialEventos.length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[11px] font-bold text-purple-300">Bitácora del turno</div>
                              <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                                {[...d.historialEventos].reverse().map((ev, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800/70 rounded-lg px-2.5 py-1.5 text-[11px]"
                                  >
                                    <span className="text-slate-200">{ev.detalle}</span>
                                    <span className="text-slate-500 font-mono shrink-0">
                                      {ev.fecha} {ev.hora}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : viewMode === 'resumen' ? (
            summaryByDriver.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500">
                No hay vueltas registradas para {showAllDates ? 'los filtros seleccionados' : `el ${selectedDate}`}.
              </div>
            ) : (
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
            )
          ) : filteredRows.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-500">
              No hay vueltas registradas para {showAllDates ? 'los filtros seleccionados' : `el ${selectedDate}`}.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredRows.map((r) => {
                const drv = driverMap.get(r.driver_id);
                const isEditingRow = editingVueltaId === r.id;

                return (
                  <div
                    key={r.id}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    {isEditingRow ? (
                      <div className="w-full flex flex-wrap items-center gap-2 text-xs">
                        <label className="flex items-center gap-1 text-slate-400">
                          V#
                          <input
                            type="number"
                            min={1}
                            value={editVueltaNum}
                            onChange={(e) => setEditVueltaNum(e.target.value)}
                            className="w-14 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-bold"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-slate-400">
                          SG
                          <input
                            type="number"
                            min={0}
                            value={editVueltaSg}
                            onChange={(e) => setEditVueltaSg(e.target.value)}
                            className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-emerald-300 font-bold"
                          />
                        </label>
                        <input
                          type="text"
                          value={editVueltaObs}
                          onChange={(e) => setEditVueltaObs(e.target.value)}
                          placeholder="Observación"
                          className="flex-1 min-w-[140px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white"
                        />
                        <button
                          type="button"
                          disabled={savingVueltaEdit}
                          onClick={() => handleSaveVueltaEdit(r)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingVueltaId(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-[11px] bg-indigo-950 text-indigo-300 border border-indigo-800 px-2 py-0.5 rounded">
                              Vuelta #{r.numero_vuelta}
                            </span>
                            <span className="font-mono font-bold text-xs text-white">{r.patente}</span>
                            <span className="text-xs text-slate-300 truncate">{drv?.conductor_nombre || 'Conductor'}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {r.fecha} • {new Date(r.created_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                            {r.observacion ? ` • ${r.observacion}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          <span className="font-black text-sm text-emerald-400 bg-emerald-950/50 border border-emerald-800/60 px-2.5 py-1 rounded-lg">
                            {r.cantidad_sg} SG
                          </span>
                          <button
                            type="button"
                            onClick={() => startEditVuelta(r)}
                            className="p-1.5 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/40"
                            title="Editar vuelta"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateVuelta(r)}
                            className="p-1.5 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 text-purple-200 border border-purple-500/40"
                            title="Duplicar vuelta"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVuelta(r)}
                            className="p-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/40 text-red-300 border border-red-500/40"
                            title="Eliminar vuelta"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ==================== MODAL EDITAR / CREAR REGISTRO GPS ==================== */}
      {editingGps && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3">
          <form
            onSubmit={handleSaveEditingGps}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden text-slate-100"
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <h3 className="font-bold text-sm text-white">Editar Registro GPS (Categoría OpsDasai)</h3>
              <button
                type="button"
                onClick={() => setEditingGps(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Fecha</label>
                  <input
                    type="date"
                    value={editingGps.data.fecha || ''}
                    onChange={(e) => setEditingGps({ ...editingGps, data: { ...editingGps.data, fecha: e.target.value } })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Hora Inicio</label>
                  <input
                    type="time"
                    value={(editingGps.data.horaInicio || '').slice(0, 5)}
                    onChange={(e) => setEditingGps({ ...editingGps, data: { ...editingGps.data, horaInicio: e.target.value } })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Hora Término</label>
                  <input
                    type="time"
                    value={(editingGps.data.horaTermino || '').slice(0, 5)}
                    onChange={(e) => setEditingGps({ ...editingGps, data: { ...editingGps.data, horaTermino: e.target.value } })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Patente</label>
                  <input
                    type="text"
                    value={editingGps.data.patente || ''}
                    onChange={(e) => setEditingGps({ ...editingGps, data: { ...editingGps.data, patente: e.target.value.toUpperCase() } })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono uppercase"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Estado</label>
                  <select
                    value={editingGps.data.estado || 'En ruta'}
                    onChange={(e) => setEditingGps({ ...editingGps, data: { ...editingGps.data, estado: e.target.value } })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                  >
                    <option value="En ruta">En ruta</option>
                    <option value="Cargando">Cargando</option>
                    <option value="En entrega">En entrega</option>
                    <option value="En pausa">En pausa</option>
                    <option value="Incidente">Incidente</option>
                    <option value="Finalizado">Finalizado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Conductor</label>
                  <input
                    type="text"
                    value={editingGps.data.asignadoA || ''}
                    onChange={(e) => setEditingGps({ ...editingGps, data: { ...editingGps.data, asignadoA: e.target.value } })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">RUT</label>
                  <input
                    type="text"
                    value={editingGps.data.rut || ''}
                    onChange={(e) => setEditingGps({ ...editingGps, data: { ...editingGps.data, rut: e.target.value } })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1.5">Vueltas y SG (V1 – V7)</label>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                    <div key={i} className="bg-slate-950 border border-slate-800 rounded-lg p-1.5 text-center">
                      <div className="text-[10px] font-bold text-purple-300 mb-1">SG {i}</div>
                      <input
                        type="number"
                        min={0}
                        value={editingGps.data[`sg${i}`] || ''}
                        onChange={(e) =>
                          setEditingGps({
                            ...editingGps,
                            data: {
                              ...editingGps.data,
                              [`sg${i}`]: e.target.value,
                              [`v${i}`]: e.target.value !== '' ? 'OK' : '',
                            },
                          })
                        }
                        placeholder="—"
                        className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-center text-emerald-300 font-bold text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Local / Observación</label>
                <textarea
                  rows={2}
                  value={editingGps.data.observacion || ''}
                  onChange={(e) =>
                    setEditingGps({
                      ...editingGps,
                      data: { ...editingGps.data, observacion: e.target.value, local: e.target.value || 'GPS EN RUTA' },
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
                  placeholder="Locales atendidos o notas del turno..."
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-800 bg-slate-950 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingGps(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingGps}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#5B14E5] to-[#FF4FA3] hover:opacity-95 disabled:opacity-50 text-white text-xs font-bold shadow"
              >
                {savingGps ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
