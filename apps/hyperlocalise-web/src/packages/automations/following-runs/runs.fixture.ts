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
import type { AutomationRun } from "./automation-run";

export const runsFixture: AutomationRun[] = [
  {
    id: "run_001",
    triggerSource: "github",
    status: "succeeded",
    outputSummary: {
      orchestratorEnqueuedAt: "2026-06-07T11:55:02.000Z",
      orchestratorStepResults: {
        use_github_repository: {
          branch: "main",
          digest:
            "Reviewed 12 changed locale files. Two keys in fr-FR are missing the {count} placeholder and one German string still has the English source text.",
          repositoryFullName: "acme/website",
          lookbackHours: null,
        },
        create_issue: {
          createdCount: 1,
          completed: true,
          issues: [{ title: "fr-FR: missing {count} placeholder", status: "open" }],
        },
        notify_slack: { sent: true, channelId: "C01234567" },
      },
      targetLocales: ["de-DE", "fr-FR"],
    },
    error: null,
    completedAt: "2026-06-07T12:00:00.000Z",
  },
  {
    id: "run_002",
    triggerSource: "scheduled",
    status: "failed",
    outputSummary: {},
    error: { message: "GitHub sync failed" },
    completedAt: "2026-06-06T09:04:00.000Z",
  },
  {
    id: "run_003",
    triggerSource: "manual",
    status: "running",
    outputSummary: {},
    error: null,
    completedAt: null,
  },
];
