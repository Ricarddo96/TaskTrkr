import Image from "next/image";
import Link from "next/link";
import type { SharedBoard } from "@/lib/sharedBoards";

export type SharedBoardTile = Pick<SharedBoard, "id" | "title" | "role" | "ownerName"> & {
  bg: string | null;
};

const ROLE_LABEL: Record<SharedBoardTile["role"], string> = {
  editor: "Editor",
  viewer: "Solo lectura",
};

/**
 * Tableros de otros usuarios (/boards, «Compartidos conmigo»). Solo enlaces: no se pueden
 * reordenar, renombrar, borrar ni etiquetar desde aquí (eso es del propietario).
 */
export default function SharedBoardsGrid({ boards }: { boards: SharedBoardTile[] }) {
  return (
    <section aria-labelledby="shared-boards-title" className="mt-12">
      <h2 id="shared-boards-title" className="mb-6 text-xl md:text-2xl font-semibold text-white">
        Compartidos conmigo
      </h2>
      <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {boards.map((board) => (
          <li key={board.id} className="contents">
            <Link
              href={`/boards/${board.id}`}
              style={board.bg ? undefined : { backgroundColor: "rgba(30,30,30,0.8)" }}
              className="group relative z-10 rounded-2xl shadow-lg hover:shadow-2xl transition-shadow duration-200 ease-out flex flex-col aspect-video overflow-hidden"
            >
              {board.bg && (
                <>
                  <div className="absolute inset-0">
                    <Image
                      src={`/img/boards_bg/${board.bg}`}
                      alt=""
                      fill
                      className="object-cover pointer-events-none select-none"
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                      quality={70}
                      loading="lazy"
                    />
                  </div>
                  <div className="absolute inset-0 bg-linear-to-b from-black/30 to-black/50 dark:from-black/50 dark:to-black/70" aria-hidden />
                </>
              )}
              <span className="absolute top-3 left-4 rounded-full bg-black/40 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
                {ROLE_LABEL[board.role]}
              </span>
              <div className="flex-1" />
              <div className="absolute inset-x-0 bottom-0 px-6 py-4">
                <h3 className="text-xl font-normal text-white mb-1 line-clamp-2">{board.title}</h3>
                <span className="text-xs text-white/80">De {board.ownerName}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
