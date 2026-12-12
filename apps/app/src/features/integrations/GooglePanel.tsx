import { RequestDetails } from "../engine/ActionCards";
import { CalendarDays, Mail } from "lucide-react";
import { useState } from "react";
import { GoogleAdapter, type GoogleAction, type GoogleMode } from "./index";
export function GooglePanel() {
  const [mode, setMode] = useState<GoogleMode>("sandbox");
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [status, setStatus] = useState("");
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ id: string; action: GoogleAction; mode: GoogleMode } | null>(null);
  const adapter = new GoogleAdapter(mode);
  const attempt = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setStatus(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="vs-google-panel" aria-label="Google integration">
      <h2>Gmail and Calendar</h2>
      <label>
        Mode
        <select
          disabled={busy}
          value={mode}
          onChange={(e) => {
            setMode(e.target.value as GoogleMode);
            setPreview(null);
          }}
        >
          <option value="sandbox">Sandbox — no Google writes</option>
          <option value="real">Real Google account</option>
        </select>
      </label>
      <p>
        Real mode needs your Google Desktop OAuth client with Gmail and Calendar APIs enabled. Sign-in opens
        your system browser. Credentials are stored in Windows Credential Manager.
      </p>
      <label>
        Desktop client ID
        <input value={clientId} onChange={(e) => setClientId(e.target.value)} />
      </label>
      <label>
        Desktop client secret
        <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} />
      </label>
      <button
        disabled={busy || mode !== "real"}
        onClick={() =>
          void attempt(async () => {
            setStatus("Waiting for Google consent…");
            setPreview(null);
            await adapter.connect(clientId, secret);
            setSecret("");
            setStatus("Google connected");
          })
        }
      >
        Connect Google
      </button>
      <button
        disabled={busy}
        onClick={() =>
          void attempt(async () => {
            setPreview(null);
            await adapter.disconnect();
            setStatus("Disconnected");
          })
        }
      >
        Disconnect Google
      </button>
      <label>
        Recipient
        <input type="email" value={to} onChange={(e) => setTo(e.target.value)} />
      </label>
      <label>
        Subject / event title
        <input value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label>
        Message
        <textarea value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <label>
        Start (RFC3339 with explicit UTC offset)
        <input value={start} onChange={(e) => setStart(e.target.value)} />
      </label>
      <label>
        End (RFC3339 with explicit UTC offset)
        <input value={end} onChange={(e) => setEnd(e.target.value)} />
      </label>
      <button
        disabled={busy}
        onClick={() =>
          void attempt(async () => {
            setPreview(await adapter.preview({ kind: "mail", to, subject, body }));
          })
        }
      >
        Preview email
      </button>
      <button
        disabled={busy}
        onClick={() =>
          void attempt(async () => {
            setPreview(await adapter.preview({ kind: "event", summary: subject, start, end }));
          })
        }
      >
        Preview event
      </button>
      {preview && (
        <div>
          <h3>Review exact content — {preview.mode}</h3>
          <article className="action-card">
            {preview.action.kind === "mail" ? (
              <>
                <div className="action-head">
                  <span className="tool-tile">
                    <Mail />
                  </span>
                  <strong>To {preview.action.to}</strong>
                </div>
                <div className="action-target">Subject · {preview.action.subject}</div>
                <RequestDetails
                  request={{
                    tool: "draft_message",
                    input: { recipient: preview.action.to, body: preview.action.body },
                  }}
                />
              </>
            ) : (
              <>
                <div className="action-head">
                  <span className="tool-tile">
                    <CalendarDays />
                  </span>
                  <strong>{preview.action.summary}</strong>
                </div>
                <RequestDetails
                  request={{
                    tool: "calendar_event",
                    input: {
                      title: preview.action.summary,
                      start: preview.action.start,
                      end: preview.action.end,
                    },
                  }}
                />
              </>
            )}
          </article>
          <button
            disabled={busy}
            onClick={() =>
              void attempt(async () => {
                const id = preview.id;
                setPreview(null);
                const result = await adapter.confirm(id);
                setStatus(
                  result.sandbox
                    ? "Sandbox completed. Nothing sent."
                    : result.verified
                      ? `Calendar result verified: ${result.id}`
                      : `Google accepted message ${result.id}. Delivery is not verified.`,
                );
              })
            }
          >
            Approve {preview.action.kind === "mail" ? "send" : "event creation"}
          </button>
          <button disabled={busy} onClick={() => setPreview(null)}>
            Cancel
          </button>
        </div>
      )}
      <p role="status">{status}</p>
    </section>
  );
}
