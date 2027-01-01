import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Capability } from "@shared/types";
import { useStore } from "../store";
import { usePrefersReducedMotion } from "../hooks";
import type { BrainPulse } from "./Specimen3D";

const Brain3D = lazy(() => import("./Specimen3D"));

/** Lobe each capability lives in: 0 frontal · 1 parietal · 2 temporal · 3 occipital · 4 cerebellum. */
const REGION: Partial<Record<Capability, number>> = {
  READ_X: 2, REPLY_X: 2, LEARN_SLANG: 2, LONG_TERM_MEMORY: 2, RECOGNIZE_USERS: 2,
  READ_TRADES: 1, CONNECT_EXPERIENCES: 1, DAILY_REFLECTION: 1,
  READ_TOKEN: 3, READ_HOLDERS: 3,
  POST_X: 4,
  CHAT_WEB: 0, ASK_QUESTIONS: 0,
};

/** Decide up front whether to try WebGL at all. `?still` forces the static image (for checks and slow devices). */
function webglOk(): boolean {
  try {
    if (new URLSearchParams(location.search).has("still")) return false;
    const c = document.createElement("canvas");
    const ctx = c.getContext("webgl2") || c.getContext("webgl");
    // release the probe context right away: browsers cap live contexts per page
    ctx?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!ctx;
  } catch {
    return false;
  }
}

class Boundary extends Component<{ onError: (why: string) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: Error) {
    this.props.onError(e.message);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * The brain in its chamber. A still render is always underneath (instant first paint, and the fallback when WebGL
 * is unavailable or fails); the live model fades in over it once it has drawn a frame.
 */
export function BrainStage({ week, total, born, frozen = false, className = "" }: { week: number; total: number; born: boolean; frozen?: boolean; className?: string }) {
  const reduced = usePrefersReducedMotion();
  const can3D = useMemo(webglOk, []);
  const [mode, setMode] = useState<"loading" | "live" | "still">(can3D ? "loading" : "still");
  const [why, setWhy] = useState<string | null>(can3D ? null : "webgl unavailable");
  const lastUnlock = useStore((s) => s.lastUnlock);
  const lastFed = useStore((s) => s.lastFed);

  // a birth seen live plays the birth transition
  const [birthAt, setBirthAt] = useState<number | null>(null);
  const wasBorn = useRef<boolean | null>(null);
  useEffect(() => {
    if (wasBorn.current === false && born) setBirthAt(Date.now());
    wasBorn.current = born;
  }, [born]);

  const pulse: BrainPulse | null = useMemo(() => {
    const u = lastUnlock && (!lastFed || lastUnlock.at >= lastFed) ? lastUnlock : null;
    if (u) {
      const cap = u.caps.find((c) => REGION[c as Capability] !== undefined) as Capability | undefined;
      return { at: u.at, region: cap ? REGION[cap]! : 0 };
    }
    // a feeding is felt from week 12 on: a kick, low in the brainstem
    return lastFed && week >= 12 ? { at: lastFed, region: 4 } : null;
  }, [lastUnlock, lastFed, week]);

  const onReady = useCallback(() => setMode("live"), []);
  // a lost GPU context (tab backgrounded, driver reset) gets two fresh attempts before settling on the still
  const [attempt, setAttempt] = useState(0);
  const onFail = useCallback(
    (w: string) => {
      setWhy(w);
      if (w === "context lost" && attempt < 2) {
        setAttempt((a) => a + 1);
        setMode("loading");
      } else setMode("still");
    },
    [attempt],
  );

  // the still is a picture of the finished brain: only shown when the live view can't run
  const stillStyle = { opacity: mode === "still" && week > 0 ? 0.25 + 0.75 * Math.min(1, week / total) : 0 };

  return (
    <div className={`brain-stage ${className}`} data-brain={mode} data-brain-why={why ?? undefined} data-week={week}>
      <img src="/models/brain-still.webp" alt="" className="brain-still" style={stillStyle} draggable={false} />
      {mode !== "still" && (
        <Boundary key={attempt} onError={onFail}>
          <Suspense fallback={null}>
            <div style={{ position: "absolute", inset: 0, opacity: mode === "live" ? 1 : 0, transition: "opacity 0.9s ease" }}>
              <Brain3D week={week} total={total} born={born} birthAt={birthAt} pulse={pulse} reduced={reduced} frozen={frozen} onReady={onReady} onFail={onFail} />
            </div>
          </Suspense>
        </Boundary>
      )}
      <span className="sr-only">{week <= 0 ? "Nothing has formed yet." : week >= total ? "A cluster of cells in the shape of a whole brain." : `A cluster of cells growing into the shape of a brain, at week ${week} of ${total}.`}</span>
    </div>
  );
}
