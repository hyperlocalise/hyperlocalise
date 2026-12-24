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

import {
  defaultRenderError,
  type JobDetailBackLinkRenderer,
  type JobDetailErrorRenderer,
} from "./job-detail-shared";
import { jobDetailTaskViewMessages as messages } from "./job-detail-task-view.messages";
import { buildJobsListHref } from "./job-detail-types";
import {
  JobDetailView,
  type JobDetailViewMetric,
  type JobDetailViewProperty,
} from "./job-detail-view";
import { TmsLiveJobCommentsSection } from "./tms/tms-live-job-comments-section";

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

export type JobDetailTaskFilesRenderer = (props: {
  jobId: string;
  organizationSlug: string;
  projectId: string;
}) => ReactNode;

export type JobDetailTaskCommentsRenderer = (props: {
  jobId: string;
  organizationSlug: string;
}) => ReactNode;

type JobDetailTaskTab = "overview" | "files" | "comments" | "report";

export function JobDetailTaskView({
  buildJobsListHref: buildJobsListHrefProp = buildJobsListHref,
  canEditDescription = false,
  description = "",
  error,
  headerActions,
  headerDone,
  headerNotice,
  isLoading,
  jobId,
  metrics = [],
  organizationSlug,
  projectId,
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
  showComments = false,
  statusPanel,
  title,
}: {
  buildJobsListHref?: typeof buildJobsListHref;
  canEditDescription?: boolean;
  description?: string;
  error?: unknown;
  headerActions?: ReactNode;
  /** What the header's buttons could not do, shown under them. */
  headerDone?: ReactNode;
  headerNotice?: ReactNode;
  isLoading: boolean;
  jobId: string;
  metrics?: JobDetailViewMetric[];
  organizationSlug: string;
  projectId: string;
  properties: JobDetailViewProperty[];
  renderBackLink?: JobDetailBackLinkRenderer;
  renderDescriptionField?: JobDetailTaskDescriptionRenderer;
  renderError?: JobDetailErrorRenderer;
  /** Files to read with the job, below its description. */
  referenceFiles?: ReactNode;
  renderExtraMain?: () => ReactNode;
  renderFilesSection?: JobDetailTaskFilesRenderer;
  renderCommentsSection?: JobDetailTaskCommentsRenderer;
  /** The task's own report, on a Report tab rendered only while it is open. */
  renderReportSection?: () => ReactNode;
  secondaryProperties?: JobDetailViewProperty[];
  showComments?: boolean;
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
  const hasCommentsTab = showComments;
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
        <Row spacing="1u" alignY="center">
          <Title tagName="h2" typographyRole="card-title">
            <FormattedMessage {...messages.descriptionHeading} />
          </Title>
          {descriptionDone.markAt()}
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
    hasFilesTab && activeTab === "files" && !isLoading
      ? renderFilesSection?.({ jobId, organizationSlug, projectId })
      : null;

  const commentsSection =
    hasCommentsTab && activeTab === "comments"
      ? (renderCommentsSection?.({ jobId, organizationSlug }) ?? (
          <TmsLiveJobCommentsSection organizationSlug={organizationSlug} encodedJobId={jobId} />
        ))
      : null;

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
      {referenceFiles}
      {renderExtraMain?.()}
    </>
  );

  return (
    <JobDetailView
      buildJobsListHref={buildJobsListHrefProp}
      jobId={jobId}
      organizationSlug={organizationSlug}
      projectId={projectId}
      title={title}
      metrics={metrics}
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
