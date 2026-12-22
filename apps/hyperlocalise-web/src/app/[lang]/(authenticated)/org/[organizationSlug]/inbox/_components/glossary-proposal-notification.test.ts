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

import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { glossaryProposalSummary } from "./glossary-proposal-notification";
import { getNotificationListItemVisual } from "./inbox-list-item-visuals";
import type { InboxIssueNotification } from "./inbox-notifications-api";

const intl = createIntl({ locale: "en", onError: () => undefined });

function decision(
  type: "glossary_proposal_approved" | "glossary_proposal_rejected",
  payload: Partial<InboxIssueNotification["payload"]> = {},
): InboxIssueNotification {
  return {
    id: "notification-1",
    organizationId: "org",
    projectId: "",
    issueId: null,
    glossaryId: "glossary-1",
    priority: null,
    type,
    payload: { glossaryName: "Product terminology", proposalCount: 1, ...payload },
    actor: null,
    readAt: null,
    createdAt: "2026-12-22T00:00:00.000Z",
  } as InboxIssueNotification;
}

describe("glossaryProposalSummary", () => {
  it("names the glossary for an approved term, without a reason", () => {
    const summary = glossaryProposalSummary(decision("glossary_proposal_approved"), intl);
    expect(summary).toContain("Product terminology");
    expect(summary).not.toContain(":");
  });

  it("shows the preset reason before the note", () => {
    const rejected = decision("glossary_proposal_rejected", {
      reasonCode: "wrong_meaning",
      reviewNote: "This means a shop.",
    });
    expect(glossaryProposalSummary(rejected, intl)).toMatch(/Wrong meaning$/);
  });

  it("shows the note when no preset was picked", () => {
    const rejected = decision("glossary_proposal_rejected", { reviewNote: "This means a shop." });
    expect(glossaryProposalSummary(rejected, intl)).toMatch(/This means a shop\.$/);
  });
});

describe("glossary proposal visuals", () => {
  it("labels the decision", () => {
    expect(getNotificationListItemVisual("glossary_proposal_approved", intl).typeIconLabel).toBe(
      "Term approved",
    );
    expect(getNotificationListItemVisual("glossary_proposal_rejected", intl).typeIconLabel).toBe(
      "Term rejected",
    );
  });
});
