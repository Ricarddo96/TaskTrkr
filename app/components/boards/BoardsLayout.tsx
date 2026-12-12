"use client";
import { SidebarProvider, useSidebar } from "@/app/contexts/SidebarContext";
import Sidebar from "../Sidebar";
import Navbar from "../Navbar";
import type { UserProfile } from "@/lib/profile";

export function BoardsLayoutClient({
  children,
  profile,
  search,
}: {
  children: React.ReactNode;
  profile: UserProfile;
  search?: React.ReactNode;
}) {
  const { isCollapsed } = useSidebar();

  return (
    <div className="relative min-h-screen flex">
      <div className="fixed top-0 left-0 right-0 z-20 w-full">
        <Navbar search={search} />
      </div>

      <Sidebar profile={profile} />

      <main
        className={`flex-1 pt-16 pb-10 px-8 min-h-screen transition-all duration-300 ease-in-out ml-0 ${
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
}: {
  children: React.ReactNode;
  profile: UserProfile;
  search?: React.ReactNode;
}) {
  return (
    <SidebarProvider>
      <BoardsLayoutClient profile={profile} search={search}>
        {children}
      </BoardsLayoutClient>
    </SidebarProvider>
  );
}
