-- Faz 2: Health Connect kaynak türleri (body_composition & menstrual_cycles)

ALTER TABLE public.body_composition
  DROP CONSTRAINT IF EXISTS body_composition_source_check;

ALTER TABLE public.body_composition
  ADD CONSTRAINT body_composition_source_check
  CHECK (source IN ('screenshot_ai', 'manual', 'health_connect'));

ALTER TABLE public.menstrual_cycles
  DROP CONSTRAINT IF EXISTS menstrual_cycles_source_check;

ALTER TABLE public.menstrual_cycles
  ADD CONSTRAINT menstrual_cycles_source_check
  CHECK (source IN ('manual', 'garmin', 'health_connect'));
