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
import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowsClockwiseIcon,
  CheckCircleIcon,
  CloudIcon,
  FlaskIcon,
  GlobeIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ConfirmDialog, type ConfirmDialogProps } from "@/components/ui/confirm-dialog";
import { CopyField } from "@/components/ui/copy-button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { List, ListItem } from "@/components/ui/list";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";

import { distributionChangeDialogsMessages as messages } from "./distribution-change-dialogs.messages";
import {
  DistributionRequestError,
  distributionsApi,
  requireOk,
  useDistributionImpactQuery,
  type CachePurge,
  type CleanupStatus,
  type DistributionsScope,
  type OtaDestinationOption,
} from "./distributions-api";
import { releaseDistributionsTabMessages as tabMessages } from "./release-distributions-tab.messages";
import type { OtaDistributionView } from "./releases-overview-model";

const HOSTED = "hosted";

/**
 * Server errors sent after the change was rolled back or never started. Any other 5xx, such as a
 * gateway timeout, can arrive after the change landed.
 */
const NOT_CHANGED_CODES: ReadonlySet<string | null> = new Set([
  "publish_failed",
  "move_copy_failed",
  "destination_credentials_invalid",
  "hosted_cdn_not_configured",
  "hash_collision",
]);

function problemState(error: unknown): ChangeState<never> {
  if (!(error instanceof DistributionRequestError)) {
    return { kind: "unconfirmed" };
  }
  if (error.code === "hash_already_rotated") {
    return { kind: "outdated" };
  }
  return error.status >= 500 && !NOT_CHANGED_CODES.has(error.code)
    ? { kind: "unconfirmed" }
    : { kind: "failed", message: error.message };
}

type ChangeState<T> =
  | { kind: "confirm" }
  | { kind: "running" }
  /** Refused or failed before anything changed for apps. */
  | { kind: "failed"; message: string }
  /** Someone else rotated the hash first, so trying again with this one cannot work. */
  | { kind: "outdated" }
  /** No answer came back, so the change may have landed. */
  | { kind: "unconfirmed" }
  | { kind: "done"; result: T };

/** Runs one change at a time and always reloads the page's data, whatever the outcome. */
function useDistributionChange<T>(run: () => Promise<T>, onSettled: () => Promise<void>) {
  const [state, setState] = useState<ChangeState<T>>({ kind: "confirm" });
  // A ref, not state: a second click in the same frame must see the first one.
  const inFlight = useRef(false);

  async function start() {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setState({ kind: "running" });
    try {
      setState({ kind: "done", result: await run() });
    } catch (error) {
      setState(problemState(error));
    } finally {
      inFlight.current = false;
      // The page behind shows its own error if this reload fails.
      await onSettled().catch(() => undefined);
    }
  }
  return { state, start };
}

/** Nothing is left to do here: it worked, or trying again from this dialog can't help. */
function isOver(state: ChangeState<unknown>) {
  return state.kind === "done" || state.kind === "unconfirmed" || state.kind === "outdated";
}

function DoneTitle({ message }: { message: MessageDescriptor }) {
  return (
    <Row tagName="span" spacing="1u" alignY="center" width="auto">
      <CheckCircleIcon aria-hidden weight="fill" className="size-5 shrink-0 text-success" />
      <FormattedMessage {...message} />
    </Row>
  );
}

