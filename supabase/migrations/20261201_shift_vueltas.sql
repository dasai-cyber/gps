-- Tabla de Control de Vueltas y SG por Turno (compatible con GPS y opsdasai)
CREATE TABLE IF NOT EXISTS public.shift_vueltas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
    driver_id UUID NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
    patente TEXT NOT NULL,
    numero_vuelta INTEGER NOT NULL CHECK (numero_vuelta >= 1),
    cantidad_sg INTEGER NOT NULL CHECK (cantidad_sg >= 0),
    observacion TEXT DEFAULT '',
    fecha DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'America/Santiago')::DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shift_vueltas_shift ON public.shift_vueltas(shift_id, numero_vuelta);
CREATE INDEX IF NOT EXISTS idx_shift_vueltas_fecha ON public.shift_vueltas(fecha DESC, driver_id);

ALTER TABLE public.shift_vueltas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir lectura vueltas" ON public.shift_vueltas;
DROP POLICY IF EXISTS "Permitir insertar vueltas" ON public.shift_vueltas;
DROP POLICY IF EXISTS "Permitir actualizar vueltas" ON public.shift_vueltas;
DROP POLICY IF EXISTS "Permitir eliminar vueltas" ON public.shift_vueltas;

CREATE POLICY "Permitir lectura vueltas" ON public.shift_vueltas FOR SELECT USING (true);
CREATE POLICY "Permitir insertar vueltas" ON public.shift_vueltas FOR INSERT WITH CHECK (true);
CREATE POLICY "Permitir actualizar vueltas" ON public.shift_vueltas FOR UPDATE USING (true);
CREATE POLICY "Permitir eliminar vueltas" ON public.shift_vueltas FOR DELETE USING (true);

-- Habilitar Realtime para actualización en vivo en el panel central
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'shift_vueltas'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.shift_vueltas;
    END IF;
END $$;
