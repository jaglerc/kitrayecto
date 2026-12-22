import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import DeleteAction from "../components/supervisor/DeleteAction";
import { deletionService } from "../services/deletion.service";

import { MileagePanel } from "../components/supervisor/MileagePanel";
import SupervisorSidebar from "../components/supervisor/SupervisorSidebar";
import vehicleIcon from "../icons/supervisor/vehicle.svg";
import { storageService } from "../services/storage.service";
import {
    supervisorVehiclesService,
    type DocumentStatus,
    type SupervisorVehicle,
    type SupervisorVehicleInput,
    type VehicleLegalDocumentInput,
    type VehicleType,
} from "../services/supervisor-vehicles.service";

const empty: SupervisorVehicleInput = {
    type: "camioneta", plate: "", transitLicense: null, brand: null, owner: null,
    currentMileage: null, oilControlEnabled: true, oilIntervalKm: 5000,
    oilWarningMarginKm: 500, oilReferenceMileage: null, fumigationRequired: false,
    fumigationFrequencyDays: null, lastFumigationDate: null,
    registrationDate: "",
};

const supervisorName = () => {
    try { return JSON.parse(localStorage.getItem("user") ?? "null")?.nombre ?? "Supervisor"; }
    catch { return "Supervisor"; }
};
const nullableNumber = (value: string): number | null => value === "" ? null : Number(value);

interface LegalDocumentDraft {
    number: string;
    type: string;
    provider: string;
    validFrom: string;
    expiresAt: string;
    price: string;
    file: File | null;
}

const emptyDocument = (): LegalDocumentDraft => ({
    number: "", type: "", provider: "", validFrom: "", expiresAt: "", price: "", file: null,
});

const calculateTechnicalRequirement = (registrationDate: string, type: VehicleType) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(registrationDate)) return { required: true, dueDate: null as string | null };
    const due = new Date(`${registrationDate}T00:00:00Z`);
    due.setUTCFullYear(due.getUTCFullYear() + (type === "motocicleta" || type === "motocarguero" ? 2 : 5));
    const dueDate = due.toISOString().slice(0, 10);
    return { required: new Date().toISOString().slice(0, 10) >= dueDate, dueDate };
};

