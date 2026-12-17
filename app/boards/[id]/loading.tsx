import Navbar from "@/app/components/Navbar";

const CARDS_PER_LIST = [3, 2, 4];

/** Esqueleto de un tablero. Fondo neutro: la imagen depende del tablero y aún no se conoce. */
export default function BoardLoading() {
  return (
    <div className="min-h-svh relative bg-gray-700 dark:bg-gray-900">
      <div className="fixed top-0 left-0 right-0 z-20 w-full">
        <Navbar />
      </div>
      {/* Mismo margen que BoardsLayout con la barra lateral cerrada */}
      <main className="md:ml-12">
      <div className="container mx-auto px-6 py-23">
        <p role="status" className="sr-only">Cargando tablero…</p>
        <div className="motion-safe:animate-pulse" aria-hidden>
          <div className="h-[42px] w-48 mb-6 rounded-lg bg-white/20" />
          <div className="flex flex-col gap-4 md:flex-row md:space-x-4 md:overflow-hidden items-start p-2">
            {CARDS_PER_LIST.map((cards, i) => (
              <div key={i} className="w-full md:w-[300px] md:min-w-[300px] p-4 space-y-3 rounded-lg bg-white/20 shadow-lg">
                <div className="h-6 w-32 rounded bg-white/30" />
                {Array.from({ length: cards }, (_, j) => (
                  <div key={j} className="h-12 rounded bg-white/20" />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      </main>
    </div>
  );
}
