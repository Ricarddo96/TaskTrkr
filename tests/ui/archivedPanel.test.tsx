/*
 * Panel de archivados: su marco (drawer, pestañas, cierre) es el compartido SidePanel.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ArchivedPanel from "@/app/components/boards/ArchivedPanel";

vi.mock("@/app/actions/cards", () => ({ restoreCard: vi.fn(), deleteArchivedCard: vi.fn() }));
vi.mock("@/app/actions/lists", () => ({ restoreList: vi.fn(), deleteArchivedList: vi.fn() }));

const cards = [{ id: "c1", title: "Tarjeta vieja", archivedAt: null, list: { title: "Hecho", archived: false } }];

describe("ArchivedPanel", () => {
  it("abre, cambia de pestaña y cierra con Escape, el botón o el fondo", () => {
    render(<ArchivedPanel cards={cards} lists={[]} />);
    // Cerrado queda oculto para los lectores de pantalla
    expect(screen.queryByRole("dialog")).toBeNull();
    const open = () => fireEvent.click(screen.getByRole("button", { name: /Archivados/ }));

    open();
    expect(screen.getByRole("dialog", { name: "Elementos archivados" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Tarjetas (1)" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Tarjeta vieja")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Listas (0)" }));
    expect(screen.getByText("No hay listas archivadas")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    open();
    fireEvent.click(document.querySelector("[class$='__backdrop'], [class*='__backdrop ']")!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
