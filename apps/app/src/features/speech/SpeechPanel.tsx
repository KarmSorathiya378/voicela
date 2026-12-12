import { useState } from "react";
import { Copy, Mic, Square, Trash2, Undo2, ArrowUp, AudioLines } from "lucide-react";
import type { useSpeech } from "./useSpeech";
import { Keys } from "../../ui/AppShell";
import { languages } from "../settings/PrivacyControls";
export type Voice = ReturnType<typeof useSpeech>;
export function capturing(s: Voice) {
  return s.phase !== "idle" || s.testing || s.permission === "requesting";
}
export function voiceStatus(s: Voice) {
  if (s.testing) return "Testing input";
  if (s.permission === "requesting") return "Requesting access";
  return { idle: "", starting: "Starting…", listening: "Listening", transcribing: "Transcribing…" }[s.phase];
}
export function Hold({ s, disabled = false }: { s: Voice; disabled?: boolean }) {
  const active = s.phase === "listening" || s.starting;
  if (!s.supported) return <p>Speech recognition is unavailable. You can still type.</p>;
  if (!s.native && s.permission !== "enabled")
    return (
      <button
        className="primary"
        disabled={disabled || s.permission === "requesting"}
        onClick={() => void s.enable()}
      >
        <Mic />
        Enable microphone
      </button>
    );
  return (
    <button
      className={"talk " + (active ? "active" : "")}
      disabled={!active && (disabled || s.testing || s.phase === "transcribing" || (s.native && !s.modelReady))}
      onPointerDown={(e) => {
        if (!e.button) {
          e.currentTarget.setPointerCapture(e.pointerId);
          s.start();
        }
      }}
      onPointerUp={s.stop}
      onLostPointerCapture={s.stop}
      onPointerCancel={s.stop}
      onKeyDown={(e) => {
        if ([" ", "Enter"].includes(e.key)) {
          e.preventDefault();
          if (!e.repeat) s.start();
        }
      }}
      onKeyUp={(e) => {
        if ([" ", "Enter"].includes(e.key)) {
          e.preventDefault();
          s.stop();
        }
      }}
      onBlur={s.stop}
    >
      {active ? <AudioLines /> : <Mic />}
      {active ? "Release to finish" : "Hold to speak"}
    </button>
  );
}
export function SpeechPanel({ s, submit, disabled }: { s: Voice; submit: () => void; disabled: boolean }) {
  const [message, setMessage] = useState("");
  const locked = capturing(s);
  const dict = s.dictation;
  return (
    <section className="speech-panel">
      <div className="composer">
        <textarea
          aria-label="Editable transcript"
          rows={4}
          value={s.text}
          readOnly={locked}
          placeholder={dict ? "Speak or type your draft…" : "What would you like to do?"}
          onChange={(e) => {
            s.replaceText(e.target.value);
            setMessage("");
          }}
          onKeyDown={(e) => {
            if (
              !dict &&
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              !disabled &&
              !locked &&
              s.text.trim()
            ) {
              e.preventDefault();
              submit();
            }
          }}
        />
        {s.interim && <p>{s.interim}</p>}
        <div className="toolbar">
          <button title="Undo" disabled={locked || !s.undoCount} onClick={s.undo}>
            <Undo2 />
          </button>
          <button
            title="Copy transcript"
            disabled={!s.text}
            onClick={() =>
              Promise.resolve()
                .then(() => navigator.clipboard.writeText(s.text))
                .then(
                  () => setMessage("Copied."),
                  () => setMessage("Select the text and press Ctrl+C."),
                )
            }
          >
            <Copy />
          </button>
          <button title="Clear" disabled={!s.text || locked} onClick={() => s.replaceText("")}>
            <Trash2 />
          </button>
          <div className="spacer" />
          {s.continuous ? (
            <button
              className="talk active"
              onClick={() =>
                void s.pauseListening().catch(() => window.dispatchEvent(new Event("voicela:emergency-stop")))
              }
            >
              <Square />
              Pause
            </button>
          ) : (
            <Hold s={s} disabled={disabled} />
          )}
          {!dict && (
            <button
              className="primary send"
              title="Use transcript"
              aria-label="Use transcript"
              disabled={!s.text.trim() || locked || disabled}
              onClick={submit}
            >
              <ArrowUp />
            </button>
          )}
        </div>
      </div>
      <div className="voice-hint">
        {s.native ? (
          <>
            {s.shortcutMessage.includes("in use") ? (
              s.shortcutMessage
            ) : (
              <span>
                Hold <Keys keys="Ctrl+Space" /> to speak
              </span>
            )}
            {!s.continuous && (
              <button disabled={locked || disabled || !s.modelReady} onClick={() => void s.startListening()}>
                Start continuous listening
              </button>
            )}
          </>
        ) : (
          <span>Browser preview · Speech may use an online service. Windows actions are off.</span>
        )}
      </div>
      <p role="status">{message || s.message}</p>
    </section>
  );
}
export function VoiceSettings({
  s,
  language,
  change,
}: {
  s: Voice;
  language: string;
  change: (language: string) => void;
}) {
  return (
    <div className="form">
      <h2>Speech input</h2>
      <fieldset disabled={capturing(s)}>
        <label>
          Language
          <select value={language} onChange={(e) => change(e.target.value)}>
            {Object.entries(languages).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {s.native && (
          <>
            <label>
              Microphone
              <select value={s.deviceId} onChange={(e) => s.chooseDevice(Number(e.target.value))}>
                {s.devices.map((device) => (
                  <option value={device.id} key={device.id}>
                    {device.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sensitivity · {s.sensitivity}%
              <input
                type="range"
                value={s.sensitivity}
                onChange={(e) => s.tune("sensitivity", Number(e.target.value))}
              />
            </label>
            <label>
              Pause between turns · {s.silenceMs / 1000}s
              <input
                type="range"
                min={900}
                max={3000}
                step={100}
                value={s.silenceMs}
                onChange={(e) => s.tune("silenceMs", Number(e.target.value))}
              />
            </label>
          </>
        )}
      </fieldset>
      {s.native && (
        <>
          <p>
            {s.modelReady
              ? "Whisper is ready. Your audio stays on this device."
              : "Waiting for offline speech recognition."}
          </p>
          <meter aria-label="Input level" value={s.level} />
          <button
            onClick={() => (s.testing ? s.stopTest() : void s.testMicrophone())}
            disabled={!s.testing && capturing(s)}
          >
            {s.testing ? "Stop test" : "Test microphone"}
          </button>
          <p>{s.message}</p>
        </>
      )}
      <h2>Keyboard shortcuts</h2>
      <label>
        Hold to speak
        <Keys keys="Ctrl+Space" />
      </label>
      <label>
        Capture external text
        <Keys keys="Ctrl+Shift+E" />
      </label>
    </div>
  );
}
