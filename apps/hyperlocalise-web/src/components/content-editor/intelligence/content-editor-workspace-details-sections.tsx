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
import type { ReactNode } from "react";

import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { ContentEditorDetailsSectionsProvider } from "@/packages/content-editor/describing-keys/details-sections";

/** The Details sections, with the collapsed ones kept in the workspace while there is one. */
export function ContentEditorWorkspaceDetailsSections({
  resetKey,
  standalone,
  children,
}: {
  resetKey: string | null;
  standalone?: boolean;
  children: ReactNode;
}) {
  return (
    <ContentEditorDetailsSectionsProvider
      resetKey={resetKey}
      standalone={standalone}
      store={useOptionalCatWorkspace()?.ui.detailsSections}
      Boundary={ContentEditorSectionErrorBoundary}
    >
      {children}
    </ContentEditorDetailsSectionsProvider>
  );
}
