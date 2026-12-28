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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Button } from "@/components/ui/button";

import { JobFailureNotice } from "./job-failure-notice";

const meta = {
  title: "Packages/Jobs/Following jobs/Failure notice",
  component: JobFailureNotice,
  args: {
    variant: "failed",
    details: {
      reason: null,
      failedLocales: ["de-DE", "ja-JP"],
      followUpJobId: null,
      code: "timeout",
      cause: null,
    },
    action: <Button size="sm">Retry job</Button>,
  },
} satisfies Meta<typeof JobFailureNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The failed run is on the page, so the notice gives only the reason and the next step. */
export const WithRun: Story = { args: { showDetails: false } };

/** Nothing else on the page has the locales or the error code. */
export const WithoutRun: Story = {};

export const PartialWithRetryJob: Story = {
  args: {
    variant: "partial",
    renderJobLink: ({ children }) => (
      <a href="/jobs/job_retry" className="underline underline-offset-4">
        {children}
      </a>
    ),
    details: {
      reason: null,
      failedLocales: ["de-DE"],
      followUpJobId: "job_retry",
      code: null,
      cause: null,
    },
    action: undefined,
  },
};

/** Only a few strings of a language failed, so its file is there to download but not delivered. */
export const PartialWithIncompleteFile: Story = {
  args: {
    variant: "partial",
    details: {
      reason: null,
      failedLocales: ["de-DE"],
      followUpJobId: null,
      code: null,
      cause: "model_timeout",
      incompleteFiles: [
        {
          fileId: "file_de",
          locale: "de-DE",
          filename: "messages-de-DE.json",
          failedCount: 12,
          totalCount: 19674,
        },
      ],
    },
    action: <Button size="sm">Retry 1 language</Button>,
    onDownloadIncomplete: async () => {},
  },
};
