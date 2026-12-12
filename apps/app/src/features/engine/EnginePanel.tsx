import { ArrowUpRight, Sparkles } from "lucide-react";
import type { IntentEngineBinding } from "./useIntentEngine";
import { intentExamples, supportedInstructions } from "./parser";
import { ActionCards, type PlanCommand } from "./ActionCards";

export function EnginePanel({
  engine,
  fill,
  dispatch,
}: {
  engine: IntentEngineBinding;
  fill: (v: string) => void;
  dispatch: (command: PlanCommand) => void;
}) {
  const { plan, busy, notice, audit } = engine;
  return (
    <section className="intent-engine form">
      {notice && <p role="status">{notice}</p>}
      {plan && plan.status !== "cancelled" ? (
        <ActionCards key={plan.revision} plan={plan} busy={busy} dispatch={dispatch} />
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
