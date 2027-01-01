import { useSyncExternalStore } from "react";
import { io, type Socket } from "socket.io-client";
import type { PublicEvent, PublicState } from "@shared/types";
import { devAt, realAt } from "@shared/clock";

interface Store {
  state: PublicState | null;
  /** client time (ms) when state arrived — used to tick the age locally */
  receivedAt: number;
  events: PublicEvent[];
  connected: boolean;
  /** last capability unlock seen live (drives growth bursts) */
  lastUnlock: { at: number; caps: string[] } | null;
  /** Date.now() of the last feeding seen live (the brain kicks) */
  lastFed: number | null;
}

let store: Store = { state: null, receivedAt: 0, events: [], connected: false, lastUnlock: null, lastFed: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<Store>) => {
  store = { ...store, ...patch };
  listeners.forEach((l) => l());
};

let socket: Socket | null = null;

export function connect() {
  if (socket) return;
  socket = io({ transports: ["websocket", "polling"] });
  socket.on("connect", () => set({ connected: true }));
  socket.on("disconnect", () => set({ connected: false }));
  socket.on("state", (state: PublicState) => set({ state, receivedAt: Date.now() }));
  socket.on("state:patch", (patch: Partial<PublicState>) => {
    if (store.state) set({ state: { ...store.state, ...patch }, receivedAt: Date.now() });
  });
  socket.on("events", (events: PublicEvent[]) => set({ events }));
  socket.on("event", (e: PublicEvent) => {
    if (store.events.some((x) => x.id === e.id)) return;
    const events = [...store.events, e].slice(-500);
    const unlocks = (e.data?.unlocks as string[] | undefined) ?? [];
    set({ events, ...(unlocks.length ? { lastUnlock: { at: Date.now(), caps: unlocks } } : {}), ...(e.data?.kind === "fed" ? { lastFed: Date.now() } : {}) });
  });
}

export function useStore<T>(sel: (s: Store) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => sel(store),
  );
}

/** Real seconds since launch on the server's clock, extrapolated from the last state. */
export function realSinceLaunch(s: PublicState | null, receivedAt: number, now = Date.now()): number | null {
  if (!s || !s.launchAt) return null;
  return (new Date(s.serverNow).getTime() + (now - receivedAt) - new Date(s.launchAt).getTime()) / 1000;
}

/** Current development age (seconds), extrapolated locally between server updates. */
export function liveAge(s: PublicState | null, receivedAt: number, now = Date.now()): number | null {
  const r = realSinceLaunch(s, receivedAt, now);
  return r === null || !s ? null : devAt(s.clock, r);
}

/** Real seconds until Baby reaches a development age. */
export function realUntil(s: PublicState | null, receivedAt: number, devT: number, now = Date.now()): number | null {
  const r = realSinceLaunch(s, receivedAt, now);
  return r === null || !s ? null : realAt(s.clock, devT) - r;
}

/** Initial state over HTTP, so the first screen fills in even before the socket connects. */
export async function prefetchState() {
  try {
    const res = await fetch("/api/state");
    if (!res.ok || store.state) return;
    set({ state: (await res.json()) as PublicState, receivedAt: Date.now() });
  } catch {
    /* socket will deliver it */
  }
}
