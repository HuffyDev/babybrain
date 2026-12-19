import { useState, type ReactNode } from "react";
import { useStore } from "../store";
import { useAge } from "../hooks";
import { ageShort, fmtSol, fmtUsd, shortSig, timeOf } from "../format";
import { Icon, SectionHead } from "./ui";

const EMPTY: never[] = [];

/** Secondary section: the token, treasury, proposals, Guardian rulings and the people Baby has met. All verifiable. */
export function Proof() {
  return (
    <section id="proof" aria-labelledby="proof-title" className="border-t border-line bg-base">
      <div className="mx-auto max-w-[1360px] px-5 py-16 sm:px-8 lg:py-24">
        <SectionHead
          id="proof-title"
          kicker="Token & proof"
          title="The receipts"
          lede="Baby has a treasury it can only spend within hard limits. Every spend is proposed, checked by the Guardian, and linked to proof. Growing up never grants it more financial authority."
        />
        <div className="mt-12 grid gap-14">
          <Token />
          <Vitals />
          <div className="grid gap-14 lg:grid-cols-2 lg:gap-10">
            <Actions />
            <Proposals />
          </div>
          <PeopleWords />
        </div>
      </div>
    </section>
  );
}

const Sub = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => (
  <div className="mb-4 flex items-baseline justify-between gap-4">
    <h3 className="text-[19px] font-medium text-ink">{children}</h3>
    {aside && <span className="meta">{aside}</span>}
  </div>
);

