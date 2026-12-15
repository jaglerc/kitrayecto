import { Router } from "express";
import { pool } from "../../database/database.js";
import { AuthMiddleware } from "../../middleware/authmiddleware.js";
import { RoleMiddleware } from "../../middleware/rolemiddleware.js";

const router = Router();
const today = "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')::date";
const eligibleVehicle = `v.estado = TRUE AND EXISTS (
    SELECT 1 FROM seguros_vehiculos s
    JOIN documentos_seguros ds ON ds.seguro_id = s.id
    WHERE s.carro_id = v.id AND s.fecha_expiracion_poliza >= CURRENT_DATE
)`;
const shiftOpen = `i.cerrado_por IS NULL AND NOT EXISTS (
    SELECT 1 FROM inspecciones_vehiculares o
    WHERE o.conductor_id = i.conductor_id AND o.vehiculo_id = i.vehiculo_id
      AND o.tipo_operacion::text = 'Check_out' AND o.created_at > i.created_at
)`;
const noTrip = `NOT EXISTS (SELECT 1 FROM trayectos t
    WHERE t.conductor_id = i.conductor_id AND t.estado::text = 'En curso')`;
const vehicleColumns = 'v.id, v.placa AS plate, LOWER(v.tipo_vehiculo::text) AS type';

router.get("/assigned-vehicle", AuthMiddleware, RoleMiddleware("Conductor"), async (_req, res) => {
    const result = await pool.query(
        `SELECT ${vehicleColumns}
         FROM asignaciones_vehiculares a JOIN vehiculo v ON v.id = a.vehiculo_id
         WHERE a.conductor_id = $1 AND ${eligibleVehicle}`,
        [res.locals.user.id]
    );
    res.json(result.rows[0] ?? null);
});

router.use(AuthMiddleware, RoleMiddleware("Supervisor", "Administrador"));

router.get("/", async (_req, res) => {
    const drivers = await pool.query(`
            WITH events AS (
                SELECT i.conductor_id, i.id, i.created_at AS occurred_at, i.tipo_operacion::text AS kind,
                       i.estado::text AS status, v.placa AS plate,
                       (i.tipo_operacion::text = 'Check_in' AND ${shiftOpen} AND ${noTrip}) AS closable,
                       NULL::text AS reason, NULL::integer AS closed_by
                FROM inspecciones_vehiculares i JOIN vehiculo v ON v.id = i.vehiculo_id
                WHERE i.created_at::date = ${today}
                UNION ALL
                SELECT i.conductor_id, i.id, i.cerrado_en, 'Shift_closed', 'Cerrada por supervisión', v.placa,
                       FALSE, i.motivo_cierre, i.cerrado_por
                FROM inspecciones_vehiculares i JOIN vehiculo v ON v.id = i.vehiculo_id
                WHERE i.cerrado_en::date = ${today}
                UNION ALL
                SELECT t.conductor_id, t.id, t.fecha_inicio, 'Trip_start', t.estado::text, v.placa,
                       t.estado::text = 'En curso', NULL, NULL
                FROM trayectos t JOIN vehiculo v ON v.id = t.vehiculo_id
                WHERE t.fecha_inicio::date = ${today} OR t.estado::text = 'En curso' OR t.fecha_fin::date = ${today}
                UNION ALL
                SELECT t.conductor_id, t.id, t.fecha_fin, 'Trip_end', CASE WHEN t.cerrado_por IS NULL THEN t.estado::text ELSE 'Cerrado por supervisión' END,
                       v.placa, FALSE, t.motivo_cierre, t.cerrado_por
                FROM trayectos t JOIN vehiculo v ON v.id = t.vehiculo_id
                WHERE t.fecha_fin::date = ${today}
                UNION ALL
                SELECT t.conductor_id, a.id, COALESCE(a.cerrado_en, a.created_at), 'Accident_report',
                       CASE WHEN a.cerrado_por IS NOT NULL THEN 'Formulario cerrado por supervisión'
                            WHEN a.formulario_completado THEN 'Formulario completado' ELSE 'Formulario pendiente' END,
                       v.placa, NOT a.formulario_completado AND a.cerrado_por IS NULL, a.motivo_cierre, a.cerrado_por
                FROM accidentes_trayectos a
                JOIN trayectos t ON t.id = a.trayecto_id
                JOIN vehiculo v ON v.id = t.vehiculo_id
                WHERE (NOT a.formulario_completado AND a.cerrado_por IS NULL)
                   OR a.created_at::date = ${today} OR a.cerrado_en::date = ${today}
            ), timelines AS (
                SELECT conductor_id, json_agg(json_build_object(
                    'id', id, 'at', occurred_at, 'kind', kind, 'status', status, 'plate', plate, 'closable', closable, 'reason', reason, 'closedBy',
                    (SELECT CONCAT_WS(' ', actor.nombre, actor.apellido) FROM usuario actor WHERE actor.id = events.closed_by)
                ) ORDER BY occurred_at, kind, id) AS events
                FROM events GROUP BY conductor_id
            )
            SELECT u.id, CONCAT_WS(' ', u.nombre, u.segundo_nombre, u.apellido) AS name,
                   COALESCE(t.events, '[]'::json) AS events
            FROM usuario u
            LEFT JOIN timelines t ON t.conductor_id = u.id
            WHERE (u.role::text = 'Conductor' AND u.estado = TRUE) OR t.events IS NOT NULL
            ORDER BY name, u.id
    `);
    res.json({ drivers: drivers.rows });
});

