"use client";
import Link from "next/link";
import { useEffect } from "react";
import StatusScreen, { statusActionClass } from "./components/StatusScreen";

/** En producción, los errores del servidor llegan sin mensaje pero con un digest que aparece en sus logs. */
function getDigest(error: unknown) {
  return error instanceof Error && "digest" in error ? String(error.digest) : null;
}

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = getDigest(error);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusScreen
      title="Algo ha salido mal"
      description={
        <>
          <p>No hemos podido cargar esta página. Inténtalo de nuevo en unos segundos.</p>
          {digest && <p className="mt-2 text-xs text-white/80">Código: {digest}</p>}
        </>
      }
    >
      <button type="button" onClick={() => retry()} className={statusActionClass}>
        Reintentar
      </button>
      <Link href="/boards" className={statusActionClass}>
        Ir a mis tableros
      </Link>
    </StatusScreen>
  );
}
