import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, emitTo } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { ArrowUp, ChevronDown, ChevronUp, Expand, Mic, Square, X } from "lucide-react";
import { Orb } from "../../ui/AppShell";
import { label, Review } from "../engine/EnginePanel";
import type { Plan } from "../engine/planner";
import "./panel.css";

export interface PanelView {
  dictation: boolean;
  status: string;
  text: string;
  message: string;
  plan: Plan | null;
  busy: boolean;
  blocked: boolean;
}
export type Command = {
  action: "sync" | "open" | "hide" | "toggle" | "switch" | "stop" | "submit" | "approve" | "cancel" | "run";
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
export function Panel({ view, dispatch }: { view: PanelView; dispatch: (command: Command) => void }) {
  const [expanded, set] = useState(!isTauri());
  const [drafts, update] = useState({ agent: "", dictation: "" });
  const mode = view.dictation ? "dictation" : "agent";
  const draft = drafts[mode];
  const setDraft = (value: string) => update((prev) => ({ ...prev, [mode]: value }));
  const ref = useRef<HTMLDivElement>(null);
  const { plan, dictation, status, blocked, busy, message, text } = view;
  const active = !!plan && !["cancelled", "completed"].includes(plan.status);
  const approval = plan?.approval;
  useEffect(() => {
    if (plan || message || status) set(true);
  }, [plan?.status, message, status]);
  useEffect(() => {
    if (!isTauri()) return;
    const off = listen("expand-panel", () => set(true), { target: "panel" });
    return () => {
      void off.then((fn) => fn());
    };
  }, []);
  useEffect(() => {
    if (!isTauri() || !ref.current) return;
    const el = ref.current;
    const observer = new ResizeObserver(() => {
      void getCurrentWindow().setSize(new LogicalSize(420, Math.ceil(el.getBoundingClientRect().height) + 2));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const send = (action: Command["action"], value?: string) => dispatch({ action, value });
  return (
    <div
      className="notch"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === "Escape") send("hide");
      }}
    >
      <header>
        <Orb />
        <button className="notch-status" aria-expanded={expanded} onClick={() => set(!expanded)}>
          {blocked
            ? "Open Voicela"
            : status || (approval ? "Review action" : dictation ? "Dictation" : "Agent")}
          {expanded ? <ChevronUp /> : <ChevronDown />}
        </button>
        {status && <span className="pulse" />}
        <button
          title={status ? "Stop listening" : "Start listening"}
          disabled={!status && blocked}
          onClick={() => send("toggle")}
        >
          {status ? <Square fill="currentColor" /> : <Mic />}
        </button>
        <button title="Open workspace" onClick={() => send("open")}>
          <Expand />
        </button>
        <button title="Hide voice panel" onClick={() => send("hide")}>
          <X />
        </button>
      </header>
      {expanded && (
        <div className="notch-body">
          {blocked ? (
            <p>
              {isTauri() ? "Open the workspace to finish setup." : "Open the dashboard to try the voice panel."}
            </p>
          ) : (
            <>
              <div className="switcher">
                {["Agent", "Dictation"].map((mode, i) => (
                  <button
                    key={mode}
                    aria-pressed={dictation === !!i}
                    disabled={!!status}
                    onClick={() => send("switch", mode)}
                  >
                    {mode}
                  </button>
                ))}
                {(active || status) && (
                  <button className="abort" onClick={() => send("stop")}>
                    Stop & cancel
                  </button>
                )}
              </div>
              {text && <p className="bubble">{text}</p>}
              {message && <p role="status">{message}</p>}
              {!dictation && plan && plan.status !== "cancelled" && (
                <div className="panel-result">
                  {approval ? (
                    <Review request={approval.request} />
                  ) : (
                    plan.steps.map((step, index) => (
                      <div key={index}>
                        <strong>
                          {label(step.request.tool)} · {label(step.status)}
                        </strong>
                        <p>{step.result || step.instruction}</p>
                      </div>
                    ))
                  )}
                  {approval && plan.status === "awaiting-approval" && (
                    <button
                      className="primary"
                      disabled={busy || !isTauri()}
                      onClick={() => send("approve", approval.id)}
                    >
                      Approve
                    </button>
                  )}
                  {["ready", "paused"].includes(plan.status) && (
                    <button
                      className="primary"
                      disabled={busy || !isTauri()}
                      onClick={() => send("run", plan.transcript)}
                    >
                      {isTauri() ? "Run plan" : "Windows only"}
                    </button>
                  )}
                  {active && <button onClick={() => send("cancel", plan.transcript)}>Cancel</button>}
                </div>
              )}
              {!isTauri() && <small>Browser preview · Speech may use an online service.</small>}
              {(!active || dictation) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!status && draft.trim()) {
                      send("submit", draft.trim());
                      setDraft("");
                    }
                  }}
                >
                  <input
                    aria-label="Panel request"
                    placeholder={dictation ? "Add to your draft…" : "Type a command…"}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <button title="Submit" disabled={!draft.trim() || !!status}>
                    <ArrowUp />
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
