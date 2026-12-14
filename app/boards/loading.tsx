import Navbar from "../components/Navbar";
import PageBackground from "../components/PageBackground";

/** Esqueleto de /boards. Repite los espaciados de BoardsLayout y SortableBoardsGrid. */
export default function BoardsLoading() {
  return (
    <>
      <PageBackground />
      <div className="fixed top-0 left-0 right-0 z-20 w-full">
        <Navbar />
      </div>
      <main className="pt-16 pb-10 px-8 min-h-screen md:ml-12">
        <div className="container mx-auto px-4 md:px-8 lg:px-12 py-10">
          <div className="flex flex-col gap-4 mt-3 mb-6 md:flex-row md:items-center md:justify-between">
            <h1 className="text-2xl md:text-3xl font-semibold text-white">Mis Tableros</h1>
            {/* Hueco del botón «Crear Tablero» */}
            <div className="h-[50px] md:h-[42px] md:w-40 rounded-lg bg-white/10" aria-hidden />
          </div>
          <p role="status" className="sr-only">Cargando tableros…</p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="aspect-video rounded-2xl bg-white/20 shadow-lg motion-safe:animate-pulse" />
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
