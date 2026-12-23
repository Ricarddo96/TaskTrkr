/*
 * Panel de amigos en la barra lateral, con las Server Actions sustituidas por stubs.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BoardsLayoutClient } from "@/app/components/boards/BoardsLayout";
import { SidebarProvider } from "@/app/contexts/SidebarContext";
import type { FriendsData } from "@/lib/friendship";
import { callsTo, impl, resetActions } from "./helpers/actions";

vi.mock("@/app/actions/friendship", async () => (await import("./helpers/actions")).stubs.friendship);
vi.mock("@/app/actions/auth", () => ({ logout: vi.fn() }));
vi.mock("@/app/actions/profile", () => ({ updateProfile: vi.fn() }));
vi.mock("next/navigation", async () => (await import("./helpers/actions")).navigationModule);

const person = (id: string, name: string) => ({ id, name, avatarUrl: null });
const sentAt = new Date("2026-12-01T10:00:00Z");
const data = (): FriendsData => ({
  friends: [person("f", "Ana")],
  incoming: [{ ...person("i", "Iván"), sentAt }],
  sent: [{ ...person("s", "Sara"), sentAt }],
  blocked: [person("b", "Bruno")],
});
const empty: FriendsData = { friends: [], incoming: [], sent: [], blocked: [] };

const profile = { name: "Yo", email: "yo@example.test", bio: null, showInitials: false, avatarUrl: null };
const mount = (friends = data()) =>
  render(
    <SidebarProvider>
      <BoardsLayoutClient profile={profile} friends={friends}>
        contenido
      </BoardsLayoutClient>
    </SidebarProvider>
  );

/** Abre la barra lateral y el panel. */
function openPanel() {
  fireEvent.click(screen.getAllByRole("button", { name: /Abrir panel lateral/ })[0]);
  fireEvent.click(screen.getByRole("button", { name: /^Amigos/ }));
  return screen.getByRole("dialog", { name: "Amigos" });
}
const tab = (dialog: HTMLElement, name: RegExp) => fireEvent.click(within(dialog).getByRole("tab", { name }));
const click = (el: HTMLElement, name: string) => fireEvent.click(within(el).getByRole("button", { name }));
function search(dialog: HTMLElement, email: string) {
  fireEvent.change(within(dialog).getByLabelText("Email de la persona"), { target: { value: email } });
  click(dialog, "Buscar");
}

beforeEach(() => resetActions());

describe("aviso de solicitudes", () => {
  it("punto en los dos botones de menú solo si hay solicitudes recibidas", () => {
    mount();
    expect(screen.getAllByTestId("menu-dot")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /pendientes/ })).toHaveLength(2);
  });

  it("sin solicitudes recibidas no hay punto", () => {
    mount({ ...data(), incoming: [] });
    expect(screen.queryByTestId("menu-dot")).toBeNull();
  });
});

