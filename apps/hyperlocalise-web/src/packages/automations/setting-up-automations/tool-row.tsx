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
import { createContext, use, type ReactNode } from "react";
import { TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { NextIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { useViewOnly } from "@/components/ui/view-only-fields";
import {
  AutomationIconTile,
  type AutomationIconTone,
} from "@/packages/automations/tracking-automations/automation-icon-tile";

import { automationToolsMessages as messages } from "./automation-tools.messages";

type ToolRowState = {
  disabled?: boolean;
  /** A save found something wrong with the tool. */
  failed: boolean;
  /** Opens what the row leaves out. Left out when the row shows everything. */
  onOpenSettings?: () => void;
};

export const ToolRowContext = createContext<ToolRowState>({ failed: false });

/** The row that a value stands in. */
export function useToolRow() {
  return use(ToolRowContext);
}

/** Amber while something is left to choose, red once a save failed because of it. */
export function MissingIcon() {
  const { failed } = useToolRow();
  return (
    <Text tagName="span" size="inherit" tone={failed ? "critical" : "warn"}>
      <WarningIcon weight="fill" />
    </Text>
  );
}

/** One tool of an automation: its logo and name, then its values, which are changed where they stand. */
export function ToolRow({
  icon,
  tone,
  name,
  skills = [],
  errors = [],
  disabled,
  removeLabel,
  onRemove,
  onOpenSettings,
  children,
}: {
  icon: ReactNode;
  tone: AutomationIconTone;
  name: string;
  /** Skills that need the tool. It then goes when they are removed, and has no bin. */
  skills?: readonly string[];
  /** Why a save failed. */
  errors?: readonly string[];
  disabled?: boolean;
  removeLabel: string;
  onRemove: () => void;
  onOpenSettings?: () => void;
  /** Values from `tool-values.tsx`. */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  const canRemove = !viewOnly && skills.length === 0;

  return (
    <ToolRowContext value={{ disabled, failed: errors.length > 0, onOpenSettings }}>
      <Box tagName="li" aria-label={name} paddingX="1.5u" paddingY="1u">
        <Row spacing="1.5u" alignY="start">
          <AutomationIconTile tone={tone}>{icon}</AutomationIconTile>
          <Box minWidth="0" flexSize="grow">
            <Grid columns={{ base: 1, large: ["13rem", "fill"] }} spacingX="1.5u" alignY="start">
              <Box paddingY="0.5u" minWidth="0">
                <Text size="small" weight="medium" wrapStyle="pretty">
                  {name}
                </Text>
                {skills.length > 0 ? (
                  <Tooltip>
                    <TooltipTrigger render={<Text tagName="span" size="xsmall" tone="subtle" />}>
                      <FormattedMessage {...messages.fromSkill} />
                    </TooltipTrigger>
                    <TooltipContent side="bottom" align="start">
                      {intl.formatMessage(messages.fromSkillHint, {
                        count: skills.length,
                        skills: intl.formatList(skills, { type: "conjunction" }),
                      })}
                    </TooltipContent>
                  </Tooltip>
                ) : null}
              </Box>
              <Rows spacing="0.5u">
                <Row
                  spacing={viewOnly ? "2u" : "0.5u"}
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                >
                  {children}
                </Row>
                {errors.map((error) => (
                  <Box key={error} paddingX="1u">
                    <FieldError size="xsmall">{error}</FieldError>
                  </Box>
                ))}
              </Rows>
            </Grid>
          </Box>
          {viewOnly ? null : (
            // As much room as the bin takes stays free without one, so that "Settings" lines up.
            <Box
              display="flex"
              flexSize="fixed"
              alignY="center"
              paddingEnd={canRemove ? "0" : "4u"}
            >
              {onOpenSettings ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={intl.formatMessage(messages.settingsOf, { tool: name })}
                  onClick={onOpenSettings}
                >
                  <FormattedMessage {...messages.settings} />
                  <NextIcon />
                </Button>
              ) : null}
              {canRemove ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={removeLabel}
                  disabled={disabled}
                  tone="critical-on-hover"
                  onClick={onRemove}
                >
                  <TrashIcon className="size-4" />
                </Button>
              ) : null}
            </Box>
          )}
        </Row>
      </Box>
    </ToolRowContext>
  );
}