const closeQueries = {
    Trip_start: `UPDATE trayectos SET estado = 'Finalizado', fecha_fin = CURRENT_TIMESTAMP,
                     cerrado_por = $3, motivo_cierre = $4
                 WHERE id = $1 AND conductor_id = $2 AND estado::text = 'En curso'`,
    Accident_report: `UPDATE accidentes_trayectos a
                      SET cerrado_por = $3, cerrado_en = CURRENT_TIMESTAMP, motivo_cierre = $4
                      FROM trayectos t
                      WHERE a.id = $1 AND t.conductor_id = $2 AND a.trayecto_id = t.id
                        AND NOT a.formulario_completado AND a.cerrado_por IS NULL`,
    Check_in: `UPDATE inspecciones_vehiculares i
               SET cerrado_por = $3, cerrado_en = CURRENT_TIMESTAMP, motivo_cierre = $4
               WHERE i.id = $1 AND i.conductor_id = $2 AND i.tipo_operacion::text = 'Check_in'
                 AND i.created_at::date = ${today} AND ${shiftOpen} AND ${noTrip}`,
};

router.post("/:driverId/actions/:actionId/close", async (req, res) => {
    const driverId = Number(req.params.driverId);
    const actionId = Number(req.params.actionId);
    const { kind, reason }: { kind?: unknown; reason?: unknown } = req.body ?? {};
    if (!Number.isSafeInteger(driverId) || driverId <= 0 || !Number.isSafeInteger(actionId) || actionId <= 0 ||
        (kind !== "Trip_start" && kind !== "Accident_report" && kind !== "Check_in") ||
        typeof reason !== "string" || !reason.trim() || reason.trim().length > 300) {
        res.status(400).json({ message: "Selecciona una acción válida e indica un motivo de hasta 300 caracteres" });
        return;
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock($1)", [driverId]);
        const result = await client.query(closeQueries[kind], [actionId, driverId, res.locals.user.id, reason.trim()]);
        await client.query("COMMIT");
        if (!result.rowCount) {
            res.status(409).json({ message: "La acción ya no está abierta o tiene un viaje en curso" });
            return;
        }
        res.sendStatus(204);
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
});

router.get("/assignments", async (_req, res) => {
    const [drivers, vehicles] = await Promise.all([
        pool.query(`
            SELECT u.id, (u.estado AND u.role::text = 'Conductor') AS active,
                   CONCAT_WS(' ', u.nombre, u.segundo_nombre, u.apellido) AS name,
                   a.vehiculo_id AS "assignedVehicleId", v.placa AS "assignedPlate"
            FROM usuario u
            LEFT JOIN asignaciones_vehiculares a ON a.conductor_id = u.id
            LEFT JOIN vehiculo v ON v.id = a.vehiculo_id
            WHERE (u.role::text = 'Conductor' AND u.estado = TRUE) OR a.conductor_id IS NOT NULL
            ORDER BY name, u.id
        `),
        pool.query(`SELECT ${vehicleColumns}, a.conductor_id AS "assignedDriverId"
                    FROM vehiculo v LEFT JOIN asignaciones_vehiculares a ON a.vehiculo_id = v.id
                    WHERE ${eligibleVehicle} ORDER BY v.placa`),
    ]);
    res.json({ drivers: drivers.rows, vehicles: vehicles.rows });
});

router.put("/:driverId/assignment", async (req, res) => {
    const driverId = Number(req.params.driverId);
    const vehicleId: unknown = req.body?.vehicleId;
    if (!Number.isSafeInteger(driverId) || driverId <= 0 ||
        (vehicleId !== null && (typeof vehicleId !== "number" || !Number.isSafeInteger(vehicleId) || vehicleId <= 0))) {
        res.status(400).json({ message: "Selecciona un conductor y un vehículo válidos" });
        return;
    }

    const client = await pool.connect();
    let committed = false;
    try {
        await client.query("BEGIN");
        await client.query("LOCK TABLE asignaciones_vehiculares IN SHARE ROW EXCLUSIVE MODE");
        const driver = await client.query(
            "SELECT id FROM usuario WHERE id = $1 AND ($2::integer IS NULL OR (role::text = 'Conductor' AND estado = TRUE)) FOR UPDATE",
            [driverId, vehicleId]
        );
        if (!driver.rowCount) {
            res.status(404).json({ message: "El conductor no está activo" });
            return;
        }

        const assignment = await client.query<{ vehiculo_id: number }>(
            "SELECT vehiculo_id FROM asignaciones_vehiculares WHERE conductor_id = $1", [driverId]
        );
        if ((assignment.rows[0]?.vehiculo_id ?? null) === vehicleId) {
            res.sendStatus(204);
            return;
        }

        const busy = await client.query(`
            SELECT 1 FROM trayectos
            WHERE (conductor_id = $1 OR vehiculo_id = $2) AND estado::text = 'En curso'
            UNION ALL
            SELECT 1 FROM inspecciones_vehiculares i
            WHERE (i.conductor_id = $1 OR i.vehiculo_id = $2)
              AND i.tipo_operacion::text = 'Check_in' AND i.cerrado_por IS NULL AND i.created_at::date = ${today}
              AND NOT EXISTS (
                  SELECT 1 FROM inspecciones_vehiculares o
                  WHERE o.conductor_id = i.conductor_id AND o.vehiculo_id = i.vehiculo_id
                    AND o.tipo_operacion::text = 'Check_out' AND o.created_at > i.created_at
              )
            LIMIT 1
        `, [driverId, vehicleId]);
        if (busy.rowCount) {
            res.status(409).json({ message: "El conductor o el vehículo tiene una jornada abierta o un viaje en curso" });
            return;
        }

        if (vehicleId === null) {
            await client.query("DELETE FROM asignaciones_vehiculares WHERE conductor_id = $1", [driverId]);
        } else {
            const available = await client.query(
                `SELECT v.id FROM vehiculo v
                 WHERE v.id = $1 AND ${eligibleVehicle}
                   AND NOT EXISTS (SELECT 1 FROM asignaciones_vehiculares WHERE vehiculo_id = v.id)
                 FOR UPDATE OF v`, [vehicleId]
            );
            if (!available.rowCount) {
                res.status(409).json({ message: "El vehículo no está habilitado o ya tiene conductor asignado" });
                return;
            }
            await client.query(
                `INSERT INTO asignaciones_vehiculares (conductor_id, vehiculo_id, asignado_por)
                 VALUES ($1, $2, $3) ON CONFLICT (conductor_id) DO UPDATE
                 SET vehiculo_id = EXCLUDED.vehiculo_id, asignado_por = EXCLUDED.asignado_por,
                     updated_at = CURRENT_TIMESTAMP`,
                [driverId, vehicleId, res.locals.user.id]
            );
        }
        await client.query("COMMIT");
        committed = true;
        res.sendStatus(204);
    } finally {
        try {
            if (!committed) await client.query("ROLLBACK");
        } finally {
            client.release();
        }
    }
});

export default router;
