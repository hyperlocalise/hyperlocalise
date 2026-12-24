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
import { PageHeader } from "@/components/ui/page-header";
import { useState, type ReactNode } from "react";
import { CaretRightIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import type { CdnDestination } from "@/lib/go-svc/go-svc-settings-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { List, ListItem } from "@/components/ui/list";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";

import {
  ReplaceCredentialsDialog,
  TestConnectionDialog,
} from "./cdn-destination-credential-dialogs";
import { CdnDestinationFormSheet } from "./cdn-destination-form-sheet";
import { cdnDestinationFormMessages as formMessages } from "./cdn-destination-form.messages";
import { probeReasonMessage, storageProvider } from "./cdn-destination-form-model";
import { cdnDestinationsQueryKey, storageSettingsPath } from "./cdn-destination-paths";
import {
  CdnDestinationEditImpact,
  CdnDestinationUsageOverview,
  RemoveCdnDestinationDialog,
} from "./cdn-destination-usage-dialogs";
import { cdnDestinationsPageContentMessages as messages } from "./cdn-destinations-page-content.messages";
import { SettingsPageBody } from "./settings-page-chrome";

const STATUSES: Partial<Record<string, { label: MessageDescriptor; kind: StatusKind }>> = {
  valid: { label: messages.statusValid, kind: "done" },
  invalid: { label: messages.statusInvalid, kind: "problem" },
};

function providerMessage(destination: CdnDestination) {
  return storageProvider(destination.endpoint) === "aws"
    ? formMessages.providerAws
    : formMessages.providerCompatible;
}

const NO_DESTINATIONS: CdnDestination[] = [];
const destinationKey = (destination: CdnDestination) => destination.id;

/** The workspace's shared S3 destinations: the list, or the one the URL names. */
export function CdnDestinationsPageContent({
  organizationSlug,
  canManage,
}: {
  organizationSlug: string;
  /** Matches what the server allows: `projects:write`. Others can only select destinations. */
  canManage: boolean;
}) {
  const intl = useIntl();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const requestedProvider = searchParams.get("add");
  const [isCreateOpen, setIsCreateOpen] = useState(canManage && requestedProvider !== null);

  const listQuery = useQuery({
    queryKey: cdnDestinationsQueryKey(organizationSlug),
    enabled: !sessionLoading,
    queryFn: ({ signal }) => client.settings.listCdnDestinations(organizationSlug, { signal }),
  });
  const done = useDoneMark();
  const removed = useRemovedRow(listQuery.data ?? NO_DESTINATIONS, destinationKey);
  const destinations = removed.rows;
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: cdnDestinationsQueryKey(organizationSlug) });

  const selectedId = searchParams.get("destination");
  const selected = listQuery.data?.find((destination) => destination.id === selectedId);
  const listPath = storageSettingsPath(organizationSlug);

  function closeCreate() {
    setIsCreateOpen(false);
    if (requestedProvider !== null) {
      // Otherwise a reload opens the form again.
      router.replace(listPath);
    }
  }

  return (
    <SettingsPageBody width="wide" data-testid="page-storage-settings">
      <Rows spacing="4u">
        <Box tagName="nav" aria-label={intl.formatMessage(messages.breadcrumbLabel)}>
          <List ordered direction="row" spacing="1u" size="small" tone="subtle">
            <Box tagName="li">
              <Link
                className="underline-offset-4 hover:text-foreground hover:underline"
                href={`/org/${organizationSlug}/settings/integrations`}
              >
                <FormattedMessage {...messages.integrations} />
              </Link>
            </Box>
            <Box tagName="li" aria-hidden>
              /
            </Box>
            <Box tagName="li">
              {selectedId ? (
                <Link
                  className="underline-offset-4 hover:text-foreground hover:underline"
                  href={listPath}
                >
                  <FormattedMessage {...messages.pageTitle} />
                </Link>
              ) : (
                <Text tagName="span" aria-current="page" tone="content" size="inherit">
                  <FormattedMessage {...messages.pageTitle} />
                </Text>
              )}
            </Box>
          </List>
        </Box>

        {listQuery.isPending ? (
          <Box display="grid" spacing="1.5u" aria-busy="true">
            <VisuallyHidden role="status">
              <FormattedMessage {...messages.loading} />
            </VisuallyHidden>
            <Skeleton height={9} width={64} />
            <Skeleton height={40} width="full" />
          </Box>
        ) : listQuery.isError ? (
          <>
            <PageHeader titleVisibility="visible" title={intl.formatMessage(messages.pageTitle)} />
            <LoadError
              title={<FormattedMessage {...messages.loadFailed} />}
              onRetry={() => void listQuery.refetch()}
            />
          </>
        ) : selected ? (
          <DestinationDetail
            key={selected.id}
            organizationSlug={organizationSlug}
            destination={selected}
            canManage={canManage}
            onChanged={invalidate}
            onRemoved={async () => {
              router.replace(listPath);
              // Shown in the list, which people come back to.
              removed.remove(selected, intl.formatMessage(doneMarkMessages.removed));
              await invalidate();
            }}
          />
        ) : selectedId ? (
          <Rows spacing="1.5u" alignX="start">
            <PageHeader
              titleVisibility="visible"
              title={intl.formatMessage(messages.notFoundTitle)}
            />
            <Button variant="outline" render={<Link href={listPath} />}>
              <FormattedMessage {...messages.backToList} />
            </Button>
          </Rows>
        ) : (
          <>
            <PageHeader
              titleVisibility="visible"
              title={intl.formatMessage(messages.pageTitle)}
              description={intl.formatMessage(messages.pageDescription)}
              actions={
                canManage ? (
                  <Button type="button" onClick={() => setIsCreateOpen(true)}>
                    <PlusIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.addButton} />
                  </Button>
                ) : null
              }
            />
            {canManage ? null : (
              <Alert announce="static" intent="info">
                <AlertDescription>
                  <FormattedMessage {...messages.selectOnly} />
                </AlertDescription>
              </Alert>
            )}
            <Box tagName="section" aria-label={intl.formatMessage(messages.sectionAriaLabel)}>
              {destinations.length === 0 ? (
                <Empty frame="dashed">
                  <EmptyHeader>
                    <EmptyTitle>
                      <FormattedMessage {...messages.emptyTitle} />
                    </EmptyTitle>
                    <EmptyDescription>
                      <FormattedMessage {...messages.emptyDescription} />
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <Box display="grid" spacing="1.5u">
                  <List variant="divided" frame="outline" itemHover>
                    {destinations.map((destination) => (
                      <DestinationRow
                        key={destination.id}
                        organizationSlug={organizationSlug}
                        destination={destination}
                        flash={done.markAt(destination.id) !== null}
                        isRemoved={removed.markAt(destination.id) !== null}
                        done={removed.markAt(destination.id) ?? done.markAt(destination.id)}
                      />
                    ))}
                  </List>
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages.verificationNote} />
                  </Text>
                </Box>
              )}
            </Box>
          </>
        )}
      </Rows>

      {isCreateOpen ? (
        <CdnDestinationFormSheet
          provider={requestedProvider === "compatible" ? "compatible" : "aws"}
          onClose={closeCreate}
          onSubmit={async (input) => {
            const created = await client.settings.createCdnDestination(organizationSlug, input);
            closeCreate();
            await invalidate();
            done.show(intl.formatMessage(doneMarkMessages.added), created.id);
          }}
        />
      ) : null}
    </SettingsPageBody>
  );
}

