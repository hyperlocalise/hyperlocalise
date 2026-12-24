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
import { expect, waitFor } from "storybook/test";

import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";

import {
  issueDetailColumnsErrorMswHandlers,
  issueDetailLoadingMswHandlers,
  issueDetailManySubscribersMswHandlers,
  issueDetailNotFoundMswHandlers,
  issueDetailNotSubscribedMswHandlers,
  issueSheetMswHandlers,
} from "../../_components/issue-sheet-msw-handlers";
import {
  issueSheetIssuesFixture,
  issueSheetOrganizationSlug,
  issueSheetProjectId,
} from "../../_components/issue-sheet.fixture";
import { IssueDetailPageContent } from "./issue-detail-page-content";

const issueId = issueSheetIssuesFixture[0]?.id ?? "issue_001";

const meta = {
  title: "App/Queries/Detail",
  component: IssueDetailPageContent,
  decorators: [
    (Story) => (
      <AppShellStoreProvider defaultNavigationGroups={[]}>
        <div className="flex h-dvh flex-col">
          <Story />
        </div>
      </AppShellStoreProvider>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${issueSheetOrganizationSlug}/projects/${issueSheetProjectId}/issue-sheet/${issueId}`,
      },
    },
  },
  args: {
    organizationSlug: issueSheetOrganizationSlug,
    projectId: issueSheetProjectId,
    issueId,
    canDelete: true,
  },
} satisfies Meta<typeof IssueDetailPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { level: 1, name: "Source string needs context" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Owner note")).toBeInTheDocument();
    await expect(await canvas.findByText("Context")).toBeInTheDocument();
    await expect(await canvas.findByText("Sprint")).toBeInTheDocument();
    await expect(await canvas.findByText("Waiting on product copy review.")).toBeInTheDocument();
    const openInContentEditor = await canvas.findByRole("link", { name: "Open in editor" });
    await expect(openInContentEditor).toBeInTheDocument();
    await expect(openInContentEditor).toHaveAttribute("target", "_blank");
    await waitFor(async () =>
      expect(await canvas.findAllByRole("link", { name: "Open in editor" })).toHaveLength(1),
    );
    const unsubscribe = await canvas.findByRole("button", { name: "Unsubscribe" });
    await expect(unsubscribe).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Mina Chen" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Otto Klein" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Notifications" })).not.toBeInTheDocument();
  },
};

export const WithExternalLink: Story = {
  args: {
    issueId: "issue_external_ref",
  },
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${issueSheetOrganizationSlug}/projects/${issueSheetProjectId}/issue-sheet/issue_external_ref`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { level: 1, name: "Copy review tracked in Jira" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "Open in editor" })).not.toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "View in Jira" })).toBeInTheDocument();
  },
};

export const NotSubscribed: Story = {
  parameters: {
    msw: {
      handlers: issueDetailNotSubscribedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { level: 1, name: "Source string needs context" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Subscribe" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Mina Chen" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Otto Klein" })).toBeInTheDocument();
  },
};

export const ManySubscribers: Story = {
  parameters: {
    msw: {
      handlers: issueDetailManySubscribersMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Unsubscribe" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Aiko Tanaka" })).toBeInTheDocument();
    await expect(await canvas.findByText("+2")).toBeInTheDocument();
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: issueDetailLoadingMswHandlers,
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
    await expect(canvas.queryByText("Source string needs context")).not.toBeInTheDocument();
  },
};

export const NotFound: Story = {
  parameters: {
    msw: {
      handlers: issueDetailNotFoundMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Issue not found or you do not have access."),
    ).toBeInTheDocument();
  },
};

export const ColumnsError: Story = {
  parameters: {
    msw: {
      handlers: issueDetailColumnsErrorMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { level: 1, name: "Source string needs context" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Custom fields could not be loaded.")).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    await expect(canvas.queryByText("Sprint")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Context")).not.toBeInTheDocument();
  },
};

export const WithCustomFields: Story = {
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { level: 1, name: "Source string needs context" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Context")).toBeInTheDocument();
    await expect(canvas.getByText("Acceptance criteria")).toBeInTheDocument();
    await expect(
      canvas.getByText("Confirm CTA meaning with product before translation."),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Sprint")).toBeInTheDocument();
    await expect(canvas.getByText("Sprint 24")).toBeInTheDocument();
    await expect(canvas.getByText("Component")).toBeInTheDocument();
    await expect(canvas.getByDisplayValue("Checkout")).toBeInTheDocument();
    await expect(canvas.getByText("Reviewer")).toBeInTheDocument();
  },
};
