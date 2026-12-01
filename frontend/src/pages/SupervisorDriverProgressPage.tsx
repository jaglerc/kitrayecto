import { useEffect, useState } from "react";
import { Link } from "react-router";
import SupervisorSidebar from "../components/supervisor/SupervisorSidebar";
import { driverProgressService } from "../services/driver-progress.service";
import type { DriverEvent, DriverProgress } from "../services/driver-progress.service";

const eventNames: Record<DriverEvent["kind"], string> = {
    Check_in: "Entrada registrada",
    Check_out: "Salida registrada",
    Trip_start: "Viaje iniciado",
    Trip_end: "Viaje finalizado",
};

const time = new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short",
});

function getProgress(driver: DriverProgress) {
    const last = driver.events.at(-1);
    if (driver.events.some((event) => event.kind === "Trip_start" && event.status === "En curso")) {
        return { state: "Viaje en curso", next: "Registrar el cierre del viaje" };
    }
    if (last?.kind === "Check_out") return { state: "Jornada cerrada", next: "Sin pendientes" };
    if (last?.kind === "Trip_end" && driver.events.some((event) => event.kind === "Check_in")) {
        return { state: "Jornada abierta", next: "Registrar la salida al terminar la jornada" };
    }
    if (last?.kind === "Check_in") {
        if (last.status.toLowerCase().includes("cr")) {
            return { state: "Entrada con novedad crítica", next: "Revisar la inspección antes de iniciar un viaje" };
        }
        return { state: "Jornada abierta", next: "Iniciar un viaje" };
    }
    return { state: "Sin entrada", next: driver.assignedVehicleId ? "Registrar el checklist de entrada" : "Asignar vehículo" };
}

export default function SupervisorDriverProgressPage() {
    const [overview, setOverview] = useState<Awaited<ReturnType<typeof driverProgressService.find>>>();
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("");
    const [editing, setEditing] = useState<number>();
    const [vehicle, setVehicle] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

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

    async function save(driverId: number) {
        setBusy(true);
        setMessage("");
        setError("");
        try {
            await driverProgressService.assign(driverId, vehicle ? Number(vehicle) : null);
            setEditing(undefined);
            setMessage(vehicle ? "Vehículo asignado" : "Asignación retirada");
            await refresh();
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : "No fue posible guardar la asignación");
        } finally {
            setBusy(false);
        }
    }

    const drivers = overview?.drivers.filter((driver) => {
        const matchesSearch = [driver.name, driver.assignedPlate, ...driver.events.map((event) => event.plate)]
            .some((value) => value?.toLowerCase().includes(search.trim().toLowerCase()));
        return matchesSearch && (!status || getProgress(driver).state === status);
    });

    return (
        <div className="min-h-dvh bg-gray-50">
            <SupervisorSidebar name="Supervisor" active="seguimiento" />
            <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 md:ml-64 md:px-8">
                <Link to="/supervisor" className="text-sm font-medium text-gray-600 md:hidden">← Panel del supervisor</Link>
                <header className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">Seguimiento de conductores</h1>
                        <p className="mt-1 text-sm text-gray-600">Actividad confirmada de hoy y viajes abiertos.</p>
                    </div>
                    <button type="button" disabled={busy} onClick={() => void refresh()} className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50">Actualizar</button>
                </header>
                <div className="flex flex-wrap gap-3">
                    <input aria-label="Buscar conductor o placa" placeholder="Buscar conductor o placa" value={search} onChange={(event) => setSearch(event.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm" />
                    <select aria-label="Estado de la jornada" value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm">
                        <option value="">Todos los estados</option>
                        {["Sin entrada", "Jornada abierta", "Viaje en curso", "Entrada con novedad crítica", "Jornada cerrada"].map((state) => <option key={state}>{state}</option>)}
                    </select>
                </div>
                {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
                {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
                {!overview && busy && <p role="status" className="text-sm text-gray-600">Cargando conductores…</p>}
                {drivers?.length === 0 && <p className="text-sm text-gray-600">No hay conductores para los filtros seleccionados.</p>}
                {drivers?.map((driver) => {
                    const { state, next } = getProgress(driver);
                    const latest = driver.events.at(-1);
                    const choices = driver.active ? overview?.vehicles.filter((item) => item.assignedDriverId === null || item.assignedDriverId === driver.id) : [];
                    return (
                        <article key={driver.id} className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <h2 className="font-bold text-gray-900">{driver.name}</h2>
                                    <p className="text-sm text-gray-600">{driver.assignedPlate ? `Vehículo asignado · ${driver.assignedPlate}` : "Sin vehículo asignado"}</p>
                                </div>
                                <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900">{state}</span>
                            </div>
                            <p className="text-sm text-gray-800">{next}</p>
                            {latest && <p className="text-sm text-gray-600">Último avance · {eventNames[latest.kind]} · {time.format(new Date(latest.at))}</p>}
                            {(driver.active || driver.assignedVehicleId !== null) && (editing === driver.id ? (
                                <form onSubmit={(event) => { event.preventDefault(); void save(driver.id); }} className="flex flex-wrap gap-2">
                                    <select aria-label={`Vehículo para ${driver.name}`} value={vehicle} onChange={(event) => setVehicle(event.target.value)} className="rounded-lg border px-3 py-2 text-sm">
                                        <option value="">Sin asignar</option>
                                        {driver.assignedVehicleId && !choices?.some((item) => item.id === driver.assignedVehicleId) && (
                                            <option value={driver.assignedVehicleId} disabled>{driver.assignedPlate} · Asignación actual</option>
                                        )}
                                        {choices?.map((item) => <option key={item.id} value={item.id}>{item.plate} · {item.type}</option>)}
                                    </select>
                                    <button disabled={busy || vehicle === String(driver.assignedVehicleId ?? "")} className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold disabled:opacity-50">Guardar</button>
                                    <button type="button" disabled={busy} onClick={() => setEditing(undefined)} className="px-3 py-2 text-sm text-gray-700">Cancelar</button>
                                </form>
                            ) : (
                                <button type="button" disabled={busy} onClick={() => { setVehicle(String(driver.assignedVehicleId ?? "")); setEditing(driver.id); }} className="text-sm font-semibold text-amber-800 disabled:opacity-50">
                                    {driver.assignedVehicleId ? "Cambiar asignación" : "Asignar vehículo"}
                                </button>
                            ))}
                            {driver.events.length > 0 && (
                                <details className="border-t border-gray-100 pt-3 text-sm">
                                    <summary className="cursor-pointer font-semibold text-gray-800">Ver actividad</summary>
                                    <ol className="mt-2 space-y-2 text-gray-600">
                                        {driver.events.map((event) => (
                                            <li key={`${event.kind}-${event.id}`}>
                                                <time dateTime={event.at}>{time.format(new Date(event.at))}</time> · {eventNames[event.kind]} · {event.plate}
                                                {event.kind.startsWith("Trip") ? ` · Viaje #${event.id}` : ` · ${event.status}`}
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
