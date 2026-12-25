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
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FormattedDate, FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { RelativeTime } from "@/components/ui/relative-time";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetBody,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Text, TypographyP } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { LockedNote } from "@/components/ui/locked";
import { useAction } from "@/hooks/use-action";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import {
  parseMemoryEntryReviewStatus,
  type MemoryEntryReviewStatus,
} from "@/packages/memories/describing-entries/memory-entry";
import { MemoryEntryOrigin } from "@/packages/memories/describing-entries/memory-entry-origin";
import {
  MemoryEntryReviewBadge,
  MemoryEntryReviewField,
} from "@/packages/memories/describing-entries/memory-entry-review";
import { memoryLocaleOptions } from "@/packages/memories/describing-entries/memory-locale-options";

import { PlaceholderCheck } from "./checking-placeholders/placeholder-check";
import type {
  MemoryEntryActor,
  MemoryEntryChanges,
  MemoryEntryDetails,
  MemoryEntrySaveResult,
} from "./memory-entry-details";
import { MemoryEntryLocaleField } from "./memory-entry-locale-field";
import { memoryEntrySheetMessages as messages } from "./memory-entry-sheet.messages";
import { MemoryEntryHistory } from "./tracing-changes/memory-entry-history";
import { FloppyDiskIcon, PencilSimpleIcon } from "@phosphor-icons/react";

type EntryForm = {
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
  reviewStatus: MemoryEntryReviewStatus;
  context: string;
};

/** In the order an entry goes through them. */
const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;

function formFromDetail(detail: MemoryEntryDetails): EntryForm {
  return {
    sourceLocale: detail.memoryEntry.sourceLocale,
    targetLocale: detail.memoryEntry.targetLocale,
    sourceText: detail.memoryEntry.sourceText,
    targetText: detail.memoryEntry.targetText,
    reviewStatus: parseMemoryEntryReviewStatus(detail.memoryEntry.reviewStatus),
    context: detail.provenance.context ?? "",
  };
}

/** Metadata the sheet shows under a name of its own. */
const NAMED_METADATA = ["context", "segmentKey", "sourcePath"];

function metadataText(detail: MemoryEntryDetails | undefined, key: string) {
  const value = detail?.memoryEntry.metadata[key];
  return typeof value === "string" && value !== "" ? value : undefined;
}

function DetailRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Box display="grid" spacing="0.25u">
      <TypographyP size="xsmall" weight="medium" tone="subtle">
        {label}
      </TypographyP>
      <TypographyP size="small">{children}</TypographyP>
    </Box>
  );
}

/** How often the entry was suggested. Nothing while nobody counts. */
function EntryUsage({ detail }: { detail: MemoryEntryDetails }) {
  const { usage, memoryEntry } = detail;
  if (!usage) return null;
  const count = memoryEntry.suggestedCount ?? 0;
  const since = usage.countedSince;
  return (
    <Box tagName="section" display="grid" spacing="0.25u">
      <TypographyP size="small" weight="medium">
        <FormattedMessage {...messages.usageTitle} />
      </TypographyP>
      <TypographyP size="small">
        {count > 0 ? (
          <>
            <FormattedMessage {...messages.usageCount} values={{ count }} />
            {" · "}
            <FormattedMessage
              {...messages.usageLast}
              values={{ when: <RelativeTime value={memoryEntry.lastSuggestedAt} /> }}
            />
          </>
        ) : (
          <FormattedMessage {...messages.usageNone} />
        )}
      </TypographyP>
      {since && Date.parse(memoryEntry.createdAt) < Date.parse(since) ? (
        <TypographyP size="xsmall" tone="subtle">
          <FormattedMessage
            {...messages.usageSince}
            values={{ date: <FormattedDate value={since} dateStyle="medium" /> }}
          />
        </TypographyP>
      ) : null}
    </Box>
  );
}

function ProvenanceRow({
  label,
  actor,
  empty,
}: {
  label: ReactNode;
  actor: MemoryEntryActor;
  empty: string;
}) {
  if (!actor.at && !actor.displayName && !actor.userId) {
    return (
      <Box display="grid" spacing="0.25u">
        <TypographyP size="xsmall" weight="medium" tone="subtle">
          {label}
        </TypographyP>
        <TypographyP size="small" tone="subtle">
          {empty}
        </TypographyP>
      </Box>
    );
  }

  return (
    <Box display="grid" spacing="0.25u">
      <TypographyP size="xsmall" weight="medium" tone="subtle">
        {label}
      </TypographyP>
      <TypographyP size="small">
        {actor.displayName ?? empty}
        {actor.at ? (
          <>
            {" · "}
            <FormattedDate
              value={actor.at}
              year="numeric"
              month="short"
              day="numeric"
              hour="numeric"
              minute="2-digit"
            />
          </>
        ) : null}
      </TypographyP>
    </Box>
  );
}