export default function SupervisorVehicleFormPage() {
    const navigate = useNavigate();
    const { vehicleId } = useParams();
    const id = Number(vehicleId);
    const editing = Number.isInteger(id) && id > 0;
    const [form, setForm] = useState<SupervisorVehicleInput>(empty);
    const [vehicle, setVehicle] = useState<SupervisorVehicle | null>(null);
    const [loading, setLoading] = useState(editing);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [insurances, setInsurances] = useState<LegalDocumentDraft[]>([
        { ...emptyDocument(), type: "SOAT" },
    ]);
    const [technicalInspection, setTechnicalInspection] = useState<LegalDocumentDraft>(emptyDocument);
    const technicalRequirement = calculateTechnicalRequirement(form.registrationDate, form.type);

    useEffect(() => {
        if (!editing) return;
        supervisorVehiclesService.findById(id)
            .then((data) => { setVehicle(data); setForm(data); })
            .catch((reason) => setError(reason instanceof Error ? reason.message : "No fue posible consultar el vehículo"))
            .finally(() => setLoading(false));
    }, [editing, id]);

    const set = <K extends keyof SupervisorVehicleInput>(key: K, value: SupervisorVehicleInput[K]) =>
        setForm((current) => ({ ...current, [key]: value }));

    const uploadDocument = async (vehicleId: number, draft: LegalDocumentDraft, kind: "insurance" | "technical") => {
        if (!draft.file) throw new Error("Adjunta el documento PDF");
        const uploaded = await storageService.uploadFile(draft.file, "vehiculos", vehicleId);
        const input = draftToInput(draft, uploaded.objectKey);
        return kind === "insurance"
            ? supervisorVehiclesService.addInsurance(vehicleId, input)
            : supervisorVehiclesService.addTechnicalInspection(vehicleId, input);
    };

    const submit = async (event: React.FormEvent) => {
        event.preventDefault(); setSaving(true); setError(null); setSuccess(null);
        try {
            if (!editing) {
                const soat = insurances[0];
                if (!soat?.number || !soat.expiresAt || !soat.file) throw new Error("Completa y adjunta el SOAT del vehículo");
                const incompleteAdditional = insurances.slice(1).some((draft) => !draft.number || !draft.type.trim() || !draft.expiresAt || !draft.file);
                if (incompleteAdditional) throw new Error("Completa o elimina los seguros adicionales incompletos");
                const hasTechnicalData = Object.entries(technicalInspection).some(([key, value]) => key === "file" ? value !== null : value !== "");
                if (hasTechnicalData && (!technicalInspection.number || !technicalInspection.expiresAt || !technicalInspection.file)) {
                    throw new Error("Completa todos los datos de la revisión técnico-mecánica o déjala vacía");
                }
            }
            let result = editing ? await supervisorVehiclesService.update(id, form) : await supervisorVehiclesService.create(form);
            setVehicle(result); setForm(result);
            if (editing) {
                setSuccess("Vehículo actualizado correctamente");
            } else {
                navigate(`/supervisor/vehicles/${result.id}`, { replace: true });
                try {
                    for (const insurance of insurances) {
                        result = await uploadDocument(result.id, insurance, "insurance");
                        setVehicle(result); setForm(result);
                    }
                    if (technicalInspection.file) {
                        result = await uploadDocument(result.id, technicalInspection, "technical");
                        setVehicle(result); setForm(result);
                    }
                    setInsurances([{ ...emptyDocument(), type: "SOAT" }]); setTechnicalInspection(emptyDocument());
                    setSuccess("Vehículo y documentación registrados correctamente");
                } catch (documentError) {
                    setError(`El vehículo fue creado, pero no se completó toda la documentación: ${documentError instanceof Error ? documentError.message : "error al guardar documentos"}`);
                    setSuccess("Puedes completar el documento pendiente desde esta misma pantalla.");
                }
            }
        } catch (reason) { setError(reason instanceof Error ? reason.message : "No fue posible guardar"); }
        finally { setSaving(false); }
    };

    const toggleStatus = async () => {
        if (!vehicle) return;
        setSaving(true); setError(null);
        try {
            const result = await supervisorVehiclesService.updateStatus(vehicle.id, !vehicle.active);
            setVehicle(result); setForm(result); setSuccess(result.active ? "Vehículo activado" : "Vehículo desactivado");
        } catch (reason) { setError(reason instanceof Error ? reason.message : "No fue posible cambiar el estado"); }
        finally { setSaving(false); }
    };

    if (loading) return <div className="p-10 text-center">Consultando vehículo...</div>;

    return <div className="min-h-dvh bg-gray-50">
        <SupervisorSidebar name={supervisorName()} active="vehiculos" />
        <main className="px-4 py-6 md:ml-64 md:px-8 lg:px-10">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50"><img src={vehicleIcon} alt="" className="h-7 w-7" /></span><div><p className="text-xs font-medium uppercase tracking-wider text-amber-500">Gestión de vehículos</p><h1 className="text-2xl font-bold text-gray-900">{editing ? "Detalle del vehículo" : "Registrar vehículo"}</h1><p className="mt-1 text-sm text-gray-500">{editing ? "Consulta y actualiza su información y documentos." : "Registra la información y documentación del vehículo."}</p></div></div>
                <button type="button" onClick={() => navigate("/supervisor/vehicles")} className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-600">Volver a vehículos</button>
            </header>
            {error && <Message danger>{error}</Message>}{success && <Message>{success}</Message>}
            {vehicle && <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"><div><p className="text-lg font-bold text-gray-900">{vehicle.plate}</p><p className="mt-1 text-sm capitalize text-gray-500">{vehicle.type}{vehicle.brand ? ` · ${vehicle.brand}` : ""}</p></div><div className="flex items-center gap-3"><span className={`rounded-full px-3 py-1 text-xs font-semibold ${vehicle.active ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>{vehicle.active ? "Activo" : "Inactivo"}</span><button type="button" onClick={toggleStatus} disabled={saving} className={`rounded-lg px-4 py-2 text-sm font-semibold ${vehicle.active ? "border border-red-200 text-red-600" : "bg-emerald-600 text-white"}`}>{vehicle.active ? "Desactivar" : "Reactivar"}</button></div></section>}
            {vehicle && <MileagePanel key={vehicle.id} vehicle={vehicle} disabled={saving} onSaved={(value, corrected) => {
                const remaining = vehicle.nextOilChangeKm === null ? null : vehicle.nextOilChangeKm - value;
                setVehicle({
                    ...vehicle, currentMileage: value, corrected, oilRemainingKm: remaining,
                    oilStatus: !vehicle.oilControlEnabled ? "disabled" : remaining === null ? "pending"
                        : remaining <= 0 ? "overdue" : remaining <= (vehicle.oilWarningMarginKm ?? 0) ? "upcoming" : "ok",
                });
                set("currentMileage", value);
                setSuccess("Kilometraje actualizado. El ajuste quedó registrado en el historial.");
                setError(null);
            }} />}
            <form onSubmit={submit} className="mt-6 space-y-6">
                <Card title="Información del vehículo"><div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    <Field label="Tipo de vehículo *"><select value={form.type} onChange={(e) => set("type", e.target.value as VehicleType)} className="control"><option value="camioneta">Camioneta</option><option value="motocicleta">Motocicleta</option><option value="motocarguero">Motocarguero</option><option value="camión">Camión</option><option value="carro">Carro</option></select></Field>
                    <Field label="Placa *"><input required value={form.plate} onChange={(e) => set("plate", e.target.value)} className="control uppercase" /></Field>
                    <Field label="Fecha de matrícula *"><input required max={new Date().toISOString().slice(0, 10)} type="date" value={form.registrationDate} onChange={(e) => set("registrationDate", e.target.value)} className="control" /></Field>
                    {!editing && <Field label="Kilometraje inicial (opcional)"><input min={0} type="number" value={form.currentMileage ?? ""} onChange={(e) => set("currentMileage", nullableNumber(e.target.value))} placeholder="Se establecerá en la primera lectura" className="control" /></Field>}
                    <Field label="Marca"><input value={form.brand ?? ""} onChange={(e) => set("brand", e.target.value || null)} className="control" /></Field>
                    <Field label="Licencia de tránsito"><input value={form.transitLicense ?? ""} onChange={(e) => set("transitLicense", e.target.value || null)} className="control" /></Field>
                    <Field label="Propietario"><input value={form.owner ?? ""} onChange={(e) => set("owner", e.target.value || null)} className="control" /></Field>
                </div><p className="mt-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-700">Si no conoces el kilometraje, puede quedar pendiente. La primera inspección o registro autorizado establecerá la lectura inicial.</p></Card>

                <Card title="Control de cambio de aceite" description="Genera alertas usando el kilometraje acumulado del vehículo." toggle={<Toggle checked={form.oilControlEnabled} onChange={(value) => set("oilControlEnabled", value)} />}>
                    {form.oilControlEnabled && <div className="grid gap-4 md:grid-cols-3"><Field label="Intervalo de cambio (km) *"><input required min={500} type="number" value={form.oilIntervalKm ?? ""} onChange={(e) => set("oilIntervalKm", nullableNumber(e.target.value))} className="control" /></Field><Field label="Avisar cuando falten (km) *"><input required min={0} type="number" value={form.oilWarningMarginKm ?? ""} onChange={(e) => set("oilWarningMarginKm", nullableNumber(e.target.value))} className="control" /></Field><Field label="Kilometraje del último cambio"><input min={0} max={form.currentMileage ?? undefined} disabled={form.currentMileage === null} type="number" value={form.oilReferenceMileage ?? ""} onChange={(e) => set("oilReferenceMileage", nullableNumber(e.target.value))} placeholder={form.currentMileage === null ? "Registra primero el kilometraje" : "Vacío si no se conoce"} className="control disabled:bg-gray-100" /></Field></div>}
                    {vehicle?.oilControlEnabled && <Alert status={vehicle.oilStatus} text={vehicle.nextOilChangeKm === null ? "Falta registrar un cambio de aceite de referencia." : `Próximo cambio: ${vehicle.nextOilChangeKm.toLocaleString("es-CO")} km · ${vehicle.oilRemainingKm?.toLocaleString("es-CO")} km restantes.`} />}
                </Card>

                <Card title="Control de fumigación" description="La alerta se calcula por fecha y frecuencia." toggle={<Toggle checked={form.fumigationRequired} onChange={(value) => set("fumigationRequired", value)} />}>
                    {form.fumigationRequired && <div className="grid gap-4 md:grid-cols-2"><Field label="Frecuencia (días) *"><input required min={1} type="number" value={form.fumigationFrequencyDays ?? ""} onChange={(e) => set("fumigationFrequencyDays", nullableNumber(e.target.value))} className="control" /></Field><Field label="Última fumigación"><input type="date" value={form.lastFumigationDate ?? ""} onChange={(e) => set("lastFumigationDate", e.target.value || null)} className="control" /></Field></div>}
                    {vehicle?.fumigationRequired && <Alert status={vehicle.fumigationStatus} text={vehicle.nextFumigationDate ? `Próxima fumigación: ${vehicle.nextFumigationDate}` : "Falta registrar una fumigación de referencia."} />}
                </Card>

                <Card title="Exigencia de revisión técnico-mecánica" description="Se calcula automáticamente según el tipo de vehículo y su fecha de matrícula.">
                    <p className={`rounded-xl p-3 text-sm ${technicalRequirement.required ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700"}`}>
                        {!form.registrationDate
                            ? "Ingresa la fecha de matrícula para determinar cuándo corresponde la primera revisión."
                            : technicalRequirement.required
                                ? "Este vehículo ya requiere una revisión técnico-mecánica vigente para iniciar jornadas."
                                : `La primera revisión será exigible a partir del ${technicalRequirement.dueDate}.`}
                    </p>
                </Card>

                <LegalDocuments
                    busy={saving}
                    vehicle={vehicle}
                    insurances={insurances}
                    technicalInspection={technicalInspection}
                    onInsurancesChange={setInsurances}
                    onTechnicalChange={setTechnicalInspection}
                    onChange={(updated, message) => { setVehicle(updated); setForm(updated); setSuccess(message); setError(null); }}
                    onError={setError}
                />

                <footer className="flex justify-end rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"><button disabled={saving} className="w-full rounded-xl bg-amber-400 px-8 py-3 text-sm font-bold text-gray-900 hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">{saving ? "Guardando..." : editing ? "Guardar cambios" : "Registrar vehículo"}</button></footer>
            </form>
        </main>
    </div>;
}

function LegalDocuments({ vehicle, insurances, technicalInspection, onInsurancesChange, onTechnicalChange, onChange, onError, busy }: {
    busy: boolean;
    vehicle: SupervisorVehicle | null;
    insurances: LegalDocumentDraft[];
    technicalInspection: LegalDocumentDraft;
    onInsurancesChange: (drafts: LegalDocumentDraft[]) => void;
    onTechnicalChange: (draft: LegalDocumentDraft) => void;
    onChange: (vehicle: SupervisorVehicle, message: string) => void;
    onError: (message: string | null) => void;
}) {
    const saveExisting = async (draft: LegalDocumentDraft, kind: "insurance" | "technical") => {
        if (!vehicle || !draft.file) throw new Error("Adjunta el documento antes de guardar");
        const uploaded = await storageService.uploadFile(draft.file, "vehiculos", vehicle.id);
        return kind === "insurance"
            ? supervisorVehiclesService.addInsurance(vehicle.id, draftToInput(draft, uploaded.objectKey))
            : supervisorVehiclesService.addTechnicalInspection(vehicle.id, draftToInput(draft, uploaded.objectKey));
    };

    return <Card title="Documentación legal" description="Los documentos se guardan de forma privada y se abren mediante enlaces temporales.">
        {vehicle
            ? <div className="mb-5"><DocumentStatusBadge status={vehicle.documentationStatus} /><span className="ml-3 text-sm text-gray-600">{vehicle.availableForJourney ? "Disponible para iniciar jornada" : "No disponible para conductores hasta completar documentos vigentes"}</span></div>
            : <p className="mb-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">El SOAT es obligatorio. Puedes agregar otros seguros y la revisión técnico-mecánica durante el registro o posteriormente.</p>}
        <div className="grid gap-6 xl:grid-cols-2">
            {vehicle
                ? <LegalDocumentForm title="Agregar seguro" draft={insurances[0] ?? emptyDocument()} onDraftChange={(draft) => onInsurancesChange([draft])} includeProvider onSave={async () => { const draft = insurances[0] ?? emptyDocument(); const updated = await saveExisting(draft, "insurance"); onInsurancesChange([emptyDocument()]); onChange(updated, "Seguro registrado correctamente"); }} onError={onError} />
                : <div className="space-y-4">
                    {insurances.map((draft, index) => <div key={index} className="relative">
                        <LegalDocumentForm title={index === 0 ? "SOAT obligatorio" : `Seguro adicional ${index}`} draft={draft} onDraftChange={(next) => onInsurancesChange(insurances.map((item, itemIndex) => itemIndex === index ? next : item))} includeProvider required typeLocked={index === 0} onError={onError} />
                        {index > 0 && <button type="button" onClick={() => onInsurancesChange(insurances.filter((_, itemIndex) => itemIndex !== index))} className="mt-2 w-full rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600">Eliminar seguro</button>}
                    </div>)}
                    <button type="button" onClick={() => onInsurancesChange([...insurances, emptyDocument()])} className="w-full rounded-xl border border-amber-300 px-4 py-3 text-sm font-semibold text-amber-700">Agregar otro seguro</button>
                </div>}
            <LegalDocumentForm title="Revisión técnico-mecánica" draft={technicalInspection} onDraftChange={onTechnicalChange} onSave={vehicle ? async () => { const updated = await saveExisting(technicalInspection, "technical"); onTechnicalChange(emptyDocument()); onChange(updated, "Revisión técnico-mecánica registrada correctamente"); } : undefined} onError={onError} />
        </div>
        {vehicle && (
            <div className="mt-6 grid gap-6 xl:grid-cols-2">
                <History
                    title="Historial de seguros"
                    vehicle={vehicle}
                    kind="insurance"
                    busy={busy}
                    onChange={onChange}
                    onError={onError}
                    rows={vehicle.insurances.map((item) => ({
                        id: item.id,
                        name: `${item.policyType || "Seguro"} · ${item.policyNumber}`,
                        expiresAt: item.expiresAt,
                        status: item.status,
                        url: item.document?.downloadUrl,
                    }))}
                />
                <History
                    title="Historial técnico-mecánico"
                    vehicle={vehicle}
                    kind="technical-inspections"
                    busy={busy}
                    onChange={onChange}
                    onError={onError}
                    rows={vehicle.technicalInspections.map((item) => ({
                        id: item.id,
                        name: item.number,
                        expiresAt: item.expiresAt,
                        status: item.status,
                        url: item.document?.downloadUrl,
                    }))}
                />
            </div>
        )}
    </Card>;
}

function draftToInput(draft: LegalDocumentDraft, objectKey: string): VehicleLegalDocumentInput {
    return { number: draft.number, type: draft.type || null, provider: draft.provider || null, validFrom: draft.validFrom || null, expiresAt: draft.expiresAt, price: draft.price ? Number(draft.price) : null, objectKey, fileName: draft.file?.name ?? "documento.pdf" };
}

function LegalDocumentForm({ title, draft, onDraftChange, includeProvider = false, required = false, typeLocked = false, onSave, onError }: { title: string; draft: LegalDocumentDraft; onDraftChange: (draft: LegalDocumentDraft) => void; includeProvider?: boolean; required?: boolean; typeLocked?: boolean; onSave?: () => Promise<void>; onError: (message: string | null) => void }) {
    const [saving, setSaving] = useState(false);
    const setDraft = <K extends keyof LegalDocumentDraft>(key: K, value: LegalDocumentDraft[K]) => onDraftChange({ ...draft, [key]: value });
    const submit = async () => {
        if (!onSave) return;
        if (!draft.file) { onError("Adjunta el documento antes de guardar"); return; }
        setSaving(true); onError(null);
        try { await onSave(); }
        catch (reason) { onError(reason instanceof Error ? reason.message : "No fue posible guardar el documento"); }
        finally { setSaving(false); }
    };
    return <section className="rounded-2xl border p-5"><h3 className="font-bold">{title}</h3>{!required && !onSave && <p className="mt-1 text-xs text-gray-500">Opcional; puedes completarla después.</p>}<div className="mt-4 grid gap-3 sm:grid-cols-2"><Field label={`Número${required || onSave ? " *" : ""}`}><input value={draft.number} onChange={(e) => setDraft("number", e.target.value)} className="control" /></Field>{includeProvider && <><Field label={`Tipo de póliza${required ? " *" : ""}`}><input disabled={typeLocked} value={draft.type} onChange={(e) => setDraft("type", e.target.value)} className="control disabled:bg-gray-100" /></Field><Field label="Aseguradora"><input value={draft.provider} onChange={(e) => setDraft("provider", e.target.value)} className="control" /></Field></>}<Field label="Inicio de vigencia"><input type="date" value={draft.validFrom} onChange={(e) => setDraft("validFrom", e.target.value)} className="control" /></Field><Field label={`Vencimiento${required || onSave ? " *" : ""}`}><input type="date" value={draft.expiresAt} onChange={(e) => setDraft("expiresAt", e.target.value)} className="control" /></Field><Field label="Valor"><input min={0} type="number" value={draft.price} onChange={(e) => setDraft("price", e.target.value)} className="control" /></Field><Field label={`Documento PDF${required || onSave ? " *" : ""}`}><input key={draft.file?.name ?? "empty"} type="file" accept="application/pdf" onChange={(e) => setDraft("file", e.target.files?.[0] ?? null)} className="control" /></Field></div>{onSave && <button type="button" disabled={saving || !draft.number || !draft.expiresAt || !draft.file} onClick={submit} className="mt-4 w-full rounded-xl bg-amber-400 px-4 py-3 font-semibold disabled:opacity-50">{saving ? "Guardando documento..." : "Guardar documento"}</button>}</section>;
}

function History({ title, rows, vehicle, kind, busy, onChange, onError }: {
    title: string;
    rows: Array<{ id: number; name: string; expiresAt: string | null; status: DocumentStatus; url?: string }>;
    vehicle: SupervisorVehicle;
    kind: "insurance" | "technical-inspections";
    busy: boolean;
    onChange: (vehicle: SupervisorVehicle, message: string) => void;
    onError: (message: string | null) => void;
}) {
    async function refresh() {
        try {
            const updated = await supervisorVehiclesService.findById(vehicle.id);
            onChange(updated, "Eliminación completada. La limpieza de archivos se procesará automáticamente.");
        } catch {
            onError("La eliminación se completó. Recarga la página para consultar el estado actual.");
        }
    }

    const deleteTitle = kind === "insurance" ? "Eliminar seguro" : "Eliminar revisión técnico-mecánica";

    return (
        <section>
            <h3 className="mb-3 font-bold">{title}</h3>
            <div className="space-y-3">
                {rows.length === 0 && (
                    <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500">Sin registros.</p>
                )}
                {rows.map((row) => (
                    <article key={row.id} className="rounded-xl border p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="break-words font-medium">{row.name}</p>
                                <p className="mt-1 text-xs text-gray-500">
                                    Vence: {row.expiresAt ?? "Sin fecha"}
                                </p>
                            </div>
                            <DocumentStatusBadge status={row.status} />
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2">
                            {row.url && (
                                <a
                                    href={row.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-lg border px-3 py-2 text-sm font-semibold"
                                >
                                    Abrir PDF
                                </a>
                            )}
                            <DeleteAction
                                label={deleteTitle}
                                title={deleteTitle}
                                description={`Se eliminará ${row.name} del vehículo ${vehicle.plate}, junto con sus datos y archivos.`}
                                disabled={busy}
                                onDelete={() => deletionService.legalRecord(vehicle.id, kind, row.id)}
                                onDeleted={refresh}
                            />
                        </div>
                    </article>
                ))}
            </div>
        </section>
    );
}

function DocumentStatusBadge({ status }: { status: DocumentStatus }) { const styles = status === "expired" ? "bg-red-100 text-red-700" : status === "upcoming" ? "bg-amber-100 text-amber-700" : status === "valid" ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-700"; const text = status === "expired" ? "Vencido" : status === "upcoming" ? "Próximo a vencer" : status === "valid" ? "Vigente" : "Incompleto"; return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${styles}`}>{text}</span>; }
function Card({ title, description, toggle, children }: { title: string; description?: string; toggle?: React.ReactNode; children: React.ReactNode }) { return <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-start justify-between gap-4"><div><h2 className="text-base font-bold text-gray-900">{title}</h2>{description && <p className="mt-1 text-sm text-gray-500">{description}</p>}</div>{toggle}</div>{children}</section>; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="grid gap-2 text-sm font-medium text-gray-700"><span>{label}</span>{children}</label>; }
function Toggle({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) { return <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={`relative h-7 w-12 rounded-full transition ${checked ? "bg-amber-400" : "bg-gray-300"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${checked ? "left-6" : "left-1"}`} /></button>; }
function Alert({ status, text }: { status: string; text: string }) { const danger = status === "overdue"; const warning = status === "upcoming" || status === "pending"; return <p className={`mt-5 rounded-xl border p-3 text-sm ${danger ? "border-red-200 bg-red-50 text-red-700" : warning ? "border-amber-200 bg-amber-50 text-amber-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>{text}</p>; }
function Message({ danger = false, children }: { danger?: boolean; children: React.ReactNode }) { return <p className={`mt-5 rounded-xl border p-3 ${danger ? "border-red-200 bg-red-50 text-red-600" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>{children}</p>; }
