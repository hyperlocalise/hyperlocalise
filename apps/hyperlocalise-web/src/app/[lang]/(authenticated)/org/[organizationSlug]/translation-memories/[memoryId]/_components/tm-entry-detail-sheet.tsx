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
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedDate, FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { useFailureNotice } from "@/components/ui/failure-notice";
import type {
  MemoryEntryActor,
  MemoryEntryDetailResponse,
  MemoryProjectRecord,
} from "@/api/routes/memory/memory.schema";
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
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { TmEntryOrigin } from "./tm-entry-origin";
import { tmEntryDetailMessages as messages } from "./tm-entry-detail.messages";
import {
  fetchTmEntryDetail,
  isStaleMemoryEntryError,
  tmEntryDetailQueryKey,
} from "./tm-entry-detail";
import { TmEntryHistory } from "./tm-entry-history";
import { TmEntryLocaleField } from "./tm-entry-locale-field";
import { TmEntryPlaceholderCheck } from "./tm-entry-placeholder-check";
import {
  parseTmEntryReviewStatus,
  TmEntryReviewBadge,
  TmEntryReviewStateField,
  type TmEntryReviewStatus,
} from "./tm-entry-review-state";
import { buildTmEntryLocaleOptions } from "../store/tm-entry-list-state";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "./tm-entry-search";
import { tmEntryReviewSummaryQueryKey } from "./tm-entry-review";
import { FloppyDiskIcon, PencilSimpleIcon } from "@phosphor-icons/react";

type EntryForm = {
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
  reviewStatus: TmEntryReviewStatus;
  context: string;
};

const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;

function formFromDetail(detail: MemoryEntryDetailResponse): EntryForm {
  return {
    sourceLocale: detail.memoryEntry.sourceLocale,
    targetLocale: detail.memoryEntry.targetLocale,
    sourceText: detail.memoryEntry.sourceText,
    targetText: detail.memoryEntry.targetText,
    reviewStatus: parseTmEntryReviewStatus(detail.memoryEntry.reviewStatus),
    context: detail.provenance.context ?? "",
  };
}

/** Metadata the sheet shows under a name of its own. */
const NAMED_METADATA = ["context", "segmentKey", "sourcePath"];

