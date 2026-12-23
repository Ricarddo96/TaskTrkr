import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/authUser";
import { prisma } from "@/lib/prisma";
import BoardsLayout from "../components/boards/BoardsLayout";
import { getBoardBackgrounds, resolveBackground } from "@/lib/boardBackgrounds";
import AddNewBoard from "../components/boards/AddNewBoard";
import SortableBoardsGrid from "../components/boards/SortableBoardsGrid";
import BoardsSearch from "../components/boards/BoardsSearch";
import { getUserProfile } from "@/lib/profile";
import { getFriendsData } from "@/lib/friendship";
import { getSharedBoards } from "@/lib/sharedBoards";
import SharedBoardsGrid from "../components/boards/SharedBoardsGrid";
import PendingInvitations from "../components/boards/PendingInvitations";
import { getPendingInvitations } from "@/lib/boardMembers";
import { toLabelData, USER_LABEL_ORDER } from "@/lib/labels";
import { LabelsProvider } from "../components/labels/LabelsContext";
import { BoardTilesProvider } from "../components/boards/BoardTilesContext";

export default async function BoardsPage() {
  const { userId } = await requirePageSession();

  const boardsPromise = prisma.board.findMany({
    where: { ownerId: userId },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    include: {
      // Solo los ids: los datos de cada etiqueta salen de userLabels
      userLabels: { orderBy: { createdAt: "asc" }, select: { labelId: true } },
    },
  });
  const labelsPromise = prisma.userLabel.findMany({
    where: { userId },
    orderBy: USER_LABEL_ORDER,
    select: { id: true, name: true, color: true },
  });

  // Recuperamos las imágenes disponibles en la carpeta pública para
  // asignar una aleatoria a cada tarjeta.
  const [boards, labelRows, backgrounds, profile, friends, sharedRows, invitations] = await Promise.all([
    boardsPromise,
    labelsPromise,
    getBoardBackgrounds(),
    getUserProfile(userId),
    getFriendsData(userId),
    getSharedBoards(userId),
    getPendingInvitations(userId),
  ]);

  // El token es válido pero el usuario ya no existe
  if (!profile) {
    redirect("/login");
  }

  const tiles = boards.map((board) => ({
    id: board.id,
    title: board.title,
    createdLabel: new Date(board.createdAt).toLocaleDateString(),
    bg: resolveBackground(board, backgrounds),
    labelIds: board.userLabels.map((l) => l.labelId),
  }));
  const labels = labelRows.map(toLabelData);
  const shared = sharedRows.map((board) => ({
    id: board.id,
    title: board.title,
    role: board.role,
    ownerName: board.ownerName,
    bg: resolveBackground(board, backgrounds),
  }));

  return (
    <LabelsProvider initialLabels={labels}>
    <BoardTilesProvider initialBoards={tiles}>
      {/* Video de fondo con loop perfecto */}
      <video
        autoPlay
        loop
        muted
        playsInline
        className="fixed top-0 left-0 w-screen h-lvh object-cover -z-10"
        poster="/img/preload/pr-boards-bg.webp"
        style={{ willChange: "transform" }}
      >
        <source
          src="/videos/background_loop_perfecto_240f.webm"
          type="video/webm"
        />
      </video>

      {/* Overlay oscuro para mejorar legibilidad */}
      <div className="fixed top-0 left-0 w-screen h-lvh -z-10 bg-black/10 dark:bg-black/60" />

      <BoardsLayout profile={profile} friends={friends} pendingInvitations={invitations.length} search={<BoardsSearch />}>
        <div className="container mx-auto px-4 md:px-8 lg:px-12 py-10">
          {invitations.length > 0 && <PendingInvitations invitations={invitations} />}

          <div className="flex flex-col gap-4 mt-3 mb-6 md:flex-row md:items-center md:justify-between">
            <h1 className="text-2xl md:text-3xl font-semibold text-white">Mis Tableros</h1>
            <AddNewBoard />
          </div>
          

          {boards.length === 0 ? (
            <p className="text-white/90">
              No hay boards. Crea uno para empezar.
            </p>
          ) : (
            <SortableBoardsGrid />
          )}

          {shared.length > 0 && <SharedBoardsGrid boards={shared} />}
        </div>
      </BoardsLayout>
    </BoardTilesProvider>
    </LabelsProvider>
  );
}
