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
import { useQueryClient } from "@tanstack/react-query";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { GuidelineSource } from "@/packages/guidelines/linking-notion-pages/guideline-source";
import { GuidelineSourcePanel } from "@/packages/guidelines/linking-notion-pages/guideline-source-panel";

import { guidelineDocumentsQueryKey, withGuidelineFailureReason } from "./guideline-documents";

/** `GuidelineSourcePanel` that checks and unlinks the page of a guideline. */
export function WorkspaceGuidelineSourcePanel({
  organizationSlug,
  guidelineId,
  source,
  canUpdate,
  onUnlinked,
}: {
  organizationSlug: string;
  guidelineId: string;
  source: GuidelineSource;
  canUpdate: boolean;
  /** Once the page has the guideline without its source. */
  onUnlinked: () => void;
}) {
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["guideline-document", organizationSlug] }),
      queryClient.invalidateQueries({ queryKey: guidelineDocumentsQueryKey(organizationSlug) }),
    ]);

  return (
    <GuidelineSourcePanel
      source={source}
      canUpdate={canUpdate}
      onCheck={async () => {
        const check = withGuidelineFailureReason(() =>
          client.guidelines.checkSource(organizationSlug, guidelineId),
        );
        const { document, changed } = await check.catch((error: unknown) => {
          void refresh();
          throw error;
        });
        await refresh();
        if (document.source?.errorCode) return "unreadable";
        return changed ? "changed" : "unchanged";
      }}
      onUnlink={async () => {
        await withGuidelineFailureReason(() =>
          client.guidelines.unlinkSource(organizationSlug, guidelineId),
        );
        void refresh().then(onUnlinked);
      }}
    />
  );
}
