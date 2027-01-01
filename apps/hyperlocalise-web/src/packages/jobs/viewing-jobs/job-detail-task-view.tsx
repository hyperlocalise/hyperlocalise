"use client";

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
import { useState, type ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Title } from "@/components/ui/typography";

import { JobReadersLabel } from "@/packages/jobs/editing-jobs/job-readers-label";

import {
  defaultRenderError,
  type JobDetailBackLinkRenderer,
  type JobDetailErrorRenderer,
} from "./job-detail-shared";
import { jobDetailTaskViewMessages as messages } from "./job-detail-task-view.messages";
import {
  JobDetailView,
  type JobDetailViewMetric,
  type JobDetailViewProperty,
} from "./job-detail-view";

export type JobDetailTaskDescriptionRenderer = (props: {
  description: string;
  editable: boolean;
  /** Open straight into the editor, after "Add description" was chosen. */
  startEditing?: boolean;
  /** Called when editing is cancelled, so an empty description can collapse again. */
  onCancel?: () => void;
  /** Called once the new description is saved. */
  onSaved?: () => void;
}) => ReactNode;

type JobDetailTaskTab = "overview" | "files" | "comments" | "report";

/** A job's page with its description, and tabs for what else it has: files, comments, a report. */
export function JobDetailTaskView({
  canEditDescription = false,
  description = "",
  error,
  headerActions,
  headerDone,
  headerNotice,
  isLoading,
  jobId,
  managerNote,
  metrics = [],
  people,
  properties,
  renderBackLink,
  renderDescriptionField,
  renderError = defaultRenderError,
  referenceFiles,
  renderExtraMain,
  renderFilesSection,
  renderCommentsSection,
  renderReportSection,
  secondaryProperties = [],
  statusPanel,
  title,
}: {
  canEditDescription?: boolean;
  description?: string;
  error?: unknown;
  headerActions?: ReactNode;
  /** What the header's buttons could not do, shown under them. */
  headerDone?: ReactNode;
  headerNotice?: ReactNode;
  isLoading: boolean;
  jobId: string;
  /**
   * The note that only managers see, under the description. Pass it to managers only: the
   * description then says that everyone reads it, so nobody writes in the wrong one.
   */
  managerNote?: ReactNode;
  metrics?: JobDetailViewMetric[];
  /** Who else has the job open: `HereToo`. Null for nobody. */
  people?: ReactNode;
  properties: JobDetailViewProperty[];
  renderBackLink?: JobDetailBackLinkRenderer;
  renderDescriptionField?: JobDetailTaskDescriptionRenderer;
  renderError?: JobDetailErrorRenderer;
  /** Files to read with the job, below its description. */
  referenceFiles?: ReactNode;
  renderExtraMain?: () => ReactNode;
  /** The job's files, on a Files tab rendered only while it is open. */
  renderFilesSection?: () => ReactNode;
  /** The job's comments, on a Comments tab rendered only while it is open. */
  renderCommentsSection?: () => ReactNode;
  /** The task's own report, on a Report tab rendered only while it is open. */
  renderReportSection?: () => ReactNode;
  secondaryProperties?: JobDetailViewProperty[];
  statusPanel?: ReactNode;
  title?: ReactNode;
}) {
  const [activeTab, setActiveTab] = useState<JobDetailTaskTab>("overview");
  const [addingDescription, setAddingDescription] = useState(false);
  const intl = useIntl();
  const descriptionDone = useDoneMark();

  const hasDescription = description.trim().length > 0;
  const canAddDescription =
    !hasDescription && canEditDescription && Boolean(renderDescriptionField);
  const showDescriptionSection = hasDescription || (canAddDescription && addingDescription);
  const hasFilesTab = Boolean(renderFilesSection);
  const hasCommentsTab = Boolean(renderCommentsSection);
  const hasReportTab = Boolean(renderReportSection);
  const useTabs = hasFilesTab || hasCommentsTab || hasReportTab;

  const descriptionSection =
    showDescriptionSection && renderDescriptionField ? (
      <Box
        display="flex"
        flexDirection="column"
        spacing="1u"
        tagName="section"
        borderRadius="medium"
        border="standard"
        background="surface"
        padding="2u"
      >
        <Row
          spacing="1u"
          alignY="center"
          alignX={managerNote ? "spaceBetween" : undefined}
          wrap={managerNote ? "wrap" : undefined}
        >
          <Title tagName="h2" typographyRole="card-title">
            <FormattedMessage {...messages.descriptionHeading} />
          </Title>
          {descriptionDone.markAt() ??
            (managerNote ? (
              <JobReadersLabel>
                <FormattedMessage {...messages.descriptionReaders} />
              </JobReadersLabel>
            ) : null)}
        </Row>
        <Box>
          {renderDescriptionField({
            description,
            editable: canEditDescription,
            startEditing: !hasDescription,
            onCancel: () => setAddingDescription(false),
            onSaved: () => descriptionDone.show(intl.formatMessage(doneMarkMessages.saved)),
          })}
        </Box>
      </Box>
    ) : canAddDescription ? (
      <Button
        type="button"
        variant="quiet"
        size="sm"
        width="content"
        flushStart
        onClick={() => setAddingDescription(true)}
      >
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...messages.addDescription} />
      </Button>
    ) : null;

  const filesSection =
    hasFilesTab && activeTab === "files" && !isLoading ? renderFilesSection?.() : null;

  const commentsSection =
    hasCommentsTab && activeTab === "comments" ? renderCommentsSection?.() : null;

  const mainContent = useTabs ? (
    <Tabs
      value={activeTab}
      onValueChange={(value) => setActiveTab(value as JobDetailTaskTab)}
      spacing="2u"
    >
      <TabsList variant="line">
        <TabsTrigger value="overview">
          <FormattedMessage {...messages.overviewTab} />
        </TabsTrigger>
        {hasFilesTab ? (
          <TabsTrigger value="files">
            <FormattedMessage {...messages.filesTab} />
          </TabsTrigger>
        ) : null}
        {hasCommentsTab ? (
          <TabsTrigger value="comments">
            <FormattedMessage {...messages.commentsTab} />
          </TabsTrigger>
        ) : null}
        {hasReportTab ? (
          <TabsTrigger value="report">
            <FormattedMessage {...messages.reportTab} />
          </TabsTrigger>
        ) : null}
      </TabsList>

      <TabsContent value="overview" spacing="2u">
        {descriptionSection}
        {managerNote}
        {referenceFiles}
        {renderExtraMain?.()}
      </TabsContent>

      {hasFilesTab ? (
        <TabsContent value="files" spacing="2u">
          {isLoading ? (
            <Rows spacing="1.5u">
              <Skeleton height={10} width="full" />
              <Skeleton height={10} width="full" />
            </Rows>
          ) : (
            filesSection
          )}
        </TabsContent>
      ) : null}

      {hasCommentsTab ? (
        <TabsContent value="comments" spacing="2u">
          {commentsSection}
        </TabsContent>
      ) : null}

      {hasReportTab ? (
        <TabsContent value="report" spacing="2u">
          {activeTab === "report" && !isLoading ? renderReportSection?.() : null}
        </TabsContent>
      ) : null}
    </Tabs>
  ) : (
    <>
      {descriptionSection}
      {managerNote}
      {referenceFiles}
      {renderExtraMain?.()}
    </>
  );

  return (
    <JobDetailView
      jobId={jobId}
      title={title}
      metrics={metrics}
      people={people}
      properties={properties}
      secondaryProperties={secondaryProperties}
      statusPanel={statusPanel}
      headerActions={headerActions}
      headerDone={headerDone}
      headerNotice={headerNotice}
      isLoading={isLoading}
      error={error}
      renderBackLink={renderBackLink}
      renderError={renderError}
      renderMain={() => mainContent}
    />
  );
}
