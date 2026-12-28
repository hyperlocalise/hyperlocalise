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
import { PictureLanguageRow, PictureLanguages, PictureOriginalRow } from "./picture-languages";
import type { StudioLanguages } from "./picture-studio";

const noop = () => {};

/** Five languages for stories, of which German is open. */
export function SampleLanguages({
  kind,
  sourceSrc,
  targetSrc,
  isOriginalShown,
  onShowOriginal,
  onShowLocalised,
}: Parameters<StudioLanguages>[0] & {
  kind: "image" | "video";
  sourceSrc: string;
  targetSrc: string;
}) {
  const other = { kind, src: targetSrc, isCurrent: false, onOpen: noop };
  return (
    <PictureLanguages count={5}>
      <PictureOriginalRow
        kind={kind}
        locale="en"
        src={sourceSrc}
        isCurrent={isOriginalShown}
        onOpen={onShowOriginal}
      />
      <PictureLanguageRow
        kind={kind}
        locale="de"
        src={targetSrc}
        state="needsReview"
        isCurrent={!isOriginalShown}
        onOpen={onShowLocalised}
      />
      <PictureLanguageRow {...other} locale="fr-FR" state="approved" />
      <PictureLanguageRow {...other} locale="ja-JP" state="making" />
      <PictureLanguageRow {...other} locale="es-MX" state="outdated" />
      <PictureLanguageRow {...other} src={null} locale="vi-VN" state="missing" />
    </PictureLanguages>
  );
}
