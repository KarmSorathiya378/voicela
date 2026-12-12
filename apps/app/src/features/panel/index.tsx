import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, emitTo } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { ArrowUp, ChevronDown, Expand, Mic, Square, X, AudioLines, Sparkles } from "lucide-react";
import { Orb } from "../../ui/AppShell";
import { ActionCards, type PlanCommand } from "../engine/ActionCards";
import type { Plan } from "../engine/planner";
import "./panel.css";

export interface PanelView {
  dictation: boolean;
  status: string;
  text: string;
  message: string;
  plan: Plan | null;
  level: number;
  shortcut: boolean;
  busy: boolean;
  blocked: boolean;
}
export type Command =
  | PlanCommand
  | {
      action: "sync" | "open" | "hide" | "toggle" | "switch" | "stop" | "submit";
      value?: string;
    };
export function usePanelBridge(view: PanelView, dispatch: (command: Command) => void) {
  const current = useRef({ view, dispatch });
  current.current = { view, dispatch };
  useEffect(() => {
    if (!isTauri()) return;
    const off = listen<Command>(
      "voicela-panel-command",
      ({ payload }) => {
        if (payload.action === "sync") void emitTo("panel", "voicela-panel-view", current.current.view);
        else current.current.dispatch(payload);
      },
      { target: "main" },
    );
    return () => {
      void off.then((fn) => fn());
    };
  }, []);
  const serialized = JSON.stringify(view);
  useEffect(() => {
    if (isTauri()) void emitTo("panel", "voicela-panel-view", JSON.parse(serialized));
  }, [serialized]);
}
export function FloatingPanel() {
  const [view, set] = useState<PanelView>({
    dictation: false,
    status: "",
    text: "",
    message: "",
    plan: null,
    level: 0,
    shortcut: false,
    busy: false,
    blocked: true,
  });
  const [error, setError] = useState("");
  useEffect(() => {
    if (!isTauri()) return;
    const off = listen<PanelView>("voicela-panel-view", ({ payload }) => set(payload), { target: "panel" });
    void off
      .then(() => emitTo("main", "voicela-panel-command", { action: "sync" }))
      .catch((e) => setError(String(e)));
    return () => {
      void off.then((fn) => fn());
    };
  }, []);
  function dispatch(command: Command) {
    if (!isTauri()) {
      window.location.search = "";
      return;
    }
    const task = ["hide", "open"].includes(command.action)
      ? invoke("panel_window", { action: command.action === "hide" ? "hide" : "main" })
      : emitTo("main", "voicela-panel-command", command);
    void task.catch((e) => setError(String(e)));
  }
  return (
    <main className="vp-panel">
      <Panel view={{ ...view, message: error || view.message }} dispatch={dispatch} />
    </main>
  );
}
// Reserve native space before opening. Shrink it only once the last frame has played.
// Measuring the inner element keeps the animation out of the ResizeObserver feedback loop.
function usePanelSize() {
  const outer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = outer.current!;
    const content = frame.firstElementChild!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let previous = 0;
    let animation: Animation | undefined;
    let nativeHeight = 0;
    function fit(height: number) {
      if (!isTauri() || nativeHeight === height) return;
      nativeHeight = height;
      void getCurrentWindow().setSize(new LogicalSize(420, height + 2));
    }
    const observer = new ResizeObserver(() => {
      const next = Math.ceil(content.getBoundingClientRect().height);
      if (!next || next === previous) return;
      const start = previous ? frame.getBoundingClientRect().height : 0;
      animation?.cancel();
      frame.style.height = next + "px";
      if (next > nativeHeight || reduced.matches || !start) fit(next);
      if (start && !reduced.matches) {
        animation = frame.animate([{ height: start + "px" }, { height: next + "px" }], {
          duration: next > start ? 290 : 210,
          easing: "cubic-bezier(.19,.82,.24,1)",
        });
        animation.onfinish = () => fit(next);
      }
      previous = next;
    });
    observer.observe(content);
    return () => {
      observer.disconnect();
      animation?.cancel();
    };
  }, []);
  return outer;
}

function Levels({ level }: { level: number }) {
  const [samples, update] = useState(() => Array<number>(15).fill(0));
  useEffect(() => {
    update((values) => [...values.slice(1), Math.min(1, Math.max(0, level))]);
  }, [level]);
  return (
    <span className="voice-levels" aria-hidden="true">
      {samples.map((sample, index) => (
        <i key={index} style={{ height: 3 + Math.round(17 * Math.sqrt(sample)) }} />
      ))}
    </span>
  );
}

