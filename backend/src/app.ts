import express from 'express';
import cors from 'cors';
import authRouter from "./modules/auth/auth.router.js";
import inspectionTemplatesRouter from "./modules/inspection-templates/inspection-templates.router.js";
import inspectionsRouter from "./modules/inspections/inspections.router.js";
import storageRouter from "./modules/storage/storage.router.js";
import vehiclesRouter from "./modules/vehicles/vehicles.router.js";
import tripsRouter from "./modules/trips/trips.router.js";
import fuelRouter from "./modules/fuel/fuel.router.js";
import tripIncidentsRouter from "./modules/trip-incidents/trip-incidents.router.js";
import accidentsRouter from "./modules/accidents/accidents.router.js";
import consultationsRouter from "./modules/consultations/consultations.router.js";
import supervisorDashboardRouter from "./modules/supervisor-dashboard/supervisor-dashboard.router.js";
import supervisorUsersRouter from "./modules/supervisor-users/supervisor-users.router.js";
import supervisorVehiclesRouter from "./modules/supervisor-vehicles/supervisor-vehicles.router.js";
import supervisorIncidentsRouter from "./modules/supervisor-incidents/supervisor-incidents.router.js";
import maintenanceRouter from "./modules/maintenance/maintenance.router.js";
import supervisorCostsRouter from "./modules/supervisor-costs/supervisor-costs.router.js";
import driverProgressRouter from "./modules/driver-progress/driver-progress.router.js";
const app = express();

app.use(cors({
    origin: [
        'http://localhost:5173',
        'https://kitrayecto.vercel.app'
    ]
}));

app.use(express.json());

app.use("/auth", authRouter);
app.use("/inspection-templates", inspectionTemplatesRouter);
app.use("/inspections", inspectionsRouter);
app.use("/storage", storageRouter);
app.use("/vehicles", vehiclesRouter);
app.use("/trips", tripsRouter);
app.use("/fuel", fuelRouter);
app.use("/trip-incidents", tripIncidentsRouter);
app.use("/accidents", accidentsRouter);
app.use("/consultations", consultationsRouter);
app.use("/supervisor-dashboard", supervisorDashboardRouter);
app.use("/supervisor/users", supervisorUsersRouter);
app.use("/supervisor/vehicles", supervisorVehiclesRouter);
app.use("/supervisor/incidents", supervisorIncidentsRouter);
app.use("/maintenance", maintenanceRouter);
app.use("/supervisor/costs", supervisorCostsRouter);
app.use("/driver-progress", driverProgressRouter);
export default app;
