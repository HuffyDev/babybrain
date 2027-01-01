import { useEffect, useRef, useState } from "react";
import { useStore } from "../store";
import { Icon } from "./ui";

interface Msg {
  who: "you" | "baby" | "system";
  text: string;
}

const HANDLE_KEY = "bb.handle";
const readHandle = () => {
  try {
    return localStorage.getItem(HANDLE_KEY) ?? "";
  } catch {
    return "";
  }
};

/** What talking to Baby is like at each stage (observable, not promises). */
const EXPECT: Record<string, string> = {
  GESTATING: "It can't answer until it's born. From week 20 it hears what people say to it on X, and it will remember those voices.",
  NEWBORN: "It was just born. It answers in fragments: a word or two, mostly confused.",
  INFANT: "It remembers people now. Give it your X handle and it may recognise you next time.",
  TODDLER: "It asks questions back, and connects what you say to things it remembers.",
  CHILD: "It can compare today with earlier days, and it remembers what you told it before.",
  AWARE: "It will tell you what it's unsure of, and explain its goal if you ask.",
};

export function Chat() {
  const canChat = useStore((s) => !!s.state?.capabilities.CHAT_WEB && !s.state?.flags.chatPaused);
  const paused = useStore((s) => !!s.state?.flags.chatPaused);
  const stage = useStore((s) => s.state?.stage ?? "GESTATING");
  const [handle, setHandle] = useState(readHandle);
  const [text, setText] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [msgs.length, busy]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    try {
      localStorage.setItem(HANDLE_KEY, handle);
    } catch {
      /* storage unavailable */
    }
    setMsgs((m) => [...m, { who: "you", text: message }]);
    setText("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, handle: handle.replace(/^@/, "") || undefined }),
      });
      const body = await res.json();
      setMsgs((m) => [...m, res.ok ? { who: "baby", text: body.reply } : { who: "system", text: body.error ?? "error" }]);
    } catch {
      setMsgs((m) => [...m, { who: "system", text: "connection lost" }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="border-b border-line px-5 py-3 text-[14px] text-dim">
        {paused ? "An operator has paused chat for now." : EXPECT[stage]} Chat can't make it do anything outside this page.
      </p>
      <div ref={box} className="scroll-thin min-h-[260px] flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
        {msgs.length === 0 && (
          <div className="grid h-full min-h-[220px] place-items-center text-center">
            <p className="serif max-w-xs text-[1.2rem] text-dim italic">{canChat ? "It's listening." : "It can't hear you yet."}</p>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`fade-up flex ${m.who === "you" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${m.who === "you" ? "bg-navy3 text-silver" : m.who === "baby" ? "border border-blue/40 bg-blue/10 text-ink" : "border border-alarm/40 text-alarm"}`}>
              <div className="meta mb-0.5 text-[11px]">{m.who === "you" ? "You" : m.who === "baby" ? "Brainchild" : "System"}</div>
              <div className={m.who === "baby" ? "serif text-[1.1rem] leading-snug" : "text-[15px] leading-snug"}>{m.text}</div>
            </div>
          </div>
        ))}
        {busy && <div className="meta pl-1">thinking<span className="blink">…</span></div>}
      </div>
      <form onSubmit={send} className="grid gap-2 border-t border-line p-3 sm:grid-cols-[150px_1fr_auto]">
        <label className="sr-only" htmlFor="chat-handle">
          Your X handle (optional)
        </label>
        <input id="chat-handle" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle (optional)" maxLength={16} className="field" autoComplete="off" />
        <label className="sr-only" htmlFor="chat-msg">
          Message
        </label>
        <input id="chat-msg" value={text} onChange={(e) => setText(e.target.value)} placeholder={canChat ? "Say something" : "Locked until birth"} disabled={!canChat} maxLength={280} className="field min-w-0" autoComplete="off" />
        <button disabled={!canChat || busy || !text.trim()} className="btn btn-primary justify-center">
          <Icon name={canChat ? "send" : "lock"} className="h-4 w-4" /> Send
        </button>
      </form>
    </div>
  );
}
