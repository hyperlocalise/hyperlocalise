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
import { http, HttpResponse } from "msw";

import { SUGGEST_PICTURE_WORDS_TOOL_NAME } from "@/lib/agent-contracts/picture-words";

const words = [{ number: 1, text: "Bắt đầu ngay" }];

/** One reply of the web chat's agent, in the pieces the server sends it in. */
const replyPieces = [
  { type: "start" },
  {
    type: "tool-input-available",
    toolCallId: "call-1",
    toolName: SUGGEST_PICTURE_WORDS_TOOL_NAME,
    input: { words },
  },
  { type: "tool-output-available", toolCallId: "call-1", output: { shown: words.length } },
  { type: "text-start", id: "answer" },
  { type: "text-delta", id: "answer", delta: "Text 1 is shorter now." },
  { type: "text-end", id: "answer" },
  { type: "finish" },
];

/** The chat's server: it starts a conversation and answers with shorter words for text 1. */
export const pictureAgentMswHandlers = [
  http.post("*/api/orgs/:organizationSlug/conversations", () =>
    HttpResponse.json(
      {
        conversation: { id: "conversation-1", title: "Shorter words" },
        message: { id: "message-1", text: "Make text 1 shorter" },
      },
      { status: 201 },
    ),
  ),
  http.post(
    "*/api/orgs/:organizationSlug/conversations/:conversationId/chat",
    () =>
      new HttpResponse(
        [...replyPieces.map((piece) => JSON.stringify(piece)), "[DONE]"]
          .map((data) => `data: ${data}\n\n`)
          .join(""),
        {
          headers: {
            "Content-Type": "text/event-stream",
            "x-vercel-ai-ui-message-stream": "v1",
          },
        },
      ),
  ),
];
