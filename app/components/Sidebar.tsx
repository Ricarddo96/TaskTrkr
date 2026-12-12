"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSidebar } from "../contexts/SidebarContext";
import Avatar from "./profile/Avatar";
import ProfileModal from "./profile/ProfileModal";
import type { UserProfile } from "@/lib/profile";

export default function Sidebar({ profile }: { profile: UserProfile }) {
  const { isCollapsed, toggleSidebar } = useSidebar();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  // Último perfil guardado: se muestra al instante mientras router.refresh() trae los datos del servidor
  const [saved, setSaved] = useState<UserProfile | null>(null);
  const current = saved ?? profile;
  const displayName = current.name || current.email.split("@")[0];

  return (
    <>
      <button
        onClick={toggleSidebar}
        className="fixed left-4 top-21 z-40 hidden md:flex items-center justify-center w-9 h-9 rounded-full hover:bg-gray-600/20 border active:scale-97 border-none text-white transition-all duration-150"
        aria-label={isCollapsed ? "Abrir panel lateral" : "Cerrar panel lateral"}
      >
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

      {/* Backdrop para móvil: empieza bajo el navbar (top-16) para no taparlo */}
      {!isCollapsed && (
        <div
          className="fixed top-16 inset-x-0 bottom-0 z-20 bg-black/40 md:hidden"
          onClick={toggleSidebar}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed left-0 top-16 h-[calc(100dvh-4rem)] z-30 w-64 backdrop-blur-2xl shadow-lg transition-all duration-150 ease-in-out overflow-hidden ${
          isCollapsed ? "-translate-x-full" : "translate-x-0"
        }`}
      >
        <div className="p-4 px-4 space-y-4 text-white h-full flex flex-col">
          {/* Aquí puedes añadir el contenido de la sidebar */}

          {/* Perfil, anclado abajo */}
          <div className="mt-auto pt-4 border-t border-white/15">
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
              tabIndex={isCollapsed ? -1 : 0}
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
            router.refresh();
          }}
        />
      )}
    </>
  );
}

