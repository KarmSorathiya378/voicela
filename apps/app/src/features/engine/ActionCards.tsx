import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import {
  AppWindow,
  CalendarDays,
  Check,
  Copy,
  FileText,
  FolderSearch,
  Globe,
  MessageCircle,
  MousePointer2,
  NotebookPen,
  Pencil,
  X,
} from "lucide-react";
import type { FileMatch, ToolInput } from "../../api";
import type { Plan, PlanStep } from "./planner";
import { validateRequest } from "./understanding";
import "./cards.css";

const kinds = {
  draft_message: [MessageCircle, "Message draft"],
  calendar_event: [CalendarDays, "Calendar event"],
  create_note: [NotebookPen, "Local note"],
  find_file: [FolderSearch, "File search"],
  browser_search: [Globe, "Web search"],
  open_app: [AppWindow, "Open app"],
  control_app: [MousePointer2, "App control"],
} as const;

function CopyButton({ value, label }: { value: string; label: string }) {
  const [result, setResult] = useState("");
  useEffect(() => {
    if (result !== "Copied") return;
    const timer = window.setTimeout(() => setResult(""), 1600);
    return () => window.clearTimeout(timer);
  }, [result]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("Copied");
    } catch {
      setResult("Select the text to copy it manually.");
    }
  }
  return (
    <span className="copy-action">
      <span role="status" className={result === "Copied" ? "copy-confirmation" : undefined}>
        {result}
      </span>
      <button type="button" title={result || label} aria-label={label} onClick={copy}>
        {result === "Copied" ? <Check /> : <Copy />}
      </button>
    </span>
  );
}

function fileSize(bytes: number) {
  const unit = Math.min(4, Math.floor(Math.log10(Math.max(1, bytes)) / 3));
  return (
    (bytes / 1000 ** unit).toLocaleString(undefined, { maximumFractionDigits: 1 }) +
    " " +
    ["B", "KB", "MB", "GB", "TB"][unit]
  );
}

