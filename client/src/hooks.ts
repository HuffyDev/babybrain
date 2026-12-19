import { useEffect, useState } from "react";
import { liveAge, realUntil, useStore } from "./store";

/** Re-render every `ms`. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Live development age in seconds, ticking. Negative before a scheduled launch; null if no launch is set. */
export function useAge(ms = 500) {
  const now = useNow(ms);
  const state = useStore((s) => s.state);
  const receivedAt = useStore((s) => s.receivedAt);
  return {
    age: liveAge(state, receivedAt, now),
    state,
    now,
    /** real seconds until a development age */
    until: (devT: number) => realUntil(state, receivedAt, devT, now),
  };
}

export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}
