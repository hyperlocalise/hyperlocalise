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
import { observer } from "mobx-react-lite";

import {
  multilingualTargetInput,
  type ContentEditorMultilingualConfig,
} from "@/components/content-editor/multilingual/content-editor-multilingual-config";
import { useContentEditorSegmentTarget } from "@/components/content-editor/project-file/use-content-editor-segment-target";
import {
  PictureLanguageRow,
  PictureLanguages,
  PictureOriginalRow,
  pictureLanguageState,
} from "@/packages/content-editor/arranging-pictures/picture-languages";
import type { StudioLanguages } from "@/packages/content-editor/arranging-pictures/picture-studio";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

const HTTP_URL_PATTERN = /^https?:\/\//i;

type Props = Parameters<StudioLanguages>[0] & {
  config: ContentEditorMultilingualConfig;
  segment: ContentEditorSegment;
  kind: "image" | "video";
  sourceSrc: string | null;
  /** Whether this language's version is being made right now. */
  isMaking: (locale: string) => boolean;
};

/** Every language of the open image or video, each loaded from the open file. */
export const ContentEditorPictureLanguages = observer(function ContentEditorPictureLanguages(
  props: Props,
) {
  const { config, segment, kind, sourceSrc, isOriginalShown, onShowOriginal } = props;
  return (
    <PictureLanguages count={config.targetLocales.length}>
      <PictureOriginalRow
        locale={segment.sourceLocale}
        kind={kind}
        src={sourceSrc}
        isCurrent={isOriginalShown}
        onOpen={onShowOriginal}
      />
      {config.targetLocales.map((locale) => (
        <SavedLanguage key={locale} {...props} locale={locale} />
      ))}
    </PictureLanguages>
  );
});

const SavedLanguage = observer(function SavedLanguage({
  config,
  segment,
  kind,
  isMaking,
  isOriginalShown,
  onShowLocalised,
  saveFirst,
  locale,
}: Props & { locale: string }) {
  const saved = useContentEditorSegmentTarget({
    ...multilingualTargetInput(config, segment, locale),
    priority: false,
  });
  const src =
    saved.data?.targetAssetUrl ??
    (saved.data && HTTP_URL_PATTERN.test(saved.data.text) ? saved.data.text : null);
  const isOpen = locale === segment.targetLocale;
  return (
    <PictureLanguageRow
      locale={locale}
      kind={kind}
      src={src}
      state={pictureLanguageState(saved.data && { ...saved.data, src }, {
        isMaking: isMaking(locale),
        hasFailed: saved.isError,
      })}
      isCurrent={isOpen && !isOriginalShown}
      onOpen={() => {
        if (isOpen) onShowLocalised();
        else {
          void saveFirst().then((isSaved) => {
            // Couldn't save: the words stay on the screen, beside the reason.
            if (isSaved) config.onOpenTranslation?.(segment, locale);
          });
        }
      }}
    />
  );
});
