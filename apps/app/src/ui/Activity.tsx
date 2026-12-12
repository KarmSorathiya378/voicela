import { useState } from "react";
import { ChartNoAxesColumn, History, Search, NotebookPen, Sparkles } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import type { ActivityEntry } from "../api";
import type { Navigate } from "./AppShell";

function note(entry: ActivityEntry) {
  if (entry.tool === "create_note" && entry.status === "executed") {
    try {
      const parsed = JSON.parse(entry.intent);
      if (typeof parsed.title === "string" && typeof parsed.body === "string")
        return parsed as { title: string; body: string };
    } catch {
      /* Legacy entries may be plain text. */
    }
  }
}
export function Activity({
  insights,
  entries,
  go,
  days,
}: {
  insights: boolean;
  entries: ActivityEntry[];
  go: Navigate;
  days: number;
}) {
  const [query, setQuery] = useState("");
  const list = entries.filter((entry) =>
    [entry.intent, entry.tool.replace(/_/g, " "), entry.status]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const counts = new Map<string, number>();
  for (const entry of entries)
    if (entry.status === "executed") counts.set(entry.tool, (counts.get(entry.tool) ?? 0) + 1);
  const empty = insights ? !counts.size : !list.length;
  const Icon = insights ? ChartNoAxesColumn : History;
  return (
    <>
      {!insights && (
        <div className="search">
          <Search />
          <input
            type="search"
            placeholder="Search activity and notes"
            aria-label="Search activity"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      {empty ? (
        <div className="empty">
          <Icon />
          <h2>
            {query && !insights ? "No matches" : insights ? "No completed actions yet" : "No activity yet"}
          </h2>
          <p>
            {query && !insights
              ? "Try a different word or tool."
              : !isTauri()
                ? "Your activity is available in the Windows app."
                : days
                  ? "Completed tasks will appear here."
                  : "Activity history is off. Notes you save will still appear in History."}
          </p>
          <button className="button" onClick={() => go("Settings", "Privacy")}>
            History settings
          </button>
        </div>
      ) : (
        <div className="form">
          {insights ? (
            <>
              <h2>Completed actions</h2>
              <p>Based on the latest {entries.length} local records.</p>
              {Array.from(counts)
                .sort((a, b) => b[1] - a[1])
                .map(([key, n]) => (
                  <label key={key}>
                    {key.replace(/_/g, " ")}
                    <meter value={n} max={Math.max(...counts.values())} />
                    {n}
                  </label>
                ))}
            </>
          ) : (
            list.map((entry) => {
              const saved = note(entry);
              return (
                <div key={entry.id} className="entry">
                  {saved ? <NotebookPen /> : <Sparkles />}
                  <div>
                    <strong>{saved?.title ?? entry.tool.replace(/_/g, " ")}</strong>
                    <p>{saved?.body ?? entry.intent}</p>
                    <small>
                      {new Date(entry.timestamp).toLocaleString()} ·{" "}
                      {saved ? "Saved note" : entry.status.replace(/_/g, " ")}
                    </small>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </>
  );
}
