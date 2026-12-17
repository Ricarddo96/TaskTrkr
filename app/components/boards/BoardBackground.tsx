"use client";
import Image from "next/image";
import { useBoardBackground } from "./BoardBackgroundContext";

/** Imagen de fondo a pantalla completa del tablero. */
export default function BoardBackground() {
  const { current } = useBoardBackground();
  if (!current) return null;

  return (
    <div className="fixed top-0 left-0 w-screen h-lvh -z-10">
      <Image
        src={`/img/boards_bg/${current}`}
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
        className="absolute inset-0 bg-linear-to-b from-black/20 to-black/40 dark:from-black/60 dark:to-black/75"
        aria-hidden
      />
    </div>
  );
}
