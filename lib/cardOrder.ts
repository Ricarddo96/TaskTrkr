import type { Prisma } from "@prisma/client";

/**
 * Orden de las tarjetas de una lista. La página y reorderCard deben usar el mismo: el índice
 * que envía el cliente es una posición en este orden. Los desempates cubren `order` repetidos.
 */
export const CARD_ORDER: Prisma.CardOrderByWithRelationInput[] = [
  { order: "asc" },
  { createdAt: "asc" },
  { id: "asc" },
];
