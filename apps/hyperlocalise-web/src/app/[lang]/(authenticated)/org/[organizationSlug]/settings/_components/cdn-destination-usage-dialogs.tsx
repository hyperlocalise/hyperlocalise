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
import type { ReactNode } from "react";
import Link from "next/link";
import { TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { CdnDestination, CdnDestinationUsage } from "@/lib/go-svc/go-svc-settings-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";

import { cdnDestinationsPageContentMessages as messages } from "./cdn-destinations-page-content.messages";

type UsedDistribution = CdnDestinationUsage["distributions"][number];

export function useCdnDestinationUsageQuery(organizationSlug: string, destinationId: string) {
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: ["cdn-destinations", organizationSlug, destinationId, "usage"],
    enabled: !loading,
    // Someone may link a distribution at any time: read it again each time a dialog opens.
    staleTime: 0,
    queryFn: ({ signal }) =>
      client.settings.getCdnDestinationUsage(organizationSlug, destinationId, { signal }),
  });
}

function distributionHref(organizationSlug: string, distribution: UsedDistribution) {
  return `${buildProjectPath(organizationSlug, distribution.projectId, "releases")}?distribution=${distribution.id}`;
}

function UsageList({
  organizationSlug,
  heading,
  help,
  distributions,
}: {
  organizationSlug: string;
  heading: MessageDescriptor;
  help?: MessageDescriptor;
  distributions: UsedDistribution[];
}) {
  const intl = useIntl();
  if (distributions.length === 0) {
    return null;
  }
  const headingText = intl.formatMessage(heading);
  return (
    <Box tagName="section" display="grid" spacing="1u" aria-label={headingText}>
      <Title tagName="h3" size="xxsmall" weight="medium">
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
                <Link
                  className="truncate text-sm font-medium underline-offset-4 hover:underline"
                  aria-label={intl.formatMessage(messages.openDistribution, {
                    name: distribution.name,
                  })}
                  href={distributionHref(organizationSlug, distribution)}
                >
                  {distribution.name}
                </Link>
                <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
                  {distribution.projectName}
                </Text>
              </Box>
              <span className="shrink-0 text-xs text-muted-foreground">
                {distribution.lastReleasedAt && distribution.lastReleaseSequence !== null ? (
                  <FormattedMessage
                    {...messages.lastRelease}
                    values={{
                      sequence: distribution.lastReleaseSequence,
                      date: intl.formatDate(distribution.lastReleasedAt, { dateStyle: "medium" }),
                    }}
                  />
                ) : (
                  <FormattedMessage {...messages.neverReleased} />
                )}
              </span>
            </Row>
          </ListItem>
        ))}
      </List>
    </Box>
  );
}

/** Loads the usage and shows its loading and error states around `children`. */
function UsageState({
  query,
  children,
}: {
  query: ReturnType<typeof useCdnDestinationUsageQuery>;
  children: (usage: CdnDestinationUsage) => ReactNode;
}) {
  if (query.isPending) {
    return (
      <div aria-busy="true">
        <Skeleton height={16} width="full" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <Alert announce="urgent" intent="destructive">
        <AlertTitle>
          <FormattedMessage {...messages.usageLoadFailed} />
        </AlertTitle>
        <AlertDescription>
          <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
            <FormattedMessage {...messages.retry} />
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return children(query.data);
}

/** The distributions that use a destination, on its page. */
export function CdnDestinationUsageOverview({
  organizationSlug,
  destination,
}: {
  organizationSlug: string;
  destination: CdnDestination;
}) {
  const usageQuery = useCdnDestinationUsageQuery(organizationSlug, destination.id);
  return (
    <UsageState query={usageQuery}>
      {(usage) => (
        <>
          <UsageList
            organizationSlug={organizationSlug}
            heading={messages.activeHeading}
            distributions={usage.distributions.filter((item) => item.revokedAt === null)}
          />
          <UsageList
            organizationSlug={organizationSlug}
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
export function RemoveCdnDestinationDialog({
  organizationSlug,
  destination,
  onClose,
  onRemoved,
}: {
  organizationSlug: string;
  destination: CdnDestination;
  onClose: () => void;
  onRemoved: () => Promise<void>;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const usageQuery = useCdnDestinationUsageQuery(organizationSlug, destination.id);
  const remove = useMutation({
    mutationFn: () => client.settings.deleteCdnDestination(organizationSlug, destination.id),
    onSuccess: onRemoved,
    onError: () => usageQuery.refetch(),
  });
  const active = usageQuery.data?.distributions.filter((item) => item.revokedAt === null) ?? [];
  const isBlocked = active.length > 0;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !remove.isPending) {
          onClose();
        }
      }}
    >
      <DialogContent scroll="content">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.removeTitle} values={{ name: destination.name }} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.removeDescription} />
          </DialogDescription>
        </DialogHeader>
        <Box display="grid" spacing="2u">
          {remove.isError ? (
            <Alert announce="urgent" intent="destructive">
              <AlertDescription>
                {goSvcErrorMessage(remove.error, intl.formatMessage(messages.actionFailed))}
              </AlertDescription>
            </Alert>
          ) : null}
          <UsageState query={usageQuery}>
            {(usage) => (
              <>
                {isBlocked ? (
                  <Alert announce="polite" intent="warning">
                    <WarningIcon />
                    <AlertTitle>
                      <FormattedMessage {...messages.removeBlockedTitle} />
                    </AlertTitle>
                  </Alert>
                ) : usage.distributions.length === 0 ? (
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages.notUsed} />
                  </Text>
                ) : null}
                <UsageList
                  organizationSlug={organizationSlug}
                  heading={messages.activeHeading}
                  help={messages.activeHelp}
                  distributions={active}
                />
                <UsageList
                  organizationSlug={organizationSlug}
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
        </Box>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={remove.isPending} onClick={onClose}>
            <FormattedMessage {...(isBlocked ? messages.close : messages.cancel)} />
          </Button>
          {isBlocked ? null : (
            <Button
              type="button"
              variant="destructive"
              disabled={!usageQuery.isSuccess || usageQuery.isFetching || remove.isPending}
              aria-busy={remove.isPending}
              onClick={() => remove.mutate()}
            >
              <TrashIcon data-icon="inline-start" />
              <FormattedMessage {...messages.remove} />
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What an edit reaches: each live distribution's URL before and after, and its experiments. */
export function CdnDestinationEditImpact({
  organizationSlug,
  destination,
  change,
}: {
  organizationSlug: string;
  destination: CdnDestination;
  change: { publicBaseUrl: string; location: boolean };
}) {
  const intl = useIntl();
  const usageQuery = useCdnDestinationUsageQuery(organizationSlug, destination.id);
  const baseUrlChanged = change.publicBaseUrl !== destination.publicBaseUrl;
  const manifestUrl = (base: string, hash: string) =>
    `${base.replace(/\/+$/, "")}/${hash}/manifest.json`;

  return (
    <UsageState query={usageQuery}>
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
            <AlertDescription className="grid gap-2">
              <p>
                <FormattedMessage
                  {...(isLocationBlocked
                    ? messages.impactLocation
                    : baseUrlChanged
                      ? messages.impactBaseUrl
                      : messages.impactOther)}
                />
              </p>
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
                          <dd className="font-mono break-all">
                            {manifestUrl(destination.publicBaseUrl, item.publicHash)}
                          </dd>
                          <dt>
                            <FormattedMessage {...messages.newUrl} />
                          </dt>
                          <dd className="font-mono break-all">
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
