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

import { JobOpenQueriesNotice } from "./job-open-queries-notice";

const meta = {
  title: "Packages/Jobs/Completing jobs/Job Open Queries Notice",
  component: JobOpenQueriesNotice,
  tags: ["autodocs"],
  args: {
    count: 3,
    targetLocales: ["fr-FR", "de-DE"],
    renderQueriesLink: ({ className, children }) => (
      <a href="/queries" className={className}>
        {children}
      </a>
    ),
  },
} satisfies Meta<typeof JobOpenQueriesNotice>;

export default meta;

/** Shown to the person finishing a task whose languages have open queries. */
export const Default: StoryObj<typeof meta> = {};
