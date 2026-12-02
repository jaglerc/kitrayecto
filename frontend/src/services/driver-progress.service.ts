import type { Vehicle } from "./vehicle.service";

export interface DriverEvent {
    id: number;
    at: string;
    kind: "Check_in" | "Check_out" | "Trip_start" | "Trip_end";
    status: string;
    plate: string;
}

export interface DriverProgress {
    id: number;
    name: string;
    active: boolean;
    assignedVehicleId: number | null;
    assignedPlate: string | null;
    events: DriverEvent[];
}

interface ProgressOverview {
    drivers: DriverProgress[];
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
    async find(): Promise<ProgressOverview> {
        return (await request()).json();
    },
    async assign(driverId: number, vehicleId: number | null): Promise<void> {
        await request(`/${driverId}/assignment`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ vehicleId }),
        });
    },
};
