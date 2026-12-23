"use client";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  changeMemberRole,
  createInviteLink,
  inviteMember,
  leaveBoard,
  removeMember,
  revokeInviteLink,
  setBoardVisibility,
} from "@/app/actions/boardMembers";
import { searchUserByEmail } from "@/app/actions/friendship";
import { INVITE_LINK_DAYS } from "@/lib/inviteLinkConfig";
import type { InviteLink, MembersData } from "@/lib/boardMembers";
import type { PublicUser } from "@/lib/friendship";
import {
  PersonCard,
  buttonClass,
  cardClass,
  errorClass,
  plainClass,
  primaryClass,
  type RowAction,
} from "../people/PersonCard";
import SidePanel, { EmptyState, SegmentedTabs } from "../SidePanel";

type Tab = "members" | "invite";
type Role = "Editor" | "Viewer";

const ROLE_LABEL: Record<Role, string> = { Editor: "Editor", Viewer: "Solo lectura" };
const dateFormatter = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });

const selectClass =
  "px-2 py-1 text-xs rounded-md border border-gray-300 bg-white/80 text-gray-800 dark:bg-gray-800 dark:border-white/20 dark:text-gray-100 glass:bg-black/50 glass:text-white glass:border-white/30 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50";

interface MembersPanelProps {
  boardId: string;
  currentUserId: string;
  isOwner: boolean;
  data: MembersData;
}

/** Botón de la barra lateral y panel de miembros del tablero. */
export default function MembersPanel({ boardId, currentUserId, isOwner, data }: MembersPanelProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("members");
  const router = useRouter();
  const close = useCallback(() => setOpen(false), []);

  const openPanel = () => {
    setOpen(true);
    // No hay actualizaciones en vivo: al abrir se piden los datos otra vez
    router.refresh();
  };

  const count = data.members.length + 1; // + el propietario

  return (
    <>
      <button
        onClick={openPanel}
        className="shrink-0 w-full inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 active:scale-97 transition-all cursor-pointer"
      >
        <PeopleIcon className="w-4 h-4" />
        Miembros
        <span className="ml-auto text-xs text-white/70" aria-label={`${count} ${count === 1 ? "persona" : "personas"}`}>
          {count}
        </span>
      </button>

      <SidePanel
        open={open}
        onClose={close}
        title="Miembros del tablero"
        label="Miembros del tablero"
        toolbar={
          isOwner ? (
            <div className="px-5">
              <SegmentedTabs
                label="Secciones"
                tabs={[
                  { id: "members", label: `Miembros (${count})` },
                  { id: "invite", label: `Invitar${data.pending.length ? ` (${data.pending.length})` : ""}` },
                ]}
                value={tab}
                onChange={setTab}
              />
            </div>
          ) : undefined
        }
      >
        {(!isOwner || tab === "members") && (
          <MembersTab boardId={boardId} currentUserId={currentUserId} isOwner={isOwner} data={data} />
        )}
        {isOwner && tab === "invite" && <InviteTab boardId={boardId} data={data} />}
      </SidePanel>
    </>
  );
}

// ───────────────────────── Miembros ─────────────────────────

function MembersTab({ boardId, currentUserId, isOwner, data }: MembersPanelProps) {
  const router = useRouter();
  return (
    <div className="space-y-4">
      {isOwner && <VisibilityControl boardId={boardId} value={data.visibility} />}

      <ul className="space-y-2">
        <li className={cardClass}>
          <PersonCard user={data.owner} subtitle="Propietario" actions={[]} />
        </li>
        {data.members.map((member) => (
          <li key={member.id}>
            {isOwner ? (
              <ManagedMember
                boardId={boardId}
                user={member}
                role={member.role}
                removeLabel="Quitar"
                removeConfirm="¿Quitar a esta persona del tablero?"
              />
            ) : (
              <div className={cardClass}>
                <PersonCard
                  user={member}
                  subtitle={ROLE_LABEL[member.role]}
                  actions={
                    member.id === currentUserId
                      ? [
                          {
                            label: "Salir del tablero",
                            pending: "Saliendo...",
                            danger: true,
                            confirm: "¿Salir de este tablero? Tendrán que volver a invitarte.",
                            run: async () => {
                              const result = await leaveBoard(boardId);
                              if (result.ok) router.push("/boards");
                              return result;
                            },
                          },
                        ]
                      : []
                  }
                />
              </div>
            )}
          </li>
        ))}
      </ul>
      {data.members.length === 0 && (
        <EmptyState
          text={isOwner ? "Aún no has invitado a nadie" : "No hay más miembros"}
          icon={<PeopleIcon className="w-10 h-10 mb-3 opacity-60" />}
        />
      )}
    </div>
  );
}

