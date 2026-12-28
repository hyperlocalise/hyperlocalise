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
/** As the server sends it: `ApprovalRequest` needs only a part. */
export const approvalRequestFixture = {
  id: "approval_001",
  status: "pending" as const,
  reviewerType: "team",
  reviewerId: "team_reviewers",
  prompt:
    "Please check the German and French headlines before the campaign goes out. The offer ends on March 31, and legal wants “while stocks last” in every language.",
  artifactReference: "campaigns/spring-2027.json",
  jobReference: null,
  expiresAt: new Date(Date.now() + 5.5 * 3_600_000).toISOString(),
  commentReference: null,
};