/** Asks before a change, then shows in the same place how it went. */
function ChangeQuestion({
  state,
  title,
  description,
  confirm,
  liveManifestUrl,
  onClose,
  children,
  ...props
}: Pick<
  ConfirmDialogProps,
  "title" | "description" | "warning" | "icon" | "destructive" | "confirmDisabled" | "onConfirm"
> & {
  state: ChangeState<unknown>;
  confirm: MessageDescriptor;
  liveManifestUrl: string | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const over = isOver(state);
  return (
    <ConfirmDialog
      {...props}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      warning={over ? undefined : props.warning}
      // Kept open while a change runs, so its outcome has somewhere to show.
      pending={state.kind === "running"}
      failure={<ChangeProblem state={state} liveManifestUrl={liveManifestUrl} />}
      confirmLabel={<FormattedMessage {...(state.kind === "failed" ? messages.retry : confirm)} />}
      cancelLabel={<FormattedMessage {...(over ? messages.close : tabMessages.cancel)} />}
      insteadOfConfirm={over ? null : undefined}
    >
      {children}
    </ConfirmDialog>
  );
}

/** Failure and unconfirmed notices, with what apps get now. */
function ChangeProblem({
  state,
  liveManifestUrl,
}: {
  state: ChangeState<unknown>;
  liveManifestUrl: string | null;
}) {
  if (state.kind === "failed") {
    return (
      <Alert announce="urgent" intent="destructive">
        <WarningIcon />
        <AlertTitle>
          <FormattedMessage {...messages.failedTitle} />
        </AlertTitle>
        <AlertDescription spacing="0.5u">
          <Text size="inherit">{state.message}</Text>
          {liveManifestUrl ? (
            <Text size="inherit">
              <FormattedMessage
                {...messages.stillLiveAt}
                values={{
                  url: (
                    <Text tagName="span" font="mono" size="xsmall" breakBehavior="all">
                      {liveManifestUrl}
                    </Text>
                  ),
                }}
              />
            </Text>
          ) : null}
        </AlertDescription>
      </Alert>
    );
  }
  if (state.kind === "unconfirmed" || state.kind === "outdated") {
    const isOutdated = state.kind === "outdated";
    return (
      <Alert announce="urgent" intent="warning">
        <WarningIcon />
        <AlertTitle>
          <FormattedMessage
            {...(isOutdated ? messages.outdatedTitle : messages.unconfirmedTitle)}
          />
        </AlertTitle>
        <AlertDescription>
          <FormattedMessage
            {...(isOutdated ? messages.outdatedDescription : messages.unconfirmedDescription)}
          />
        </AlertDescription>
      </Alert>
    );
  }
  return null;
}

export function AffectedExperiments({
  scope,
  query,
}: {
  scope: DistributionsScope;
  query: ReturnType<typeof useDistributionImpactQuery>;
}) {
  const intl = useIntl();
  if (query.isPending) {
    return (
      <Box aria-busy="true">
        <Skeleton height={10} width="full" />
      </Box>
    );
  }
  if (query.isError) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.impactFailed} />}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const { experiments } = query.data;
  return (
    <Box
      tagName="section"
      display="grid"
      spacing="0.5u"
      aria-label={intl.formatMessage(messages.experimentsHeading)}
    >
      <Title tagName="h3" typographyRole="group-title">
        <FormattedMessage {...messages.experimentsHeading} />
      </Title>
      {experiments.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.noExperiments} />
        </TypographyP>
      ) : (
        <ScrollArea maxHeight="medium" frame="outline">
          <Box padding="1.5u">
            <List spacing="1.5u" size="small">
              {experiments.map((experiment) => (
                <ListItem key={experiment.id}>
                  <Row spacing="1u" alignY="start">
                    <FlaskIcon
                      aria-hidden
                      className="mt-0.5 size-4 shrink-0 text-subtle-foreground"
                    />
                    <Rows spacing="0.25u" minWidth="0">
                      <Row
                        spacing="1u"
                        spacingY="0.25u"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                      >
                        <Link
                          className="font-medium wrap-anywhere underline-offset-4 hover:underline"
                          href={buildHyperlabPath(
                            scope.organizationSlug,
                            `experiments/${experiment.id}`,
                          )}
                        >
                          {experiment.name}
                        </Link>
                        <HyperlabStatusBadge experiment={experiment} />
                      </Row>
                      <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
                        {intl.formatList(experiment.variantKeys, { type: "unit" })}
                      </Text>
                    </Rows>
                  </Row>
                </ListItem>
              ))}
            </List>
          </Box>
        </ScrollArea>
      )}
    </Box>
  );
}

/** Says when caches may still answer with the previous files. */
function CacheNotice({ cachePurge }: { cachePurge: CachePurge }) {
  switch (cachePurge) {
    case "failed":
    case "not_configured":
      return (
        <Alert announce="polite" intent="warning">
          <WarningIcon />
          <AlertDescription>
            <FormattedMessage {...tabMessages.cachePurgeFailed} />
          </AlertDescription>
        </Alert>
      );
    case "customer_cdn":
      return (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...tabMessages.cachePurgeCustomerCdn} />
        </TypographyP>
      );
    case "purged":
      return (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.cachePurged} />
        </TypographyP>
      );
    case null:
      return null;
    default:
      return assertNever(cachePurge);
  }
}

function CleanupNotice({ cleanup }: { cleanup: CleanupStatus }) {
  return cleanup === "incomplete" ? (
    <Alert announce="polite" intent="warning">
      <WarningIcon />
      <AlertTitle>
        <FormattedMessage {...messages.cleanupTitle} />
      </AlertTitle>
      <AlertDescription>
        <FormattedMessage {...messages.cleanupDescription} />
      </AlertDescription>
    </Alert>
  ) : null;
}

type ChangeDialogProps = {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  onClose: () => void;
  onChanged: () => Promise<void>;
};

type ChangedBody = {
  distribution: OtaDistributionView;
  cachePurge: CachePurge;
  cleanup: CleanupStatus;
};

