import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

// Sortieren per Ziehen am Griff (Maus, Finger) oder mit Pfeil hoch/runter auf dem Griff.
// ids steht in Anzeigereihenfolge. Mit group lässt sich nur innerhalb derselben Gruppe verschieben.
export function useReorder(ids: string[], onReorder: (ids: string[]) => void, group?: (id: string) => string) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const live = useRef({ ids, onReorder, group });
  live.current = { ids, onReorder, group };

  function place(id: string, target: string, after: boolean) {
    const { ids: all, onReorder: save } = live.current;
    const rest = all.filter((x) => x !== id);
    const at = rest.indexOf(target) + (after ? 1 : 0);
    const next = [...rest.slice(0, at), id, ...rest.slice(at)];
    if (next.some((x, i) => x !== all[i])) save(next);
  }
  const same = (a: string, b: string) => !live.current.group || live.current.group(a) === live.current.group(b);

  function start(e: PointerEvent, id: string) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    setDrag(id);
    document.body.classList.add("is-reordering");
    let hit: { id: string; after: boolean } | null = null;
    const move = (ev: globalThis.PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-rid]");
      const tid = el?.dataset.rid;
      if (el && tid && tid !== id && same(id, tid)) {
        const r = el.getBoundingClientRect();
        hit = { id: tid, after: ev.clientY > r.top + r.height / 2 };
      } else if (tid === id) {
        hit = null;
      }
      setOver(hit);
      if (ev.clientY < 70) window.scrollBy(0, -14);
      else if (ev.clientY > window.innerHeight - 70) window.scrollBy(0, 14);
    };
    const end = (ev: globalThis.PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      document.body.classList.remove("is-reordering");
      if (hit && ev.type === "pointerup") place(id, hit.id, hit.after);
      setDrag(null);
      setOver(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  function key(e: KeyboardEvent, id: string) {
    const dir = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    const all = live.current.ids;
    for (let i = all.indexOf(id) + dir; i >= 0 && i < all.length; i += dir) {
      if (!same(id, all[i])) continue;
      place(id, all[i], dir > 0);
      return;
    }
  }

  return {
    row: (id: string) => ({
      "data-rid": id,
      className: [drag === id ? "is-dragging" : "", over?.id === id ? (over.after ? "drop-after" : "drop-before") : ""].filter(Boolean).join(" ") || undefined,
    }),
    grip: (id: string) => ({
      type: "button" as const,
      className: "grip",
      "aria-label": "Reihenfolge ändern. Ziehen oder Pfeil hoch und runter.",
      title: "Ziehen zum Sortieren",
      onPointerDown: (e: PointerEvent) => start(e, id),
      onKeyDown: (e: KeyboardEvent) => key(e, id),
      onClick: (e: { stopPropagation: () => void }) => e.stopPropagation(),
    }),
  };
}

export function Grip({ props }: { props: ReturnType<ReturnType<typeof useReorder>["grip"]> }) {
  return (
    <button {...props}>
      <svg viewBox="0 0 12 16" width="12" height="16" aria-hidden="true" fill="currentColor">
        <circle cx="3.5" cy="3" r="1.4" /><circle cx="8.5" cy="3" r="1.4" />
        <circle cx="3.5" cy="8" r="1.4" /><circle cx="8.5" cy="8" r="1.4" />
        <circle cx="3.5" cy="13" r="1.4" /><circle cx="8.5" cy="13" r="1.4" />
      </svg>
    </button>
  );
}
