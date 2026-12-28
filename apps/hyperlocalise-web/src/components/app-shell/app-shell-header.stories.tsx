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
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import {
  APP_SHELL_STORY_ORGANIZATION_SLUG,
  APP_SHELL_STORY_PROJECT_ID,
  AppShellHeaderActionDemo,
  AppShellHeaderStoryFrame,
  appShellStoryUser,
} from "./app-shell.stories.fixture";
import { useAppShellStore } from "./store/app-shell-store-context";
import {
  useAppShellBreadcrumbAppend,
  useAppShellBreadcrumbOverride,
} from "./store/use-app-shell-breadcrumb";
import { UpdateAnnouncer } from "./update-announcer/update-announcer";
import {
  UPDATE_ANNOUNCEMENTS,
  getUpdateAnnouncementStorageKey,
} from "./update-announcer/update-announcements";

const meta = {
  title: "App Shell/Header",
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/dashboard`,
      },
    },
  },
  render: () => <AppShellHeaderStoryFrame />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const DashboardBreadcrumb: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Overview" })).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: /Account/i })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  },
};

export const ProjectBreadcrumb: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/projects/${APP_SHELL_STORY_PROJECT_ID}/settings`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Settings" })).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Projects" })).toBeInTheDocument();
  },
};

const JOB_PATHNAME = `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/projects/${APP_SHELL_STORY_PROJECT_ID}/jobs/job_1`;

const MOBILE_APP = {
  id: APP_SHELL_STORY_PROJECT_ID,
  name: "Mobile app",
  icon: { type: "icon", name: "device-mobile", color: "sky" },
};

/** The project's name and icon, and the other projects of the menu beside it. */
const projectHandlers = [
  http.get("*/v1/orgs/:organizationSlug/projects/:projectId", () =>
    HttpResponse.json({ project: MOBILE_APP }),
  ),
  http.get("*/v1/orgs/:organizationSlug/projects", () =>
    HttpResponse.json({
      projects: [MOBILE_APP, { ...MOBILE_APP, id: "website", name: "Website" }],
    }),
  ),
];

function OpenJob() {
  useAppShellBreadcrumbAppend({ id: "job-detail", label: "Winter sale, German" });
  return null;
}

/** The path ends with the page people are on, also when only that page knows its name. */
export const JobPath: Story = {
  parameters: {
    nextjs: { appDirectory: true, navigation: { pathname: JOB_PATHNAME } },
    msw: { handlers: projectHandlers },
  },
  render: () => (
    <AppShellHeaderStoryFrame>
      <OpenJob />
    </AppShellHeaderStoryFrame>
  ),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("link", { name: "Winter sale, German", current: "page" }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Jobs" })).toBeVisible();
  },
};

function CameFrom({ pathname, name }: { pathname: string; name: string }) {
  const { trail } = useAppShellStore();
  useState(() => {
    trail.arrive(pathname, "", false);
    trail.setName(name);
    trail.arrive(JOB_PATHNAME, "", false);
  });
  return <OpenJob />;
}

/** People who opened the job from another page get a button back to it. */
export const JobPathFromMyJobs: Story = {
  parameters: JobPath.parameters,
  render: () => (
    <AppShellHeaderStoryFrame>
      <CameFrom pathname={`/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/my-jobs`} name="My Jobs" />
    </AppShellHeaderStoryFrame>
  ),
  play: async ({ canvas }) => {
    const back = await canvas.findByRole("link", { name: "Back to My Jobs" });
    await expect(back).toBeVisible();
    await expect(back).toHaveAttribute(
      "href",
      expect.stringContaining(`/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/my-jobs`),
    );
    await expect(canvas.getByRole("link", { name: "Projects" })).toBeVisible();
  },
};

export const JobPathFromLongQuery: Story = {
  parameters: JobPath.parameters,
  render: () => (
    <AppShellHeaderStoryFrame>
      <CameFrom
        pathname={`/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/issues/query_1`}
        name="Does “Treuepunkte” also cover points from partner shops in Austria?"
      />
    </AppShellHeaderStoryFrame>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByRole("link", { name: /^Back to Does/ })).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

/** On a phone the one arrow leads to where people came from, not to the page above. */
export const JobPathFromMyJobsOnPhone: Story = {
  ...JobPathFromMyJobs,
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Back to My Jobs" })).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Projects" })).not.toBeInTheDocument();
  },
};

