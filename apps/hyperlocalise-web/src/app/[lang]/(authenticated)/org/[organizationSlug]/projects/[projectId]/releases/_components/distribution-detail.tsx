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
import { ArrowLeftIcon, GearIcon } from "@phosphor-icons/react";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { buildHyperlabPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {} from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { CopyField } from "@/components/ui/copy-button";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { buildProjectSourceFileContentEditorHref } from "@/lib/projects/project-file-content-editor-routing";

import {
  MoveDistributionDialog,
  RevokeDistributionDialog,
  RotateHashDialog,
} from "./distribution-change-dialogs";
import { distributionChangeDialogsMessages as changeMessages } from "./distribution-change-dialogs.messages";
import { distributionSettingsDialogMessages as settingsMessages } from "./distribution-settings-dialog.messages";
import { distributionDetailMessages as messages } from "./distribution-detail.messages";
import { DistributionDelivery } from "./distribution-delivery";
import { distributionDeliveryMessages as deliveryMessages } from "./distribution-delivery.messages";
import { DistributionHistory } from "./distribution-history";
import { DistributionIntegration } from "./distribution-integration";
import { distributionIntegrationMessages as integrationMessages } from "./distribution-integration.messages";
import { DISTRIBUTION_FORMAT_MESSAGES } from "./distribution-settings-dialog";
import {
  distributionsApi,
  requireOk,
  useDistributionImpactQuery,
  type CleanupStatus,
  type DistributionsScope,
  type OtaDistributionsData,
} from "./distributions-api";
import { HyperlabStatusBadge } from "../../../../hyperlab/_components/hyperlab-status-badge";
import { DistributionStatusBadge } from "./distribution-status-badge";
import { releaseDistributionsTabMessages as tabMessages } from "./release-distributions-tab.messages";
import { LanguageMapping } from "./language-mapping";
import { ReleaseComparison } from "./release-comparison";
import { FIRST_HISTORY_PAGE } from "./release-history-api";
import { releaseHistoryMessages as historyMessages } from "./release-history.messages";
import { releaseReviewQueryKey } from "./release-review-dialog";
import { releaseReviewDialogMessages as reviewMessages } from "./release-review-dialog.messages";
import type { ReleaseReview } from "./release-review-model";
import {
  ACTIVITY_DISTRIBUTION_SEARCH_PARAM,
  distributionStatus,
  RELEASES_TAB_SEARCH_PARAM,
  type DistributionLocation,
  type OtaDistributionView,
  type OtaRetiredLocationView,
} from "./releases-overview-model";

type OpenDialog = "move" | "rotate" | "revoke" | null;

function Section({
  title,
  description,
  children,
}: {
  title: MessageDescriptor;
  description?: ReactNode;
  children: ReactNode;
}) {
  const intl = useIntl();
  const titleText = intl.formatMessage(title);
  return (
    <Box tagName="section" display="grid" spacing="1.5u" aria-label={titleText}>
      <Box display="grid" spacing="0.5u">
        <Title tagName="h3" typographyRole="group-title">
          {titleText}
        </Title>
        {description ? (
          <TypographyP size="small" tone="subtle">
            {description}
          </TypographyP>
        ) : null}
      </Box>
      {children}
    </Box>
  );
}

/** One distribution: what is live, what stops its first release, and where apps read it. */
export function DistributionDetail({
  scope,
  distribution,
  data,
  canManage,
  view,
  releaseId,
  onNavigate,
  onBack,
  onOpenSettings,
  settingsMark,
  onReview,
  onChanged,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  data: OtaDistributionsData;
  canManage: boolean;
  view: DistributionLocation["view"];
  releaseId: string | null;
  onNavigate: (to: Pick<DistributionLocation, "view" | "releaseId">) => void;
  onBack: () => void;
  onOpenSettings: () => void;
  /** "Saved" beside the Settings button. */
  settingsMark?: ReactNode;
  onReview: () => void;
  onChanged: () => Promise<void>;
}) {
  const intl = useIntl();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  // Here, not in the history: opening a comparison replaces it, and going back must find its place.
  const [historyPosition, setHistoryPosition] = useState(FIRST_HISTORY_PAGE);
  const status = distributionStatus(distribution);
  const isRevoked = status === "revoked";
  const isEditable = canManage && !isRevoked;
  const isUnreleased = !isRevoked && distribution.latestRelease === null;
  const isLive = distribution.manifestUrl !== null;
  const pathById = new Map(data.files.map((file) => [file.id, file.sourcePath]));
  const sourcePaths = distribution.fileIds
    .map((fileId) => pathById.get(fileId))
    .filter((path): path is string => path !== undefined);
  const dialogProps = {
    scope,
    distribution,
    onClose: () => setDialog(null),
    onChanged,
  };

  if (view === "history" && releaseId !== null) {
    return (
      <ReleaseComparison
        key={releaseId}
        scope={scope}
        distribution={distribution}
        releaseId={releaseId}
        onBack={() => onNavigate({ view: "history", releaseId: null })}
      />
    );
  }

  return (
    <Rows tagName="article" spacing="3u" data-testid="distribution-detail">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
      >
        <Rows spacing="1u" alignX="start" minWidth="0">
          <Button type="button" size="sm" variant="ghost" onClick={onBack}>
            <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
            <FormattedMessage {...messages.back} />
          </Button>
          <Row
            spacing="1u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
            minWidth="0"
          >
            <Title tagName="h2" minWidth="0" typographyRole="section-title" breakBehavior="word">
              {distribution.name}
            </Title>
            <DistributionStatusBadge status={status} />
            {!isRevoked && (distribution.unreleasedChanges?.length ?? 0) > 0 ? (
              <Badge variant="outline">
                <FormattedMessage {...settingsMessages.unreleasedBadge} />
              </Badge>
            ) : null}
          </Row>
        </Rows>
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          {settingsMark}
          <Button type="button" size="sm" variant="outline" onClick={onOpenSettings}>
            <GearIcon data-icon="inline-start" />
            <FormattedMessage {...messages.settings} />
          </Button>
          {isRevoked ? null : (
            <Button type="button" size="sm" onClick={onReview}>
              <FormattedMessage
                {...(!canManage
                  ? reviewMessages.openReviewReadOnly
                  : isUnreleased
                    ? messages.reviewFirst
                    : reviewMessages.openReview)}
              />
            </Button>
          )}
        </Row>
      </Row>

      <Tabs
        spacing="3u"
        value={view === "mapping" ? "delivery" : view}
        onValueChange={(value) =>
          onNavigate({
            view:
              value === "history" || value === "delivery" || value === "integration"
                ? value
                : "overview",
            releaseId: null,
          })
        }
      >
        <Row
          spacing="1u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <TabsList variant="line" aria-label={intl.formatMessage(historyMessages.viewsLabel)}>
            <TabsTrigger value="overview">
              <FormattedMessage {...historyMessages.overviewTab} />
            </TabsTrigger>
            <TabsTrigger value="history">
              <FormattedMessage {...historyMessages.historyTab} />
            </TabsTrigger>
            <TabsTrigger value="delivery">
              <FormattedMessage {...deliveryMessages.tab} />
            </TabsTrigger>
            <TabsTrigger value="integration">
              <FormattedMessage {...integrationMessages.tab} />
            </TabsTrigger>
          </TabsList>
          <Link
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            href={`${buildProjectPath(scope.organizationSlug, scope.projectId, "releases")}?${new URLSearchParams(
              {
                [RELEASES_TAB_SEARCH_PARAM]: "activity",
                [ACTIVITY_DISTRIBUTION_SEARCH_PARAM]: distribution.id,
              },
            ).toString()}`}
          >
            <FormattedMessage {...historyMessages.viewActivity} />
          </Link>
        </Row>
        <TabsContent value="history">
          <DistributionHistory
            scope={scope}
            distributionId={distribution.id}
            position={historyPosition}
            onPositionChange={setHistoryPosition}
            onOpenRelease={(id) => onNavigate({ view: "history", releaseId: id })}
          />
        </TabsContent>
        <TabsContent value="delivery">
          {view === "mapping" ? (
            <LanguageMapping
              scope={scope}
              distribution={distribution}
              canEdit={isEditable}
              onBack={() => onNavigate({ view: "delivery", releaseId: null })}
              onOpenSettings={onOpenSettings}
              onReview={onReview}
              onChanged={onChanged}
            />
          ) : (
            <DistributionDelivery
              scope={scope}
              distribution={distribution}
              canEdit={isEditable}
              onOpenMapping={() => onNavigate({ view: "mapping", releaseId: null })}
              onChanged={onChanged}
            />
          )}
        </TabsContent>
        <TabsContent value="integration">
          <DistributionIntegration scope={scope} distribution={distribution} onReview={onReview} />
        </TabsContent>
        <TabsContent value="overview" spacing="3u">
          {isRevoked ? (
            <Alert announce="static" intent="neutral">
              <AlertTitle>
                <FormattedMessage
                  {...messages.revokedTitle}
                  values={{
                    date: intl.formatDate(distribution.revokedAt!, { dateStyle: "medium" }),
                  }}
                />
              </AlertTitle>
              <AlertDescription>
                <FormattedMessage {...messages.revokedDescription} />
              </AlertDescription>
            </Alert>
          ) : isUnreleased ? (
            <>
              <Alert announce="static" intent="info">
                <AlertTitle>
                  <FormattedMessage {...messages.unreleasedTitle} />
                </AlertTitle>
                <AlertDescription>
                  <FormattedMessage {...messages.unreleasedDescription} />
                </AlertDescription>
              </Alert>
              <TranslationReadiness
                scope={scope}
                distribution={distribution}
                firstSourcePath={sourcePaths[0] ?? null}
              />
            </>
          ) : null}

          {distribution.manifestUrl ? (
            <Section title={messages.publicAccess}>
              <CopyField
                label={intl.formatMessage(messages.manifestUrl)}
                value={distribution.manifestUrl}
              />
              <CopyField
                label={intl.formatMessage(messages.publicHash)}
                value={distribution.publicHash}
              />
            </Section>
          ) : null}

          <Section title={messages.configuration}>
            <DescriptionList labelWidth="wide" frame="outline">
              <DescriptionItem label={<FormattedMessage {...tabMessages.columnFormat} />}>
                <FormattedMessage {...DISTRIBUTION_FORMAT_MESSAGES[distribution.format]} />
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...tabMessages.columnBranch} />}>
                {distribution.branchName}
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...tabMessages.filesLabel} />} mono>
                {sourcePaths.length > 0 ? intl.formatList(sourcePaths, { type: "unit" }) : "—"}
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...tabMessages.localesLabel} />}>
                {intl.formatList(distribution.locales, { type: "unit" })}
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...tabMessages.destinationLabel} />}>
                <Row
                  tagName="span"
                  spacing="1u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  {distribution.destinationName ?? intl.formatMessage(messages.destinationMissing)}
                  {isEditable && isLive ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setDialog("move")}
                    >
                      <FormattedMessage {...messages.move} />
                    </Button>
                  ) : null}
                </Row>
              </DescriptionItem>
            </DescriptionList>
          </Section>

          <LinkedExperiments scope={scope} distributionId={distribution.id} />

          {(distribution.retiredLocations?.length ?? 0) > 0 ? (
            <PreviousAddresses
              scope={scope}
              distribution={distribution}
              canManage={canManage}
              onChanged={onChanged}
            />
          ) : null}

          {isEditable ? (
            <Section
              title={messages.dangerZone}
              description={<FormattedMessage {...messages.dangerDescription} />}
            >
              <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDialog("rotate")}
                >
                  <FormattedMessage {...tabMessages.rotate} />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => setDialog("revoke")}
                >
                  <FormattedMessage {...tabMessages.revoke} />
                </Button>
              </Row>
            </Section>
          ) : null}
        </TabsContent>
      </Tabs>

      {dialog === "move" ? (
        <MoveDistributionDialog
          {...dialogProps}
          destinations={data.destinations}
          hostedPublicBaseUrl={data.hostedPublicBaseUrl}
        />
      ) : dialog === "rotate" ? (
        <RotateHashDialog {...dialogProps} />
      ) : dialog === "revoke" ? (
        <RevokeDistributionDialog {...dialogProps} />
      ) : null}
    </Rows>
  );
}

