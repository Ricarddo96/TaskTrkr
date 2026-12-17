import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// APIs del navegador que jsdom no implementa y usan los componentes
Element.prototype.scrollIntoView = function () {};
if (!globalThis.CSS?.escape) {
  globalThis.CSS = { ...globalThis.CSS, escape: (s: string) => s.replace(/["\\]/g, "\\$&") } as typeof CSS;
}
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Sin `globals: true`, Testing Library no limpia sola entre tests
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