function Files({ files, summary }: { files: FileMatch[]; summary: string }) {
  const [selected, select] = useState("");
  return (
    <>
      <div className="file-grid" role="region" aria-label="Matching files" tabIndex={0}>
        <div className="file-columns">
          <span>Name</span>
          <span>Size</span>
          <span>Modified</span>
        </div>
        {files.map((file) => {
          const date = file.modified_ms === null ? null : new Date(file.modified_ms);
          const name = file.path.split(/[\\/]/).pop();
          return (
            <div className="file-row" key={file.path}>
              <button
                type="button"
                aria-expanded={selected === file.path}
                title={file.path}
                onClick={() => select(selected === file.path ? "" : file.path)}
              >
                <span>
                  <FileText />
                  <bdi>{name}</bdi>
                </span>
                <span>{fileSize(file.bytes)}</span>
                <span title={date?.toLocaleString()}>
                  {date?.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" }) ??
                    "—"}
                </span>
              </button>
              {selected === file.path && (
                <div className="file-path">
                  <bdi>{file.path}</bdi>
                  <CopyButton label="Copy file path" value={file.path} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      <details className="scan-details">
        <summary>{summary.includes("incomplete") ? "Partial results" : "Search details"}</summary>
        {summary}
      </details>
    </>
  );
}

export function RequestDetails({ request }: { request: ToolInput }) {
  switch (request.tool) {
    case "draft_message":
    case "create_note":
      return (
        <div className="draft-paper">
          <div dir="auto">{request.input.body}</div>
          <CopyButton
            value={request.input.body}
            label={request.tool === "draft_message" ? "Copy message" : "Copy note"}
          />
        </div>
      );
    case "calendar_event": {
      const { start, end } = request.input;
      const time = (value: string) => (
        <time dateTime={value}>{value.replace("T", " ").replace(/Z$/, " UTC")}</time>
      );
      return (
        <div className="event-times">
          <span>Starts</span>
          {time(start)}
          <span>Ends</span>
          {time(end)}
        </div>
      );
    }
    case "control_app":
      return (
        <div className="action-target">
          <strong>
            {request.input.action} · {request.input.window} window
          </strong>
          <div>{request.input.target}</div>
        </div>
      );
    case "open_app":
      return <div className="action-target">{request.input.app}</div>;
    case "find_file":
    case "browser_search":
      return <div className="action-target">{request.input.query}</div>;
  }
}

function titleFor(request: ToolInput, count: number) {
  if (request.tool === "draft_message") return request.input.recipient;
  if (request.tool === "create_note" || request.tool === "calendar_event") return request.input.title;
  if (request.tool === "find_file" && count)
    return request.input.query + " — " + count + (count === 1 ? " item" : " items");
  return kinds[request.tool][1];
}

function Editor({
  original,
  save,
  discard,
}: {
  original: ToolInput;
  save: (next: ToolInput) => void;
  discard: () => void;
}) {
  const [draft, change] = useState(original);
  const error = validateRequest(draft);
  return (
    <form
      className="card-editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (!error) save(draft);
      }}
    >
      {Object.entries(draft.input).map(([field, value], i) => {
        const props = {
          value,
          autoFocus: i === 0,
          required: true,
          onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            change({ ...draft, input: { ...draft.input, [field]: e.target.value } } as ToolInput),
        };
        return (
          <label key={field}>
            {field === "body" ? "Text" : field}
            {field === "body" ? <textarea {...props} rows={3} /> : <input {...props} />}
          </label>
        );
      })}
      {error && <div role="alert">{error}</div>}
      <div className="card-controls">
        <button type="button" onClick={discard}>
          Discard edits
        </button>
        <button className="card-primary" disabled={!!error}>
          Save changes
        </button>
      </div>
    </form>
  );
}

export type PlanCommand =
  | { action: "run" | "cancel" | "pause" | "dismiss"; revision: number }
  | { action: "approve"; value: string }
  | { action: "revise"; revision: number; index: number; request: ToolInput };

export function ActionCard({
  step,
  edit,
  close,
  save,
  discard,
}: {
  step: PlanStep;
  edit?: () => void;
  close?: () => void;
  save?: (request: ToolInput) => void;
  discard?: () => void;
}) {
  const { request, status, result, files } = step;
  const [Icon, kind] = kinds[request.tool];
  const title = titleFor(request, files?.length ?? 0);
  const preview = request.tool === "draft_message" || request.tool === "calendar_event";
  const approving = status === "awaiting-approval";
  return (
    <article className="action-card" data-tool={request.tool} data-state={status} aria-label={kind}>
      <div className="action-head">
        <span className="tool-tile">
          <Icon />
        </span>
        <strong dir="auto">{title}</strong>
        {status === "executed" && <Check className="action-check" aria-label="Completed" />}
        {preview && <span className="action-type">Preview only</span>}
        {!preview && title !== kind && request.tool === "create_note" && (
          <span className="action-type">Local note</span>
        )}
        {edit && (
          <button type="button" title="Edit draft" aria-label="Edit draft" onClick={edit}>
            <Pencil />
          </button>
        )}
        {close && (
          <button type="button" title="Dismiss result" aria-label="Dismiss result" onClick={close}>
            <X />
          </button>
        )}
      </div>
      {save && discard ? (
        <Editor original={request} save={save} discard={discard} />
      ) : files?.length && result ? (
        <Files files={files} summary={result.split("\n")[0]} />
      ) : (
        <>
          <RequestDetails request={request} />
          {preview && (
            <div className="action-caption">
              {request.tool === "draft_message"
                ? "Copy the draft to send it in your app."
                : "No event will be added."}
            </div>
          )}
          {approving && (
            <div className="action-caption">
              {preview ? (
                "Approve this simulation?"
              ) : request.tool === "create_note" ? (
                <>
                  <strong>Save note on this device?</strong> Delete it anytime in Settings.
                </>
              ) : (
                "Allow this action on your computer?"
              )}
            </div>
          )}
          {result && status !== "simulated" && (
            <div className="action-result" role="status">
              {result}
            </div>
          )}
        </>
      )}
    </article>
  );
}

export function ActionCards({
  plan,
  busy,
  dispatch,
}: {
  plan: Plan;
  busy: boolean;
  dispatch: (command: PlanCommand) => void;
}) {
  const [editIndex, setEditing] = useState<number | null>(null);
  const { status, revision, approval } = plan;
  const ready = status === "ready";
  const editing = ready ? editIndex : null;
  const desktop = isTauri();
  const finished = status === "completed";
  return (
    <div className="action-stack">
      {plan.steps.map((item, index) => {
        const step =
          item.status === "awaiting-approval" && approval ? { ...item, request: approval.request } : item;
        const editable =
          ready && !busy && ["create_note", "calendar_event", "draft_message"].includes(step.request.tool);
        return (
          <ActionCard
            key={index}
            step={step}
            edit={editable && editing === null ? () => setEditing(index) : undefined}
            save={
              editable && editing === index
                ? (request) => dispatch({ action: "revise", revision, index, request })
                : undefined
            }
            discard={() => setEditing(null)}
            close={finished && index === 0 ? () => dispatch({ action: "dismiss", revision }) : undefined}
          />
        );
      })}
      {!finished && editing === null && (
        <div className="card-controls">
          <button onClick={() => dispatch({ action: "cancel", revision })}>Cancel</button>
          {(status === "running" || status === "awaiting-approval") && (
            <button onClick={() => dispatch({ action: "pause", revision })}>Pause</button>
          )}
          {status === "awaiting-approval" && approval && (
            <button
              className="card-primary"
              disabled={busy || !desktop}
              onClick={() => dispatch({ action: "approve", value: approval.id })}
            >
              Approve
            </button>
          )}
          {(ready || status === "paused") &&
            (desktop ? (
              <button
                className="card-primary"
                disabled={busy}
                onClick={() => dispatch({ action: "run", revision })}
              >
                {ready ? "Run plan" : "Resume plan"}
              </button>
            ) : (
              <span>Run in the Windows app</span>
            ))}
        </div>
      )}
    </div>
  );
}
