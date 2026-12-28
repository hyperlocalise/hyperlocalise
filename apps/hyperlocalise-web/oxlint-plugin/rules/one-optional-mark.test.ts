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

const rule = "one-optional-mark";

describe("hyperlocalise/one-optional-mark", () => {
  it.each([
    `{ defaultMessage: "Reason (optional)" }`,
    `{ defaultMessage: "Timeout (ms, optional)" }`,
    `{ defaultMessage: "Optional. Where you saw it." }`,
    `{ defaultMessage: "Optional" }`,
    `<FormattedMessage defaultMessage="Name (optional)" />`,
    `<FieldLabel><Name /><span>*</span></FieldLabel>`,
    `<OptionRow label={<span>{name}{" *"}</span>} />`,
  ])("reports %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toHaveLength(1);
  });

  it.each([
    `{ defaultMessage: "Reason" }`,
    `{ defaultMessage: "Optional (empty text)" }`,
    `{ defaultMessage: "Output fields (path, type, optional)" }`,
    `{ defaultMessage: "Source language is optional." }`,
    `<FieldLabel optional>Reason</FieldLabel>`,
    `{ defaultMessage: "optional" }`,
    `<Text>* {note}</Text>`,
    `<Input value="*" />`,
    `<Input value={"*"} />`,
    `<span>* matches every file</span>`,
  ])("allows %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toEqual([]);
  });
});
