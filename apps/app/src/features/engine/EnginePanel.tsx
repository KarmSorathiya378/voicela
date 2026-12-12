import { isTauri } from "@tauri-apps/api/core";
import { ArrowUpRight, CircleCheck, Clock3, Sparkles } from "lucide-react";
import type { IntentEngineBinding } from "./useIntentEngine";
import type { ToolInput } from "../../api";
import { intentExamples, supportedInstructions } from "./parser";

export const label = (value: string) => value.replace(/[_-]/g, " ");
export function Review({ request }: { request: ToolInput }) {
  const preview = ["calendar_event", "draft_message"].includes(request.tool);
  return (
    <div className="review">
      <strong>
        {preview
          ? "Preview only"
          : request.tool === "create_note"
            ? "Save note on this device?"
            : "Allow this action?"}
      </strong>
      <dl>
        {Object.entries(request.input).map(([key, value]) => (
          <div key={key}>
            <dt>{label(key)}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
      {preview && <p>Nothing will be sent or scheduled.</p>}
      {request.tool === "create_note" && <p>Saved until you delete activity and notes in Settings.</p>}
    </div>
  );
}
export function EnginePanel({ engine, fill }: { engine: IntentEngineBinding; fill: (v: string) => void }) {
  const { plan, controller, busy, notice, audit } = engine;
  const desktop = isTauri();
  return (
    <section className="intent-engine form">
      {notice && <p role="status">{notice}</p>}
      {plan && plan.status !== "cancelled" ? (
        <>
          <div className="row">
            <h2>Action plan</h2>
            <small>{label(plan.status)}</small>
          </div>
          {plan.steps.map((step, i) => (
            <details key={i}>
              <summary>
                {step.status === "executed" ? <CircleCheck /> : <Clock3 />}
                {step.instruction} · {label(step.status)}
              </summary>
              <pre>{JSON.stringify(step.request.input, null, 2)}</pre>
            </details>
          ))}
          {plan.steps.map(
            (step, i) =>
              step.result && (
                <p className="result" key={i}>
                  {step.result}
                </p>
              ),
          )}
          {plan.approval && <Review request={plan.approval.request} />}
          {plan.status === "awaiting-approval" && (
            <button className="primary" disabled={!desktop || busy} onClick={() => void controller.approve()}>
              Approve
            </button>
          )}
          {["ready", "paused"].includes(plan.status) && (
            <button className="primary" disabled={!desktop || busy} onClick={() => void controller.run()}>
              {plan.status === "ready" ? "Run plan" : "Resume plan"}
            </button>
          )}
          {["running", "awaiting-approval"].includes(plan.status) && (
            <button onClick={controller.stop}>Pause plan</button>
          )}
          {plan.status !== "completed" && <button onClick={() => void controller.cancel()}>Cancel plan</button>}
          {!desktop && <p>Run this plan in the Windows app.</p>}
        </>
      ) : (
        <>
          <h2>Try a command</h2>
          {intentExamples.slice(0, 5).map((example) => (
            <button className="example" key={example} onClick={() => fill(example)}>
              <Sparkles />
              {example}
              <ArrowUpRight />
            </button>
          ))}
        </>
      )}
      <details>
        <summary>Supported instructions</summary>
        <p>{supportedInstructions}</p>
        <p>
          Join up to eight steps with “then”. In continuous listening, say “approve” or “cancel plan” to respond
          to a request.
        </p>
      </details>
      {audit.length > 0 && (
        <details>
          <summary>Session log</summary>
          {audit.map((event) => (
            <p key={event.id}>
              {new Date(event.time).toLocaleTimeString()} · {event.message}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
