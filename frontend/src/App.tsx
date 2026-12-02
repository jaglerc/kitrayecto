import {
    BrowserRouter,
    Route,
    Routes,
    Navigate
} from "react-router";

import Login from "./pages/Login";
import Home from "./pages/Home";
import StartJourneyPage from "./pages/StartJourneyPage"
import InspectionDetailPage from "./pages/InspectionDetailPage";
import InspectionAnswerDetailPage from "./pages/InspectionAnswerDetailPage";
import RegisterTripPage from "./pages/RegisterTripPage";
import CheckoutJourneyPage from "./pages/CheckoutJourneyPage";
import FuelRegistrationPage from "./pages/FuelRegistrationPage";
import TripIncidentPage from "./pages/TripIncidentPage";
import AccidentReportedPage from "./pages/AccidentReportedPage";
import NotificationsPage from "./pages/NotificationsPage";
import AccidentFormPage from "./pages/AccidentFormPage";
import ConsultationsPage from "./pages/ConsultationsPage";
import ConsultationListPage from "./pages/ConsultationListPage";
import ConsultationDetailPage from "./pages/ConsultationDetailPage";
import SupervisorDashboardPage from "./pages/SupervisorDashboardPage";
import SupervisorCreateUserPage from "./pages/SupervisorCreateUserPage";
import SupervisorUsersPage from "./pages/SupervisorUsersPage";
import SupervisorUserDetailPage from "./pages/SupervisorUserDetailPage";
import SupervisorDriverProgressPage from "./pages/SupervisorDriverProgressPage";
import SupervisorVehicleAssignmentsPage from "./pages/SupervisorVehicleAssignmentsPage";
import SupervisorVehiclesPage from "./pages/SupervisorVehiclesPage";
import SupervisorVehicleFormPage from "./pages/SupervisorVehicleFormPage";
import MaintenanceOptionsPage from "./pages/MaintenanceOptionsPage";
import SupervisorIncidentsPage from "./pages/SupervisorIncidentsPage";
import SupervisorCostsPage from "./pages/SupervisorCostsPage";
import RoleRoute from "./components/auth/RoleRoute";
function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<Navigate to="/login" replace />} />
                <Route path="/login" element={<Login />}/>
                <Route path="/home" element={<RoleRoute allowedRoles={["Conductor"]}><Home /></RoleRoute>} />
                <Route path="/maintenance" element={<RoleRoute allowedRoles={["Conductor"]}><MaintenanceOptionsPage /></RoleRoute>} />
                <Route path="/supervisor" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorDashboardPage /></RoleRoute>} />
                <Route path="/supervisor/drivers" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorDriverProgressPage /></RoleRoute>} />
                <Route path="/supervisor/assignments" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorVehicleAssignmentsPage /></RoleRoute>} />
                <Route path="/supervisor/users/new" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorCreateUserPage /></RoleRoute>} />
                <Route path="/supervisor/users" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorUsersPage /></RoleRoute>} />
                <Route path="/supervisor/users/:userId" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorUserDetailPage /></RoleRoute>} />
                <Route path="/supervisor/vehicles" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorVehiclesPage /></RoleRoute>} />
                <Route path="/supervisor/vehicles/new" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorVehicleFormPage /></RoleRoute>} />
                <Route path="/supervisor/vehicles/:vehicleId" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorVehicleFormPage /></RoleRoute>} />
                <Route path="/supervisor/incidents" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorIncidentsPage /></RoleRoute>} />
                <Route path="/supervisor/costs" element={<RoleRoute allowedRoles={["Supervisor", "Administrador"]}><SupervisorCostsPage /></RoleRoute>} />
                <Route path="/StartJourneyPage" element={<StartJourneyPage/> }/>
                <Route path="/inspections/:inspectionId" element={<InspectionDetailPage />} />
                <Route path="/inspections/:inspectionId/answers/:answerId" element={<InspectionAnswerDetailPage />} />
                <Route path="/trips/register" element={<RegisterTripPage />} />
                <Route path="/journey/checkout" element={<CheckoutJourneyPage />} />
                <Route path="/fuel" element={<FuelRegistrationPage />} />
                <Route path="/trip-incidents/new" element={<TripIncidentPage />} />
                <Route path="/accidents/reported/:accidentId" element={<AccidentReportedPage />} />
                <Route path="/accidents/:accidentId/complete" element={<AccidentFormPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/consultations" element={<ConsultationsPage />} />
                <Route path="/consultations/:category" element={<ConsultationListPage />} />
                <Route path="/consultations/:category/:id" element={<ConsultationDetailPage />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;
