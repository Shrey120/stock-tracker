import "server-only";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import type { Card, CardInput, LatestCard, Run, Stock } from "./types";

const fixtureMode = process.env.ST_FIXTURE === "1";

function db() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  return createClient(url, key, {
    auth: { persistSession: false },
    // Never let Next.js cache database reads: new cards must show up immediately.
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}

function fixtures(): CardInput[] {
  const dir = path.join(process.cwd(), "fixtures");
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      return Array.isArray(d) ? d : [d];
    });
}

const STOCK_KEYS = ["name", "sector", "exchange", "description"] as const;

export async function getLatest(): Promise<LatestCard[]> {
  if (fixtureMode) {
    const all = fixtures();
    const by = new Map<string, CardInput[]>();
    all.forEach((c) => by.set(c.ticker, [...(by.get(c.ticker) ?? []), c]));
    return [...by.values()].map((cs) => {
      const s = [...cs].sort((a, b) => b.card_date.localeCompare(a.card_date));
      return { ...s[0], card_count: cs.length } as LatestCard;
    });
  }
  const { data, error } = await db().from("st_latest").select("*").eq("archived", false);
  if (error) throw new Error(error.message);
  return (data ?? []) as LatestCard[];
}

export async function getStock(ticker: string): Promise<{ stock: Stock | null; cards: Card[] }> {
  if (fixtureMode) {
    const cs = fixtures().filter((c) => c.ticker === ticker);
    if (!cs.length) return { stock: null, cards: [] };
    const sorted = cs.sort((a, b) => b.card_date.localeCompare(a.card_date));
    return { stock: sorted[0], cards: sorted };
  }
  const client = db();
  const [{ data: stock, error: e1 }, { data: cards, error: e2 }] = await Promise.all([
    client.from("st_stocks").select("*").eq("ticker", ticker).maybeSingle(),
    client.from("st_cards").select("*").eq("ticker", ticker).order("card_date", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  if (e1) throw new Error(e1.message);
  if (e2) throw new Error(e2.message);
  return { stock: (stock as Stock) ?? null, cards: (cards ?? []) as Card[] };
}

export async function insertCards(inputs: CardInput[]): Promise<{ ticker: string; card_date: string }[]> {
  if (fixtureMode) throw new Error("Saving is turned off in preview mode");
  const client = db();
  const out: { ticker: string; card_date: string }[] = [];
  for (const input of inputs) {
    const stock: Stock = { ticker: input.ticker, name: input.name };
    STOCK_KEYS.forEach((k) => {
      if (input[k] !== undefined) (stock as Record<string, unknown>)[k] = input[k];
    });
    const { error: se } = await client.from("st_stocks").upsert(stock, { onConflict: "ticker" });
    if (se) throw new Error(`${input.ticker}: ${se.message}`);
    const card: Record<string, unknown> = { ...input };
    STOCK_KEYS.forEach((k) => delete card[k]);
    delete card.id;
    delete card.created_at;
    delete card.card_count;
    delete card.archived;
    const { error: ce } = await client.from("st_cards").insert(card);
    if (ce) throw new Error(`${input.ticker}: ${ce.message}`);
    out.push({ ticker: input.ticker, card_date: input.card_date });
  }
  return out;
}

export async function getLastRun(): Promise<Run | null> {
  if (fixtureMode) return null;
  const { data, error } = await db()
    .from("st_runs")
    .select("id,run_date,started_at,finished_at,status,headline,summary,updated,details")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return (data as Run) ?? null;
}

/** Runs the st-check edge function now (the "Check now" button). Exact Zerodha + closes data.
 *  If cards need rewriting and the Claude scheduled task has an API trigger configured
 *  (CLAUDE_ROUTINE_URL + CLAUDE_ROUTINE_TOKEN), it also starts that task so Claude writes them. */
export async function runCheckNow(): Promise<{ ok: boolean; message: string }> {
  if (fixtureMode) return { ok: false, message: "Checking is turned off in preview mode" };
  const client = db();
  const { data: secret, error } = await client.rpc("pf_cron_secret");
  if (error || !secret) return { ok: false, message: "Couldn't authorise the check" };
  const r = await fetch(`${process.env.SUPABASE_URL}/functions/v1/st-check`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-cron-secret": String(secret) },
    body: JSON.stringify({ manual: true }),
    cache: "no-store",
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, message: body?.error ?? `Check failed (${r.status})` };
  const checked = String(body?.message ?? "Checked");

  // Which tickers need a fresh card, from the run just logged
  const { data: run } = await client.from("st_runs").select("details").eq("details->>source", "button")
    .order("started_at", { ascending: false }).limit(1).maybeSingle();
  const need: string[] = (run?.details as { need_cards?: string[] } | null)?.need_cards ?? [];
  if (!need.length) return { ok: true, message: checked };

  const url = process.env.CLAUDE_ROUTINE_URL, token = process.env.CLAUDE_ROUTINE_TOKEN;
  if (!url || !token) return { ok: true, message: `${checked}. Cards to rewrite: ${need.join(", ")} (press "Write cards with Claude" → Run now, or wait for the 9:40 run).` };

  // Don't start Claude twice: skip if it was started in the last 20 minutes
  const { data: last } = await client.from("st_settings").select("value").eq("key", "last_claude_fire").maybeSingle();
  if (last?.value && Date.now() - Date.parse(last.value) < 20 * 60_000)
    return { ok: true, message: `${checked}. Claude is already writing cards (started ${new Date(last.value).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}).` };

  const f = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "experimental-cc-routine-2026-04-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text: `Started from the tracker's Check now button. Write fresh verdict cards for: ${need.join(", ")}.` }),
    cache: "no-store",
  });
  if (!f.ok) return { ok: true, message: `${checked}. Couldn't start Claude (${f.status}); the 9:40 run will write cards for ${need.join(", ")}.` };
  await client.from("st_settings").upsert({ key: "last_claude_fire", value: new Date().toISOString() });
  return { ok: true, message: `${checked}. Claude is now writing cards for ${need.join(", ")}; they appear here in about 10–15 minutes (your computer needs to be on).` };
}
