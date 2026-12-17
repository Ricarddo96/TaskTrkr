import { describe, expect, it } from "vitest";
import { cardMatchesFilter, filterLists, hasAnyLabel } from "@/app/components/labels/labelFilter";
import { ActionError } from "@/lib/actionResult";
import {
  DEFAULT_LABEL_COLOR,
  FALLBACK_LABEL_COLOR,
  LABEL_COLOR_KEYS,
  LABEL_COLORS,
  LABEL_LIMITS,
  isLabelColor,
  normalizeLabelName,
  requireIdList,
  requireLabelColor,
  toLabelData,
} from "@/lib/labels";

// ── Utilidades de color (WCAG y CIE Lab) ──
const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const lab = (hex: string) => {
  const [r, g, b] = rgb(hex).map(channel);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const deltaE = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

describe("paleta de etiquetas", () => {
  const CHIP_TEXT = "#111827"; // text-gray-900 de LabelChip

  it("tiene 10 colores con nombre y hex válidos", () => {
    expect(LABEL_COLOR_KEYS).toHaveLength(10);
    for (const key of LABEL_COLOR_KEYS) {
      expect(LABEL_COLORS[key].hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(LABEL_COLORS[key].name.length).toBeGreaterThan(0);
    }
    expect(new Set(LABEL_COLOR_KEYS.map((k) => LABEL_COLORS[k].name)).size).toBe(10);
  });

  it.each(LABEL_COLOR_KEYS)("%s: el texto del chip es legible (WCAG AA >= 4.5)", (key) => {
    expect(contrast(LABEL_COLORS[key].hex, CHIP_TEXT)).toBeGreaterThanOrEqual(4.5);
  });

  it("todos los colores se distinguen entre sí (ΔE76 >= 20)", () => {
    for (const a of LABEL_COLOR_KEYS) {
      for (const b of LABEL_COLOR_KEYS) {
        if (a < b) expect(deltaE(LABEL_COLORS[a].hex, LABEL_COLORS[b].hex), `${a} / ${b}`).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it("los colores por defecto y de reserva existen", () => {
    expect(isLabelColor(DEFAULT_LABEL_COLOR)).toBe(true);
    expect(isLabelColor(FALLBACK_LABEL_COLOR)).toBe(true);
  });

  it("los colores antiguos ya no son válidos (los migró 20261217160000)", () => {
    for (const old of ["green", "yellow", "orange", "red", "purple", "blue", "sky", "lime", "pink", "black"]) {
      expect(isLabelColor(old)).toBe(false);
    }
  });
});

describe("validación", () => {
  it("isLabelColor no acepta propiedades heredadas ni otros tipos", () => {
    for (const v of ["toString", "constructor", "__proto__", "hasOwnProperty", undefined, null, 1, {}]) {
      expect(isLabelColor(v)).toBe(false);
    }
  });

  it("requireLabelColor lanza un ActionError", () => {
    expect(requireLabelColor("pine")).toBe("pine");
    expect(() => requireLabelColor("magenta")).toThrow(ActionError);
  });

  it("normalizeLabelName recorta, vacío -> null y respeta el máximo", () => {
    expect(normalizeLabelName(undefined)).toBeNull();
    expect(normalizeLabelName(null)).toBeNull();
    expect(normalizeLabelName("   ")).toBeNull();
    expect(normalizeLabelName("  Urgente ")).toBe("Urgente");
    expect(normalizeLabelName("a".repeat(LABEL_LIMITS.name))).toHaveLength(LABEL_LIMITS.name);
    expect(() => normalizeLabelName("a".repeat(LABEL_LIMITS.name + 1))).toThrow(/50/);
    expect(() => normalizeLabelName(5)).toThrow(/Nombre no válido/);
  });

  it("toLabelData cambia un color desconocido por el de reserva", () => {
    expect(toLabelData({ id: "1", name: "x", color: "green" }).color).toBe(FALLBACK_LABEL_COLOR);
    expect(toLabelData({ id: "1", name: null, color: "lake" })).toEqual({ id: "1", name: null, color: "lake" });
  });

  it("requireIdList exige un array de strings sin repetidos", () => {
    expect(requireIdList(["a", "b"])).toEqual(["a", "b"]);
    expect(requireIdList([])).toEqual([]);
    for (const bad of [["a", "a"], ["a", 1], "a", null, undefined]) {
      expect(() => requireIdList(bad)).toThrow(/Datos inválidos/);
    }
  });
});

describe("reglas del filtro (labelFilter)", () => {
  const data = [
    { id: "L1", labelIds: ["x"], cards: [{ id: "c1", labelIds: [] }, { id: "c2", labelIds: ["y"] }] },
    { id: "L2", labelIds: [], cards: [{ id: "c3", labelIds: ["x"] }, { id: "c4", labelIds: [] }] },
    { id: "L3", labelIds: [], cards: [{ id: "c5", labelIds: ["y"] }] },
    { id: "L4", labelIds: ["x"], cards: [] },
  ];

  it("lista que coincide entera, tarjetas sueltas y listas vacías ocultas", () => {
    const out = filterLists(data, new Set(["x"]));
    expect(out.map((l) => l.id)).toEqual(["L1", "L2", "L4"]);
    expect(out[0].cards.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(out[1].cards.map((c) => c.id)).toEqual(["c3"]);
    expect(out[0]).toBe(data[0]); // la lista que coincide no se copia
  });

  it("sin filtro devuelve el mismo array", () => {
    expect(filterLists(data, new Set())).toBe(data);
  });

  it("varias etiquetas se combinan con O", () => {
    expect(filterLists(data, new Set(["x", "y"])).map((l) => l.id)).toEqual(["L1", "L2", "L3", "L4"]);
  });

  it("hasAnyLabel / cardMatchesFilter", () => {
    expect(hasAnyLabel(["a", "b"], new Set(["b"]))).toBe(true);
    expect(hasAnyLabel([], new Set(["b"]))).toBe(false);
    expect(cardMatchesFilter({ labelIds: [] }, true, new Set(["x"]))).toBe(true);
    expect(cardMatchesFilter({ labelIds: [] }, false, new Set())).toBe(true);
    expect(cardMatchesFilter({ labelIds: ["z"] }, false, new Set(["x"]))).toBe(false);
  });
});
