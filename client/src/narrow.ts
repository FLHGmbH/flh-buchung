import { useEffect, useState } from "react";

export const NARROW = "(max-width: 52rem)";

export function isNarrow() {
  return typeof matchMedia === "function" && matchMedia(NARROW).matches;
}

export function useNarrow() {
  const [on, setOn] = useState(isNarrow);
  useEffect(() => {
    const q = window.matchMedia(NARROW);
    const go = () => setOn(q.matches);
    go();
    q.addEventListener("change", go);
    return () => q.removeEventListener("change", go);
  }, []);
  return on;
}
