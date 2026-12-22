BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE lecturas_kilometraje
    ADD COLUMN IF NOT EXISTS kilometraje_anterior numeric,
    ADD COLUMN IF NOT EXISTS motivo_ajuste varchar(100),
    ADD COLUMN IF NOT EXISTS observaciones text,
    ADD COLUMN IF NOT EXISTS evidencia_ajuste text,
    ADD COLUMN IF NOT EXISTS correcciones_check_in jsonb,
    ADD COLUMN IF NOT EXISTS lectura_previa_id integer REFERENCES lecturas_kilometraje(id);
CREATE INDEX IF NOT EXISTS lecturas_vehiculo_recientes ON lecturas_kilometraje (vehiculo_id, id DESC);
COMMIT;
