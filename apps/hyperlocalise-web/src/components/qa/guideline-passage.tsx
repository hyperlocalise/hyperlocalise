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

import { contentEditorGuidelineCheckMessages } from "@/components/content-editor/project-file/content-editor-guideline-checks.messages";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/primitives/cn";

/** The guideline text that an explained finding cites. A long passage scrolls. */
export function GuidelinePassage({ text, className }: { text: string; className?: string }) {
  return (
    <figure
      className={cn("border-s-2 border-border ps-3 text-xs text-muted-foreground", className)}
    >
      <figcaption className="font-medium">
        <FormattedMessage {...contentEditorGuidelineCheckMessages.passage} />
      </figcaption>
      <ScrollArea maxHeight="small">
        <Box paddingTop="0.5u">
          <Text tagName="blockquote" size="inherit" preserveWhitespace breakBehavior="word">
            {text}
          </Text>
        </Box>
      </ScrollArea>
    </figure>
  );
}
