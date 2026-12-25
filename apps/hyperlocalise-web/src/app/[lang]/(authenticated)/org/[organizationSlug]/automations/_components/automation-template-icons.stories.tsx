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
import { expect } from "storybook/test";

import { getWorkspaceAutomationTemplate } from "@/lib/agents/workspace-automation-templates";

import { automationTemplatesFixture } from "./automations.fixture";
import { AutomationTemplateFlow } from "@/packages/automations/starting-automations/automation-template-flow";
import { toAutomationTemplate } from "./automation-template-icons";

const meta = {
  title: "App/Automations/TemplateFlow",
  component: AutomationTemplateFlow,
  parameters: {
    layout: "centered",
  },
} satisfies Meta<typeof AutomationTemplateFlow>;

export default meta;
type Story = StoryObj<typeof meta>;

function templateStory(templateId: string): Story {
  const template = getWorkspaceAutomationTemplate(templateId, automationTemplatesFixture);
  if (!template) {
    throw new Error(`Template ${templateId} is missing from fixtures`);
  }

  return {
    args: {
      steps: toAutomationTemplate(template, "/automations").steps,
    },
  };
}

export const GithubPushValidation: Story = {
  ...templateStory("validate-localisation-on-push"),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("GitHub push → Validation → Slack")).toBeInTheDocument();
  },
};

export const ScheduledSync: Story = {
  ...templateStory("pull-translations-daily"),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Daily → Pull translations")).toBeInTheDocument();
  },
};

export const ManualWorkflow: Story = {
  ...templateStory("create-localisation-job-brief"),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Manual → GitHub → Slack")).toBeInTheDocument();
  },
};

export const ContentfulTranslation: Story = {
  ...templateStory("translate-contentful-article"),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Contentful webhook → Contentful")).toBeInTheDocument();
  },
};

export const IntercomTranslation: Story = {
  ...templateStory("translate-intercom-articles"),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByLabelText("Daily → Intercom → Create job → Translate with agent"),
    ).toBeInTheDocument();
  },
};

export const SanityTranslation: Story = {
  ...templateStory("translate-sanity-documents"),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByLabelText("Daily → Sanity → Create job → Translate with agent"),
    ).toBeInTheDocument();
  },
};

export const GoogleDriveTranslation: Story = {
  ...templateStory("translate-google-drive-files"),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByLabelText("Daily → Google Drive → Create job → Translate with agent"),
    ).toBeInTheDocument();
  },
};

export const BrazeTranslation: Story = {
  ...templateStory("translate-braze-email-templates"),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByLabelText("Daily → Braze → Create job → Translate with agent"),
    ).toBeInTheDocument();
  },
};

export const BrazeCampaigns: Story = {
  ...templateStory("translate-braze-campaigns"),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByLabelText("Daily → Braze → Create job → Translate with agent"),
    ).toBeInTheDocument();
  },
};

export const SourceUploadTranslation: Story = {
  ...templateStory("translate-on-source-upload"),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByLabelText("Source upload → Create job → Translate with agent"),
    ).toBeInTheDocument();
  },
};

export const ScheduledSummary: Story = {
  ...templateStory("summarize-changes-daily"),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Daily → GitHub → Slack")).toBeInTheDocument();
  },
};

export const DailyCodeReview: Story = {
  ...templateStory("review-code-daily"),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Daily → GitHub → Slack")).toBeInTheDocument();
  },
};

export const DailyWebResearch: Story = {
  ...templateStory("daily-web-research"),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Daily → Slack → Web Search")).toBeInTheDocument();
  },
};

export const NotifyOnPushBlockers: Story = {
  ...templateStory("notify-on-push-blockers"),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByLabelText("GitHub pull request → GitHub → GitHub comment"),
    ).toBeInTheDocument();
  },
};
