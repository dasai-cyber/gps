'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { FleetLiveVehicle, OperationalState, RouteHistoryData } from '@/types/fleet';

interface FleetMapProps {
  vehicles: FleetLiveVehicle[];
  selectedVehicleId: string | null;
  onSelectVehicle: (driverId: string) => void;
  activeHistory: RouteHistoryData | null;
  onCloseHistory?: () => void;
}

const DRIVER_CUSTOM_STATUS_COLORS: Record<string, { bg: string; border: string; label: string }> = {
  'En ruta': { bg: '#10b981', border: '#059669', label: 'En ruta' },
  Cargando: { bg: '#3b82f6', border: '#2563eb', label: 'Cargando' },
  'En entrega': { bg: '#8b5cf6', border: '#7c3aed', label: 'En entrega' },
  'En pausa': { bg: '#f59e0b', border: '#d97706', label: 'En pausa' },
  Incidente: { bg: '#ef4444', border: '#dc2626', label: 'Incidente' },
};

const STATUS_COLORS: Record<OperationalState, { bg: string; border: string; text: string; label: string }> = {
  en_movimiento: { bg: '#10b981', border: '#059669', text: 'text-emerald-700', label: 'En ruta' },
  detenido: { bg: '#f59e0b', border: '#d97706', text: 'text-amber-700', label: 'Detenido' },
  sin_senal: { bg: '#ef4444', border: '#dc2626', text: 'text-rose-700', label: 'Sin señal (>2m)' },
  fuera_de_turno: { bg: '#64748b', border: '#475569', text: 'text-slate-700', label: 'Fuera de turno' },
};

function formatRelativeTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'hace poco';
    return d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return 'hace poco';
  }
}

