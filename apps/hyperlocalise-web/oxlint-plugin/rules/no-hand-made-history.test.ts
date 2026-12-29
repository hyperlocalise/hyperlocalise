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

const rule = "no-hand-made-history";

describe("hyperlocalise/no-hand-made-history", () => {
  it.each([
    `<ol>{events.map((event) => <li key={event.id}><time dateTime={event.at}>{event.at}</time></li>)}</ol>`,
    `<List ordered>{events.map((event) => <ListItem><RelativeTime value={event.at} /></ListItem>)}</List>`,
    `<Rows tagName="ol">{events.map((event) => <Box tagName="li"><RelativeTime value={event.at} /></Box>)}</Rows>`,
  ])("reports %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toHaveLength(1);
  });

  it("reports a list once", () => {
    const code = `<ol><li><time>{a}</time><time>{b}</time></li></ol>`;
    expect(lint(rule, `const x = ${code};`)).toHaveLength(1);
  });

  it.each([
    `<Timeline items={events}>{(event) => <TimelineEntry at={event.at} />}</Timeline>`,
    `<List>{files.map((file) => <ListItem><RelativeTime value={file.at} /></ListItem>)}</List>`,
    `<ol>{steps.map((step) => <li>{step.name}</li>)}</ol>`,
    `<ol><li><List><ListItem><RelativeTime value={at} /></ListItem></List></li></ol>`,
    `<Row><RelativeTime value={at} /></Row>`,
  ])("allows %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toEqual([]);
  });
});
