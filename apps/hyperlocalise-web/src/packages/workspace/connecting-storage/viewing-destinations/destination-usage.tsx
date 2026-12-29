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
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useFailureNotice } from "@/components/ui/failure-notice";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { LoadError } from "@/components/ui/load-error";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ProjectsIcon, ReleasesIcon } from "@/components/ui/app-icons";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { useAction } from "@/hooks/use-action";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

import { cdnDestinationsPageContentMessages as messages } from "../destinations.messages";
import type { DestinationUsage, StorageDestination, UsedDistribution } from "../destinations";

/** What uses a destination, as the app loads it. */
export type LoadedUsage = {
  data: DestinationUsage | undefined;
  isPending: boolean;
  /** Also true while it is read again, so what is shown may be old. */
  isFetching: boolean;
  isError: boolean;
  onReload: () => void;
};

/** Goes to a distribution on the Releases page of its project. */
export type RenderDistributionLink = (
  distribution: UsedDistribution,
  props: ComponentProps<"a">,
) => ReactElement;

function UsageList({
  heading,
  help,
  distributions,
  renderDistributionLink,
}: {
  heading: MessageDescriptor;
  help?: MessageDescriptor;
  distributions: UsedDistribution[];
  renderDistributionLink: RenderDistributionLink;
}) {
  const intl = useIntl();
  if (distributions.length === 0) {
    return null;
  }
  const headingText = intl.formatMessage(heading);
  return (
    <Box tagName="section" display="grid" spacing="1u" aria-label={headingText}>
      <Title tagName="h3" typographyRole="row-title">
        {headingText}
      </Title>
      {help ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...help} />
        </Text>
      ) : null}
      <List variant="divided" density="compact" frame="outline" maxHeight="medium">
        {distributions.map((distribution) => (
          <ListItem key={distribution.id}>
            <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
              <Box display="grid" minWidth="0" spacing="0.25u">
                {renderDistributionLink(distribution, {
                  className:
                    "flex min-w-0 items-start gap-2 text-sm font-medium underline-offset-4 hover:underline",
                  "aria-label": intl.formatMessage(messages.openDistribution, {
                    name: distribution.name,
                  }),
                  children: (
                    <>
                      <ReleasesIcon
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-subtle-foreground"
                      />
                      <Text tagName="span" size="inherit" breakBehavior="anywhere">
                        {distribution.name}
                      </Text>
                    </>
                  ),
                })}
                <Row spacing="1u" alignY="start">
                  <ProjectsIcon aria-hidden className="size-3.5 shrink-0" />
                  <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
                    {distribution.projectName}
                  </Text>
                </Row>
              </Box>
              <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
                {distribution.lastReleasedAt && distribution.lastReleaseSequence !== null ? (
                  <FormattedMessage
                    {...messages.lastRelease}
                    values={{
                      sequence: distribution.lastReleaseSequence,
                      date: formatFullDay(distribution.lastReleasedAt, intl),
                    }}
                  />
                ) : (
                  <FormattedMessage {...messages.neverReleased} />
                )}
              </Text>
            </Row>
          </ListItem>
        ))}
      </List>
    </Box>
  );
}

/** Shows the loading and error states of the usage around `children`. */
function UsageState({
  usage,
  children,
}: {
  usage: LoadedUsage;
  children: (usage: DestinationUsage) => ReactNode;
}) {
  if (usage.isPending) {
    return (
      <Box aria-busy="true">
        <Skeleton height={16} width="full" />
      </Box>
    );
  }
  if (usage.isError || !usage.data) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.usageLoadFailed} />}
        onRetry={() => usage.onReload()}
      />
    );
  }
  return children(usage.data);
}

/** The distributions that use a destination, on its page. */
export function DestinationUsageOverview({
  usage: loaded,
  renderDistributionLink,
}: {
  usage: LoadedUsage;
  renderDistributionLink: RenderDistributionLink;
}) {
  return (
    <UsageState usage={loaded}>
      {(usage) => (
        <>
          <UsageList
            renderDistributionLink={renderDistributionLink}
            heading={messages.activeHeading}
            distributions={usage.distributions.filter((item) => item.revokedAt === null)}
          />
          <UsageList
            renderDistributionLink={renderDistributionLink}
            heading={messages.revokedHeading}
            distributions={usage.distributions.filter((item) => item.revokedAt !== null)}
          />
        </>
      )}
    </UsageState>
  );
}

/**
 * Removes a saved destination, or says what has to move first. The server checks again when the
 * member confirms, so a distribution linked in between blocks the removal.
 */
