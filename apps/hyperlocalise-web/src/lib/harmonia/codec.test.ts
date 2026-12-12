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
import { create, toBinary, toJsonString } from "@bufbuild/protobuf";
import { describe, expect, it } from "vite-plus/test";

import { decodeServerMessage, encodeClientMessage, HARMONIA_PROTOCOL_VERSION } from "./codec";
import { ClientKind, ProtocolVersion } from "./gen/harmonia/v1/connect_pb";
import { TranslationStatus } from "./gen/harmonia/v1/entities_pb";
import { ClientMessageSchema, ServerMessageSchema } from "./gen/harmonia/v1/envelope_pb";
import { ErrorCode } from "./gen/harmonia/v1/error_pb";

const hello = create(ClientMessageSchema, {
  requestId: BigInt(1),
  body: {
    case: "hello",
    value: {
      protocolVersion: HARMONIA_PROTOCOL_VERSION,
      client: { kind: ClientKind.WEB, version: "1.0.0", clientId: "install-1" },
      sessionToken: "token",
    },
  },
});

const delta = create(ServerMessageSchema, {
  body: {
    case: "delta",
    value: {
      subscriptionId: "sub-1",
      cursor: "c1.prod.10:12:11",
      changes: [
        {
          mutationId: "mutation-1",
          change: {
            case: "upsert",
            value: {
              entity: {
                case: "translation",
                value: {
                  id: "translation-1",
                  keyId: "key-1",
                  locale: "fr-FR",
                  text: "Bonjour",
                  status: TranslationStatus.APPROVED,
                  version: BigInt(3),
                },
              },
            },
          },
        },
      ],
    },
  },
});

describe("harmonia codec", () => {
  it("speaks protocol version 1", () => {
    expect(HARMONIA_PROTOCOL_VERSION).toBe(ProtocolVersion.PROTOCOL_VERSION_1);
  });

  it("encodes client messages as binary by default and JSON in debug mode", () => {
    expect(encodeClientMessage(hello, "binary")).toEqual(toBinary(ClientMessageSchema, hello));

    const json = encodeClientMessage(hello, "json");
    expect(typeof json).toBe("string");
    expect(JSON.parse(json as string)).toMatchObject({
      requestId: "1",
      hello: { protocolVersion: "PROTOCOL_VERSION_1", client: { kind: "CLIENT_KIND_WEB" } },
    });
  });

  it("decodes binary and JSON server frames", () => {
    expect(decodeServerMessage(toBinary(ServerMessageSchema, delta))).toEqual(delta);
    expect(decodeServerMessage(toJsonString(ServerMessageSchema, delta))).toEqual(delta);
  });

  it("ignores fields added by a newer server", () => {
    const frame = JSON.stringify({
      requestId: "4",
      error: {
        code: "ERROR_CODE_UPDATE_REQUIRED",
        updateRequired: { minimumClientVersion: "2.0.0" },
      },
      addedInAFutureVersion: true,
    });

    const message = decodeServerMessage(frame);
    expect(message.body.case).toBe("error");
    if (message.body.case === "error") {
      expect(message.body.value.code).toBe(ErrorCode.UPDATE_REQUIRED);
      expect(message.body.value.updateRequired?.minimumClientVersion).toBe("2.0.0");
    }
  });
});
