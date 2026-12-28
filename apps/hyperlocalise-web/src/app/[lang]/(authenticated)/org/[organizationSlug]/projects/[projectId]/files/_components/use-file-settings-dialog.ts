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
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { ApiResponseError } from "@/lib/api-error";
import type { FileSettingsDialogProps } from "@/packages/files/changing-files/file-settings-dialog-props";

/** What each dialog with the settings of a file gets from the page. */
export type ProjectFileSettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  branch?: string | null;
  onSaved?: () => void;
};

/** Loads and saves the settings of a file, for a dialog that shows them. */
export function useFileSettingsDialog<Settings, Saved = Settings>({
  open,
  onOpenChange,
  onSaved,
  queryKey,
  load,
  save,
  loadFailed,
  saveFailed,
  refreshes,
}: Pick<ProjectFileSettingsDialogProps, "open" | "onOpenChange" | "onSaved"> & {
  queryKey: QueryKey;
  load: () => Promise<Settings>;
  save: (settings: Saved) => Promise<void>;
  loadFailed: string;
  saveFailed: string;
  /** What else shows these settings, or changes with them. */
  refreshes: readonly QueryKey[];
}): FileSettingsDialogProps<Settings, Saved> {
  const queryClient = useQueryClient();
  const failure = useFailureNotice();

  const settings = useQuery({
    queryKey,
    enabled: open,
    queryFn: async () => {
      try {
        return await load();
      } catch (error) {
        if (error instanceof ApiResponseError) {
          throw error;
        }
        throw new Error(loadFailed, { cause: error instanceof Error ? error : undefined });
      }
    },
  });

  const saving = useMutation({
    onMutate: failure.clear,
    mutationFn: save,
    onSuccess: async () => {
      await Promise.all(
        [queryKey, ...refreshes].map((key) => queryClient.invalidateQueries({ queryKey: key })),
      );
      onOpenChange(false);
      onSaved?.();
    },
    onError: (error: Error) => {
      failure.show(saveFailed, error);
    },
  });

  return {
    open,
    onOpenChange,
    settings: settings.data ?? null,
    loadFailure: settings.isError
      ? {
          reason: settings.error.message,
          retrying: settings.isFetching,
          onRetry: () => void settings.refetch(),
        }
      : null,
    saving: saving.isPending,
    failure: failure.notice,
    onSave: saving.mutate,
  };
}
