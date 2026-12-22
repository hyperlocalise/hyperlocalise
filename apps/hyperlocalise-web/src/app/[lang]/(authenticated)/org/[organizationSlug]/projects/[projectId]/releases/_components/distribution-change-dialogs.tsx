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
import { CheckCircleIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyField } from "@/components/ui/copy-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { List, ListItem } from "@/components/ui/list";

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

function ChangeDialog({
  title,
  description,
  isBusy,
  onClose,
  footer,
  children,
  testId,
}: {
  title: ReactNode;
  description: ReactNode;
  isBusy: boolean;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
  testId: string;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Kept open while a change runs, so its outcome has somewhere to show.
        if (!open && !isBusy) {
          onClose();
        }
      }}
    >
      <DialogContent size="xl" scroll="content" data-testid={testId}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Box display="grid" spacing="2u">
          {children}
        </Box>
        <DialogFooter>{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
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
        <AlertDescription className="grid gap-1">
          <p>{state.message}</p>
          {liveManifestUrl ? (
            <p>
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
            </p>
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
      <div aria-busy="true">
        <Skeleton height={10} width="full" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <Alert announce="urgent" intent="destructive">
        <AlertTitle>
          <FormattedMessage {...messages.impactFailed} />
        </AlertTitle>
        <AlertDescription>
          <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
            <FormattedMessage {...messages.retry} />
          </Button>
        </AlertDescription>
      </Alert>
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
      <Title tagName="h3" size="xxsmall" weight="medium">
        <FormattedMessage {...messages.experimentsHeading} />
      </Title>
      {experiments.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.noExperiments} />
        </TypographyP>
      ) : (
        <List spacing="0.5u" size="small">
          {experiments.map((experiment) => (
            <ListItem key={experiment.id}>
              <Link
                className="font-medium underline-offset-4 hover:underline"
                href={buildHyperlabPath(scope.organizationSlug, `experiments/${experiment.id}`)}
              >
                {experiment.name}
              </Link>{" "}
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage
                  {...(experiment.status === "active"
                    ? messages.experimentActive
                    : messages.experimentDraft)}
                  values={{
                    variants: intl.formatList(experiment.variantKeys, { type: "conjunction" }),
                  }}
                />
              </Text>
            </ListItem>
          ))}
        </List>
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

function DoneNotice({ message }: { message: MessageDescriptor }) {
  return (
    <Alert announce="polite" intent="success">
      <CheckCircleIcon />
      <AlertTitle>
        <FormattedMessage {...message} />
      </AlertTitle>
    </Alert>
  );
}

function ChangeFooter({
  state,
  confirm,
  running,
  isDestructive,
  isDisabled,
  onClose,
  onConfirm,
}: {
  state: ChangeState<unknown>;
  confirm: MessageDescriptor;
  running: MessageDescriptor;
  isDestructive?: boolean;
  isDisabled: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (state.kind === "done" || state.kind === "unconfirmed" || state.kind === "outdated") {
    return (
      <Button type="button" onClick={onClose}>
        <FormattedMessage {...messages.close} />
      </Button>
    );
  }
  const isRunning = state.kind === "running";
  return (
    <>
      <Button type="button" variant="outline" disabled={isRunning} onClick={onClose}>
        <FormattedMessage {...tabMessages.cancel} />
      </Button>
      <Button
        type="button"
        variant={isDestructive ? "destructive" : "default"}
        disabled={isDisabled || isRunning}
        aria-busy={isRunning}
        onClick={onConfirm}
      >
        <FormattedMessage
          {...(isRunning ? running : state.kind === "failed" ? messages.retry : confirm)}
        />
      </Button>
    </>
  );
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

  return (
    <ChangeDialog
      testId="rotate-hash-dialog"
      isBusy={state.kind === "running"}
      onClose={onClose}
      title={<FormattedMessage {...messages.rotateTitle} />}
      description={
        current.manifestUrl ? (
          <FormattedMessage {...messages.rotateDescription} />
        ) : (
          <FormattedMessage {...messages.rotateUnreleasedDescription} />
        )
      }
      footer={
        <ChangeFooter
          state={state}
          confirm={tabMessages.rotate}
          running={messages.rotating}
          isDisabled={!impact.isSuccess}
          onClose={onClose}
          onConfirm={() => void start()}
        />
      }
    >
      {state.kind === "done" ? (
        <>
          <DoneNotice message={messages.rotatedTitle} />
          <CopyField
            label={intl.formatMessage(messages.newHash)}
            value={state.result.distribution.publicHash}
          />
          {state.result.distribution.manifestUrl ? (
            <>
              <CopyField
                label={intl.formatMessage(messages.newManifest)}
                value={state.result.distribution.manifestUrl}
              />
              <TypographyP size="small">
                <FormattedMessage {...messages.rotatedNextStep} />
              </TypographyP>
            </>
          ) : null}
          <CleanupNotice cleanup={state.result.cleanup} />
          <CacheNotice cachePurge={state.result.cachePurge} />
        </>
      ) : (
        <>
          <ChangeProblem state={state} liveManifestUrl={current.manifestUrl} />
          <CopyField label={intl.formatMessage(messages.currentHash)} value={current.publicHash} />
          <AffectedExperiments scope={scope} query={impact} />
        </>
      )}
    </ChangeDialog>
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

  return (
    <ChangeDialog
      testId="revoke-distribution-dialog"
      isBusy={state.kind === "running"}
      onClose={onClose}
      title={<FormattedMessage {...messages.revokeTitle} values={{ name: current.name }} />}
      description={<FormattedMessage {...messages.revokeDescription} />}
      footer={
        <ChangeFooter
          state={state}
          confirm={messages.revokeConfirm}
          running={messages.revoking}
          isDestructive
          isDisabled={!impact.isSuccess}
          onClose={onClose}
          onConfirm={() => void start()}
        />
      }
    >
      {state.kind === "done" ? (
        <>
          <DoneNotice message={messages.revokedTitle} />
          <TypographyP size="small">
            <FormattedMessage {...messages.revokedDescription} />
          </TypographyP>
          <CleanupNotice cleanup={state.result.cleanup} />
          <CacheNotice cachePurge={state.result.cachePurge} />
        </>
      ) : (
        <>
          <ChangeProblem state={state} liveManifestUrl={current.manifestUrl} />
          {current.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.currentManifest)}
              value={current.manifestUrl}
            />
          ) : null}
          <AffectedExperiments scope={scope} query={impact} />
        </>
      )}
    </ChangeDialog>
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
  const proposedBaseUrl = options.find((option) => option.value === target)?.publicBaseUrl;
  const isRunning = state.kind === "running";

  return (
    <ChangeDialog
      testId="move-distribution-dialog"
      isBusy={isRunning}
      onClose={onClose}
      title={<FormattedMessage {...messages.moveTitle} values={{ name: current.name }} />}
      description={<FormattedMessage {...messages.moveDescription} />}
      footer={
        <ChangeFooter
          state={state}
          confirm={messages.moveConfirm}
          running={messages.moving}
          isDisabled={target === null || !impact.isSuccess || impact.isFetching}
          onClose={onClose}
          onConfirm={() => void start()}
        />
      }
    >
      {state.kind === "done" ? (
        <>
          <DoneNotice message={messages.movedTitle} />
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
          <TypographyP size="small">
            <FormattedMessage {...messages.movedNextStep} />
          </TypographyP>
          <CacheNotice cachePurge={state.result.cachePurge} />
        </>
      ) : (
        <>
          <ChangeProblem state={state} liveManifestUrl={current.manifestUrl} />
          {options.length === 0 ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.noDestinations} />
            </TypographyP>
          ) : (
            <RadioGroup
              label={<FormattedMessage {...messages.moveTo} />}
              variant="card"
              disabled={isRunning}
              value={target}
              onValueChange={setTarget}
            >
              {options.map((option) => (
                <RadioGroupItem key={option.value} value={option.value}>
                  {option.name}
                </RadioGroupItem>
              ))}
            </RadioGroup>
          )}
          {current.manifestUrl ? (
            <CopyField
              label={intl.formatMessage(messages.currentManifest)}
              value={current.manifestUrl}
            />
          ) : null}
          {proposedBaseUrl ? (
            <CopyField
              label={intl.formatMessage(messages.proposedManifest)}
              value={manifestUrlAt(proposedBaseUrl, current.publicHash)}
            />
          ) : null}
          <Alert announce="static" intent="info">
            <AlertTitle>
              <FormattedMessage {...messages.appChangesTitle} />
            </AlertTitle>
            <AlertDescription>
              <FormattedMessage {...messages.appChangesDescription} />
            </AlertDescription>
          </Alert>
          <AffectedExperiments scope={scope} query={impact} />
        </>
      )}
    </ChangeDialog>
  );
}
