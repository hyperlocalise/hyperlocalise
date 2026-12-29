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
import { expect, fn } from "storybook/test";

import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { QaCheckSettingCard } from "./qa-check-setting-card";
import {
  qaLengthFinding,
  qaMqmFindings,
  qaStrayTextFindings,
  qaTagSpacesFindings,
  qaWorkspaceFindings,
} from "./qa-findings.fixture";
import { QaFindingsTable } from "./qa-findings-table";

const done = () => Promise.resolve();

const meta = {
  title: "Packages/QA/Reviewing findings/QA Findings Table",
  component: QaFindingsTable,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    findings: qaWorkspaceFindings,
    total: qaWorkspaceFindings.length,
    shownCount: qaWorkspaceFindings.length,
    canPromote: true,
    actions: {
      explain: fn(done),
      annotate: fn(done),
      classify: fn(done),
      removeAnnotation: fn(done),
      review: fn(done),
      reviewMany: fn(done),
      createQueries: fn(done),
      refresh: fn(done),
    },
    renderReviewLink: (finding) => <a href={`#${finding.key}`} />,
    renderQueryLink: ({ issueIdentifier, className }) => (
      <a href={`#${issueIdentifier}`} className={className}>
        {issueIdentifier}
      </a>
    ),
    renderCheckSetting: (finding) => (
      <QaCheckSettingCard
        checks={DEFAULT_QA_POLICY}
        checkType={finding.checkType}
        locale={finding.targetLocale}
        settingsLink={<a href="#settings" />}
      />
    ),
  },
} satisfies Meta<typeof QaFindingsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Errors first, with a checkbox for each finding that is still open. */
export const Default: Story = {};

/** Says how much to cut and marks it, also in a long text, where the start is left out. */
export const OverTheLimit: Story = {
  args: {
    findings: [
      qaLengthFinding,
      {
        ...qaLengthFinding,
        id: "finding_length_long",
        key: "account.notifications.help",
        message: "Translation exceeds 200 characters.",
        targetText:
          "Erhalte eine Nachricht, sobald eine Übersetzung geprüft, freigegeben oder zurückgeschickt wurde, und lege fest, ob sie per E-Mail oder in der App ankommt. Du kannst jede Nachricht einzeln abschalten oder für alle Projekte pausieren.",
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("6 characters over the limit of 24.")).toBeVisible();
  },
};

/** What an AI model left in by mistake: another writing system, its own marks, stray symbols. */
export const StrayText: Story = {
  args: {
    findings: qaStrayTextFindings,
    total: qaStrayTextFindings.length,
    shownCount: qaStrayTextFindings.length,
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /dashboard\.history\.loading/ }));
    await expect(
      await canvas.findByRole("complementary", { name: "QA issue details" }),
    ).toHaveTextContent("Han characters");
  },
};

/** A space beside a tag that the translation dropped, and two that it added. */
export const SpacesAroundTags: Story = {
  args: {
    findings: qaTagSpacesFindings,
    total: qaTagSpacesFindings.length,
    shownCount: qaTagSpacesFindings.length,
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /billing\.upgrade\.note/ }));
    await expect(
      await canvas.findByRole("complementary", { name: "QA issue details" }),
    ).toHaveTextContent("missing space before <link>");
  },
};

/** Press a finding, or J and K, to read it in full. */
export const Details: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /dashboard\.reviews\.pending/ }));
    await expect(
      await canvas.findByRole("complementary", { name: "QA issue details" }),
    ).toBeInTheDocument();
  },
};

/** What it says when a finding couldn't be ignored. */
export const NotIgnored: Story = {
  args: {
    ...meta.args,
    actions: { ...meta.args.actions, review: fn(() => Promise.reject(new Error("Offline"))) },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /dashboard\.reviews\.pending/ }));
    await userEvent.click(await canvas.findByRole("button", { name: "Ignore" }));
    const items = canvasElement.ownerDocument.body.querySelectorAll("[role=menuitem]");
    await userEvent.click(items[0]!);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't update this issue");
  },
};

/** With MQM scoring, each finding says what it costs. */
export const Scored: Story = {
  args: { findings: qaMqmFindings, total: qaMqmFindings.length, shownCount: qaMqmFindings.length },
};

/** Someone who can only look has no checkboxes. */
export const ReadOnly: Story = { args: { canPromote: false } };
