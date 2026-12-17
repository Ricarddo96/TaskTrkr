import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

/*
 * Tres proyectos:
 * - unit: lógica pura (node).
 * - ui:   componentes React en jsdom, con las Server Actions sustituidas por stubs.
 * - db:   Server Actions reales contra la BD de DATABASE_URL. Crean usuarios temporales y los
 *         borran al terminar. No entran en `npm test`: se lanzan con `npm run test:db`.
 */
export default defineConfig({
  resolve: { alias: { "@": root } },
  // tsconfig usa "jsx": "react-jsx"; los tests no necesitan el plugin de React
  esbuild: { jsx: "automatic" },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "unit", environment: "node", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["tests/ui/**/*.test.tsx"],
          setupFiles: ["tests/setup/ui.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "db",
          environment: "node",
          include: ["tests/db/**/*.test.ts"],
          // Comparten BD: los scripts test:db y test:all los lanzan con --no-file-parallelism
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
