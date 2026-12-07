import type { Run } from "@/lib/types";
import CheckNowButton from "./CheckNowButton";

const TONE: Record<Run["status"], { label: string; cls: string }> = {
  ok: { label: "Updated", cls: "text-good" },
  action_needed: { label: "Action needed", cls: "text-warn" },
  nothing_due: { label: "Checked, nothing to update", cls: "text-muted" },
  skipped_holiday: { label: "Market closed, skipped", cls: "text-muted" },
  partial: { label: "Partly done", cls: "text-warn" },
  failed: { label: "Couldn't run", cls: "text-bad" },
  running: { label: "Running now", cls: "text-warn" },
};

function when(ts: string) {
  return new Date(ts).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
}

export default function LastRun({ run }: { run: Run | null }) {
  if (!run) return <div className="card p-4"><CheckNowButton /></div>;
  const t = TONE[run.status] ?? TONE.ok;
  const src = run.details?.source;
  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="label">{src === "button" ? "Manual check" : src === "manual" || src === "claude" ? "Claude update" : "Morning auto-check"} · {when(run.finished_at ?? run.started_at)}</div>
        <div className={`text-sm font-medium ${t.cls}`}>{t.label}</div>
      </div>
      {run.headline && <div className="mt-1.5 text-sm">{run.headline}</div>}
      {run.updated.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {run.updated.map((tk) => (
            <a key={tk} href={`/stock/${tk}`} className="text-xs rounded border px-2 py-0.5 hover:underline">{tk}</a>
          ))}
        </div>
      )}
      {run.summary && (
        <details className="mt-2">
          <summary className="text-xs text-muted cursor-pointer">Details</summary>
          <p className="mt-1.5 text-xs text-muted whitespace-pre-line">{run.summary}</p>
        </details>
      )}
      <div className="mt-3 pt-3 border-t"><CheckNowButton /></div>
    </div>
  );
}
