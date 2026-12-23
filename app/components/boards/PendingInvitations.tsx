"use client";
import { useState } from "react";
import { acceptInvitation, declineInvitation } from "@/app/actions/boardMembers";
import type { PendingInvitation } from "@/lib/boardMembers";

const dateFormatter = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });

/** Invitaciones a tableros sin responder (/boards). Aceptar las pasa a «Compartidos conmigo». */
export default function PendingInvitations({ invitations }: { invitations: PendingInvitation[] }) {
  return (
    <section id="invitations" aria-labelledby="invitations-title" className="mb-10 scroll-mt-24">
      <h2 id="invitations-title" className="mb-4 text-xl md:text-2xl font-semibold text-white">
        Invitaciones ({invitations.length})
      </h2>
      <ul className="space-y-3">
        {invitations.map((invitation) => (
          <Invitation key={invitation.boardId} invitation={invitation} />
        ))}
      </ul>
    </section>
  );
}

function Invitation({ invitation }: { invitation: PendingInvitation }) {
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState("");

  const run = async (kind: "accept" | "decline") => {
    setBusy(kind);
    setError("");
    try {
      const result = await (kind === "accept" ? acceptInvitation : declineInvitation)(invitation.boardId);
      // Si sale bien, la página se revalida y esta fila desaparece
      if (!result.ok) setError(result.error);
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
    }
    setBusy(null);
  };

  return (
    <li className="rounded-xl bg-black/40 backdrop-blur-md border border-white/20 px-4 py-3 text-white shadow-lg">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium truncate">{invitation.title}</p>
          <p className="text-sm text-white/80">
            {invitation.invitedBy ? `${invitation.invitedBy} te invita` : "Te han invitado"} como{" "}
            {invitation.role === "Editor" ? "editor" : "lector (solo lectura)"} ·{" "}
            {dateFormatter.format(new Date(invitation.invitedAt))}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => run("accept")}
            disabled={busy !== null}
            className="px-3 py-1.5 rounded-lg text-sm font-medium bg-white/90 text-gray-900 hover:bg-white active:scale-97 transition-all cursor-pointer disabled:opacity-50"
          >
            {busy === "accept" ? "Aceptando..." : "Aceptar"}
          </button>
          <button
            onClick={() => run("decline")}
            disabled={busy !== null}
            className="px-3 py-1.5 rounded-lg text-sm font-medium border border-white/30 hover:bg-white/15 active:scale-97 transition-all cursor-pointer disabled:opacity-50"
          >
            {busy === "decline" ? "Rechazando..." : "Rechazar"}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    </li>
  );
}
