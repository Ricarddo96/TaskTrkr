import { notFound } from "next/navigation";
import Image from "next/image";
import { prisma } from "@/lib/prisma";
import { requirePageSession } from "@/lib/authUser";
import AddListButton from "@/app/components/lists/AddListButton";
import Navbar from "@/app/components/Navbar";
import { getBoardBackgrounds, pickBackground } from "@/lib/boardBackgrounds";
import BoardWithDragDrop from "@/app/components/boards/BoardWithDragDrop";
import ArchivedPanel from "@/app/components/boards/ArchivedPanel";
import { BoardSearchProvider } from "@/app/components/boards/BoardSearchContext";
import CardSearch from "@/app/components/boards/CardSearch";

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
      lists: {
        where: { archived: false },
        orderBy: { order: "asc" },
        include: {
          cards: {
            where: { archived: false },
            orderBy: { order: "asc" },
          },
        },
      },
    },
  });
  if (!board || board.ownerId !== userId) {
    // Mismo resultado si no existe o es de otro usuario: no revela qué ids existen
    notFound();
  }

  const [backgrounds, archivedCards, archivedLists] = await Promise.all([
    getBoardBackgrounds(),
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
  const bg = pickBackground(board.id, backgrounds);

  const bgUrl = bg ? `/img/boards_bg/${bg}` : null;

  return (
    <BoardSearchProvider initialLists={board.lists}>
    <div
      className="min-h-svh relative"
      style={
        !bg ? { backgroundColor: "rgba(30,30,30,0.8)" } : undefined
      }
    >
      {bgUrl && (
        <div className="fixed top-0 left-0 w-screen h-lvh -z-10">
          <Image
            src={bgUrl}
            alt=""
            fill
            priority
            sizes="100vw"
            quality={75}
            className="object-cover"
            placeholder="blur"
            blurDataURL="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAiIGhlaWdodD0iMTAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9IjEwIiBoZWlnaHQ9IjEwIiBmaWxsPSIjMzMzIi8+PC9zdmc+"
          />
          <div
            className="absolute inset-0 bg-linear-to-b from-black/20 to-black/40"
            aria-hidden
          />
        </div>
      )}
      <div className="fixed top-17 left-0 right-0 h-30 bg-linear-to-b from-gray-600/30  to-transparent pointer-events-none z-5"></div>
      <div className="fixed top-0 left-0 right-0 z-20 w-full">
        <Navbar search={<CardSearch />} />
      </div>
      <div className="container mx-auto px-6 py-23 relative z-10">
        <div className="flex flex-col gap-4 mb-6 md:flex-row md:items-center md:justify-between">
          <h1 className="text-2xl md:text-3xl font-semibold text-white">{board.title}</h1>
          <div className="flex flex-wrap items-center gap-3">
            <ArchivedPanel cards={archivedCards} lists={archivedLists} />
            <AddListButton boardId={board.id} />
          </div>
        </div>
        <BoardWithDragDrop board={board} />
      </div>
    </div>
    </BoardSearchProvider>
  );
}
