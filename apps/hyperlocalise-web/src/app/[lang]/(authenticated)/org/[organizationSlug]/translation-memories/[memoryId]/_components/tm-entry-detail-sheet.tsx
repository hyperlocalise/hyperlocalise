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
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedDate, FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type {
  MemoryEntryActor,
  MemoryEntryAuditEventRecord,
  MemoryEntryDetailResponse,
} from "@/api/routes/memory/memory.schema";
import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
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
import { TypographyP } from "@/components/ui/typography";
import { ApiResponseError } from "@/lib/api-error";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

import { tmEntryDetailMessages as messages } from "./tm-entry-detail.messages";
import {
  fetchTmEntryDetail,
  isStaleMemoryEntryError,
  tmEntryDetailQueryKey,
} from "./tm-entry-detail";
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

function eventLabel(event: MemoryEntryAuditEventRecord) {
  switch (event.eventType) {
    case "created":
      return messages.eventCreated;
    case "updated":
      return messages.eventUpdated;
    case "reviewed":
      return messages.eventReviewed;
    case "imported":
      return messages.eventImported;
    case "synced":
      return messages.eventSynced;
  }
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

  const saveEntry = useMutation({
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
      setIsEditing(false);
      setStaleConflict(false);
      toast.success(intl.formatMessage(messages.saved));
    },
    onError: (error) => {
      if (isStaleMemoryEntryError(error)) {
        setStaleConflict(true);
        return;
      }
      toast.error(error instanceof ApiResponseError ? error.message : error.message);
    },
  });

  const metadataEntries = Object.entries(detail?.memoryEntry.metadata ?? {}).filter(
    ([key, value]) => key !== "context" && value !== undefined && value !== null && value !== "",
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
                  <Badge variant="outline">{detail.provenance.origin}</Badge>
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
                      <TypographyP size="small">{detail.memoryEntry.sourceText}</TypographyP>
                      <TypographyP size="xsmall" tone="subtle">
                        {formatLocaleOptionLabel(intl, detail.memoryEntry.sourceLocale)}
                      </TypographyP>
                    </Box>
                    <Box>
                      <TypographyP size="xsmall" weight="medium" tone="subtle">
                        <FormattedMessage {...messages.targetTextLabel} />
                      </TypographyP>
                      <TypographyP size="small">{detail.memoryEntry.targetText}</TypographyP>
                      <TypographyP size="xsmall" tone="subtle">
                        {formatLocaleOptionLabel(intl, detail.memoryEntry.targetLocale)}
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

                <Box tagName="section" display="grid" spacing="1.5u">
                  <TypographyP size="small" weight="medium">
                    <FormattedMessage {...messages.provenanceTitle} />
                  </TypographyP>
                  <Box display="grid" spacing="1.5u">
                    <Box display="grid" spacing="0.25u">
                      <TypographyP size="xsmall" weight="medium" tone="subtle">
                        <FormattedMessage {...messages.originLabel} />
                      </TypographyP>
                      <TypographyP size="small">{detail.provenance.origin}</TypographyP>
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
                          {variant.targetText}
                          {variant.context ? ` · ${variant.context}` : ""}
                        </TypographyP>
                      </button>
                    ))
                  )}
                </Box>

                <Box tagName="section" display="grid" spacing="1u">
                  <TypographyP size="small" weight="medium">
                    <FormattedMessage {...messages.auditTitle} />
                  </TypographyP>
                  {detail.auditEvents.length === 0 ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...messages.auditEmpty} />
                    </TypographyP>
                  ) : (
                    <List ordered spacing="1.5u">
                      {detail.auditEvents.map((event) => (
                        <Box tagName="li" key={event.id} display="grid" spacing="0.25u">
                          <TypographyP size="small" weight="medium">
                            <FormattedMessage {...eventLabel(event)} />
                          </TypographyP>
                          <TypographyP size="xsmall" tone="subtle">
                            {event.actorDisplayName ?? intl.formatMessage(messages.unknownActor)}
                            {" · "}
                            <FormattedDate
                              value={event.occurredAt}
                              year="numeric"
                              month="short"
                              day="numeric"
                              hour="numeric"
                              minute="2-digit"
                            />
                          </TypographyP>
                        </Box>
                      ))}
                    </List>
                  )}
                </Box>
              </>
            ) : null}
          </Box>
        </SheetBody>

        <SheetFooter>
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
                  }}
                >
                  <FormattedMessage {...messages.cancel} />
                </Button>
              </Row>
            ) : (
              <Button type="button" onClick={() => setIsEditing(true)}>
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
