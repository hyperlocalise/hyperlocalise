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
"use client";

import type { ReactElement, ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowSquareOutIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { ForwardIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemStatus,
  ItemTitle,
} from "@/components/ui/item";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LockedIcon, LockedLabel, LockedNote } from "@/components/ui/locked";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyMuted } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import {
  ConnectionState,
  needsReconnecting,
  type AccountSyncs,
  type ConnectionStateName,
} from "./connection-state";
import { integrationRowMessages } from "./integration-row.messages";
import { useIntegrationPlace } from "./placing-integrations/integrations-list";

export type IntegrationRowAction = "connect" | "manage" | "coming-soon" | "view-only" | "open";

type IntegrationRowProps = {
  name: string;
  description: string;
  icon?: ReactNode;
  action: IntegrationRowAction;
  /** How the account is doing. Left out, a row to manage is connected and any other has no state. */
  state?: ConnectionStateName | null;
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  /** Where Open goes. */
  openLink?: ReactElement;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onConnect?: () => void;
  isConnecting?: boolean;
  isLoading?: boolean;
  loadFailed?: boolean;
  failure?: ReactNode;
  /** The `markAt()` of `useDoneMark`, for what changes the whole row, such as Disconnected. */
  done?: ReactNode;
  children?: ReactNode;
};

/**
 * A product and what people can do with it. Its settings open in a sheet, so the list stays where
 * it is. On the Integrations page the row shows under "In use" once it is connected.
 */
export function IntegrationRowFrame({
  open,
  onOpenChange,
  icon,
  name,
  description,
  nameExtra,
  state = null,
  syncs,
  action,
  showPanel,
  isLoading = false,
  comingSoon = false,
  loadFailed = false,
  failure,
  done,
  children,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  icon?: ReactNode;
  name: string;
  description: string;
  nameExtra?: ReactNode;
  /** How the account is doing. Nothing for a service that nobody connected. */
  state?: ConnectionStateName | null;
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  action: ReactNode;
  showPanel: boolean;
  /** Nobody knows yet if it is connected. */
  isLoading?: boolean;
  comingSoon?: boolean;
  /** The description says that the connection did not load. */
  loadFailed?: boolean;
  /** The `notice` of `useFailureNotice`. Shown under the panel's buttons, or under a closed row. */
  failure?: ReactNode;
  /** The `markAt()` of `useDoneMark`, for what changes the whole row, such as Disconnected. */
  done?: ReactNode;
  children?: ReactNode;
}) {
  const needsAttention =
    needsReconnecting(state) || Boolean(syncs && syncs.stopped + syncs.needLook > 0);
  const isOpen = showPanel && open;
  const { place, slot } = useIntegrationPlace({
    name,
    description,
    state,
    needsAttention,
    isLoading,
    comingSoon,
    isOpen,
  });
  const stateLabel = state ? <ConnectionState state={state} syncs={syncs} /> : null;
  const rowDescription = loadFailed ? (
    <Text tagName="span" size="inherit" tone="critical">
      <WarningCircleIcon className="me-1 inline size-4 align-text-bottom" aria-hidden />
      {description}
    </Text>
  ) : (
    description
  );
  const isWide = place === "alone" || place === "in-use";

  const row = (
    <Box role="group" aria-label={name} data-testid="integration-row">
      {isWide ? (
        <Item variant={place === "alone" ? "outline" : "default"}>
          <ItemMedia>
            <IconTile tone="outline" size="lg">
              {icon}
            </IconTile>
          </ItemMedia>
          <ItemContent>
            {/* On a phone the mark goes under a longer name instead of squeezing it. */}
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <ItemTitle>
                {name}
                {nameExtra}
              </ItemTitle>
              {done}
            </Row>
            <ItemDescription size="xsmall">{rowDescription}</ItemDescription>
          </ItemContent>
          {stateLabel ? <ItemStatus>{stateLabel}</ItemStatus> : null}
          <ItemActions>{action}</ItemActions>
        </Item>
      ) : (
        <Box border="top" paddingY="1.5u">
          <Row spacing="1.5u" alignY="start">
            <IconTile tone="outline" size="lg">
              {icon}
            </IconTile>
            <Column width="fluid">
              <Rows spacing="0.25u">
                <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                  <Text tagName="span" size="small" weight="medium">
                    {name}
                  </Text>
                  {nameExtra}
                  {done}
                </Row>
                <Text size="xsmall" tone="subtle" wrapStyle="pretty">
                  {rowDescription}
                </Text>
              </Rows>
            </Column>
            {comingSoon ? null : action}
          </Row>
        </Box>
      )}
      {isOpen || !failure ? null : (
        <Box paddingX={isWide ? "1.5u" : "0"} paddingBottom="1.5u">
          {failure}
        </Box>
      )}
    </Box>
  );

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      {place === "category" || place === "alone" ? row : slot ? createPortal(row, slot) : null}
      {showPanel ? (
        <SheetContent size="2xl" data-testid="integration-settings">
          <SheetHeader>
            <Row spacing="1.5u" alignY="start">
              <IconTile tone="outline" size="lg">
                {icon}
              </IconTile>
              <Column width="fluid">
                {/* On a phone the state goes under the description. */}
                <Row spacing="1.5u" wrap="wrap" constrainChildren={false}>
                  <Column width="fluid" minWidth="14rem">
                    <Rows spacing="0.5u">
                      <SheetTitle>{name}</SheetTitle>
                      <SheetDescription>{rowDescription}</SheetDescription>
                    </Rows>
                  </Column>
                  {stateLabel}
                </Row>
              </Column>
            </Row>
          </SheetHeader>
          <SheetBody>
            <Rows spacing="3u">
              {children}
              {failure}
            </Rows>
          </SheetBody>
        </SheetContent>
      ) : null}
    </Sheet>
  );
}