function metadataText(detail: MemoryEntryDetailResponse | undefined, key: string) {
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

/** How often the entry was suggested. Nothing with a go-svc that does not count yet. */
function EntryUsage({ detail }: { detail: MemoryEntryDetailResponse }) {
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

export function TmEntryDetailSheet({
  organizationSlug,
  memoryId,
  entryId,
  localeCoverage,
  projects = [],
  canEdit: canEditMemory,
  canReview: canReviewMemory,
  open,
  onOpenChange,
  onOpenVariant,
  startInEditMode = false,
}: {
  organizationSlug: string;
  memoryId: string;
  entryId: string | null;
  localeCoverage: string[];
  /** The projects that use the memory, to name the one the entry came from. */
  projects?: MemoryProjectRecord[];
  canEdit: boolean;
  /** Reviewers who cannot edit the memory can still change an entry's review state. */
  canReview: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenVariant: (entryId: string) => void;
  startInEditMode?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [isEditing, setIsEditing] = useState(startInEditMode);
  const saveFailure = useFailureNotice();
  const restoreFailure = useFailureNotice();
  const clearSaveFailure = saveFailure.clear;
  const clearRestoreFailure = restoreFailure.clear;
  const [staleConflict, setStaleConflict] = useState(false);
  const [form, setForm] = useState<EntryForm | null>(null);
  const targetRef = useRef<HTMLTextAreaElement>(null);

  const detailQuery = useQuery({
    queryKey: entryId ? tmEntryDetailQueryKey(organizationSlug, memoryId, entryId) : ["idle"],
    enabled: Boolean(open && entryId),
    queryFn: ({ signal }) =>
      fetchTmEntryDetail({
        client: goSvcClient,
        organizationSlug,
        memoryId,
        entryId: entryId ?? "",
        signal,
        fallbackMessage: intl.formatMessage(messages.error),
      }),
  });

  const detail = detailQuery.data;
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
      buildTmEntryLocaleOptions({
        localeCoverage: [
          ...localeCoverage,
          detail?.memoryEntry.sourceLocale,
          detail?.memoryEntry.targetLocale,
          form?.sourceLocale,
          form?.targetLocale,
        ].filter((locale): locale is string => Boolean(locale)),
      }),
    [
      detail?.memoryEntry.sourceLocale,
      detail?.memoryEntry.targetLocale,
      form?.sourceLocale,
      form?.targetLocale,
      localeCoverage,
    ],
  );

  /** Shows an entry's new state here, and has the list and the draft count read it again. */
  async function showSaved(body: MemoryEntryDetailResponse) {
    if (entryId) {
      queryClient.setQueryData(tmEntryDetailQueryKey(organizationSlug, memoryId, entryId), body);
    }
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: [TM_ENTRY_SEARCH_QUERY_KEY, organizationSlug, memoryId],
      }),
      queryClient.invalidateQueries({
        queryKey: tmEntryReviewSummaryQueryKey(organizationSlug, memoryId),
      }),
    ]);
  }

  const done = useDoneMark();
  const saveEntry = useMutation({
    onMutate: saveFailure.clear,
    mutationFn: async (values: EntryForm) => {
      if (!detail || !entryId) {
        throw new Error(intl.formatMessage(messages.saveFailed));
      }
      const nextMetadata = {
        ...detail.memoryEntry.metadata,
        ...(values.context.trim() ? { context: values.context.trim() } : { context: undefined }),
      };
      const content = {
        sourceLocale: values.sourceLocale.trim(),
        targetLocale: values.targetLocale.trim(),
        sourceText: values.sourceText.trim(),
        targetText: values.targetText.trim(),
        metadata: Object.fromEntries(
          Object.entries(nextMetadata).filter(([, value]) => value !== undefined),
        ),
      };
      try {
        return (await goSvcClient.memory.entries.update(organizationSlug, memoryId, entryId, {
          expectedVersion: detail.memoryEntry.version,
          reviewStatus: values.reviewStatus,
          ...(canEdit ? content : {}),
        })) as MemoryEntryDetailResponse;
      } catch (error) {
        if (isStaleMemoryEntryError(error)) {
          throw error;
        }
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (body) => {
      await showSaved(body);
      setIsEditing(false);
      setStaleConflict(false);
      done.show(intl.formatMessage(doneMarkMessages.saved), "entry");
    },
    onError: (error) => {
      if (isStaleMemoryEntryError(error)) {
        setStaleConflict(true);
        return;
      }
      saveFailure.show(intl.formatMessage(messages.saveFailed), error);
    },
  });

  const restoreVersion = useMutation({
    onMutate: restoreFailure.clear,
    mutationFn: async (version: number) => {
      if (!detail || !entryId) {
        throw new Error(intl.formatMessage(messages.restoreFailed));
      }
      return (await goSvcClient.memory.entries.restore(organizationSlug, memoryId, entryId, {
        version,
        expectedVersion: detail.memoryEntry.version,
      })) as MemoryEntryDetailResponse;
    },
    onSuccess: async (body, version) => {
      await showSaved(body);
      done.show(intl.formatMessage(doneMarkMessages.restored), `version-${version}`);
    },
    onError: (error) => {
      if (isStaleMemoryEntryError(error)) {
        setStaleConflict(true);
        return;
      }
      const title = intl.formatMessage(messages.restoreFailed);
      restoreFailure.show(title, goSvcErrorMessage(error, title));
    },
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
      <SheetContent size="xl" aria-busy={detailQuery.isFetching}>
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
            {detailQuery.isLoading ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.loading} />
              </TypographyP>
            ) : null}

            {detailQuery.isError ? (
              <LoadError
                title={<FormattedMessage {...messages.error} />}
                onRetry={() => void detailQuery.refetch()}
              />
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
                          void detailQuery.refetch();
                        }}
                      >
                        <FormattedMessage {...messages.loadLatest} />
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : null}

                {!canEdit ? (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage
                      {...(canReview ? messages.reviewOnlyNotice : messages.readOnlyNotice)}
                    />
                  </TypographyP>
                ) : null}

                <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
                  <TmEntryReviewBadge status={detail.memoryEntry.reviewStatus} />
                  <Text tagName="span" size="xsmall">
                    <TmEntryOrigin origin={detail.provenance.origin} />
                  </Text>
                  {detail.provenance.provider ? (
                    <Badge variant="outline">{detail.provenance.provider}</Badge>
                  ) : null}
                </Row>

                {isEditing && canEdit ? (
                  <Box display="grid" spacing="1.5u">
                    <TmEntryLocaleField
                      label={intl.formatMessage(messages.sourceLocaleLabel)}
                      value={form.sourceLocale}
                      locales={localeOptions}
                      onValueChange={(locale) =>
                        setForm((current) =>
                          current ? { ...current, sourceLocale: locale } : current,
                        )
                      }
                    />
                    <TmEntryLocaleField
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
                        value={form.targetText}
                        onChange={(event) =>
                          setForm((current) =>
                            current ? { ...current, targetText: event.target.value } : current,
                          )
                        }
                      />
                    </Field>
                    <TmEntryPlaceholderCheck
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
                      <TypographyP size="small">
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
                      <TypographyP size="small">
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
                  <TmEntryReviewStateField
                    value={form.reviewStatus}
                    options={REVIEW_STATUSES}
                    savedStatus={parseTmEntryReviewStatus(detail.memoryEntry.reviewStatus)}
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
                        <TmEntryOrigin origin={detail.provenance.origin} />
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
                          <MessageText text={variant.targetText} />
                          {variant.context ? ` · ${variant.context}` : ""}
                        </TypographyP>
                      </button>
                    ))
                  )}
                </Box>

                <TmEntryHistory
                  detail={detail}
                  // The form holds the texts of the current version, so it goes first.
                  canRestore={canEdit && !isEditing && !staleConflict}
                  isRestoring={restoreVersion.isPending}
                  onRestore={(version) => restoreVersion.mutate(version)}
                  failedVersion={restoreVersion.variables}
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
                  onClick={() => saveEntry.mutate(form)}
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
