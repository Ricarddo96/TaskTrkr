import { LABEL_COLORS, type LabelData } from "@/lib/labels";

/** Nombre accesible: el nombre de la etiqueta o, si no tiene, el de su color. */
export function labelText(label: Pick<LabelData, "name" | "color">) {
  return label.name ?? LABEL_COLORS[label.color].name;
}

/**
 * Etiqueta pintada con su color. `size="sm"` es la versión compacta de las tarjetas:
 * sin nombre se muestra como una barra de color.
 */
export default function LabelChip({
  label,
  size = "md",
  className = "",
}: {
  label: Pick<LabelData, "name" | "color">;
  size?: "sm" | "md";
  className?: string;
}) {
  const { hex } = LABEL_COLORS[label.color];
  const text = labelText(label);

  if (size === "sm" && !label.name) {
    return (
      <span
        className={`inline-block h-2 w-10 rounded-full ${className}`}
        style={{ backgroundColor: hex }}
        title={text}
        role="img"
        aria-label={`Etiqueta ${text}`}
      />
    );
  }

  return (
    <span
      className={`inline-flex items-center max-w-full truncate rounded font-medium text-gray-900 ${
        size === "sm" ? "h-4 px-1.5 text-[11px] leading-4" : "h-7 px-2.5 text-sm leading-7"
      } ${className}`}
      style={{ backgroundColor: hex }}
      title={text}
    >
      <span className="truncate">{label.name ?? ""}</span>
    </span>
  );
}
