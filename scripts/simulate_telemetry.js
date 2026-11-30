#!/usr/bin/env node

/**
 * ==============================================================================
 * SIMULADOR DE TELEMETRÍA GPS DE FLOTA EN TIEMPO REAL
 * Genera transmisiones de posición, velocidad, rumbo y estado de batería
 * simulando desplazamientos reales por autopistas de Santiago de Chile.
 * ==============================================================================
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

// Cargar variables de entorno desde web/.env.local si existen
const envLocalPath = path.join(__dirname, '..', 'web', '.env.local');
let supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
let supabaseKey = process.env.SUPABASE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (fs.existsSync(envLocalPath)) {
  const content = fs.readFileSync(envLocalPath, 'utf8');
  content.split('\n').forEach((line) => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      const val = match[2].trim().replace(/^['"](.*)['"]$/, '$1');
      if (key === 'NEXT_PUBLIC_SUPABASE_URL' && !supabaseUrl) supabaseUrl = val;
      if (key === 'NEXT_PUBLIC_SUPABASE_ANON_KEY' && !supabaseKey) supabaseKey = val;
    }
  });
}

const isSupabaseReady = supabaseUrl && supabaseKey && !supabaseUrl.includes('tu-proyecto');
const supabase = isSupabaseReady ? createClient(supabaseUrl, supabaseKey) : null;

console.log('='.repeat(70));
console.log('🚛 SIMULADOR DE TELEMETRÍA GPS DE FLOTA (CHILE)');
console.log('='.repeat(70));
console.log(`Estado Supabase: ${isSupabaseReady ? `CONECTADO (${supabaseUrl})` : 'MODO LOCAL / STANDALONE'}`);
console.log('Presione Ctrl + C para detener la simulación.');
console.log('-'.repeat(70));

// Flota simulada con rutas de Santiago
const SIMULATED_VEHICLES = [
  {
    patente: 'CJPL-42',
    shift_id: 's1111111-1111-1111-1111-111111111111',
    driver_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    conductor: 'Juan Carlos Pérez',
    tipo: 'Furgón Mercedes Sprinter',
    lat: -33.4560,
    lng: -70.6650,
    speed: 55.0,
    heading: 180,
    battery: 78,
    state: 'en_movimiento',
  },
  {
    patente: 'GKRT-89',
    shift_id: 's2222222-2222-2222-2222-222222222222',
    driver_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    conductor: 'Rodrigo Andrés Morales',
    tipo: 'Camión 3/4 Hyundai HD78',
    lat: -33.3610,
    lng: -70.7300,
    speed: 0.0,
    heading: 90,
    battery: 92,
    state: 'detenido',
  },
  {
    patente: 'RHVY-90',
    shift_id: 's5555555-5555-5555-5555-555555555555',
    driver_id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
    conductor: 'Mauricio Fuentes Castro',
    tipo: 'Furgón Maxus eDeliver',
    lat: -33.4150,
    lng: -70.5850,
    speed: 48.0,
    heading: 260,
    battery: 65,
    state: 'en_movimiento',
  },
];

let cycle = 0;

async function runTelemetryTick() {
  cycle++;
  const timestamp = new Date().toISOString();
  console.log(`\n⏱️ [Ciclo #${cycle} - ${new Date().toLocaleTimeString('es-CL')}]`);

  for (const v of SIMULATED_VEHICLES) {
    if (v.state === 'en_movimiento') {
      // Variar velocidad y rumbo suavemente
      v.speed = Math.max(25, Math.min(85, v.speed + (Math.random() - 0.5) * 6));
      v.heading = (v.heading + (Math.random() - 0.5) * 5 + 360) % 360;

      // Calcular avance geográfico (aprox. 3 segundos a velocidad km/h)
      const distDeg = (v.speed / 3600 / 111) * 3;
      const rad = (v.heading * Math.PI) / 180;
      v.lat += Math.cos(rad) * distDeg;
      v.lng += Math.sin(rad) * distDeg;

      // Descarga gradual de batería
      if (Math.random() > 0.8) v.battery = Math.max(10, v.battery - 1);
    }

    const payload = {
      shift_id: v.shift_id,
      lat: Number(v.lat.toFixed(6)),
      lng: Number(v.lng.toFixed(6)),
      speed: Number(v.speed.toFixed(1)),
      heading: Math.round(v.heading),
      accuracy: Number((5 + Math.random() * 4).toFixed(1)),
      battery: v.battery,
      recorded_at: timestamp,
    };

    console.log(
      `  📍 ${v.patente} (${v.conductor}): ${payload.lat}, ${payload.lng} | ` +
      `Vel: ${payload.speed} km/h | Rumbo: ${payload.heading}° | Bat: ${payload.battery}% | ` +
      `Estado: ${v.state}`
    );

    // Si Supabase está configurado, enviar a la base de datos
    if (supabase) {
      try {
        const { error } = await supabase.from('locations').insert(payload);
        if (error) console.error(`    ❌ Error Supabase (${v.patente}):`, error.message);
      } catch (err) {
        console.error(`    ❌ Excepción al enviar:`, err.message);
      }
    }
  }
}

// Ejecutar cada 3 segundos
const INTERVAL_MS = 3000;
setInterval(runTelemetryTick, INTERVAL_MS);
runTelemetryTick();
