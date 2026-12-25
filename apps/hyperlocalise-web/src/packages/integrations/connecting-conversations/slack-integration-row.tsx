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

import { useEffect, useEffectEvent, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";

import { getSlackAgentViewModel, type SlackAgentState } from "./slack-agent-view-model";
import { slackIntegrationRowMessages } from "./slack-integration-row.messages";

/** Our agent in the workspace's Slack: connecting it, and turning it on and off. */
export function SlackIntegrationRow({
  logo,
  slackAgent,
  isLoading,
  isError,
  canManage,
  justConnected,
  expanded,
  onExpandedChange,
  onConnect,
  onEnabledChange,
}: {
  logo: ReactNode;
  slackAgent: SlackAgentState | undefined;
  isLoading: boolean;
  isError: boolean;
  canManage: boolean;
  /** Set when people have just come back from connecting it at Slack. */
  justConnected: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** Leaves for Slack. Rejects with the reason. */
  onConnect: () => Promise<void>;
  /** Rejects with the reason. */
  onEnabledChange: (enabled: boolean) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const viewModel = getSlackAgentViewModel(slackAgent, intl);

  const showConnected = useEffectEvent(() =>
    done.show(intl.formatMessage(doneMarkMessages.connected)),
  );
  useEffect(() => {
    if (justConnected) showConnected();
  }, [justConnected]);

  const connect = useAction({
    onStart: failure.clear,
    run: () => onConnect(),
    onFail: (_input: void) =>
      failure.show(intl.formatMessage(slackIntegrationRowMessages.installUrlFailedToast)),
  });
  const changeEnabled = useAction({
    onStart: failure.clear,
    run: onEnabledChange,
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved), "switch"),
    onFail: (_enabled, error) =>
      failure.show(intl.formatMessage(slackIntegrationRowMessages.updateFailed), error),
  });

  const action = !canManage ? "view-only" : viewModel.connected ? "manage" : "connect";

  return (
    <IntegrationRow
      name={intl.formatMessage(slackIntegrationRowMessages.name)}
      description={
        isError
          ? intl.formatMessage(slackIntegrationRowMessages.loadErrorDescription)
          : viewModel.connected
            ? viewModel.statusDescription
            : intl.formatMessage(slackIntegrationRowMessages.disconnectedDescription)
      }
      icon={logo}
      iconMuted={!viewModel.enabled}
      state={viewModel.connected ? (viewModel.enabled ? "connected" : "off") : null}
      action={action}
      loadFailed={isError}
      failure={failure.notice}
      done={done.markAt()}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      onConnect={() => connect.start()}
      isConnecting={connect.isPending}
      isLoading={isLoading}
    >
      {isLoading ? (
        <Skeleton shape="control" height={16} />
      ) : (
        <Rows spacing="2u">
          <Box padding="1.5u" background="canvas" border="standard" borderRadius="standard">
            <Columns spacing="1.5u" alignY="center" collapseBelow="small">
              <Column width="fluid">
                <Rows spacing="0.5u">
                  <TypographyP size="small" weight="medium" tone="content">
                    {isError
                      ? intl.formatMessage(slackIntegrationRowMessages.settingsUnavailable)
                      : viewModel.statusTitle}
                  </TypographyP>
                  {slackAgent?.teamId ? (
                    <TypographyP size="xsmall" tone="subtle">
                      {intl.formatMessage(slackIntegrationRowMessages.workspaceId, {
                        teamId: slackAgent.teamId,
                      })}
                    </TypographyP>
                  ) : null}
                </Rows>
              </Column>
              <Column width="content">
                <Row spacing="1u" alignY="center" width="auto">
                  {done.markAt("switch")}
                  <Switch
                    checked={viewModel.enabled}
                    onCheckedChange={changeEnabled.start}
                    aria-label={intl.formatMessage(
                      slackIntegrationRowMessages.enableSlackAgentAriaLabel,
                    )}
                    disabled={
                      viewModel.toggleDisabled ||
                      isError ||
                      changeEnabled.isPending ||
                      connect.isPending ||
                      !canManage
                    }
                  />
                </Row>
              </Column>
            </Columns>
          </Box>
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Button
              size="sm"
              onClick={() => connect.start()}
              pending={connect.isPending}
              pendingLabel={intl.formatMessage(slackIntegrationRowMessages.openingSlack)}
            >
              {viewModel.primaryActionLabel}
            </Button>
            {viewModel.connected ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => changeEnabled.start(false)}
                pending={changeEnabled.isPending}
                pendingLabel={intl.formatMessage(slackIntegrationRowMessages.updating)}
                disabled={!viewModel.enabled}
              >
                {intl.formatMessage(slackIntegrationRowMessages.disable)}
              </Button>
            ) : null}
          </Row>
        </Rows>
      )}
    </IntegrationRow>
  );
}
