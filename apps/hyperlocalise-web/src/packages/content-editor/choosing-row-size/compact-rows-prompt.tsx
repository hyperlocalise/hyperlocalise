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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import type { ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";
import { contentEditorRowSizeMessages as messages } from "./row-size.messages";

/** Offers Compact rows to people who have Comfortable ones, with a picture of both. */
export function ContentEditorCompactRowsPrompt({
  onKeep,
  onTry,
  className,
}: {
  onKeep: () => void;
  onTry: () => void;
  className?: string;
}) {
  const intl = useIntl();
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
        <Button type="button" variant="ghost" size="sm" onClick={onKeep}>
          <FormattedMessage {...messages.promptKeep} />
        </Button>
        <Button type="button" size="sm" onClick={onTry}>
          <FormattedMessage {...messages.promptTry} />
        </Button>
      </Box>
    </section>
  );
}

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
