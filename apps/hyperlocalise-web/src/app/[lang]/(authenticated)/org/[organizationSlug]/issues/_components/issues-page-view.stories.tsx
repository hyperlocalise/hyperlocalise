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
import type { ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { Row } from "@/components/ui/layout/row";

import { WorkspaceIssueBulkActionBar } from "../../_components/workspace-issue-bulk-action-bar";
import { IssueListToolbar } from "@/packages/queries/tracking-queries/issue-list-toolbar";
import type { IssueListUrlState } from "../../_components/issue-list-url-state";
import { useIssueBulkActions } from "../../_components/use-issue-bulk-actions";
import { useIssueListSelection } from "../../_components/use-issue-list-selection";
import { IssuesActions } from "./issues-actions";
import {
  issuesOrganizationSlug,
  issuesSummaryFixture,
  organizationIssuesFixture,
} from "./issues.fixture";
import { IssuesPageView } from "./issues-page-view";

const defaultToolbarState: IssueListUrlState = {
  view: "all_open",
  search: "",
  sort: "status",
  sortDir: "asc",
};

function renderStoryToolbar(options?: { state?: Partial<IssueListUrlState>; actions?: ReactNode }) {
  return (
    <IssueListToolbar
      state={{ ...defaultToolbarState, ...options?.state }}
      searchDraft={options?.state?.search ?? ""}
      onSearchDraftChange={fn()}
      onStateChange={fn()}
      onClearFilters={fn()}
      projects={[
        { id: "project_website", name: "Website localization" },
        { id: "project_mobile", name: "Mobile app" },
      ]}
      locales={["de-DE", "es-ES", "fr-FR"]}
      actions={options?.actions}
    />
  );
}

const meta = {
  title: "App/Queries/Page",
  component: IssuesPageView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    organizationSlug: issuesOrganizationSlug,
    issues: organizationIssuesFixture,
    summary: issuesSummaryFixture,
    isLoading: false,
    isError: false,
    isFetchingMore: false,
    hasMore: false,
    filterBar: renderStoryToolbar(),
    onLoadMore: fn(),
    onIssueRowClick: fn(),
  },
} satisfies Meta<typeof IssuesPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  parameters: { phone: { firstRow: "[data-slot=record-line]" } },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByRole("heading", { name: "Queries" })).toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "All open", pressed: true }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Source string needs context")).toBeInTheDocument();
    await expect((await canvas.findAllByText("Website localization")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Open")).length).toBeGreaterThan(0);
    await expect(await canvas.findByText("In progress")).toBeInTheDocument();
    await expect(canvasElement.querySelector("table")).toBeNull();
    await expect(canvas.queryByText("4 total")).not.toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    issues: [],
    summary: undefined,
    isLoading: true,
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { name: "Queries" })).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
  },
};

export const Empty: Story = {
  args: {
    issues: [],
    summary: {
      total: 0,
      open: 0,
      inProgress: 0,
      resolved: 0,
      wontFix: 0,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("No open queries")).toBeInTheDocument();
  },
};

export const Error: Story = {
  args: {
    issues: [],
    summary: undefined,
    isError: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't load queries.")).toBeInTheDocument();
  },
};

export const LoadMore: Story = {
  args: {
    hasMore: true,
    isFetchingMore: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Loading..." })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

export const WithActions: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects", () =>
          HttpResponse.json({
            projects: [
              {
                id: "project_website",
                name: "Website localization",
                targetLocales: ["de-DE", "fr-FR"],
              },
            ],
          }),
        ),
      ],
    },
  },
  args: {
    filterBar: renderStoryToolbar({
      actions: (
        <IssuesActions
          organizationSlug={issuesOrganizationSlug}
          onIssuesChanged={async () => {}}
          onIssueCreated={async () => {}}
        />
      ),
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Query" })).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Import" })).toBeEnabled());
    await userEvent.click(canvas.getByRole("button", { name: "Import" }));
    const menu = within(document.body);
    await expect(menu.getByRole("menuitem", { name: "CSV" })).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: "XLS" })).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: "XLSX" })).toBeInTheDocument();
  },
};

export const QaTriageView: Story = {
  args: {
    filterBar: renderStoryToolbar({ state: { view: "qa_triage" } }),
    issues: organizationIssuesFixture.filter((issue) => issue.issueType === "qa_failure"),
    summary: {
      total: 1,
      open: 0,
      inProgress: 0,
      resolved: 1,
      wontFix: 0,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "QA triage", pressed: true }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("QA failure on hero headline")).toBeInTheDocument();
  },
};