function Token() {
  const token = useStore((s) => s.state?.token);
  const [copied, setCopied] = useState(false);
  if (!token) return null;
  const ca = token.mint;
  return (
    <div id="token" className="surface flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <div className="meta mb-2">{token.symbol ? `$${token.symbol} · contract address` : "Contract address"}</div>
        <div className="break-all font-mono text-[14px] text-ink sm:text-[15px]">{ca ?? "Revealed at birth"}</div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          disabled={!ca}
          aria-live="polite"
          onClick={() => {
            if (!ca) return;
            navigator.clipboard?.writeText(ca).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
          className="btn btn-primary"
        >
          <Icon name={copied ? "check" : "copy"} /> {copied ? "Copied" : "Copy"}
        </button>
        {token.xHandle && <Ext href={`https://x.com/${token.xHandle}`}>X</Ext>}
        {ca && <Ext href={`https://dexscreener.com/solana/${ca}`}>DexScreener</Ext>}
        {ca && <Ext href={`https://pump.fun/coin/${ca}`}>pump.fun</Ext>}
        {ca && <Ext href={`https://solscan.io/token/${ca}`}>Solscan</Ext>}
      </div>
    </div>
  );
}

const Ext = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="btn">
    {children} <Icon name="ext" className="h-3.5 w-3.5" />
  </a>
);

function Vitals() {
  const { state } = useAge(2000);
  if (!state) return null;
  const v = state.vitals;
  const items: [string, string][] = [
    ["Market cap", fmtUsd(v.mcapUsd)],
    ["Liquidity", fmtUsd(v.liquidityUsd)],
    ["Holders", v.holders?.toLocaleString() ?? "—"],
    ["Treasury", fmtSol(v.treasurySol)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4">
      {items.map(([k, val]) => (
        <div key={k} className="border-t border-line2 pt-4">
          <dt className="meta">{k}</dt>
          <dd className="tnum mt-2 font-mono text-[clamp(1.3rem,2.6vw,1.9rem)] text-ink">{val}</dd>
        </div>
      ))}
      {state.mode === "sim" && <p className="col-span-full -mt-4 text-[13px] text-amber">Simulated market data.</p>}
    </dl>
  );
}

const statusCls = (s: string) => (s === "CONFIRMED" || s === "APPROVED" || s === "EXECUTED" ? "text-blue2" : s === "FAILED" || s === "REJECTED" ? "text-alarm" : "text-amber");

function Actions() {
  const all = useStore((s) => s.state?.actions ?? EMPTY);
  const [n, setN] = useState(8);
  return (
    <div id="actions">
      <Sub aside="each links to proof">Actions</Sub>
      {all.length === 0 ? (
        <p className="text-dim">No posts or buybacks yet.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {all.slice(0, n).map((a) => {
            const link = a.proofUrl ?? a.xUrl;
            return (
              <li key={a.id} className="flex items-center gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-[15px] text-ink">{a.type.replace("_", " ").toLowerCase()}</span>
                    {a.amountSol !== null && <span className="tnum font-mono text-[13px] text-ink">{fmtSol(a.amountSol)}</span>}
                    <span className={`font-mono text-[11px] ${statusCls(a.status)}`}>{a.status.toLowerCase()}</span>
                    <span className="tnum font-mono text-[11px] text-mute">{timeOf(a.ts)}</span>
                  </div>
                  {a.summary && <div className="mt-0.5 truncate text-[13px] text-dim">{a.summary}</div>}
                </div>
                {link && (
                  <a href={link} target="_blank" rel="noreferrer" className="link inline-flex shrink-0 items-center gap-1 text-[13px]" aria-label={`Proof for ${a.type} ${a.txSig ? shortSig(a.txSig, 4) : ""}`}>
                    proof <Icon name="ext" className="h-3 w-3" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {all.length > n && (
        <button className="btn mt-4" onClick={() => setN(1000)}>
          Show all {all.length}
        </button>
      )}
    </div>
  );
}

function Proposals() {
  const all = useStore((s) => s.state?.proposals ?? EMPTY);
  const [n, setN] = useState(4);
  return (
    <div id="proposals">
      <Sub aside="deterministic risk engine">Proposals &amp; the Guardian</Sub>
      {all.length === 0 ? (
        <p className="text-dim">No spending proposals yet. Every one will be ruled on here, in public.</p>
      ) : (
        <div className="grid gap-3">
          {all.slice(0, n).map((p) => {
            const rejected = p.status === "REJECTED" || p.status === "FAILED";
            return (
              <article key={p.id} className="surface p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="flex items-baseline gap-3">
                    <span className="tnum font-mono text-[12px] text-mute">#{p.id}</span>
                    <span className="text-[15px] text-ink">{p.type.toLowerCase()}</span>
                    <span className="tnum font-mono text-[15px] text-ink">{fmtSol(p.amount)}</span>
                  </div>
                  <span className={`font-mono text-[11px] ${statusCls(p.status)}`}>{p.status.toLowerCase()}</span>
                </div>
                <ul className="mt-2 space-y-1 text-[14px] text-silver">
                  {p.reasons.map((r, i) => (
                    <li key={i}>— {r}</li>
                  ))}
                </ul>
                {p.guardianResult && (
                  <div className={`mt-3 flex items-start gap-2 border-t border-line pt-3 text-[13px] ${rejected ? "text-alarm" : "text-silver"}`}>
                    <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Guardian {p.guardianResult.toLowerCase()} <span className="text-dim">· {p.guardianReason}</span>
                      {p.maxAllowed !== null && p.guardianResult === "REJECTED" && <span className="tnum block font-mono text-[12px] text-dim">max allowed now {fmtSol(p.maxAllowed)}</span>}
                    </span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {all.length > n && (
        <button className="btn mt-4" onClick={() => setN(1000)}>
          Show all {all.length}
        </button>
      )}
    </div>
  );
}

function PeopleWords() {
  const people = useStore((s) => s.state?.people ?? EMPTY);
  const slang = useStore((s) => s.state?.slang ?? EMPTY);
  return (
    <div id="people" className="grid gap-14 lg:grid-cols-2 lg:gap-10">
      <div>
        <Sub aside={`${people.length} known`}>People it remembers</Sub>
        {people.length === 0 ? (
          <p className="text-dim">No one yet.</p>
        ) : (
          <ul className="scroll-thin max-h-[360px] divide-y divide-line overflow-y-auto border-y border-line">
            {people.slice(0, 40).map((p) => (
              <li key={p.handle} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[15px] text-ink">@{p.handle}</span>
                  <span className="meta">
                    {p.interactions}× · met at {ageShort(p.firstSeenAgeS)}
                  </span>
                </div>
                {p.relationshipSummary && <p className="mt-0.5 text-[13px] text-dim">{p.relationshipSummary}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <Sub aside={`${slang.length} learned`}>Words it picked up</Sub>
        {slang.length === 0 ? (
          <p className="text-dim">No words yet.</p>
        ) : (
          <dl className="scroll-thin max-h-[360px] divide-y divide-line overflow-y-auto border-y border-line">
            {slang.map((w) => (
              <div key={w.term} className="grid grid-cols-[minmax(90px,0.35fr)_1fr] gap-4 py-3">
                <dt className="font-mono text-[14px] text-blue2">{w.term}</dt>
                <dd className="text-[14px] text-silver">
                  {w.definition}
                  <span className="meta ml-2">
                    {w.sourceHandle ? `from @${w.sourceHandle}` : ""} {ageShort(w.learnedAtAgeS)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
