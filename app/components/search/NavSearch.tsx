"use client";
import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

/** Elemento buscable genérico (tablero, lista o tarjeta) */
export interface SearchItem {
  id: string;
  kind: "board" | "list" | "card";
  title: string;
  description?: string | null;
  /** Etiqueta secundaria a la derecha (p. ej. la lista de una tarjeta) */
  badge?: string;
  done?: boolean;
  /** Ids de las opciones de filtro que tiene el elemento (p. ej. etiquetas de una tarjeta) */
  tags?: string[];
  /** Ids con los que se evalúa el filtro, si no son solo `tags` (p. ej. también los de su lista) */
  filterTags?: string[];
}

/** Opción de filtro (p. ej. una etiqueta). Se pinta como un chip de color. */
export interface SearchFilterOption {
  id: string;
  /** Texto accesible */
  label: string;
  /** Texto visible en el chip; null = solo color */
  text: string | null;
  color: string;
}

/**
 * Filtro opcional que aparece en la cabecera del desplegable. Con alguna opción marcada,
 * solo se muestran los elementos que tengan al menos una (y basta con el filtro, sin texto).
 */
export interface SearchFilter {
  title: string;
  options: SearchFilterOption[];
  selected: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
}

const MAX_RESULTS = 8;
/** Con un filtro activo se quiere ver todo lo que coincide, no solo lo primero */
const MAX_FILTERED_RESULTS = 50;
const KIND_RANK: Record<SearchItem["kind"], number> = { board: 0, list: 1, card: 2 };
const noopSubscribe = () => () => {};

/** Minúsculas y sin tildes, devolviendo además el índice original de cada carácter */
function normalizeWithMap(text: string) {
  let normalized = "";
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const n = text[i].normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
    for (let j = 0; j < n.length; j++) {
      normalized += n[j];
      map.push(i);
    }
  }
  return { normalized, map };
}

const normalize = (text: string) => normalizeWithMap(text).normalized;

/** Resalta la coincidencia (ignorando tildes y mayúsculas) */
function highlight(text: string, query: string): ReactNode {
  if (!query) return text;
  const { normalized, map } = normalizeWithMap(text);
  const idx = normalized.indexOf(query);
  if (idx === -1) return text;
  const start = map[idx];
  const end = map[idx + query.length - 1] + 1;
  return (
    <>
      {text.slice(0, start)}
      <mark className="bg-amber-200/80 text-gray-900 rounded-sm px-0.5">{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}

/** Fragmento de la descripción centrado en la coincidencia */
function snippet(text: string, query: string) {
  const { normalized, map } = normalizeWithMap(text);
  const idx = normalized.indexOf(query);
  if (idx === -1) return text;
  const start = Math.max(0, map[idx] - 24);
  return (start > 0 ? "…" : "") + text.slice(start);
}

/** Hace scroll hasta un elemento y lo resalta brevemente */
export function scrollAndFlash(selector: string) {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  el.classList.remove("search-flash");
  void el.offsetWidth; // reinicia la animación si se pulsa dos veces
  el.classList.add("search-flash");
  setTimeout(() => el.classList.remove("search-flash"), 1800);
}

function KindIcon({ kind }: { kind: SearchItem["kind"] }) {
  const common = {
    className: "w-4 h-4 shrink-0 text-gray-400",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (kind === "board") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    );
  }
  if (kind === "list") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="7" height="18" rx="1.5" />
        <rect x="14" y="3" width="7" height="11" rx="1.5" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 10h10M7 14h6" />
    </svg>
  );
}

const KIND_LABEL: Record<SearchItem["kind"], string> = {
  board: "Tablero",
  list: "Lista",
  card: "Tarjeta",
};

