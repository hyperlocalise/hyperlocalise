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
import { GearIcon } from "@phosphor-icons/react";
import type { ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TypographyP } from "@/components/ui/typography";

import { contentEditorStyleGuideSheetMessages as messages } from "./style-guide-sheet.messages";

import type { GuidanceState } from "./guideline-sheet";

/** The style guide alone, for plans without guidelines. */
export function StyleGuideSheet({
  open,
  onOpenChange,
  isRefreshing,
  styleGuide: { content, isPending, isError },
  settingsLink,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isRefreshing: boolean;
  styleGuide: Pick<GuidanceState, "isPending" | "isError"> & { content: string };
  /** A link to where the style guide is edited, for people who can. */
  settingsLink?: ReactElement;
}) {
  const intl = useIntl();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="xl" aria-busy={isRefreshing}>
        <SheetHeader>
          <SheetTitle>
            <FormattedMessage {...messages.title} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...messages.description} />
          </SheetDescription>
        </SheetHeader>

        <SheetBody>
          {isPending ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.loading} />
            </TypographyP>
          ) : null}

          {isError ? (
            <TypographyP tone="critical" size="small">
              <FormattedMessage {...messages.loadError} />
            </TypographyP>
          ) : null}

          {!isPending && !isError ? (
            <MarkdownPreview
              value={content}
              emptyMessage={intl.formatMessage(messages.empty)}
              className="border-border bg-transparent"
            />
          ) : null}
        </SheetBody>

        {settingsLink ? (
          <SheetFooter>
            <Button variant="outline" render={settingsLink} onClick={() => onOpenChange(false)}>
              <GearIcon data-icon="inline-start" />
              <FormattedMessage {...messages.editInSettings} />
            </Button>
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
