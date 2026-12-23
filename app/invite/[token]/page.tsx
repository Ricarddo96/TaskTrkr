import type { Metadata } from "next";
import Link from "next/link";
import InviteAccept from "@/app/components/members/InviteAccept";
import StatusScreen, { statusActionClass } from "@/app/components/StatusScreen";
import { getSession } from "@/lib/authUser";
import { getInvitePreview, INVALID_INVITE_LINK } from "@/lib/boardMembers";

export const metadata: Metadata = {
  title: "Invitación a un tablero · TaskTrkr",
  // El token va en la URL: que no se envíe a otras webs ni se indexe
  referrer: "no-referrer",
  robots: { index: false },
};

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await getSession();

  // Sin sesión no se enseña nada del tablero. El login lleva a /boards, así que hay que
  // volver a abrir el enlace después.
  if (!session) {
    return (
      <StatusScreen
        title="Te han invitado a un tablero"
        description="Inicia sesión o crea una cuenta y vuelve a abrir este enlace para unirte."
      >
        <Link href="/login" className={statusActionClass}>Iniciar sesión</Link>
        <Link href="/signup" className={statusActionClass}>Crear cuenta</Link>
      </StatusScreen>
    );
  }

  const invite = await getInvitePreview(token);
  if (!invite) {
    return (
      <StatusScreen title="Enlace no válido" description={INVALID_INVITE_LINK}>
        <Link href="/boards" className={statusActionClass}>Ir a mis tableros</Link>
      </StatusScreen>
    );
  }

  return (
    <StatusScreen
      title="Te han invitado a un tablero"
      description={
        <>
          <strong>{invite.ownerName}</strong> te invita a «{invite.title}» como{" "}
          {invite.role === "Editor" ? "editor" : "lector (solo lectura)"}.
        </>
      }
    >
      <InviteAccept token={token} />
      <Link href="/boards" className={statusActionClass}>Ahora no</Link>
    </StatusScreen>
  );
}
