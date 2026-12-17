"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/actionResult";
import Navbar from "../Navbar";

const inputClass =
  "px-4 py-3 text-base border border-gray-300 rounded-lg text-gray-800 placeholder-gray-500 dark:border-white/25 dark:text-gray-100 dark:placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500";

interface AuthFormProps {
  title: string;
  submitLabel: string;
  /** Texto del botón mientras se espera la respuesta */
  pendingLabel: string;
  /** Server Action que valida las credenciales y crea la sesión */
  action: (email: string, password: string) => Promise<ActionResult>;
  /** Enlace a la otra pantalla (de login a registro y viceversa) */
  alternative: { question: string; label: string; href: string };
}

/** Pantalla de email y contraseña que comparten /login y /signup. */
export default function AuthForm({
  title,
  submitLabel,
  pendingLabel,
  action,
  alternative,
}: AuthFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await action(email, password);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.replace("/boards");
    } catch (err) {
      console.error("Error en la autenticación", err);
      setError("Error de conexión");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-svh flex items-center justify-center pt-16 px-4">
      {/* Video de fondo */}
      <video
        autoPlay
        loop
        muted
        playsInline
        className="fixed top-0 left-0 w-screen h-lvh object-cover -z-10"
        style={{ willChange: "transform" }}
      >
        <source src="/videos/background_loop_perfecto_240f.webm" type="video/webm" />
      </video>
      {/* Overlay oscuro para mejorar legibilidad */}
      <div className="fixed top-0 left-0 w-screen h-lvh bg-black/12 dark:bg-black/60 -z-10" />

      {/* Navbar fija en la parte superior */}
      <div className="fixed top-0 left-0 right-0 z-20 w-full">
        <Navbar />
      </div>

      {/* Contenido del formulario */}
      <div className="relative z-10 max-w-md w-full mx-auto p-6 backdrop-blur-sm rounded-lg shadow-2xl">
        <h1 className="text-2xl font-bold mb-4 text-center text-white">{title}</h1>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="email"
            placeholder="Correo electrónico"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className={inputClass}
          />
          <input
            type="password"
            placeholder="Contraseña"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className={inputClass}
          />
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-3 bg-gray-600 text-white rounded-lg shadow-sm hover:bg-gray-500 hover:shadow-md active:scale-97 active:bg-gray-500 transition-all duration-50 ease-in-out disabled:opacity-50 disabled:cursor-not-allowed font-medium cursor-pointer"
          >
            {loading ? pendingLabel : submitLabel}
          </button>
        </form>
        {error && (
          <p role="alert" className="mt-4 text-center text-sm text-red-500 dark:text-red-200">
            {error}
          </p>
        )}
        <p className="mt-4 text-center text-sm text-white/90">
          {alternative.question}{" "}
          <a href={alternative.href} className="font-medium text-white hover:underline">
            {alternative.label}
          </a>
        </p>
      </div>
    </div>
  );
}