export function Panel({ view, dispatch }: { view: PanelView; dispatch: (command: Command) => void }) {
  const desktop = isTauri();
  const [expanded, set] = useState(!desktop);
  const [drafts, update] = useState({ agent: "", dictation: "" });
  const { dictation, blocked, busy, level, message, status, text } = view;
  const plan = !dictation && view.plan?.status !== "cancelled" ? view.plan : null;
  const active = !!plan && plan.status !== "completed";
  const mode = dictation ? "dictation" : "agent";
  const draft = drafts[mode];
  const setDraft = (value: string) => update((prev) => ({ ...prev, [mode]: value }));
  const frame = usePanelSize();
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [focus, requestFocus] = useState(0);
  const running = plan?.status === "running";
  const showStatus =
    message &&
    message !== "Review the steps, then run the plan." &&
    !message.startsWith("Plan complete.") &&
    ![
      "Command submitted.",
      "Release to transcribe locally.",
      "Command processed. Listening for your next sentence.",
    ].includes(message) &&
    !(plan?.status === "error" && plan.steps.some((step) => step.result === message));
  const request = plan?.transcript || (dictation || (showStatus && !view.plan) ? text : "");
  useEffect(() => {
    if (plan || message || status) set(true);
  }, [plan?.status, message, status]);
  useEffect(() => {
    if (focus && expanded) input.current?.focus();
  }, [focus]);
  useEffect(() => {
    if (!desktop) return;
    const off = listen(
      "expand-panel",
      () => {
        set(true);
        requestFocus((n) => n + 1);
      },
      { target: "panel" },
    );
    return () => {
      void off.then((fn) => fn());
    };
  }, [desktop]);
  useEffect(() => {
    const el = results.current;
    if (!el || !expanded) return;
    const current = el.querySelector<HTMLElement>('[data-state="awaiting-approval"],[data-state="running"]');
    if (current) el.scrollTop = Math.max(0,current.offsetTop - 8);
    else if (plan?.status === "ready" || plan?.status === "completed") el.scrollTop = 0;
  }, [plan?.revision, plan?.status, plan?.approval?.id, expanded]);
  const send = (action: "hide" | "open" | "switch" | "toggle" | "submit" | "stop", value?: string) =>
    dispatch({ action, value });
  return (
    <div
      className="notch"
      ref={frame}
      data-active={!!status || running}
      data-open={expanded}
      onKeyDown={(e) => {
        if (e.key === "Escape") send("hide");
      }}
    >
      <div className="notch-content">
        <header className="notch-header">
          <button
            className="notch-status"
            aria-expanded={expanded}
            title={expanded ? "Collapse panel" : "Expand panel"}
            onClick={() => set(!expanded)}
          >
            <Orb />
            {blocked
              ? "Open Voicela"
              : status || (plan?.approval ? "Review action" : dictation ? "Dictation" : "Agent")}
            <ChevronDown />
          </button>
          {status && <Levels level={level} />}
          <div className="panel-tools">
            {!blocked && !status && (
              <button
                title={dictation ? "Switch to Agent" : "Switch to Dictation"}
                onClick={() => send("switch", dictation ? "Agent" : "Dictation")}
              >
                {dictation ? <Sparkles /> : <AudioLines />}
              </button>
            )}
            <button title="Open workspace" onClick={() => send("open")}>
              <Expand />
            </button>
            <button title="Hide voice panel" onClick={() => send("hide")}>
              <X />
            </button>
          </div>
          {!blocked &&
            (status || running ? (
              <button className="stop-task" title="Stop and cancel" onClick={() => send("stop")}>
                <Square fill="currentColor" />
              </button>
            ) : (
              <button
                className="mic-trigger"
                title={
                  desktop ? "Start listening" : "Start listening · Browser speech may use an online service"
                }
                onClick={() => send("toggle")}
              >
                <Mic />
              </button>
            ))}
        </header>
        {expanded &&
          (blocked ? (
            <p className="notch-note">
              {desktop ? "Open the workspace to finish setup." : "Open the dashboard to try the voice panel."}
            </p>
          ) : (
            <div className="notch-body">
              <div className="notch-results" ref={results}>
                {request && (
                  <div className="bubble" dir="auto" key={request}>
                    {request}
                  </div>
                )}
                {(running || status === "Transcribing…") && (
                  <div className="working" role="status">
                    <i />
                    Working
                  </div>
                )}
                {plan && <ActionCards key={plan.revision} plan={plan} busy={busy} dispatch={dispatch} />}
                {showStatus && (
                  <p className="notch-note" role="status">
                    {message}
                  </p>
                )}
              </div>
              <form
                className="notch-compose"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!status && !active && !busy && draft.trim()) {
                    send("submit", draft.trim());
                    setDraft("");
                  }
                }}
              >
                <input
                  ref={input}
                  autoFocus={!desktop}
                  aria-label="Panel request"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  autoComplete="off"
                />
                {!draft && (
                  <span className="notch-hint">
                    {dictation ? (
                      "Add to your draft…"
                    ) : active ? (
                      "Review this plan before the next request"
                    ) : desktop && view.shortcut ? (
                      <>
                        Type or hold <kbd>Ctrl</kbd>
                        <kbd>Space</kbd> to speak
                      </>
                    ) : desktop ? (
                      "Type or use the microphone"
                    ) : (
                      "Type a request…"
                    )}
                  </span>
                )}
                {draft && (
                  <button
                    title={active ? "Finish this plan first" : "Submit"}
                    disabled={!draft.trim() || !!status || active || busy}
                  >
                    <ArrowUp />
                  </button>
                )}
              </form>
              {!desktop && !plan && (
                <small className="browser-notice">Browser preview · Speech may use an online service.</small>
              )}
            </div>
          ))}
      </div>
    </div>
  );
}
