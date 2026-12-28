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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import type { JiraProjectOption } from "@/lib/go-svc/go-svc-dev-tools-api";

import { QaSendToJiraMenu } from "./qa-send-to-jira-menu";

const projectsUrl = "*/v1/orgs/:organizationSlug/jira/projects";

function projectsHandlers(projects: JiraProjectOption[]) {
  return [http.get(projectsUrl, () => HttpResponse.json({ projects }))];
}

function projectsErrorHandlers(error: string, status: number) {
  return [http.get(projectsUrl, () => HttpResponse.json({ error, message: error }, { status }))];
}

/** The menu fades in, so its text is in the page a moment before it is visible. */
async function expectShown(text: string) {
  const element = await screen.findByText(text);
  await waitFor(() => expect(element).toBeVisible());
}

const site = { siteId: "s1", siteName: "acme" };
const localization = { ...site, id: "10001", key: "LOC", name: "Localization" };

const meta = {
  title: "App/QA/Send to Jira",
  component: QaSendToJiraMenu,
  args: {
    organizationSlug: "acme",
    findingIds: ["f1"],
    disabled: false,
    failure: { show: fn(), clear: fn() },
    onSent: fn(),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Send to Jira" }));
  },
} satisfies Meta<typeof QaSendToJiraMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Projects: Story = {
  parameters: {
    msw: {
      handlers: projectsHandlers([
        localization,
        { ...site, id: "10002", key: "MOB", name: "Mobile app" },
        { ...site, id: "10003", key: "WEB", name: "Website" },
      ]),
    },
  },
  play: async (context) => {
    await meta.play(context);
    await expectShown("Localization");
  },
};

/** An account with several sites, long names and more projects than fit. */
export const WorstCase: Story = {
  parameters: {
    msw: {
      handlers: projectsHandlers([
        localization,
        {
          siteId: "s2",
          siteName: "acme-international-holdings-localization-programme",
          id: "10001",
          key: "INTLHOLDIN",
          name: "Internationale Übersetzungs- und Lokalisierungskoordination für alle Produktlinien",
        },
        ...Array.from({ length: 200 }, (_, index) => ({
          ...site,
          id: `2${index}`,
          key: `P${index}`,
          name: `Product ${index}`,
        })),
      ]),
    },
  },
  play: async (context) => {
    await meta.play(context);
    await expectShown("Localization");
  },
};

export const NoProjects: Story = {
  parameters: { msw: { handlers: projectsHandlers([]) } },
  play: async (context) => {
    await meta.play(context);
    await expectShown("You can’t create issues in any Jira project.");
  },
};

export const NotConnected: Story = {
  parameters: { msw: { handlers: projectsErrorHandlers("jira_not_connected", 400) } },
  play: async (context) => {
    await meta.play(context);
    await expectShown("Connect your Jira account to send QA issues there.");
    await waitFor(() => expect(screen.getByText("Connect Jira")).toBeVisible());
  },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: projectsErrorHandlers("jira_request_failed", 503) } },
  play: async (context) => {
    await meta.play(context);
    await expectShown("Couldn't load Jira projects.");
  },
};

export const TooMany: Story = {
  args: { findingIds: Array.from({ length: 26 }, (_, index) => `f${index}`) },
  parameters: { msw: { handlers: [] } },
  play: async (context) => {
    await meta.play(context);
    await expectShown("Select 25 QA issues or fewer to send them to Jira.");
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(projectsUrl, async () => {
          await delay("infinite");
          return HttpResponse.json({});
        }),
      ],
    },
  },
  play: async (context) => {
    await meta.play(context);
    await expectShown("Loading projects…");
  },
};

export const NothingSelected: Story = {
  args: { findingIds: [] },
  parameters: { msw: { handlers: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Send to Jira" })).toBeDisabled();
  },
};
