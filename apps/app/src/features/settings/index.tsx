import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { ArrowRight, Check, Monitor, Moon, Sun, X } from "lucide-react";
import { Dialog, Orb, Tabs } from "../../ui/AppShell";
import { adapter } from "../adapters";
import { Hold, VoiceSettings, capturing, type Voice } from "../speech/SpeechPanel";
import { languages, Permissions, PrivacyControls, saved, store, type Privacy } from "./PrivacyControls";

export function Welcome({
  privacy,
  s,
  name,
  finish,
}: {
  privacy: Privacy;
  s: Voice;
  name: string;
  finish: (name?: string) => void;
}) {
  const [step, setStep] = useState(0);
  const [person, setPerson] = useState(name);
  const [draft, setDraft] = useState(privacy.value);
  const locked = capturing(s) || privacy.busy;
  const close = () => {
    if (!locked) finish();
  };
  async function next() {
    if (locked) return;
    if (step === 1) s.chooseLanguage(draft.language);
    if (step < 3) setStep(step + 1);
    else if (await privacy.save({ ...draft, onboarding_complete: true })) finish(person.trim());
  }
  return (
    <Dialog title="Guided setup" setup close={close}>
      <section className="setup-card">
        <button className="close" aria-label="Close setup" disabled={locked} onClick={close}>
          <X />
        </button>
        <Orb />
        <div className="dots" aria-label={"Step " + (step + 1) + " of 4"}>
          {[0, 1, 2, 3].map((n) => (
            <i key={n} className={n <= step ? "done" : ""} />
          ))}
        </div>
        <div className="step" key={step}>
          {step === 0 ? (
            <>
              <h1>Hi, I’m Voicela.</h1>
              <p>What should I call you?</p>
              <input
                autoFocus
                aria-label="Your name"
                placeholder="Your name"
                autoComplete="given-name"
                maxLength={38}
                value={person}
                onChange={(e) => setPerson(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void next();
                }}
              />
            </>
          ) : step === 1 ? (
            <>
              <h1>Choose your language</h1>
              <p>You can change this later in Settings.</p>
              <div className="language-list">
                {Object.entries(languages).map(([code, label]) => (
                  <button
                    aria-pressed={draft.language === code}
                    key={code}
                    onClick={() => setDraft({ ...draft, language: code })}
                  >
                    {label}
                    {draft.language === code && <Check />}
                  </button>
                ))}
              </div>
            </>
          ) : step === 2 ? (
            <>
              <h1>What can I help with?</h1>
              <p>
                Optional tools. Opening apps and finding files can run by voice without a second prompt. Notes
                always need approval.
              </p>
              <Permissions short busy={locked} value={draft} change={setDraft} />
            </>
          ) : (
            <>
              <h1>Try your voice</h1>
              <p>
                Say “My first voice note” or type below. Practice never runs commands.{" "}
                {s.native ? "Speech stays on your PC." : "Browser speech may be processed online."}
              </p>
              <Hold s={s} />
              <textarea
                aria-label="Practice"
                rows={2}
                value={s.text}
                placeholder="Your words will appear here"
                readOnly={locked}
                onChange={(e) => s.replaceText(e.target.value)}
              />
              <small role="status">{s.interim || s.message}</small>
            </>
          )}
        </div>
        {privacy.error && <p role="alert">{privacy.error}</p>}
        <div className="row">
          <button onClick={() => (step ? setStep(step - 1) : close())} disabled={locked}>
            {step ? "Back" : "Set up later"}
          </button>
          <button className="primary" disabled={locked} onClick={() => void next()}>
            {step === 3 ? "Finish setup" : "Continue"}
            <ArrowRight />
          </button>
        </div>
      </section>
    </Dialog>
  );
}
export function SettingsPanel({
  privacy,
  theme,
  setTheme,
  s,
  setup,
  tab,
  changeTab,
  blocked,
  name,
  rename,
}: {
  privacy: Privacy;
  theme: string;
  setTheme: (v: string) => void;
  s: Voice;
  setup: () => void;
  tab: string;
  changeTab: (v: string) => void;
  blocked: boolean;
  name: string;
  rename: (v: string) => void;
}) {
  const [startup, setStartup] = useState(false);
  const [shortcut, setShortcut] = useState(() => saved("panelShortcut", "Control+Shift+Space"));
  const [allowed, setAllowed] = useState("");
  const [excluded, setExcluded] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const native = isTauri();
  useEffect(() => {
    if (!native || tab !== "Desktop") return;
    void adapter
      .getPolicy()
      .then((p) => {
        setAllowed(p.allowed.join(", "));
        setExcluded(p.excluded.join(", "));
      })
      .catch((e) => setStatus(String(e)));
    void invoke<boolean>("startup_enabled")
      .then(setStartup)
      .catch((e) => setStatus(String(e)));
  }, [native, tab]);
  async function save(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      setStatus("Saved.");
    } catch (e) {
      setStatus(String(e));
    } finally {
      setBusy(false);
    }
  }
  const split = (v: string) =>
    v
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  return (
    <>
      <Tabs tabs={["General", "Voice", "Privacy", "Desktop"]} active={tab} change={changeTab} />
      {tab === "General" && (
        <div className="form">
          <h2>Appearance</h2>
          <div className="themes">
            {[Sun, Moon, Monitor].map((Icon, i) => {
              const id = ["light", "dark", "system"][i];
              return (
                <button key={id} aria-pressed={theme === id} onClick={() => setTheme(id)}>
                  <i className={id} />
                  <span>
                    <Icon />
                    {id}
                  </span>
                </button>
              );
            })}
          </div>
          <h2>Profile</h2>
          <label>
            Your name
            <input value={name} maxLength={38} onChange={(e) => rename(e.target.value)} />
          </label>
          <p>Your name and appearance are stored on this device.</p>
          <button onClick={setup} disabled={capturing(s)}>
            Run guided setup
          </button>
        </div>
      )}
      {tab === "Voice" && (
        <VoiceSettings
          s={s}
          language={privacy.value.language}
          change={(v) =>
            void privacy.save({ ...privacy.value, language: v }).then((ok) => {
              if (ok) s.chooseLanguage(v);
            })
          }
        />
      )}
      {tab === "Privacy" && <PrivacyControls privacy={privacy} blocked={blocked} />}
      {tab === "Desktop" && (
        <div className="form">
          <h2>Windows</h2>
          {!native && <p>Available in the Windows desktop app.</p>}
          <fieldset disabled={!native || busy}>
            <label>
              Launch when I sign in
              <input
                type="checkbox"
                role="switch"
                checked={startup}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  void save(async () => {
                    await invoke("set_startup", { enabled });
                    setStartup(enabled);
                  });
                }}
              />
            </label>
            <label>
              Open voice panel
              <input value={shortcut} onChange={(e) => setShortcut(e.target.value)} />
            </label>
            <button
              onClick={() =>
                void save(async () => {
                  await invoke("set_panel_shortcut", { value: shortcut });
                  store("panelShortcut", shortcut);
                })
              }
            >
              Register shortcut
            </button>
            <p>Close to hide Voicela. Reopen or quit from the system tray.</p>
            <h2>Application access</h2>
            <p>
              Use executable names separated by commas. A blank allow list permits ordinary apps. Exclusions
              always win.
            </p>
            <label>
              Allowed apps
              <input value={allowed} placeholder="notepad.exe" onChange={(e) => setAllowed(e.target.value)} />
            </label>
            <label>
              Excluded apps
              <input value={excluded} onChange={(e) => setExcluded(e.target.value)} />
            </label>
            <button
              onClick={() =>
                void save(() => adapter.setPolicy({ allowed: split(allowed), excluded: split(excluded) }))
              }
            >
              Save app access
            </button>
          </fieldset>
          <p role="status">{status}</p>
        </div>
      )}
    </>
  );
}
