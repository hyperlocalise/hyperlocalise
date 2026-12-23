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
import { afterEach, describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { addLaraCharacters, keepLaraLocales, mergeLaraCharacters } from "./lara-characters";
import { recordLaraUsage } from "./lara-usage";

const organizationId = randomUUID();
const jobId = `job_${randomUUID()}`;
const usage = { organizationId, jobId, workKey: `job:${jobId}:run:1` };

const savedRows = async () => {
  const rows = await db
    .select()
    .from(schema.usageOutbox)
    .where(eq(schema.usageOutbox.organizationId, organizationId));
  return rows.sort((a, b) => a.operationKey.localeCompare(b.operationKey));
};

describe("Lara characters", () => {
  it.each([
    ["spaces and punctuation", "Hi, you!", 8],
    ["tags", "<b>Hi</b>", 9],
    ["placeholders", "Hi {name}", 9],
    ["an emoji as one", "Hi😀", 3],
    ["Thai without word breaks", "สวัสดี", 6],
    ["Chinese", "你好", 2],
  ])("counts %s", (_name, text, expected) => {
    expect(addLaraCharacters({}, "lara", "fr", text)).toEqual({ lara: { fr: expected } });
  });

  it("adds up strings for each engine and language", () => {
    const first = addLaraCharacters(
      addLaraCharacters({}, "lara", "fr", "One"),
      "lara",
      "de",
      "One",
    );
    expect(
      mergeLaraCharacters(first, { lara: { fr: 5, ja: 2 }, "lara-think-low": { fr: 7 } }),
    ).toEqual({ lara: { fr: 8, de: 3, ja: 2 }, "lara-think-low": { fr: 7 } });
    expect(first).toEqual({ lara: { fr: 3, de: 3 } });
  });

  it("keeps only the languages that were saved", () => {
    const characters = { lara: { fr: 1, de: 2 }, "lara-think-low": { de: 3 } };
    expect(keepLaraLocales(characters, (locale) => locale === "fr")).toEqual({ lara: { fr: 1 } });
    expect(keepLaraLocales(characters, () => false)).toBeUndefined();
  });
});

describe("recordLaraUsage", () => {
  afterEach(async () => {
    await db
      .delete(schema.usageOutbox)
      .where(eq(schema.usageOutbox.organizationId, organizationId));
  });

  it("writes one record per target locale", async () => {
    const result = await db.transaction((tx) =>
      recordLaraUsage(tx, { ...usage, characters: { lara: { fr: 1200, de: 900, ja: 0 } } }),
    );
    expect(result.ok).toBe(true);
    expect(await savedRows()).toMatchObject(
      [
        ["de", "900"],
        ["fr", "1200"],
      ].map(([locale, quantity]) => ({
        operationKey: `${usage.workKey}:lara:${locale}`,
        status: "pending",
        payload: {
          lineItemId: "mt.lara.characters",
          unit: "character",
          modelId: "lara/lara",
          quantity,
          jobId,
          credentialSource: "CREDENTIAL_SOURCE_GATEWAY",
        },
      })),
    );
  });

  it("records Lara Think under its own line item, beside standard Lara", async () => {
    await recordLaraUsage(db, {
      ...usage,
      characters: { lara: { fr: 100 }, "lara-think-low": { fr: 40 } },
    });
    expect(await savedRows()).toMatchObject([
      {
        operationKey: `${usage.workKey}:lara-think-low:fr`,
        payload: {
          lineItemId: "mt.lara_think.low.characters",
          modelId: "lara/lara-think-low",
          quantity: "40",
        },
      },
      {
        operationKey: `${usage.workKey}:lara:fr`,
        payload: { lineItemId: "mt.lara.characters", modelId: "lara/lara", quantity: "100" },
      },
    ]);
  });

  it("records a repeated attempt once, and a later run of the job on its own", async () => {
    await recordLaraUsage(db, { ...usage, characters: { lara: { fr: 100 } } });
    await recordLaraUsage(db, { ...usage, characters: { lara: { fr: 100 } } });
    await recordLaraUsage(db, {
      ...usage,
      workKey: `job:${jobId}:run:2`,
      characters: { lara: { fr: 40 } },
    });
    expect((await savedRows()).map((row) => row.payload.quantity)).toEqual(["100", "40"]);
  });

  it("writes nothing when a record is refused", async () => {
    const result = await db.transaction((tx) =>
      recordLaraUsage(tx, {
        ...usage,
        organizationId: "acme",
        characters: { lara: { fr: 1, de: 1 } },
      }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_usage_record" } });
    expect(await savedRows()).toEqual([]);
  });
});
