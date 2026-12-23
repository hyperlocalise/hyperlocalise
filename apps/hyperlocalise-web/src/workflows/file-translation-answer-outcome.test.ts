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

import { fileTranslationAnswerOutcome } from "./file-translation-answer-outcome";

const base = {
  glossaryFailureCount: 0,
  placeholderMismatch: false,
  glossaryRetried: false,
  strictTerminology: false,
};

describe("fileTranslationAnswerOutcome", () => {
  it("accepts an answer that passes the checks", () => {
    expect(fileTranslationAnswerOutcome(base)).toBe("accept");
  });

  it("retries the first answer that breaks a glossary term", () => {
    expect(fileTranslationAnswerOutcome({ ...base, glossaryFailureCount: 1 })).toBe("retry");
    expect(
      fileTranslationAnswerOutcome({ ...base, glossaryFailureCount: 1, strictTerminology: true }),
    ).toBe("retry");
  });

  it("saves a retry that still breaks a glossary term for review", () => {
    expect(
      fileTranslationAnswerOutcome({ ...base, glossaryFailureCount: 1, glossaryRetried: true }),
    ).toBe("review");
  });

  it("leaves it for people when the project's terminology is strict", () => {
    expect(
      fileTranslationAnswerOutcome({
        ...base,
        glossaryFailureCount: 2,
        glossaryRetried: true,
        strictTerminology: true,
      }),
    ).toBe("hold");
  });

  it("always retries a broken placeholder, even after a glossary retry", () => {
    expect(
      fileTranslationAnswerOutcome({
        ...base,
        glossaryFailureCount: 1,
        glossaryRetried: true,
        placeholderMismatch: true,
      }),
    ).toBe("retry");
  });

  it("never asks a machine translation engine again", () => {
    const final = { ...base, finalAnswer: true };
    expect(fileTranslationAnswerOutcome({ ...final, placeholderMismatch: true })).toBe("reject");
    expect(fileTranslationAnswerOutcome({ ...final, glossaryFailureCount: 1 })).toBe("review");
    expect(
      fileTranslationAnswerOutcome({ ...final, glossaryFailureCount: 1, strictTerminology: true }),
    ).toBe("hold");
  });
});
