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
import {
  type DescMessage,
  fromBinary,
  fromJsonString,
  type MessageShape,
  toBinary,
  toJsonString,
} from "@bufbuild/protobuf";

import { ProtocolVersion } from "./gen/harmonia/v1/connect_pb";
import { ClientMessageSchema, ServerMessageSchema } from "./gen/harmonia/v1/envelope_pb";

/**
 * Harmonia frame encoding. Mirrors `internal/harmonia` in Go; the schema lives in
 * `proto/harmonia/v1` and `make proto` regenerates `./gen`.
 */

/** The protocol this client build speaks. */
export const HARMONIA_PROTOCOL_VERSION = ProtocolVersion.PROTOCOL_VERSION_1;

/**
 * How frames are encoded on a connection. `binary` (WebSocket binary frames) is the default;
 * `json` (text frames, readable in dev tools) is for development only.
 */
export type HarmoniaFrameFormat = "binary" | "json";

export type HarmoniaFrame = Uint8Array | string;

function encodeFrame<Desc extends DescMessage>(
  schema: Desc,
  message: MessageShape<Desc>,
  format: HarmoniaFrameFormat,
): HarmoniaFrame {
  return format === "json" ? toJsonString(schema, message) : toBinary(schema, message);
}

function decodeFrame<Desc extends DescMessage>(
  schema: Desc,
  frame: HarmoniaFrame,
): MessageShape<Desc> {
  // A text frame is JSON and a binary frame is protobuf, whatever format was asked for.
  // Unknown fields come from a newer server and are ignored, as binary decoding does.
  return typeof frame === "string"
    ? fromJsonString(schema, frame, { ignoreUnknownFields: true })
    : fromBinary(schema, frame);
}

export function encodeClientMessage(
  message: MessageShape<typeof ClientMessageSchema>,
  format: HarmoniaFrameFormat,
): HarmoniaFrame {
  return encodeFrame(ClientMessageSchema, message, format);
}

export function decodeServerMessage(
  frame: HarmoniaFrame,
): MessageShape<typeof ServerMessageSchema> {
  return decodeFrame(ServerMessageSchema, frame);
}
