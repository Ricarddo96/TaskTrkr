"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { acceptInviteLink } from "@/app/actions/boardMembers";
import { statusActionClass } from "../StatusScreen";

export default function InviteAccept({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const accept = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await acceptInviteLink(token);
      if (result.ok) {
        router.push(`/boards/${result.data.boardId}`);
        return;
      }
      setError(result.error);
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
    }
    setBusy(false);
  };

  return (
    <>
      <button onClick={accept} disabled={busy} className={`${statusActionClass} bg-white/20 disabled:opacity-50`}>
        {busy ? "Uniéndome..." : "Unirme al tablero"}
      </button>
      {error && (
        <p role="alert" className="w-full text-sm text-red-300">
          {error}
        </p>
      )}
    </>
  );
}
