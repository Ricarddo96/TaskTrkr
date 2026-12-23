import Link from "next/link";

/**
 * Aviso en la barra lateral de las invitaciones a tableros sin responder (se responden en
 * /boards). Mismo distintivo que el de solicitudes de amistad; sin invitaciones no se pinta.
 */
export default function InvitationsLink({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Link
      href="/boards#invitations"
      className="shrink-0 w-full inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 active:scale-97 transition-all cursor-pointer"
    >
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 7l9 6 9-6" />
      </svg>
      Invitaciones
      <span
        className="ml-auto min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-red-500 text-white text-xs font-semibold"
        aria-label={`${count} ${count === 1 ? "invitación pendiente" : "invitaciones pendientes"}`}
      >
        {count}
      </span>
    </Link>
  );
}
