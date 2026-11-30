'use client';

import dynamic from 'next/dynamic';
import { FleetLiveVehicle, RouteHistoryData } from '@/types/fleet';

interface FleetMapProps {
  vehicles: FleetLiveVehicle[];
  selectedVehicleId: string | null;
  onSelectVehicle: (driverId: string) => void;
  activeHistory: RouteHistoryData | null;
  onCloseHistory?: () => void;
}

const DynamicMap = dynamic(() => import('./FleetMap'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-col items-center justify-center w-full h-full bg-slate-900/10 text-slate-500 animate-pulse">
      <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-3"></div>
      <span className="text-sm font-medium">Cargando mapa cartográfico de Chile...</span>
    </div>
  ),
});

export default function FleetMapDynamic(props: FleetMapProps) {
  return <DynamicMap {...props} />;
}
