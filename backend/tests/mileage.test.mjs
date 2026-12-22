// Run from backend with node --env-file=.env --experimental-strip-types --test tests/mileage.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { adjust, MileageConflict } from "../src/modules/supervisor-vehicles/mileage-adjustment.ts";
import { VehicleMileageRepository } from "../src/modules/vehicles/vehicle-mileage.repository.ts";

test("Ajustes de supervisor en tablas temporales de PostgreSQL", async () => {
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    try {
        await db.query(`BEGIN;
            SET LOCAL search_path TO pg_temp;
            CREATE TEMP TABLE vehiculo(id int PRIMARY KEY, kilometraje_actual numeric);
            CREATE TEMP TABLE usuario(id int, nombre text, apellido text);
            CREATE TEMP TABLE configuracion_cambio_aceite(vehiculo_id int, kilometraje_referencia numeric);
            CREATE TEMP TABLE registro_combustible(vehiculo_id int, kilometraje_actual numeric);
            CREATE TEMP TABLE inspecciones_vehiculares(id int, vehiculo_id int, conductor_id int, tipo_operacion text,
                kilometraje numeric, cerrado_por int, created_at timestamp);
            CREATE TEMP TABLE lecturas_kilometraje(id serial PRIMARY KEY, vehiculo_id int, kilometraje numeric,
                origen varchar, referencia_id int, registrado_por int, created_at timestamp);
            INSERT INTO vehiculo VALUES (1,150000),(2,null);
            INSERT INTO usuario VALUES (7,'Conductor','Prueba');
            INSERT INTO configuracion_cambio_aceite VALUES (1,100000);
            INSERT INTO registro_combustible VALUES (1,149000);
            INSERT INTO inspecciones_vehiculares VALUES (5,1,7,'Check_in',150000,null,CURRENT_TIMESTAMP AT TIME ZONE 'America/Bogota');`);
        const migration = await readFile(new URL("../migrations/004_ajustes_kilometraje.sql", import.meta.url), "utf8");
        await db.query(migration.replace(/^BEGIN;/, "").replace(/COMMIT;\s*$/, ""));
        const data = { expectedMileage: 150000, previousId: null, newMileage: 105000, reason: "Error",
            notes: "Lectura verificada", confirmed: true, fuelReviewed: true, starts: {5:104950} };
        const apply = changes => adjust(db, 1, 8, {...data, ...changes});
        await assert.rejects(apply({ expectedMileage: 149999 }), MileageConflict);
        for (const value of [-1, 3.5, 150000]) await assert.rejects(apply({ newMileage: value }), /entero/);
        await assert.rejects(apply({ confirmed: false }), /Confirma/);
        await assert.rejects(apply({ newMileage: 99000 }), /aceite/);
        await assert.rejects(apply({ fuelReviewed: false }), /combustible/);
        await assert.rejects(apply({ starts: {} }), /check-in/);
        await assert.rejects(apply({ starts: {5:105001} }), /check-in/);
        await apply({});
        const [row] = (await db.query("SELECT * FROM lecturas_kilometraje")).rows;
        assert.equal(row.registrado_por, 8);
        assert.equal(Number(row.kilometraje_anterior), 150000);
        assert.equal(row.correcciones_check_in[0].mileage, 150000);
        assert.equal(Number((await db.query("SELECT kilometraje FROM inspecciones_vehiculares")).rows[0].kilometraje), 104950);
        await assert.rejects(apply({}), MileageConflict);
        const driver = { vehicleId: 1, mileage: 104999, origin: "Check_out", referenceId: 6, registeredBy: 7 };
        await assert.rejects(VehicleMileageRepository.register(db, driver), /MILEAGE_LOWER/);
        await VehicleMileageRepository.register(db, {...driver, mileage:105080});
        await apply({ expectedMileage:105080, previousId:2, newMileage:105090, confirmed:false, starts:{} });
        await adjust(db, 2, 8, {...data, expectedMileage:null, newMileage:0, starts:{}});
        assert.deepEqual((await db.query("SELECT kilometraje_actual::int AS km FROM vehiculo ORDER BY id")).rows,
            [{km:105090}, {km:0}]);
    } finally {
        await db.query("ROLLBACK");
        await db.end();
    }
});
