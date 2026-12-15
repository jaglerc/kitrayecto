import type { Vehicle } from "./vehicle.service";

export interface DriverEvent {
    id: number;
    at: string;
    kind: "Check_in" | "Check_out" | "Trip_start" | "Trip_end" | "Shift_closed" | "Accident_report";
    status: string;
    closable: boolean;
    reason: string | null;
    closedBy: string | null;
    plate: string;
}

export interface DriverProgress {
    id: number;
    name: string;
    events: DriverEvent[];
}

export interface DriverAssignment {
    id: number;
    name: string;
    active: boolean;
    assignedVehicleId: number | null;
    assignedPlate: string | null;
}

export interface AssignmentOverview {
    drivers: DriverAssignment[];
    vehicles: Array<Vehicle & { assignedDriverId: number | null }>;
}

const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:3000").replace(/\/+$/, "");

async function request(path = "", init?: RequestInit) {
    const response = await fetch(`${API_URL}/driver-progress${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}`, ...init?.headers },
    });
    if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string } | null;
        throw new Error(body?.message ?? "No fue posible completar la operación");
    }
    return response;
}

export const driverProgressService = {
    async find(): Promise<{ drivers: DriverProgress[] }> {
        return (await request()).json();
    },
    async close(driverId: number, event: DriverEvent, reason: string): Promise<void> {
        await request(`/${driverId}/actions/${event.id}/close`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: event.kind, reason }),
        });
    },
    async findAssignments(): Promise<AssignmentOverview> {
        return (await request("/assignments")).json();
    },
    async assign(driverId: number, vehicleId: number | null): Promise<void> {
        await request(`/${driverId}/assignment`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ vehicleId }),
        });
    },
};
