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
import { useQueries } from "@tanstack/react-query";
import type { IntlShape } from "react-intl";
import { toast } from "sonner";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  isTranslationFileImportFinished,
  type TranslationFileImportRecord,
} from "@/lib/projects/files/translation-file-import-state-schema";
import {
  fetchTranslationImport,
  translationImportQueryKey,
} from "@/lib/projects/files/translation-import-client";
import { importTranslationsDialogMessages as messages } from "@/packages/files/importing-translations/import-translations-dialog.messages";
import type {
  StartedTranslationImport,
  TranslationImportResult,
} from "@/packages/files/importing-translations/translation-import-results";

/** How often a running import is read again. */
const IMPORT_POLL_INTERVAL_MS = 2_000;
/** A closed dialog keeps watching its imports this long before it stops. */
const BACKGROUND_WATCH_LIMIT_MS = 15 * 60 * 1_000;

function basename(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Reads each started import again until it finishes. */
export function useTranslationImportResults(input: {
  organizationSlug: string;
  projectId: string;
  imports: readonly StartedTranslationImport[];
}): TranslationImportResult[] {
  const { client: goSvcClient } = useGoSvcClient();
  const queries = useQueries({
    queries: input.imports.map((started) => ({
      queryKey: translationImportQueryKey(
        input.organizationSlug,
        input.projectId,
        started.importId ?? started.key,
      ),
      queryFn: () =>
        fetchTranslationImport(goSvcClient, {
          organizationSlug: input.organizationSlug,
          projectId: input.projectId,
          importId: started.importId as string,
        }),
      enabled: Boolean(started.importId),
      refetchInterval: (query: { state: { data?: TranslationFileImportRecord } }) =>
        query.state.data && isTranslationFileImportFinished(query.state.data.state)
          ? false
          : IMPORT_POLL_INTERVAL_MS,
    })),
  });

  return input.imports.map((started, index) => ({
    ...started,
    state: queries[index]?.data?.state ?? null,
  }));
}

/**
 * Keeps watching imports after their dialog closed and says how each one ended. Plain polling
 * rather than React state, so it outlives the dialog.
 */
export function watchTranslationImportsInBackground(input: {
  client: Pick<GoSvcClient, "project">;
  organizationSlug: string;
  projectId: string;
  imports: readonly StartedTranslationImport[];
  intl: IntlShape;
  onFinished: () => void;
}) {
  const startedAt = Date.now();
  const pending = new Map(
    input.imports
      .filter((started) => started.importId)
      .map((started) => [started.importId as string, started]),
  );

  const tick = async () => {
    for (const [importId, started] of pending) {
      const record = await fetchTranslationImport(input.client, {
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        importId,
      }).catch(() => null);
      if (!record || !isTranslationFileImportFinished(record.state)) continue;

      pending.delete(importId);
      const values = { locale: started.locale, filename: basename(started.sourcePath) };
      if (record.state.status === "imported") {
        // oxlint-disable-next-line hyperlocalise/no-success-toast -- The import ran in the background, and people may be on another page.
        toast.success(
          input.intl.formatMessage(messages.notifyImported, {
            ...values,
            count: record.state.imported,
          }),
        );
      } else {
        toast.error(input.intl.formatMessage(messages.notifyFailed, values));
      }
      input.onFinished();
    }
    if (pending.size > 0 && Date.now() - startedAt < BACKGROUND_WATCH_LIMIT_MS) {
      setTimeout(() => void tick(), IMPORT_POLL_INTERVAL_MS);
    }
  };

  if (pending.size > 0) {
    setTimeout(() => void tick(), IMPORT_POLL_INTERVAL_MS);
  }
}
