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
import { useRef, useState } from "react";
import { useIntl } from "react-intl";

import type { ProjectFileContentEditorSegment } from "@/api/routes/project/project.schema";
import { copyWhenReady } from "@/components/ui/use-copy";
import type { SelectionResult } from "@/components/ui/selection-result";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  wholeTranslationText,
  type WholeTranslationText,
} from "@/lib/projects/content-editor/whole-translation-text";
import {
  failureReason,
  type ContentEditorFailures,
} from "@/packages/content-editor/showing-failures/failures";

import { collectCatFilteredExportRows } from "./content-editor-filtered-export-collect";
import { copyWholeTranslationMessages as messages } from "./copy-whole-translation.messages";

/** Hidden strings are not part of the translated file, and an image or video has no text. */
function hasTextToCopy({ isHidden, contentKind = "text" }: ProjectFileContentEditorSegment) {
  return !isHidden && (contentKind === "text" || contentKind === "document");
}

class NothingToCopyError extends Error {}

async function loadFileText(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Source file answered ${response.status}`);
  return response.text();
}

/**
 * Copies every saved translation of the open file as text, whatever the list is filtered by. Says
 * under the toolbar how many there were, and what is not in the text.
 */
export function useCopyWholeTranslation({
  failures,
  sourceFileUrl,
  ...file
}: {
  failures: ContentEditorFailures;
  /** Where the source file is, for what links and code in its strings look like. */
  sourceFileUrl?: string | null;
  goSvcClient: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  sourceLocale: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  batchNativeTargets: boolean;
  branch?: string | null;
}) {
  const intl = useIntl();
  const [progress, setProgress] = useState<{ completed: number; total?: number } | null>(null);
  const isCopying = useRef(false);

  /** `unsavedCount`: the edits on screen that aren't saved, which the text can't have. */
  const copy = async (unsavedCount: number) => {
    if (isCopying.current) return;
    isCopying.current = true;
    setProgress({ completed: 0 });
    failures.clearPage();
    failures.results.clear();

    const language = formatLocaleDisplayName(intl, file.targetLocale);
    const load = async () => {
      const collected = await collectCatFilteredExportRows({
        ...file,
        search: "",
        queueFilter: "all",
        includeSegment: hasTextToCopy,
        onProgress: (completed, total) => setProgress({ completed, total }),
        intl,
      });
      const rows = collected.kind === "ok" ? collected.rows : [];
      const whole = await wholeTranslationText(
        rows,
        sourceFileUrl ? () => loadFileText(sourceFileUrl) : undefined,
      );
      if (whole.copied === 0) throw new NothingToCopyError();
      return {
        whole,
        readCount: rows.length,
        truncated: collected.kind === "ok" && collected.truncated,
      };
    };
    const resultOf = ({
      whole,
      readCount,
      truncated,
    }: {
      whole: WholeTranslationText;
      readCount: number;
      truncated: boolean;
    }): SelectionResult => {
      const reasons = [
        truncated ? intl.formatMessage(messages.truncated, { count: readCount }) : null,
        unsavedCount > 0 ? intl.formatMessage(messages.unsaved, { count: unsavedCount }) : null,
        whole.incomplete > 0
          ? intl.formatMessage(messages.incomplete, { count: whole.incomplete })
          : null,
      ].filter((reason) => reason !== null);
      return {
        title: intl.formatMessage(messages.copied, { count: whole.copied, language }),
        detail:
          whole.untranslated > 0
            ? intl.formatMessage(messages.untranslated, { count: whole.untranslated })
            : undefined,
        reasons,
      };
    };

    try {
      const loaded = load();
      // Not awaited first: the browser has to see the copy start in the click itself.
      const wasCopied = await copyWhenReady(loaded.then(({ whole }) => whole.text));
      const ready = await loaded;
      if (wasCopied) {
        failures.results.showOnPage(resultOf(ready));
        return;
      }
      failures.results.showOnPage({
        reasons: [intl.formatMessage(messages.ready)],
        action: {
          label: intl.formatMessage(messages.copy),
          onClick: () =>
            void copyWhenReady(Promise.resolve(ready.whole.text)).then((done) => {
              if (done) {
                failures.results.showOnPage(resultOf(ready));
                return;
              }
              failures.results.clear();
              failures.showOnPage({ title: intl.formatMessage(messages.failed) });
            }),
        },
      });
    } catch (error) {
      if (error instanceof NothingToCopyError) {
        failures.results.tellOnPage(intl.formatMessage(messages.nothing, { language }));
        return;
      }
      failures.showOnPage({
        title: intl.formatMessage(messages.failed),
        reason: failureReason(error),
      });
    } finally {
      isCopying.current = false;
      setProgress(null);
    }
  };

  return { copy, progress };
}
