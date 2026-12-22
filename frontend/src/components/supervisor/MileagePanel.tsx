import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { storageService } from "../../services/storage.service";
import { supervisorVehiclesService as service, type MileageHistory, type Reading, type SupervisorVehicle } from "../../services/supervisor-vehicles.service";

const km = (value: number | null) => value === null ? "Pendiente" : value.toLocaleString("es-CO") + " km";
const failure = (e: unknown) => e instanceof Error ? e.message : "No se pudo completar la operación";
const button = "rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold hover:bg-amber-50 disabled:opacity-50";
const primary = "rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-gray-950 hover:bg-amber-500 disabled:opacity-50";
const field = "mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2.5 text-gray-900";
const warning = "rounded-xl bg-amber-50 p-3 text-amber-900";

function ReadingDetail({ row }: { row: Reading }) {
    const lower = row.previous !== null && row.previous > row.mileage;
    const title = row.reason ? lower ? "Corrección" : row.previous === null ? "Registro inicial" : "Actualización"
        : row.origin === "Registro_vehiculo" ? "Registro inicial" : row.origin.replaceAll("_", " ");
    return <article className="space-y-1 break-words py-3 text-sm">
        <div className="flex flex-wrap justify-between gap-2 font-semibold">
            <span className={lower ? "text-amber-800" : "text-emerald-800"}>{row.plate} · {title}</span>
            <span>{row.previous !== null && <>{km(row.previous)} → </>}{km(row.mileage)}
                {row.previous !== null && <span> ({lower ? "" : "+"}{km(row.mileage - row.previous)})</span>}
            </span>
        </div>
        <p className="text-xs text-gray-500">{row.actor || "Sin responsable"} · {new Date(row.date).toLocaleString("es-CO", {timeZone:"America/Bogota"})} · #{row.id}</p>
        {row.reason && <p><strong>{row.reason}</strong> · {row.notes}</p>}
        {lower && row.previousId && <p>Lectura anterior #{row.previousId}</p>}
        {row.corrections?.map(c => <p key={c.id}>Check-in #{c.id} de {c.driver} · {km(c.mileage)} → {km(c.corrected)}</p>)}
        {row.photo && <a className="font-medium underline" href={row.photo} target="_blank" rel="noreferrer">Ver fotografía</a>}
    </article>;
}

export function MileageActivity() {
    const navigate = useNavigate();
    const [items, setItems] = useState<Reading[]>([]);
    const [message, setMessage] = useState("Consultando ajustes…");
    useEffect(() => {
        service.activity().then(rows => { setItems(rows); setMessage("Aún no hay ajustes de kilometraje."); })
            .catch(e => setMessage(failure(e)));
    }, []);
    return <div className="mt-3 divide-y divide-gray-100">
        {!items.length && <p className="py-5 text-sm text-gray-500">{message}</p>}
        {items.map(row => <div key={row.id} className="pb-3">
            <ReadingDetail row={row} />
            <button type="button" className="text-sm font-semibold text-amber-800 hover:underline"
                onClick={() => navigate("/supervisor/vehicles/" + row.vehicleId + "?history=1")}>Ver historial de {row.plate} →</button>
        </div>)}
    </div>;
}

type Props = { vehicle: SupervisorVehicle; disabled: boolean; onSaved: (value: number, lower: boolean) => void };
export function MileagePanel({ vehicle, disabled, onSaved }: Props) {
    const [params, setParams] = useSearchParams();
    const [mode, setMode] = useState(params.has("adjust") ? "adjust" : params.has("history") ? "history" : "");
    const [history, setHistory] = useState<MileageHistory>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        let active = true;
        service.history(vehicle.id).then(data => { if (active) setHistory(data); })
            .catch(e => { if (active) setError(failure(e)); });
        return () => { active = false; };
    }, [vehicle.id, vehicle.currentMileage]);
    useEffect(() => {
        if (mode) dialog.current?.showModal();
        else dialog.current?.close();
    }, [mode]);
    function close() {
        setMode("");
        if (params.has("adjust") || params.has("history")) setParams({}, { replace: true });
    }
    async function loadMore() {
        if (!history) return;
        setBusy(true);
        try {
            const page = await service.history(vehicle.id, history.items.at(-1)?.id);
            setHistory({ ...history, more: page.more, items: history.items.concat(page.items) });
            setError("");
        } catch (e) { setError(failure(e)); }
        finally { setBusy(false); }
    }
    const last = history?.items[0];
    return <section className="mt-5 rounded-2xl border border-gray-200 bg-white p-5 text-sm shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-semibold text-gray-600">Kilometraje actual</h2>
                <strong className="text-2xl">{km(vehicle.currentMileage)}</strong></div>
            <div className="flex flex-wrap gap-2">
                <button className={button} onClick={() => setMode("history")}>Ver historial</button>
                <button className={primary} disabled={disabled} onClick={() => setMode("adjust")}>Ajustar kilometraje</button>
            </div>
        </div>
        {last?.reason && <ReadingDetail row={last} />}
        {error && !mode && <p role="alert" className="text-red-700">{error}</p>}
        <dialog ref={dialog} onCancel={e => { e.preventDefault(); if (!busy) close(); }} aria-labelledby="mileage-title"
            className="m-auto max-h-[90dvh] w-[94vw] max-w-xl rounded-2xl p-5 text-gray-900 shadow-xl backdrop:bg-gray-900/50 sm:p-7">
            <div className="flex items-center justify-between gap-3">
                <h2 id="mileage-title" className="text-lg font-bold">{mode === "history" ? "Historial" : "Ajustar kilometraje"} · {vehicle.plate}</h2>
                <button className={button} disabled={busy} onClick={close}>Cerrar</button>
            </div>
            {error && <p className="mt-3 text-red-700" role="alert">{error}</p>}
            {!history && !error && <p>Consultando lecturas…</p>}
            {mode === "history" && history && <div className="mt-4 divide-y divide-gray-100">
                {!history.items.length && <p>Sin lecturas registradas.</p>}
                {history.items.map(row => <ReadingDetail key={row.id} row={row} />)}
                {history.more && <button disabled={busy} className={button} onClick={loadMore}>Ver anteriores</button>}
            </div>}
            {mode === "adjust" && history && <Adjustment vehicle={vehicle} history={history} busy={busy} setBusy={setBusy}
                onSaved={(value, lower) => { setHistory(undefined); setError(""); close(); onSaved(value, lower); }} />}
        </dialog>
    </section>;
}

function Adjustment({vehicle, history, busy, setBusy, onSaved}: Omit<Props, "disabled"> & {
    history: MileageHistory; busy: boolean; setBusy: (value: boolean) => void;
}) {
    const [value, setValue] = useState("");
    const [review, setReview] = useState(false);
    const [error, setError] = useState("");
    const [starts, setStarts] = useState<Record<string, string>>({});
    const [photo, setPhoto] = useState<File>();
    const [reason, setReason] = useState("");
    const [notes, setNotes] = useState("");
    const previous = vehicle.currentMileage;
    const next = value === "" ? NaN : Number(value);
    const lower = previous !== null && next < previous;
    const oil = vehicle.oilReferenceMileage !== null && next < vehicle.oilReferenceMileage;
    const fuel = lower && history.fuel !== null && next < history.fuel;
    const conflicts = history.open.filter(i => i.mileage > next);
    async function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        setError("");
        if (lower && !review) { setReview(true); return; }
        setBusy(true);
        try {
            const evidence = photo ? await storageService.uploadImage(photo, "vehiculos", vehicle.id) : null;
            await service.adjust(vehicle.id, {
                expectedMileage: previous, previousId: history.items[0]?.id ?? null, newMileage: next,
                reason, notes, photo: evidence?.objectKey, confirmed: review, fuelReviewed: fuel && review,
                starts: Object.fromEntries(conflicts.map(i => [i.id, Number(starts[i.id])]))
            });
            onSaved(next, lower);
        } catch (e) { setError(failure(e)); }
        finally { setBusy(false); }
    }
    return <form className="mt-4 space-y-4" onSubmit={submit}>
        <p>Kilometraje actual · <strong>{km(previous)}</strong></p>
        <fieldset disabled={review || busy} className={review ? "hidden" : "space-y-4"}>
            <label className="block">Nuevo kilometraje (km)
                <input className={field} type="number" required min={0} value={value} onChange={e => setValue(e.target.value)} /></label>
            {previous !== null && value && <p className={lower ? warning : "text-gray-600"}>
                {lower ? "Disminución" : "Diferencia"} de {km(Math.abs(next - previous))}. {lower && "Se requiere confirmación."}</p>}
            {oil && <p className="text-red-700">Revisa primero el último cambio de aceite registrado a los {km(vehicle.oilReferenceMileage)}.</p>}
            {fuel && <p className={warning}>Hay registros de combustible de hasta {km(history.fuel)}. Verifica la diferencia antes de continuar.</p>}
            {conflicts.map(i => <label key={i.id} className={"block " + warning}>
                Check-in abierto de {i.driver} · {km(i.mileage)}. Indica la lectura inicial correcta en km.
                <input className={field} required type="number" min={0} max={next} value={starts[i.id] ?? ""}
                    onChange={e => setStarts({...starts, [i.id]: e.target.value})} /></label>)}
            <label className="block">Motivo
                <select className={field} required value={reason} onChange={e => setReason(e.target.value)}>
                    <option value="">Selecciona un motivo</option>
                    {["Error de digitación", "Corrección de lectura del conductor", "Verificación física", "Corrección de información inicial", "Otro"].map(r => <option key={r}>{r}</option>)}
                </select></label>
            <label className="block">Justificación
                <textarea className={field} required maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
            <label className="block">Fotografía del tablero (opcional)
                <input type="file" className={field} accept="image/jpeg,image/png,image/webp" onChange={e => setPhoto(e.target.files?.[0])} /></label>
        </fieldset>
        {review && <div className={warning + " space-y-3"}>
            <strong>Confirmar disminución a {km(next)}</strong>
            <p className="break-words">{reason} · {notes}</p>
            {conflicts.map(i => <p key={i.id}>Check-in de {i.driver} · {km(i.mileage)} → {km(Number(starts[i.id]))}</p>)}
            <p>Las lecturas originales se conservarán en el historial.</p>
            {fuel && <label className="block"><input required type="checkbox" /> Revisé las lecturas de combustible superiores al nuevo valor.</label>}
            <label className="block"><input required type="checkbox" /> Verifiqué el kilometraje real y las correcciones indicadas.</label>
        </div>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
            {review && <button type="button" className={button} disabled={busy} onClick={() => setReview(false)}>Volver</button>}
            <button type="submit" className={primary} disabled={busy || oil || next === previous || !notes.trim()}>
                {busy ? "Guardando…" : review ? "Confirmar corrección" : lower ? "Continuar" : "Guardar ajuste"}
            </button>
        </div>
    </form>;
}
