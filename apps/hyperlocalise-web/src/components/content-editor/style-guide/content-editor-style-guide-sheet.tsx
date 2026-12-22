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
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { useContentEditorGuidance } from "@/components/content-editor/guideline/use-content-editor-guidance";
import { MarkdownPreview } from "@/components/markdown-editor/markdown-editor";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TypographyP } from "@/components/ui/typography";

import { contentEditorStyleGuideSheetMessages as messages } from "./content-editor-style-guide-sheet.messages";
import { GearSixIcon } from "@phosphor-icons/react";

export function ContentEditorStyleGuideSheet({
  organizationSlug,
  projectId,
  open,
  onOpenChange,
  canWriteProjects = false,
}: {
  organizationSlug: string;
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canWriteProjects?: boolean;
}) {
  const intl = useIntl();
  const guidance = useContentEditorGuidance({
    organizationSlug,
    projectId,
    open,
    withDocuments: false,
  });
  const { content, isNative, isPending, isError } = guidance.styleGuide;
  const canEdit = canWriteProjects && !guidance.taskScoped && isNative;
  const settingsHref = buildProjectPath(organizationSlug, projectId, "settings");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl" aria-busy={guidance.isFetching}>
        <SheetHeader>
          <SheetTitle>
            <FormattedMessage {...messages.title} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...messages.description} />
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
          {isPending ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.loading} />
            </TypographyP>
          ) : null}

          {isError ? (
            <TypographyP className="text-destructive" size="small">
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
        </div>

        {canEdit ? (
          <SheetFooter>
            <Button
              nativeButton={false}
              variant="outline"
              render={<Link href={settingsHref} />}
              onClick={() => onOpenChange(false)}
            >
              <GearSixIcon data-icon="inline-start" />
              <FormattedMessage {...messages.editInSettings} />
            </Button>
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
