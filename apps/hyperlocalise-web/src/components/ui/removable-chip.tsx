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

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

const toneClassNames = {
  primary: "border-transparent bg-primary-muted text-primary",
  neutral: "border-border bg-muted-faint text-foreground",
  secondary: "border-transparent bg-secondary text-secondary-foreground",
} as const;

export type RemovableChipTone = keyof typeof toneClassNames;

const sizeClassNames = {
  default: { chip: "h-6 rounded-full border ps-2.5 text-xs", remove: "size-6" },
  large: { chip: "h-7 rounded-lg border ps-2.5 text-sm", remove: "size-7" },
} as const;

export type RemovableChipProps = {
  /** What was chosen, such as `German`. A long value is cut off and shown in full in a tooltip. */
  children: string;
  /** The kind of thing that was chosen, such as `Language`, in front of the value. */
  label?: string;
  /** Goes in front of the value, such as a `LanguageFlag` or a person's picture. */
  icon?: ReactNode;
  /** Names the button for screen readers. Say what goes away, such as `Remove Language filter`. */
  removeLabel: string;
  /** Leave it out for people who can't change the choice, and the chip has no button. */
  onRemove?: () => void;
  disabled?: boolean;
  /**
   * `primary` for a filter that is on, `neutral` for a value in a setting, `secondary` for a value
   * inside a field that has a border of its own.
   */
  tone?: RemovableChipTone;
  /** `large` has the text size of a form, for chips inside a field. */
  size?: keyof typeof sizeClassNames;
};

/**
 * One thing someone chose, with a button that takes it away: a filter that is on, or a language in
 * a setting. For a state or a count use `Badge`, and to pick values from a list use `Combobox`,
 * which has chips of its own.
 */
export function RemovableChip({
  children,
  label,
  icon,
  removeLabel,
  onRemove,
  disabled,
  tone = "primary",
  size = "default",
}: RemovableChipProps) {
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger
        render={
          <span
            data-slot="removable-chip"
            className={cn(
              "inline-flex max-w-72 min-w-0 items-center gap-1",
              sizeClassNames[size].chip,
              onRemove ? "pe-0" : "pe-2.5",
              toneClassNames[tone],
            )}
          />
        }
      >
        {label ? <span className="max-w-28 shrink-0 truncate">{label}</span> : null}
        {icon}
        <span className="min-w-0 truncate font-medium">{children}</span>
        {onRemove ? (
          <button
            type="button"
            data-slot="removable-chip-remove"
            aria-label={removeLabel}
            disabled={disabled}
            onClick={onRemove}
            className={cn(
              "relative -my-px -me-px inline-flex shrink-0 items-center justify-center rounded-full transition-colors duration-feedback ease-out-quint outline-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background",
              sizeClassNames[size].remove,
            )}
          >
            <XIcon className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{label ? `${label}: ${children}` : children}</TooltipContent>
    </Tooltip>
  );
}
