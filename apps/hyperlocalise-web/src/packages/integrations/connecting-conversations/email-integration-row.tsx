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

import { useState } from "react";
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
import { useAction } from "@/hooks/use-action";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";

import { emailIntegrationRowMessages } from "./email-integration-row.messages";

export type EmailAgentState = {
  enabled: boolean;
  /** Where people send files to. Null until the agent is on. */
  inboundEmailAddress: string | null;
};

/** Our agent that takes work by email: turning it on, and the address to write to. */
export function EmailIntegrationRow({
  emailAgent,
  isLoading,
  isError,
  canManage,
  onEnabledChange,
}: {
  emailAgent: EmailAgentState | undefined;
  isLoading: boolean;
  isError: boolean;
  canManage: boolean;
  /** Rejects when it did not work. */
  onEnabledChange: (enabled: boolean) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [expanded, setExpanded] = useState(false);
  const emailAddress = emailAgent?.inboundEmailAddress ?? "";

  const changeEnabled = useAction({
    onStart: failure.clear,
    run: onEnabledChange,
    onDone: (_result, enabled) => {
      if (enabled) setExpanded(true);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onFail: () => failure.show(intl.formatMessage(emailIntegrationRowMessages.updateFailedToast)),
  });

  const hasAddress = Boolean(emailAddress);
  const description = hasAddress
    ? intl.formatMessage(emailIntegrationRowMessages.descriptionReady)
    : intl.formatMessage(emailIntegrationRowMessages.descriptionNotReady);

  const action = !canManage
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
      state={emailAgent?.enabled ? "connected" : hasAddress ? "off" : null}
      action={action}
      failure={failure.notice}
      // Turning it off can close the row, and takes the switch away with it.
      done={action === "manage" ? null : done.markAt()}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onConnect={() => changeEnabled.start(true)}
      isConnecting={changeEnabled.isPending}
      isLoading={isLoading}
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
                  onCheckedChange={changeEnabled.start}
                  aria-label={intl.formatMessage(
                    emailIntegrationRowMessages.enableEmailAgentAriaLabel,
                  )}
                  disabled={isLoading || isError || changeEnabled.isPending || !canManage}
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
