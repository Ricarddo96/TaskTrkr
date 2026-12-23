/*
 * Aviso de invitaciones a tableros en la barra lateral y en los botones de menú.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardsLayoutClient } from "@/app/components/boards/BoardsLayout";
import { SidebarProvider } from "@/app/contexts/SidebarContext";
import type { FriendsData } from "@/lib/friendship";

vi.mock("@/app/actions/friendship", async () => (await import("./helpers/actions")).stubs.friendship);
vi.mock("@/app/actions/auth", () => ({ logout: vi.fn() }));
vi.mock("@/app/actions/profile", () => ({ updateProfile: vi.fn() }));
vi.mock("next/navigation", async () => (await import("./helpers/actions")).navigationModule);

const noFriends: FriendsData = { friends: [], incoming: [], sent: [], blocked: [] };
const request = { id: "i", name: "Iván", avatarUrl: null, sentAt: new Date() };
const profile = { name: "Yo", email: "yo@example.test", bio: null, showInitials: false, avatarUrl: null };

const mount = (friends: FriendsData, pendingInvitations?: number) =>
  render(
    <SidebarProvider>
      <BoardsLayoutClient profile={profile} friends={friends} pendingInvitations={pendingInvitations}>
        contenido
      </BoardsLayoutClient>
    </SidebarProvider>
  );

describe("invitaciones pendientes", () => {
  it("con invitaciones: enlace con contador a /boards#invitations y punto en los dos botones de menú", () => {
    mount(noFriends, 2);
    const link = screen.getByRole("link", { name: /Invitaciones/ });
    expect(link.getAttribute("href")).toBe("/boards#invitations");
    expect(screen.getByLabelText("2 invitaciones pendientes").textContent).toBe("2");
    expect(screen.getAllByTestId("menu-dot")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /avisos pendientes/ })).toHaveLength(2);
  });

  it("una sola invitación va en singular", () => {
    mount(noFriends, 1);
    expect(screen.getByLabelText("1 invitación pendiente")).toBeTruthy();
  });

  it("sin invitaciones ni solicitudes no hay enlace ni punto", () => {
    mount(noFriends, 0);
    expect(screen.queryByRole("link", { name: /Invitaciones/ })).toBeNull();
    expect(screen.queryByTestId("menu-dot")).toBeNull();
  });

  it("solo solicitudes de amistad: punto, pero sin enlace de invitaciones", () => {
    mount({ ...noFriends, incoming: [request] });
    expect(screen.getAllByTestId("menu-dot")).toHaveLength(2);
    expect(screen.queryByRole("link", { name: /Invitaciones/ })).toBeNull();
  });
});
