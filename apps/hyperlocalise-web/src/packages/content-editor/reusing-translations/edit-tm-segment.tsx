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
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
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
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { Language } from "@/components/ui/language";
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
  const [pickedRecordKey, setPickedRecordKey] = useState<string | null>(null);
  const [segment, setSegment] = useState<ContentEditorTmSegment | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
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
        setLoadError(
          error instanceof Error
            ? error.message
            : intl.formatMessage(editTmSegmentMessages.editTmSegmentLoadFailed),
        );
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [requests, intl, segmentRef]);

  const sourceText = segment ? (drafts[draftKey(segment.source)] ?? segment.source.text) : "";
  const targetRecords = segment?.records.filter((record) => !record.isSource) ?? [];
  const activeLocaleRecord = findTmRecordForLocale(targetRecords, activeTargetLocale);
  const pickedRecord =
    activeLocaleRecord ??
    targetRecords.find((record) => draftKey(record) === pickedRecordKey) ??
    targetRecords[0];

  async function handleSave() {
    if (!segment) {
      return;
    }
    if (!sourceText.trim()) {
      setFormError(intl.formatMessage(editTmSegmentMessages.editTmSegmentSourceRequired));
      return;
    }

    setIsSaving(true);
    setFormError(null);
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
      setFormError(
        error instanceof Error
          ? error.message
          : intl.formatMessage(editTmSegmentMessages.editTmSegmentSaveFailed),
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
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent size="lg" scroll="body">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...editTmSegmentMessages.editTmSegment} />
            </DialogTitle>
          </DialogHeader>
          {loadError ? (
            <Text size="small" tone="critical">
              {loadError}
            </Text>
          ) : !segment ? (
            <Box display="flex" alignX="center" paddingY="4u">
              <Spinner size="lg" />
            </Box>
          ) : (
            <DialogBody>
              <FieldGroup>
                <TmSegmentRecordField
                  record={segment.source}
                  value={sourceText}
                  onChange={(value) =>
                    setDrafts((current) => ({ ...current, [draftKey(segment.source)]: value }))
                  }
                />
                {!activeLocaleRecord && targetRecords.length > 1 && pickedRecord ? (
                  <Field>
                    <FieldLabel htmlFor="tm-segment-target-locale">
                      <FormattedMessage {...editTmSegmentMessages.editTmSegmentTargetLocale} />
                    </FieldLabel>
                    <Select
                      value={draftKey(pickedRecord)}
                      onValueChange={(value) => {
                        if (typeof value === "string") {
                          setPickedRecordKey(value);
                        }
                      }}
                    >
                      <SelectTrigger id="tm-segment-target-locale" width="full">
                        <SelectValue>
                          <Language locale={pickedRecord.locale} show="name" />
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {targetRecords.map((record) => (
                          <SelectItem key={draftKey(record)} value={draftKey(record)}>
                            <Language locale={record.locale} show="name" />
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                ) : null}
                {pickedRecord ? (
                  <TmSegmentRecordField
                    key={draftKey(pickedRecord)}
                    record={pickedRecord}
                    value={drafts[draftKey(pickedRecord)] ?? pickedRecord.text}
                    onChange={(value) =>
                      setDrafts((current) => ({ ...current, [draftKey(pickedRecord)]: value }))
                    }
                    onDelete={match.canDelete ? () => setPendingDelete(pickedRecord) : undefined}
                  />
                ) : null}
                {formError ? (
                  <Text size="small" tone="critical">
                    {formError}
                  </Text>
                ) : null}
              </FieldGroup>
            </DialogBody>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              <FormattedMessage {...editTmSegmentMessages.editTmSegmentCancel} />
            </Button>
            <Button
              type="button"
              onClick={() => void handleSave()}
              pending={isSaving}
              disabled={!segment}
            >
              <FloppyDiskIcon data-icon="inline-start" />
              <FormattedMessage {...editTmSegmentMessages.editTmSegmentSave} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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

function TmSegmentRecordField({
  record,
  value,
  onChange,
  onDelete,
}: {
  record: ContentEditorTmSegmentRecord;
  value: string;
  onChange: (value: string) => void;
  onDelete?: () => void;
}) {
  const intl = useIntl();
  const id = `tm-segment-${record.id}-${record.locale}`;
  return (
    <Field>
      <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
        <FieldLabel htmlFor={id}>
          <Language locale={record.locale} show="name" />
        </FieldLabel>
        {onDelete ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={intl.formatMessage(editTmSegmentMessages.deleteTmLocale)}
            onClick={onDelete}
          >
            <TrashIcon className="size-4" />
          </Button>
        ) : null}
      </Row>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        rows={3}
        maxHeight="medium"
      />
    </Field>
  );
}
