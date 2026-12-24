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
import { delay, http, HttpResponse } from "msw";
import { expect, fireEvent, screen, userEvent, waitFor, within } from "storybook/test";

import {
  APP_SHELL_STORY_ORGANIZATION_SLUG,
  AppShellStoryFrame,
} from "@/components/app-shell/app-shell.stories.fixture";
import { autumnMswHandlers } from "@/components/billing/autumn-msw-handlers";

import {
  navigationPreviewsEmpty,
  navigationPreviewsTypical,
  navigationPreviewsWorstCase,
  type NavigationPreviewsFixture,
} from "./navigation-previews.fixture";
import { WorkspaceNavigationPreviews } from "./workspace-navigation-previews";

const ORG = "*/v1/orgs/:organizationSlug";

function handlers(data: NavigationPreviewsFixture) {
  return [
    ...autumnMswHandlers(),
    http.get(`${ORG}/notifications/unread-count`, () =>
      HttpResponse.json({ unreadCount: data.notifications.length }),
    ),
    http.get(`${ORG}/notifications`, () =>
      HttpResponse.json({ notifications: data.notifications, total: data.notifications.length }),
    ),
    http.get(`${ORG}/jobs`, ({ request }) => {
      const failed = new URL(request.url).searchParams.get("status") === "failed";
      return HttpResponse.json({
        jobs: data.jobs.filter((job) => (job.status === "failed") === failed),
      });
    }),
    http.get(`${ORG}/tms/jobs`, () => HttpResponse.json({ jobs: [] })),
    http.get(`${ORG}/issues`, () =>
      HttpResponse.json({
        issues: data.queries,
        total: data.queries.length,
        summary: { total: 0, open: 0, inProgress: 0, resolved: 0, wontFix: 0 },
      }),
    ),
    http.get(`${ORG}/qa-reports`, () => HttpResponse.json({ reports: data.reports })),
  ];
}

const meta = {
  title: "App Shell/Navigation Previews",
  parameters: {
    layout: "fullscreen",
    msw: { handlers: handlers(navigationPreviewsTypical) },
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/dashboard` },
    },
  },
  render: () => (
    <WorkspaceNavigationPreviews organizationSlug={APP_SHELL_STORY_ORGANIZATION_SLUG}>
      <AppShellStoryFrame />
    </WorkspaceNavigationPreviews>
  ),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function railLink(name: string) {
  const rail = document.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
  return within(rail).findByRole("link", { name });
}

function card() {
  return document.querySelector<HTMLElement>('[data-slot="hover-card-content"]');
}

async function openPreview(name: string, text: string | RegExp) {
  await userEvent.hover(await railLink(name));
  await waitFor(() => expect(within(card()!).getAllByText(text)[0]).toBeVisible());
}

export const Inbox: Story = {
  play: () => openPreview("Inbox", "Unread"),
};

export const MyJobs: Story = {
  play: () => openPreview("My Jobs", "Needs attention"),
};

export const Queries: Story = {
  play: () => openPreview("Queries", "Assigned to you"),
};

export const Qa: Story = {
  play: () => openPreview("QA", "Projects to fix"),
};

/** The card follows the pointer from icon to icon, and never shows two at once. */
export const MovesBetweenIcons: Story = {
  play: async () => {
    await openPreview("Inbox", "Unread");
    await openPreview("My Jobs", "Needs attention");
    await expect(within(card()!).queryByText("Unread")).toBeNull();
    await expect(document.querySelectorAll('[data-slot="hover-card-content"]')).toHaveLength(1);
    await userEvent.unhover(await railLink("My Jobs"));
    // Out of the area between the icon and the card, which keeps the card open.
    await fireEvent.pointerMove(document.body, {
      clientX: window.innerWidth - 1,
      clientY: window.innerHeight - 1,
    });
    await waitFor(() => expect(card()).toBeNull());
  },
};

/** Focus opens it too, Tab goes into its rows, and Escape closes it. */
export const Keyboard: Story = {
  play: async () => {
    const link = await railLink("My Jobs");
    (await railLink("Inbox")).focus();
    await userEvent.tab();
    await expect(link).toHaveFocus();
    await waitFor(() => expect(within(card()!).getByText("Needs attention")).toBeVisible());
    await userEvent.tab();
    await expect(card()).toContainElement(document.activeElement as HTMLElement);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(card()).toBeNull());
    await expect(link).toHaveFocus();
  },
};

export const NothingWaiting: Story = {
  parameters: { msw: { handlers: handlers(navigationPreviewsEmpty) } },
  play: () => openPreview("My Jobs", "No open jobs assigned to you."),
};

export const WorstCase: Story = {
  parameters: { msw: { handlers: handlers(navigationPreviewsWorstCase) } },
  play: () => openPreview("My Jobs", "Needs attention"),
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`${ORG}/issues`, async () => {
          await delay("infinite");
        }),
        ...handlers(navigationPreviewsTypical),
      ],
    },
  },
  play: async () => {
    await userEvent.hover(await railLink("Queries"));
    await expect(await screen.findByRole("status", { name: "Loading" })).toBeInTheDocument();
  },
};

export const FailedToLoad: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`${ORG}/issues`, () => HttpResponse.json({ error: "broken" }, { status: 500 })),
        ...handlers(navigationPreviewsTypical),
      ],
    },
  },
  play: () => openPreview("Queries", /This preview didn’t load/),
};