function LongJobName() {
  useAppShellBreadcrumbOverride({
    id: "job-name",
    matchSegment: "/jobs/job_1",
    label: "Kundenbindungsprogramm und Treuepunkte, zweite Runde nach der Freigabe",
  });
  return null;
}

/** The longest path. Names are cut off before they push anything out of the top bar. */
export const EditorPathWithLongName: Story = {
  parameters: {
    nextjs: { appDirectory: true, navigation: { pathname: `${JOB_PATHNAME}/strings` } },
    msw: { handlers: projectHandlers },
  },
  render: () => (
    <AppShellHeaderStoryFrame>
      <LongJobName />
    </AppShellHeaderStoryFrame>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(
      await canvas.findByRole("link", { name: "Content Editor", current: "page" }),
    ).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

/** On a phone, one arrow leads to the page above. The job has its name on its own page. */
export const JobPathOnPhone: Story = {
  ...JobPath,
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Back to Jobs" })).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Projects" })).not.toBeInTheDocument();
  },
};

/** A page of the app has its name only in the path, so a phone shows it beside the arrow. */
export const SectionPathOnPhone: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
  parameters: ProjectBreadcrumb.parameters,
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Settings" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /^Back/ })).toBeVisible();
  },
};

export const WithHeaderAction: Story = {
  render: () => (
    <AppShellHeaderStoryFrame>
      <AppShellHeaderActionDemo />
    </AppShellHeaderStoryFrame>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  },
};

export const LanguageDialog: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Open account menu/i }));
    const body = within(document.body);
    await userEvent.click(await body.findByRole("menuitem", { name: /Language/ }));
    await expect(await body.findByRole("dialog")).toBeInTheDocument();
    await userEvent.type(body.getByRole("searchbox", { name: "Filter languages" }), "deu");
    await expect(body.getByRole("button", { name: /Deutschland/ })).toBeInTheDocument();
    await expect(body.queryByRole("button", { name: /France/ })).not.toBeInTheDocument();
  },
};

export const WithUpdateAnnouncement: Story = {
  render: () => (
    <>
      <AppShellHeaderStoryFrame />
      <UpdateAnnouncer
        organizationSlug={APP_SHELL_STORY_ORGANIZATION_SLUG}
        userId={appShellStoryUser.id}
        announcements={[
          {
            ...UPDATE_ANNOUNCEMENTS[0]!,
            id: "storybook-preview",
            startsAt: "2000-01-01T00:00:00Z",
            endsAt: undefined,
          },
        ]}
      />
    </>
  ),
  beforeEach: () => {
    window.localStorage.removeItem(
      getUpdateAnnouncementStorageKey(appShellStoryUser.id, "storybook-preview"),
    );
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Watch the film" })).toBeInTheDocument();
  },
};

export const WithTmsConnect: Story = {
  render: () => <AppShellHeaderStoryFrame showTmsConnect />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /Connect Crowdin/i })).toBeInTheDocument();
  },
};

export const AccountMenu: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Account/i }));

    const menu = within(document.body);
    await expect(await menu.findByText(appShellStoryUser.email)).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: "Members" })).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: "API keys" })).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: "Billing" })).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
    await expect(menu.getByRole("menuitemradio", { name: "System" })).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: /Language/ })).toBeInTheDocument();
  },
};

export const MemberMenu: Story = {
  render: () => <AppShellHeaderStoryFrame showAdminLinks={false} />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Account/i }));

    const menu = within(document.body);
    await expect(await menu.findByRole("menuitem", { name: "Account" })).toBeInTheDocument();
    await expect(menu.queryByRole("menuitem", { name: "Members" })).not.toBeInTheDocument();
    await expect(menu.queryByRole("menuitem", { name: "Billing" })).not.toBeInTheDocument();
  },
};
