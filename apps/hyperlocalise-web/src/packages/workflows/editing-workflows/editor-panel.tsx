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
import { XIcon, PlusIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { sheetMessages } from "@/components/ui/sheet.messages";
import { cn } from "@/lib/primitives/cn";

import { ShortcutHintAnchor } from "@/packages/automations/editing-automations/automation-shortcut-hint";
import { editingWorkflowsMessages } from "./editing-workflows.messages";
import { arrangingStepsMessages as messages } from "@/packages/workflows/arranging-steps/arranging-steps.messages";

export function WorkflowEditorPanel({
  open,
  onClose,
  onOpenPicker,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onOpenPicker: () => void;
  children: ReactNode;
}) {
  const intl = useIntl();
  const closeLabel = intl.formatMessage(sheetMessages.close);

  return (
    <>
      {open ? (
        <button
          type="button"
          className="absolute inset-0 z-20 bg-overlay md:hidden"
          aria-label={closeLabel}
          onClick={onClose}
        />
      ) : (
        <ShortcutHintAnchor shortcut="addNode" className="absolute end-3 bottom-16 z-10 md:hidden">
          <Button type="button" variant="outline" size="sm" onClick={onOpenPicker}>
            <PlusIcon className="size-4" />
            <FormattedMessage {...messages.addNode} />
          </Button>
        </ShortcutHintAnchor>
      )}
      <aside
        aria-label={intl.formatMessage(editingWorkflowsMessages.stepPanel)}
        className={cn(
          "flex min-h-0 flex-col border-border bg-background",
          "md:relative md:z-auto md:flex md:w-[360px] md:max-h-none md:shrink-0 md:rounded-none md:border-s md:shadow-none",
          open
            ? "absolute inset-x-0 bottom-0 z-30 max-h-[min(28rem,80%)] rounded-t-xl border-t shadow-floating md:static"
            : "hidden md:flex",
        )}
      >
        <Box
          display="flex"
          hideAbove="medium"
          alignX="end"
          alignY="center"
          border="bottom"
          paddingX="1.5u"
          paddingY="1u"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={closeLabel}
            onClick={onClose}
          >
            <XIcon className="size-4" />
          </Button>
        </Box>
        <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column" overflow="hidden">
          {children}
        </Box>
      </aside>
    </>
  );
}
