import { adjust, context, InvalidAdjustment, MileageConflict, type Adjustment } from "./mileage-adjustment.js";
import { Router } from "express";
import { pool } from "../../database/database.js";
import { StorageService, StorageValidationError } from "../storage/storage.service.js";

export const mileageRouter = Router();
const readings = `
    SELECT l.id, v.placa AS plate, v.id AS "vehicleId", l.origen AS origin,
           l.kilometraje::float8 AS mileage, l.kilometraje_anterior::float8 AS previous,
           l.motivo_ajuste AS reason, l.observaciones AS notes, l.evidencia_ajuste AS evidence,
           l.correcciones_check_in AS corrections, l.lectura_previa_id AS "previousId",
           l.created_at AS date, concat_ws(' ', u.nombre, u.apellido) AS actor
    FROM lecturas_kilometraje l JOIN vehiculo v ON v.id = l.vehiculo_id
    LEFT JOIN usuario u ON u.id = l.registrado_por`;

mileageRouter.get("/mileage-activity", async (_req, res) => {
    const result = await pool.query(`${readings}
        WHERE l.motivo_ajuste IS NOT NULL ORDER BY l.id DESC LIMIT 6`);
    res.json(result.rows.map(({ evidence, ...row }) => row));
});

mileageRouter.get("/:vehicleId/mileage-history", async (req, res) => {
    const id = Number(req.params.vehicleId);
    const before = Number(req.query.before ?? 2147483647);
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(before)) {
        res.status(400).json({ message: "Parámetros inválidos" });
        return;
    }
    const result = await pool.query(`${readings}
        WHERE l.vehiculo_id = $1 AND l.id < $2 ORDER BY l.id DESC LIMIT 51`, [id, before]);
    const items = await Promise.all(result.rows.slice(0, 50).map(async ({ evidence, ...row }) => ({
        ...row, photo: evidence ? await StorageService.createDownloadUrl(evidence) : null,
    })));
    res.json({ items, more: result.rows.length > 50, ...await context(pool, id) });
});

mileageRouter.patch("/:vehicleId/mileage", async (req, res) => {
    const id = Number(req.params.vehicleId);
    const actor = res.locals.user.id;
    const data = req.body as Adjustment;
    try {
        if (!Number.isSafeInteger(id) || id <= 0 || typeof data?.reason !== "string" || !data.reason.trim()
            || data.reason.length > 100 || typeof data.notes !== "string" || !data.notes.trim() || data.notes.length > 2000)
            throw new InvalidAdjustment("Indica el motivo y la justificación del ajuste");
        if (data.photo != null) {
            if (typeof data.photo !== "string") throw new InvalidAdjustment("Fotografía inválida");
            const upload = await StorageService.confirmUpload({ objectKey: data.photo, module: "vehiculos", referenceId: id, userId: actor });
            if (!upload.contentType.startsWith("image/")) throw new InvalidAdjustment("Adjunta una imagen del tablero");
        }
        const db = await pool.connect();
        try {
            await db.query("BEGIN");
            await adjust(db, id, actor, data);
            await db.query("COMMIT");
        } catch (error) {
            await db.query("ROLLBACK");
            throw error;
        } finally { db.release(); }
        res.sendStatus(204);
    } catch (error) {
        if (error instanceof MileageConflict) res.status(409).json({ message: error.message });
        else if (error instanceof InvalidAdjustment || error instanceof StorageValidationError)
            res.status(400).json({ message: error.message });
        else throw error;
    }
});
