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
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Box } from "@/components/ui/layout/box";
import { LockedNote } from "@/components/ui/locked";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import { aiSwitchMessages as messages } from "./ai-switch.messages";

/** What a switch turns AI off for. */
export type AiSwitchScope = "workspace" | "team" | "project";

const COPY = {
  workspace: { description: messages.workspaceDescription, confirm: messages.confirmWorkspace },
  team: { description: messages.teamDescription, confirm: messages.confirmTeam },
  project: { description: messages.projectDescription, confirm: messages.confirmProject },
} as const satisfies Record<AiSwitchScope, unknown>;

const WIDER_SWITCH_NOTE = {
  workspace: messages.offForWorkspace,
  team: messages.offForTeam,
} as const;

/**
 * Switches AI off or on for a workspace, a team or a project. It stops AI at once, and asks before
 * letting AI back in. The switch shows this level's own choice, which can still be changed while a
 * wider one has AI off: `offAbove` names that one, so nobody takes "on" here for AI running.
 */
export function AiSwitch({
  scope,
  aiDisabled,
  offAbove = null,
  canChange,
  isSaving,
  done,
  failure,
  onChange,
}: {
  scope: AiSwitchScope;
  aiDisabled: boolean;
  offAbove?: "workspace" | "team" | null;
  canChange: boolean;
  isSaving: boolean;
  /** The `markAt()` of `useDoneMark`, shown beside the switch. */
  done?: ReactNode;
  /** The `notice` of `useFailureNotice`, shown under the switch. */
  failure?: ReactNode;
  onChange: (aiDisabled: boolean) => void;
}) {
  const intl = useIntl();
  const [confirming, setConfirming] = useState(false);
  const id = `ai-switch-${scope}`;

  return (
    <Box data-testid={id}>
      <SettingsItem
        htmlFor={id}
        label={intl.formatMessage(messages.label)}
        description={intl.formatMessage(COPY[scope].description)}
      >
        {done}
        <ViewOnlyFields when={!canChange}>
          <Switch
            id={id}
            checked={!aiDisabled}
            disabled={isSaving}
            onCheckedChange={(checked) => {
              if (checked) {
                setConfirming(true);
              } else {
                onChange(true);
              }
            }}
          />
        </ViewOnlyFields>
      </SettingsItem>
      {canChange ? null : (
        <Box paddingBottom="2u">
          <LockedNote kind="viewOnly">
            <FormattedMessage {...messages.viewOnly} />
          </LockedNote>
        </Box>
      )}
      {offAbove ? (
        <Box paddingBottom="2u">
          <Text size="small" tone="content">
            <FormattedMessage {...WIDER_SWITCH_NOTE[offAbove]} />
          </Text>
        </Box>
      ) : null}
      {failure ? <Box paddingBottom="2u">{failure}</Box> : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={<FormattedMessage {...messages.confirmTitle} />}
        description={<FormattedMessage {...COPY[scope].confirm} />}
        confirmLabel={<FormattedMessage {...messages.confirm} />}
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        onConfirm={() => {
          setConfirming(false);
          onChange(false);
        }}
      />
    </Box>
  );
}
