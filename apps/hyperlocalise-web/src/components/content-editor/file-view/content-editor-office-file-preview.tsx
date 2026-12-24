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
import { FormattedMessage } from "react-intl";

import {
  plainTextFromDocument,
  plainTextsFromSlide,
  rowsFromWorkbook,
  type ContentEditorOfficeSnapshot,
} from "@/components/content-editor/file-view/content-editor-office-convert";
import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import { cn } from "@/lib/primitives/cn";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";

export function ContentEditorOfficeFilePreview({
  snapshot,
  className,
}: {
  snapshot: ContentEditorOfficeSnapshot;
  className?: string;
}) {
  switch (snapshot.kind) {
    case "docx": {
      // Univer ends paragraphs with `\r`.
      const paragraphs = plainTextFromDocument(snapshot.data)
        .split(/[\r\n]+/)
        .map((line) => line.trim())
        .filter(Boolean);
      return (
        <div className={cn("space-y-3 p-4 text-sm leading-relaxed", className)}>
          {paragraphs.map((paragraph) => (
            <Text size="inherit" key={paragraph}>
              {paragraph}
            </Text>
          ))}
        </div>
      );
    }
    case "xlsx": {
      const rows = rowsFromWorkbook(snapshot.data);
      if (rows.length === 0) {
        return (
          <div className={cn("p-4 text-sm text-muted-foreground", className)}>
            <FormattedMessage {...contentEditorFileViewMessages.emptySpreadsheet} />
          </div>
        );
      }
      return (
        <div className={cn("overflow-auto p-4", className)}>
          <table className="min-w-full border-collapse text-sm">
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-border-faint">
                  {row.map((cell, columnIndex) => (
                    <td key={columnIndex} className="px-3 py-2 align-top">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "pptx": {
      const slides = plainTextsFromSlide(snapshot.data).filter(Boolean);
      return (
        <div className={cn("space-y-3 p-4", className)}>
          {slides.map((slideText, index) => (
            <Box
              tagName="article"
              key={`${index}-${slideText.slice(0, 24)}`}
              display="flex"
              flexDirection="column"
              spacing="1u"
              borderRadius="standard"
              border="standard"
              borderTone="faint"
              background="surface"
              padding="2u"
            >
              <Text size="xsmall" weight="medium" tone="subtle" capitalization="label">
                <FormattedMessage
                  {...contentEditorFileViewMessages.slideNumber}
                  values={{ number: index + 1 }}
                />
              </Text>
              <Text preserveWhitespace size="small" lineHeight="relaxed">
                {slideText}
              </Text>
            </Box>
          ))}
        </div>
      );
    }
  }
}
