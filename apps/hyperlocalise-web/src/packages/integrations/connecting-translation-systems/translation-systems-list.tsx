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

import { useState, type ReactElement, type ReactNode } from "react";
import { LinkBreakIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice } from "@/components/ui/failure-notice";
import { LockedLabel } from "@/components/ui/locked";
import { Row } from "@/components/ui/layout/row";
import { SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyMuted } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { IntegrationRowFrame } from "@/packages/integrations/browsing-integrations/integration-row";
import {
  needsReconnecting,
  type ConnectionStateName,
} from "@/packages/integrations/browsing-integrations/connection-state";
import { integrationRowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";

import {
  TmsProviderCredentialPanel,
  type OAuthScope,
  type TranslationSystemCredential,
  type TranslationSystemInput,
  type TranslationSystemKind,
} from "./tms-provider-credential-panel";
import { translationSystemsListMessages } from "./translation-systems-list.messages";

export type TranslationSystem = {
  name: string;
  detail: string;
  logo: ReactNode;
} & (
  | {
      /** Our own projects and files, which every workspace has. */
      kind: "native";
    }
  | {
      kind: TranslationSystemKind;
      comingSoon?: boolean;
      credential?: TranslationSystemCredential;
      oauthScopes?: readonly OAuthScope[];
      /** Where the system sends people back to after they signed in. */
      oauthRedirectUri: string;
    }
);

type ExternalSystem = Exclude<TranslationSystem, { kind: "native" }>;

const NO_KINDS: readonly TranslationSystemKind[] = [];

/** The translation management systems whose projects and jobs can show up here. */
export function TranslationSystemsList({
  systems,
  activeKind,
  canManage,
  isLoading,
  projectsLink,
  askLink,
  savedKinds = NO_KINDS,
  onSave,
  onDisconnect,
}: {
  systems: readonly TranslationSystem[];
  /** The one in use. All others but Crowdin wait until it is disconnected. */
  activeKind: TranslationSystemKind | null;
  canManage: boolean;
  isLoading: boolean;
  /** Where View projects goes. */
  projectsLink: ReactElement;
  /** Where Ask us goes, for a system by its name. Only when we connect the systems on request. */
  askLink?: (name: string) => ReactElement;
  /** Those still connected from before they were on request only. They can be disconnected. */
  savedKinds?: readonly TranslationSystemKind[];
  /** Rejects with the reason. */
  onSave: (kind: TranslationSystemKind, input: TranslationSystemInput) => Promise<void>;
  /** Rejects with the reason. */
  onDisconnect: (kind: TranslationSystemKind) => Promise<void>;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const [expandedKind, setExpandedKind] = useState<TranslationSystemKind | null>(null);
  const [asked, setAsked] = useState<ExternalSystem | null>(null);
  const disconnect = useAction({
    run: onDisconnect,
    onDone: (_result, kind) => {
      setAsked(null);
      setExpandedKind(null);
      done.show(intl.formatMessage(doneMarkMessages.disconnected), kind);
    },
  });
  const askedName = asked?.name ?? "";

  return (
    <>
      {systems.map((system) => (
        <TranslationSystemRow
          key={system.name}
          system={system}
          activeKind={activeKind}
          canManage={canManage}
          isLoading={isLoading}
          projectsLink={projectsLink}
          askLink={askLink}
          onDisconnectOff={
            askLink && canManage && system.kind !== "native" && savedKinds.includes(system.kind)
              ? () => setAsked(system)
              : undefined
          }
          done={done.markAt(system.kind)}
          expanded={system.kind !== "native" && expandedKind === system.kind}
          onExpandedChange={(expanded) => {
            if (system.kind !== "native") setExpandedKind(expanded ? system.kind : null);
          }}
        >
          {canManage && system.kind !== "native" && expandedKind === system.kind ? (
            <TmsProviderCredentialPanel
              providerKind={system.kind}
              providerName={system.name}
              credential={system.credential}
              oauthScopes={system.oauthScopes}
              oauthRedirectUri={system.oauthRedirectUri}
              isDisconnecting={disconnect.isPending}
              onSave={(input) => onSave(system.kind, input)}
              onDisconnect={() => setAsked(system)}
            />
          ) : null}
        </TranslationSystemRow>
      ))}
      <DeleteDialog
        open={asked !== null}
        onOpenChange={(open) => {
          if (open) return;
          setAsked(null);
          disconnect.clearError();
        }}
        title={intl.formatMessage(translationSystemsListMessages.disconnectTmsDialogTitle, {
          providerName:
            asked?.name ??
            intl.formatMessage(translationSystemsListMessages.disconnectTmsDialogTitleFallback),
        })}
        description={intl.formatMessage(
          translationSystemsListMessages.disconnectTmsDialogDescription,
          { providerName: askedName },
        )}
        warning={intl.formatMessage(translationSystemsListMessages.disconnectTmsDialogWarning)}
        confirmLabel={intl.formatMessage(translationSystemsListMessages.disconnectTmsConfirm, {
          providerName: askedName,
        })}
        icon={LinkBreakIcon}
        pending={disconnect.isPending}
        failure={
          disconnect.error ? (
            <FailureNotice
              title={intl.formatMessage(translationSystemsListMessages.disconnectTmsFailed, {
                providerName: askedName,
              })}
              reason={disconnect.error.message}
            />
          ) : null
        }
        onConfirm={() => {
          if (asked) disconnect.start(asked.kind);
        }}
      />
    </>
  );
}

/** Our own projects are included, so they have no state. */
function systemState(system: TranslationSystem): ConnectionStateName | null {
  if (system.kind === "native" || !system.credential) return null;
  if (system.credential.validationStatus !== "error") return "connected";
  return system.credential.authMode === "oauth" ? "sign-in-expired" : "key-refused";
}

function TranslationSystemRow({
  system,
  activeKind,
  canManage,
  isLoading,
  projectsLink,
  askLink,
  onDisconnectOff,
  expanded,
  onExpandedChange,
  done,
  children,
}: {
  system: TranslationSystem;
  activeKind: TranslationSystemKind | null;
  canManage: boolean;
  isLoading: boolean;
  projectsLink: ReactElement;
  askLink?: (name: string) => ReactElement;
  /** Disconnects a system that is still connected but on request only. */
  onDisconnectOff?: () => void;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  done: ReactNode;
  children: ReactNode;
}) {
  const intl = useIntl();
  const isIncluded = system.kind === "native";
  const isConnected = isIncluded || Boolean(system.credential);
  const state = isLoading ? null : onDisconnectOff ? "off" : systemState(system);
  const isBroken = needsReconnecting(state);
  const isComingSoon = !isIncluded && Boolean(system.comingSoon);
  const isBlockedByActiveProvider =
    !isComingSoon &&
    !isIncluded &&
    system.kind !== "crowdin" &&
    activeKind !== null &&
    activeKind !== system.kind &&
    !isConnected;
  const isOnRequest = Boolean(askLink) && !isIncluded && !isComingSoon;
  const showPanel = canManage && !isComingSoon && !isBlockedByActiveProvider && !isOnRequest;

  return (
    <IntegrationRowFrame
      open={showPanel && expanded}
      onOpenChange={onExpandedChange}
      icon={system.logo}
      name={system.name}
      description={system.detail}
      nameExtra={
        isIncluded ? (
          <Badge variant="outline">
            <FormattedMessage {...integrationRowMessages.included} />
          </Badge>
        ) : null
      }
      state={state}
      showPanel={showPanel}
      isLoading={isLoading && !isIncluded}
      comingSoon={isComingSoon}
      done={done}
      action={
        isLoading && !isIncluded && canManage ? (
          <Skeleton height={8} width={23} aria-hidden />
        ) : isIncluded ? (
          <Button type="button" variant="outline" size="sm" render={projectsLink}>
            {intl.formatMessage(translationSystemsListMessages.viewProjects)}
          </Button>
        ) : isComingSoon ? (
          <TypographyMuted>
            <FormattedMessage {...integrationRowMessages.comingSoon} />
          </TypographyMuted>
        ) : isOnRequest && canManage ? (
          <Row spacing="1u" width="auto" wrap="wrap" constrainChildren={false}>
            {onDisconnectOff ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={intl.formatMessage(
                  translationSystemsListMessages.disconnectTmsConfirm,
                  { providerName: system.name },
                )}
                onClick={onDisconnectOff}
              >
                <FormattedMessage {...translationSystemsListMessages.disconnect} />
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              aria-label={intl.formatMessage(translationSystemsListMessages.askUsAbout, {
                providerName: system.name,
              })}
              render={askLink?.(system.name)}
            >
              <FormattedMessage {...translationSystemsListMessages.askUs} />
            </Button>
          </Row>
        ) : isOnRequest ? (
          <TypographyMuted>
            <FormattedMessage {...translationSystemsListMessages.adminsCanAsk} />
          </TypographyMuted>
        ) : isBlockedByActiveProvider && canManage ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabledReason={intl.formatMessage(translationSystemsListMessages.disconnectTmsTooltip)}
          >
            <FormattedMessage {...integrationRowMessages.connect} />
          </Button>
        ) : canManage && showPanel ? (
          <SheetTrigger
            render={
              <Button type="button" variant="outline" size="sm">
                {isBroken ? (
                  <FormattedMessage {...integrationRowMessages.reconnect} />
                ) : isConnected ? (
                  <FormattedMessage {...integrationRowMessages.manage} />
                ) : (
                  <FormattedMessage {...integrationRowMessages.connect} />
                )}
              </Button>
            }
          />
        ) : isConnected && !isBroken ? (
          <LockedLabel kind="viewOnly">
            <FormattedMessage {...integrationRowMessages.viewOnly} />
          </LockedLabel>
        ) : isBroken ? (
          <TypographyMuted>
            <FormattedMessage {...integrationRowMessages.askAdminToReconnect} />
          </TypographyMuted>
        ) : (
          <TypographyMuted>
            <FormattedMessage {...integrationRowMessages.adminsCanConnect} />
          </TypographyMuted>
        )
      }
    >
      {children}
    </IntegrationRowFrame>
  );
}
