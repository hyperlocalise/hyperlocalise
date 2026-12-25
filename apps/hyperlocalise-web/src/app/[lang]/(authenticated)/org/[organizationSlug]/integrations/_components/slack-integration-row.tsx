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

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl, type IntlShape } from "react-intl";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { Button } from "@/components/ui/button";
import { type DoneMarkState, useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { type FailureNoticeState, useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TypographyP } from "@/components/ui/typography";
import { createApiClient } from "@/lib/api-client";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";

import { getSlackAgentViewModel } from "./slack-agent-view-model";
import { slackIntegrationRowMessages } from "./slack-integration-row.messages";

const api = createApiClient();

type SlackIntegrationRowProps = {
  organizationSlug: string;
  isLast?: boolean;
  userCanManage: boolean;
};

function useSlackAgentState(organizationSlug: string) {
  return useQuery({
    queryKey: ["slack-agent", organizationSlug],
    queryFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["agent-slack"].$get({
        param: { organizationSlug },
      });

      if (!res.ok) {
        throw new Error("Couldn't load Slack agent settings");
      }

      const data = await res.json();
      return data.slackAgent;
    },
  });
}

function useSlackInstallUrl(organizationSlug: string) {
  return useQuery({
    queryKey: ["slack-install-url", organizationSlug],
    queryFn: async () => {
      const res = await api.api.orgs[":organizationSlug"]["agent-slack"]["install-url"].$get({
        param: { organizationSlug },
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "install_url_failed" }));
        throw new Error("error" in error ? String(error.error) : "Couldn't get Slack install URL");
      }

      const data = await res.json();
      return data.url;
    },
    enabled: false,
  });
}

function useUpdateSlackAgentState(
  organizationSlug: string,
  intl: IntlShape,
  failure: FailureNoticeState,
  done: DoneMarkState,
) {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: failure.clear,
    mutationFn: async (enabled: boolean) => {
      const res = await api.api.orgs[":organizationSlug"]["agent-slack"].$patch({
        param: { organizationSlug },
        json: { enabled },
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({ error: "update_failed" }));
        throw new Error("error" in error ? String(error.error) : "Couldn't update Slack agent");
      }

      const data = await res.json();
      return data.slackAgent;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["slack-agent", organizationSlug] });
      done.show(intl.formatMessage(doneMarkMessages.saved), "switch");
    },
    onError: (error) => {
      failure.show(intl.formatMessage(slackIntegrationRowMessages.updateFailed), error);
    },
  });
}

export function SlackIntegrationRow({
  organizationSlug,
  isLast = false,
  userCanManage,
}: SlackIntegrationRowProps) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const handledSlackConnectedRef = useRef(false);

  const { data: slackAgent, isLoading, isError } = useSlackAgentState(organizationSlug);
  const { refetch: getInstallUrl, isFetching: isCreatingInstallUrl } =
    useSlackInstallUrl(organizationSlug);
  const updateSlackAgentState = useUpdateSlackAgentState(organizationSlug, intl, failure, done);
  const viewModel = getSlackAgentViewModel(slackAgent, intl);

  useEffect(() => {
    if (searchParams?.get("slack_connected") !== "1" || handledSlackConnectedRef.current) {
      return;
    }

    handledSlackConnectedRef.current = true;

    const url = new URL(window.location.href);
    url.searchParams.delete("slack_connected");
    window.history.replaceState(null, "", url.toString());

    void queryClient.invalidateQueries({ queryKey: ["slack-agent", organizationSlug] }).then(() => {
      setExpanded(true);
      done.show(intl.formatMessage(doneMarkMessages.connected));
    });
  }, [done, intl, organizationSlug, queryClient, searchParams]);

  const handleConnect = useCallback(async () => {
    failure.clear();
    try {
      const { data: url } = await getInstallUrl();
      if (url) {
        window.location.href = url;
        return;
      }

      failure.show(intl.formatMessage(slackIntegrationRowMessages.installUrlFailedToast));
    } catch (installError) {
      failure.show(
        intl.formatMessage(slackIntegrationRowMessages.installUrlFailedToast),
        installError,
      );
    }
  }, [failure, getInstallUrl, intl]);

  const action = !userCanManage ? "view-only" : viewModel.connected ? "manage" : "connect";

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
      icon={<IntegrationLogo src="/images/slack-logo.svg" />}
      iconMuted={!viewModel.enabled}
      action={action}
      loadFailed={isError}
      failure={failure.notice}
      done={done.markAt()}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onConnect={() => void handleConnect()}
      isConnecting={isCreatingInstallUrl}
      isLoading={isLoading}
      isLast={isLast}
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
                    onCheckedChange={(enabled) => updateSlackAgentState.mutate(enabled)}
                    aria-label={intl.formatMessage(
                      slackIntegrationRowMessages.enableSlackAgentAriaLabel,
                    )}
                    disabled={
                      viewModel.toggleDisabled ||
                      isError ||
                      updateSlackAgentState.isPending ||
                      isCreatingInstallUrl ||
                      !userCanManage
                    }
                  />
                </Row>
              </Column>
            </Columns>
          </Box>
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Button
              size="sm"
              onClick={() => void handleConnect()}
              pending={isCreatingInstallUrl}
              pendingLabel={intl.formatMessage(slackIntegrationRowMessages.openingSlack)}
            >
              {viewModel.primaryActionLabel}
            </Button>
            {viewModel.connected ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => updateSlackAgentState.mutate(false)}
                pending={updateSlackAgentState.isPending}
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
