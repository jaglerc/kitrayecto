import type { PoolClient } from "pg";
export class MileageConflict extends Error {}
export class InvalidAdjustment extends Error {}

interface OpenInspection { id: number; driver: string; mileage: number }
export async function context(db: Pick<PoolClient, "query">, id: number, lock = false) {
    const open = await db.query<OpenInspection>(`
        SELECT i.id, concat_ws(' ', u.nombre, u.apellido) AS driver, i.kilometraje::float8 AS mileage
        FROM inspecciones_vehiculares i JOIN usuario u ON u.id = i.conductor_id
        WHERE i.vehiculo_id = $1 AND i.tipo_operacion::text = 'Check_in' AND i.cerrado_por IS NULL
          AND i.created_at::date = (CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota')::date
          AND NOT EXISTS (SELECT 1 FROM inspecciones_vehiculares o
              WHERE o.vehiculo_id = i.vehiculo_id AND o.conductor_id = i.conductor_id
                AND o.tipo_operacion::text = 'Check_out' AND o.created_at > i.created_at)
        ORDER BY i.id ${lock ? "FOR UPDATE OF i" : ""}`, [id]);
    const fuel = await db.query(`SELECT max(kilometraje_actual)::float8 AS maximum
        FROM registro_combustible WHERE vehiculo_id = $1`, [id]);
    return { open: open.rows, fuel: fuel.rows[0].maximum as number | null };
}

export interface Adjustment {
    expectedMileage: number | null;
    newMileage: number;
    previousId: number | null;
    reason: string;
    notes: string;
    confirmed: boolean;
    fuelReviewed: boolean;
    photo?: string;
    starts: Record<string, number>;
}
const valid = (km: number) => Number.isSafeInteger(km) && km >= 0;
const changed = "Los datos cambiaron. Actualiza la ficha y verifica las lecturas.";

export async function adjust(db: PoolClient, id: number, actor: number, data: Adjustment) {
    const current = await db.query(`SELECT kilometraje_actual::float8 AS km
        FROM vehiculo WHERE id = $1 FOR UPDATE`, [id]);
    if (!current.rowCount) throw new InvalidAdjustment("El vehículo no existe");
    const previous: number | null = current.rows[0].km;
    const latest = await db.query("SELECT id FROM lecturas_kilometraje WHERE vehiculo_id = $1 ORDER BY id DESC LIMIT 1", [id]);
    const previousId = latest.rows[0]?.id ?? null;
    if (previous !== data.expectedMileage || data.previousId !== previousId) throw new MileageConflict(changed);
    const km = data.newMileage;
    if (!valid(km) || km === previous) throw new InvalidAdjustment("Ingresa un kilometraje entero, distinto y no negativo");
    const decrease = previous !== null && km < previous;
    if (decrease && data.confirmed !== true) throw new InvalidAdjustment("Confirma la disminución de kilometraje");
    const oil = await db.query("SELECT kilometraje_referencia FROM configuracion_cambio_aceite WHERE vehiculo_id = $1 FOR UPDATE", [id]);
    if (Number(oil.rows[0]?.kilometraje_referencia) > km)
        throw new InvalidAdjustment("Revisa primero la referencia del último cambio de aceite");
    const { open, fuel } = await context(db, id, true);
    if (decrease && fuel !== null && fuel > km && data.fuelReviewed !== true)
        throw new InvalidAdjustment("Revisa los registros de combustible superiores al nuevo valor");
    const corrections = [];
    for (const entry of open) {
        if (entry.mileage <= km) continue;
        const start = data.starts?.[entry.id];
        if (!decrease || start === undefined || !valid(start) || start > km)
            throw new InvalidAdjustment("Verifica la lectura inicial del check-in de " + entry.driver);
        corrections.push({ ...entry, corrected: start });
        await db.query("UPDATE inspecciones_vehiculares SET kilometraje = $1 WHERE id = $2", [start, entry.id]);
    }
    if (Object.keys(data.starts ?? {}).length !== corrections.length) throw new MileageConflict(changed);
    await db.query("UPDATE vehiculo SET kilometraje_actual = $1 WHERE id = $2", [km, id]);
    await db.query(`INSERT INTO lecturas_kilometraje
        (vehiculo_id, kilometraje, origen, referencia_id, registrado_por, created_at,
         kilometraje_anterior, motivo_ajuste, observaciones, evidencia_ajuste, correcciones_check_in, lectura_previa_id)
        VALUES ($1,$2,'Ajuste_supervisor',$1,$3,CURRENT_TIMESTAMP,$4,$5,$6,$7,$8,$9)`,
        [id, km, actor, previous, data.reason.trim(), data.notes.trim(), data.photo ?? null,
         JSON.stringify(corrections), previousId]);
}
