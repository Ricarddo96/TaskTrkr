/** Fondo estático: la misma imagen que usa /boards como poster del vídeo. */
export default function PageBackground() {
  return (
    <div
      className="fixed top-0 left-0 w-screen h-lvh -z-10 bg-gray-700 bg-cover bg-center"
      style={{ backgroundImage: "url(/img/preload/pr-boards-bg.webp)" }}
      aria-hidden
    >
      <div className="absolute inset-0 bg-black/10 dark:bg-black/60" />
    </div>
  );
}
