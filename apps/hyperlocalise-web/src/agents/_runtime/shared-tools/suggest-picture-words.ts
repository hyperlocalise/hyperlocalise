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
import { z } from "zod";

import { defineAgentTool } from "@/agents/_runtime/define-agent-tool";
import { suggestPictureWordsSchema } from "@/lib/agent-contracts/picture-words";

/**
 * Offers new words for the image or video open in the editor. It saves nothing: the editor puts the
 * words from the call in the person's draft, where they keep or undo each one.
 */
export function createSuggestPictureWordsTool() {
  return defineAgentTool({
    description:
      "Put new translations of numbered texts into the image or video the person has open in the content editor. They see old and new text and decide. It saves nothing and does not redraw the picture.",
    inputSchema: suggestPictureWordsSchema,
    outputSchema: z.object({ shown: z.number(), next: z.string() }),
    execute: async ({ words }) => ({
      shown: words.length,
      next: "The person sees the new words beside the old ones, with Keep and Undo. Say in one short sentence what you changed. Don't repeat the words.",
    }),
  });
}
