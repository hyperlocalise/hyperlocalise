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

import { useWorkspaceSavedViews } from "@/components/saved-views/use-workspace-saved-views";
import { SavedViewEditor } from "@/packages/workspace/saving-views/saved-view-editor";
import { ViewToolbarSavedViews } from "@/packages/workspace/saving-views/view-toolbar-saved-views";

import { useGlossaryDetailPageStore } from "../store/glossary-detail-store-context";
import { GLOSSARY_CONCEPTS_TABLE_ID } from "@/packages/glossaries/browsing-concepts/concept-sort";
import { glossaryConceptViewFormat } from "@/packages/glossaries/browsing-concepts/glossary-concept-view-format";

/** The person's saved views of concepts, above the term statuses, and the form for one. */
export const GlossaryConceptSavedViews = observer(function GlossaryConceptSavedViews({
  organizationSlug,
  locales,
}: {
  organizationSlug: string;
  /** The glossary's languages. */
  locales: readonly string[];
}) {
  const { concepts } = useGlossaryDetailPageStore();
  const savedViews = useWorkspaceSavedViews({
    organizationSlug,
    list: "glossary-concepts",
    format: glossaryConceptViewFormat(locales),
    state: concepts.listState,
    onOpen: (state) => concepts.openListState(state),
    tableId: GLOSSARY_CONCEPTS_TABLE_ID,
  });
  return (
    <>
      <ViewToolbarSavedViews savedViews={savedViews} />
      <SavedViewEditor savedViews={savedViews} />
    </>
  );
});
