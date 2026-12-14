import type { ReactNode } from "react";
import PageBackground from "./PageBackground";

export const statusActionClass =
  "px-4 py-2 rounded-lg text-sm font-medium text-white border border-white/20 bg-white/10 hover:bg-white/20 active:scale-97 transition-all cursor-pointer";

/** Pantalla completa con un mensaje y acciones. La comparten error.tsx y not-found.tsx. */
export default function StatusScreen({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="min-h-svh flex items-center justify-center px-4">
      <PageBackground />
      <div className="max-w-md w-full p-8 rounded-lg bg-black/60 backdrop-blur-sm shadow-2xl text-center text-white">
        <h1 className="text-2xl font-bold">{title}</h1>
        <div className="mt-3 text-white/90">{description}</div>
        <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>
      </div>
    </main>
  );
}
