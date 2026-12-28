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
import { FormattedMessage, useIntl } from "react-intl";

import { Language } from "@/components/ui/language";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import type { LottiePayload } from "@/lib/translation/lottie/lottie-document";

import { ContentEditorLottiePlayer } from "./lottie-player";
import { lottiePreviewMessages } from "./lottie-preview.messages";

/** An animation with its source texts, and the same one with the translations. */
export function ContentEditorLottiePreview({
  sourceAnimation,
  targetAnimation,
  sourceLocale,
  targetLocale,
  isLoading = false,
}: {
  sourceAnimation: LottiePayload | null;
  targetAnimation: LottiePayload | null;
  sourceLocale: string;
  targetLocale: string;
  isLoading?: boolean;
}) {
  const intl = useIntl();
  const emptyLabel = intl.formatMessage(lottiePreviewMessages.previewUnavailable);

  return (
    <Rows tagName="section" spacing="3u">
      <Rows spacing="0.5u">
        <Title tagName="h3" typographyRole="label-title" tone="subtle">
          <FormattedMessage {...lottiePreviewMessages.title} />
        </Title>
        <Text size="small" lineHeight="relaxed" tone="subtle">
          <FormattedMessage {...lottiePreviewMessages.description} />
        </Text>
      </Rows>

      <Rows spacing="1.5u">
        <figure className="space-y-2">
          <figcaption className="text-xs font-medium text-muted-foreground">
            <FormattedMessage
              {...lottiePreviewMessages.sourcePreview}
              values={{ locale: <Language locale={sourceLocale} show="code" /> }}
            />
          </figcaption>
          <ContentEditorLottiePlayer
            animationData={sourceAnimation}
            isLoading={isLoading}
            emptyLabel={emptyLabel}
          />
        </figure>

        <figure className="space-y-2">
          <figcaption className="text-xs font-medium text-muted-foreground">
            <FormattedMessage
              {...lottiePreviewMessages.targetPreview}
              values={{ locale: <Language locale={targetLocale} show="code" /> }}
            />
          </figcaption>
          <ContentEditorLottiePlayer
            animationData={targetAnimation}
            isLoading={isLoading}
            emptyLabel={emptyLabel}
          />
        </figure>
      </Rows>
    </Rows>
  );
}
