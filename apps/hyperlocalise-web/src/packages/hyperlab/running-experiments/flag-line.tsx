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
import { XIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { OptionCheckbox } from "@/components/ui/option-row";
import { UnsavedMark } from "@/components/ui/unsaved-mark";
import { EditOnly } from "@/components/ui/view-only-fields";

import { experimentWordsMessages } from "./experiment-words.messages";
import { flagLineMessages as messages } from "./flag-line.messages";

/**
 * One flag of a version on one line: its name, the value visitors get, whether it is on, and a
 * button that takes it away. The lines of a version line up.
 */
export function FlagLine({
  name,
  value,
  flagKey,
  enabled,
  enabledUnsaved = false,
  removeDisabled,
  onEnabledChange,
  onRemove,
}: {
  /** The flag's key, or the field to choose one. */
  name: ReactNode;
  /** The field for its value, with what is wrong with it. */
  value: ReactNode;
  /** Names the checkbox for screen readers. */
  flagKey: string;
  enabled: boolean;
  /** Whether `enabled` was changed on a page that isn't saved yet. */
  enabledUnsaved?: boolean;
  removeDisabled?: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  return (
    <Grid
      columns={{ base: 2, small: ["fill", "fill", "6rem", "2rem"] }}
      spacingX="1u"
      spacingY="0.5u"
      alignY="start"
    >
      <Box minWidth="0">{name}</Box>
      <Box minWidth="0">{value}</Box>
      <Rows spacing="0.5u">
        <Box display="flex" alignY="center" minHeight="control">
          <OptionCheckbox
            checked={enabled}
            label={intl.formatMessage(experimentWordsMessages.flagEnabledLabel, { flag: flagKey })}
            onCheckedChange={onEnabledChange}
          >
            <FormattedMessage {...messages.on} />
          </OptionCheckbox>
        </Box>
        {enabledUnsaved ? <UnsavedMark /> : null}
      </Rows>
      <EditOnly>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={removeDisabled}
          aria-label={intl.formatMessage(experimentWordsMessages.removeFlag)}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      </EditOnly>
    </Grid>
  );
}
