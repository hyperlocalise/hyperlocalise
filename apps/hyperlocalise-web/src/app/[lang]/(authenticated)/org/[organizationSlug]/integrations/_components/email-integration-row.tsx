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

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { siGmail } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { CopyButton } from "@/components/ui/copy-button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TypographyP } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";

import { emailIntegrationRowMessages } from "./email-integration-row.messages";

type EmailIntegrationRowProps = {
  organizationSlug: string;
  isLast?: boolean;
  userCanManage: boolean;
};

function useEmailAgentState(organizationSlug: string) {
  const { client: goSvcClient, loading } = useGoSvcClient();

  return useQuery({
    queryKey: ["email-agent", organizationSlug],
    enabled: !loading,
    queryFn: async () => (await goSvcClient.devTools.getEmailAgent(organizationSlug)).emailAgent,
  });
}

function useUpdateEmailAgentState(organizationSlug: string) {
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();

  return useMutation({
    mutationFn: async (enabled: boolean) =>
      (await goSvcClient.devTools.updateEmailAgent(organizationSlug, { enabled })).emailAgent,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["email-agent", organizationSlug] });
    },
  });
}

export function EmailIntegrationRow({
  organizationSlug,
  isLast = false,
  userCanManage,
}: EmailIntegrationRowProps) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [expanded, setExpanded] = useState(false);
  const { data: emailAgent, isPending: isLoading, isError } = useEmailAgentState(organizationSlug);
  const updateEmailAgentState = useUpdateEmailAgentState(organizationSlug);

  const emailAddress = useMemo(() => emailAgent?.inboundEmailAddress ?? "", [emailAgent]);

  const toggleEnabled = async (enabled: boolean) => {
    failure.clear();
    try {
      await updateEmailAgentState.mutateAsync(enabled);
      if (enabled) {
        setExpanded(true);
      }
      done.show(intl.formatMessage(doneMarkMessages.saved));
    } catch {
      failure.show(intl.formatMessage(emailIntegrationRowMessages.updateFailedToast));
    }
  };

  const hasAddress = Boolean(emailAgent?.inboundEmailAddress);
  const description = hasAddress
    ? intl.formatMessage(emailIntegrationRowMessages.descriptionReady)
    : intl.formatMessage(emailIntegrationRowMessages.descriptionNotReady);

  const action = !userCanManage
    ? "view-only"
    : hasAddress || emailAgent?.enabled
      ? "manage"
      : "connect";

  return (
    <IntegrationRow
      name={intl.formatMessage(emailIntegrationRowMessages.name)}
      description={description}
      icon={<SimpleBrandIcon icon={siGmail} colored={hasAddress} />}
      iconMuted={!hasAddress}
      action={action}
      failure={failure.notice}
      // Turning it off can close the row, and takes the switch away with it.
      done={action === "manage" ? null : done.markAt()}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onConnect={() => void toggleEnabled(true)}
      isConnecting={updateEmailAgentState.isPending}
      isLoading={isLoading}
      isLast={isLast}
    >
      <Rows spacing="2u">
        <Box padding="1.5u" background="canvas" border="standard" borderRadius="standard">
          <Columns spacing="1.5u" alignY="center" collapseBelow="small">
            <Column width="fluid">
              <TypographyP size="small" tone="subtle">
                {intl.formatMessage(emailIntegrationRowMessages.panelInstructions)}
              </TypographyP>
            </Column>
            <Column width="content">
              <Row spacing="1u" alignY="center" width="auto">
                {done.markAt()}
                <Switch
                  checked={emailAgent?.enabled ?? false}
                  onCheckedChange={toggleEnabled}
                  aria-label={intl.formatMessage(
                    emailIntegrationRowMessages.enableEmailAgentAriaLabel,
                  )}
                  disabled={
                    isLoading || isError || updateEmailAgentState.isPending || !userCanManage
                  }
                />
              </Row>
            </Column>
          </Columns>
        </Box>

        {isError ? (
          <TypographyP size="small" tone="critical">
            {intl.formatMessage(emailIntegrationRowMessages.loadError)}
          </TypographyP>
        ) : null}

        <InputGroup size="lg">
          {isLoading ? (
            <Box display="flex" height="full" width="full" alignY="center" paddingX="1.5u">
              <Skeleton height={4} width="full" />
            </Box>
          ) : (
            <InputGroupInput
              readOnly
              value={emailAddress}
              aria-label={intl.formatMessage(emailIntegrationRowMessages.intakeAddressAriaLabel)}
              disabled={!emailAgent?.enabled}
              placeholder={
                isError
                  ? intl.formatMessage(emailIntegrationRowMessages.placeholderUnavailable)
                  : intl.formatMessage(emailIntegrationRowMessages.placeholderEnable)
              }
            />
          )}
          <InputGroupAddon align="inline-end">
            <CopyButton
              value={emailAddress}
              label={intl.formatMessage(emailIntegrationRowMessages.copyAriaLabel)}
              disabled={!emailAgent?.enabled || !emailAddress}
            />
          </InputGroupAddon>
        </InputGroup>
      </Rows>
    </IntegrationRow>
  );
}
