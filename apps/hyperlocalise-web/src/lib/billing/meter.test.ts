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

import {
  create,
  equals,
  fromJson,
  type JsonValue,
  type MessageInitShape,
} from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import {
  AuthorizeReason,
  CredentialSource,
  RecordRequestSchema,
  type RecordRequest,
} from "./gen/billing/v1/meter_pb";
import { authorizeUsage, recordUsage } from "./meter";

const authorize = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ billing: { authorizeUsage: authorize } }),
}));

/** The plain-object form of a record, without the message class. */
type UsageInit = Exclude<MessageInitShape<typeof RecordRequestSchema>, RecordRequest>;

const organizationId = randomUUID();

function usage(overrides: UsageInit = {}): UsageInit {
  return {
    operationKey: `test:${randomUUID()}`,
    organizationId,
    lineItemId: "ai.translate.tokens",
    quantity: "1250",
    unit: "token",
    tokens: { inputTokens: BigInt(1000), cacheReadTokens: BigInt(250) },
    modelId: "openai/gpt-5",
    credentialSource: CredentialSource.GATEWAY,
    completedAt: timestampFromDate(new Date("2027-01-20T00:00:00Z")),
    ...overrides,
  };
}

const savedRows = () =>
  db.select().from(schema.usageOutbox).where(eq(schema.usageOutbox.organizationId, organizationId));

describe("recordUsage", () => {
  afterEach(async () => {
    await db
      .delete(schema.usageOutbox)
      .where(eq(schema.usageOutbox.organizationId, organizationId));
  });

  it("saves the whole record once, however often it is repeated", async () => {
    const record = usage();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await db.transaction((tx) => recordUsage(tx, "live", record));
      expect(result.ok).toBe(true);
    }
    const rows = await savedRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      operationKey: record.operationKey,
      status: "pending",
      attempts: 0,
      amountUsd: null,
    });
    const stored = fromJson(RecordRequestSchema, rows[0]!.payload as JsonValue);
    expect(equals(RecordRequestSchema, stored, create(RecordRequestSchema, record))).toBe(true);
  });

  it("keeps the tokens of an image without counting them as its quantity", async () => {
    const record = usage({ lineItemId: "media.image", unit: "image", quantity: "2" });
    const recorded = await db.transaction((tx) => recordUsage(tx, "live", record));
    expect(recorded.ok).toBe(true);
    expect(await savedRows()).toHaveLength(1);
  });

  it("saves nothing when the caller's transaction rolls back", async () => {
    await expect(
      db.transaction(async (tx) => {
        await recordUsage(tx, "live", usage());
        throw new Error("the work failed");
      }),
    ).rejects.toThrow("the work failed");
    expect(await savedRows()).toEqual([]);
  });

  it.each<[string, UsageInit]>([
    ["no operation key", { operationKey: "" }],
    ["an organization slug", { organizationId: "acme" }],
    ["no line item", { lineItemId: "" }],
    ["a negative quantity", { tokens: undefined, quantity: "-1" }],
    ["a quantity with an exponent", { tokens: undefined, quantity: "1e3" }],
    ["no unit", { unit: "" }],
    ["no completion time", { completedAt: undefined }],
    ["tokens without a model", { modelId: "" }],
    ["tokens without a credential source", { credentialSource: undefined }],
    ["a quantity that is not the sum of the tokens", { quantity: "1000" }],
    ["a negative token count", { tokens: { inputTokens: BigInt(-1) }, quantity: "0" }],
    ["a period without an end", { periodStart: timestampFromDate(new Date(0)) }],
    [
      "a period that ends at its start",
      { periodStart: timestampFromDate(new Date(0)), periodEnd: timestampFromDate(new Date(0)) },
    ],
  ])("refuses %s and keeps the transaction usable", async (_name, overrides) => {
    const valid = usage();
    await db.transaction(async (tx) => {
      const refused = await recordUsage(tx, "live", usage(overrides));
      expect(refused).toMatchObject({ ok: false, error: { code: "invalid_usage_record" } });
      await recordUsage(tx, "live", valid);
    });
    expect((await savedRows()).map((row) => row.operationKey)).toEqual([valid.operationKey]);
  });
});

describe("authorizeUsage", () => {
  const request = { operationKey: "video:1", organizationId, lineItemId: "media.video" };

  it("returns the billing service's answer", async () => {
    authorize.mockResolvedValue({
      reason: "AUTHORIZE_REASON_OUT_OF_CREDIT",
      fromANewerService: true,
    });
    const result = await authorizeUsage(request);
    expect(result).toMatchObject({
      ok: true,
      value: { allowed: false, reason: AuthorizeReason.OUT_OF_CREDIT },
    });
    expect(authorize).toHaveBeenCalledWith(request, { signal: expect.any(AbortSignal) });
  });

  it.each([
    [400, "invalid_authorize_request"],
    [503, "billing_unavailable"],
    [undefined, "billing_unavailable"],
  ])("maps status %s to %s", async (status, code) => {
    authorize.mockRejectedValue(new GoSvcClientError({ code: "x", message: "no", status }));
    expect(await authorizeUsage(request)).toMatchObject({ ok: false, error: { code } });
  });

  it("stops when the caller cancels", async () => {
    const controller = new AbortController();
    const reason = new Error("the job was cancelled");
    authorize.mockImplementation(async (_request, { signal }: { signal: AbortSignal }) => {
      controller.abort(reason);
      signal.throwIfAborted();
    });
    await expect(authorizeUsage(request, { signal: controller.signal })).rejects.toBe(reason);
  });
});
