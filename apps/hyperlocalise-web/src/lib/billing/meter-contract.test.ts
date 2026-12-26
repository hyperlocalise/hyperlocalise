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
import { create, fromJson, toJson } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { createClient, createRouterTransport } from "@connectrpc/connect";
import { describe, expect, it } from "vite-plus/test";

import {
  CredentialSource,
  MeterService,
  RecordRequestSchema,
  RecordStatus,
  type RecordRequest,
} from "./gen/billing/v1/meter_pb";

describe("meter contract", () => {
  it("sends a record stored as protobuf JSON unchanged", async () => {
    const record = create(RecordRequestSchema, {
      operationKey: "translation-job:1:fr",
      organizationId: "org-1",
      lineItemId: "ai.translate.tokens",
      quantity: "1250",
      unit: "token",
      tokens: { inputTokens: BigInt(1000), cacheReadTokens: BigInt(250) },
      modelId: "openai/gpt-5",
      credentialSource: CredentialSource.GATEWAY,
      completedAt: timestampFromDate(new Date("2027-01-20T00:00:00Z")),
    });
    const stored = toJson(RecordRequestSchema, record);
    expect(stored).toMatchObject({
      operationKey: "translation-job:1:fr",
      quantity: "1250",
      credentialSource: "CREDENTIAL_SOURCE_GATEWAY",
    });

    const received: RecordRequest[] = [];
    const transport = createRouterTransport(({ service }) => {
      service(MeterService, {
        record: (request) => {
          received.push(request);
          return { status: RecordStatus.RECORDED };
        },
      });
    });
    const response = await createClient(MeterService, transport).record(
      fromJson(RecordRequestSchema, stored),
    );

    expect(response.status).toBe(RecordStatus.RECORDED);
    expect(received).toEqual([record]);
  });

  it("keeps silent video apart from unknown audio in stored JSON", () => {
    const store = (media: { resolution?: string; hasAudio?: boolean }) =>
      toJson(RecordRequestSchema, create(RecordRequestSchema, { media }));

    expect(store({ resolution: "720p", hasAudio: false })).toEqual({
      media: { resolution: "720p", hasAudio: false },
    });
    expect(store({ resolution: "720p" })).toEqual({ media: { resolution: "720p" } });
  });
});
