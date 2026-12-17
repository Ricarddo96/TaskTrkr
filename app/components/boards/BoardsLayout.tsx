"use client";
import { SidebarProvider, useSidebar } from "@/app/contexts/SidebarContext";
import Sidebar from "../Sidebar";
import Navbar from "../Navbar";
import type { UserProfile } from "@/lib/profile";

export function BoardsLayoutClient({
  children,
  profile,
  search,
  sidebar,
  contentClassName = "pt-16 pb-10 px-8",
}: {
  children: React.ReactNode;
  profile: UserProfile;
  search?: React.ReactNode;
  /** Opciones propias de la página en la barra lateral */
  sidebar?: React.ReactNode;
  /** Espaciado del contenido: un tablero necesita más ancho que la lista de tableros */
  contentClassName?: string;
}) {
  const { isCollapsed } = useSidebar();

  return (
    <div className="relative min-h-screen flex">
      <div className="fixed top-0 left-0 right-0 z-35 w-full">
        <Navbar search={search} />
      </div>

      <Sidebar profile={profile}>{sidebar}</Sidebar>

      <main
        className={`flex-1 min-w-0 ${contentClassName} min-h-screen transition-all duration-300 ease-in-out ml-0 ${
          isCollapsed ? "md:ml-12" : "md:ml-62"
        }`}
      >
        {children}
      </main>
    </div>
  );
}

export default function BoardsLayout({
  children,
  profile,
  search,
  sidebar,
  contentClassName,
}: {
  children: React.ReactNode;
  profile: UserProfile;
  search?: React.ReactNode;
  /** Opciones propias de la página en la barra lateral */
  sidebar?: React.ReactNode;
  contentClassName?: string;
}) {
  return (
    <SidebarProvider>
      <BoardsLayoutClient profile={profile} search={search} sidebar={sidebar} contentClassName={contentClassName}>
        {children}
      </BoardsLayoutClient>
    </SidebarProvider>
  );
}
