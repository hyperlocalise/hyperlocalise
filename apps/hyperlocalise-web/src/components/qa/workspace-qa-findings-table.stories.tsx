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
import { expect, within, type userEvent } from "storybook/test";

import type { QaFindingRow } from "@/packages/qa/reviewing-findings/qa-findings-table";

import { WorkspaceQaFindingsTable } from "./workspace-qa-findings-table";

function finding(
  id: string,
  key: string,
  overrides: Pick<QaFindingRow, "checkType" | "severity" | "message" | "sourceText" | "targetText">,
): QaFindingRow {
  return {
    id,
    runId: "run-1",
    projectId: "project-1",
    key,
    sourcePath: null,
    targetLocale: "fr-FR",
    category: "qa",
    relatedTokens: [],
    editorHref: "/editor",
    status: "open",
    ...overrides,
  };
}

const findings = [
  finding("f1", "checkout.total", {
    checkType: "placeholder_mismatch",
    severity: "error",
    message: "Missing placeholder {amount}",
    sourceText: "Total: {amount}",
    targetText: "Total :",
  }),
  finding("f2", "checkout.pay", {
    checkType: "spelling",
    severity: "warning",
    message: "Possible spelling mistake: Payier",
    sourceText: "Pay now",
    targetText: "Payier maintenant",
  }),
  finding("f3", "cart.empty", {
    checkType: "spelling",
    severity: "warning",
    message: "Possible spelling mistake: pannier",
    sourceText: "Your cart is empty",
    targetText: "Votre pannier est vide",
  }),
  finding("f4", "cart.remove", {
    checkType: "spelling",
    severity: "warning",
    message: "Possible spelling mistake: Suprimer",
    sourceText: "Remove item",
    targetText: "Suprimer l'article",
  }),
];

const meta = {
  title: "App/QA/Findings",
  component: WorkspaceQaFindingsTable,
  parameters: { layout: "padded" },
  args: {
    organizationSlug: "acme",
    projectId: "project-1",
    promoteScope: "project",
    findings,
    total: findings.length,
    shownCount: findings.length,
    canPromote: true,
    canSendToIssueTracker: true,
    showsOpenOnly: true,
  },
} satisfies Meta<typeof WorkspaceQaFindingsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

async function selectFirstThree(
  canvas: ReturnType<typeof within>,
  user: ReturnType<typeof userEvent.setup>,
) {
  // The first checkbox selects every open finding.
  const rows = await canvas.findAllByRole("checkbox");
  await user.click(rows[1]!);
  await user.keyboard("{Shift>}");
  await user.click(rows[3]!);
  await user.keyboard("{/Shift}");
  return within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
}

export const SelectedRows: Story = {
  play: async ({ canvas, userEvent }) => {
    const bar = await selectFirstThree(canvas, userEvent);
    await expect(bar.getByText("3 selected")).toBeInTheDocument();
  },
};

export const IgnoreForAnotherReason: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const bar = await selectFirstThree(canvas, userEvent);
    await userEvent.click(bar.getByRole("button", { name: "Ignore (3)" }));
    const items = await within(canvasElement.ownerDocument.body).findAllByRole("menuitem");
    await userEvent.click(items.at(-1)!);
    await expect(await bar.findByRole("textbox")).toBeInTheDocument();
  },
};

/** The reason is in the finding's details, under the button that was pressed. */
export const FindingNotIgnored: Story = {
  parameters: {
    msw: {
      handlers: [
        http.all("*/qa-reports/findings/*", () =>
          HttpResponse.json({ error: "forbidden", message: "Forbidden" }, { status: 403 }),
        ),
      ],
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Spelling checkout\.pay/ }));
    await userEvent.click(await canvas.findByRole("button", { name: "Ignore" }));
    const items = await within(canvasElement.ownerDocument.body).findAllByRole("menuitem");
    await userEvent.click(items[0]!);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't update this finding",
    );
  },
};