export default function NavSearch({
  items,
  onSelect,
  placeholder,
  ariaLabel,
  filter,
}: {
  items: SearchItem[];
  onSelect: (item: SearchItem) => void;
  placeholder: string;
  ariaLabel: string;
  filter?: SearchFilter;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);

  // Mantiene la escritura fluida con muchos elementos
  const deferredQuery = useDeferredValue(query);
  const normalizedQuery = normalize(deferredQuery.trim());

  // Solo cuentan las opciones marcadas que siguen existiendo
  const selectedTags = useMemo(() => {
    if (!filter) return new Set<string>();
    const existing = new Set(filter.options.map((o) => o.id));
    return new Set(filter.selected.filter((id) => existing.has(id)));
  }, [filter]);
  const filterActive = selectedTags.size > 0;
  const optionsById = useMemo(
    () => new Map(filter?.options.map((o) => [o.id, o]) ?? []),
    [filter]
  );
  const limit = filterActive ? MAX_FILTERED_RESULTS : MAX_RESULTS;

  const { results, total } = useMemo(() => {
    if (!normalizedQuery && !filterActive) return { results: [], total: 0 };
    const all: Array<SearchItem & { inTitle: boolean }> = [];
    for (const item of items) {
      if (filterActive && !(item.filterTags ?? item.tags)?.some((t) => selectedTags.has(t))) continue;
      if (!normalizedQuery) {
        all.push({ ...item, inTitle: true });
        continue;
      }
      const inTitle = normalize(item.title).includes(normalizedQuery);
      const inDescription =
        !inTitle && !!item.description && normalize(item.description).includes(normalizedQuery);
      if (inTitle || inDescription) all.push({ ...item, inTitle });
    }
    // Primero coincidencias en el título; después tableros → listas → tarjetas
    all.sort(
      (a, b) => Number(b.inTitle) - Number(a.inTitle) || KIND_RANK[a.kind] - KIND_RANK[b.kind]
    );
    return { results: all.slice(0, limit), total: all.length };
  }, [items, normalizedQuery, filterActive, selectedTags, limit]);

  const hasFilterOptions = !!filter && filter.options.length > 0;
  const searching = query.trim().length > 0 || filterActive;
  // Con filtro disponible, el desplegable se abre al enfocar para poder elegir etiquetas
  const showDropdown = open && (searching || hasFilterOptions);
  // Los resultados pueden encogerse mientras se escribe: acotamos el índice activo
  const current = Math.min(activeIndex, Math.max(results.length - 1, 0));

  // Posición del desplegable (en portal: el navbar tiene backdrop-filter, que rompe `fixed`)
  useEffect(() => {
    if (!showDropdown) return;
    const update = () => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(Math.max(rect.width, 320), window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      setPosition({ top: rect.bottom + 8, left, width });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [showDropdown]);

  // Cerrar al hacer click fuera
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (wrapperRef.current?.contains(t) || dropdownRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Atajo: "/" enfoca el buscador (si no se está escribiendo en otro campo)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const select = (item: SearchItem) => {
    setOpen(false);
    inputRef.current?.blur();
    onSelect(item);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActiveIndex(results.length ? (current + 1) % results.length : 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(results.length ? (current - 1 + results.length) % results.length : 0);
    } else if (e.key === "Enter") {
      const target = results[current];
      if (target) {
        e.preventDefault();
        select(target);
      }
    } else if (e.key === "Escape") {
      if (query) {
        setQuery("");
      } else {
        inputRef.current?.blur();
      }
      setOpen(false);
    }
  };

  const optionId = (item: SearchItem) => `${listboxId}-${item.kind}-${item.id}`;
  const activeId = showDropdown && results[current] ? optionId(results[current]) : undefined;

  return (
    <div ref={wrapperRef} className="relative w-full max-w-md">
      <svg
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/70"
        viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.5-3.5" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        autoComplete="off"
        spellCheck={false}
        className={`nav-search-input w-full h-9 pl-9 ${filterActive ? "pr-20" : "pr-9"} rounded-full text-sm text-white placeholder-white/60 dark:placeholder-white/90 bg-white/10 dark:bg-black/20 border border-white/20 backdrop-blur-sm transition-colors focus:outline-none focus:bg-white/20 dark:focus:bg-black/30 focus:border-white/40`}
      />
      {/* Filtro activo: se ve aunque el desplegable esté cerrado */}
      {filterActive && (
        <span
          className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 flex items-center -space-x-1"
          title={`Filtrando por ${selectedTags.size} ${selectedTags.size === 1 ? "etiqueta" : "etiquetas"}`}
        >
          {[...selectedTags].slice(0, 4).map((id) => (
            <span
              key={id}
              className="w-3 h-3 rounded-full ring-2 ring-white/40"
              style={{ backgroundColor: optionsById.get(id)?.color }}
            />
          ))}
          {selectedTags.size > 4 && (
            <span className="pl-2 text-[11px] font-medium text-white/80">+{selectedTags.size - 4}</span>
          )}
        </span>
      )}
      {query || filterActive ? (
        <button
          type="button"
          onClick={() => {
            setQuery("");
            filter?.onClear();
            inputRef.current?.focus();
          }}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-white/70 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
          aria-label="Limpiar búsqueda"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      ) : (
        <kbd className="hidden md:inline-flex absolute right-3 top-1/2 -translate-y-1/2 items-center justify-center h-5 min-w-5 px-1 rounded border border-white/30 text-[11px] text-white/60 font-sans pointer-events-none">
          /
        </kbd>
      )}

      {isClient && showDropdown && position &&
        createPortal(
          <div
            ref={dropdownRef}
            className="nav-search-dropdown fixed z-9999 rounded-xl bg-white/85 dark:bg-gray-900/90 backdrop-blur-lg border border-white/60 dark:border-white/10 shadow-xl shadow-black/15 overflow-hidden"
            style={{ top: position.top, left: position.left, width: position.width }}
          >
            {hasFilterOptions && (
              <div className="px-3 pt-2.5 pb-2 border-b border-gray-200/70 dark:border-white/10">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    {filter.title}
                  </span>
                  {filterActive && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()} // no perder el foco del input
                      onClick={filter.onClear}
                      className="text-[11px] font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white cursor-pointer"
                    >
                      Quitar filtro
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-0.5" role="group" aria-label={filter.title}>
                  {filter.options.map((option) => {
                    const pressed = selectedTags.has(option.id);
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={pressed}
                        aria-label={option.label}
                        title={option.label}
                        onMouseDown={(e) => e.preventDefault()} // no perder el foco del input
                        onClick={() => {
                          filter.onToggle(option.id);
                          setActiveIndex(0);
                        }}
                        className={`inline-flex items-center h-6 max-w-40 rounded px-2 text-xs font-medium text-gray-900 transition-all cursor-pointer ${
                          option.text ? "" : "min-w-10"
                        } ${
                          pressed
                            ? "ring-2 ring-offset-1 ring-gray-700 ring-offset-white dark:ring-gray-100 dark:ring-offset-gray-900"
                            : filterActive
                              ? "opacity-50 hover:opacity-80"
                              : "hover:brightness-95"
                        }`}
                        style={{ backgroundColor: option.color }}
                      >
                        <span className="truncate">{option.text ?? ""}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {searching ? (
              <div className="px-3 pt-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400" aria-live="polite">
                {total === 0
                  ? "Sin coincidencias"
                  : `${total} ${total === 1 ? "coincidencia" : "coincidencias"}${total > limit ? ` · mostrando ${limit}` : ""}`}
              </div>
            ) : (
              <p className="px-3 py-2.5 text-xs text-gray-500 dark:text-gray-400">
                Escribe para buscar o elige etiquetas para filtrar las tarjetas.
              </p>
            )}
            {results.length > 0 && (
              <ul id={listboxId} role="listbox" className="max-h-[60vh] overflow-y-auto p-1.5 pt-0">
                {results.map((item, i) => (
                  <li
                    key={`${item.kind}-${item.id}`}
                    id={optionId(item)}
                    role="option"
                    aria-selected={i === current}
                    onMouseEnter={() => setActiveIndex(i)}
                    onMouseDown={(e) => e.preventDefault()} // no perder el foco del input
                    onClick={() => select(item)}
                    className={`px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                      i === current ? "bg-gray-800/[0.07] dark:bg-white/10" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span title={KIND_LABEL[item.kind]}>
                        <KindIcon kind={item.kind} />
                      </span>
                      {item.tags && item.tags.length > 0 && (
                        <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
                          {item.tags.slice(0, 4).map((t) => {
                            const option = optionsById.get(t);
                            return option ? (
                              <span key={t} className="w-2 h-2 rounded-full" style={{ backgroundColor: option.color }} />
                            ) : null;
                          })}
                        </span>
                      )}
                      <span className={`flex-1 text-sm font-medium truncate ${item.done ? "text-gray-500 dark:text-gray-400 line-through" : "text-gray-800 dark:text-gray-100"}`}>
                        {item.inTitle ? highlight(item.title, normalizedQuery) : item.title}
                      </span>
                      {item.badge && (
                        <span className="shrink-0 max-w-[40%] truncate text-[11px] font-medium text-gray-500 bg-gray-800/[0.06] dark:text-gray-300 dark:bg-white/10 rounded-full px-2 py-0.5">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    {!item.inTitle && item.description && (
                      <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 pl-6.5 truncate">
                        {highlight(snippet(item.description, normalizedQuery), normalizedQuery)}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {searching && total === 0 && (
              <p className="px-3 pb-3 text-sm text-gray-500 dark:text-gray-400">
                {deferredQuery.trim()
                  ? `Nada coincide con «${deferredQuery.trim()}»${filterActive ? " con esas etiquetas" : ""}.`
                  : "Ninguna tarjeta tiene esas etiquetas."}
              </p>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
