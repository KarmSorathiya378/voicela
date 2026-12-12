import { useCallback, useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { api, type StateSnapshot, type ToolDescriptor, type ActivityEntry } from "./api";
import { EnginePanel, useIntentEngine } from "./features/engine";
import { useSpeech, type SpeechPhase } from "./features/speech";
import { capturing, SpeechPanel, voiceStatus } from "./features/speech/SpeechPanel";
import { FloatingPanel, Panel, usePanelBridge, type Command } from "./features/panel";
import { TextWorkspace } from "./features/dictation";
import AppShell, { Tabs, type Page, type Navigate } from "./ui/AppShell";
import { Dashboard } from "./ui/Dashboard";
import { Activity } from "./ui/Activity";
import { SettingsPanel, Welcome } from "./features/settings";
import { Permissions, saved, store, usePrivacy } from "./features/settings/PrivacyControls";
import { GooglePanel } from "./features/integrations/GooglePanel";
import { WorkflowPanel } from "./features/workflows/WorkflowPanel";
import { ContextPanel } from "./features/context/ContextPanel";
import { ToolRegistry } from "./features/tools/ToolRegistry";
import { createStateSpeaker } from "./features/tts/controller";

export default function App() {
  return new URLSearchParams(window.location.search).has("panel") ? <FloatingPanel /> : <MainWorkspace />;
}
const defaults: Partial<Record<Page, string>> = {
  Agent: "Commands",
  Dictation: "Write",
  Apps: "Permissions",
  Settings: "General",
};
function MainWorkspace() {
  const native = isTauri();
  const engine = useIntentEngine();
  const privacy = usePrivacy();
  const [page, setPage] = useState<Page>("Dashboard");
  const [tab, setTab] = useState("");
  const [name, rename] = useState(() => saved("name"));
  const [theme, setTheme] = useState(() => saved("theme", "system"));
  const [panel, setPanel] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null);
  const [tools, setTools] = useState<ToolDescriptor[]>([]);
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const captureSync = useRef<Promise<unknown>>(Promise.resolve());
  const phase = useCallback(
    (value: SpeechPhase) => {
      if (!native) return;
      captureSync.current = captureSync.current
        .then(() => api.setState(value === "starting" ? "listening" : value))
        .catch(() => undefined);
      if (value === "starting" && !welcome && (!document.hasFocus() || !["Agent", "Dictation"].includes(page)))
        void invoke("panel_window", { action: "peek" }).catch((e) => setError(String(e)));
    },
    [native, welcome, page],
  );
  const s = useSpeech({
    language: privacy.value.language,
    blockShortcuts: welcome || !privacy.ready,
    disabled: !privacy.ready,
    onPhaseChange: phase,
    onDictationReady: () => {}, // useSpeech owns the draft. Never insert without review.
    onSpeechReady: async (text) => {
      const id = generation.current;
      await captureSync.current;
      if (id !== generation.current || welcome) return;
      await engine.controller.handleListeningTurn(text);
    },
  });
  const [cues] = useState(() =>
    createStateSpeaker(async (state) => {
      if (!("speechSynthesis" in window) || state === "listening") return;
      window.speechSynthesis.speak(
        new SpeechSynthesisUtterance(state === "completed" ? "Plan complete" : "Action failed"),
      );
    }),
  );
  const [announce, setAnnounce] = useState(() => saved("announce") === "true");
  useEffect(() => {
    if (announce && !capturing(s)) cues.transition(engine.plan?.status ?? "idle");
  }, [announce, cues, engine.plan?.status, s.phase, s.testing]);
  const refresh = useCallback(async () => {
    if (!native) return;
    const [state, list, activity] = await Promise.all([
      api.getState(),
      api.getTools(),
      api.getActivityLog(200),
    ]);
    setSnapshot(state);
    setTools(list);
    setEntries(activity);
  }, [native]);
  useEffect(() => {
    if (!native) return;
    const poll = () => void refresh().catch((e) => setError(String(e)));
    poll();
    const timer = window.setInterval(poll, 3000);
    window.addEventListener("voicela:history-changed", poll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("voicela:history-changed", poll);
    };
  }, [refresh, native, privacy.value, engine.plan?.status]);
  const emergency = () => window.dispatchEvent(new Event("voicela:emergency-stop"));
  useEffect(() => {
    const stop = async () => {
      generation.current++;
      await engine.controller.cancel();
      if (!native) return;
      const pending = (await api.getState()).pending_approval;
      if (pending && !engine.controller.getSnapshot().plan?.approval) await api.approveTool(pending.id, false);
      await refresh();
    };
    const handle = () => void stop().catch((e) => setError(String(e)));
    window.addEventListener("voicela:emergency-stop", handle);
    return () => window.removeEventListener("voicela:emergency-stop", handle);
  }, [native, engine.controller, refresh]);
  const go: Navigate = (next, section) => {
    const change = () => {
      setPage(next);
      setTab(section ?? defaults[next] ?? "");
      setError("");
    };
    if ((next === "Dictation" || next === "Agent") && s.dictation !== (next === "Dictation")) {
      if (s.continuous) {
        void s
          .pauseListening()
          .then(() => {
            s.setDictation(next === "Dictation");
            change();
          })
          .catch((e) => setError(String(e)));
        return;
      }
      if (capturing(s)) {
        setError("Finish recording before switching voice modes.");
        return;
      }
      s.setDictation(next === "Dictation");
    }
    change();
  };
  const statusForListener = capturing(s);
  useEffect(() => {
    if (!native) return;
    const off = listen<string>(
      "panel-action",
      ({ payload }) => {
        if (!welcome && !statusForListener && ["dictation", "edit", "assistant"].includes(payload)) {
          setPage(payload === "assistant" ? "Agent" : "Dictation");
          setTab(payload === "edit" ? "Edit" : payload === "assistant" ? "Commands" : "Write");
        }
      },
      { target: "main" },
    );
    return () => {
      void off.then((fn) => fn());
    };
  }, [native, welcome, statusForListener]);
  const before = useRef(false);
  function setup() {
    if (capturing(s)) {
      setError("Finish recording before starting setup.");
      return;
    }
    before.current = s.dictation;
    s.setDictation(true);
    s.practice(true);
    setPanel(false);
    setWelcome(true);
  }
  const started = useRef(false);
  useEffect(() => {
    if (privacy.ready && !started.current) {
      started.current = true;
      if (
        (native && !privacy.value.onboarding_complete) ||
        new URLSearchParams(window.location.search).has("setup")
      )
        setup();
    }
  }, [privacy.ready]);
  function finish(person?: string) {
    s.practice(false);
    s.setDictation(before.current);
    if (person !== undefined) {
      rename(person);
      store("name", person);
      go("Dashboard");
    } else s.chooseLanguage(privacy.value.language);
    setWelcome(false);
  }
  function openPanel() {
    if (native) void invoke("panel_window", { action: "show" }).catch((e) => setError(String(e)));
    else setPanel(true);
  }
  function submit(text = s.text) {
    if (capturing(s)) return;
    engine.controller.submitTranscript(text);
  }
  function dispatch(command: Command) {
    const { action } = command;
    const value = "value" in command ? command.value : undefined;
    if ("revision" in command && command.revision !== engine.plan?.revision) return;
    if (action === "hide") {
      setPanel(false);
      return;
    }
    if (action === "open") {
      setPanel(false);
      go(s.dictation ? "Dictation" : "Agent");
      return;
    }
    if (action === "stop") {
      emergency();
      return;
    }
    if (welcome || !privacy.ready) return;
    switch (action) {
      case "switch":
        go(value === "Dictation" ? "Dictation" : "Agent");
        break;
      case "toggle":
        if (s.continuous) void s.pauseListening().catch((e) => setError(String(e)));
        else if (s.testing) s.stopTest();
        else if (status) s.stop();
        else if (native) void s.startListening();
        else if (!s.supported) setError("Browser speech is unavailable. Type a request instead.");
        else if (s.permission === "enabled") s.start();
        else void s.enable();
        break;
      case "submit":
        if (value && !capturing(s)) {
          if (s.dictation) s.replaceText([s.text, value].filter(Boolean).join(" "));
          else if (!engine.isActive) {
            s.replaceText(value);
            submit(value);
          }
        }
        break;
      case "approve":
        if (value && engine.plan?.approval?.id === value) void engine.controller.approve();
        break;
      case "cancel":
        void engine.controller.cancel();
        break;
      case "pause":
        engine.controller.stop();
        break;
      case "dismiss":
        engine.controller.dismiss();
        break;
      case "revise":
        engine.controller.revise(command.revision, command.index, command.request);
        break;
      case "run":
        if (native) void engine.controller.run();
        break;
    }
  }
  const status = voiceStatus(s);
  const view = {
    dictation: s.dictation,
    status,
    text: welcome ? "" : s.interim || s.text,
    message: welcome ? "" : error || (!s.dictation && engine.notice) || s.message,
    plan: welcome ? null : engine.plan,
    level: s.level,
    shortcut: s.shortcutMessage.startsWith("Hold"),
    busy: engine.busy,
    blocked: welcome || !privacy.ready,
  };
  usePanelBridge(view, dispatch);
  const pending = snapshot?.pending_approval;
  const review = engine.plan?.approval ? () => go("Agent") : pending ? () => go("Agent", "Tools") : undefined;
  const writing = page === "Dictation" && tab === "Write";
  const commanding = page === "Agent" && tab === "Commands";
  return (
    <AppShell
      page={page}
      go={go}
      name={name}
      theme={theme}
      status={status || (engine.busy || pending || engine.isActive ? "Task active" : "")}
      stop={emergency}
      panel={openPanel}
      setup={setup}
      review={review}
    >
      {privacy.error && (
        <p role="alert">
          {privacy.error} <button onClick={() => void privacy.load()}>Retry</button>
        </p>
      )}
      {error && (
        <p role="alert">
          {error} <button onClick={() => setError("")}>Dismiss</button>
        </p>
      )}
      {!privacy.ready && !privacy.error && <p>Loading preferences…</p>}
      {page === "Dashboard" ? (
        <Dashboard
          go={go}
          name={name}
          configured={privacy.value.onboarding_complete}
          shortcut={s.shortcutMessage}
          setup={setup}
          openPanel={openPanel}
        />
      ) : (
        <div className="row page-head">
          <h1>{page}</h1>
          <button className="button" onClick={openPanel}>
            Voice panel
          </button>
        </div>
      )}
      {(page === "History" || page === "Insights") && (
        <Activity
          key={page}
          insights={page === "Insights"}
          entries={entries}
          go={go}
          days={privacy.value.retention_days}
        />
      )}
      {page === "Agent" && <Tabs tabs={["Commands", "Tools", "Screen"]} active={tab} change={setTab} />}
      {page === "Dictation" && <Tabs tabs={["Write", "Edit"]} active={tab} change={setTab} />}
      <div hidden={!writing && !commanding}>
        {commanding && native && <p>Spoken commands run on release. Typed requests wait for review.</p>}
        <SpeechPanel s={s} submit={() => submit()} disabled={!s.dictation && engine.isActive} />
      </div>
      <div hidden={page !== "Dictation"} aria-label="Dictation and editing workspace">
        <TextWorkspace edit={tab === "Edit"} transcript={s.dictation ? s.text : ""} />
      </div>
      <div hidden={!commanding}>
        <EnginePanel
          engine={engine}
          dispatch={dispatch}
          fill={(text) => {
            s.replaceText(text);
            document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();
          }}
        />
      </div>
      <div hidden={page !== "Agent" || tab !== "Tools"} className="form">
        <ToolRegistry
          tools={tools}
          snapshot={snapshot}
          desktop={native}
          onRefresh={refresh}
          engineMounted={!!engine.plan?.approval}
        />
      </div>
      <div hidden={page !== "Agent" || tab !== "Screen"} className="form">
        {native ? (
          page === "Agent" && tab === "Screen" && <ContextPanel />
        ) : (
          <div aria-label="Screen context">
            <h2>Screen context</h2>
            <p>
              Capture a window or selected area in the Windows app. Review the extracted text before summarizing
              it locally.
            </p>
          </div>
        )}
      </div>
      {page === "Apps" && (
        <>
          <Tabs tabs={["Permissions", "Google", "Workflows"]} active={tab} change={setTab} />
          {tab === "Permissions" && (
            <div className="permissions">
              <p>
                {native
                  ? "Enabled tools can run by voice. Changes still require review."
                  : "Preview permissions here. These choices won’t change your Windows settings."}
              </p>
              <Permissions
                value={privacy.value}
                busy={!privacy.ready || privacy.busy}
                change={(next) => void privacy.save(next)}
              />
            </div>
          )}
        </>
      )}
      <div className="form" hidden={page !== "Apps" || tab !== "Google"}>
        {!native && <p>Connect accounts and preview requests in the Windows app.</p>}
        <fieldset disabled={!native}>
          <GooglePanel />
        </fieldset>
      </div>
      <div className="form" hidden={page !== "Apps" || tab !== "Workflows"}>
        {!native && <p>Workflow execution requires the Windows app.</p>}
        <fieldset disabled={!native}>
          <WorkflowPanel />
        </fieldset>
      </div>
      {page === "Settings" && (
        <>
          <SettingsPanel
            theme={theme}
            setTheme={(v) => {
              setTheme(v);
              store("theme", v);
            }}
            privacy={privacy}
            s={s}
            setup={setup}
            tab={tab}
            changeTab={setTab}
            blocked={!!pending}
            name={name}
            rename={(v) => {
              rename(v);
              store("name", v);
            }}
          />
          {tab === "Voice" && (
            <div className="form">
              <label>
                Announce task results
                <input
                  type="checkbox"
                  role="switch"
                  checked={announce}
                  onChange={(e) => {
                    setAnnounce(e.target.checked);
                    store("announce", String(e.target.checked));
                  }}
                />
              </label>
            </div>
          )}
        </>
      )}
      {welcome && <Welcome privacy={privacy} s={s} name={name} finish={finish} />}
      {panel && !native && (
        <div className="panel-preview">
          <Panel view={view} dispatch={dispatch} />
        </div>
      )}
    </AppShell>
  );
}
