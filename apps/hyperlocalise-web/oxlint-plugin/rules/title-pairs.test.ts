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

const pair = (role: string, spacing: string, text: string) =>
  `const a = (
    <Rows spacing="${spacing}">
      <Title tagName="h2" typographyRole="${role}">{title}</Title>
      ${text}
    </Rows>
  );`;
const description = `<Text size="small" tone="subtle">{description}</Text>`;

describe("hyperlocalise/title-pairs", () => {
  it("allows the pairs in DESIGN.md", () => {
    expect(lint("title-pairs", pair("section-title", "0.5u", description))).toEqual([]);
    expect(lint("title-pairs", pair("group-title", "0.25u", description))).toEqual([]);
  });

  it("reports the gap or text of another pair", () => {
    expect(lint("title-pairs", pair("section-title", "1u", description))).toHaveLength(1);
    expect(
      lint(
        "title-pairs",
        pair("card-title", "0.5u", `<Text size="xsmall" tone="subtle">{x}</Text>`),
      ),
    ).toHaveLength(1);
    expect(
      lint(
        "title-pairs",
        pair("card-title", "0.5u", `<TypographyP tone="subtle">{x}</TypographyP>`),
      ),
    ).toHaveLength(1);
  });

  it("finds a description that only shows sometimes", () => {
    expect(
      lint("title-pairs", pair("group-title", "1u", `{description ? ${description} : null}`)),
    ).toHaveLength(1);
    expect(
      lint("title-pairs", pair("group-title", "1u", `{description && ${description}}`)),
    ).toHaveLength(1);
  });

  it("leaves messages and other content under a title alone", () => {
    expect(
      lint(
        "title-pairs",
        pair("section-title", "2u", `<Text size="small" tone="critical">{error}</Text>`),
      ),
    ).toEqual([]);
    expect(lint("title-pairs", pair("section-title", "2u", `<List />${description}`))).toEqual([]);
    expect(
      lint("title-pairs", pair("section-title", "2u", `{rows ? <Table /> : ${description}}`)),
    ).toEqual([]);
  });
});
