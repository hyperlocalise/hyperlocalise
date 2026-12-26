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
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Shortcut, ShortcutHint } from "@/components/ui/shortcuts/shortcut";
import { formatKeyCaps } from "@/components/ui/shortcuts/shortcut-keys";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";
import { useIsPhone } from "@/components/ui/use-is-phone";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMac } from "@/hooks/use-is-mac";
import { cn } from "@/lib/primitives/cn";

import { AUTOMATION_SHORTCUT_KEYS, type AutomationShortcutId } from "./automation-shortcut-keys";
import { automationShortcutsMessages as messages } from "./automation-shortcuts.messages";

/** Floats a shortcut under its action while Ctrl or Cmd is held. The action keeps its size. */
export function ShortcutHintAnchor({
  shortcut,
  children,
  className,
}: {
  shortcut: AutomationShortcutId;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("relative inline-flex", className)}>
      {children}
      <ShortcutHint keys={AUTOMATION_SHORTCUT_KEYS[shortcut]} placement="below" />
    </span>
  );
}

/** Says which key shows the hints, and opens the shortcut list. */
export function AutomationShortcutAffordance() {
  const intl = useIntl();
  const isMac = useIsMac();
  const isPhone = useIsPhone();
  const key = formatKeyCaps(["mod"], isMac)[0]!;

  // A phone has no key to hold.
  if (isPhone) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="link"
            tone="muted"
            size="xs"
            weight="regular"
            onClick={() => shortcutStore.setHelpOpen(true)}
          >
            {intl.formatMessage(messages.holdToReveal, { key })}
          </Button>
        }
      />
      <TooltipContent side="bottom">
        {intl.formatMessage(messages.holdToRevealTooltip, { key })}
      </TooltipContent>
    </Tooltip>
  );
}

const CANVAS_HINTS = [
  { shortcut: "addNode", label: messages.addNode },
  { shortcut: "fitView", label: messages.fitView },
  { shortcut: "primary", label: messages.testWorkflow },
] as const;

export const VisualWorkflowCanvasShortcutHints = observer(
  function VisualWorkflowCanvasShortcutHints() {
    const intl = useIntl();
    if (!shortcutStore.revealed) {
      return null;
    }

    return (
      <div
        role="note"
        aria-label={intl.formatMessage(messages.canvasHints)}
        className="pointer-events-none absolute inset-x-0 bottom-16 z-20 flex justify-center px-3"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-full border border-border bg-popover/95 px-3 py-1.5 text-xs text-muted-foreground shadow-resting">
          {CANVAS_HINTS.map(({ shortcut, label }) => (
            <Box tagName="span" key={shortcut} display="inline-flex" alignY="center" spacing="1u">
              <Shortcut keys={AUTOMATION_SHORTCUT_KEYS[shortcut]} />
              <Text tagName="span" size="inherit">
                {intl.formatMessage(label)}
              </Text>
            </Box>
          ))}
        </div>
      </div>
    );
  },
);
