"use client";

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

import { pictureLanguageState } from "./picture-languages";

describe("pictureLanguageState", () => {
  const src = "/poster.png";
  it("tells a language that is still loading from one without a version", () => {
    expect(pictureLanguageState(undefined)).toBe("loading");
    expect(pictureLanguageState(undefined, { hasFailed: true })).toBe("failed");
    expect(pictureLanguageState(null)).toBe("missing");
    expect(pictureLanguageState({ src: null, status: "needs_review" })).toBe("missing");
  });
  it("puts what is happening now before what is saved", () => {
    expect(pictureLanguageState({ src, isApproved: true }, { isMaking: true })).toBe("making");
  });
  it("asks for a look at an approved version once its original changed", () => {
    expect(pictureLanguageState({ src, isApproved: true })).toBe("approved");
    expect(pictureLanguageState({ src, isApproved: true, sourceOutdated: true })).toBe("outdated");
  });
  it("waits for a review when nothing else is known", () => {
    expect(pictureLanguageState({ src })).toBe("needsReview");
    expect(pictureLanguageState({ src, status: "draft" })).toBe("draft");
    expect(pictureLanguageState({ src, status: "rejected" })).toBe("rejected");
  });
});
