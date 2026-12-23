/*
 * Panel de miembros del tablero e invitaciones pendientes, con las Server Actions
 * sustituidas por stubs.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PendingInvitations from "@/app/components/boards/PendingInvitations";
import MembersPanel from "@/app/components/members/MembersPanel";
import type { MembersData } from "@/lib/boardMembers";
import { callsTo, impl, resetActions } from "./helpers/actions";

vi.mock("@/app/actions/boardMembers", async () => (await import("./helpers/actions")).stubs.boardMembers);
vi.mock("@/app/actions/friendship", async () => (await import("./helpers/actions")).stubs.friendship);
vi.mock("next/navigation", async () => (await import("./helpers/actions")).navigationModule);

const person = (id: string, name: string) => ({ id, name, avatarUrl: null });
const date = new Date("2026-12-01T10:00:00Z");
const data = (): MembersData => ({
  owner: person("o", "Olga"),
  visibility: "Private",
  members: [
    { ...person("e", "Edu"), role: "Editor", joinedAt: date },
    { ...person("v", "Vera"), role: "Viewer", joinedAt: date },
  ],
  pending: [{ ...person("p", "Paco"), role: "Viewer", invitedAt: date }],
  links: [{ id: "l1", role: "Editor", expiresAt: new Date("2027-01-01T00:00:00Z"), maxUses: 5, uses: 2 }],
});

function mount(opts: { isOwner: boolean; currentUserId: string; members?: MembersData }) {
  render(<MembersPanel boardId="b1" data={opts.members ?? data()} {...opts} />);
  fireEvent.click(screen.getByRole("button", { name: /^Miembros/ }));
  return screen.getByRole("dialog", { name: "Miembros del tablero" });
}
const click = (el: HTMLElement, name: string | RegExp) => fireEvent.click(within(el).getByRole("button", { name }));
const tab = (dialog: HTMLElement, name: RegExp) => fireEvent.click(within(dialog).getByRole("tab", { name }));
const select = (el: HTMLElement, label: string | RegExp, value: string) =>
  fireEvent.change(within(el).getByLabelText(label), { target: { value } });

beforeEach(() => resetActions());

describe("propietario", () => {
  it("abre refrescando los datos y lista propietario y miembros con su rol", () => {
    const dialog = mount({ isOwner: true, currentUserId: "o" });
    expect(callsTo("router.refresh")).toHaveLength(1);
    for (const name of ["Olga", "Edu", "Vera"]) expect(within(dialog).getByText(name)).toBeTruthy();
    expect(within(dialog).getByText("Propietario")).toBeTruthy();
    expect((within(dialog).getByLabelText("Rol de Edu") as HTMLSelectElement).value).toBe("Editor");
    expect((within(dialog).getByLabelText("Rol de Vera") as HTMLSelectElement).value).toBe("Viewer");
  });

  it("cambiar el rol llama a changeMemberRole y muestra el error", async () => {
    impl.changeMemberRole = async () => ({ ok: false, error: "Miembro no encontrado" });
    const dialog = mount({ isOwner: true, currentUserId: "o" });
    select(dialog, "Rol de Vera", "Editor");
    expect(callsTo("changeMemberRole")).toEqual([["b1", "v", "Editor"]]);
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Miembro no encontrado");
  });

  it("quitar pide confirmación", () => {
    const dialog = mount({ isOwner: true, currentUserId: "o" });
    const row = within(dialog).getByText("Edu").closest("li")!;
    click(row, "Quitar");
    expect(callsTo("removeMember")).toEqual([]);
    expect(within(row).getByText(/¿Quitar a esta persona/)).toBeTruthy();
    click(row, "Quitar");
    expect(callsTo("removeMember")).toEqual([["b1", "e"]]);
  });

  it("cambia la visibilidad", () => {
    const dialog = mount({ isOwner: true, currentUserId: "o" });
    select(dialog, "Visibilidad", "Workspace");
    expect(callsTo("setBoardVisibility")).toEqual([["b1", "Workspace"]]);
  });

  it("buscar e invitar usa el rol elegido", async () => {
    impl.searchUserByEmail = async () => ({ ok: true, data: person("n", "Nuria") });
    const dialog = mount({ isOwner: true, currentUserId: "o" });
    tab(dialog, /Invitar/);
    fireEvent.change(within(dialog).getByLabelText("Email de la persona a invitar"), {
      target: { value: "nuria@example.test" },
    });
    click(dialog, "Buscar");
    const result = await within(dialog).findByRole("group", { name: "Resultado de la búsqueda" });
    select(result, "Rol de la invitación", "Viewer");
    click(result, "Invitar");
    expect(callsTo("searchUserByEmail")).toEqual([["nuria@example.test"]]);
    expect(callsTo("inviteMember")).toEqual([["b1", "n", "Viewer"]]);
  });

  it("no ofrece invitar a quien ya es miembro o tiene una invitación pendiente", async () => {
    const dialog = mount({ isOwner: true, currentUserId: "o" });
    tab(dialog, /Invitar/);
    for (const [id, status] of [["e", "Ya es miembro"], ["p", "Invitación pendiente"]]) {
      impl.searchUserByEmail = async () => ({ ok: true, data: person(id, "X") });
      fireEvent.change(within(dialog).getByLabelText("Email de la persona a invitar"), {
        target: { value: `${id}@example.test` },
      });
      click(dialog, "Buscar");
      const result = await within(dialog).findByRole("group", { name: "Resultado de la búsqueda" });
      expect(within(result).getByText(status)).toBeTruthy();
      expect(within(result).queryByRole("button", { name: "Invitar" })).toBeNull();
    }
  });

  it("lista las invitaciones pendientes y permite cancelarlas", () => {
    const dialog = mount({ isOwner: true, currentUserId: "o" });
    tab(dialog, /Invitar/);
    const row = within(dialog).getByText("Paco").closest("li")!;
    click(row, "Cancelar invitación");
    click(row, "Cancelar invitación"); // confirmar
    expect(callsTo("removeMember")).toEqual([["b1", "p"]]);
  });

  it("crea un enlace, muestra la URL con el token una vez y permite revocar los vigentes", async () => {
    impl.createInviteLink = async () => ({ ok: true, data: { id: "l2", token: "tok123", expiresAt: date } });
    const dialog = mount({ isOwner: true, currentUserId: "o" });
    tab(dialog, /Invitar/);
    select(dialog, "Rol del enlace", "Viewer");
    select(dialog, "Duración del enlace", "30");
    click(dialog, "Crear enlace");
    const input = (await within(dialog).findByLabelText("Enlace de invitación")) as HTMLInputElement;
    expect(callsTo("createInviteLink")).toEqual([["b1", "Viewer", 30]]);
    expect(input.value).toMatch(/\/invite\/tok123$/);

    expect(within(dialog).getByText(/2\/5 usos/)).toBeTruthy();
    click(dialog, "Revocar");
    click(dialog, "Revocar"); // confirmar
    await waitFor(() => expect(callsTo("revokeInviteLink")).toEqual([["b1", "l1"]]));
  });
});

describe("miembro", () => {
  it("no ve controles de gestión, ni pestañas, ni la visibilidad", () => {
    const dialog = mount({ isOwner: false, currentUserId: "e" });
    expect(within(dialog).queryByRole("tab")).toBeNull();
    expect(within(dialog).queryByLabelText("Visibilidad")).toBeNull();
    expect(within(dialog).queryByLabelText("Rol de Vera")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Quitar" })).toBeNull();
    expect(within(dialog).getByText("Solo lectura")).toBeTruthy(); // rol de Vera, como texto
  });

  it("sale del tablero con confirmación y vuelve a /boards", async () => {
    const dialog = mount({ isOwner: false, currentUserId: "e" });
    // Solo su propia fila tiene el botón
    expect(within(dialog).getAllByRole("button", { name: "Salir del tablero" })).toHaveLength(1);
    click(dialog, "Salir del tablero");
    expect(callsTo("leaveBoard")).toEqual([]);
    click(dialog, "Salir del tablero");
    await waitFor(() => expect(callsTo("leaveBoard")).toEqual([["b1"]]));
    await waitFor(() => expect(callsTo("router.push")).toEqual([["/boards"]]));
  });

  it("si salir falla se queda y muestra el error", async () => {
    impl.leaveBoard = async () => ({ ok: false, error: "No eres miembro de este tablero" });
    const dialog = mount({ isOwner: false, currentUserId: "v" });
    click(dialog, "Salir del tablero");
    click(dialog, "Salir del tablero");
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/No eres miembro/);
    expect(callsTo("router.push")).toEqual([]);
  });
});

describe("invitaciones pendientes en /boards", () => {
  const invitations = [
    { boardId: "b1", title: "Proyecto", role: "Editor" as const, invitedAt: date, invitedBy: "Olga" },
    { boardId: "b2", title: "Otro", role: "Viewer" as const, invitedAt: date, invitedBy: null },
  ];

  it("muestra quién invita y con qué rol", () => {
    render(<PendingInvitations invitations={invitations} />);
    expect(screen.getByText(/Olga te invita como editor/)).toBeTruthy();
    expect(screen.getByText(/Te han invitado como lector/)).toBeTruthy();
  });

  it("aceptar y rechazar llaman a su acción con el tablero de esa fila", () => {
    render(<PendingInvitations invitations={invitations} />);
    const first = screen.getByText("Proyecto").closest("li")!;
    const second = screen.getByText("Otro").closest("li")!;
    click(first, "Aceptar");
    click(second, "Rechazar");
    expect(callsTo("acceptInvitation")).toEqual([["b1"]]);
    expect(callsTo("declineInvitation")).toEqual([["b2"]]);
  });

  it("muestra el error si falla", async () => {
    impl.acceptInvitation = async () => ({ ok: false, error: "Invitación no encontrada" });
    render(<PendingInvitations invitations={invitations} />);
    click(screen.getByText("Proyecto").closest("li")!, "Aceptar");
    expect((await screen.findByRole("alert")).textContent).toBe("Invitación no encontrada");
  });
});
