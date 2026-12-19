import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Capability } from "@shared/types";
import { useStore } from "../store";
import { usePrefersReducedMotion } from "../hooks";
import type { BrainPulse } from "./Brain3D";

const Brain3D = lazy(() => import("./Brain3D"));

/** Lobe each capability lives in: 0 frontal · 1 parietal · 2 temporal · 3 occipital · 4 cerebellum. */
const REGION: Partial<Record<Capability, number>> = {
  READ_X: 2, REPLY_X: 2, LEARN_SLANG: 2, LONG_TERM_MEMORY: 2, RECOGNIZE_USERS: 2, EXPANDED_RECALL: 2, LONG_FORM_JOURNAL: 2,
  READ_TOKEN: 1, READ_HOLDERS: 1, CONNECT_EXPERIENCES: 1, DAILY_REFLECTION: 1,
  READ_TRADES: 3, ANALYZE_MARKET: 3,
  POST_X: 4, EXECUTE_BUYBACK: 4,
  CHAT_WEB: 0, PROPOSE_ACTION: 0, ASK_QUESTIONS: 0, SELF_MODEL: 0, DESCRIBE_UNCERTAINTY: 0, SELF_DIRECTED_GOALS: 0,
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
 * The brain, given room. A still render is always underneath (instant first paint, and the fallback when WebGL
 * is unavailable or fails); the live model fades in over it once it has drawn a frame.
 */
export function BrainStage({ level, gestating, ageS, className = "" }: { level: number; gestating: boolean; ageS: number | null; className?: string }) {
  const reduced = usePrefersReducedMotion();
  const can3D = useMemo(webglOk, []);
  const [mode, setMode] = useState<"loading" | "live" | "still">(can3D ? "loading" : "still");
  const [why, setWhy] = useState<string | null>(can3D ? null : "webgl unavailable");
  const lastUnlock = useStore((s) => s.lastUnlock);

  // birth seen live (or within a few seconds of it) plays the birth transition
  const [birthAt, setBirthAt] = useState<number | null>(null);
  const wasGestating = useRef<boolean | null>(null);
  useEffect(() => {
    if (wasGestating.current === true && !gestating) setBirthAt(Date.now());
    if (wasGestating.current === null && !gestating && ageS !== null && ageS >= 0 && ageS < 4) setBirthAt(Date.now());
    wasGestating.current = gestating;
  }, [gestating, ageS]);

  const pulse: BrainPulse | null = useMemo(() => {
    if (!lastUnlock) return null;
    const cap = lastUnlock.caps.find((c) => REGION[c as Capability] !== undefined) as Capability | undefined;
    return { at: lastUnlock.at, region: cap ? REGION[cap]! : 0 };
  }, [lastUnlock]);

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

  const stillStyle = gestating
    ? { opacity: 0.32, filter: "saturate(0.35) brightness(0.6) blur(0.5px)", transform: "scale(0.76)" }
    : { opacity: mode === "live" ? 0 : 1, filter: `saturate(${0.55 + 0.45 * level}) brightness(${0.7 + 0.4 * level})`, transform: "scale(1)" };

  return (
    <div className={`brain-stage ${className}`} data-brain={mode} data-brain-why={why ?? undefined} data-level={level.toFixed(3)}>
      <img src="/models/brain-still.webp" alt="" className="brain-still" style={{ ...stillStyle, animation: mode !== "live" && !reduced && !gestating ? "still-breathe 7s ease-in-out infinite" : undefined }} draggable={false} />
      {mode !== "still" && (
        <Boundary key={attempt} onError={onFail}>
          <Suspense fallback={null}>
            <div style={{ position: "absolute", inset: 0, opacity: mode === "live" ? 1 : 0, transition: "opacity 0.9s ease" }}>
              <Brain3D level={level} gestating={gestating} birthAt={birthAt} pulse={pulse} reduced={reduced} onReady={onReady} onFail={onFail} />
            </div>
          </Suspense>
        </Boundary>
      )}
      <span className="sr-only">{gestating ? "A faint outline of a brain, not yet born." : `A human-like cortex rendered in blue, ${Math.round(level * 100)}% developed.`}</span>
      {mode === "live" && <div className="pointer-events-none absolute bottom-4 right-5 kicker text-[10px] text-mute">Drag to turn</div>}
    </div>
  );
}
