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
import { useId, type ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";
import { Switch } from "@/components/ui/switch";

/** The switch that makes a guideline always apply. `mark` takes the place of its label for a moment. */
export function GuidelineAlwaysApplySwitch({
  label,
  size = "small",
  hideLabel = false,
  checked,
  disabled,
  mark,
  onCheckedChange,
}: {
  label: string;
  size?: "xsmall" | "small";
  /** For a column that has the label as its heading. */
  hideLabel?: boolean;
  checked: boolean;
  disabled: boolean;
  /** What just worked, from `useDoneMark`. */
  mark: ReactNode;
  onCheckedChange: (checked: boolean) => void;
}) {
  const switchId = useId();
  return (
    <Box display="flex" flexSize="fixed" alignY="center" spacing="1u">
      <Switch
        id={switchId}
        size="sm"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
      />
      {hideLabel ? (
        mark
      ) : (
        <Box position="relative" textSize={size} textTone="subtle">
          {/* The label keeps its room, so nothing beside it moves. */}
          <label htmlFor={switchId} className={mark ? "invisible" : undefined}>
            {label}
          </label>
          {mark ? <div className="absolute inset-y-0 start-0 flex items-center">{mark}</div> : null}
        </Box>
      )}
    </Box>
  );
}