function LinkedExperiments({
  scope,
  distributionId,
}: {
  scope: DistributionsScope;
  distributionId: string;
}) {
  const impact = useDistributionImpactQuery(scope, distributionId);
  if (impact.isError) {
    return (
      <Section title={messages.experiments}>
        <LoadError
          size="compact"
          title={<FormattedMessage {...changeMessages.impactFailed} />}
          onRetry={() => void impact.refetch()}
        />
      </Section>
    );
  }
  const experiments = impact.data?.experiments ?? [];
  if (experiments.length === 0) {
    return null;
  }
  return (
    <Section title={messages.experiments}>
      <List variant="divided" density="compact" frame="outline" size="small">
        {experiments.map((experiment) => (
          <ListItem key={experiment.id}>
            <Row spacing="1u" alignX="spaceBetween" alignY="center">
              <Link
                className="min-w-0 truncate font-medium underline-offset-4 hover:underline"
                href={buildHyperlabPath(scope.organizationSlug, `experiments/${experiment.id}`)}
              >
                {experiment.name}
              </Link>
              <HyperlabStatusBadge experiment={experiment} />
            </Row>
          </ListItem>
        ))}
      </List>
    </Section>
  );
}

/** Per locale, what a first release would publish and what still needs work. */
function TranslationReadiness({
  scope,
  distribution,
  firstSourcePath,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  firstSourcePath: string | null;
}) {
  const intl = useIntl();
  const reviewQuery = useQuery({
    queryKey: releaseReviewQueryKey(scope.organizationSlug, scope.projectId, distribution.id),
    staleTime: 0,
    queryFn: async (): Promise<ReleaseReview> => {
      const response = await requireOk(
        await distributionsApi()[":distributionId"].review.$get({
          param: { ...scope, distributionId: distribution.id },
        }),
        intl.formatMessage(messages.readinessFailed),
      );
      return ((await response.json()) as { review: ReleaseReview }).review;
    },
  });

  let body;
  if (reviewQuery.isPending) {
    body = (
      <Box aria-busy="true">
        <Skeleton height={24} width="full" />
      </Box>
    );
  } else if (reviewQuery.isError) {
    body = (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.readinessFailed} />}
        description={reviewQuery.error.message}
        onRetry={() => void reviewQuery.refetch()}
      />
    );
  } else {
    body = (
      <List variant="divided" density="compact" frame="outline" size="small">
        {reviewQuery.data.locales.map((locale) => {
          const missing = locale.excluded.untranslated;
          const needReview =
            locale.excluded.not_approved +
            locale.excluded.waiting_for_reviews +
            locale.excluded.source_outdated;
          return (
            <ListItem key={locale.locale}>
              <Row spacing="1u" wrap="wrap" alignX="spaceBetween" alignY="center">
                <Text tagName="span" weight="medium" size="inherit">
                  <Language locale={locale.locale} />
                </Text>
                <Row
                  tagName="span"
                  spacing="1u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  <Badge
                    intent={locale.publishedEntries > 0 ? "success" : "neutral"}
                    appearance="muted"
                  >
                    <FormattedMessage
                      {...messages.approvedCount}
                      values={{ count: locale.publishedEntries }}
                    />
                  </Badge>
                  {needReview > 0 ? (
                    <Badge intent="warning" appearance="muted">
                      <FormattedMessage
                        {...messages.needReviewCount}
                        values={{ count: needReview }}
                      />
                    </Badge>
                  ) : null}
                  {missing > 0 ? (
                    <Badge intent="warning" appearance="muted">
                      <FormattedMessage {...messages.missingCount} values={{ count: missing }} />
                    </Badge>
                  ) : null}
                  {(needReview > 0 || missing > 0) && firstSourcePath ? (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={intl.formatMessage(messages.openEditorLabel, {
                        locale: locale.locale,
                      })}
                      render={
                        <Link
                          href={buildProjectSourceFileContentEditorHref(
                            scope.organizationSlug,
                            scope.projectId,
                            firstSourcePath,
                            locale.locale,
                            distribution.branchName,
                          )}
                        />
                      }
                    >
                      <FormattedMessage {...messages.openEditor} />
                    </Button>
                  ) : null}
                </Row>
              </Row>
            </ListItem>
          );
        })}
      </List>
    );
  }
  return (
    <Section
      title={messages.readiness}
      description={<FormattedMessage {...messages.readinessDescription} />}
    >
      {body}
    </Section>
  );
}

