import type { Metadata } from "next";
import Link from "next/link";
import StatusScreen, { statusActionClass } from "./components/StatusScreen";

export const metadata: Metadata = { title: "Página no encontrada · TaskTrkr" };

export default function NotFound() {
  return (
    <StatusScreen
      title="Página no encontrada"
      description="No existe o no tienes acceso a ella."
    >
      <Link href="/boards" className={statusActionClass}>
        Ir a mis tableros
      </Link>
    </StatusScreen>
  );
}
