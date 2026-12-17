import { fireEvent, screen, within } from "@testing-library/react";

/** Atributos `title` dentro de un elemento (los chips de etiqueta llevan su nombre ahí). */
export const chipTitles = (el: HTMLElement) =>
  [...el.querySelectorAll("[title]")].map((e) => e.getAttribute("title"));

export const dialog = () => screen.queryByRole("dialog");

export const filterGroup = () => screen.queryByRole("group", { name: "Filtrar por etiqueta" });

/** Enfoca el buscador del Navbar y devuelve el grupo de chips de filtro. */
export function openFilter(searchLabel: string) {
  fireEvent.focus(screen.getByRole("combobox", { name: searchLabel }));
  return screen.getByRole("group", { name: "Filtrar por etiqueta" });
}

export function toggleFilter(searchLabel: string, labelText: string) {
  fireEvent.click(within(openFilter(searchLabel)).getByRole("button", { name: labelText }));
}
