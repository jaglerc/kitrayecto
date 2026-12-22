// Desde backend: node --experimental-strip-types --test tests/mileage.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { adjust, MileageConflict } from "../src/modules/supervisor-vehicles/mileage-adjustment.ts";
import { VehicleMileageRepository } from "../src/modules/vehicles/vehicle-mileage.repository.ts";

function fixture(current = 150000) {
    const state = { current, start: 150000, readings: [] };
    const result = (...rows) => ({ rows, rowCount: rows.length });
    const db = {
        async query(sql, args) {
            const statement = sql.trim().replace(/\s+/g, " ");
            if (statement.includes("FROM vehiculo WHERE")) return result({ km: state.current, kilometraje_actual: state.current });
            if (statement.includes("FROM lecturas_kilometraje")) return state.readings.length ? result({ id: state.readings.length }) : result();
            if (statement.includes("FROM configuracion_cambio_aceite")) return current === null ? result() : result({ kilometraje_referencia: 100000 });
            if (statement.includes("FROM inspecciones_vehiculares")) return current === null ? result() : result({ id: 5, driver: "Prueba", mileage: state.start });
            if (statement.includes("FROM registro_combustible")) return result({ maximum: current === null ? null : 149000 });
            if (statement.startsWith("UPDATE inspecciones_vehiculares")) state.start = args[0];
            else if (statement.startsWith("UPDATE vehiculo")) state.current = statement.includes("kilometraje_actual = $1") ? args[0] : args[1];
            else if (statement.startsWith("INSERT INTO lecturas_kilometraje")) state.readings.push(args);
            else assert.fail("Consulta inesperada: " + statement);
            return result();
        }
    };
    const apply = changes => adjust(db, 1, 8, {
        expectedMileage: current, previousId: null, newMileage: 105000, reason: "Error",
        notes: "Lectura verificada", confirmed: true, fuelReviewed: true, starts: {5:104950}, ...changes,
    });
    return { db, state, apply };
}

test("Rechaza ajustes inválidos sin cambiar las lecturas", async () => {
    const { apply, state } = fixture();
    await assert.rejects(apply({ expectedMileage: 149999 }), MileageConflict);
    for (const value of [-1, 3.5, 150000]) await assert.rejects(apply({ newMileage: value }), /entero/);
    await assert.rejects(apply({ confirmed: false }), /Confirma/);
    await assert.rejects(apply({ newMileage: 99000 }), /aceite/);
    await assert.rejects(apply({ fuelReviewed: false }), /combustible/);
    await assert.rejects(apply({ starts: {} }), /check-in/);
    await assert.rejects(apply({ starts: {5:105001} }), /check-in/);
    assert.deepEqual(state, { current: 150000, start: 150000, readings: [] });
});

test("Corrige el check-in, conserva la auditoría y mantiene las restricciones del conductor", async () => {
    const { apply, state, db } = fixture();
    await apply({});
    assert.equal(state.start, 104950);
    assert.equal(state.current, 105000);
    const [row] = state.readings;
    assert.deepEqual(row.slice(0, 4), [1, 105000, 8, 150000]);
    assert.deepEqual(JSON.parse(row[7]), [{ id: 5, driver: "Prueba", mileage: 150000, corrected: 104950 }]);
    await assert.rejects(apply({}), MileageConflict);
    const driver = { vehicleId: 1, mileage: 104999, origin: "Check_out", referenceId: 6, registeredBy: 7 };
    await assert.rejects(VehicleMileageRepository.register(db, driver), /MILEAGE_LOWER/);
    await VehicleMileageRepository.register(db, {...driver, mileage:105080});
    await apply({ expectedMileage:105080, previousId:2, newMileage:105090, confirmed:false, starts:{} });
    assert.equal(state.current, 105090);
});

test("Permite registrar cero como primera lectura", async () => {
    const { apply, state } = fixture(null);
    await apply({ newMileage: 0, starts: {} });
    assert.equal(state.current, 0);
});