describe("listas", () => {
  it("abrir refresca los datos y muestra los amigos", () => {
    mount();
    const dialog = openPanel();
    expect(callsTo("router.refresh")).toHaveLength(1);
    expect(within(dialog).getByText("Ana")).toBeTruthy();
    expect(within(dialog).queryByRole("tab", { name: /Recibidas/ })).toBeNull();
  });

  it("recibidas y enviadas son subpestañas de solicitudes", () => {
    mount();
    const dialog = openPanel();
    tab(dialog, /^Solicitudes \(2\)/);
    const sub = within(dialog).getByRole("tablist", { name: "Tipo de solicitud" });
    expect(within(sub).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Recibidas (1)", "Enviadas (1)"]);
    expect(within(dialog).getByText("Iván")).toBeTruthy();
    tab(dialog, /^Enviadas/);
    expect(within(dialog).getByText("Sara")).toBeTruthy();
    expect(within(dialog).queryByText("Iván")).toBeNull();
  });

  it("cada botón llama a su acción", async () => {
    mount();
    const dialog = openPanel();
    const done = (name: string, id: string) => waitFor(() => expect(callsTo(name)).toEqual([[id]]));

    tab(dialog, /^Solicitudes/);
    click(dialog, "Aceptar");
    await done("acceptFriendRequest", "i");
    await waitFor(() => click(dialog, "Rechazar"));
    await done("rejectFriendRequest", "i");
    tab(dialog, /^Enviadas/);
    click(dialog, "Cancelar solicitud");
    await done("cancelFriendRequest", "s");
    tab(dialog, /^Bloqueados/);
    click(dialog, "Desbloquear");
    await done("unblockUser", "b");
  });

  it("eliminar y bloquear piden confirmación y muestran el error", async () => {
    impl.blockUser = async () => ({ ok: false, error: "No puedes bloquear a este usuario" });
    mount();
    const dialog = openPanel();

    click(dialog, "Eliminar");
    expect(callsTo("removeFriend")).toHaveLength(0);
    click(dialog, "Volver");
    click(dialog, "Bloquear");
    click(dialog, "Bloquear");
    expect((await within(dialog).findByRole("alert")).textContent).toBe("No puedes bloquear a este usuario");
    expect(callsTo("blockUser")).toEqual([["f"]]);
  });

  it("cada lista vacía tiene su mensaje", () => {
    mount(empty);
    const dialog = openPanel();
    expect(within(dialog).getByText("Todavía no tienes amigos")).toBeTruthy();
    tab(dialog, /^Solicitudes/);
    expect(within(dialog).getByText("No tienes solicitudes recibidas")).toBeTruthy();
    tab(dialog, /^Enviadas/);
    expect(within(dialog).getByText("No tienes solicitudes enviadas")).toBeTruthy();
    tab(dialog, /^Bloqueados/);
    expect(within(dialog).getByText("No has bloqueado a nadie")).toBeTruthy();
  });
});

describe("búsqueda", () => {
  const result = () => screen.findByRole("group", { name: "Resultado de la búsqueda" });
  const finds = (user: ReturnType<typeof person> | null) => {
    impl.searchUserByEmail = async () => ({ ok: true, data: user });
  };

  it("no busca mientras se escribe", () => {
    mount();
    const dialog = openPanel();
    fireEvent.change(within(dialog).getByLabelText("Email de la persona"), { target: { value: "a@b.co" } });
    expect(callsTo("searchUserByEmail")).toHaveLength(0);
  });

  it("a alguien nuevo se le puede enviar una solicitud", async () => {
    finds(person("n", "Nora"));
    mount();
    const dialog = openPanel();
    search(dialog, "nora@example.test");
    click(await result(), "Enviar solicitud");
    await waitFor(() => expect(callsTo("sendFriendRequest")).toEqual([["n"]]));
    expect(callsTo("searchUserByEmail")).toEqual([["nora@example.test"]]);
  });

  it.each([
    ["f", "Ya sois amigos"],
    ["s", "Solicitud enviada"],
  ])("según la relación (%s) informa sin botones", async (id, text) => {
    finds(person(id, "X"));
    mount();
    search(openPanel(), "x@example.test");
    const card = await result();
    expect(within(card).getByText(text)).toBeTruthy();
    expect(within(card).queryByRole("button")).toBeNull();
  });

  it.each([
    ["i", "Aceptar"],
    ["b", "Desbloquear"],
  ])("según la relación (%s) ofrece %s", async (id, button) => {
    finds(person(id, "X"));
    mount();
    search(openPanel(), "x@example.test");
    expect(within(await result()).getByRole("button", { name: button })).toBeTruthy();
  });

  it("sin resultado y con error", async () => {
    finds(null);
    mount();
    const dialog = openPanel();
    search(dialog, "x@example.test");
    expect((await within(dialog).findByRole("status")).textContent).toMatch(/ningún usuario/);

    impl.searchUserByEmail = async () => ({ ok: false, error: "Demasiadas búsquedas." });
    search(dialog, "y@example.test");
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Demasiadas búsquedas.");
  });
});
