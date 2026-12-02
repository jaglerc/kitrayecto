import { inspectionService } from "./inspection.service";
import { tripService } from "./trip.service";
import { vehicleService } from "./vehicle.service";

export const offlinePreparationService = {
    async prepare(): Promise<void> {
        if (!navigator.onLine) {
            throw new Error("Conéctate a internet para preparar el uso sin conexión");
        }

        const vehicle = await vehicleService.findAssigned();
        await Promise.all([
            tripService.findLocations(),
            tripService.findStatus(),
            inspectionService.findToday(),
            ...(vehicle ? [inspectionService.findTemplatesByVehicleType(vehicle.type)] : []),
        ]);
    },
};
