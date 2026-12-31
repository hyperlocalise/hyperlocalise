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

describe("hyperlocalise/status-badge", () => {
  it("allows StatusBadge, and pale badges for kinds and counts", () => {
    expect(
      lint(
        "status-badge",
        `const a = <StatusBadge status={KINDS[run.status]}>Live</StatusBadge>;
        const b = <Badge variant="secondary">CSV</Badge>;
        const c = <Badge intent={count > 0 ? "warning" : "neutral"} appearance="muted">3</Badge>;
        const d = <Badge {...props}>Any</Badge>;`,
      ),
    ).toEqual([]);
  });

  it.each([
    `<Badge variant={statusVariant(run.status)}>Live</Badge>`,
    `<Badge intent={INTENTS[status]} appearance="muted">Live</Badge>`,
    `<Badge variant={status === "live" ? "success" : "outline"}>Live</Badge>`,
    `<Badge intent={job?.syncState === "stale" ? "warning" : "info"} appearance="muted">Old</Badge>`,
  ])("reports a color picked from a status: %s", (badge) => {
    expect(lint("status-badge", `const a = ${badge};`)).toHaveLength(1);
  });

  it.each([
    `<Badge variant="outline"><FormattedMessage {...messages.approved} /></Badge>`,
    `<Badge variant="secondary"><CheckIcon />{intl.formatMessage(messages.untranslated)}</Badge>`,
  ])("reports a status word in a badge: %s", (badge) => {
    expect(lint("status-badge", `const a = ${badge};`)).toHaveLength(1);
  });

  it.each([
    `<Badge>New</Badge>`,
    `<Badge variant="success">Current</Badge>`,
    `<Badge intent="warning">Required</Badge>`,
  ])("reports a solid badge: %s", (badge) => {
    expect(lint("status-badge", `const a = ${badge};`)).toHaveLength(1);
  });
});
