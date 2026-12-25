/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { vi } from "vite-plus/test";

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import type { CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";

import { MultilingualDrafts } from "../../multilingual/store/content-editor-multilingual-drafts-store";
import {
  ContentEditorGroupVariantsController,
  type ContentEditorGroupVariantsPorts,
  type ContentEditorGroupVariantsServices,
} from "./content-editor-group-variants-controller";

export const segment = {
  id: "k1",
  key: "member.a",
  sourceText: "Member",
  targetLocale: "fr",
} as ContentEditorSegment;

export const occurrence = (id: string, isLocked = false) => ({
  id,
  key: `member.${id}`,
  sourcePath: "a.json",
  isLocked,
});

export const variants: CatGroupVariant[] = [
  { text: "Membre", isApproved: true, occurrences: [occurrence("k1"), occurrence("k3", true)] },
  { text: "Adhérent", isApproved: false, occurrences: [occurrence("k2")] },
];

/** A row's controller with its checks running, as when its variant list is on screen. */
export function createGroup({
  services,
  input = variants,
  groupSegment = segment,
  locale = "fr",
  ...ports
}: Partial<ContentEditorGroupVariantsPorts> & {
  services?: ContentEditorGroupVariantsServices | (() => ContentEditorGroupVariantsServices);
  input?: CatGroupVariant[];
  groupSegment?: ContentEditorSegment;
  locale?: string;
} = {}) {
  const drafts = new MultilingualDrafts();
  const controller = new ContentEditorGroupVariantsController({
    segment: groupSegment,
    locale,
    projectId: "p1",
    variants: input,
    drafts,
    ports: {
      canEdit: true,
      saveVariant: vi.fn().mockResolvedValue(undefined),
      saveFailedMessage: "Couldn't save the translation.",
      ...ports,
    },
    services: typeof services === "function" ? services : () => services ?? {},
  });
  controller.attach();
  return { controller, group: controller.store, drafts };
}
