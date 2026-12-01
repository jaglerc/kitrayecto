import { useEffect, useState } from "react";
import { useNavigate } from "react-router";

import Footer from "../components/ui/Footer";
import InspectionChecklistStep from "../components/ui/InspectionChecklistStep";
import JourneyHeader from "../components/ui/JourneyHeader";
import { inspectionService } from "../services/inspection.service";
import type {
    InspectionAnswer,
    InspectionTemplate,
} from "../services/inspection.service";
import { vehicleService } from "../services/vehicle.service";
import type { Vehicle } from "../services/vehicle.service";
import { offlineSyncService } from "../services/offline-sync.service";
import { storageService } from "../services/storage.service";

export default function StartJourneyPage() {
    const navigate = useNavigate();
    const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);

    const [templates, setTemplates] =
        useState<InspectionTemplate[]>([]);

    const [answers, setAnswers] =
        useState<Record<number, InspectionAnswer>>({});

    const [mileage, setMileage] = useState("");

    const [isLoadingTemplates, setIsLoadingTemplates] =
        useState(true);

    const [templatesError, setTemplatesError] =
        useState<string | null>(null);

    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [savedInspectionId, setSavedInspectionId] = useState<number | null>(null);

    useEffect(() => {
        let active = true;
        async function loadAssignment() {
            try {
                const vehicle = await vehicleService.findAssigned();
                if (!active) return;
                setSelectedVehicle(vehicle);
                if (vehicle) {
                    const checklist = await inspectionService.findTemplatesByVehicleType(vehicle.type);
                    if (active) setTemplates(checklist);
                }
            } catch (error) {
                if (active) setTemplatesError(error instanceof Error ? error.message : "No fue posible cargar la jornada");
            } finally {
                if (active) setIsLoadingTemplates(false);
            }
        }

        void loadAssignment();
        return () => { active = false; };
    }, []);

    const handleAnswerChange = (
        templateId: number,
        answer: InspectionAnswer
    ) => {
        setAnswers((currentAnswers) => ({
            ...currentAnswers,
            [templateId]: answer,
        }));
        setSaveError(null);
    };

    const isChecklistComplete =
        mileage !== "" &&
        Number.isInteger(Number(mileage)) &&
        Number(mileage) >= 0 &&
        templates.length > 0 &&
        templates.every((template) => {
            const answer = answers[template.id];
            return Boolean(
                answer &&
                (answer.status === "Sin novedad" || answer.observation.trim()) &&
                (answer.status !== "Crítica" || answer.evidenceFiles.length > 0)
            );
        });

    const saveChecklist = async () => {
        if (!selectedVehicle || !isChecklistComplete || isSaving) return;

        setIsSaving(true);
        setSaveError(null);
        try {
            const payload = {
                vehicleId: selectedVehicle.id,
                vehicle: selectedVehicle,
                operation: "Check_in" as const,
                mileage: Number(mileage),
                answers: templates.map((template) => {
                    const answer = answers[template.id];
                    return {
                        templateId: template.id,
                        status: answer.status,
                        observation: answer.observation,
                        files: answer.evidenceFiles.map((evidence) => evidence.file),
                    };
                }),
            };

            if (navigator.onLine) {
                const todayInspection = await inspectionService.findToday();
                if (todayInspection) {
                    navigate("/home");
                    return;
                }

                const uploadedAnswers = await Promise.all(
                    payload.answers.map(async ({ files, ...answer }) => ({
                        ...answer,
                        evidences: await Promise.all(files.map((file) =>
                            storageService.uploadFile(file, "inspecciones", payload.vehicleId)
                        )),
                    }))
                );
                const inspection = await inspectionService.create({
                    vehicleId: payload.vehicleId,
                    operation: payload.operation,
                    mileage: payload.mileage,
                    answers: uploadedAnswers,
                });
                setSavedInspectionId(inspection.id);
            } else {
                await offlineSyncService.enqueue("check-in", payload);
            }
            navigate("/home");
        } catch (requestError: unknown) {
            setSaveError(
                requestError instanceof Error
                    ? requestError.message
                    : "No fue posible registrar el checklist"
            );
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="relative mx-auto min-h-dvh w-full max-w-md bg-white">
            <JourneyHeader
                title="Iniciar mi jornada"
                onBack={() => navigate("/home")}
            />

            <main className="px-4 pb-28">
                {isLoadingTemplates && <p role="status" className="my-4 text-sm text-gray-600">Cargando jornada…</p>}
                {templatesError && <p role="alert" className="my-4 text-sm text-red-600">{templatesError}</p>}
                {!isLoadingTemplates && !templatesError && !selectedVehicle && (
                    <p className="my-4 rounded-lg bg-amber-50 p-4 text-sm text-gray-800">
                        No tienes un vehículo habilitado para iniciar la jornada. Consulta con supervisión.
                    </p>
                )}

                {selectedVehicle && !isLoadingTemplates && !templatesError && (
                    <InspectionChecklistStep
                        mode="check-in"
                        vehicle={selectedVehicle}
                        templates={templates}
                        answers={answers}
                        isLoading={isLoadingTemplates}
                        error={templatesError}
                        mileage={mileage}
                        onMileageChange={setMileage}
                        onAnswerChange={handleAnswerChange}
                    />
                )}

                {selectedVehicle && !isLoadingTemplates && !templatesError && (
                    <div className="mt-3 space-y-2">
                        {saveError && (
                            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">
                                {saveError}
                            </p>
                        )}

                        {savedInspectionId ? (
                            <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-center text-sm font-medium text-green-700">
                                Checklist #{savedInspectionId} registrado correctamente.
                            </div>
                        ) : (
                            <button
                                type="button"
                                onClick={() => void saveChecklist()}
                                disabled={!isChecklistComplete || isSaving}
                                className="flex w-full items-center justify-center gap-3 rounded-lg bg-amber-400 px-4 py-3 text-sm font-semibold text-gray-900 transition-colors hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {isSaving ? "Registrando..." : "Registrar checklist"}
                                {!isSaving && <span aria-hidden="true">→</span>}
                            </button>
                        )}

                        {!savedInspectionId && !isChecklistComplete && templates.length > 0 && (
                            <p className="text-center text-xs text-gray-500">
                                Responde todos los elementos y describe las novedades para continuar.
                            </p>
                        )}
                    </div>
                )}
            </main>

            <Footer />
        </div>
    );
}
