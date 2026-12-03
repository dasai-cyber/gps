import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Layers,
  Navigation,
  CheckCircle2,
  MessageSquare,
  RotateCw,
  Camera,
  MapPin,
} from 'lucide-react';

interface DriverMapViewProps {
  lat: number;
  lng: number;
  accuracy: number;
  patente: string;
  vueltasCount: number;
  unreadChatCount?: number;
  onSendSOS: () => void;
  onOpenEstado: () => void;
  onOpenChat: () => void;
  onOpenVueltas: () => void;
  onTriggerPhoto: () => void;
  onSendLocationNow: () => void;
}

export default function DriverMapView({
  lat,
  lng,
  accuracy,
  patente,
  vueltasCount,
  unreadChatCount = 0,
  onSendSOS,
  onOpenEstado,
  onOpenChat,
  onOpenVueltas,
  onTriggerPhoto,
  onSendLocationNow,
}: DriverMapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const [mapStyle, setMapStyle] = useState<'streets' | 'satellite'>('streets');

  // Inicializar mapa Leaflet limpio
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 16,
      zoomControl: false,
      attributionControl: false,
    });

    const streetsLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);
    tileLayerRef.current = streetsLayer;

    const dasaiPinIcon = L.divIcon({
      className: 'driver-live-pin',
      html: `
        <div class="relative flex items-center justify-center">
          <div class="absolute w-12 h-12 rounded-full animate-ping" style="background: rgba(168, 36, 201, 0.28);"></div>
          <div class="relative w-10 h-10 rounded-full rounded-bl-none -rotate-45 border-[3px] border-white shadow-xl flex items-center justify-center" style="background: linear-gradient(135deg, #5B14E5 0%, #A824C9 55%, #FF4FA3 100%);">
            <div class="w-3.5 h-3.5 bg-white rounded-full"></div>
          </div>
        </div>
      `,
      iconSize: [40, 40],
      iconAnchor: [20, 38],
    });

    const circle = L.circle([lat, lng], {
      radius: Math.min(Math.max(accuracy, 10), 150),
      color: '#7C1CE8',
      fillColor: '#A824C9',
      fillOpacity: 0.14,
      weight: 1.5,
    }).addTo(map);

    const marker = L.marker([lat, lng], { icon: dasaiPinIcon }).addTo(map);
    marker.bindTooltip(patente || 'Mi ubicación', {
      direction: 'top',
      offset: [0, -36],
      className: 'font-mono font-bold text-xs',
    });

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    const ro = new ResizeObserver(() => {
      try {
        map.invalidateSize(false);
      } catch (_) {}
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Cambiar capa Calles / Satélite
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const url =
      mapStyle === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

    tileLayerRef.current = L.tileLayer(url, { maxZoom: 19 }).addTo(map);
  }, [mapStyle]);

  // Actualizar posición en vivo
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;

    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    }
    if (circleRef.current) {
      circleRef.current.setLatLng([lat, lng]);
      circleRef.current.setRadius(Math.min(Math.max(accuracy || 15, 10), 150));
    }
    try {
      const sz = map.getSize();
      if (sz.x > 0 && sz.y > 0) {
        map.panTo([lat, lng], { animate: true });
      }
    } catch (_) {}
  }, [lat, lng, accuracy]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    try {
      map.invalidateSize(false);
      map.setView([lat, lng], 16, { animate: true });
    } catch (_) {}
  };

  return (
    <div className="relative flex-1 w-full h-full overflow-hidden bg-slate-200">
      {/* Mapa Leaflet */}
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Tarjeta flotante SOS arriba (estilo WiaTag + acento Dasai) */}
      <div className="absolute top-3 left-3 right-3 z-[500]">
        <button
          type="button"
          onClick={onSendSOS}
          className="w-full bg-white/95 backdrop-blur-md rounded-2xl px-4 py-3 shadow-lg shadow-[#5B14E5]/15 border border-[#EAE0FA] flex items-center gap-3 active:scale-[0.98] transition-transform"
        >
          <span className="w-9 h-9 rounded-full bg-[#EF4444] text-white font-black text-xs flex items-center justify-center shadow-sm shrink-0">
            SOS
          </span>
          <span className="text-sm font-semibold text-[#2B1055]">Enviar señal SOS</span>
        </button>
      </div>

      {/* Botones flotantes derechos: Capas y Centrar */}
      <div className="absolute right-3 top-1/2 -translate-y-1/2 z-[500] flex flex-col gap-2.5">
        <button
          type="button"
          onClick={() => setMapStyle((prev) => (prev === 'streets' ? 'satellite' : 'streets'))}
          className="w-11 h-11 rounded-full bg-white shadow-lg shadow-[#5B14E5]/15 border border-[#EAE0FA] flex items-center justify-center text-[#5B14E5] active:scale-95 transition-transform"
          title="Cambiar vista de mapa"
        >
          <Layers className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={handleRecenter}
          className="w-11 h-11 rounded-full bg-white shadow-lg shadow-[#5B14E5]/15 border border-[#EAE0FA] flex items-center justify-center text-[#E62E8A] active:scale-95 transition-transform"
          title="Centrar en mi ubicación"
        >
          <Navigation className="w-5 h-5 fill-[#FF4FA3]/20" />
        </button>
      </div>

      {/* Barra circular de accesos rápidos flotante sobre el Rastreador (colores del logo Dasai) */}
      <div className="absolute bottom-3 left-0 right-0 z-[500] px-3">
        <div className="flex items-center justify-around gap-2 max-w-md mx-auto">
          <button
            type="button"
            onClick={onOpenEstado}
            className="w-12 h-12 rounded-full bg-gradient-to-br from-[#5B14E5] to-[#7E22CE] text-white shadow-lg shadow-[#5B14E5]/30 border-2 border-white flex items-center justify-center active:scale-95 transition-transform"
            title="Estado"
          >
            <CheckCircle2 className="w-6 h-6" />
          </button>

          <button
            type="button"
            onClick={onOpenChat}
            className="relative w-12 h-12 rounded-full bg-gradient-to-br from-[#9C27B0] to-[#C835B9] text-white shadow-lg shadow-[#A824C9]/30 border-2 border-white flex items-center justify-center active:scale-95 transition-transform"
            title="Mensaje a central"
          >
            <MessageSquare className="w-5 h-5" />
            {unreadChatCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center border border-white animate-bounce">
                {unreadChatCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenVueltas}
            className="relative w-12 h-12 rounded-full bg-gradient-to-br from-[#E62E8A] to-[#FF4FA3] text-white shadow-lg shadow-[#FF4FA3]/35 border-2 border-white flex items-center justify-center active:scale-95 transition-transform"
            title="Vueltas y SG"
          >
            <RotateCw className="w-6 h-6" />
            {vueltasCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#2B1055] text-white text-[10px] font-bold flex items-center justify-center border border-white">
                {vueltasCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onTriggerPhoto}
            className="w-12 h-12 rounded-full bg-[#2B1055] text-white shadow-lg shadow-[#2B1055]/30 border-2 border-white flex items-center justify-center active:scale-95 transition-transform"
            title="Enviar foto"
          >
            <Camera className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onSendLocationNow}
            className="w-12 h-12 rounded-full bg-gradient-to-br from-[#5B14E5] via-[#A824C9] to-[#FF4FA3] text-white shadow-lg shadow-[#A824C9]/35 border-2 border-white flex items-center justify-center active:scale-95 transition-transform"
            title="Enviar ubicación ahora"
          >
            <MapPin className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
