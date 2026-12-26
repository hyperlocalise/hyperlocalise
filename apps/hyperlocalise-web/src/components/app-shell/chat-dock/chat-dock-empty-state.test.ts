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
import { describe, expect, it } from "vite-plus/test";
import type { MessageDescriptor } from "react-intl";

import { buildChatDockSuggestions } from "./chat-dock-empty-state";
import type { ChatDockPageContext } from "./store/chat-dock-store";

function formatMessage(descriptor: MessageDescriptor, values?: Record<string, string>) {
  let message = typeof descriptor.defaultMessage === "string" ? descriptor.defaultMessage : "";
  if (values) {
    for (const [key, value] of Object.entries(values)) {
      message = message.replace(`{${key}}`, value);
    }
  }
  return message;
}

describe("buildChatDockSuggestions", () => {
  it("shows find-context and media localization chips without page context", () => {
    const suggestions = buildChatDockSuggestions(null, formatMessage);

    expect(suggestions.map((suggestion) => suggestion.id)).toEqual([
      "find-context",
      "localize-image",
      "localize-video",
    ]);
    expect(suggestions[0]?.label).toBe("What's the context of a string");
    expect(suggestions[0]?.prompt).toBe("What's the context of ");
    expect(suggestions[1]?.label).toBe("Localize an image");
    expect(suggestions[1]?.prompt).toBe("Localize the attached image to ");
    expect(suggestions[2]?.label).toBe("Localize a short video");
    expect(suggestions[2]?.prompt).toBe("Localize the attached video to ");
  });

  it("shows only the selected segment chip using the source string", () => {
    const pageContext: ChatDockPageContext = {
      kind: "content-editor-segment",
      segmentId: "seg-02",
      key: "checkout.submit",
      sourceText: "Submit order",
    };

    const suggestions = buildChatDockSuggestions(pageContext, formatMessage);

    expect(suggestions.map((suggestion) => suggestion.id)).toEqual(["segment-context"]);
    expect(suggestions[0]?.label).toBe("Context of Submit order");
    expect(suggestions[0]?.prompt).toBe('What\'s the context of "Submit order"?');
  });

  it("keeps emoji intact at the label boundary", () => {
    const prefix = "checkout.delivery.shippingAddress.";
    const sourceText = prefix + "👩🏽‍💻.confirmationMessage";
    const [suggestion] = buildChatDockSuggestions(
      { kind: "content-editor-segment", segmentId: "checkout", key: "address", sourceText },
      formatMessage,
    );
    expect(suggestion?.label).toBe(`Context of ${prefix}👩🏽‍💻…`);
    expect(suggestion?.prompt).toContain(sourceText);
  });

  it("truncates long source strings in the pill label only", () => {
    const longSource = "a".repeat(50);
    const pageContext: ChatDockPageContext = {
      kind: "content-editor-segment",
      segmentId: "seg-02",
      key: "checkout.submit",
      sourceText: longSource,
    };

    const suggestions = buildChatDockSuggestions(pageContext, formatMessage);

    expect(suggestions[0]?.label).toBe(`Context of ${"a".repeat(35)}…`);
    expect(suggestions[0]?.prompt).toBe(`What's the context of "${longSource}"?`);
  });
});
