import { useEffect, useState } from "react";
import { Link } from "react-router";
import SupervisorSidebar from "../components/supervisor/SupervisorSidebar";
import { driverProgressService } from "../services/driver-progress.service";
import type { AssignmentOverview, DriverAssignment } from "../services/driver-progress.service";

interface AssignmentRowProps {
    driver: DriverAssignment;
    vehicles: AssignmentOverview["vehicles"];
    busy: boolean;
    onSave: (driver: DriverAssignment, vehicleId: number | null) => Promise<void>;
}

function AssignmentRow({ driver, vehicles, busy, onSave }: AssignmentRowProps) {
    const assigned = String(driver.assignedVehicleId ?? "");
    const [selection, setSelection] = useState(assigned);
    const choices = driver.active
        ? vehicles.filter((item) => item.assignedDriverId === null || item.assignedDriverId === driver.id)
        : [];
    const canSave = selection !== assigned && (selection === "" || choices.some((item) => String(item.id) === selection));

    return (
        <form onSubmit={(event) => {
            event.preventDefault();
            if (canSave && !busy) void onSave(driver, selection ? Number(selection) : null);
        }} className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-4">
            <label htmlFor={`vehicle-${driver.id}`} className="min-w-40 flex-1 font-semibold text-gray-900">{driver.name}</label>
            <select id={`vehicle-${driver.id}`} aria-label={`Vehículo para ${driver.name}`} value={selection}
                disabled={busy} onChange={(event) => setSelection(event.target.value)} className="min-w-40 rounded-lg border px-3 py-2 text-sm">
                <option value="">Sin asignar</option>
                {assigned && !choices.some((item) => String(item.id) === assigned) && (
                    <option value={assigned} disabled>{driver.assignedPlate} · Asignación actual</option>
                )}
                {selection !== assigned && selection && !choices.some((item) => String(item.id) === selection) && (
                    <option value={selection} disabled>Vehículo no disponible</option>
                )}
                {choices.map((item) => <option key={item.id} value={item.id}>{item.plate} · {item.type}</option>)}
            </select>
            <button type="submit" disabled={busy || !canSave}
                className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold disabled:opacity-50">Guardar</button>
        </form>
    );
}

export default function SupervisorVehicleAssignmentsPage() {
    const [overview, setOverview] = useState<AssignmentOverview>();
    const [search, setSearch] = useState("");
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    async function refresh() {
        setBusy(true);
        setError("");
        try {
            setOverview(await driverProgressService.findAssignments());
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : "No fue posible cargar las asignaciones");
        } finally {
            setBusy(false);
        }
    }

    useEffect(() => { void refresh(); }, []);

    async function save(driver: DriverAssignment, vehicleId: number | null) {
        setBusy(true);
        setError("");
        setMessage("");
        try {
            await driverProgressService.assign(driver.id, vehicleId);
            setOverview((current) => current && ({
                drivers: current.drivers
                    .map((item) => item.id === driver.id ? {
                        ...item, assignedVehicleId: vehicleId,
                        assignedPlate: current.vehicles.find((vehicle) => vehicle.id === vehicleId)?.plate ?? null,
                    } : item)
                    .filter((item) => item.active || item.assignedVehicleId !== null),
                vehicles: current.vehicles.map((vehicle) => ({
                    ...vehicle, assignedDriverId: vehicle.id === vehicleId ? driver.id
                        : vehicle.assignedDriverId === driver.id ? null : vehicle.assignedDriverId,
                })),
            }));
            setMessage(vehicleId === null ? `Asignación retirada para ${driver.name}` : `Vehículo asignado a ${driver.name}`);
            await refresh();
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : "No fue posible guardar la asignación");
        } finally {
            setBusy(false);
        }
    }

    const drivers = overview?.drivers.filter((driver) =>
        [driver.name, driver.assignedPlate].some((value) => value?.toLowerCase().includes(search.trim().toLowerCase()))
    );

    return (
        <div className="min-h-dvh bg-gray-50">
            <SupervisorSidebar name="Supervisor" active="asignaciones" />
            <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 md:ml-64 md:px-8">
                <Link to="/supervisor" className="text-sm font-medium text-gray-600 md:hidden">← Panel del supervisor</Link>
                <header className="flex flex-wrap items-start justify-between gap-4">
                    <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">Asignación de vehículos</h1>
                    <button type="button" disabled={busy} onClick={() => void refresh()}
                        className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50">Actualizar</button>
                </header>
                <input aria-label="Buscar conductor o placa" placeholder="Buscar conductor o placa" value={search}
                    onChange={(event) => setSearch(event.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm" />
                {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
                {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
                {!overview && busy && <p role="status" className="text-sm text-gray-600">Cargando asignaciones…</p>}
                {drivers?.length === 0 && <p className="text-sm text-gray-600">No hay conductores para esta búsqueda.</p>}
                {overview && drivers?.map((driver) => (
                    <AssignmentRow key={`${driver.id}-${driver.assignedVehicleId}`} driver={driver}
                        vehicles={overview.vehicles} busy={busy} onSave={save} />
                ))}
            </main>
        </div>
    );
}
