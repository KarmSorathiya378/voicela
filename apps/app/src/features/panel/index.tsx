import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, emitTo } from "@tauri-apps/api/event";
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
    const task =
      command.action === "open"
        ? invoke("panel_window", { action: "main" }).then(() => invoke("panel_window", { action: "hide" }))
        : command.action === "hide"
          ? invoke("panel_window", { action: "hide" })
          : emitTo("main", "voicela-panel-command", command);
    void task.catch((e) => setError(String(e)));
  }
  return (
    <main className="vp-panel">
      <Panel view={{ ...view, message: error || view.message }} dispatch={dispatch} />
    </main>
  );
}
// Measure the actual contents, never the animated shell. Reserve room before
// expanding and return unused desktop space after the closing frame.
function usePanelSize() {
  const outer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = outer.current!;
    const content = frame.firstElementChild!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let previous = 0;
    let animation: Animation | undefined;
    let nativeHeight = 0;
    let nativeCompact = false;
    function fit(height: number, compact: boolean) {
      if (!isTauri() || (nativeHeight === height && nativeCompact === compact)) return;
      nativeHeight = height;
      nativeCompact = compact;
      void invoke("resize_panel", { compact, height }).catch((error) => {
        nativeHeight = 0;
        console.error("Could not resize voice panel", error);
      });
    }
    const observer = new ResizeObserver(() => {
      const next = Math.ceil(content.getBoundingClientRect().height);
      if (!next || next === previous) return;
      const compact = frame.dataset.open === "false";
      const start = previous ? frame.getBoundingClientRect().height : 0;
      animation?.cancel();
      frame.style.height = next + "px";
      if (next > nativeHeight || (!compact && nativeCompact) || reduced.matches || !start) fit(next, compact);
      if (start && !reduced.matches) {
        animation = frame.animate([{ height: start + "px" }, { height: next + "px" }], {
          duration: next > start ? 235 : 175,
          easing: "cubic-bezier(.22,.8,.24,1)",
        });
        animation.onfinish = () => fit(next, compact);
      }
      previous = next;
    });
    const reduceMotion = () => {
      if (reduced.matches) animation?.finish();
    };
    reduced.addEventListener("change", reduceMotion);
    observer.observe(content);
    return () => {
      reduced.removeEventListener("change", reduceMotion);
      observer.disconnect();
      animation?.cancel();
    };
  }, []);
  return outer;
}

function Levels({ level }: { level: number }) {
  const [samples, update] = useState(() => Array<number>(11).fill(0));
  useEffect(() => {
    update((values) => [...values.slice(1), Math.min(1, Math.max(0, level))]);
  }, [level]);
  return (
    <span className="voice-levels" aria-hidden="true">
      {samples.map((sample, index) => (
        <i key={index} style={{ height: 3 + Math.round(14 * Math.sqrt(sample)) }} />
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
  const wasActive = useRef(active);
  useEffect(() => {
    if (
      wasActive.current &&
      !active &&
      expanded &&
      document.hasFocus() &&
      document.activeElement === document.body
    ) {
      frame.current?.querySelector<HTMLInputElement>(".notch-compose input")?.focus({ preventScroll: true });
    }
    wasActive.current = active;
  }, [active, expanded]);

  const results = useRef<HTMLDivElement>(null);
  const [focus, requestFocus] = useState(0);
  const open = () => {
    set(true);
    requestFocus((n) => n + 1);
  };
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
    if (!status && (plan || showStatus || (dictation && text))) set(true);
  }, [plan?.status, message, status, dictation, text]);
  useEffect(() => {
    if (focus && expanded) {
      const control = frame.current?.querySelector<HTMLElement>(".card-editor input, .notch-compose input");
      control?.focus({ preventScroll: true });
    }
  }, [focus]);
  useEffect(() => {
    if (!desktop) return;
    const off = listen("expand-panel", open, { target: "panel" });
    return () => {
      void off.then((fn) => fn());
    };
  }, [desktop]);
  useEffect(() => {
    const el = results.current;
    if (!el || !expanded) return;
    const current = el.querySelector<HTMLElement>('[data-state="awaiting-approval"],[data-state="running"]');
    if (current) el.scrollTop = Math.max(0, current.offsetTop - 8);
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
        if (e.key === "Escape" && !e.nativeEvent.isComposing) send("hide");
      }}
    >
      <div className="notch-content">
        <header className="notch-header">
          <button
            className="notch-status"
            aria-expanded={expanded}
            title={expanded ? "Collapse panel" : "Expand panel"}
            onClick={() => (expanded ? set(false) : open())}
          >
            <Orb />
            <span className="mode-name">
              {blocked
                ? "Open Voicela"
                : status || (plan?.approval ? "Review action" : dictation ? "Dictation" : "Agent")}
            </span>
            <ChevronDown />
          </button>
          {status && <Levels level={level} />}
          <div className="panel-tools">
            {expanded && !blocked && !status && (
              <button
                title={dictation ? "Switch to Agent" : "Switch to Dictation"}
                onClick={() => send("switch", dictation ? "Agent" : "Dictation")}
              >
                {dictation ? <Sparkles /> : <AudioLines />}
              </button>
            )}
            {(expanded || blocked) && (
              <button title="Open workspace" onClick={() => send("open")}>
                <Expand />
              </button>
            )}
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
        <div hidden={!expanded}>
          {blocked ? (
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
              {!active && (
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
                    autoFocus={!desktop && expanded}
                    aria-label="Panel request"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    autoComplete="off"
                  />
                  {!draft && (
                    <span className="notch-hint">
                      {dictation ? (
                        "Add to your draft…"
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
                    <button title="Submit" disabled={!draft.trim() || !!status || busy}>
                      <ArrowUp />
                    </button>
                  )}
                </form>
              )}
              {!desktop && !plan && (
                <small className="browser-notice">Browser preview · Speech may use an online service.</small>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
