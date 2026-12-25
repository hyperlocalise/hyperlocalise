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
import { Column } from "@/components/ui/layout/column";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useEditorRowPreferences } from "@/components/user-preferences/user-preferences-provider";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import type { ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";
import { useContentEditorRowPreferenceActions } from "./content-editor-row-preferences";
import { contentEditorRowSizeMessages as messages } from "./content-editor-row-size.messages";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { CONTENT_EDITOR_TIPS } from "./store/content-editor-guidance-store";

/**
 * One-time card for people whose account is on Comfortable rows (everyone who used
 * the editor before Compact existed). Either answer closes it for good.
 */
export const ContentEditorDensityPrompt = observer(function ContentEditorDensityPrompt({
  className,
}: {
  className?: string;
}) {
  const intl = useIntl();
  const store = useContentEditorWorkspace();
  const account = useEditorRowPreferences();
  const { setDensity } = useContentEditorRowPreferenceActions();

  // Wait for the account: the browser's copy may be stale, and new accounts start Compact.
  if (
    !account ||
    account.editorDensity !== "comfortable" ||
    store.guidance.hasSeen(CONTENT_EDITOR_TIPS.densityPrompt)
  ) {
    return null;
  }
  const markSeen = () => store.guidance.markSeen(CONTENT_EDITOR_TIPS.densityPrompt);

  const title = intl.formatMessage(messages.promptTitle);

  return (
    <section
      aria-label={title}
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-muted-faint px-4 py-2.5",
        className,
      )}
    >
      <Box display="flex" flexSize="fixed" alignY="end" spacing="1u" aria-hidden>
        <DensityThumbnail
          density="comfortable"
          caption={intl.formatMessage(messages.promptBefore)}
        />
        <Box tagName="span" paddingBottom="2u" textSize="xsmall" textTone="subtle">
          →
        </Box>
        <DensityThumbnail density="compact" caption={intl.formatMessage(messages.promptAfter)} />
      </Box>
      <Column minWidth="12rem" alignY="center">
        <Text size="small" weight="medium" tone="content">
          {title}
        </Text>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.promptBody} />
        </Text>
      </Column>
      <Box display="flex" flexSize="fixed" alignY="center" spacing="1u">
        <Button type="button" variant="ghost" size="sm" onClick={markSeen}>
          <FormattedMessage {...messages.promptKeep} />
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            markSeen();
            setDensity("compact");
          }}
        >
          <FormattedMessage {...messages.promptTry} />
        </Button>
      </Box>
    </section>
  );
});

const THUMBNAIL_ROWS: Record<ContentEditorDensity, number> = { comfortable: 3, compact: 6 };

/** A small picture of the grid: the same height holds twice as many Compact rows. */
function DensityThumbnail({
  density,
  caption,
}: {
  density: ContentEditorDensity;
  caption: string;
}) {
  const isCompact = density === "compact";
  return (
    <figure className="flex flex-col items-center gap-1">
      <div
        className={cn(
          "flex h-12 w-16 flex-col overflow-hidden rounded-md border border-border bg-background",
          isCompact ? "gap-px p-1" : "gap-1 p-1",
        )}
      >
        {Array.from({ length: THUMBNAIL_ROWS[density] }, (_, index) => (
          <div
            key={index}
            className={cn(
              "flex flex-1 gap-1",
              isCompact ? "items-center" : "rounded-sm border border-border-faint p-0.5",
            )}
          >
            <span className="h-1 flex-1 rounded-full bg-muted-foreground/40" />
            <span className="h-1 flex-1 rounded-full bg-primary-solid/50" />
          </div>
        ))}
      </div>
      <figcaption className="text-2xs text-muted-foreground">{caption}</figcaption>
    </figure>
  );
}
