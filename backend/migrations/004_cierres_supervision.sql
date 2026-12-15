BEGIN;
ALTER TABLE trayectos
    ADD COLUMN cerrado_por integer REFERENCES usuario(id),
    ADD COLUMN motivo_cierre text;
ALTER TABLE inspecciones_vehiculares
    ADD COLUMN cerrado_por integer REFERENCES usuario(id),
    ADD COLUMN cerrado_en timestamptz,
    ADD COLUMN motivo_cierre text;
ALTER TABLE accidentes_trayectos
    ADD COLUMN cerrado_por integer REFERENCES usuario(id),
    ADD COLUMN cerrado_en timestamptz,
    ADD COLUMN motivo_cierre text;
COMMIT;
