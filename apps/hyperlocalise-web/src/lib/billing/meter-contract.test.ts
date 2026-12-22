import { create, fromJson, toJson } from "@bufbuild/protobuf";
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
      quantity: "1250.5",
      unit: "token",
      tokens: { inputTokens: BigInt(1000), cacheReadTokens: BigInt(250) },
      credentialSource: CredentialSource.GATEWAY,
    });
    const stored = toJson(RecordRequestSchema, record);
    expect(stored).toMatchObject({
      operationKey: "translation-job:1:fr",
      quantity: "1250.5",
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
});