export function RotateHashDialog({ scope, distribution, onClose, onChanged }: ChangeDialogProps) {
  const intl = useIntl();
  // The hash on screen: the list reloads with the new one while this dialog is still open.
  const [current] = useState(distribution);
  const impact = useDistributionImpactQuery(scope, current.id);
  const { state, start } = useDistributionChange(async (): Promise<ChangedBody> => {
    const response = await requireOk(
      await distributionsApi()[":distributionId"].rotate.$post({
        param: { ...scope, distributionId: current.id },
        json: { expectedHash: current.publicHash },
      }),
      intl.formatMessage(tabMessages.actionFailed),
    );
    return (await response.json()) as ChangedBody;
  }, onChanged);

  const rotated = state.kind === "done" ? state.result.distribution : null;
  return (
    <ChangeQuestion
      state={state}
      icon={ArrowsClockwiseIcon}
      confirm={tabMessages.rotate}
      confirmDisabled={!impact.isSuccess}
      liveManifestUrl={current.manifestUrl}
      onClose={onClose}
      onConfirm={() => void start()}
      title={
        rotated ? (
          <DoneTitle message={messages.rotatedTitle} />
        ) : (
          <FormattedMessage {...messages.rotateTitle} />
        )
      }
      description={
        rotated ? (
          rotated.manifestUrl ? (
            <FormattedMessage {...messages.rotatedNextStep} />
          ) : null
        ) : current.manifestUrl ? (
          <FormattedMessage {...messages.rotateDescription} />
        ) : (
          <FormattedMessage {...messages.rotateUnreleasedDescription} />
        )
      }
    >
      {state.kind === "done" ? (
        <>
          <CopyField
            label={intl.formatMessage(messages.newHash)}
            value={state.result.distribution.publicHash}
          />
          {state.result.distribution.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.newManifest)}
              value={state.result.distribution.manifestUrl}
            />
          ) : null}
          <CleanupNotice cleanup={state.result.cleanup} />
          <CacheNotice cachePurge={state.result.cachePurge} />
        </>
      ) : (
        <>
          <CopyField label={intl.formatMessage(messages.currentHash)} value={current.publicHash} />
          <AffectedExperiments scope={scope} query={impact} />
        </>
      )}
    </ChangeQuestion>
  );
}

export function RevokeDistributionDialog({
  scope,
  distribution,
  onClose,
  onChanged,
}: ChangeDialogProps) {
  const intl = useIntl();
  const [current] = useState(distribution);
  const impact = useDistributionImpactQuery(scope, current.id);
  const { state, start } = useDistributionChange(async (): Promise<ChangedBody> => {
    const response = await requireOk(
      await distributionsApi()[":distributionId"].revoke.$post({
        param: { ...scope, distributionId: current.id },
      }),
      intl.formatMessage(tabMessages.actionFailed),
    );
    return (await response.json()) as ChangedBody;
  }, onChanged);

  const isRevoked = state.kind === "done";
  return (
    <ChangeQuestion
      state={state}
      destructive
      confirm={messages.revokeConfirm}
      confirmDisabled={!impact.isSuccess}
      liveManifestUrl={current.manifestUrl}
      onClose={onClose}
      onConfirm={() => void start()}
      title={
        isRevoked ? (
          <DoneTitle message={messages.revokedTitle} />
        ) : (
          <FormattedMessage {...messages.revokeTitle} values={{ name: current.name }} />
        )
      }
      description={
        <FormattedMessage
          {...(isRevoked ? messages.revokedDescription : messages.revokeDescription)}
        />
      }
      warning={<FormattedMessage {...messages.revokeWarning} />}
    >
      {state.kind === "done" ? (
        <>
          <CleanupNotice cleanup={state.result.cleanup} />
          <CacheNotice cachePurge={state.result.cachePurge} />
        </>
      ) : (
        <>
          {current.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.currentManifest)}
              value={current.manifestUrl}
            />
          ) : null}
          <AffectedExperiments scope={scope} query={impact} />
        </>
      )}
    </ChangeQuestion>
  );
}

type MovedBody = {
  distribution: OtaDistributionView;
  previousManifestUrl: string;
  cachePurge: CachePurge;
};

function manifestUrlAt(publicBaseUrl: string, hash: string) {
  return `${publicBaseUrl.replace(/\/+$/, "")}/${hash}/manifest.json`;
}

