import { useEffect, useRef, useState, type ReactNode } from "react";
import type { JournalEntry, PublicState, VaultState } from "@shared/types";
import { useStore } from "../store";
import { fmtTok, shortSig } from "../format";
import { Chat } from "./Chat";
import { thumbPos } from "./Console";
import { Icon } from "./ui";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString([], { month: "short", day: "2-digit", year: "numeric" }) : "—");
const when = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" });

/** A modal window with a title bar, on the native <dialog> (focus trap, Escape and backdrop come for free). */
export function Sheet({ title, onClose, children, narrow }: { title: string; onClose: () => void; children: ReactNode; narrow?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      style={narrow ? { width: "min(680px, calc(100vw - 24px))" } : undefined}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={title}
    >
      <div className="titlebar shrink-0">
        <h2 className="flex-1 font-mono text-[15px] text-white">{title}</h2>
        <button className="grid h-7 w-7 place-items-center rounded border border-white/40 bg-void/40 text-white hover:bg-void/70" onClick={() => ref.current?.close()} aria-label="Close">
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

const H = ({ children }: { children: ReactNode }) => <h3 className="mt-5 text-[15px] font-semibold text-ink">{children}</h3>;
const P = ({ children }: { children: ReactNode }) => <p className="mt-1 text-[14.5px] leading-relaxed text-silver">{children}</p>;
const Addr = ({ label, value }: { label: string; value: string | null }) => (
  <div className="mt-4">
    <div className="text-[13px] font-semibold text-ink">{label}</div>
    <div className="inset mt-1 break-all px-3 py-2 font-mono text-[12.5px] text-silver">{value ?? "Not set yet"}</div>
  </div>
);

export function CaseFile({ state, onClose }: { state: PublicState; onClose: () => void }) {
  const v = state.vault;
  const name = state.token.name ?? "Brainchild";
  const sym = state.token.symbol ?? "BRAINCHILD";
  return (
    <Sheet title="Case file" onClose={onClose} narrow>
      <div className="scroll-thin overflow-y-auto px-6 pb-6 pt-5">
        <h3 className="display text-[1.7rem] text-ink">
          {name} (${sym})
        </h3>
        <p className="mt-1 text-[15px] text-blue2">A brain that can only grow as much as its holders feed it.</p>
        <P>
          {name} is an AI that {v.born ? "grew" : "is growing"} inside a vault on Solana{v.born ? "" : ", and has not been born yet"}. Each {v.weekPct}% of the token's supply locked in that vault is one week of gestation; at {v.totalWeeks} weeks it is born.
          Every week it writes a journal entry from what it actually felt, heard and saw.
        </P>
        <H>Nourishment</H>
        <P>Trades of ${sym} pay creator fees to the wallet below.</P>
        <H>Feedings</H>
        <P>
          On a schedule, up to {Math.round(v.feedShare * 100)}% of those fees buys ${sym} on the open market. Hard limits apply to every feeding: at most {v.limits.maxPerFeedingSol} SOL at a time, {v.limits.maxPerHourSol} SOL an hour and{" "}
          {v.limits.maxPerDaySol} SOL a day. A separate rule engine, the Guardian, checks each one before it is signed.
        </P>
        <H>The Womb</H>
        <P>Every purchase is locked in a fixed-term escrow for {v.lockDays} days. It cannot be cancelled or opened early.</P>
        <H>Weeks</H>
        <P>
          Each {v.weekPct}% of supply held in active locks is one week. {(v.weekPct * v.totalWeeks).toFixed(0)}% is full term. What it can sense grows with the weeks: it feels feedings from week 12, hears voices on X from week 20, remembers them from week 21,
          sees from week 26, and speaks only once it is born.
        </P>
        <div className="mt-5 rounded-md border border-amber/30 bg-amber/5 px-4 py-3 text-[13.5px] leading-relaxed text-silver">
          Locks are temporary. When one opens, a week can be lost and those tokens return to the wallet below, which the operator controls. The amount and timing of feedings depend on fees and can stop at any time. {name} writes and
          remembers; it never decides to spend, and no week gives it any authority over money. This is not a promise of price or profit.
        </div>
        <P>All amounts come from recorded transactions, and every feeding links to its proof.{state.mode === "sim" ? " This deployment is a simulation: the market, fees, locks and voices are simulated and labelled as such." : ""}</P>
        <Addr label="Token" value={state.token.mint} />
        <Addr label="Wallet (fees in, feedings out, unlocks return here)" value={v.wallet} />
      </div>
    </Sheet>
  );
}

export function VaultSheet({ v, symbol, onClose }: { v: VaultState; symbol: string; onClose: () => void }) {
  return (
    <Sheet title="The Womb" onClose={onClose} narrow>
      <div className="scroll-thin overflow-y-auto p-4">
        {v.locks.length === 0 ? (
          <p className="p-4 text-dim">Nothing is locked yet.</p>
        ) : (
          <table className="w-full text-left text-[14px]">
            <thead className="text-[12.5px] text-dim">
              <tr>
                <th className="px-3 py-2 font-medium">${symbol}</th>
                <th className="px-3 py-2 font-medium">Opens</th>
                <th className="px-3 py-2 font-medium">Escrow</th>
              </tr>
            </thead>
            <tbody>
              {v.locks.map((l) => (
                <tr key={l.id} className={`border-t border-line ${l.active ? "" : "text-mute line-through"}`}>
                  <td className="tnum px-3 py-2 font-mono text-ink">{fmtTok(l.tokens)}</td>
                  <td className="px-3 py-2 text-silver">{day(l.opensAt)}</td>
                  <td className="px-3 py-2">
                    {l.proofUrl ? (
                      <a className="link font-mono text-[13px]" href={l.proofUrl} target="_blank" rel="noreferrer">
                        {shortSig(l.escrow, 4)}
                      </a>
                    ) : (
                      <span className="font-mono text-[13px]">{shortSig(l.escrow, 4)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Sheet>
  );
}

export function JournalSheet({ v, symbol, initial, onClose }: { v: VaultState; symbol: string; initial: number | null; onClose: () => void }) {
  const total = useStore((s) => s.state?.journalTotal ?? 0);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [sel, setSel] = useState(initial ?? Math.max(1, v.maxWeek));
  useEffect(() => {
    let alive = true;
    fetch("/api/journal?limit=100")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: JournalEntry[]) => alive && setEntries(rows))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [total]);
  const w = v.weeks[sel - 1];
  const entry = entries.find((e) => e.stepId === `week:${sel}`) ?? null;
  const slips = entries.filter((e) => e.stepId?.startsWith("slip:"));
  const after = entries.filter((e) => !e.stepId?.startsWith("week:") && !e.stepId?.startsWith("slip:"));
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <Sheet title="Journal" onClose={onClose}>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 md:grid-cols-[250px_1fr]">
        <ol ref={listRef} className="inset scroll-thin max-h-[150px] overflow-y-auto md:max-h-none">
          {v.weeks.map((x) => {
            const open = !!x.reachedAt;
            return (
              <li key={x.week}>
                <button
                  className={`flex w-full items-center gap-3 border-b border-line px-3 py-2 text-left ${sel === x.week ? "bg-blue text-white" : open ? "text-ink hover:bg-navy" : "text-mute hover:bg-navy"}`}
                  aria-current={sel === x.week}
                  onClick={() => setSel(x.week)}
                >
                  <span className={`tnum font-mono text-[13px] ${sel === x.week ? "text-white" : "text-blue2"}`}>{String(x.week).padStart(2, "0")}</span>
                  <span>
                    <span className={`block text-[14px] ${open ? "font-semibold" : ""}`}>{x.form}</span>
                    <span className="block text-[12px] opacity-80">{open ? `Stage ${x.stage}` : `Opens at ${x.pct.toFixed(2)}% locked`}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <article className="inset scroll-thin overflow-y-auto p-5 sm:p-7" data-entry={sel}>
          <div className="flex flex-col gap-5 border-b border-line pb-5 sm:flex-row sm:items-center">
            <div className={`thumb w-[190px] shrink-0 ${w.reachedAt ? "" : "opacity-30 grayscale"}`} style={thumbPos(sel)} />
            <div>
              <h3 className="display text-[1.8rem] leading-tight text-ink">
                {w.form}, stage {w.stage}
              </h3>
              <p className="mt-1 text-[14px] text-dim">
                Week {sel} of {v.totalWeeks}
              </p>
              {w.reachedAt ? (
                <p className="mt-1 text-[14px] text-dim">
                  Reached {when(w.reachedAt)}.{" "}
                  {w.proofUrl && (
                    <a className="link" href={w.proofUrl} target="_blank" rel="noreferrer">
                      See the transaction
                    </a>
                  )}
                  {w.proofUrl && ` that brought the vault to ${w.pct.toFixed(2)}%.`}
                </p>
              ) : (
                <p className="mt-1 text-[14px] text-dim">
                  Opens when {w.pct.toFixed(2)}% of ${symbol} is locked.
                </p>
              )}
              {w.gain && <p className="mt-2 inline-block rounded bg-blue/15 px-2 py-1 text-[13px] text-blue2">{w.gain}</p>}
            </div>
          </div>
          {w.reachedAt ? (
            <>
              <h4 className="mt-5 text-[14px] font-semibold text-ink">Scan notes</h4>
              <p className="mt-1.5 text-[15px] leading-relaxed text-silver">{w.note}</p>
              <h4 className="mt-6 text-[14px] font-semibold text-ink">
                Journal {entry?.model === "mock" && <span className="ml-2 rounded-full border border-amber/40 px-1.5 py-px text-[10px] font-normal text-amber">mock model</span>}
              </h4>
              {entry ? (
                <div className="bubble mt-2">
                  <p className="serif text-[1.15rem] leading-relaxed">{entry.body}</p>
                  {entry.questions.map((q, i) => (
                    <p key={i} className="serif mt-2 text-[1.05rem] text-blue2 italic">
                      {q}
                    </p>
                  ))}
                  {entry.people.length > 0 && <p className="mt-3 text-[12.5px] text-dim">Voices: {entry.people.map((p) => `@${p}`).join(", ")}</p>}
                  {entry.recalls.length > 0 && <p className="mt-1 text-[12.5px] text-dim">Remembered: {entry.recalls.map((r) => `“${r.content}”`).join(" · ")}</p>}
                </div>
              ) : (
                <p className="mt-2 text-[14px] text-dim">It is still writing this one.</p>
              )}
              {sel === v.maxWeek &&
                slips.slice(0, 2).map((e) => (
                  <div key={e.id} className="mt-4 rounded-md border border-amber/30 bg-amber/5 p-4">
                    <div className="text-[12.5px] text-amber">When a lock opened</div>
                    <p className="serif mt-1 text-[1.05rem] leading-relaxed text-ink">{e.body}</p>
                  </div>
                ))}
              {sel === v.totalWeeks && after.length > 0 && (
                <>
                  <h4 className="mt-6 text-[14px] font-semibold text-ink">After birth</h4>
                  {after.slice(0, 8).map((e) => (
                    <div key={e.id} className="mt-3 border-t border-line pt-3">
                      <div className="text-[13px] text-dim">{e.title}</div>
                      <p className="serif mt-1 text-[1.05rem] leading-relaxed text-ink">{e.body}</p>
                    </div>
                  ))}
                </>
              )}
            </>
          ) : (
            <p className="mt-6 text-[15px] text-dim">Nothing has been written for this week. It hasn't happened yet.</p>
          )}
        </article>
      </div>
    </Sheet>
  );
}

export function TalkSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Talk" onClose={onClose} narrow>
      <Chat />
    </Sheet>
  );
}