const LOCATION_REASON_MESSAGES = {
  moved: messages.reasonMoved,
  rotated: messages.reasonRotated,
  revoked: messages.reasonRevoked,
} as const satisfies Record<OtaRetiredLocationView["reason"], MessageDescriptor>;

/** Addresses apps may still use, and the files left there. */
function PreviousAddresses({
  scope,
  distribution,
  canManage,
  onChanged,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  canManage: boolean;
  onChanged: () => Promise<void>;
}) {
  const intl = useIntl();
  const cleanUpFailure = useFailureNotice();
  const done = useDoneMark();
  const [deleting, setDeleting] = useState<OtaRetiredLocationView | null>(null);
  const locations = distribution.retiredLocations ?? [];
  const param = { ...scope, distributionId: distribution.id };
  const actionFailed = intl.formatMessage(tabMessages.actionFailed);

  const deleteFiles = useMutation({
    mutationFn: async (locationId: string) => {
      await requireOk(
        await distributionsApi()[":distributionId"].locations[":locationId"].$delete({
          param: { ...param, locationId },
        }),
        actionFailed,
      );
    },
    onSuccess: async (_answer, locationId) => {
      setDeleting(null);
      await onChanged();
      done.show(intl.formatMessage(messages.cleaned), locationId);
    },
  });
  const cleanUp = useMutation({
    onMutate: cleanUpFailure.clear,
    mutationFn: async () => {
      const response = await requireOk(
        await distributionsApi()[":distributionId"].cleanup.$post({ param }),
        actionFailed,
      );
      return ((await response.json()) as { cleanup: CleanupStatus }).cleanup;
    },
    onSuccess: async (cleanup) => {
      if (cleanup === "incomplete") {
        cleanUpFailure.show(intl.formatMessage(messages.cleanupIncomplete));
      }
      const cleaned = leftOver.map((location) => location.id);
      await onChanged();
      if (cleanup !== "incomplete") {
        done.show(intl.formatMessage(messages.cleaned), cleaned);
      }
    },
    onError: (error) =>
      cleanUpFailure.show(
        intl.formatMessage(messages.cleanUpFailed),
        error.message === actionFailed ? undefined : error,
      ),
  });
  // Rotating or revoking deletes the old files; what is left is a failure to try again.
  const leftOver = locations.filter(
    (location) =>
      location.reason !== "moved" && location.cleanedAt === null && !location.connectionRemoved,
  );

  return (
    <Section
      title={messages.previousAddresses}
      description={<FormattedMessage {...messages.previousAddressesDescription} />}
    >
      <List variant="divided" frame="outline" size="small">
        {locations.map((location) => (
          <ListItem key={location.id} flash={Boolean(done.labelAt(location.id))}>
            <Rows spacing="0.5u">
              <Text tagName="span" font="mono" size="xsmall" breakBehavior="all">
                {location.manifestUrl}
              </Text>
              <Row
                tagName="span"
                spacing="1u"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
                textSize="xsmall"
                textTone="subtle"
              >
                <FormattedMessage
                  {...LOCATION_REASON_MESSAGES[location.reason]}
                  values={{ date: intl.formatDate(location.retiredAt, { dateStyle: "medium" }) }}
                />
                {location.cleanedAt ? (
                  (done.markAt(location.id) ?? (
                    <Badge variant="outline">
                      <FormattedMessage {...messages.cleaned} />
                    </Badge>
                  ))
                ) : location.connectionRemoved ? (
                  <Badge variant="outline">
                    <FormattedMessage
                      {...messages.connectionRemoved}
                      values={{ bucket: location.bucket ?? "" }}
                    />
                  </Badge>
                ) : (
                  <Badge intent="warning" appearance="muted">
                    <FormattedMessage
                      {...(location.reason === "moved" ? messages.stillServed : messages.leftOver)}
                    />
                  </Badge>
                )}
                {canManage &&
                location.reason === "moved" &&
                location.cleanedAt === null &&
                !location.connectionRemoved &&
                // The hosted address answers for every live hash, so only a rotation or revoke ends it.
                (!location.hosted || distribution.revokedAt !== null) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    selfAlign="end"
                    onClick={() => {
                      deleteFiles.reset();
                      setDeleting(location);
                    }}
                  >
                    <FormattedMessage {...messages.deleteFiles} />
                  </Button>
                ) : null}
              </Row>
            </Rows>
          </ListItem>
        ))}
      </List>
      {canManage && leftOver.length > 0 ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          width="content"
          disabled={cleanUp.isPending}
          onClick={() => cleanUp.mutate()}
        >
          <FormattedMessage {...messages.cleanUp} />
        </Button>
      ) : null}
      {cleanUpFailure.notice}

      <DeleteDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleting(null);
            deleteFiles.reset();
          }
        }}
        title={<FormattedMessage {...messages.deleteFilesTitle} />}
        description={<FormattedMessage {...messages.deleteFilesDescription} />}
        confirmLabel={<FormattedMessage {...messages.deleteFiles} />}
        pending={deleteFiles.isPending}
        failure={
          deleteFiles.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFilesFailed)}
              reason={deleteFiles.error.message}
            />
          ) : null
        }
        onConfirm={() => {
          if (deleting) {
            deleteFiles.mutate(deleting.id);
          }
        }}
      />
    </Section>
  );
}