export function IntegrationRow({
  name,
  description,
  icon,
  action,
  state = action === "manage" ? "connected" : null,
  syncs,
  openLink,
  expanded = false,
  onExpandedChange,
  onConnect,
  isConnecting = false,
  isLoading = false,
  loadFailed,
  failure,
  done,
  children,
}: IntegrationRowProps) {
  const showPanel = Boolean(action === "manage" && children);
  const isBroken = needsReconnecting(state);

  return (
    <IntegrationRowFrame
      open={expanded}
      onOpenChange={onExpandedChange}
      icon={icon}
      name={name}
      description={description}
      loadFailed={loadFailed}
      failure={failure}
      done={done}
      state={isLoading || loadFailed ? null : state}
      syncs={syncs}
      showPanel={showPanel}
      isLoading={isLoading}
      comingSoon={action === "coming-soon"}
      action={
        isLoading && (action === "connect" || action === "manage") ? (
          <Skeleton height={8} width={23} aria-hidden />
        ) : action === "coming-soon" ? (
          <TypographyMuted>
            <FormattedMessage {...integrationRowMessages.comingSoon} />
          </TypographyMuted>
        ) : action === "open" && openLink ? (
          <Button variant="outline" size="sm" render={openLink}>
            <FormattedMessage {...integrationRowMessages.open} />
            <ForwardIcon className="size-3.5" />
          </Button>
        ) : action === "view-only" && state && !isBroken ? (
          <LockedLabel kind="viewOnly">
            <FormattedMessage {...integrationRowMessages.viewOnly} />
          </LockedLabel>
        ) : action === "view-only" ? (
          <TypographyMuted>
            <FormattedMessage
              {...(isBroken
                ? integrationRowMessages.askAdminToReconnect
                : integrationRowMessages.adminsCanConnect)}
            />
          </TypographyMuted>
        ) : action === "connect" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onConnect}
            pending={isConnecting}
            pendingLabel={<FormattedMessage {...integrationRowMessages.connecting} />}
          >
            <FormattedMessage
              {...(isBroken ? integrationRowMessages.reconnect : integrationRowMessages.connect)}
            />
            <ArrowSquareOutIcon className="size-3.5" />
          </Button>
        ) : showPanel ? (
          <SheetTrigger
            render={
              <Button type="button" variant="outline" size="sm">
                <FormattedMessage
                  {...(isBroken ? integrationRowMessages.reconnect : integrationRowMessages.manage)}
                />
              </Button>
            }
          />
        ) : null
      }
    >
      {children}
    </IntegrationRowFrame>
  );
}

type CollapsibleIntegrationRowProps = {
  name: string;
  description: string;
  icon: ReactNode;
  isConnected: boolean;
  /** How the account is doing. Left out, a connected row says Connected. */
  state?: ConnectionStateName | null;
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  userIsAdmin: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  isLoading?: boolean;
  loadFailed?: boolean;
  failure?: ReactNode;
  /** The `markAt()` of `useDoneMark`, for what changes the whole row, such as Disconnected. */
  done?: ReactNode;
  children?: ReactNode;
};

export function CollapsibleIntegrationRow({
  name,
  description,
  icon,
  isConnected,
  state = isConnected ? "connected" : null,
  syncs,
  userIsAdmin,
  expanded,
  onExpandedChange,
  isLoading = false,
  loadFailed,
  failure,
  done,
  children,
}: CollapsibleIntegrationRowProps) {
  const showPanel = userIsAdmin || isConnected;
  const isBroken = needsReconnecting(state);

  return (
    <IntegrationRowFrame
      open={showPanel && expanded}
      onOpenChange={onExpandedChange}
      icon={icon}
      name={name}
      description={description}
      loadFailed={loadFailed}
      failure={failure}
      done={done}
      state={isLoading || loadFailed ? null : state}
      syncs={syncs}
      showPanel={showPanel}
      isLoading={isLoading}
      action={
        isLoading && showPanel ? (
          <Skeleton height={8} width={23} aria-hidden />
        ) : showPanel ? (
          <SheetTrigger
            render={
              <Button type="button" variant="outline" size="sm">
                {userIsAdmin ? (
                  isBroken ? (
                    <FormattedMessage {...integrationRowMessages.reconnect} />
                  ) : isConnected ? (
                    <FormattedMessage {...integrationRowMessages.manage} />
                  ) : (
                    <FormattedMessage {...integrationRowMessages.connect} />
                  )
                ) : (
                  <>
                    <LockedIcon kind="viewOnly" size="sm" />
                    <FormattedMessage {...integrationRowMessages.viewOnly} />
                  </>
                )}
              </Button>
            }
          />
        ) : (
          <TypographyMuted>
            <FormattedMessage
              {...(isBroken
                ? integrationRowMessages.askAdminToReconnect
                : integrationRowMessages.adminsCanConnect)}
            />
          </TypographyMuted>
        )
      }
    >
      {userIsAdmin ? null : (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...integrationRowMessages.askToChange} />
        </LockedNote>
      )}
      <ViewOnlyFields when={!userIsAdmin}>{children}</ViewOnlyFields>
    </IntegrationRowFrame>
  );
}
