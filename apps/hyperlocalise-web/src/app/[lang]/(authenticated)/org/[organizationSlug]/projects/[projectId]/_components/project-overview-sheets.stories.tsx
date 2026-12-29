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
import { http, HttpResponse } from "msw";
import { expect, fn, screen } from "storybook/test";

import { LanguageSheet } from "./project-overview-sheets";
import {
  projectOverviewFrenchFilesFixture,
  projectOverviewLocaleProgressFixture,
} from "./project-overview.fixture";

const meta = {
  title: "App/Project/Overview/Language Sheet",
  component: LanguageSheet,
  parameters: {
    layout: "fullscreen",
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId/file-progress", () =>
          HttpResponse.json({ files: projectOverviewFrenchFilesFixture }),
        ),
      ],
    },
  },
  args: {
    open: true,
    onOpenChange: fn(),
    organizationSlug: "acme",
    projectId: "project_website",
    branch: null,
    linkBranch: null,
    row: projectOverviewLocaleProgressFixture[0]!,
    jobs: [],
    mode: "edit",
    onAction: fn(),
    stringsHref: "/org/acme/projects/project_website/strings?locale=fr-FR",
    jobsHref: "/org/acme/projects/project_website/jobs",
  },
} satisfies Meta<typeof LanguageSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** On a phone, a language opens here instead of in the table. */
export const Default: Story = {
  play: async () => {
    await expect(await screen.findByRole("link", { name: "pricing.json" })).toHaveAttribute(
      "href",
      expect.stringContaining("queueFilter=untranslated"),
    );
  },
};
