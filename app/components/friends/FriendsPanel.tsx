"use client";
import { useCallback, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  acceptFriendRequest,
  blockUser,
  cancelFriendRequest,
  rejectFriendRequest,
  removeFriend,
  searchUserByEmail,
  sendFriendRequest,
  unblockUser,
} from "@/app/actions/friendship";
import type { FriendsData, PublicUser } from "@/lib/friendship";
import { PersonCard, cardClass, errorClass, primaryClass, type RowAction } from "../people/PersonCard";
import SidePanel, { EmptyState, SegmentedTabs } from "../SidePanel";

type Tab = "friends" | "requests" | "blocked";
type RequestTab = "incoming" | "sent";

/** Botón de la barra lateral y panel de amigos. */
export default function FriendsPanel({ friends, incoming, sent, blocked }: FriendsData) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("friends");
  const [requestTab, setRequestTab] = useState<RequestTab>("incoming");
  const router = useRouter();
  const close = useCallback(() => setOpen(false), []);

  const openPanel = () => {
    setOpen(true);
    // No hay actualizaciones en vivo: al abrir se piden los datos otra vez
    router.refresh();
  };

  return (
    <>
      <button
        onClick={openPanel}
        className="shrink-0 w-full inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 active:scale-97 transition-all cursor-pointer"
      >
        <PeopleIcon className="w-4 h-4" />
        Amigos
        {incoming.length > 0 && (
          <span
            className="ml-auto min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-red-500 text-white text-xs font-semibold"
            aria-label={`${incoming.length} ${incoming.length === 1 ? "solicitud pendiente" : "solicitudes pendientes"}`}
          >
            {incoming.length}
          </span>
        )}
      </button>

      <SidePanel
        open={open}
        onClose={close}
        title="Amigos"
        label="Amigos"
        toolbar={
          <div className="px-5 space-y-3">
            <UserSearch friends={friends} incoming={incoming} sent={sent} blocked={blocked} />
            <SegmentedTabs
              label="Secciones"
              tabs={[
                { id: "friends", label: `Amigos (${friends.length})` },
                { id: "requests", label: `Solicitudes (${incoming.length + sent.length})` },
                { id: "blocked", label: `Bloqueados (${blocked.length})` },
              ]}
              value={tab}
              onChange={setTab}
            />
            {tab === "requests" && (
              <SegmentedTabs
                label="Tipo de solicitud"
                tabs={[
                  { id: "incoming", label: `Recibidas (${incoming.length})` },
                  { id: "sent", label: `Enviadas (${sent.length})` },
                ]}
                value={requestTab}
                onChange={setRequestTab}
              />
            )}
          </div>
        }
      >
        {tab === "friends" && (
          <People
            people={friends}
            empty="Todavía no tienes amigos"
            actions={(user) => [
              { label: "Eliminar", pending: "Eliminando...", confirm: "¿Eliminar de tus amigos?", run: () => removeFriend(user.id) },
              blockAction(user),
            ]}
          />
        )}
        {tab === "requests" && requestTab === "incoming" && (
          <People
            people={incoming}
            empty="No tienes solicitudes recibidas"
            actions={(user) => [
              { label: "Aceptar", pending: "Aceptando...", primary: true, run: () => acceptFriendRequest(user.id) },
              { label: "Rechazar", pending: "Rechazando...", run: () => rejectFriendRequest(user.id) },
              blockAction(user),
            ]}
          />
        )}
        {tab === "requests" && requestTab === "sent" && (
          <People
            people={sent}
            empty="No tienes solicitudes enviadas"
            actions={(user) => [
              { label: "Cancelar solicitud", pending: "Cancelando...", run: () => cancelFriendRequest(user.id) },
            ]}
          />
        )}
        {tab === "blocked" && (
          <People
            people={blocked}
            empty="No has bloqueado a nadie"
            actions={(user) => [
              { label: "Desbloquear", pending: "Desbloqueando...", run: () => unblockUser(user.id) },
            ]}
          />
        )}
      </SidePanel>
    </>
  );
}

