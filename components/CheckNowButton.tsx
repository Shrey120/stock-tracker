"use client";

import { useFormState, useFormStatus } from "react-dom";
import { checkNow, type CheckState } from "@/app/check/actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="text-sm rounded border px-3 py-1.5 hover:bg-black/5 disabled:opacity-60">
      {pending ? "Checking Zerodha…" : "Check now"}
    </button>
  );
}

export default function CheckNowButton() {
  const [state, action] = useFormState<CheckState, FormData>(checkNow, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <Submit />
      <a href="https://claude.ai/scheduled-task/trig_01XdvtwMNs2NVFS8uspTpzMs" target="_blank" rel="noreferrer"
         className="text-sm rounded border px-3 py-1.5 hover:bg-black/5">Write cards with Claude ↗</a>
      <span className="text-xs text-muted">
        {state ? state.message : "Check now uses Portfolio Insight's Zerodha connection (Connect Zerodha there first on a new day). To get new cards, open the Claude task and press Run now."}
      </span>
    </form>
  );
}
