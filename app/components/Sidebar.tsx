"use client";
import { useState, type ReactNode } from "react";
import { useSidebar } from "../contexts/SidebarContext";
import Avatar from "./profile/Avatar";
import ThemeToggle from "./theme/ThemeToggle";
import { getDisplayName, getInitials } from "./profile/displayName";
import MenuDot from "./MenuDot";
import ProfileModal from "./profile/ProfileModal";
import type { UserProfile } from "@/lib/profile";

export default function Sidebar({
  profile,
  hasNotices = false,
  children,
}: {
  profile: UserProfile;
  /** Hay solicitudes de amistad o invitaciones a tableros sin responder */
  hasNotices?: boolean;
  /** Opciones propias de la página */
  children?: ReactNode;
}) {
  const { isCollapsed, toggleSidebar } = useSidebar();
  const [editing, setEditing] = useState(false);
  // Último perfil guardado: se muestra al instante mientras llegan los datos revalidados del servidor
  const [saved, setSaved] = useState<UserProfile | null>(null);
  const current = saved ?? profile;
  const fullName = getDisplayName(current.name, current.email);
  // También en el title y el alt: con iniciales, el nombre no debe asomar al pasar el ratón
  const displayName = current.showInitials ? getInitials(fullName) : fullName;

  return (
    <>
      <button
        onClick={toggleSidebar}
        className="fixed left-4 top-21 z-40 hidden md:flex items-center justify-center w-9 h-9 rounded-full hover:bg-gray-600/20 border active:scale-97 border-none text-white transition-all duration-150"
        aria-label={`${isCollapsed ? "Abrir" : "Cerrar"} panel lateral${hasNotices ? " (avisos pendientes)" : ""}`}
      >
        {hasNotices && <MenuDot />}
        <svg
          className="w-6 h-6"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 28 28"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2.5}
            d="M5 7h18M5 14h18M5 21h18"
          />
        </svg>
      </button>

      {/* Backdrop para móvil: empieza bajo el navbar (76px en móvil) para no taparlo */}
      {!isCollapsed && (
        <div
          className="fixed top-19 inset-x-0 bottom-0 z-20 bg-black/40 md:hidden"
          onClick={toggleSidebar}
          aria-hidden="true"
        />
      )}

      <aside
        // Cerrado sigue en el DOM: `inert` lo saca del foco y de los lectores de pantalla
        inert={isCollapsed}
        className={`fixed left-0 top-19 md:top-17 bottom-0 z-30 w-64 md:pt-14 backdrop-blur-2xl dark:bg-gray-950/50 shadow-lg transition-all duration-150 ease-in-out overflow-hidden ${
          isCollapsed ? "-translate-x-full" : "translate-x-0"
        }`}
      >
        <div className="p-4 px-4 space-y-4 text-white h-full flex flex-col overflow-y-auto">
          {/* Aquí puedes añadir el contenido de la sidebar */}
          {children}

          <div className="mt-auto shrink-0">
            <ThemeToggle />
          </div>

          {/* Perfil, anclado abajo */}
          <div className="shrink-0 pt-4 border-t border-white/15">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar src={current.avatarUrl} size={44} alt={`Avatar de ${displayName}`} />
              <div className="flex-1 min-w-0">
                <p className="font-semibold leading-tight truncate" title={displayName}>
                  {displayName}
                </p>
                {current.bio ? (
                  <p className="text-xs text-white/70 truncate" title={current.bio}>
                    {current.bio}
                  </p>
                ) : (
                  <p className="text-xs text-white/60 truncate">{current.email}</p>
                )}
              </div>
            </div>
            <button
              onClick={() => setEditing(true)}
              className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 active:scale-97 transition-all cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
              </svg>
              Editar perfil
            </button>
          </div>
        </div>
      </aside>

      {editing && (
        <ProfileModal
          profile={current}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setSaved(updated);
            setEditing(false);
          }}
        />
      )}
    </>
  );
}

