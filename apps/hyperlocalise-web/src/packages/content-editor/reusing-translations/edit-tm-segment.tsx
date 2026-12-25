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
import { contentLang } from "@/lib/i18n/content-language";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { useEffect, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { FloppyDiskIcon, PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { editTmSegmentMessages } from "./edit-tm-segment.messages";
import type {
  ContentEditorTmSegmentRef,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";
import { Button } from "@/components/ui/button";
import { FormDialog, FormDialogTextFrame } from "@/components/ui/form-dialog";
import { LoadError } from "@/components/ui/load-error";
import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Spinner } from "@/components/ui/spinner";
import { Language } from "@/components/ui/language";
import { localeDirection } from "@/lib/i18n/locales";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type {
  ContentEditorTmSegment,
  ContentEditorTmSegmentRecord,
  ContentEditorTmSegmentRequests,
} from "./tm-segment";

function draftKey(record: { id: string; locale: string }) {
  return `${record.id}:${record.locale}`;
}

function normalizeLocaleTag(locale: string) {
  return locale.trim().replaceAll("_", "-").toLowerCase();
}

/** Exact tag match first, then a unique primary-language match (`fr` ↔ `fr-FR`). */
export function findTmRecordForLocale(
  records: ContentEditorTmSegmentRecord[],
  locale: string | undefined,
) {
  if (!locale) {
    return undefined;
  }
  const wanted = normalizeLocaleTag(locale);
  const exact = records.find((record) => normalizeLocaleTag(record.locale) === wanted);
  if (exact) {
    return exact;
  }
  const wantedLanguage = wanted.split("-")[0];
  const sameLanguage = records.filter(
    (record) => normalizeLocaleTag(record.locale).split("-")[0] === wantedLanguage,
  );
  return sameLanguage.length === 1 ? sameLanguage[0] : undefined;
}

function draftsFromSegment(segment: ContentEditorTmSegment) {
  const drafts: Record<string, string> = {};
  for (const record of [segment.source, ...segment.records]) {
    drafts[draftKey(record)] = record.text;
  }
  return drafts;
}

/** What the dialog did to an entry. The list of matches says so on the match. */
export type ContentEditorTmSegmentChange = "saved" | "deleted";

export type ContentEditorEditTmSegmentDialogProps = {
  match: ContentEditorTranslationMemoryMatch;
  segmentRef: ContentEditorTmSegmentRef;
  onOpenChange: (open: boolean) => void;
  onMutated?: (change: ContentEditorTmSegmentChange) => void;
};

export function ContentEditorEditTmSegmentButton({
  match,
  renderDialog,
  onMutated,
}: {
  match: ContentEditorTranslationMemoryMatch;
  /** Renders `ContentEditorEditTmSegmentDialog` with the app's requests. */
  renderDialog: (props: ContentEditorEditTmSegmentDialogProps) => ReactNode;
  onMutated?: (change: ContentEditorTmSegmentChange) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);

  if (!match.canEdit || !match.segmentRef) {
    return null;
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"

        aria-label={intl.formatMessage(editTmSegmentMessages.editTmSegment)}
        onClick={() => setOpen(true)}
      >
        <PencilSimpleIcon className="size-4" />
      </Button>
      {open
        ? renderDialog({ match, segmentRef: match.segmentRef, onOpenChange: setOpen, onMutated })
        : null}
    </>
  );
}

export const ContentEditorEditTmSegmentDialog = observer(function ContentEditorEditTmSegmentDialog({
  match,
  segmentRef,
  requests,
  onOpenChange,
  onMutated,
}: ContentEditorEditTmSegmentDialogProps & { requests: ContentEditorTmSegmentRequests }) {
  const intl = useIntl();
  const activeTargetLocale = requests.targetLocale();
  const [pickedLocale, setPickedLocale] = useState<string | null>(null);
  const [segment, setSegment] = useState<ContentEditorTmSegment | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadCount, setLoadCount] = useState(0);
  const [triedToSave, setTriedToSave] = useState(false);
  const saveFailure = useFailureNotice();
  const [isSaving, setIsSaving] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<
    ContentEditorTmSegment["records"][number] | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const next = await requests.load(segmentRef);
        if (cancelled) {
          return;
        }
        setSegment(next);
        setDrafts(draftsFromSegment(next));
      } catch (error) {
        if (cancelled) {
          return;
        }
        setLoadError(error instanceof Error ? error.message : "");
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [requests, segmentRef, loadCount]);

  const sourceText = segment ? (drafts[draftKey(segment.source)] ?? segment.source.text) : "";
  const targetRecords = segment?.records.filter((record) => !record.isSource) ?? [];
  const activeLocaleRecord = findTmRecordForLocale(targetRecords, activeTargetLocale);
  const pickedRecord =
    activeLocaleRecord ??
    targetRecords.find((record) => record.locale === pickedLocale) ??
    targetRecords[0];

  function changeDraft(record: ContentEditorTmSegmentRecord, value: string) {
    setDrafts((current) => ({ ...current, [draftKey(record)]: value }));
  }

  async function handleSave() {
    if (!segment) {
      return;
    }
    setTriedToSave(true);
    if (!sourceText.trim()) return;

    setIsSaving(true);
    saveFailure.clear();
    try {
      await requests.save(segmentRef, {
        sourceText,
        records: segment.records
          .filter((record) => !record.isSource)
          .map((record) => ({
            id: record.id,
            text: drafts[draftKey(record)] ?? record.text,
            expectedVersion: record.version ?? 1,
          })),
      });
      onOpenChange(false);
      onMutated?.("saved");
    } catch (error) {
      saveFailure.show(
        intl.formatMessage(editTmSegmentMessages.editTmSegmentSaveFailed),
        error instanceof Error ? error.message : undefined,
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!segment || !pendingDelete) {
      return;
    }
    setDeleteError(null);
    setIsDeleting(true);
    try {
      await requests.removeRecord(segmentRef, pendingDelete.id);
      setPendingDelete(null);
      onOpenChange(false);
      onMutated?.("deleted");
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <FormDialog
        open
        onOpenChange={(open) => {
          if (!isSaving) onOpenChange(open);
        }}
        size="2xl"
        title={<FormattedMessage {...editTmSegmentMessages.editTmSegment} />}
        description={<FormattedMessage {...editTmSegmentMessages.editTmSegmentDescription} />}
        showDescription
        failure={saveFailure.notice}
        otherAction={
          pickedRecord && match.canDelete ? (
            <Button
              type="button"
              variant="ghost"
              tone="critical"
              disabled={isSaving}
              onClick={() => setPendingDelete(pickedRecord)}
            >
              <TrashIcon data-icon="inline-start" />
              <FormattedMessage {...editTmSegmentMessages.deleteTmLocaleConfirm} />
            </Button>
          ) : null
        }
        submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...editTmSegmentMessages.editTmSegmentSave} />}
        submitDisabled={!segment}
        pending={isSaving}
        onSubmit={() => void handleSave()}
      >
        {loadError !== null ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...editTmSegmentMessages.editTmSegmentLoadFailed} />}
            description={loadError}
            onRetry={() => {
              setLoadError(null);
              setLoadCount((count) => count + 1);
            }}
          />
        ) : !segment ? (
          <Box display="flex" alignX="center" paddingY="4u">
            <Spinner size="lg" />
          </Box>
        ) : (
          <Grid columns={{ small: pickedRecord ? 2 : 1, base: 1 }} spacing="1.5u">
            <FormDialogTextFrame
              heading={<RecordLanguage locale={segment.source.locale} />}
              label={formatLocaleDisplayName(intl, segment.source.locale)}
              lang={contentLang(segment.source.locale)}
              dir={localeDirection(segment.source.locale)}
              error={
                triedToSave && !sourceText.trim()
                  ? intl.formatMessage(editTmSegmentMessages.editTmSegmentSourceRequired)
                  : undefined
              }
              placeholder={intl.formatMessage(editTmSegmentMessages.editTmSegmentSource)}
              value={sourceText}
              disabled={isSaving}
              onValueChange={(value) => changeDraft(segment.source, value)}
            />
            {pickedRecord ? (
              <FormDialogTextFrame
                key={draftKey(pickedRecord)}
                heading={
                  !activeLocaleRecord && targetRecords.length > 1 ? (
                    <LocaleMenu
                      name={intl.formatMessage(editTmSegmentMessages.editTmSegmentTargetLocale)}
                      value={pickedRecord.locale}
                      locales={targetRecords.map((record) => record.locale)}
                      showCaret
                      disabled={isSaving}
                      onValueChange={setPickedLocale}
                    />
                  ) : (
                    <RecordLanguage locale={pickedRecord.locale} />
                  )
                }
                label={formatLocaleDisplayName(intl, pickedRecord.locale)}
                lang={contentLang(pickedRecord.locale)}
                dir={localeDirection(pickedRecord.locale)}
                autoFocus
                placeholder={intl.formatMessage(editTmSegmentMessages.editTmSegmentTranslation)}
                value={drafts[draftKey(pickedRecord)] ?? pickedRecord.text}
                disabled={isSaving}
                onValueChange={(value) => changeDraft(pickedRecord, value)}
              />
            ) : null}
          </Grid>
        )}
      </FormDialog>
      <DeleteDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (open) return;
          setPendingDelete(null);
          setDeleteError(null);
        }}
        title={
          <FormattedMessage
            {...editTmSegmentMessages.deleteTmLocaleTitle}
            values={{
              locale: pendingDelete ? formatLocaleDisplayName(intl, pendingDelete.locale) : "",
            }}
          />
        }
        description={<FormattedMessage {...editTmSegmentMessages.deleteTmLocaleDescription} />}
        confirmLabel={<FormattedMessage {...editTmSegmentMessages.deleteTmLocaleConfirm} />}
        pending={isDeleting}
        failure={
          deleteError === null ? null : (
            <FailureNotice
              title={intl.formatMessage(editTmSegmentMessages.deleteTmLocaleFailed)}
              reason={deleteError}
            />
          )
        }
        onConfirm={() => void handleDelete()}
      />
    </>
  );
});

function RecordLanguage({ locale }: { locale: string }) {
  return (
    <Box paddingX="1u">
      <Language locale={locale} />
    </Box>
  );
}