function VisibilityControl({ boardId, value }: { boardId: string; value: "Private" | "Workspace" }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const change = async (next: string) => {
    setBusy(true);
    setError("");
    try {
      const result = await setBoardVisibility(boardId, next);
      if (!result.ok) setError(result.error);
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
    }
    setBusy(false);
  };

  return (
    <div className={cardClass}>
      <label className="flex items-center justify-between gap-3 text-sm font-medium text-gray-800 dark:text-gray-100 glass:text-white">
        Visibilidad
        <select
          value={value}
          disabled={busy}
          onChange={(e) => change(e.target.value)}
          className={selectClass}
        >
          <option value="Private">Privado</option>
          <option value="Workspace">Mis amigos (solo lectura)</option>
        </select>
      </label>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 glass:text-white/90">
        {value === "Private"
          ? "Solo tú y los miembros pueden ver el tablero."
          : "Tus amigos también pueden verlo, sin editar. Para que editen, invítalos."}
      </p>
      {error && <p role="alert" className={`mt-1 ${errorClass}`}>{error}</p>}
    </div>
  );
}

/** Persona con selector de rol y botón de quitar (miembro o invitación pendiente). */
function ManagedMember({
  boardId,
  user,
  role,
  removeLabel,
  removeConfirm,
  subtitle,
}: {
  boardId: string;
  user: PublicUser;
  role: Role;
  removeLabel: string;
  removeConfirm: string;
  subtitle?: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const change = async (next: string) => {
    setBusy(true);
    setError("");
    try {
      const result = await changeMemberRole(boardId, user.id, next);
      if (!result.ok) setError(result.error);
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
    }
    setBusy(false);
  };

  return (
    <div className={cardClass}>
      <PersonCard
        user={user}
        subtitle={subtitle}
        control={
          <select
            aria-label={`Rol de ${user.name}`}
            value={role}
            disabled={busy}
            onChange={(e) => change(e.target.value)}
            className={selectClass}
          >
            <option value="Editor">{ROLE_LABEL.Editor}</option>
            <option value="Viewer">{ROLE_LABEL.Viewer}</option>
          </select>
        }
        actions={[
          {
            label: removeLabel,
            pending: "Quitando...",
            danger: true,
            confirm: removeConfirm,
            run: () => removeMember(boardId, user.id),
          },
        ]}
      />
      {error && <p role="alert" className={`mt-1 text-right ${errorClass}`}>{error}</p>}
    </div>
  );
}

// ───────────────────────── Invitar ─────────────────────────

function InviteTab({ boardId, data }: { boardId: string; data: MembersData }) {
  return (
    <div className="space-y-6">
      <section aria-label="Invitar por email" className="space-y-2">
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100 glass:text-white">Invitar a un usuario</h3>
        <UserInvite boardId={boardId} data={data} />
      </section>

      <section aria-label="Invitaciones pendientes" className="space-y-2">
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100 glass:text-white">
          Invitaciones pendientes ({data.pending.length})
        </h3>
        {data.pending.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400 glass:text-white/90">No hay invitaciones sin responder.</p>
        ) : (
          <ul className="space-y-2">
            {data.pending.map((invitee) => (
              <li key={invitee.id}>
                <ManagedMember
                  boardId={boardId}
                  user={invitee}
                  role={invitee.role}
                  subtitle={`Invitado el ${dateFormatter.format(new Date(invitee.invitedAt))}`}
                  removeLabel="Cancelar invitación"
                  removeConfirm="¿Cancelar esta invitación?"
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Enlaces de invitación" className="space-y-2">
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100 glass:text-white">Enlaces de invitación</h3>
        <InviteLinks boardId={boardId} links={data.links} />
      </section>
    </div>
  );
}

/** Solo busca al enviar el formulario: cada búsqueda gasta una de las 10 permitidas. */
function UserInvite({ boardId, data }: { boardId: string; data: MembersData }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("Editor");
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

  const status = !found
    ? null
    : data.members.some((m) => m.id === found.id)
      ? "Ya es miembro"
      : data.pending.some((m) => m.id === found.id)
        ? "Invitación pendiente"
        : found.id === data.owner.id
          ? "Es el propietario"
          : null;
  const actions: RowAction[] =
    found && !status
      ? [
          {
            label: "Invitar",
            pending: "Invitando...",
            primary: true,
            run: () => inviteMember(boardId, found.id, role),
          },
        ]
      : [];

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
          aria-label="Email de la persona a invitar"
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
          <PersonCard
            key={found.id}
            user={found}
            control={
              !status && (
                <select
                  aria-label="Rol de la invitación"
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                  className={selectClass}
                >
                  <option value="Editor">{ROLE_LABEL.Editor}</option>
                  <option value="Viewer">{ROLE_LABEL.Viewer}</option>
                </select>
              )
            }
            actions={actions}
          />
          {status && (
            <p className="mt-1 text-xs text-right text-gray-500 dark:text-gray-400 glass:text-white/90">{status}</p>
          )}
        </div>
      )}
    </div>
  );
}

function InviteLinks({ boardId, links }: { boardId: string; links: InviteLink[] }) {
  const [role, setRole] = useState<Role>("Editor");
  const [days, setDays] = useState<number>(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // El token solo se conoce al crearlo: se enseña una vez, hasta cerrar el panel
  const [created, setCreated] = useState<{ url: string; copied: boolean } | null>(null);

  const create = async () => {
    setBusy(true);
    setError("");
    setCreated(null);
    try {
      const result = await createInviteLink(boardId, role, days);
      if (result.ok) {
        setCreated({ url: `${window.location.origin}/invite/${result.data.token}`, copied: false });
      } else setError(result.error);
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
    }
    setBusy(false);
  };

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCreated({ ...created, copied: true });
    } catch {
      setError("No se pudo copiar: selecciona el enlace y cópialo a mano");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Rol del enlace" value={role} onChange={(e) => setRole(e.target.value as Role)} className={selectClass}>
          <option value="Editor">{ROLE_LABEL.Editor}</option>
          <option value="Viewer">{ROLE_LABEL.Viewer}</option>
        </select>
        <select aria-label="Duración del enlace" value={days} onChange={(e) => setDays(Number(e.target.value))} className={selectClass}>
          {INVITE_LINK_DAYS.map((d) => (
            <option key={d} value={d}>
              {d === 1 ? "Caduca en 1 día" : `Caduca en ${d} días`}
            </option>
          ))}
        </select>
        <button onClick={create} disabled={busy} className={`${primaryClass} ml-auto`}>
          {busy ? "Creando..." : "Crear enlace"}
        </button>
      </div>
      {error && <p role="alert" className={errorClass}>{error}</p>}

      {created && (
        <div className={cardClass}>
          <p className="text-xs text-gray-600 dark:text-gray-300 glass:text-white mb-1">
            Cualquiera con este enlace podrá unirse. No volverá a mostrarse: cópialo ahora.
          </p>
          <div className="flex gap-2">
            <input
              readOnly
              value={created.url}
              aria-label="Enlace de invitación"
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 px-2 py-1 text-xs rounded-md border border-gray-300 bg-white/80 text-gray-800 dark:bg-white/5 dark:border-white/20 dark:text-gray-100 glass:bg-black/50 glass:text-white"
            />
            <button onClick={copy} className={primaryClass}>
              {created.copied ? "Copiado" : "Copiar"}
            </button>
          </div>
        </div>
      )}

      {links.length > 0 && (
        <ul className="space-y-2">
          {links.map((link) => (
            <LinkRow key={link.id} boardId={boardId} link={link} />
          ))}
        </ul>
      )}
    </div>
  );
}

function LinkRow({ boardId, link }: { boardId: string; link: InviteLink }) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  const revoke = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await revokeInviteLink(boardId, link.id);
      if (!result.ok) setError(result.error);
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
    }
    setBusy(false);
    setConfirming(false);
  };

  return (
    <li className={cardClass}>
      <div className="flex items-center gap-2 text-sm">
        <div className="min-w-0 flex-1">
          <div className="font-medium text-gray-800 dark:text-gray-100 glass:text-white">{ROLE_LABEL[link.role]}</div>
          <div className="text-xs text-gray-500 dark:text-gray-400 glass:text-white/90">
            Caduca el {dateFormatter.format(new Date(link.expiresAt))} ·{" "}
            {link.maxUses === null ? `${link.uses} usos` : `${link.uses}/${link.maxUses} usos`}
          </div>
        </div>
        {confirming ? (
          <>
            <button onClick={() => setConfirming(false)} disabled={busy} className={plainClass}>Volver</button>
            <button onClick={revoke} disabled={busy} className={`${buttonClass} text-white bg-red-600 hover:bg-red-700`}>
              {busy ? "Revocando..." : "Revocar"}
            </button>
          </>
        ) : (
          <button onClick={() => setConfirming(true)} className={`${buttonClass} text-red-600 hover:bg-red-500/10 dark:text-red-400 glass:text-red-200`}>
            Revocar
          </button>
        )}
      </div>
      {error && <p role="alert" className={`mt-1 ${errorClass}`}>{error}</p>}
    </li>
  );
}

function PeopleIcon({ className }: { className?: string }): ReactNode {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" />
      <path d="M16 4.8a3.5 3.5 0 010 6.4M17.5 14.8c2.3.6 3.6 2.4 4 5.2" />
    </svg>
  );
}
