"use server";

import { revalidatePath } from "next/cache";
import { runCheckNow } from "@/lib/data";

export type CheckState = { ok: boolean; message: string } | null;

export async function checkNow(_: CheckState): Promise<CheckState> {
  const res = await runCheckNow();
  revalidatePath("/");
  return res;
}
