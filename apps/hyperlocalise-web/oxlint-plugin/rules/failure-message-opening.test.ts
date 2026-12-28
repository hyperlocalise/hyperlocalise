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

import { lint } from "../test/lint.ts";

const message = (text: string) =>
  lint("failure-message-opening", `const m = { a: { defaultMessage: ${JSON.stringify(text)} } };`);

describe("hyperlocalise/failure-message-opening", () => {
  it.each([
    "Couldn't save the glossary. Check your connection and try again.",
    "The file was saved, but its edits couldn't be written back to segments.",
    "Webhook delivery failed",
    "You can't undo this.",
  ])("allows %s", (text) => {
    expect(message(text)).toEqual([]);
  });

  it.each([
    "Could not save the glossary",
    "Failed to save the glossary",
    "Unable to save the glossary",
    "Couldn’t save the glossary",
    "Projects failed to load.",
    "Projects couldn't load.",
    "The tags couldn't be saved.",
    "{count, plural, one {Could not delete # term} other {Could not delete # terms}}",
    "Couldn't save the glossary. Please try again.",
  ])("reports %s", (text) => {
    expect(message(text)).toHaveLength(1);
  });

  it("reads messages written in JSX", () => {
    expect(
      lint(
        "failure-message-opening",
        `const a = <FormattedMessage defaultMessage="Failed to load" />;
        const b = <FormattedMessage defaultMessage={"Unable to load"} />;`,
      ),
    ).toHaveLength(2);
  });

  it("leaves other strings alone", () => {
    expect(lint("failure-message-opening", `logger.error("Failed to load");`)).toEqual([]);
  });
});