export default function FleetMap({
  vehicles,
  selectedVehicleId,
  onSelectVehicle,
  activeHistory,
}: FleetMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});
  const historyLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const autoCenteredOnceRef = useRef<boolean>(false);

  // Inicializar mapa Leaflet
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    // Centrado inicial en Santiago de Chile
    const map = L.map(mapContainerRef.current, {
      center: [-33.4489, -70.6693],
      zoom: 12,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // OpenStreetMap standard tiles (sin necesidad de API key)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    historyLayerGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    // Recalcular tamaño automáticamente al cambiar vista móvil/escritorio o rotar el celular
    const resizeObserver = new ResizeObserver(() => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize();
      }
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Actualizar marcadores de vehículos
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    // Mostrar vehículos con turno activo o el conductor seleccionado (solo si tienen coordenadas GPS reales)
    const vehiclesToDisplay = vehicles.filter(
      (v) =>
        v.tiene_gps_real !== false &&
        Number.isFinite(v.lat) &&
        Number.isFinite(v.lng) &&
        (v.shift_activo || v.estado_operativo !== 'fuera_de_turno' || v.driver_id === selectedVehicleId)
    );

    vehiclesToDisplay.forEach((vehicle) => {
      const isSelected = vehicle.driver_id === selectedVehicleId;
      const baseStatusConfig = STATUS_COLORS[vehicle.estado_operativo] || STATUS_COLORS.fuera_de_turno;
      const customDriverStatus =
        vehicle.shift_activo && vehicle.estado_chofer
          ? DRIVER_CUSTOM_STATUS_COLORS[vehicle.estado_chofer] || {
              bg: '#8b5cf6',
              border: '#7c3aed',
              label: vehicle.estado_chofer,
            }
          : null;
      const statusConfig = customDriverStatus
        ? { ...baseStatusConfig, ...customDriverStatus }
        : baseStatusConfig;
      const heading = vehicle.heading || 0;
      const isMoving = vehicle.estado_operativo === 'en_movimiento';

      // HTML estilizado para el marcador con indicador de dirección
      const markerHtml = `
        <div class="relative flex flex-col items-center cursor-pointer transition-transform duration-300 ${isSelected ? 'scale-110 z-50' : 'hover:scale-105'}">
          ${isMoving ? `<div class="absolute -inset-1 rounded-full animate-ping opacity-50" style="background-color: ${statusConfig.bg}"></div>` : ''}
          <div class="relative flex items-center justify-center w-10 h-10 rounded-full shadow-lg border-2" 
               style="background-color: ${statusConfig.bg}; border-color: ${isSelected ? '#ffffff' : statusConfig.border}; box-shadow: 0 4px 12px rgba(0,0,0,0.3);">
            <svg class="w-5 h-5 text-white transform transition-transform duration-300" style="transform: rotate(${heading}deg);" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 19V5m0 0l-5 5m5-5l5 5"></path>
            </svg>
          </div>
          <div class="mt-1 px-1.5 py-0.5 rounded shadow text-[10px] font-bold tracking-tight bg-slate-900/90 text-white border border-slate-700 whitespace-nowrap">
            ${vehicle.vehiculo_patente || 'Sin Patente'}
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        className: 'custom-fleet-marker',
        html: markerHtml,
        iconSize: [42, 60],
        iconAnchor: [21, 30],
        popupAnchor: [0, -32],
      });

      const popupContent = `
        <div class="p-1 min-w-[220px] font-sans text-slate-800">
          <div class="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
            <div>
              <div class="font-bold text-sm text-slate-900">${vehicle.vehiculo_patente || 'Sin Patente Asignada'}</div>
              <div class="text-xs text-slate-500">${vehicle.vehiculo_tipo || 'Vehículo de Flota'}</div>
            </div>
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold text-white" style="background-color: ${statusConfig.bg}">
              ${statusConfig.label}
            </span>
          </div>

          <div class="space-y-1.5 text-xs">
            <div class="flex justify-between">
              <span class="text-slate-500">Conductor:</span>
              <span class="font-medium text-slate-700">${vehicle.conductor_nombre || 'N/A'}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">RUT:</span>
              <span class="font-mono text-slate-600">${vehicle.conductor_rut || 'N/A'}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Velocidad:</span>
              <span class="font-bold text-slate-900">${(vehicle.speed ?? 0).toFixed(0)} km/h</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Batería:</span>
              <span class="font-medium ${(vehicle.battery ?? 100) < 20 ? 'text-red-600 font-bold' : 'text-slate-700'}">${vehicle.battery ?? 100}%</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Vueltas hoy:</span>
              <span class="font-bold text-indigo-700">${vehicle.vueltas_hoy || 0} vueltas • ${vehicle.sg_hoy || 0} SG</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">Último reporte:</span>
              <span class="text-slate-600">${formatRelativeTime(vehicle.ultima_ubicacion)}</span>
            </div>
          </div>
        </div>
      `;

      if (markersRef.current[vehicle.driver_id]) {
        // Actualizar marcador existente
        const existingMarker = markersRef.current[vehicle.driver_id];
        existingMarker.setLatLng([vehicle.lat, vehicle.lng]);
        existingMarker.setIcon(customIcon);
        existingMarker.setPopupContent(popupContent);
      } else {
        // Crear nuevo marcador
        const marker = L.marker([vehicle.lat, vehicle.lng], { icon: customIcon })
          .addTo(map)
          .bindPopup(popupContent);

        marker.on('click', () => {
          onSelectVehicle(vehicle.driver_id);
        });

        markersRef.current[vehicle.driver_id] = marker;
      }
    });

    // Limpiar marcadores que ya no deben mostrarse
    const displayDriverIds = new Set(vehiclesToDisplay.map((v) => v.driver_id));
    Object.keys(markersRef.current).forEach((driverId) => {
      if (!displayDriverIds.has(driverId)) {
        markersRef.current[driverId].remove();
        delete markersRef.current[driverId];
      }
    });
    // Centrar automáticamente al primer vehículo activo con GPS real al abrir el mapa
    if (!autoCenteredOnceRef.current && !selectedVehicleId) {
      const firstActiveReal = vehiclesToDisplay.find((v) => v.shift_activo && v.tiene_gps_real !== false);
      if (firstActiveReal) {
        autoCenteredOnceRef.current = true;
        try {
          const sz = map.getSize();
          if (sz.x > 0 && sz.y > 0) {
            map.setView([firstActiveReal.lat, firstActiveReal.lng], 15, { animate: true });
          }
        } catch (_) {}
      }
    }
  }, [vehicles, selectedVehicleId, onSelectVehicle]);

  // Centrar cuando cambia la selección (seguro ante cambios de tamaño móvil)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedVehicleId) return;

    const targetVehicle = vehicles.find((v) => v.driver_id === selectedVehicleId);
    if (
      !targetVehicle ||
      targetVehicle.tiene_gps_real === false ||
      !Number.isFinite(targetVehicle.lat) ||
      !Number.isFinite(targetVehicle.lng)
    ) {
      return;
    }

    const frameId = requestAnimationFrame(() => {
      try {
        map.invalidateSize(false);
        const size = map.getSize();
        if (size.x > 0 && size.y > 0) {
          map.setView([targetVehicle.lat, targetVehicle.lng], Math.max(map.getZoom(), 15), {
            animate: true,
          });
        }
        const targetMarker = markersRef.current[selectedVehicleId];
        if (targetMarker) {
          targetMarker.openPopup();
        }
      } catch (err) {
        console.warn('No se pudo centrar el mapa en el vehículo:', err);
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [selectedVehicleId, vehicles]);

  // Dibujar Historial de Ruta (Polyline + Paradas)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const historyGroup = historyLayerGroupRef.current;
    if (!map || !historyGroup) return;

    historyGroup.clearLayers();

    if (!activeHistory || activeHistory.puntos.length === 0) return;

    const latLngs = activeHistory.puntos.map((p) => [p.lat, p.lng] as [number, number]);

    // Trazado de ruta
    const polyline = L.polyline(latLngs, {
      color: '#3b82f6',
      weight: 5,
      opacity: 0.85,
      lineCap: 'round',
      lineJoin: 'round',
    });
    historyGroup.addLayer(polyline);

    // Marcador de Inicio
    const startPoint = activeHistory.puntos[0];
    const startIcon = L.divIcon({
      className: 'route-start-marker',
      html: `
        <div class="flex items-center justify-center w-7 h-7 bg-emerald-600 text-white rounded-full font-bold text-xs shadow-md border-2 border-white">
          A
        </div>
      `,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    const startMarker = L.marker([startPoint.lat, startPoint.lng], { icon: startIcon })
      .bindPopup(`<b>Inicio de turno</b><br>${new Date(startPoint.recorded_at).toLocaleTimeString('es-CL')}`);
    historyGroup.addLayer(startMarker);

    // Marcador de Fin / Posición actual
    const endPoint = activeHistory.puntos[activeHistory.puntos.length - 1];
    const endIcon = L.divIcon({
      className: 'route-end-marker',
      html: `
        <div class="flex items-center justify-center w-7 h-7 bg-blue-600 text-white rounded-full font-bold text-xs shadow-md border-2 border-white">
          B
        </div>
      `,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    const endMarker = L.marker([endPoint.lat, endPoint.lng], { icon: endIcon })
      .bindPopup(`<b>Punto final</b><br>${new Date(endPoint.recorded_at).toLocaleTimeString('es-CL')}`);
    historyGroup.addLayer(endMarker);

    // Marcadores de Paradas
    activeHistory.paradas.forEach((parada, idx) => {
      const stopIcon = L.divIcon({
        className: 'route-stop-marker',
        html: `
          <div class="flex items-center justify-center w-6 h-6 bg-amber-500 text-white rounded-full font-bold text-[11px] shadow border-2 border-white">
            ${idx + 1}
          </div>
        `,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      const stopMarker = L.marker([parada.lat, parada.lng], { icon: stopIcon })
        .bindPopup(`
          <div class="text-xs">
            <b>Parada #${idx + 1}</b><br>
            <span>Duración: ${parada.duracion_minutos} min</span><br>
            <span class="text-slate-500">${parada.direccion_aproximada || 'Detenido'}</span>
          </div>
        `);
      historyGroup.addLayer(stopMarker);
    });

    // Ajustar vista para abarcar todo el trazado
    map.fitBounds(polyline.getBounds(), { padding: [50, 50] });
  }, [activeHistory]);

  return (
    <div className="relative w-full h-full" style={{ width: '100%', height: '100%' }}>
      <div ref={mapContainerRef} className="w-full h-full z-0" style={{ width: '100%', height: '100%' }} />
    </div>
  );
}
