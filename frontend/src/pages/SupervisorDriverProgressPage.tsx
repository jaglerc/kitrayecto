import { useEffect, useState } from "react";
import { Link } from "react-router";
import SupervisorSidebar from "../components/supervisor/SupervisorSidebar";
import { driverProgressService } from "../services/driver-progress.service";
import type { DriverEvent, DriverProgress } from "../services/driver-progress.service";

const eventNames: Record<DriverEvent["kind"], string> = {
    Check_in: "Entrada registrada",
    Check_out: "Salida registrada",
    Shift_closed: "Jornada cerrada por supervisión",
    Trip_start: "Viaje iniciado",
    Trip_end: "Viaje finalizado",
    Accident_report: "Accidente reportado",
};

const time = new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short",
});

function getProgress(driver: DriverProgress) {
    const last = driver.events.filter((event) => event.kind !== "Accident_report").at(-1);
    if (driver.events.some((event) => event.kind === "Trip_start" && event.status === "En curso")) {
        return { state: "Viaje en curso", next: null };
    }
    if ((last?.kind === "Check_out" || last?.kind === "Shift_closed")) return { state: "Jornada cerrada", next: null };
    if (last?.kind === "Trip_end" && driver.events.some((event) => event.kind === "Check_in")) {
        return { state: "Jornada abierta", next: "Registrar la salida al terminar la jornada" };
    }
    if (last?.kind === "Check_in") {
        if (last.status.toLowerCase().includes("cr")) {
            return { state: "Entrada con novedad crítica", next: "Revisar la inspección antes de iniciar un viaje" };
        }
        return { state: "Jornada abierta", next: "Iniciar un viaje" };
    }
    return { state: "Sin entrada", next: "Registrar el checklist de entrada" };
}