export function RemoveDestinationDialog({
  destination,
  usage: loaded,
  renderDistributionLink,
  onClose,
  onRemove,
}: {
  destination: StorageDestination;
  /** Read again when this opens, because someone may link a distribution at any time. */
  usage: LoadedUsage;
  renderDistributionLink: RenderDistributionLink;
  onClose: () => void;
  onRemove: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const isLoaded = loaded.data !== undefined && !loaded.isError;
  const remove = useAction({
    onStart: failure.clear,
    run: onRemove,
    onFail: (_input: void, error) => {
      failure.show(
        intl.formatMessage(messages.removeFailed, { name: destination.name }),
        error instanceof Error ? error.message : undefined,
      );
      loaded.onReload();
    },
  });
  const active = loaded.data?.distributions.filter((item) => item.revokedAt === null) ?? [];
  // Before the usage is loaded, the count of the list says which of the two to open.
  const isBlocked = isLoaded ? active.length > 0 : (destination.activeDistributionCount ?? 0) > 0;

  if (isBlocked) {
    return (
      <FormDialog
        open
        onOpenChange={(open) => !open && onClose()}
        title={
          <FormattedMessage {...messages.removeBlockedTitle} values={{ name: destination.name }} />
        }
        description={<FormattedMessage {...messages.activeHelp} />}
        showDescription
        closeOnly={<FormattedMessage {...messages.close} />}
      >
        <UsageState usage={loaded}>
          {() => (
            <UsageList
              renderDistributionLink={renderDistributionLink}
              heading={messages.activeHeading}
              distributions={active}
            />
          )}
        </UsageState>
      </FormDialog>
    );
  }

  return (
    <DeleteDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={<FormattedMessage {...messages.removeTitle} values={{ name: destination.name }} />}
      description={<FormattedMessage {...messages.removeDescription} />}
      warning={<FormattedMessage {...messages.removeWarning} />}
      confirmLabel={<FormattedMessage {...messages.removeDestination} />}
      confirmDisabled={!isLoaded || loaded.isFetching}
      pending={remove.isPending}
      failure={failure.notice}
      onConfirm={() => remove.start()}
    >
      <UsageState usage={loaded}>
        {(usage) => (
          <>
            {usage.distributions.length === 0 ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.notUsed} />
              </Text>
            ) : null}
            <UsageList
              renderDistributionLink={renderDistributionLink}
              heading={messages.revokedHeading}
              help={messages.revokedHelp}
              distributions={usage.distributions.filter((item) => item.revokedAt !== null)}
            />
            {usage.leftoverLocationCount > 0 ? (
              <Alert announce="static" intent="warning">
                <WarningIcon />
                <AlertDescription>
                  <FormattedMessage
                    {...messages.leftovers}
                    values={{ count: usage.leftoverLocationCount }}
                  />
                </AlertDescription>
              </Alert>
            ) : null}
          </>
        )}
      </UsageState>
    </DeleteDialog>
  );
}

/** What an edit reaches: each live distribution's URL before and after, and its experiments. */
export function DestinationEditImpact({
  destination,
  usage: loaded,
  change,
}: {
  destination: StorageDestination;
  usage: LoadedUsage;
  change: { publicBaseUrl: string; location: boolean };
}) {
  const intl = useIntl();
  const baseUrlChanged = change.publicBaseUrl !== destination.publicBaseUrl;
  const manifestUrl = (base: string, hash: string) =>
    `${base.replace(/\/+$/, "")}/${hash}/manifest.json`;

  return (
    <UsageState usage={loaded}>
      {(usage) => {
        const active = usage.distributions.filter((item) => item.revokedAt === null);
        if (active.length === 0) {
          return null;
        }
        const hasLive = active.some((item) => item.lastReleaseSequence !== null);
        const isLocationBlocked = change.location && hasLive;
        return (
          <Alert
            announce="static"
            intent={isLocationBlocked || (baseUrlChanged && hasLive) ? "warning" : "info"}
          >
            <AlertTitle>
              <FormattedMessage {...messages.impactTitle} values={{ count: active.length }} />
            </AlertTitle>
            <AlertDescription spacing="1u">
              <Text size="inherit">
                <FormattedMessage
                  {...(isLocationBlocked
                    ? messages.impactLocation
                    : baseUrlChanged
                      ? messages.impactBaseUrl
                      : messages.impactOther)}
                />
              </Text>
              <List spacing="1u" maxHeight="medium">
                {active.map((item) => (
                  <ListItem key={item.id}>
                    <Rows spacing="0.5u">
                      <Text tagName="span" weight="medium" size="inherit">
                        {item.name} · {item.projectName}
                      </Text>
                      {baseUrlChanged &&
                      change.publicBaseUrl &&
                      item.lastReleaseSequence !== null ? (
                        <dl className="grid gap-x-2 text-xs sm:grid-cols-[auto_1fr]">
                          <dt>
                            <FormattedMessage {...messages.oldUrl} />
                          </dt>
                          <dd className="font-mono wrap-anywhere">
                            {manifestUrl(destination.publicBaseUrl, item.publicHash)}
                          </dd>
                          <dt>
                            <FormattedMessage {...messages.newUrl} />
                          </dt>
                          <dd className="font-mono wrap-anywhere">
                            {manifestUrl(change.publicBaseUrl, item.publicHash)}
                          </dd>
                        </dl>
                      ) : null}
                      {item.experimentNames.length > 0 ? (
                        <Text tagName="span" size="xsmall">
                          <FormattedMessage
                            {...messages.impactExperiments}
                            values={{
                              names: intl.formatList(item.experimentNames, { type: "conjunction" }),
                            }}
                          />
                        </Text>
                      ) : null}
                    </Rows>
                  </ListItem>
                ))}
              </List>
            </AlertDescription>
          </Alert>
        );
      }}
    </UsageState>
  );
}
