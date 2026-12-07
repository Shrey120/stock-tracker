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
      <span className="text-xs text-muted">
        {state ? state.message : "Uses Portfolio Insight's Zerodha connection (click Connect Zerodha there first if it's a new day)."}
      </span>
    </form>
  );
}
