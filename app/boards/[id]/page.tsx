import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { CARD_ORDER } from "@/lib/cardOrder";
import { LABEL_ORDER, toLabelData } from "@/lib/labels";
import { requirePageSession } from "@/lib/authUser";
import AddListButton from "@/app/components/lists/AddListButton";
import BoardsLayout from "@/app/components/boards/BoardsLayout";
import { getUserProfile } from "@/lib/profile";
import { getBoardBackgrounds, resolveBackground } from "@/lib/boardBackgrounds";
import BoardWithDragDrop from "@/app/components/boards/BoardWithDragDrop";
import ArchivedPanel from "@/app/components/boards/ArchivedPanel";
import { BoardSearchProvider } from "@/app/components/boards/BoardSearchContext";
import CardSearch from "@/app/components/boards/CardSearch";
import { BoardBackgroundProvider } from "@/app/components/boards/BoardBackgroundContext";
import BoardBackground from "@/app/components/boards/BoardBackground";
import BackgroundPicker from "@/app/components/boards/BackgroundPicker";
import { LabelsProvider } from "@/app/components/labels/LabelsContext";

export default async function BoardDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { userId } = await requirePageSession();
  const board = await prisma.board.findUnique({
    where: { id },
    include: {
      labels: {
        orderBy: LABEL_ORDER,
        select: { id: true, name: true, color: true },
      },
      lists: {
        where: { archived: false },
        orderBy: { order: "asc" },
        include: {
          labels: { orderBy: { createdAt: "asc" }, select: { labelId: true } },
          cards: {
            where: { archived: false },
            orderBy: CARD_ORDER,
            include: {
              // Solo los ids: los datos de cada etiqueta salen de board.labels
              labels: { orderBy: { createdAt: "asc" }, select: { labelId: true } },
            },
          },
        },
      },
    },
  });
  if (!board || board.ownerId !== userId) {
    // Mismo resultado si no existe o es de otro usuario: no revela qué ids existen
    notFound();
  }

  const [backgrounds, profile, archivedCards, archivedLists] = await Promise.all([
    getBoardBackgrounds(),
    getUserProfile(userId),
    prisma.card.findMany({
      where: { archived: true, list: { boardId: board.id } },
      orderBy: { archivedAt: "desc" },
      select: {
        id: true,
        title: true,
        archivedAt: true,
        list: { select: { title: true, archived: true } },
      },
    }),
    prisma.list.findMany({
      where: { boardId: board.id, archived: true },
      orderBy: { archivedAt: "desc" },
      select: {
        id: true,
        title: true,
        archivedAt: true,
        _count: { select: { cards: { where: { archived: false } } } },
      },
    }),
  ]);
  // El token es válido pero el usuario ya no existe
  if (!profile) {
    redirect("/login");
  }
  const bg = resolveBackground(board, backgrounds);

  const labels = board.labels.map(toLabelData);
  // Listas y tarjetas viajan al cliente con `labelIds` en vez de la tabla intermedia
  const lists = board.lists.map((list) => ({
    id: list.id,
    title: list.title,
    labelIds: list.labels.map((ll) => ll.labelId),
    cards: list.cards.map((card) => ({
      id: card.id,
      title: card.title,
      description: card.description,
      done: card.done,
      labelIds: card.labels.map((cl) => cl.labelId),
    })),
  }));

  return (
    <BoardSearchProvider initialLists={lists}>
    <LabelsProvider key={board.id} initialLabels={labels}>
    <BoardBackgroundProvider key={board.id} boardId={board.id} backgrounds={backgrounds} initial={bg}>
    <div
      className="min-h-svh relative"
      style={
        !bg ? { backgroundColor: "rgba(30,30,30,0.8)" } : undefined
      }
    >
      <BoardBackground />
      <div className="fixed top-17 left-0 right-0 h-30 bg-linear-to-b from-gray-600/30 dark:from-black/30 to-transparent pointer-events-none z-5"></div>
      <BoardsLayout profile={profile} search={<CardSearch />} sidebar={<BackgroundPicker />} contentClassName="">
      <div className="container mx-auto px-6 py-23 relative z-10">
        <div className="flex flex-col gap-4 mb-6 md:flex-row md:items-center md:justify-between">
          <h1 className="text-2xl md:text-3xl font-semibold text-white">{board.title}</h1>
          <div className="flex flex-wrap items-center gap-3">
            <ArchivedPanel cards={archivedCards} lists={archivedLists} />
            <AddListButton boardId={board.id} />
          </div>
        </div>
        <BoardWithDragDrop board={{ id: board.id, title: board.title, lists }} />
      </div>
      </BoardsLayout>
    </div>
    </BoardBackgroundProvider>
    </LabelsProvider>
    </BoardSearchProvider>
  );
}
