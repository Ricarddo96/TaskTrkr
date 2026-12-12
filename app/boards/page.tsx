import { cookies } from "next/headers";
import { verifyToken } from "@/lib/jwt";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import BoardsLayout from "../components/boards/BoardsLayout";
import { getBoardBackgrounds, pickBackground } from "@/lib/boardBackgrounds";
import AddNewBoard from "../components/boards/AddNewBoard";
import SortableBoardsGrid from "../components/boards/SortableBoardsGrid";
import BoardsSearch from "../components/boards/BoardsSearch";
import { getUserProfile } from "@/lib/profile";

export default async function BoardsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("token")?.value;

  if (!token) {
    redirect("/login");
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    redirect("/login");
  }

  const boardsPromise = prisma.board.findMany({
    where: { ownerId: decoded.userId },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
  });

  // Recuperamos las imágenes disponibles en la carpeta pública para
  // asignar una aleatoria a cada tarjeta.
  const [boards, backgrounds, profile] = await Promise.all([
    boardsPromise,
    getBoardBackgrounds(),
    getUserProfile(decoded.userId),
  ]);

  // El token es válido pero el usuario ya no existe
  if (!profile) {
    redirect("/login");
  }

  const tiles = boards.map((board) => ({
    id: board.id,
    title: board.title,
    createdLabel: new Date(board.createdAt).toLocaleDateString(),
    bg: pickBackground(board.id, backgrounds),
  }));

  return (
    <>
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
      <div className="fixed top-0 left-0 w-screen h-lvh -z-10 bg-black/10" />

      <BoardsLayout profile={profile} search={<BoardsSearch boards={tiles} />}>
        <div className="container mx-auto px-4 md:px-8 lg:px-12 py-10">
          <div className="flex flex-col gap-4 mt-3 mb-6 md:flex-row md:items-center md:justify-between">
            <h1 className="text-2xl md:text-3xl font-semibold text-white">Mis Tableros</h1>
            <AddNewBoard />
          </div>
          

          {boards.length === 0 ? (
            <p className="text-white/90">
              No hay boards. Crea uno para empezar.
            </p>
          ) : (
            <SortableBoardsGrid boards={tiles} />
          )}
        </div>
      </BoardsLayout>
    </>
  );
}
