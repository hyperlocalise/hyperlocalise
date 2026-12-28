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
import * as React from "react";
import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";

import { copyButtonMessages as messages } from "./copy-button.messages";
import { withoutLayoutOverrides, type WithoutStyling } from "./layout/tokens";
import { useCopy } from "./use-copy";

type CopyButtonProps = Omit<
  WithoutStyling<React.ComponentProps<typeof Button>>,
  "aria-label" | "children" | "onClick" | "render" | "type" | "value"
> & {
  /** The text to copy. Pass a function when the text is costly to build. */
  value: string | (() => string);
  /** Names the button for screen readers. An icon-only button also shows it in a tooltip. */
  label?: string;
  /** Visible text. Leave it out for an icon-only button. */
  children?: React.ReactNode;
  onCopied?: () => void;
};

const ICON_CLASS =
  "col-start-1 row-start-1 transition-[opacity,scale] duration-feedback ease-out-quint motion-reduce:transition-none";
const HIDDEN_ICON_CLASS = "opacity-0 motion-safe:scale-75";

/** The copy icon, or `children` in its place, which turns into a tick for a moment. */
export function CopyStateIcon({
  copied,
  children,
  ...props
}: {
  copied: boolean;
  /** Another icon, for a button that opens the menu the text was copied from. */
  children?: React.ReactNode;
  "data-icon"?: "inline-start";
}) {
  const idleClassName = cn(ICON_CLASS, copied && HIDDEN_ICON_CLASS);
  return (
    <span aria-hidden="true" className="inline-grid" {...props}>
      {children ? (
        <span className={cn("inline-grid", idleClassName)}>{children}</span>
      ) : (
        <CopyIcon className={idleClassName} />
      )}
      <CheckIcon className={cn(ICON_CLASS, !copied && HIDDEN_ICON_CLASS)} />
    </span>
  );
}

/**
 * Copies text, shows a tick when it worked, and says so when it didn't. Use `CopyField` to show the
 * value next to the button, and `useCopy` for a menu item.
 */
function CopyButton({
  value,
  label,
  children,
  onCopied,
  variant = children ? "outline" : "ghost",
  size = children ? "sm" : "icon-sm",
  ...props
}: CopyButtonProps) {
  const intl = useIntl();
  const { copied, copy } = useCopy();
  const copiedText = intl.formatMessage(messages.copied);
  const iconLabel = label ?? intl.formatMessage(messages.copy);

  const buttonProps = {
    ...withoutLayoutOverrides(props),
    type: "button" as const,
    variant,
    size,
    onClick: async () => {
      if (await copy(typeof value === "function" ? value() : value)) onCopied?.();
    },
  };

  return (
    <>
      {children ? (
        <Button data-slot="copy-button" aria-label={label} {...buttonProps}>
          <CopyStateIcon copied={copied} data-icon="inline-start" />
          {children}
        </Button>
      ) : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button data-slot="copy-button" aria-label={iconLabel} {...buttonProps}>
                <CopyStateIcon copied={copied} />
              </Button>
            }
          />
          <TooltipContent>{iconLabel}</TooltipContent>
        </Tooltip>
      )}
      {/* The button keeps its name, so this is what tells a screen reader that it worked. */}
      <VisuallyHidden role="status">{copied ? copiedText : null}</VisuallyHidden>
    </>
  );
}

type CopyFieldProps = {
  label: string;
  value: string;
  /** Shows a filled button with these words, when copying is what the dialog is for. */
  copyLabel?: React.ReactNode;
  onCopied?: () => void;
};

/** A labelled value that people copy and don't edit, such as a URL, a hash or a new API key. */
function CopyField({ label, value, copyLabel, onCopied }: CopyFieldProps) {
  const intl = useIntl();
  return (
    <div data-slot="copy-field" className="grid gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex min-w-0 items-center justify-between gap-1 rounded-lg border border-border py-1 ps-3 pe-1 has-data-[variant=default]:gap-3">
        <span className="min-w-0 font-mono text-xs wrap-anywhere select-all" dir="ltr">
          {value}
        </span>
        <CopyButton
          value={value}
          label={copyLabel ? undefined : intl.formatMessage(messages.copyValue, { label })}
          onCopied={onCopied}
          variant={copyLabel ? "default" : undefined}
        >
          {copyLabel}
        </CopyButton>
      </div>
    </div>
  );
}

export { CopyButton, CopyField };
