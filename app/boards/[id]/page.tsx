import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { CARD_ORDER } from "@/lib/cardOrder";
import { LABEL_ORDER, toLabelData } from "@/lib/labels";
import { requirePageSession } from "@/lib/authUser";
import { getBoardAccess } from "@/lib/ownership";
import { countPendingInvitations, getMembersData } from "@/lib/boardMembers";
import { BoardSyncProvider } from "@/app/components/boards/BoardSyncContext";
import BoardEvents from "@/app/components/boards/BoardEvents";
import { getLatestEventId } from "@/lib/boardEvents";
import MembersPanel from "@/app/components/members/MembersPanel";
import { getDisplayName } from "@/app/components/profile/displayName";
import { BoardRoleProvider } from "@/app/components/boards/BoardRoleContext";
import AddListButton from "@/app/components/lists/AddListButton";
import BoardsLayout from "@/app/components/boards/BoardsLayout";
import { getUserProfile } from "@/lib/profile";
import { getFriendsData } from "@/lib/friendship";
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
  // Propietario, miembro que ya aceptó o amigo del propietario (visibilidad Workspace).
  // Mismo "no encontrado" si no existe o no tiene acceso: no revela qué ids existen.
  const access = await getBoardAccess(id, userId);
  if (!access) notFound();
  const { role, isMember } = access;
  const isOwner = role === "owner";
  const canEdit = role !== "viewer";

  const board = await prisma.board.findUnique({
    where: { id },
    include: {
      // Solo para mostrar «Compartido por»; el email nunca viaja al cliente
      owner: { select: { name: true, email: true } },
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
  // Se acaba de comprobar el acceso; solo falta si lo borraron entre las dos consultas
  if (!board) notFound();
  const ownerName = getDisplayName(board.owner.name, board.owner.email);

  const [backgrounds, profile, friends, pendingInvitations, membersData, lastEventId, archivedCards, archivedLists] = await Promise.all([
    getBoardBackgrounds(),
    getUserProfile(userId),
    getFriendsData(userId),
    countPendingInvitations(userId),
    // Quien solo ve el tablero por la visibilidad Workspace no es miembro: no ve la lista
    isOwner || isMember ? getMembersData(board.id, isOwner) : null,
    // Desde aquí se escuchan los cambios en vivo: lo anterior ya está en esta página
    getLatestEventId(board.id),
    // Lo archivado solo lo gestionan quienes pueden editar
    !canEdit ? [] : prisma.card.findMany({
      where: { archived: true, list: { boardId: board.id } },
      orderBy: { archivedAt: "desc" },
      select: {
        id: true,
        title: true,
        archivedAt: true,
        list: { select: { title: true, archived: true } },
      },
    }),
    !canEdit ? [] : prisma.list.findMany({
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
    <BoardRoleProvider key={board.id} role={role}>
    <BoardSyncProvider>
    <BoardEvents boardId={board.id} currentUserId={userId} after={lastEventId} />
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
      <BoardsLayout profile={profile} friends={friends} pendingInvitations={pendingInvitations} search={<CardSearch />} sidebar={
          <>
            {membersData && (
              <MembersPanel boardId={board.id} currentUserId={userId} isOwner={isOwner} data={membersData} />
            )}
            {canEdit && <BackgroundPicker />}
          </>
        } contentClassName="">
      <div className="container mx-auto px-6 py-23 relative z-10">
        <div className="flex flex-col gap-4 mb-6 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-semibold text-white">{board.title}</h1>
            {role !== "owner" && (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-white/80">
                Compartido por {ownerName}
                {role === "viewer" && (
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-medium text-white">
                    Solo lectura
                  </span>
                )}
              </p>
            )}
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-3">
              <ArchivedPanel cards={archivedCards} lists={archivedLists} />
              <AddListButton boardId={board.id} />
            </div>
          )}
        </div>
        <BoardWithDragDrop board={{ id: board.id, title: board.title, lists }} />
      </div>
      </BoardsLayout>
    </div>
    </BoardBackgroundProvider>
    </LabelsProvider>
    </BoardSearchProvider>
    </BoardSyncProvider>
    </BoardRoleProvider>
  );
}
