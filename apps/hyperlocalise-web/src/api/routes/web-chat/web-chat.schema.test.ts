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

import { webChatMessageBodySchema, webChatUploadsBodySchema } from "./web-chat.schema";

const image = { filename: "a.png", contentType: "image/png", byteSize: 4 };

describe("webChatUploadsBodySchema", () => {
  it("accepts up to four images", () => {
    expect(webChatUploadsBodySchema.safeParse({ files: Array(4).fill(image) }).success).toBe(true);
    expect(webChatUploadsBodySchema.safeParse({ files: Array(5).fill(image) }).success).toBe(false);
    expect(webChatUploadsBodySchema.safeParse({ files: [] }).success).toBe(false);
  });

  it.each([{ byteSize: 0 }, { byteSize: 1.5 }, { filename: " " }, { contentType: "" }])(
    "refuses an image with %o",
    (change) => {
      expect(webChatUploadsBodySchema.safeParse({ files: [{ ...image, ...change }] }).success).toBe(
        false,
      );
    },
  );
});

describe("webChatMessageBodySchema", () => {
  it("accepts text, uploads, or both", () => {
    expect(webChatMessageBodySchema.safeParse({ text: "Hi" }).success).toBe(true);
    expect(webChatMessageBodySchema.safeParse({ uploadIds: ["a", "b"] }).success).toBe(true);
  });

  it("refuses an uploadId named twice", () => {
    expect(webChatMessageBodySchema.safeParse({ uploadIds: ["a", "a"] }).success).toBe(false);
  });
});