function DestinationRow({
  flash,
  organizationSlug,
  destination,
  isRemoved,
  done,
}: {
  organizationSlug: string;
  destination: CdnDestination;
  /** It was just removed, so it no longer opens. */
  isRemoved: boolean;
  /** It was just added. */
  flash: boolean;
  done: ReactNode;
}) {
  return (
    <ListItem flash={flash}>
      <Row spacing="1.5u" alignY="center">
        <Box display="grid" minWidth="0" flexSize="grow" spacing="0.5u">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            {isRemoved ? (
              <Text tagName="span" size="small" weight="medium" breakBehavior="word">
                {destination.name}
              </Text>
            ) : (
              <Link
                className="text-sm font-medium break-words outline-none after:absolute after:inset-0 focus-visible:after:ring-[3px] focus-visible:after:ring-inset focus-visible:after:ring-ring/50"
                href={storageSettingsPath(organizationSlug, { destination: destination.id })}
              >
                {destination.name}
              </Link>
            )}
            {done}
          </Row>
          <Text size="xsmall" tone="subtle" breakBehavior="word">
            <FormattedMessage {...providerMessage(destination)} /> · {destination.bucket} ·{" "}
            {destination.region}
          </Text>
          <code className="truncate font-mono text-xs">{destination.publicBaseUrl}</code>
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <DestinationStatus destination={destination} />
            <DestinationUsageBadges destination={destination} />
          </Row>
        </Box>
        {isRemoved ? null : (
          <CaretRightIcon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
          />
        )}
      </Row>
    </ListItem>
  );
}

