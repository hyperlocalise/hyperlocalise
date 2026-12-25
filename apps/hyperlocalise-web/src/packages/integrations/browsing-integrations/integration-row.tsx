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
import {
  ArrowRightIcon,
  ArrowSquareOutIcon,
  CaretDownIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LockedIcon, LockedLabel, LockedNote } from "@/components/ui/locked";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyMuted } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { cn } from "@/lib/primitives/cn";

import {
  ConnectionState,
  needsReconnecting,
  type AccountSyncs,
  type ConnectionStateName,
} from "./connection-state";
import { integrationRowMessages } from "./integration-row.messages";

export type IntegrationRowAction = "connect" | "manage" | "coming-soon" | "view-only" | "open";

type IntegrationRowProps = {
  name: string;
  description: string;
  icon?: ReactNode;
  iconMuted?: boolean;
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

export function IntegrationRowFrame({
  open,
  onOpenChange,
  highlighted,
  icon,
  iconMuted = false,
  name,
  description,
  nameExtra,
  state,
  syncs,
  action,
  showPanel,
  loadFailed = false,
  failure,
  done,
  children,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  highlighted: boolean;
  icon?: ReactNode;
  iconMuted?: boolean;
  name: string;
  description: string;
  nameExtra?: ReactNode;
  /** How the account is doing. Nothing for a service that nobody connected. */
  state?: ConnectionStateName | null;
  /** How the syncs that use the account are doing. */
  syncs?: AccountSyncs | null;
  action: ReactNode;
  showPanel: boolean;
  /** The description says that the connection did not load. */
  loadFailed?: boolean;
  /** The `notice` of `useFailureNotice`. Shown under the panel's buttons, or under a closed row. */
  failure?: ReactNode;
  /** The `markAt()` of `useDoneMark`, for what changes the whole row, such as Disconnected. */
  done?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <Rows spacing="1u" data-testid="integration-row">
        <Item variant={highlighted ? "muted" : "outline"}>
          <ItemMedia variant="image">
            <Box
              display="flex"
              alignItems="center"
              justifyContent="center"
              width="full"
              height="full"
              background={iconMuted ? "muted" : "canvas"}
            >
              {icon}
            </Box>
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
            <ItemDescription>
              {loadFailed ? (
                <Text tagName="span" size="inherit" tone="critical">
                  <WarningCircleIcon className="me-1 inline size-4 align-text-bottom" aria-hidden />
                  {description}
                </Text>
              ) : (
                description
              )}
            </ItemDescription>
          </ItemContent>
          {state ? (
            <ItemStatus>
              <ConnectionState state={state} syncs={syncs} />
            </ItemStatus>
          ) : null}
          <ItemActions>{action}</ItemActions>
        </Item>

        {showPanel ? (
          <CollapsibleContent>
            <Box background="muted" border="standard" borderRadius="large" padding="2u">
              <Rows spacing="2u">
                {children}
                {failure}
              </Rows>
            </Box>
          </CollapsibleContent>
        ) : null}
        {showPanel && open ? null : failure}
      </Rows>
    </Collapsible>
  );
}

export function IntegrationRow({
  name,
  description,
  icon,
  iconMuted = false,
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
      highlighted={expanded}
      icon={icon}
      iconMuted={iconMuted || (action !== "manage" && !state)}
      name={name}
      description={description}
      loadFailed={loadFailed}
      failure={failure}
      done={done}
      state={isLoading || loadFailed ? null : state}
      syncs={syncs}
      showPanel={showPanel}
      action={
        isLoading && (action === "connect" || action === "manage") ? (
          <Skeleton height={8} width={23} aria-hidden />
        ) : action === "coming-soon" ? (
          <Button type="button" variant="outline" size="sm" disabled>
            <FormattedMessage {...integrationRowMessages.comingSoon} />
          </Button>
        ) : action === "open" && openLink ? (
          <Button variant="outline" size="sm" render={openLink}>
            <FormattedMessage {...integrationRowMessages.open} />
            <ArrowRightIcon className="size-3.5 rtl:-scale-x-100" />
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
            variant={isBroken ? "outline" : "default"}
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
          <CollapsibleTrigger
            render={
              <Button type="button" variant="outline" size="sm">
                <FormattedMessage
                  {...(isBroken ? integrationRowMessages.reconnect : integrationRowMessages.manage)}
                />
                <CaretDownIcon
                  className={cn("size-3.5 transition-transform", expanded && "rotate-180")}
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
      highlighted={expanded}
      icon={icon}
      iconMuted={!isConnected && !state}
      name={name}
      description={description}
      loadFailed={loadFailed}
      failure={failure}
      done={done}
      state={isLoading || loadFailed ? null : state}
      syncs={syncs}
      showPanel={showPanel}
      action={
        isLoading && showPanel ? (
          <Skeleton height={8} width={23} aria-hidden />
        ) : showPanel ? (
          <CollapsibleTrigger
            render={
              <Button
                type="button"
                variant={userIsAdmin && !isConnected && !isBroken ? "default" : "outline"}
                size="sm"
              >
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
                <CaretDownIcon
                  className={cn("size-3.5 transition-transform", expanded && "rotate-180")}
                />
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

export function IntegrationCategoryLabel({ children }: { children: ReactNode }) {
  return (
    <Title tagName="h2" typographyRole="section-title">
      {children}
    </Title>
  );
}

export function IntegrationCategoryCard({ children }: { children: ReactNode }) {
  return (
    <Box border="standard" borderRadius="standard" background="surface">
      {children}
    </Box>
  );
}
