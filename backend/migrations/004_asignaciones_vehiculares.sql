CREATE TABLE asignaciones_vehiculares (
    conductor_id integer PRIMARY KEY REFERENCES usuario(id) ON DELETE CASCADE,
    vehiculo_id integer NOT NULL UNIQUE REFERENCES vehiculo(id) ON DELETE CASCADE,
    asignado_por integer REFERENCES usuario(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
