import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import Input from "../components/ui/input";
import { Button } from "../components/ui/Button";
import { authService } from "../services/auth.service";

export default function Login() {
    const navigate = useNavigate();
    const [cedula, setCedula] = useState("");
    const [password, setPassword] = useState("");
    const [mostrarClave, setMostrarClave] = useState(false);
    const [cargando, setCargando] = useState(false);
    const [mensajeError, setMensajeError] = useState("");
    const [mensajeExito, setMensajeExito] = useState("");

    const iniciarSesion = (
        event: FormEvent<HTMLFormElement>
    ): void => {
        event.preventDefault();

        setMensajeError("");
        setMensajeExito("");

        if (!cedula.trim()) {
            setMensajeError("Ingresa tu cédula.");
            return;
        }

        if (!password) {
            setMensajeError("Ingresa tu contraseña.");
            return;
        }

        setMostrarClave(false);
        setCargando(true);

        authService
            .login({
                cedula: cedula.trim(),
                password,
            })
            .then((respuesta) => {
                console.log(
                    "Respuesta del backend:",
                    respuesta
                );

                localStorage.setItem(
                    "token",
                    respuesta.token
                );

                localStorage.setItem(
                    "user",
                    JSON.stringify(respuesta.user)
                );

                navigate(respuesta.user.role === "Conductor" ? "/home" : "/supervisor", {
                    replace: true,
                });
            })
            .catch((error: unknown) => {
                if (error instanceof Error) {
                    setMensajeError(error.message);
                    return;
                }

                setMensajeError(
                    "Ocurrió un error al iniciar sesión."
                );
            })
            .finally(() => {
                setCargando(false);
            });
    };

    return (
        <main
            className="flex min-h-dvh items-center justify-center bg-white px-4 py-6"
        >
            <form
                onSubmit={iniciarSesion}
                acceptCharset="UTF-8"
                className="w-full max-w-md bg-white p-8 sm:border sm:rounded-2xl sm:border-gray-200 sm:shadow-lg"
            >
                <img
                    src="/ruta-aviario.png"
                    alt="Ruta Aviario"
                    className="-translate-y-24 mx-auto -mb-30 h-auto w-80 object-contain"
                />

                <div className="mb-6 text-center">
                    <h1 className="text-[30px] font-bold text-gray-700">
                        ¡Bienvenido de nuevo!
                    </h1>

                    <p className="mt-1 text-sm text-gray-400">
                        Inicia sesión para continuar
                    </p>
                </div>

                <div className="mx-auto w-full max-w-sm space-y-4">
                    <Input
                        value={cedula}
                        onChange={(value: string) => {
                            setCedula(value);
                            setMensajeError("");
                            setMensajeExito("");
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete="username"
                        placeholder="Cédula"
                        disabled={cargando}
                    />

                    <Input
                        value={password}
                        onChange={(value: string) => {
                            setPassword(value);
                            setMensajeError("");
                            setMensajeExito("");
                        }}
                        type={mostrarClave ? "text" : "password"}
                        rightIconLabel={mostrarClave ? "Ocultar contraseña" : "Mostrar contraseña"}
                        onRightIconClick={() => setMostrarClave(visible => !visible)}
                        rightIcon={
                            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"
                                fill="none" stroke="currentColor" strokeWidth="1.8"
                                strokeLinecap="round" strokeLinejoin="round">
                                {mostrarClave ? (
                                    <path d="M3 3l18 18M10 5.2A10 10 0 0 1 12 5c6.5 0 10 7 10 7a19 19 0 0 1-3 4M6 7a19 19 0 0 0-4 5s3.5 7 10 7a10 10 0 0 0 5-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                                ) : (
                                    <>
                                        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                                        <circle cx="12" cy="12" r="3" />
                                    </>
                                )}
                            </svg>
                        }
                        autoComplete="current-password"
                        placeholder="Contraseña"
                        disabled={cargando}
                    />

                    {mensajeError && (
                        <p
                            role="alert"
                            className="text-sm text-red-500"
                        >
                            {mensajeError}
                        </p>
                    )}

                    {mensajeExito && (
                        <p
                            role="status"
                            className="text-sm text-green-600"
                        >
                            {mensajeExito}
                        </p>
                    )}

                    <Button
                        type="submit"
                        disabled={cargando}
                        className="h-14 w-full bg-amber-400 text-gray-700 hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {cargando
                            ? "Iniciando sesión..."
                            : "Iniciar sesión"}
                    </Button>
                </div>
            </form>
        </main>
    );
}
