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
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

import { ContentEditorPushFilesDialog } from "@/packages/content-editor/pushing-to-tools/push-dialog";
import type {
  ContentEditorPushCandidate,
  ContentEditorPushItem,
} from "@/packages/content-editor/pushing-to-tools/push-tool";

import type { ContentEditorPushConnector } from "./content-editor-push-connector";

/** Loads the files that an automation can push, for people to pick from. */
export function ContentEditorPushDialog<
  Item extends ContentEditorPushItem,
  Candidate extends ContentEditorPushCandidate,
>({
  connector,
  open,
  organizationSlug,
  candidates,
  ...dialog
}: {
  connector: ContentEditorPushConnector<Item, Candidate>;
  open: boolean;
  organizationSlug: string;
  /** The file that is open in the editor. It starts selected when it can be pushed. */
  sourcePath: string | null;
  candidates: readonly Candidate[];
  pending: boolean;
  failure: ReactNode;
  logo: ReactNode;
  onOpenChange: (open: boolean) => void;
  onConfirm: (input: { automationId: string; sourcePaths: string[] }) => void;
}) {
  const firstAutomationId = candidates[0]?.automationId ?? "";
  const [selectedAutomationId, setSelectedAutomationId] = useState(firstAutomationId);

  useEffect(() => {
    if (open) setSelectedAutomationId(firstAutomationId);
  }, [open, firstAutomationId]);

  const automation =
    candidates.find((candidate) => candidate.automationId === selectedAutomationId) ??
    candidates[0];
  const automationId = automation?.automationId ?? "";

  const itemsQuery = useQuery({
    queryKey: connector.items.queryKey(organizationSlug, automationId),
    queryFn: () => connector.items.fetch({ organizationSlug, automationId }),
    enabled: open && automationId.length > 0,
  });

  return (
    <ContentEditorPushFilesDialog
      {...dialog}
      tool={connector}
      open={open}
      candidates={candidates}
      automation={automation}
      onAutomationChange={setSelectedAutomationId}
      items={itemsQuery.data}
      isLoading={itemsQuery.isLoading}
      failed={itemsQuery.isError}
      onRetry={() => void itemsQuery.refetch()}
      isRefreshing={itemsQuery.isRefetching}
      onRefresh={() => void itemsQuery.refetch()}
    />
  );
}
