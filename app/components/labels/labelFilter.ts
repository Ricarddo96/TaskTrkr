/*
 * Reglas del filtro por etiqueta, compartidas por el tablero y el buscador para que
 * ambos muestren exactamente lo mismo:
 * - Una lista con alguna etiqueta marcada coincide entera: se ven todas sus tarjetas.
 * - En las demás listas solo se ven las tarjetas con alguna etiqueta marcada.
 * - Una lista que no coincide y no tiene tarjetas que coincidan se oculta.
 */

export function hasAnyLabel(labelIds: string[], filterIds: Set<string>) {
  return labelIds.some((id) => filterIds.has(id));
}

/** ¿Se ve la tarjeta con este filtro? (`listMatches`: su lista coincide entera) */
export function cardMatchesFilter(
  card: { labelIds: string[] },
  listMatches: boolean,
  filterIds: Set<string>
) {
  return filterIds.size === 0 || listMatches || hasAnyLabel(card.labelIds, filterIds);
}

/** Devuelve las listas visibles con sus tarjetas visibles. Sin filtro, las mismas listas. */
export function filterLists<L extends { labelIds: string[]; cards: C[] }, C extends { labelIds: string[] }>(
  lists: L[],
  filterIds: Set<string>
): L[] {
  if (filterIds.size === 0) return lists;
  const result: L[] = [];
  for (const list of lists) {
    if (hasAnyLabel(list.labelIds, filterIds)) {
      result.push(list);
      continue;
    }
    const cards = list.cards.filter((card) => hasAnyLabel(card.labelIds, filterIds));
    if (cards.length > 0) result.push({ ...list, cards });
  }
  return result;
}
