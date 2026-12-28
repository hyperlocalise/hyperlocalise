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
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { expect } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import {
  ownKeyMachineTranslationChoice,
  type OwnKeyMachineTranslationProvider,
} from "@/lib/providers/shared/model-preferences";

/** The test controls of docker/deepl-google-mock-e2e/server.mjs, published on the host. */
const MOCK_URL = process.env.E2E_DEEPL_GOOGLE_MOCK_URL ?? "http://localhost:4280";

export const DEEPL_MODEL = ownKeyMachineTranslationChoice("deepl");
export const GOOGLE_MODEL = ownKeyMachineTranslationChoice("google_translate");

/** An invented key. DeepL's keys that end in `:fx` are those of its free plan. */
export const inventEngineKey = (provider: OwnKeyMachineTranslationProvider) =>
  `e2e-${randomUUID()}${provider === "deepl" ? ":fx" : ""}`;

/** What the mock makes of a text. `language` is the engine's own code. */
export const deeplTranslation = (language: string, text: string) => `[DeepL ${language}] ${text}`;
export const googleTranslation = (language: string, text: string) => `[Google ${language}] ${text}`;

/** A translate request that DeepL or Google Translate received. */
type EngineRequest = {
  engine: "deepl" | "google";
  host: string;
  key: string | null;
  source: string | null;
  target: string;
  texts: string[];
  /** Who sent it: the web app, or `hl` in a sandbox for a file. */
  client: "web" | "hl";
  status: number;
};

/** The requests with this in one of their texts, oldest first. */
export async function engineRequestsWithText(text: string): Promise<EngineRequest[]> {
  const url = new URL(`/requests?${new URLSearchParams({ contains: text })}`, MOCK_URL);
  const response = await fetch(url);
  expect(response.status).toBe(200);
  return ((await response.json()) as { requests: EngineRequest[] }).requests;
}

/** Has the engine refuse a key from now on, or say that its plan has no characters left. */
export async function changeKeyAtEngine(key: string, state: "refused" | "used-up") {
  const response = await fetch(new URL("/keys", MOCK_URL), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, state }),
  });
  expect(response.status).toBe(200);
}

/** The DeepL and Google Translate keys a workspace has, as the database holds them. */
export function readEngineKeys(organizationId: string) {
  return db
    .select()
    .from(schema.organizationMachineTranslationCredentials)
    .where(eq(schema.organizationMachineTranslationCredentials.organizationId, organizationId));
}