export default function SupervisorDriverProgressPage() {
    const [overview, setOverview] = useState<Awaited<ReturnType<typeof driverProgressService.find>>>();
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("");
    const [onlyPending, setOnlyPending] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const [closing, setClosing] = useState<{ driverId: number; event: DriverEvent } | null>(null);
    const [reason, setReason] = useState("");
    const [success, setSuccess] = useState("");

    async function closeAction() {
        if (!closing || busy || !reason.trim()) return;
        setBusy(true);
        setError("");
        setSuccess("");
        try {
            await driverProgressService.close(closing.driverId, closing.event, reason.trim());
            setClosing(null);
            setReason("");
            setSuccess("Acción cerrada.");
            await refresh();
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : "No fue posible cerrar la acción");
        } finally {
            setBusy(false);
        }
    }

    async function refresh() {
        setBusy(true);
        setError("");
        try {
            setOverview(await driverProgressService.find());
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : "No fue posible cargar el seguimiento");
        } finally {
            setBusy(false);
        }
    }

    useEffect(() => { void refresh(); }, []);

    const drivers = overview?.drivers.map((driver) => ({
        driver,
        progress: getProgress(driver),
        pending: driver.events.filter((event) => event.closable),
    })).filter(({ driver, progress, pending }) => {
        const matchesSearch = [driver.name, ...driver.events.map((event) => event.plate)]
            .some((value) => value?.toLowerCase().includes(search.trim().toLowerCase()));
        return matchesSearch && (!status || progress.state === status) && (!onlyPending || pending.length > 0 || progress.next !== null);
    });

    return (
        <div className="min-h-dvh bg-gray-50">
            <SupervisorSidebar name="Supervisor" active="seguimiento" />
            <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 md:ml-64 md:px-8">
                <Link to="/supervisor" className="text-sm font-medium text-gray-600 md:hidden">← Panel del supervisor</Link>
                <header className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">Seguimiento de conductores</h1>
                        <p className="mt-1 text-sm text-gray-600">Actividad de hoy y acciones pendientes de los conductores.</p>
                    </div>
                    <button type="button" disabled={busy} onClick={() => void refresh()} className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50">Actualizar</button>
                </header>
                <div className="flex flex-wrap gap-3">
                    <input aria-label="Buscar conductor o placa" placeholder="Buscar conductor o placa" value={search} onChange={(event) => setSearch(event.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm" />
                    <select aria-label="Estado de la jornada" value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm">
                        <option value="">Todos los estados</option>
                        {["Sin entrada", "Jornada abierta", "Viaje en curso", "Entrada con novedad crítica", "Jornada cerrada"].map((state) => <option key={state}>{state}</option>)}
                    </select>
                    <label className="flex items-center gap-2 text-sm text-gray-700">
                        <input type="checkbox" checked={onlyPending} onChange={(event) => setOnlyPending(event.target.checked)} />
                        Solo con pendientes
                    </label>
                </div>
                {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
                {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
                {!overview && busy && <p role="status" className="text-sm text-gray-600">Cargando conductores…</p>}
                {drivers?.length === 0 && <p className="text-sm text-gray-600">No hay conductores para los filtros seleccionados.</p>}
                {drivers?.map(({ driver, progress: { state, next }, pending }) => {
                    const latest = driver.events.at(-1);
                    return (
                        <article key={driver.id} className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <h2 className="font-bold text-gray-900">{driver.name}</h2>
                                <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900">{state}</span>
                            </div>
                            {next && <p className="text-sm text-gray-800">{next}</p>}
                            {pending.length > 0 && (
                                <ul aria-label="Pendientes" className="space-y-2">
                                    {pending.map((event) => (
                                        <li key={`${event.kind}-${event.id}`} className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
                                            <strong>{event.kind === "Trip_start" ? "Viaje en curso" : event.kind === "Check_in" ? "Jornada abierta" : "Formulario de accidente pendiente"}</strong>
                                            {" · #"}{event.id}{" · "}{event.plate}
                                            {closing?.driverId === driver.id && closing.event.kind === event.kind && closing.event.id === event.id ? (
                                                <form className="mt-2 space-y-2" onSubmit={(submit) => { submit.preventDefault(); void closeAction(); }}>
                                                    <label className="block font-medium">
                                                        Motivo del cierre
                                                        <textarea required maxLength={300} value={reason} onChange={(input) => setReason(input.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2" />
                                                    </label>
                                                    <button type="submit" disabled={busy || !reason.trim()} className="rounded-lg bg-amber-400 px-3 py-2 font-semibold disabled:opacity-50">Confirmar cierre</button>
                                                    <button type="button" disabled={busy} onClick={() => setClosing(null)} className="ml-2 px-3 py-2">Cancelar</button>
                                                </form>
                                            ) : (
                                                <button type="button" disabled={busy} onClick={() => { setReason(""); setClosing({ driverId: driver.id, event }); }} className="ml-3 rounded-lg border border-amber-300 bg-white px-3 py-2 font-semibold disabled:opacity-50">Cerrar acción</button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {latest && <p className="text-sm text-gray-600">Último avance · {eventNames[latest.kind]} · {time.format(new Date(latest.at))}</p>}
                            {driver.events.length > 0 && (
                                <details className="border-t border-gray-100 pt-3 text-sm">
                                    <summary className="cursor-pointer font-semibold text-gray-800">Ver actividad</summary>
                                    <ol className="mt-2 space-y-2 text-gray-600">
                                        {driver.events.map((event) => (
                                            <li key={`${event.kind}-${event.id}`}>
                                                <time dateTime={event.at}>{time.format(new Date(event.at))}</time> · {eventNames[event.kind]} · {event.plate}
                                                {event.kind.startsWith("Trip") && ` · Viaje #${event.id}`}
                                                {` · ${event.status}`}
                                                {event.closedBy && ` · Cerrado por ${event.closedBy}`}
                                                {event.reason && ` · Motivo: ${event.reason}`}
                                            </li>
                                        ))}
                                    </ol>
                                </details>
                            )}
                        </article>
                    );
                })}
            </main>
        </div>
    );
}
