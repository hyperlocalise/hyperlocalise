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
import type { RefObject } from "react";
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import type { DocumentBlock, DocumentText } from "./markup-document";
import { stringFileViewerMessages as messages } from "./string-file-viewer.messages";
import { useRowsInView } from "./use-rows-in-view";

const BLOCK_HEIGHT = 40;

/**
 * Text to read from top to bottom, no wider than is easy to read. In a long file only the parts near
 * the screen are drawn.
 */
export function DocumentRows({
  blocks,
  lang,
  scrollRef,
}: {
  blocks: DocumentBlock[];
  lang?: string;
  scrollRef: RefObject<HTMLElement | null>;
}) {
  "use no memo";
  const { indexes, before, after, measureRow } = useRowsInView(
    blocks.length,
    BLOCK_HEIGHT,
    scrollRef,
  );
  return (
    <Box
      width="full"
      maxWidth="document"
      centered
      paddingX={{ base: "1u", medium: "3u" }}
      paddingY="3u"
    >
      {/* Room for the parts that are not drawn, which no layout component can leave. */}
      {/* oxlint-disable-next-line hyperlocalise/no-raw-html */}
      <div style={{ paddingBlock: `${before}px ${after}px` }}>
        {indexes.map((index) => (
          <Box
            key={index}
            ref={measureRow}
            data-index={index}
            borderRadius="standard"
            paddingX="1u"
          >
            <Block block={blocks[index]!} lang={lang} />
          </Box>
        ))}
      </div>
    </Box>
  );
}

function Block({ block, lang }: { block: DocumentBlock; lang?: string }) {
  const { content, isUntranslated, label } = block;
  const isHeading = content.kind === "heading" || content.kind === "file";
  return (
    <Box
      paddingTop={content.kind === "row" ? "0" : isHeading ? "2u" : "0.5u"}
      paddingBottom={content.kind === "row" ? "0" : "0.5u"}
    >
      {label ? (
        <Text tagName="div" font="mono" size="xsmall" tone="subtle" breakBehavior="anywhere">
          {label}
        </Text>
      ) : null}
      <BlockContent content={content} lang={lang} tone={isUntranslated ? "subtle" : undefined} />
      {isUntranslated ? (
        <StatusBadge status="queued">
          <FormattedMessage {...messages.untranslated} />
        </StatusBadge>
      ) : null}
    </Box>
  );
}

/** Each list inside a list starts further in. */
const LIST_INDENTS = ["0", "2u", "4u", "6u"] as const;

/** The pane has headings of its own, so those of the file start further down. */
const HEADINGS = [
  { typographyRole: "page-title", tagName: "h3" },
  { typographyRole: "section-title", tagName: "h4" },
  { typographyRole: "card-title", tagName: "h5" },
  { typographyRole: "group-title", tagName: "h6" },
] as const;

function BlockContent({
  content,
  lang,
  tone,
}: {
  content: DocumentBlock["content"];
  lang?: string;
  tone?: "subtle";
}) {
  switch (content.kind) {
    case "file":
      return (
        <Box border="bottom" paddingBottom="0.5u">
          <Text font="mono" size="xsmall" weight="medium" breakBehavior="anywhere">
            {content.name}
          </Text>
        </Box>
      );
    case "heading":
      return (
        <Title
          {...HEADINGS[Math.min(content.level, HEADINGS.length) - 1]!}
          preserveWhitespace
          breakBehavior="word"
          dir="auto"
          lang={lang}
          tone={tone}
        >
          <Words text={content.text} />
        </Title>
      );
    case "paragraph":
      return (
        <Text
          size="medium"
          preserveWhitespace
          breakBehavior="anywhere"
          dir="auto"
          lang={lang}
          tone={tone}
        >
          <Words text={content.text} />
        </Text>
      );
    case "item":
      return (
        <Box
          display="flex"
          spacing="1u"
          paddingStart={LIST_INDENTS[Math.min(content.depth, LIST_INDENTS.length) - 1]}
        >
          <Box flexSize="fixed">
            <Text size="medium" tone="subtle" numeric="tabular">
              {content.marker}
            </Text>
          </Box>
          <Box flexSize="fill">
            <Text
              size="medium"
              preserveWhitespace
              breakBehavior="anywhere"
              dir="auto"
              lang={lang}
              tone={tone}
            >
              <Words text={content.text} />
            </Text>
          </Box>
        </Box>
      );
    case "row":
      return (
        <Box border="bottom" borderTone="faint" display="flex">
          {content.cells.map((cell, column) => (
            <Box key={column} flexSize="fill" paddingX="1u" paddingY="0.5u">
              <Text
                size="small"
                weight={content.isHeader ? "semibold" : undefined}
                preserveWhitespace
                breakBehavior="anywhere"
                dir="auto"
                lang={lang}
              >
                <Words text={cell} />
              </Text>
            </Box>
          ))}
        </Box>
      );
  }
}

/** Text with the look that its tags gave it. */
function Words({ text }: { text: DocumentText[] }) {
  return text.map((part, index) => {
    if (!hasLook(part)) return part.text;
    return (
      // oxlint-disable-next-line hyperlocalise/no-raw-html -- several looks on one run of text, in a sentence
      <span
        key={index}
        className={cn(
          part.isBold && "font-semibold",
          part.isItalic && "italic",
          part.isUnderlined && "underline underline-offset-2",
          (part.isCode || part.isPlaceholder) && "rounded-sm bg-muted px-1 font-mono text-[0.9em]",
          part.isPlaceholder && "bg-info-muted",
        )}
      >
        {part.text}
      </span>
    );
  });
}

function hasLook(part: DocumentText) {
  return (
    part.isBold || part.isItalic || part.isUnderlined || part.isCode || part.isPlaceholder || false
  );
}
