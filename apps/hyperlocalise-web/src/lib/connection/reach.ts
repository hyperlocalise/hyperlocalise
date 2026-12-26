/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { env } from "@/lib/env";
import { DEFAULT_GO_SVC_BASE_URL } from "@/lib/go-svc/go-svc-request";

import { statusUrl } from "./status-page";

/** Long enough for a slow connection. */
const TIMEOUT_MS = 10_000;

const ask = (address: string, init?: RequestInit) =>
  fetch(address, {
    cache: "no-store",
    credentials: "omit",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...init,
  });

async function webAnswers() {
  const response = await ask("/api/health");
  if (response.status < 500) return true;
  // It also fails when only a part that few pages need is down.
  const body = (await response.json()) as { checks?: { database?: boolean } };
  return body.checks?.database === true;
}

async function apiAnswers() {
  const baseUrl = (env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_GO_SVC_BASE_URL).replace(/\/+$/, "");
  return (await ask(`${baseUrl}/health`)).status < 500;
}

/** Whether both of our servers answer. */
export async function reachApp(): Promise<boolean> {
  try {
    const answers = await Promise.all([webAnswers(), apiAnswers()]);
    return answers.every(Boolean);
  } catch {
    return false;
  }
}

/** Whether our status page answers, which doesn't run on our servers. */
export async function reachInternet(): Promise<boolean> {
  try {
    // Another site: the browser hides the answer, but fails when there is none.
    await ask(statusUrl, { mode: "no-cors", method: "HEAD" });
    return true;
  } catch {
    return false;
  }
}
