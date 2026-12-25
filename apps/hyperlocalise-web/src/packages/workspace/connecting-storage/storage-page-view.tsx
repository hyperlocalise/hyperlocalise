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
import { useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { CaretRightIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";

import type { StorageProvider } from "./destination-form";
import { DestinationFormSheet } from "./destination-form-sheet";
import type { DestinationChange, DestinationInput, StorageDestination } from "./destinations";
import { cdnDestinationsPageContentMessages as messages } from "./destinations.messages";
import {
  DestinationStatus,
  DestinationUsageBadges,
  providerMessage,
} from "./viewing-destinations/destination-badges";
import { DestinationDetails } from "./viewing-destinations/destination-details";
import type { LoadedUsage, RenderDistributionLink } from "./viewing-destinations/destination-usage";

type RenderLink = (props: ComponentProps<"a">) => ReactElement;
type RenderDestinationLink = (destinationId: string, props: ComponentProps<"a">) => ReactElement;

const CRUMB = "underline-offset-4 hover:text-foreground hover:underline";
const NO_DESTINATIONS: StorageDestination[] = [];
const destinationKey = (destination: StorageDestination) => destination.id;

/** The workspace's shared S3 destinations: the list, or the one that is selected. */
export function StoragePageView({
  destinations: loaded,
  isPending,
  isError,
  selectedId,
  canManage,
  addProvider,
  usage,
  renderIntegrationsLink,
  renderListLink,
  renderDestinationLink,
  renderDistributionLink,
  onRetry,
  onReload,
  onAdd,
  onAddClosed,
  onUpdate,
  onTest,
  onRemove,
  onShowList,
}: {
  destinations: readonly StorageDestination[] | undefined;
  isPending: boolean;
  isError: boolean;
  /** Null shows the list. */
  selectedId: string | null;
  /** Others can only select destinations. */
  canManage: boolean;
  /** Opens the form at once, for this provider. */
  addProvider: StorageProvider | null;
  /** What uses the selected destination. */
  usage: LoadedUsage;
  renderIntegrationsLink: RenderLink;
  renderListLink: RenderLink;
  renderDestinationLink: RenderDestinationLink;
  renderDistributionLink: RenderDistributionLink;
  onRetry: () => void;
  /** Loads the list again after a change. */
  onReload: () => Promise<void>;
  /** This and the next three reject with a `DestinationError` that says why. */
  onAdd: (input: DestinationInput) => Promise<{ id: string }>;
  onAddClosed: () => void;
  onUpdate: (destinationId: string, change: DestinationChange) => Promise<void>;
  onTest: (destinationId: string) => Promise<void>;
  onRemove: (destinationId: string) => Promise<void>;
  /** Leaves the destination that was just removed. */
  onShowList: () => void;
}) {
  const intl = useIntl();
  const [isCreateOpen, setIsCreateOpen] = useState(canManage && addProvider !== null);
  const done = useDoneMark();
  const removed = useRemovedRow(loaded ?? NO_DESTINATIONS, destinationKey);
  const destinations = removed.rows;
  const selected = loaded?.find((destination) => destination.id === selectedId);

  function closeCreate() {
    setIsCreateOpen(false);
    onAddClosed();
  }

  return (
    <SettingsPageBody width="wide" data-testid="page-storage-settings">
      <Rows spacing="4u">
        <Box tagName="nav" aria-label={intl.formatMessage(messages.breadcrumbLabel)}>
          <List ordered direction="row" spacing="1u" size="small" tone="subtle">
            <Box tagName="li">
              {renderIntegrationsLink({
                className: CRUMB,
                children: <FormattedMessage {...messages.integrations} />,
              })}
            </Box>
            <Box tagName="li" aria-hidden>
              /
            </Box>
            <Box tagName="li">
              {selectedId ? (
                renderListLink({
                  className: CRUMB,
                  children: <FormattedMessage {...messages.pageTitle} />,
                })
              ) : (
                <Text tagName="span" aria-current="page" tone="content" size="inherit">
                  <FormattedMessage {...messages.pageTitle} />
                </Text>
              )}
            </Box>
          </List>
        </Box>

        {isPending ? (
          <Box display="grid" spacing="1.5u" aria-busy="true">
            <VisuallyHidden role="status">
              <FormattedMessage {...messages.loading} />
            </VisuallyHidden>
            <Skeleton height={9} width={64} />
            <Skeleton height={40} width="full" />
          </Box>
        ) : isError ? (
          <>
            <PageHeader titleVisibility="visible" title={intl.formatMessage(messages.pageTitle)} />
            <LoadError title={<FormattedMessage {...messages.loadFailed} />} onRetry={onRetry} />
          </>
        ) : selected ? (
          <DestinationDetails
            key={selected.id}
            destination={selected}
            canManage={canManage}
            usage={usage}
            renderDistributionLink={renderDistributionLink}
            onReload={onReload}
            onUpdate={(change) => onUpdate(selected.id, change)}
            onTest={() => onTest(selected.id)}
            onRemove={async () => {
              await onRemove(selected.id);
              onShowList();
              // Shown in the list, which people come back to.
              removed.remove(selected, intl.formatMessage(doneMarkMessages.removed));
              await onReload();
            }}
          />
        ) : selectedId ? (
          <Rows spacing="1.5u" alignX="start">
            <PageHeader
              titleVisibility="visible"
              title={intl.formatMessage(messages.notFoundTitle)}
            />
            <Button variant="outline" render={renderListLink({})}>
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
                        destination={destination}
                        renderDestinationLink={renderDestinationLink}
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
        <DestinationFormSheet
          provider={addProvider ?? "aws"}
          onClose={closeCreate}
          onSubmit={async (input) => {
            const created = await onAdd(input);
            closeCreate();
            await onReload();
            done.show(intl.formatMessage(doneMarkMessages.added), created.id);
          }}
        />
      ) : null}
    </SettingsPageBody>
  );
}

function DestinationRow({
  flash,
  destination,
  isRemoved,
  done,
  renderDestinationLink,
}: {
  destination: StorageDestination;
  /** It was just removed, so it no longer opens. */
  isRemoved: boolean;
  /** It was just added. */
  flash: boolean;
  done: ReactNode;
  renderDestinationLink: RenderDestinationLink;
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
              renderDestinationLink(destination.id, {
                className:
                  "text-sm font-medium break-words outline-none after:absolute after:inset-0 focus-visible:after:ring-[3px] focus-visible:after:ring-inset focus-visible:after:ring-ring/50",
                children: destination.name,
              })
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