export const SelectedRows: Story = {
  args: { canEditIssues: true },
  render: function SelectedRowsPage(args) {
    const selection = useIssueListSelection(args.issues);
    return (
      <IssuesPageView
        {...args}
        selectionEnabled
        isIssueSelected={selection.isIssueSelected}
        onIssueSelectionChange={selection.toggleIssue}
        bulkActionBar={
          <WorkspaceIssueBulkActionBar
            organizationSlug={args.organizationSlug}
            selectedCount={selection.selectedCount}
            loadedCount={args.issues.length}
            selectedProjectIds={selection.selectedProjectIds}
            selectionLimitReached={selection.selectionLimitReached}
            isPending={false}
            pendingCount={0}
            countedProgress={{}}
            onSelectAllLoaded={selection.selectAllLoaded}
            onClearSelection={selection.clearSelection}
            onAssign={fn()}
            onUnassign={fn()}
            onSetStatus={fn()}
            onSetPriority={fn()}
            onSetIssueType={fn()}
          />
        }
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    const rows = await canvas.findAllByRole("checkbox");
    await userEvent.click(rows[0]!);
    await userEvent.keyboard("{Shift>}");
    await userEvent.click(rows[2]!);
    await userEvent.keyboard("{/Shift}");
    const bar = within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
    await expect(bar.getByText("3 selected")).toBeInTheDocument();
  },
};

/** Two queries changed and one could not: the bar says so, and the one left stays selected. */
export const SelectedRowsPartlyUpdated: Story = {
  args: { canEditIssues: true },
  parameters: {
    msw: {
      handlers: [
        http.post("*/v1/orgs/:organizationSlug/issues/bulk-actions", async ({ request }) => {
          const { issues } = (await request.json()) as {
            issues: { issueId: string; projectId: string }[];
          };
          const results = issues.map((issue, index) => ({
            ...issue,
            outcome: index === 0 ? "failed" : "updated",
          }));
          return HttpResponse.json({
            bulkAction: { results, succeeded: issues.length - 1, failed: 1 },
          });
        }),
      ],
    },
  },
  render: function PartlyUpdatedPage(args) {
    const selection = useIssueListSelection(args.issues);
    const { runBulkAction, isPending, pendingCount, countedProgress, actionResult, actionFailure } =
      useIssueBulkActions({
        organizationSlug: args.organizationSlug,
        onSettled: selection.applyBulkResult,
      });
    return (
      <IssuesPageView
        {...args}
        selectionEnabled
        isIssueSelected={selection.isIssueSelected}
        onIssueSelectionChange={selection.toggleIssue}
        bulkActionBar={
          <WorkspaceIssueBulkActionBar
            organizationSlug={args.organizationSlug}
            selectedCount={selection.selectedCount}
            loadedCount={args.issues.length}
            selectedProjectIds={selection.selectedProjectIds}
            selectionLimitReached={selection.selectionLimitReached}
            isPending={isPending}
            pendingCount={pendingCount}
            countedProgress={countedProgress}
            actionResult={actionResult}
            actionFailure={actionFailure}
            onSelectAllLoaded={selection.selectAllLoaded}
            onClearSelection={selection.clearSelection}
            onAssign={fn()}
            onUnassign={() =>
              runBulkAction({ action: "unassign", issues: selection.selectedTargets })
            }
            onSetStatus={fn()}
            onSetPriority={fn()}
            onSetIssueType={fn()}
          />
        }
      />
    );
  },
  play: async (context) => {
    await SelectedRows.play?.(context);
    const { canvas, userEvent } = context;
    const bar = within(canvas.getByRole("toolbar", { name: "Actions for selected rows" }));
    await userEvent.click(bar.getByRole("button", { name: "Unassign" }));
    await waitFor(() => expect(bar.getByText("2 queries updated")).toBeVisible());
    await expect(bar.getByText(/couldn't take this change and is still selected/)).toBeVisible();
    await expect(bar.getByText("1 selected")).toBeVisible();
  },
};

/** A query just created: the button says so, and the new row flashes. */
export const QueryCreated: Story = {
  args: { canEditIssues: true },
  render: function QueryCreatedPage(args) {
    const created = useDoneMark();
    return (
      <IssuesPageView
        {...args}
        newIssueId={created.labelAt() ? args.issues[0]?.id : null}
        filterBar={
          <Row spacing="1u" alignX="end" alignY="center">
            <Button size="compact" done={created.labelAt()} onClick={() => created.show("Created")}>
              <PlusIcon data-icon="inline-start" />
              Query
            </Button>
          </Row>
        }
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Query" }));
    await waitFor(() => expect(canvas.getByText("Created")).toBeVisible());
  },
};