/** One entry of a memory in a panel: read it, change it, and bring back an earlier version. */
export function MemoryEntrySheet({
  entryId,
  detail,
  isLoading,
  isFetching,
  isError,
  onRetry,
  localeCoverage,
  projects = [],
  canEdit: canEditMemory,
  canReview: canReviewMemory,
  open,
  onOpenChange,
  onOpenVariant,
  onSave,
  onRestore,
  startInEditMode = false,
}: {
  entryId: string | null;
  /** Nothing until the entry has loaded. */
  detail?: MemoryEntryDetails;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  /** Loads the entry again, also when someone else has changed it. */
  onRetry: () => void;
  localeCoverage: readonly string[];
  /** The projects that use the memory, to name the one the entry came from. */
  projects?: readonly { projectId: string; projectName: string }[];
  canEdit: boolean;
  /** Reviewers who cannot edit the memory can still change an entry's review state. */
  canReview: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenVariant: (entryId: string) => void;
  /** Rejects with the reason. `detail` has the new entry once this is over. */
  onSave: (changes: MemoryEntryChanges) => Promise<MemoryEntrySaveResult>;
  onRestore: (version: number) => Promise<MemoryEntrySaveResult>;
  startInEditMode?: boolean;
}) {
  const intl = useIntl();
  const [isEditing, setIsEditing] = useState(startInEditMode);
  const saveFailure = useFailureNotice();
  const restoreFailure = useFailureNotice();
  const clearSaveFailure = saveFailure.clear;
  const clearRestoreFailure = restoreFailure.clear;
  const [staleConflict, setStaleConflict] = useState(false);
  // Stays after the restore is over, because its failure shows under that version.
  const [restoringVersion, setRestoringVersion] = useState<number>();
  const [form, setForm] = useState<EntryForm | null>(null);
  const targetRef = useRef<HTMLTextAreaElement>(null);

  const canEdit = Boolean(canEditMemory && detail?.capabilities.canEdit);
  const canReview = Boolean(canReviewMemory && detail?.capabilities.canEdit);
  const canChange = canEdit || canReview;

  useEffect(() => {
    if (!detail) {
      return;
    }
    setForm(formFromDetail(detail));
    setStaleConflict(false);
    setIsEditing(startInEditMode && canChange);
  }, [canChange, detail, startInEditMode]);

  // A failure belongs to the entry it happened on.
  useEffect(() => {
    clearSaveFailure();
    clearRestoreFailure();
  }, [clearRestoreFailure, clearSaveFailure, entryId, open]);

  const localeOptions = useMemo(
    () =>
      memoryLocaleOptions([
        ...localeCoverage,
        detail?.memoryEntry.sourceLocale,
        detail?.memoryEntry.targetLocale,
        form?.sourceLocale,
        form?.targetLocale,
      ]),
    [
      detail?.memoryEntry.sourceLocale,
      detail?.memoryEntry.targetLocale,
      form?.sourceLocale,
      form?.targetLocale,
      localeCoverage,
    ],
  );

  const done = useDoneMark();
  const saveEntry = useAction<EntryForm, MemoryEntrySaveResult>({
    onStart: saveFailure.clear,
    run: ({ reviewStatus, ...values }) =>
      onSave({
        reviewStatus,
        ...(canEdit
          ? {
              content: {
                sourceLocale: values.sourceLocale.trim(),
                targetLocale: values.targetLocale.trim(),
                sourceText: values.sourceText.trim(),
                targetText: values.targetText.trim(),
                context: values.context.trim(),
              },
            }
          : {}),
      }),
    onDone: (result) => {
      setStaleConflict(result === "stale");
      if (result === "stale") return;
      setIsEditing(false);
      done.show(intl.formatMessage(doneMarkMessages.saved), "entry");
    },
    onFail: (_values, error) => saveFailure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const restoreVersion = useAction<number, MemoryEntrySaveResult>({
    onStart: restoreFailure.clear,
    run: onRestore,
    onDone: (result, version) => {
      if (result === "stale") {
        setStaleConflict(true);
        return;
      }
      done.show(intl.formatMessage(doneMarkMessages.restored), `version-${version}`);
    },
    onFail: (_version, error) =>
      restoreFailure.show(intl.formatMessage(messages.restoreFailed), error),
  });

  const projectId = metadataText(detail, "projectId");
  const projectName = projects.find((project) => project.projectId === projectId)?.projectName;
  const segmentKey = metadataText(detail, "segmentKey");
  const sourcePath = metadataText(detail, "sourcePath");
  const metadataEntries = Object.entries(detail?.memoryEntry.metadata ?? {}).filter(
    ([key, value]) =>
      !NAMED_METADATA.includes(key) &&
      !(key === "projectId" && projectName) &&
      value !== undefined &&
      value !== null &&
      value !== "",
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="xl" aria-busy={isFetching}>
        <SheetHeader>
          <SheetTitle>
            <FormattedMessage {...messages.title} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...messages.description} />
          </SheetDescription>
        </SheetHeader>

        <SheetBody>
          <Box display="grid" spacing="3u">
            {isLoading ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.loading} />
              </TypographyP>
            ) : null}

            {isError ? (
              <LoadError title={<FormattedMessage {...messages.error} />} onRetry={onRetry} />
            ) : null}

            {detail && form ? (
              <>
                {staleConflict ? (
                  <Alert>
                    <AlertDescription spacing="1u">
                      <FormattedMessage {...messages.staleConflict} />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setStaleConflict(false);
                          onRetry();
                        }}
                      >
                        <FormattedMessage {...messages.loadLatest} />
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}

                {!canEdit ? (
                  <LockedNote
                    kind="viewOnly"
                    title={canReview ? <FormattedMessage {...messages.textViewOnly} /> : undefined}
                  >
                    <FormattedMessage
                      {...(canReview
                        ? messages.canStillReview
                        : detail.capabilities.readOnlyReason === "external_tms"
                          ? messages.changeInTms
                          : messages.askToChange)}
                    />
                  </LockedNote>
                ) : null}

                <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                  <MemoryEntryReviewBadge status={detail.memoryEntry.reviewStatus} />
                  <Text tagName="span" size="xsmall">
                    <MemoryEntryOrigin origin={detail.provenance.origin} />
                  </Text>
                  {detail.provenance.provider ? (
                    <Badge variant="outline">{detail.provenance.provider}</Badge>
                  ) : null}
                </Row>

                {isEditing && canEdit ? (
                  <Box display="grid" spacing="1.5u">
                    <MemoryEntryLocaleField
                      label={intl.formatMessage(messages.sourceLocaleLabel)}
                      value={form.sourceLocale}
                      locales={localeOptions}
                      onValueChange={(locale) =>
                        setForm((current) =>
                          current ? { ...current, sourceLocale: locale } : current,
                        )
                      }
                    />
                    <MemoryEntryLocaleField
                      label={intl.formatMessage(messages.targetLocaleLabel)}
                      value={form.targetLocale}
                      locales={localeOptions}
                      onValueChange={(locale) =>
                        setForm((current) =>
                          current ? { ...current, targetLocale: locale } : current,
                        )
                      }
                    />
                    <Field density="compact">
                      <FieldLabel>
                        <FormattedMessage {...messages.sourceTextLabel} />
                      </FieldLabel>
                      <Textarea
                        dir="auto"
                        lang={contentLang(form.sourceLocale)}
                        value={form.sourceText}
                        onChange={(event) =>
                          setForm((current) =>
                            current ? { ...current, sourceText: event.target.value } : current,
                          )
                        }
                      />
                    </Field>
                    <Field density="compact">
                      <FieldLabel>
                        <FormattedMessage {...messages.targetTextLabel} />
                      </FieldLabel>
                      <Textarea
                        ref={targetRef}
                        dir="auto"
                        lang={contentLang(form.targetLocale)}
                        value={form.targetText}
                        onChange={(event) =>
                          setForm((current) =>
                            current ? { ...current, targetText: event.target.value } : current,
                          )
                        }
                      />
                    </Field>
                    <PlaceholderCheck
                      source={form.sourceText}
                      target={form.targetText}
                      targetRef={targetRef}
                      onTargetChange={(targetText) =>
                        setForm((current) => (current ? { ...current, targetText } : current))
                      }
                    />
                    <Field density="compact">
                      <FieldLabel>
                        <FormattedMessage {...messages.contextLabel} />
                      </FieldLabel>
                      <Textarea
                        value={form.context}
                        onChange={(event) =>
                          setForm((current) =>
                            current ? { ...current, context: event.target.value } : current,
                          )
                        }
                      />
                    </Field>
                  </Box>
                ) : (
                  <Box display="grid" spacing="1.5u">
                    <Box>
                      <TypographyP size="xsmall" weight="medium" tone="subtle">
                        <FormattedMessage {...messages.sourceTextLabel} />
                      </TypographyP>
                      <TypographyP
                        size="small"
                        dir="auto"
                        lang={contentLang(detail.memoryEntry.sourceLocale)}
                      >
                        <MessageText text={detail.memoryEntry.sourceText} />
                      </TypographyP>
                      <TypographyP size="xsmall" tone="subtle">
                        <Language locale={detail.memoryEntry.sourceLocale} />
                      </TypographyP>
                    </Box>
                    <Box>
                      <TypographyP size="xsmall" weight="medium" tone="subtle">
                        <FormattedMessage {...messages.targetTextLabel} />
                      </TypographyP>
                      <TypographyP
                        size="small"
                        dir="auto"
                        lang={contentLang(detail.memoryEntry.targetLocale)}
                      >
                        <MessageText text={detail.memoryEntry.targetText} />
                      </TypographyP>
                      <TypographyP size="xsmall" tone="subtle">
                        <Language locale={detail.memoryEntry.targetLocale} />
                      </TypographyP>
                    </Box>
                    <Box>
                      <TypographyP size="xsmall" weight="medium" tone="subtle">
                        <FormattedMessage {...messages.contextLabel} />
                      </TypographyP>
                      <TypographyP size="small">
                        {detail.provenance.context ?? intl.formatMessage(messages.contextEmpty)}
                      </TypographyP>
                    </Box>
                  </Box>
                )}

                {isEditing && canChange ? (
                  <MemoryEntryReviewField
                    value={form.reviewStatus}
                    options={REVIEW_STATUSES}
                    savedStatus={parseMemoryEntryReviewStatus(detail.memoryEntry.reviewStatus)}
                    onValueChange={(reviewStatus) =>
                      setForm((current) => (current ? { ...current, reviewStatus } : current))
                    }
                  />
                ) : null}

                <EntryUsage detail={detail} />

                <Box tagName="section" display="grid" spacing="1.5u">
                  <TypographyP size="small" weight="medium">
                    <FormattedMessage {...messages.provenanceTitle} />
                  </TypographyP>
                  <Box display="grid" spacing="1.5u">
                    <Box display="grid" spacing="0.25u">
                      <TypographyP size="xsmall" weight="medium" tone="subtle">
                        <FormattedMessage {...messages.originLabel} />
                      </TypographyP>
                      <Text tagName="span" size="small">
                        <MemoryEntryOrigin origin={detail.provenance.origin} />
                      </Text>
                    </Box>
                    {detail.provenance.provider ? (
                      <Box display="grid" spacing="0.25u">
                        <TypographyP size="xsmall" weight="medium" tone="subtle">
                          <FormattedMessage {...messages.providerLabel} />
                        </TypographyP>
                        <TypographyP size="small">{detail.provenance.provider}</TypographyP>
                      </Box>
                    ) : null}
                    {detail.provenance.importBatchId ? (
                      <Box display="grid" spacing="0.25u">
                        <TypographyP size="xsmall" weight="medium" tone="subtle">
                          <FormattedMessage {...messages.importBatchLabel} />
                        </TypographyP>
                        <TypographyP size="small">{detail.provenance.importBatchId}</TypographyP>
                      </Box>
                    ) : null}
                    {segmentKey ? (
                      <DetailRow label={<FormattedMessage {...messages.keyLabel} />}>
                        {segmentKey}
                      </DetailRow>
                    ) : null}
                    {projectName ? (
                      <DetailRow label={<FormattedMessage {...messages.projectLabel} />}>
                        {projectName}
                      </DetailRow>
                    ) : null}
                    {sourcePath ? (
                      <DetailRow label={<FormattedMessage {...messages.fileLabel} />}>
                        {sourcePath}
                      </DetailRow>
                    ) : null}
                    <ProvenanceRow
                      label={<FormattedMessage {...messages.createdLabel} />}
                      actor={detail.provenance.created}
                      empty={intl.formatMessage(messages.unknownActor)}
                    />
                    <ProvenanceRow
                      label={<FormattedMessage {...messages.modifiedLabel} />}
                      actor={detail.provenance.modified}
                      empty={intl.formatMessage(messages.unknownActor)}
                    />
                    <ProvenanceRow
                      label={<FormattedMessage {...messages.reviewedLabel} />}
                      actor={detail.provenance.reviewed}
                      empty={intl.formatMessage(messages.unknownActor)}
                    />
                    <ProvenanceRow
                      label={<FormattedMessage {...messages.importedLabel} />}
                      actor={detail.provenance.imported}
                      empty={intl.formatMessage(messages.unknownActor)}
                    />
                    <ProvenanceRow
                      label={<FormattedMessage {...messages.providerSuppliedLabel} />}
                      actor={detail.provenance.providerSupplied}
                      empty={intl.formatMessage(messages.unknownActor)}
                    />
                  </Box>
                </Box>

                {metadataEntries.length > 0 ? (
                  <Box tagName="section" display="grid" spacing="1u">
                    <TypographyP size="small" weight="medium">
                      <FormattedMessage {...messages.metadataTitle} />
                    </TypographyP>
                    {metadataEntries.map(([key, value]) => (
                      <Box key={key} display="grid" spacing="0.25u">
                        <TypographyP size="xsmall" weight="medium" tone="subtle">
                          {key}
                        </TypographyP>
                        <TypographyP size="small">
                          {typeof value === "string" ? value : JSON.stringify(value)}
                        </TypographyP>
                      </Box>
                    ))}
                  </Box>
                ) : null}

                <Box tagName="section" display="grid" spacing="1u">
                  <TypographyP size="small" weight="medium">
                    <FormattedMessage {...messages.variantsTitle} />
                  </TypographyP>
                  {detail.variants.length === 0 ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...messages.variantsEmpty} />
                    </TypographyP>
                  ) : (
                    detail.variants.map((variant) => (
                      <button
                        key={variant.id}
                        type="button"
                        className="rounded-lg border border-border px-3 py-2 text-start"
                        onClick={() => onOpenVariant(variant.id)}
                      >
                        <TypographyP size="small" weight="medium">
                          <FormattedMessage
                            {...messages.openVariant}
                            values={{
                              targetLocale: formatLocaleOptionLabel(intl, variant.targetLocale),
                            }}
                          />
                        </TypographyP>
                        <TypographyP size="xsmall" tone="subtle">
                          <Text
                            tagName="span"
                            size="inherit"
                            dir="auto"
                            lang={contentLang(variant.targetLocale)}
                          >
                            <MessageText text={variant.targetText} />
                          </Text>
                          {variant.context ? ` · ${variant.context}` : ""}
                        </TypographyP>
                      </button>
                    ))
                  )}
                </Box>

                <MemoryEntryHistory
                  events={detail.auditEvents}
                  // The form holds the texts of the current version, so it goes first.
                  canRestore={canEdit && !isEditing && !staleConflict}
                  isRestoring={restoreVersion.isPending}
                  onRestore={(version) => {
                    setRestoringVersion(version);
                    restoreVersion.start(version);
                  }}
                  failedVersion={restoringVersion}
                  failure={restoreFailure.notice}
                  restoredMarkAt={(version) => done.markAt(`version-${version}`)}
                />
              </>
            ) : null}
          </Box>
        </SheetBody>

        <SheetFooter>
          {saveFailure.notice}
          {canChange && detail && form ? (
            isEditing ? (
              <Row spacing="1u" width="auto">
                <Button
                  type="button"
                  disabled={
                    !form.sourceText.trim() ||
                    !form.targetText.trim() ||
                    saveEntry.isPending ||
                    staleConflict
                  }
                  onClick={() => saveEntry.start(form)}
                >
                  <FloppyDiskIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.save} />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setForm(formFromDetail(detail));
                    setIsEditing(false);
                    setStaleConflict(false);
                    saveFailure.clear();
                  }}
                >
                  <FormattedMessage {...messages.cancel} />
                </Button>
              </Row>
            ) : (
              <Button type="button" done={done.labelAt("entry")} onClick={() => setIsEditing(true)}>
                <PencilSimpleIcon data-icon="inline-start" />
                <FormattedMessage {...(canEdit ? messages.edit : messages.changeReviewState)} />
              </Button>
            )
          ) : (
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              <FormattedMessage {...messages.close} />
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
