import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  AppWindow,
  CalendarDays,
  Check,
  FileSearch,
  Globe,
  Mail,
  Monitor,
  MousePointer2,
  NotebookPen,
  ScanText,
  Send,
  type LucideIcon,
} from "lucide-react";
export type Settings = {
  onboarding_complete: boolean;
  language: string;
  tools: Record<string, boolean>;
  integrations: Record<string, boolean>;
  retention_days: number;
  diagnostics: boolean;
};
const defaults: Settings = {
  onboarding_complete: false,
  language: "en",
  tools: {},
  integrations: {},
  retention_days: 0,
  diagnostics: false,
};
export function saved(key: string, fallback = "") {
  try {
    return localStorage.getItem("voicela." + key) ?? fallback;
  } catch {
    return fallback;
  }
}
export function store(key: string, value: string) {
  try {
    localStorage.setItem("voicela." + key, value);
  } catch {
    /* Session-only preferences */
  }
}
export function usePrivacy() {
  const native = isTauri();
  const [value, setValue] = useState<Settings>(() => {
    try {
      return native ? defaults : (JSON.parse(saved("previewSettings")) ?? defaults);
    } catch {
      return defaults;
    }
  });
  const [ready, setReady] = useState(!native);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    try {
      const next = await invoke<Settings>("get_privacy_settings");
      setValue(next);
      setReady(true);
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }
  useEffect(() => {
    if (native) void load();
  }, [native]);
  async function save(next: Settings) {
    if (!ready || busy) return false;
    setBusy(true);
    setError("");
    try {
      if (native) await invoke("set_privacy_settings", { settings: next });
      else store("previewSettings", JSON.stringify(next));
      setValue(next);
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { value, save, ready, busy, error, load };
}
export type Privacy = ReturnType<typeof usePrivacy>;
export const languages = { en: "English", auto: "Auto-detect", hi: "Hindi", gu: "Gujarati" };
const options: Record<string, [string, string, LucideIcon, string]> = {
  open_app: ["Windows apps", "Open installed applications", AppWindow, "#1685f8"],
  find_file: ["File search", "Find files by name", FileSearch, "#da9420"],
  create_note: ["Notes", "Save local notes after review", NotebookPen, "#eea814"],
  browser_search: ["Web search", "Search in your browser", Globe, "#0088dc"],
  control_app: ["App controls", "Inspect and control windows", MousePointer2, "#806de7"],
  calendar_event: ["Calendar", "Preview events only", CalendarDays, "#f65160"],
  draft_message: ["Messages", "Preview messages only", Send, "#19b486"],
};
const integrations: typeof options = {
  google: ["Google Workspace", "Gmail and Calendar access", Mail, "#e6533f"],
  application_access: ["Application access", "Read and edit selected text", Monitor, "#5083e8"],
  page_context: ["Screen context", "Local screen capture and OCR", ScanText, "#69788c"],
};
export function Permissions({
  value,
  change,
  busy,
  short = false,
}: {
  value: Settings;
  change: (next: Settings) => void;
  busy: boolean;
  short?: boolean;
}) {
  return (
    <>
      {(["tools", "integrations"] as const).map((group) =>
        short && group === "integrations" ? null : (
          <div key={group}>
            {!short && <h2>{group === "tools" ? "Agent tools" : "Integrations"}</h2>}
            <div className="app-list">
              {Object.entries(group === "tools" ? options : integrations)
                .slice(0, short ? 3 : undefined)
                .map(([key, [title, help, Icon, color]]) => (
                  <label key={key}>
                    <b style={{ backgroundColor: color }}>
                      <Icon />
                    </b>
                    <span>
                      <strong>{title}</strong>
                      <small>{help}</small>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label={title}
                      checked={!!value[group][key]}
                      disabled={busy}
                      onChange={(e) =>
                        change({ ...value, [group]: { ...value[group], [key]: e.target.checked } })
                      }
                    />
                  </label>
                ))}
            </div>
          </div>
        ),
      )}
    </>
  );
}
export function PrivacyControls({ privacy, blocked }: { privacy: Privacy; blocked: boolean }) {
  const { value, save, busy } = privacy;
  const [status, setStatus] = useState("");
  async function history(clear: boolean) {
    if (clear && !window.confirm("Delete all local activity and saved notes? This cannot be undone.")) return;
    try {
      const result = await invoke(clear ? "clear_activity_log" : "export_private_history");
      setStatus(clear ? "Activity and notes deleted." : "Export saved to " + result);
      window.dispatchEvent(new Event("voicela:history-changed"));
    } catch (e) {
      setStatus(String(e));
    }
  }
  return (
    <div className="form">
      <h2>History & privacy</h2>
      <fieldset disabled={busy}>
        <label>
          Keep activity for
          <select
            value={value.retention_days}
            onChange={(e) => {
              const days = Number(e.target.value);
              if (
                days < value.retention_days &&
                !window.confirm("Older activity will be deleted immediately. Continue?")
              )
                return;
              void save({ ...value, retention_days: days });
            }}
          >
            {[0, 1, 7, 30, 90].map((days) => (
              <option key={days} value={days}>
                {!days ? "Do not retain" : days + " day" + (days === 1 ? "" : "s")}
              </option>
            ))}
          </select>
        </label>
        <p>
          Activity includes requests and file paths. Notes you explicitly save stay on this device until you
          delete them. Exports also include your notes.
        </p>
        <button disabled={!isTauri()} onClick={() => void history(false)}>
          Export history
        </button>
        <button className="danger" disabled={!isTauri() || blocked} onClick={() => void history(true)}>
          Delete activity and notes
        </button>
        <p role="status">{status}</p>
      </fieldset>
      <label>
        Local diagnostics
        <input
          type="checkbox"
          role="switch"
          checked={value.diagnostics}
          disabled={busy}
          onChange={(e) => void save({ ...value, diagnostics: e.target.checked })}
        />
      </label>
      <p>
        Only counts and timing data. Speech runs locally on Windows. Web searches and Google actions contact
        external services.
      </p>
      <p>
        <Check /> Manage app permissions in Apps.
      </p>
    </div>
  );
}
