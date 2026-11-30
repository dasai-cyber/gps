#!/usr/bin/env node

/**
 * ==============================================================================
 * SIMULADOR DE TELEMETRÍA GPS DE FLOTA EN TIEMPO REAL
 * Transmite posiciones, rumbo, velocidad y batería a Supabase en vivo.
 * ==============================================================================
 */

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

// Cargar variables de entorno desde web/.env.local
const envLocalPath = path.join(__dirname, '..', 'web', '.env.local');
let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
let supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (fs.existsSync(envLocalPath)) {
  const content = fs.readFileSync(envLocalPath, 'utf8');
  content.split('\n').forEach((line) => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      const val = match[2].trim().replace(/^['"](.*)['"]$/, '$1');
      if (key === 'NEXT_PUBLIC_SUPABASE_URL') supabaseUrl = val;
      if (key === 'NEXT_PUBLIC_SUPABASE_ANON_KEY' || key === 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY') {
        if (!supabaseKey) supabaseKey = val;
      }
    }
  });
}

const supabase = createClient(supabaseUrl, supabaseKey);

console.log('='.repeat(70));
console.log('🚛 SIMULADOR DE TELEMETRÍA GPS DE FLOTA • EN VIVO');
console.log('='.repeat(70));
console.log(`Supabase Conectado: ${supabaseUrl}`);
console.log('Transmitiendo datos en tiempo real hacia tu base de datos...');
console.log('Presione Ctrl + C para detener.');
console.log('-'.repeat(70));

let activeShifts = [];

async function setupShifts() {
  // Obtener o crear turnos activos para los conductores de prueba
  const { data: drivers } = await supabase.from('drivers').select('id, nombre, rut');
  const { data: vehicles } = await supabase.from('vehicles').select('id, patente');

  if (!drivers || drivers.length === 0 || !vehicles || vehicles.length === 0) {
    console.error('No se encontraron conductores o vehículos en la base de datos.');
    process.exit(1);
  }

  for (let i = 0; i < drivers.length; i++) {
    const driver = drivers[i];
    const vehicle = vehicles[i % vehicles.length];

    // Buscar si ya tiene turno activo
    let { data: shift } = await supabase
      .from('shifts')
      .select('id')
      .eq('driver_id', driver.id)
      .is('fin', null)
      .maybeSingle();

    if (!shift) {
      const { data: newShift } = await supabase
        .from('shifts')
        .insert({
          driver_id: driver.id,
          vehicle_id: vehicle.id,
          inicio: new Date().toISOString(),
        })
        .select('id')
        .single();
      shift = newShift;
    }

    activeShifts.push({
      shift_id: shift.id,
      driver_id: driver.id,
      driver_name: driver.nombre,
      patente: vehicle.patente,
      lat: -33.4560 - i * 0.03,
      lng: -70.6650 - i * 0.02,
      speed: i === 0 ? 54.0 : 0.0,
      heading: i === 0 ? 180 : 90,
      battery: 88 - i * 10,
      state: i === 0 ? 'en_movimiento' : 'detenido',
    });
  }

  console.log(`✅ Configurados ${activeShifts.length} turnos activos para simulación.`);
}

let tick = 0;

async function sendTelemetry() {
  tick++;
  console.log(`\n📡 [Transmisión #${tick} - ${new Date().toLocaleTimeString('es-CL')}]`);

  for (const v of activeShifts) {
    if (v.state === 'en_movimiento') {
      v.speed = Math.max(30, Math.min(85, v.speed + (Math.random() - 0.5) * 6));
      v.heading = (v.heading + (Math.random() - 0.5) * 4 + 360) % 360;

      const distDeg = (v.speed / 3600 / 111) * 3;
      const rad = (v.heading * Math.PI) / 180;
      v.lat += Math.cos(rad) * distDeg;
      v.lng += Math.sin(rad) * distDeg;

      if (Math.random() > 0.8) v.battery = Math.max(12, v.battery - 1);
    }

    const payload = {
      shift_id: v.shift_id,
      lat: Number(v.lat.toFixed(6)),
      lng: Number(v.lng.toFixed(6)),
      speed: Number(v.speed.toFixed(1)),
      heading: Math.round(v.heading),
      accuracy: Number((4 + Math.random() * 4).toFixed(1)),
      battery: v.battery,
      is_charging: false,
      recorded_at: new Date().toISOString(),
    };

    const { error } = await supabase.from('locations').insert(payload);

    if (error) {
      console.error(`  ❌ Error (${v.patente}):`, error.message);
    } else {
      console.log(
        `  📍 ${v.patente} (${v.driver_name}): ` +
        `[${payload.lat}, ${payload.lng}] | ` +
        `Vel: ${payload.speed} km/h | Rumbo: ${payload.heading}° | Bat: ${payload.battery}%`
      );
    }
  }
}

async function main() {
  await setupShifts();
  setInterval(sendTelemetry, 3000);
  sendTelemetry();
}

main().catch(console.error);