const blockAction = (user: PublicUser): RowAction => ({
  label: "Bloquear",
  pending: "Bloqueando...",
  danger: true,
  confirm: "¿Bloquear a este usuario?",
  run: () => blockUser(user.id),
});

function People({
  people,
  empty,
  actions,
}: {
  people: (PublicUser & { sentAt?: Date })[];
  empty: string;
  actions: (user: PublicUser) => RowAction[];
}) {
  if (people.length === 0) {
    return <EmptyState text={empty} icon={<PeopleIcon className="w-10 h-10 mb-3 opacity-60" />} />;
  }
  return (
    <ul className="space-y-2">
      {people.map((user) => (
        <li key={user.id} className={cardClass}>
          <PersonCard user={user} sentAt={user.sentAt} actions={actions(user)} />
        </li>
      ))}
    </ul>
  );
}

/** Botón que corresponde a alguien encontrado, según las listas ya cargadas. */
function searchActions(user: PublicUser, lists: FriendsData): RowAction[] | string {
  const has = (people: PublicUser[]) => people.some((p) => p.id === user.id);
  if (has(lists.friends)) return "Ya sois amigos";
  if (has(lists.sent)) return "Solicitud enviada";
  if (has(lists.incoming)) {
    return [{ label: "Aceptar", pending: "Aceptando...", primary: true, run: () => acceptFriendRequest(user.id) }];
  }
  if (has(lists.blocked)) {
    return [{ label: "Desbloquear", pending: "Desbloqueando...", run: () => unblockUser(user.id) }];
  }
  return [{ label: "Enviar solicitud", pending: "Enviando...", primary: true, run: () => sendFriendRequest(user.id) }];
}

/** Solo busca al enviar el formulario: cada búsqueda gasta una de las 10 permitidas. */
function UserSearch(lists: FriendsData) {
  const [email, setEmail] = useState("");
  // undefined: sin buscar; null: no hay nadie con ese email
  const [found, setFound] = useState<PublicUser | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setFound(undefined);
    try {
      const result = await searchUserByEmail(email);
      if (result.ok) setFound(result.data);
      else setError(result.error);
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
    }
    setBusy(false);
  };

  const actions = found ? searchActions(found, lists) : [];

  return (
    <div>
      <form onSubmit={search} className="flex gap-2">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setFound(undefined);
            setError("");
          }}
          placeholder="Buscar por email exacto"
          aria-label="Email de la persona"
          className="flex-1 min-w-0 px-3 py-2 text-base sm:text-sm rounded-lg border border-gray-300 bg-white/80 text-gray-800 placeholder-gray-500 dark:bg-white/5 dark:border-white/20 dark:text-gray-100 dark:placeholder-gray-400 glass:bg-black/50 glass:text-white glass:placeholder-white/80 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button type="submit" disabled={busy} className={`${primaryClass} text-sm px-3`}>
          {busy ? "Buscando..." : "Buscar"}
        </button>
      </form>
      {error && <p role="alert" className={`mt-1 ${errorClass}`}>{error}</p>}
      {found === null && (
        <p role="status" className="mt-2 text-sm text-gray-500 dark:text-gray-400 glass:text-white">
          No hay ningún usuario con ese email
        </p>
      )}
      {found && (
        <div className={`mt-2 ${cardClass}`} role="group" aria-label="Resultado de la búsqueda">
          <PersonCard key={found.id} user={found} actions={typeof actions === "string" ? [] : actions} />
          {typeof actions === "string" && (
            <p className="mt-1 text-xs text-right text-gray-500 dark:text-gray-400 glass:text-white/90">{actions}</p>
          )}
        </div>
      )}
    </div>
  );
}

function PeopleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" />
      <path d="M16 4.8a3.5 3.5 0 010 6.4M17.5 14.8c2.3.6 3.6 2.4 4 5.2" />
    </svg>
  );
}