function DestinationStatus({ destination }: { destination: CdnDestination }) {
  const intl = useIntl();
  const status = STATUSES[destination.validationStatus];
  return (
    <>
      <StatusBadge status={status?.kind ?? "queued"}>
        <FormattedMessage {...(status?.label ?? messages.statusUnvalidated)} />
      </StatusBadge>
      {destination.lastValidatedAt ? (
        <Text tagName="span" size="xsmall" tone="subtle">
          <FormattedMessage
            {...messages.lastChecked}
            values={{
              date: intl.formatDate(destination.lastValidatedAt, {
                dateStyle: "medium",
                timeStyle: "short",
              }),
            }}
          />
        </Text>
      ) : null}
    </>
  );
}

function DestinationDetail({
  organizationSlug,
  destination,
  canManage,
  onChanged,
  onRemoved,
}: {
  organizationSlug: string;
  destination: CdnDestination;
  canManage: boolean;
  onChanged: () => Promise<void>;
  onRemoved: () => Promise<void>;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [open, setOpen] = useState<"edit" | "test" | "replace" | "remove" | null>(null);
  const close = () => setOpen(null);
  const done = useDoneMark();
  const isInUse = (destination.activeDistributionCount ?? 0) > 0;

  return (
    <Box display="grid" spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={destination.name}
        badge={
          <>
            <DestinationStatus destination={destination} />
            {done.markAt()}
          </>
        }
        actions={
          canManage ? (
            <>
              <Button type="button" variant="outline" onClick={() => setOpen("test")}>
                <FormattedMessage {...messages.testConnection} />
              </Button>
              <Button type="button" onClick={() => setOpen("edit")}>
                <PencilSimpleIcon data-icon="inline-start" />
                <FormattedMessage {...messages.editDestination} />
              </Button>
            </>
          ) : null
        }
      />

      {destination.validationStatus === "invalid" ? (
        <Alert announce="static" intent="warning">
          <AlertDescription>
            {intl.formatMessage(probeReasonMessage(destination.validationMessage))}
          </AlertDescription>
        </Alert>
      ) : null}

      <DescriptionList frame="outline">
        <DetailRow label={messages.detailBucket}>
          <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
            {destination.bucket}
          </Text>
        </DetailRow>
        <DetailRow label={messages.detailProvider}>
          <FormattedMessage {...providerMessage(destination)} /> · {destination.region}
        </DetailRow>
        {destination.endpoint ? (
          <DetailRow label={messages.detailEndpoint}>
            <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
              {destination.endpoint}
            </Text>
          </DetailRow>
        ) : null}
        {destination.usePathStyle ? (
          <DetailRow label={formMessages.advanced}>
            <FormattedMessage {...messages.pathStyle} />
          </DetailRow>
        ) : null}
        <DetailRow label={messages.detailPublicBaseUrl}>
          <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
            {destination.publicBaseUrl}
          </Text>
        </DetailRow>
        <DetailRow label={messages.detailCredentials}>
          <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            <Text tagName="span" font="mono" size="inherit">
              {destination.maskedSecretSuffix}
            </Text>
            {canManage ? (
              <Button type="button" size="sm" variant="outline" onClick={() => setOpen("replace")}>
                <FormattedMessage {...formMessages.replaceCredentials} />
              </Button>
            ) : null}
            {done.markAt("credentials")}
          </Row>
        </DetailRow>
      </DescriptionList>

      <Box
        tagName="section"
        display="grid"
        spacing="1.5u"
        aria-label={intl.formatMessage(messages.usedByHeading)}
      >
        <Title tagName="h2" typographyRole="card-title">
          <FormattedMessage {...messages.usedByHeading} />
        </Title>
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          <DestinationUsageBadges destination={destination} />
        </Row>
        {/* The server lists the distributions only for members who can change destinations. */}
        {canManage ? (
          <CdnDestinationUsageOverview
            organizationSlug={organizationSlug}
            destination={destination}
          />
        ) : null}
      </Box>

      {canManage ? (
        <Button
          type="button"
          width="content"
          variant={isInUse ? "outline" : "destructive"}
          onClick={() => setOpen("remove")}
        >
          {isInUse ? null : <TrashIcon data-icon="inline-start" />}
          <FormattedMessage {...(isInUse ? messages.viewUsage : messages.removeDestination)} />
        </Button>
      ) : null}

      {open === "edit" ? (
        <CdnDestinationFormSheet
          destination={destination}
          onClose={close}
          renderImpact={(change) => (
            <CdnDestinationEditImpact
              organizationSlug={organizationSlug}
              destination={destination}
              change={change}
            />
          )}
          onSubmit={async (input) => {
            await client.settings.updateCdnDestination(organizationSlug, destination.id, input);
            close();
            await onChanged();
            done.show(intl.formatMessage(doneMarkMessages.saved));
          }}
        />
      ) : null}
      {open === "test" ? (
        <TestConnectionDialog
          organizationSlug={organizationSlug}
          destination={destination}
          onClose={close}
          onTested={onChanged}
        />
      ) : null}
      {open === "replace" ? (
        <ReplaceCredentialsDialog
          organizationSlug={organizationSlug}
          destination={destination}
          onClose={close}
          onReplaced={async () => {
            close();
            await onChanged();
            done.show(intl.formatMessage(doneMarkMessages.saved), "credentials");
          }}
        />
      ) : null}
      {open === "remove" ? (
        <RemoveCdnDestinationDialog
          organizationSlug={organizationSlug}
          destination={destination}
          onClose={close}
          onRemoved={onRemoved}
        />
      ) : null}
    </Box>
  );
}

function DetailRow({ label, children }: { label: MessageDescriptor; children: ReactNode }) {
  return <DescriptionItem label={<FormattedMessage {...label} />}>{children}</DescriptionItem>;
}

function DestinationUsageBadges({ destination }: { destination: CdnDestination }) {
  const active = destination.activeDistributionCount ?? 0;
  const revoked = destination.revokedDistributionCount ?? 0;
  if (active === 0 && revoked === 0) {
    return (
      <Badge variant="outline">
        <FormattedMessage {...messages.notUsed} />
      </Badge>
    );
  }
  return (
    <>
      {active > 0 ? (
        <Badge variant="secondary">
          <FormattedMessage {...messages.usedByActive} values={{ count: active }} />
        </Badge>
      ) : null}
      {revoked > 0 ? (
        <Badge variant="outline">
          <FormattedMessage {...messages.usedByRevoked} values={{ count: revoked }} />
        </Badge>
      ) : null}
    </>
  );
}
