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
import { GuidelineIcon } from "@/components/ui/app-icons";
import { PageHeader } from "@/components/ui/page-header";
import { useState, type ReactElement, type ReactNode } from "react";
import { DownloadSimpleIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Title, TypographyP } from "@/components/ui/typography";
import { LanguageList } from "@/components/ui/language";
import { useAction } from "@/hooks/use-action";

import { GuidelineAlwaysApplySwitch } from "./always-apply-switch";
import type { Guideline, GuidelineStatus } from "./guideline";
import { guidelineViewMessages as messages } from "./guideline-view.messages";

function GuidelineStatusBadge({ status }: { status: GuidelineStatus }) {
  if (status === "ready") {
    return (
      <StatusBadge status="done">
        <FormattedMessage {...messages.ready} />
      </StatusBadge>
    );
  }
  if (status === "failed") {
    return (
      <StatusBadge status="failed">
        <FormattedMessage {...messages.failed} />
      </StatusBadge>
    );
  }
  return (
    <StatusBadge status="running">
      <FormattedMessage {...messages.processing} />
    </StatusBadge>
  );
}

type GuidelineViewProps = {
  guideline: Guideline;
  /** Leads back to the list. */
  backLink: ReactElement;
  canEdit: boolean;
  /** Over once the page shows what was saved. */
  onAlwaysApplyChange: (alwaysApply: boolean) => Promise<void>;
  onDownload: () => Promise<void>;
  /** The page in Notion that it follows, as a `GuidelineSourcePanel`. */
  renderSource?: (options: { onUnlinked: () => void }) => ReactNode;
  /** The projects that use it, as `GuidelineProjects`. */
  projects?: ReactNode;
  /** The dialog behind Edit, as a `GuidelineTextDialog`. */
  renderEditDialog: (options: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
  }) => ReactNode;
};

/** The page of one guideline: what it is, its text, and the projects that use it. */
export function GuidelineView({
  guideline,
  loading,
  onRetry,
  ...props
}: Omit<GuidelineViewProps, "guideline"> & {
  /** Null while it loads, and when it couldn't be loaded. */
  guideline: Guideline | null;
  loading: boolean;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <Box
        display="flex"
        centered
        width="full"
        maxWidth="detail"
        flexDirection="column"
        spacing="2u"
      >
        <Skeleton height={8} width={48} />
        <Skeleton height={32} width="full" />
      </Box>
    );
  }
  if (!guideline) {
    return (
      <Box centered width="full" maxWidth="detail">
        <LoadError title={<FormattedMessage {...messages.loadFailed} />} onRetry={onRetry} />
      </Box>
    );
  }
  return <LoadedGuidelineView guideline={guideline} {...props} />;
}

function LoadedGuidelineView({
  guideline,
  backLink,
  canEdit,
  onAlwaysApplyChange,
  onDownload,
  renderSource,
  projects,
  renderEditDialog,
}: GuidelineViewProps) {
  const intl = useIntl();
  const [editing, setEditing] = useState(false);
  const failure = useFailureNotice();
  const done = useDoneMark();

  const changeAlwaysApply = useAction({
    onStart: failure.clear,
    run: onAlwaysApplyChange,
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved), "always-apply"),
    onFail: (_alwaysApply, error) => failure.show(intl.formatMessage(messages.updateFailed), error),
  });
  const download = useAction({
    onStart: failure.clear,
    run: onDownload,
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.downloadFailed), error),
  });

  const isText = guideline.contentType.startsWith("text/");
  const content = guideline.content ?? "";

  return (
    <Box
      data-testid="page-guideline-document"
      display="flex"
      centered
      width="full"
      maxWidth="detail"
      flexDirection="column"
      spacing="3u"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.backToGuideline} />,
          link: backLink,
        }}
        title={guideline.title}
        badge={<GuidelineStatusBadge status={guideline.status} />}
        description={
          <>
            {/* The file of a linked page is ours: people know the page, which is below. */}
            {guideline.source ? null : <>{guideline.filename} · </>}
            <LanguageList
              locales={guideline.locales}
              empty={intl.formatMessage(messages.allLocales)}
            />{" "}
            ·{" "}
            {guideline.isGlobal
              ? intl.formatMessage(messages.allProjects)
              : intl.formatMessage(messages.selectedProjects)}{" "}
            ·{" "}
            <FormattedMessage
              {...messages.characters}
              values={{ count: guideline.characterCount }}
            />
          </>
        }
      />

      <Rows spacing="1.5u">
        <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false}>
          {canEdit ? (
            <GuidelineAlwaysApplySwitch
              label={intl.formatMessage(messages.mandatory)}
              checked={changeAlwaysApply.input ?? guideline.mandatory}
              disabled={changeAlwaysApply.isPending || guideline.status === "failed"}
              mark={done.markAt("always-apply")}
              onCheckedChange={changeAlwaysApply.start}
            />
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={download.isPending}
            onClick={() => download.start(undefined)}
          >
            <DownloadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.download} />
          </Button>
          {canEdit ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
              <PencilSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.edit} />
            </Button>
          ) : null}
          {done.markAt("text")}
        </Row>
        {failure.notice}
      </Rows>

      {guideline.source
        ? renderSource?.({
            onUnlinked: () => done.show(intl.formatMessage(messages.unlinked), "text"),
          })
        : null}

      <Rows tagName="section" spacing="1.5u">
        <Title tagName="h2" typographyRole="card-title" tone="content">
          <FormattedMessage {...messages.contentTitle} />
        </Title>
        {content.trim() ? (
          <Box borderRadius="panel" border="standard" paddingX="2u" paddingY="1.5u">
            <MarkdownPreview variant="minimal" value={content} />
          </Box>
        ) : isText ? (
          <Empty frame="dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GuidelineIcon />
              </EmptyMedia>
              <EmptyTitle>
                <FormattedMessage {...messages.emptyContentTitle} />
              </EmptyTitle>
              <EmptyDescription>
                <FormattedMessage {...messages.emptyContentDescription} />
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.binaryContentNotice} />
          </TypographyP>
        )}
      </Rows>

      {projects}

      {canEdit
        ? renderEditDialog({
            open: editing,
            onOpenChange: setEditing,
            onSaved: () => done.show(intl.formatMessage(doneMarkMessages.saved), "text"),
          })
        : null}
    </Box>
  );
}