export function MoveDistributionDialog({
  scope,
  distribution,
  destinations,
  hostedPublicBaseUrl,
  onClose,
  onChanged,
}: ChangeDialogProps & {
  destinations: OtaDestinationOption[];
  hostedPublicBaseUrl: string | null;
}) {
  const intl = useIntl();
  const [current] = useState(distribution);
  const [target, setTarget] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const impact = useDistributionImpactQuery(scope, current.id);
  const { state, start } = useDistributionChange(
    async (): Promise<MovedBody> => {
      const response = await requireOk(
        await distributionsApi()[":distributionId"].move.$post({
          param: { ...scope, distributionId: current.id },
          json: {
            destinationId: target === HOSTED ? null : target,
            releaseId: impact.data?.live?.receipt.releaseId,
          },
        }),
        intl.formatMessage(tabMessages.actionFailed),
      );
      return (await response.json()) as MovedBody;
    },
    async () => {
      // A release published meanwhile makes the reviewed one stale: read it again before a retry.
      await Promise.all([onChanged(), impact.refetch()]);
    },
  );

  const options = [
    ...(current.destinationId === null
      ? []
      : [
          {
            value: HOSTED,
            name: intl.formatMessage(tabMessages.hostedCdn),
            publicBaseUrl: hostedPublicBaseUrl,
          },
        ]),
    ...destinations
      .filter((destination) => destination.id !== current.destinationId)
      .map((destination) => ({
        value: destination.id,
        name: destination.name,
        publicBaseUrl: destination.publicBaseUrl,
      })),
  ];
  const chosen = options.find((option) => option.value === target);
  const placeIcon = (value: string) =>
    value === HOSTED ? <GlobeIcon className="size-4" /> : <CloudIcon className="size-4" />;
  const isRunning = state.kind === "running";

  const over = isOver(state);
  const hasProblem = over || state.kind === "failed";

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        // Kept open while a change runs, so its outcome has somewhere to show.
        if (!open && !isRunning) onClose();
      }}
      title={
        state.kind === "done" ? (
          <DoneTitle message={messages.movedTitle} />
        ) : (
          <FormattedMessage {...messages.moveTitle} values={{ name: current.name }} />
        )
      }
      description={
        <FormattedMessage
          {...(state.kind === "done" ? messages.movedNextStep : messages.moveDescription)}
        />
      }
      showDescription
      warning={
        over || options.length === 0 ? undefined : (
          <FormattedMessage {...messages.appChangesDescription} />
        )
      }
      failure={
        hasProblem && state.kind !== "done" ? (
          <ChangeProblem state={state} liveManifestUrl={current.manifestUrl} />
        ) : undefined
      }
      closeOnly={
        over || options.length === 0 ? <FormattedMessage {...messages.close} /> : undefined
      }
      submitLabel={
        <FormattedMessage {...(state.kind === "failed" ? messages.retry : messages.moveConfirm)} />
      }
      submitDisabled={!impact.isSuccess || impact.isFetching}
      pending={isRunning}
      note={isRunning ? <FormattedMessage {...messages.moving} /> : undefined}
      onSubmit={() => {
        setAttempted(true);
        if (target !== null) void start();
      }}
    >
      {state.kind === "done" ? (
        <>
          {state.result.distribution.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.newManifest)}
              value={state.result.distribution.manifestUrl}
            />
          ) : null}
          <CopyField
            label={intl.formatMessage(messages.oldManifest)}
            value={state.result.previousManifestUrl}
          />
          <CacheNotice cachePurge={state.result.cachePurge} />
        </>
      ) : (
        <>
          {options.length === 0 ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.noDestinations} />
            </TypographyP>
          ) : (
            <OptionRow
              label={<FormattedMessage {...messages.moveTo} />}
              error={
                attempted && target === null
                  ? intl.formatMessage(messages.moveToRequired)
                  : undefined
              }
            >
              <PropertyMenu
                showCaret
                width="lg"
                name={intl.formatMessage(messages.moveTo)}
                icon={chosen ? placeIcon(chosen.value) : <CloudIcon />}
                empty={!chosen}
                value={chosen?.name ?? intl.formatMessage(messages.moveToPlaceholder)}
                searchPlaceholder={intl.formatMessage(messages.moveToPlaceholder)}
                disabled={isRunning}
                groups={[
                  {
                    id: "destinations",
                    options: options.map((option) => ({
                      value: option.value,
                      label: option.name,
                      description: option.publicBaseUrl,
                      icon: placeIcon(option.value),
                      checked: option.value === target,
                      onSelect: () => setTarget(option.value),
                    })),
                  },
                ]}
              />
            </OptionRow>
          )}
          {current.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.currentManifest)}
              value={current.manifestUrl}
            />
          ) : null}
          {chosen?.publicBaseUrl ? (
            <CopyField
              label={intl.formatMessage(messages.proposedManifest)}
              value={manifestUrlAt(chosen.publicBaseUrl, current.publicHash)}
            />
          ) : null}
          <AffectedExperiments scope={scope} query={impact} />
        </>
      )}
    </FormDialog>
  );
}
