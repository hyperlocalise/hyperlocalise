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
import { contentLang } from "@/lib/i18n/content-language";
import { FormattedMessage } from "react-intl";

import { ContentEditorSegmentKeyMeta } from "@/packages/strings/describing-strings/string-key";
import { textHeadingsMessages } from "@/packages/content-editor/writing-translations/text-headings.messages";
import { Title } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Language } from "@/components/ui/language";

import { ContentEditorMessagePreview } from "@/packages/strings/showing-messages/message-preview";

export function ContentEditorEditorSourceSection({
  sourceText,
  targetText,
  translations,
  sourceLocale,
  segmentKey,
  sourcePath,
  placeholderPatterns,
}: {
  sourceText: string;
  targetText?: string;
  /** The saved translation and the one being typed: a tag that both lack turns red. */
  translations?: readonly string[];
  sourceLocale: string;
  segmentKey: string;
  sourcePath?: string | null;
  placeholderPatterns?: readonly string[];
}) {
  return (
    <Rows tagName="section" spacing="1.5u">
      <Rows spacing="0.5u">
        <ContentEditorSegmentKeyMeta segmentKey={segmentKey} sourcePath={sourcePath} />
        <Title tagName="h3" typographyRole="label-title" tone="subtle">
          <FormattedMessage
            {...textHeadingsMessages.sourceHeading}
            values={{ locale: <Language locale={sourceLocale} show="code" /> }}
          />
        </Title>
      </Rows>
      {/* On grey, as in the list of strings: the translation below is on white. */}
      <Box
        background="mutedOpaque"
        border="standard"
        borderRadius="medium"
        paddingX="1.5u"
        paddingY="1u"
      >
        <p
          dir="auto"
          lang={contentLang(sourceLocale)}
          className="text-pretty text-base leading-relaxed text-foreground lg:text-lg"
        >
          <ContentEditorMessagePreview
            message={sourceText}
            locale={sourceLocale}
            companionMessage={targetText}
            translations={translations}
            placeholderPatterns={placeholderPatterns}
          />
        </p>
      </Box>
    </Rows>
  );
}
