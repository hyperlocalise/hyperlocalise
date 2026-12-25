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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { SearchField } from "@/components/ui/search-field";
import { StatusDot } from "@/components/ui/status-dot";
import { Grid } from "@/components/ui/layout/grid";
import { PageHeader } from "@/components/ui/page-header";
import { LoadError } from "@/components/ui/load-error";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { Fragment, useEffect } from "react";
import { observer } from "mobx-react-lite";
import {
  ClockCounterClockwiseIcon,
  CaretDownIcon,
  CheckIcon,
  LinkIcon,
  PlusIcon,
  TrashIcon,
  ArrowCounterClockwiseIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type {
  GlossaryConceptRecord,
  GlossaryTermPageResponse,
} from "@/lib/glossary/glossary-api.schema";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import {
  GenderDisplay,
  GenderPicker,
  PartOfSpeechDisplay,
  PartOfSpeechPicker,
  StatusLabel,
  TermTypeDisplay,
  TermTypePicker,
  GLOSSARY_TERM_STATUS_INTENTS,
} from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { cn } from "@/lib/primitives/cn";
import { glossaryTermStatusValues } from "@/lib/glossary/glossary-term-properties";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { useUnsavedChangesLeaveGuard } from "../../../_components/unsaved-changes-leave-guard";
import { availableConceptTermLocales } from "./available-concept-term-locales";
import { invalidateGlossaryContents } from "./invalidate-glossary";
import { GlossaryTermMatchingFields } from "./glossary-term-matching-fields";
import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";
import {
  GlossaryConceptDetailStoreProvider,
  useGlossaryConceptDetailStore,
} from "../store/glossary-concept-detail-store-context";
import type { TermDraft } from "../store/glossary-concept-detail-store";

const statusOptions = glossaryTermStatusValues;

function TermStatusSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-border-faint bg-muted-faint px-2",
        compact ? "h-5" : "h-7 w-full",
      )}
      aria-hidden="true"
    >
      <Skeleton shape="round" size={compact ? 2.5 : 3} />
      <Skeleton height={2.5} width={compact ? 14 : 20} />
    </span>
  );
}

function ConceptDetailSkeleton() {
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="3u"
      aria-busy="true"
    >
      <Skeleton shape="round" height={4} width={32} />
      <Box
        tagName="section"
        display="grid"
        spacing="3u"
        borderRadius="medium"
        border="standard"
        padding="2u"
      >
        <Box display="grid" spacing="1u">
          <Skeleton height={8} width={64} maxWidth="full" />
          <Skeleton height={4} width={40} />
        </Box>
        <div className="grid min-h-[36rem] gap-5 lg:grid-cols-[minmax(13rem,0.6fr)_minmax(0,1.8fr)]">
          <div className="grid content-start gap-4 border-b border-border pb-5 lg:border-e lg:border-b-0 lg:pe-5 lg:pb-0">
            <Skeleton height={4} width={24} />
            <Skeleton height={9} width="full" />
            <Skeleton height={4} width={20} />
            <Skeleton height={9} width="full" />
            <Skeleton height={4} width={24} />
            <Skeleton height={28} width="full" />
            <Skeleton height={4} width={28} />
            <Skeleton height={24} width="full" />
          </div>
          <div className="grid content-start gap-4">
            <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
              <Skeleton height={9} width="full" maxWidth={96} />
              <Skeleton height={9} width={28} />
            </Row>
            {Array.from({ length: 2 }).map((_, index) => (
              <Box key={index} overflow="hidden" borderRadius="medium" border="standard">
                <Box
                  display="flex"
                  alignY="center"
                  alignX="spaceBetween"
                  border="bottom"
                  paddingX="1.5u"
                  paddingY="1.5u"
                >
                  <Skeleton height={4} width={32} />
                  <Skeleton height={7} width={20} />
                </Box>
                <Box display="grid" spacing="1.5u" padding="1.5u">
                  {Array.from({ length: 2 }).map((__, rowIndex) => (
                    <Grid key={rowIndex} columns={5} spacing="1.5u">
                      <Skeleton height={7} width="full" />
                      <Skeleton height={7} width="full" />
                      <Skeleton height={7} width="full" />
                      <Skeleton height={7} width="full" />
                      <TermStatusSkeleton />
                    </Grid>
                  ))}
                </Box>
              </Box>
            ))}
          </div>
        </div>
        <Box display="flex" alignX="spaceBetween" border="top" paddingTop="2u">
          <Skeleton height={9} width={28} />
          <Row spacing="1u" width="auto">
            <Skeleton height={9} width={20} />
            <Skeleton height={9} width={20} />
          </Row>
        </Box>
      </Box>
    </Box>
  );
}

import { useGlossary } from "./use-glossary";

export function GlossaryConceptDetail({
  organizationSlug,
  glossaryId,
  conceptId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  conceptId: string;
  canManageGlossaries: boolean;
}) {
  return (
    <GlossaryConceptDetailStoreProvider
      organizationSlug={organizationSlug}
      glossaryId={glossaryId}
      conceptId={conceptId}
    >
      <GlossaryConceptDetailView
        organizationSlug={organizationSlug}
        glossaryId={glossaryId}
        conceptId={conceptId}
        canManageGlossaries={canManageGlossaries}
      />
    </GlossaryConceptDetailStoreProvider>
  );
}

const GlossaryConceptDetailView = observer(function GlossaryConceptDetailView({
  organizationSlug,
  glossaryId,
  conceptId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  conceptId: string;
  canManageGlossaries: boolean;
}) {
  const intl = useIntl();
  const saveFailure = useFailureNotice();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const store = useGlossaryConceptDetailStore();
  const glossaryHref = store.glossaryHref;
  const {
    glossaryQuery,
    glossary,
    glossaryLoadFailed,
    canContribute,
    canReview,
    isNative,
    isConceptGlossary,
    sourceLanguage,
  } = useGlossary({
    organizationSlug,
    glossaryId,
    canManageGlossaries,
  });

  const isCreatingConcept = store.isCreatingConcept;
  const availableTermLocales = availableConceptTermLocales();
  const conceptQuery = useQuery({
    queryKey: ["glossary-concept", organizationSlug, glossaryId, conceptId],
    enabled: Boolean(isConceptGlossary) && !isCreatingConcept,
    queryFn: async ({ signal }) => {
      const body = await goSvcClient.glossary.concepts.get(
        organizationSlug,
        glossaryId,
        conceptId,
        { includeTerms: false },
        { signal },
      );
      return body.concept as unknown as GlossaryConceptRecord;
    },
  });
  const conceptRecord = conceptQuery.data ?? null;
  const termsQuery = useQuery({
    queryKey: [
      "glossary-concept-terms-page",
      organizationSlug,
      glossaryId,
      conceptId,
      store.termCursor,
      store.languageFilter,
    ],
    enabled: Boolean(conceptRecord) && !isCreatingConcept,
    queryFn: async ({ signal }) => {
      const locale = store.resolvedTermLocaleFilter(availableTermLocales);
      return (await goSvcClient.glossary.terms.page(
        organizationSlug,
        glossaryId,
        conceptId,
        {
          limit: 50,
          sort: "locale",
          sortDir: "asc",
          includeArchived: false,
          ...(store.termCursor ? { cursor: store.termCursor } : {}),
          ...(locale ? { locale } : {}),
        },
        { signal },
      )) as unknown as GlossaryTermPageResponse;
    },
    placeholderData: (previous) => previous,
  });
  const selectedConcept = store.selectedConcept;
  useEffect(() => {
    store.setSourceLocale(sourceLanguage.locale);
    if (store.isCreatingConcept) store.initializeNewConcept(sourceLanguage.locale);
  }, [store, sourceLanguage.locale]);

  useEffect(() => {
    if (!conceptRecord) return;
    store.hydrateFromServer({ ...conceptRecord, terms: termsQuery.data?.terms ?? [] });
  }, [store, conceptRecord, termsQuery.data?.terms]);

  const sourceTermText = store.sourceTermText;
  const conceptBreadcrumbLabel = isCreatingConcept
    ? intl.formatMessage(messages.addConcept)
    : sourceTermText || conceptId;

  useAppShellBreadcrumbAppend({
    id: "glossary-concept-detail",
    label: conceptBreadcrumbLabel,
    isLoading:
      glossaryQuery.isLoading || (!isCreatingConcept && conceptQuery.isLoading && !sourceTermText),
  });

  const goBack = () => router.push(glossaryHref);
  const goToNextTermPage = () => store.goToNextTermPage(termsQuery.data?.nextCursor);
  const goToPreviousTermPage = () => store.goToPreviousTermPage();

  const invalidateConcepts = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["glossary-concepts", organizationSlug, glossaryId],
      }),
      queryClient.invalidateQueries({
        queryKey: ["glossary-concepts-page", organizationSlug, glossaryId],
      }),
      queryClient.invalidateQueries({
        queryKey: ["provider-glossary-concepts", organizationSlug, glossaryId],
      }),
      invalidateGlossaryContents(queryClient, organizationSlug, glossaryId),
    ]);

  const invalidateConceptDetail = () =>
    queryClient.invalidateQueries({
      queryKey: ["glossary-concept", organizationSlug, glossaryId, conceptId],
    });
  const savedMark = useDoneMark();
  const saveConcept = useMutation({
    onMutate: saveFailure.clear,
    mutationFn: async () => {
      if (!store.sourceTermText.trim()) {
        throw new Error(intl.formatMessage(messages.saveConceptFailed));
      }
      try {
        if (store.isCreatingConcept) {
          const body = await goSvcClient.glossary.concepts.create(
            organizationSlug,
            glossaryId,
            store.buildCreateBody(),
          );
          return {
            concept: body.concept as unknown as GlossaryConceptRecord,
            created: true,
          };
        }
        if (!conceptId) throw new Error(intl.formatMessage(messages.saveConceptFailed));
        const body = await goSvcClient.glossary.concepts.update(
          organizationSlug,
          glossaryId,
          conceptId,
          store.buildUpdateBody(),
        );
        return {
          concept: body.concept as unknown as GlossaryConceptRecord,
          created: false,
        };
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveConceptFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async ({ concept, created }) => {
      await Promise.all([invalidateConcepts(), invalidateConceptDetail()]);
      store.applySavedConcept(concept);
      if (!created) {
        savedMark.show(intl.formatMessage(doneMarkMessages.saved));
        return;
      }
      leaveTo(store.conceptHref(concept.id));
      // The new page shows the concept, but not that a manager still has to approve it.
      if (!canReview) toast.success(intl.formatMessage(messages.conceptSentForReview));
    },
    onError: (error) => saveFailure.show(intl.formatMessage(messages.saveConceptFailed), error),
  });

  const deleteConcept = useMutation({
    mutationFn: async (conceptId: string) => {
      try {
        await goSvcClient.glossary.concepts.delete(organizationSlug, glossaryId, conceptId);
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(messages.deleteConceptFailed)),
          { cause: error },
        );
      }
    },
    onSuccess: async () => {
      await Promise.all([invalidateConcepts(), invalidateConceptDetail()]);
      leaveTo(glossaryHref);
      toast.success(intl.formatMessage(messages.conceptDeleted));
    },
  });

  const matchingDefaults = {
    caseSensitive: glossary?.defaultCaseSensitive ?? false,
    includeWordForms: glossary?.defaultIncludeWordForms ?? true,
  };
  const termGroups = store.termGroups;
  const reviewTerm = termGroups
    .filter((group) => group.locale !== glossary?.sourceLocale)
    .flatMap((group) => group.terms)
    .find((term) => !store.deletedTermIds.has(term.id));
  const reviewDraft = reviewTerm ? store.termDraftFor(reviewTerm) : null;
  // The review panel only takes a column when it has a term to review.
  const showReviewPanel = Boolean(!isCreatingConcept && canContribute && reviewTerm && reviewDraft);
  const creatingTermGroups = store.creatingTermGroups;
  const newTermIsDirty = store.newTermIsDirty;
  const isDirty = store.isDirty;
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(store.hasUnsavedChanges);

  if (glossaryQuery.isLoading || (!isCreatingConcept && conceptQuery.isLoading))
    return <ConceptDetailSkeleton />;
  if (glossaryLoadFailed) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadGlossaryFailed} />}
        description={glossaryQuery.error?.message}
        onRetry={() => void glossaryQuery.refetch()}
        retrying={glossaryQuery.isFetching}
      />
    );
  }
  const conceptNotFound =
    conceptQuery.error instanceof GoSvcClientError && conceptQuery.error.status === 404;
  if (
    !glossary ||
    (!isCreatingConcept && (conceptNotFound || (conceptQuery.isSuccess && !selectedConcept)))
  ) {
    return (
      <Box paddingY="4u">
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.notFound} />
        </Text>
      </Box>
    );
  }
  if (!isCreatingConcept && conceptQuery.isError) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadConceptsFailed} />}
        description={conceptQuery.error?.message}
        onRetry={() => void conceptQuery.refetch()}
        retrying={conceptQuery.isFetching}
      />
    );
  }

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="3u"
      data-testid="page-glossary-concept"
    >
      <PageHeader
        titleVisibility="visible"
        title={
          isCreatingConcept ? <FormattedMessage {...messages.addTermPageTitle} /> : sourceTermText
        }
        description={
          isCreatingConcept ? null : <FormattedMessage {...messages.editTermPageTitle} />
        }
        actions={
          <>
            {" "}
            {!isCreatingConcept && isNative ? (
              <Button
                variant="outline"
                render={<OrgNavLink href={`${store.conceptHref(conceptId)}/history`} />}
              >
                <ClockCounterClockwiseIcon data-icon="inline-start" />
                <FormattedMessage {...messages.conceptHistory} />
              </Button>
            ) : null}
            {canContribute ? (
              <>
                <Button type="button" variant="outline" onClick={goBack}>
                  <FormattedMessage {...messages.cancelTermAction} />
                </Button>
                <Button
                  type="button"

                  pending={saveConcept.isPending}
                  done={savedMark.labelAt()}
                  disabled={!store.canSave}
                  onClick={() => saveConcept.mutate()}
                >
                  <FormattedMessage
                    {...(isCreatingConcept ? messages.saveTerm : messages.saveChanges)}
                  />
                </Button>
              </>
            ) : null}
          </>
        }
      />
      {saveFailure.notice}
      <Box
        tagName="section"
        display="grid"
        spacing="3u"
        borderRadius="medium"
        border="standard"
        padding="2u"
      >
        <div className={cn("grid gap-5", showReviewPanel && "xl:grid-cols-[minmax(0,1fr)_16rem]")}>
          <div className="grid min-h-0 gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-4 border-b border-border pb-5 lg:border-e lg:border-b-0 lg:pe-5 lg:pb-0">
              <Field density="compact">
                <FieldLabel>
                  <FormattedMessage {...messages.primaryTermLabel} />
                </FieldLabel>
                <Input value={sourceTermText} disabled={!canContribute} readOnly />
              </Field>
              <Field density="compact">
                <FieldLabel>
                  <FormattedMessage {...messages.subjectLabel} />
                </FieldLabel>
                <Input
                  value={store.conceptDraft.subject}
                  onChange={(event) => store.updateConceptDraft({ subject: event.target.value })}
                  disabled={!canContribute}
                />
              </Field>
              <Field density="compact">
                <FieldLabel>
                  <FormattedMessage {...messages.definitionLabel} />
                </FieldLabel>
                <Textarea
                  value={store.conceptDraft.definition}
                  onChange={(event) => store.updateConceptDraft({ definition: event.target.value })}
                  disabled={!canContribute}
                />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={store.conceptDraft.translatable}
                  onCheckedChange={(checked) =>
                    store.updateConceptDraft({ translatable: Boolean(checked) })
                  }
                  disabled={!canContribute}
                />
                <FormattedMessage {...messages.translatableLabel} />
              </label>
              <Field density="compact">
                <FieldLabel>
                  <FormattedMessage {...messages.noteLabel} />
                </FieldLabel>
                <Textarea
                  value={store.conceptDraft.note}
                  onChange={(event) => store.updateConceptDraft({ note: event.target.value })}
                  disabled={!canContribute}
                />
              </Field>
              <Field density="compact">
                <FieldLabel>
                  <FormattedMessage {...messages.urlLabel} />
                </FieldLabel>
                <Input
                  value={store.conceptDraft.url}
                  onChange={(event) => store.updateConceptDraft({ url: event.target.value })}
                  disabled={!canContribute}
                />
              </Field>
            </div>
            <Box minHeight="0" minWidth="0">
              <Box
                paddingBottom="2u"
                display="flex"
                spacing="1u"
                alignY="center"
                alignX="spaceBetween"
                collapseBelow="small"
              >
                <Box minWidth="0" flexSize="grow">
                  <SearchField
                    label={intl.formatMessage(messages.filterLanguages)}
                    placeholder={intl.formatMessage(messages.filterLanguages)}
                    value={store.languageFilter}
                    disabled={isDirty}
                    onValueChange={(value) => store.setLanguageFilter(value)}
                  />
                </Box>
                <Button
                  type="button"
                  variant="outline"
                  width="full-on-mobile"
                  disabled={!canContribute || availableTermLocales.length === 0}
                  onClick={() => store.setLocalePickerOpen(true)}
                >
                  <PlusIcon />
                  <FormattedMessage {...messages.addTerm} />
                </Button>
              </Box>
              {!isCreatingConcept &&
              termsQuery.data &&
              (termsQuery.data.pagination.hasMore || store.termCursor) ? (
                <Box
                  display="flex"
                  alignY="center"
                  alignX="spaceBetween"
                  spacing="1u"
                  border="bottom"
                  paddingBottom="1.5u"
                >
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!store.termCursor || isDirty || termsQuery.isFetching}
                    onClick={goToPreviousTermPage}
                  >
                    <FormattedMessage {...messages.previousTerms} />
                  </Button>
                  <Text size="xsmall" tone="subtle" numeric="tabular">
                    <FormattedMessage
                      {...messages.termsShownOfTotal}
                      values={{
                        shown: termsQuery.data.pagination.returned,
                        total: termsQuery.data.total,
                      }}
                    />
                  </Text>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!termsQuery.data.nextCursor || isDirty || termsQuery.isFetching}
                    onClick={goToNextTermPage}
                  >
                    <FormattedMessage {...messages.nextTerms} />
                  </Button>
                </Box>
              ) : null}
              <Dialog
                open={store.localePickerOpen}
                onOpenChange={(open) => store.setLocalePickerOpen(open)}
              >
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>
                      <FormattedMessage {...messages.chooseTermLanguage} />
                    </DialogTitle>
                    <DialogDescription>
                      <FormattedMessage {...messages.chooseTermLanguageDescription} />
                    </DialogDescription>
                  </DialogHeader>
                  <ScrollArea maxHeight="large">
                    <Box display="grid" spacing="1u" paddingEnd="0.5u">
                      {availableTermLocales.map((locale) => (
                        <Button
                          key={locale}
                          type="button"
                          variant="outline"
                          align="between"
                          onClick={() => {
                            if (isCreatingConcept) {
                              store.addCreatingTerm(locale, `new-${crypto.randomUUID()}`);
                            } else {
                              store.startNewTerm(locale);
                            }
                          }}
                        >
                          <Language locale={locale} />
                        </Button>
                      ))}
                    </Box>
                  </ScrollArea>
                </DialogContent>
              </Dialog>
              <Box>
                <Box display="grid" spacing="2u">
                  {isCreatingConcept && creatingTermGroups.length > 0
                    ? creatingTermGroups.map((group) => {
                        const isSource = group.locale === sourceLanguage.locale;
                        return (
                          <Box
                            key={group.locale}
                            overflow="hidden"
                            borderRadius="medium"
                            border="standard"
                            data-testid={`glossary-concept-locale-${group.locale}`}
                          >
                            <Box
                              display="flex"
                              alignY="center"
                              alignX="spaceBetween"
                              spacing="1u"
                              border="bottom"
                              paddingX="1.5u"
                              paddingY="1u"
                              textSize="small"
                              textWeight="medium"
                              background="faint"
                            >
                              <Text tagName="span" size="inherit">
                                <Language locale={group.locale} />
                                {isSource ? " " : null}
                                {isSource ? (
                                  <Badge intent="success" appearance="outline">
                                    <FormattedMessage {...messages.sourceBadge} />
                                  </Badge>
                                ) : null}
                              </Text>
                              {canContribute ? (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  onClick={() =>
                                    store.addCreatingTerm(
                                      group.locale,
                                      `new-${crypto.randomUUID()}`,
                                    )
                                  }
                                >
                                  <PlusIcon />
                                  <FormattedMessage {...messages.addTerm} />
                                </Button>
                              ) : null}
                            </Box>

                            <Table density="compact" minWidth="large">
                              <TableHeader>
                                <TableRow>
                                  <TableHead>
                                    <FormattedMessage {...messages.termLabel} />
                                  </TableHead>
                                  <TableHead>
                                    <FormattedMessage {...messages.partOfSpeechLabel} />
                                  </TableHead>
                                  <TableHead>
                                    <FormattedMessage {...messages.genderLabel} />
                                  </TableHead>
                                  <TableHead>
                                    <FormattedMessage {...messages.typeLabel} />
                                  </TableHead>
                                  <TableHead>
                                    <FormattedMessage {...messages.statusLabel} />
                                  </TableHead>
                                  <TableHead width="icon" hideLabel>
                                    <FormattedMessage {...messages.termActionsColumn} />
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {group.terms.map((term) => {
                                  const isExpanded = store.expandedCreatingTermIds.has(term.id);
                                  const isSourceTerm = term.locale === sourceLanguage.locale;
                                  return (
                                    <Fragment key={term.id}>
                                      <TableRow>
                                        <TableCell>
                                          <Textarea
                                            autoFocus={
                                              store.creatingTermDrafts.at(-1)?.id === term.id
                                            }
                                            size="compact"
                                            resize="vertical"
                                            aria-label={intl.formatMessage(messages.termLabel)}
                                            placeholder={intl.formatMessage(messages.termLabel)}
                                            value={term.term}
                                            required={isSourceTerm}
                                            onChange={(event) =>
                                              store.updateCreatingTermDraft(term.id, {
                                                term: event.target.value,
                                              })
                                            }
                                          />
                                        </TableCell>
                                        <TableCell>
                                          <PartOfSpeechPicker
                                            value={term.partOfSpeech}
                                            onValueChange={(value) =>
                                              store.updateCreatingTermDraft(term.id, {
                                                partOfSpeech: value,
                                              })
                                            }
                                          />
                                        </TableCell>
                                        <TableCell>
                                          <GenderPicker
                                            value={term.gender ?? ""}
                                            onValueChange={(value) =>
                                              store.updateCreatingTermDraft(term.id, {
                                                gender: value,
                                              })
                                            }
                                          />
                                        </TableCell>
                                        <TableCell>
                                          <TermTypePicker
                                            value={term.termType ?? ""}
                                            onValueChange={(value) =>
                                              store.updateCreatingTermDraft(term.id, {
                                                termType: value,
                                              })
                                            }
                                          />
                                        </TableCell>
                                        <TableCell>
                                          <Select
                                            value={term.status}
                                            onValueChange={(value) =>
                                              store.updateCreatingTermDraft(term.id, {
                                                status: (value ?? "draft") as TermDraft["status"],
                                              })
                                            }
                                          >
                                            <SelectTrigger
                                              aria-label={intl.formatMessage(messages.statusLabel)}
                                              showIcon={false}
                                              variant="ghost"
                                              size="sm"
                                            >
                                              <SelectValue>
                                                <StatusLabel status={term.status} />
                                              </SelectValue>
                                            </SelectTrigger>
                                            <SelectContent>
                                              {statusOptions.map((option) => (
                                                <SelectItem key={option} value={option}>
                                                  <StatusLabel status={option} />
                                                </SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        </TableCell>
                                        <TableCell align="end">
                                          <Button
                                            type="button"
                                            size="icon-xs"
                                            variant="outline"
                                            aria-expanded={isExpanded}
                                            aria-label={intl.formatMessage(
                                              isExpanded
                                                ? messages.collapseTerm
                                                : messages.expandTerm,
                                            )}
                                            onClick={() =>
                                              store.toggleExpandedCreatingTerm(term.id)
                                            }
                                          >
                                            <CaretDownIcon
                                              className={isExpanded ? "" : "-rotate-90"}
                                            />
                                          </Button>
                                        </TableCell>
                                      </TableRow>
                                      {isExpanded ? (
                                        <TableRow background="muted">
                                          <TableCell colSpan={6}>
                                            <Box display="grid" spacing="2u">
                                              <Grid
                                                columns={{
                                                  base: 1,
                                                  small: ["2fr", { min: "14rem", max: "1fr" }],
                                                }}
                                                spacing="2u"
                                              >
                                                <Field density="compact">
                                                  <FieldLabel>
                                                    <FormattedMessage
                                                      {...messages.descriptionLabel}
                                                    />
                                                  </FieldLabel>
                                                  <Textarea
                                                    rows={3}
                                                    placeholder={intl.formatMessage(
                                                      messages.termDescriptionPlaceholder,
                                                    )}
                                                    value={term.description}
                                                    onChange={(event) =>
                                                      store.updateCreatingTermDraft(term.id, {
                                                        description: event.target.value,
                                                      })
                                                    }
                                                  />
                                                </Field>
                                                <Field density="compact">
                                                  <FieldLabel>
                                                    <FormattedMessage {...messages.urlLabel} />
                                                  </FieldLabel>
                                                  <Row spacing="1u" width="auto">
                                                    <Input
                                                      placeholder={intl.formatMessage(
                                                        messages.termUrlPlaceholder,
                                                      )}
                                                      value={term.url}
                                                      onChange={(event) =>
                                                        store.updateCreatingTermDraft(term.id, {
                                                          url: event.target.value,
                                                        })
                                                      }
                                                    />
                                                    <Button
                                                      type="button"
                                                      size="icon"
                                                      variant="secondary"
                                                      aria-label={intl.formatMessage(
                                                        messages.openTermUrl,
                                                      )}
                                                      disabled={!term.url}
                                                      onClick={() =>
                                                        window.open(
                                                          term.url,
                                                          "_blank",
                                                          "noopener,noreferrer",
                                                        )
                                                      }
                                                    >
                                                      <LinkIcon />
                                                    </Button>
                                                  </Row>
                                                </Field>
                                              </Grid>
                                              <Field density="compact">
                                                <FieldLabel>
                                                  <FormattedMessage
                                                    {...messages.pronunciationLabel}
                                                  />
                                                </FieldLabel>
                                                <Input
                                                  placeholder={intl.formatMessage(
                                                    messages.termPronunciationPlaceholder,
                                                  )}
                                                  value={term.pronunciation}
                                                  onChange={(event) =>
                                                    store.updateCreatingTermDraft(term.id, {
                                                      pronunciation: event.target.value,
                                                    })
                                                  }
                                                />
                                              </Field>
                                              <GlossaryTermMatchingFields
                                                value={term}
                                                defaults={matchingDefaults}
                                                disabled={!canContribute}
                                                onChange={(patch) =>
                                                  store.updateCreatingTermDraft(term.id, patch)
                                                }
                                              />
                                              <Field density="compact">
                                                <FieldLabel>
                                                  <FormattedMessage {...messages.noteLabel} />
                                                </FieldLabel>
                                                <Textarea
                                                  rows={2}
                                                  placeholder={intl.formatMessage(
                                                    messages.termNotePlaceholder,
                                                  )}
                                                  value={term.note}
                                                  onChange={(event) =>
                                                    store.updateCreatingTermDraft(term.id, {
                                                      note: event.target.value,
                                                    })
                                                  }
                                                />
                                              </Field>
                                              {!isSourceTerm ? (
                                                <Box
                                                  display="flex"
                                                  alignX="end"
                                                  border="top"
                                                  paddingTop="1.5u"
                                                >
                                                  <Button
                                                    type="button"
                                                    variant="destructive"
                                                    onClick={() =>
                                                      store.removeCreatingTerm(term.id)
                                                    }
                                                  >
                                                    <TrashIcon />
                                                    <FormattedMessage {...messages.deleteTerm} />
                                                  </Button>
                                                </Box>
                                              ) : null}
                                            </Box>
                                          </TableCell>
                                        </TableRow>
                                      ) : null}
                                    </Fragment>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </Box>
                        );
                      })
                    : null}
                  {termGroups.map((group) => {
                    const isSource = group.locale === glossary.sourceLocale;
                    return (
                      <Box
                        key={group.locale}
                        overflow="hidden"
                        borderRadius="medium"
                        border="standard"
                        data-testid={`glossary-concept-locale-${group.locale}`}
                      >
                        <Box
                          display="flex"
                          alignY="center"
                          alignX="spaceBetween"
                          spacing="1u"
                          border="bottom"
                          paddingX="1.5u"
                          paddingY="1u"
                          textSize="small"
                          textWeight="medium"
                          background="faint"
                        >
                          <Text tagName="span" size="inherit">
                            <Language locale={group.locale} />
                            {isSource ? " " : null}
                            {isSource ? (
                              <Badge intent="success" appearance="outline">
                                <FormattedMessage {...messages.sourceBadge} />
                              </Badge>
                            ) : null}
                          </Text>
                          {canContribute ? (
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              onClick={() => store.startNewTerm(group.locale)}
                            >
                              <PlusIcon />
                              <FormattedMessage {...messages.addTerm} />
                            </Button>
                          ) : null}
                        </Box>

                        <Table density="compact" minWidth="large">
                          <TableHeader>
                            <TableRow>
                              <TableHead>
                                <FormattedMessage {...messages.termLabel} />
                              </TableHead>
                              <TableHead>
                                <FormattedMessage {...messages.partOfSpeechLabel} />
                              </TableHead>
                              <TableHead>
                                <FormattedMessage {...messages.genderLabel} />
                              </TableHead>
                              <TableHead>
                                <FormattedMessage {...messages.typeLabel} />
                              </TableHead>
                              <TableHead>
                                <FormattedMessage {...messages.statusLabel} />
                              </TableHead>
                              <TableHead width="icon" hideLabel>
                                <FormattedMessage {...messages.termActionsColumn} />
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {group.terms.map((term) => {
                              const draft = store.termDraftFor(term);
                              const isTermDirty = store.isTermDirty(term);
                              const isExpanded = store.expandedTermIds.has(term.id);
                              if (store.deletedTermIds.has(term.id)) {
                                return (
                                  <RemovedTermRow
                                    key={term.id}
                                    term={draft.term}
                                    onUndo={() => store.restoreTerm(term.id)}
                                  />
                                );
                              }
                              return (
                                <Fragment key={term.id}>
                                  <TableRow>
                                    <TableCell>
                                      <Row spacing="1u" alignY="center" width="auto">
                                        {canContribute ? (
                                          <Textarea
                                            size="compact"
                                            resize="vertical"
                                            aria-label={intl.formatMessage(messages.termLabel)}
                                            value={draft.term}
                                            onChange={(event) =>
                                              store.updateTermDraft(term.id, {
                                                term: event.target.value,
                                              })
                                            }
                                          />
                                        ) : (
                                          <Text tagName="span" weight="medium" size="inherit">
                                            {term.term}
                                          </Text>
                                        )}
                                      </Row>
                                    </TableCell>
                                    <TableCell>
                                      {canContribute ? (
                                        <PartOfSpeechPicker
                                          value={draft.partOfSpeech}
                                          onValueChange={(value) =>
                                            store.updateTermDraft(term.id, {
                                              partOfSpeech: value,
                                            })
                                          }
                                        />
                                      ) : (
                                        <PartOfSpeechDisplay value={term.partOfSpeech} />
                                      )}
                                    </TableCell>
                                    <TableCell>
                                      {canContribute ? (
                                        <GenderPicker
                                          value={draft.gender ?? ""}
                                          onValueChange={(value) =>
                                            store.updateTermDraft(term.id, { gender: value })
                                          }
                                        />
                                      ) : (
                                        <GenderDisplay value={term.gender} />
                                      )}
                                    </TableCell>
                                    <TableCell>
                                      {canContribute ? (
                                        <TermTypePicker
                                          value={draft.termType ?? ""}
                                          onValueChange={(value) =>
                                            store.updateTermDraft(term.id, { termType: value })
                                          }
                                        />
                                      ) : (
                                        <TermTypeDisplay value={term.termType} />
                                      )}
                                    </TableCell>
                                    <TableCell>
                                      {canContribute ? (
                                        <Select
                                          value={draft.status}
                                          onValueChange={(value) =>
                                            store.updateTermDraft(term.id, {
                                              status: (value ?? "draft") as TermDraft["status"],
                                            })
                                          }
                                        >
                                          <SelectTrigger
                                            aria-label={intl.formatMessage(messages.statusLabel)}
                                            showIcon={false}
                                            variant="ghost"
                                            size="sm"
                                          >
                                            <SelectValue>
                                              <StatusLabel status={draft.status} />
                                            </SelectValue>
                                          </SelectTrigger>
                                          <SelectContent>
                                            {statusOptions.map((option) => (
                                              <SelectItem key={option} value={option}>
                                                <StatusLabel status={option} />
                                              </SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                      ) : (
                                        // oxlint-disable-next-line hyperlocalise/status-badge -- How a term may be used, not how far work is.
                                        <Badge
                                          intent={GLOSSARY_TERM_STATUS_INTENTS[term.status]}
                                          appearance="muted"
                                          size="sm"
                                        >
                                          <StatusLabel status={term.status} />
                                        </Badge>
                                      )}
                                    </TableCell>
                                    <TableCell align="end">
                                      <Row spacing="1u" alignX="end" alignY="center" width="auto">
                                        {isTermDirty ? <StatusDot tone="success" /> : null}
                                        <Button
                                          type="button"
                                          size="icon-xs"
                                          variant="outline"
                                          aria-expanded={isExpanded}
                                          aria-label={intl.formatMessage(
                                            isExpanded
                                              ? messages.collapseTerm
                                              : messages.expandTerm,
                                          )}
                                          onClick={() => store.toggleExpandedTerm(term.id)}
                                        >
                                          <CaretDownIcon
                                            className={isExpanded ? "" : "-rotate-90"}
                                          />
                                        </Button>
                                      </Row>
                                    </TableCell>
                                  </TableRow>
                                  {isExpanded ? (
                                    <TableRow background="muted">
                                      <TableCell colSpan={6}>
                                        <Box display="grid" spacing="2u">
                                          <Grid
                                            columns={{
                                              base: 1,
                                              small: ["2fr", { min: "14rem", max: "1fr" }],
                                            }}
                                            spacing="2u"
                                          >
                                            <Field density="compact">
                                              <FieldLabel>
                                                <FormattedMessage {...messages.descriptionLabel} />
                                              </FieldLabel>
                                              <Textarea
                                                rows={3}
                                                placeholder={intl.formatMessage(
                                                  messages.termDescriptionPlaceholder,
                                                )}
                                                value={draft.description}
                                                disabled={!canContribute}
                                                onChange={(event) =>
                                                  store.updateTermDraft(term.id, {
                                                    description: event.target.value,
                                                  })
                                                }
                                              />
                                            </Field>
                                            <Field density="compact">
                                              <FieldLabel>
                                                <FormattedMessage {...messages.urlLabel} />
                                              </FieldLabel>
                                              <Row spacing="1u" width="auto">
                                                <Input
                                                  placeholder={intl.formatMessage(
                                                    messages.termUrlPlaceholder,
                                                  )}
                                                  value={draft.url}
                                                  disabled={!canContribute}
                                                  onChange={(event) =>
                                                    store.updateTermDraft(term.id, {
                                                      url: event.target.value,
                                                    })
                                                  }
                                                />
                                                <Button
                                                  type="button"
                                                  size="icon"
                                                  variant="secondary"
                                                  aria-label={intl.formatMessage(
                                                    messages.openTermUrl,
                                                  )}
                                                  disabled={!draft.url}
                                                  onClick={() =>
                                                    window.open(
                                                      draft.url,
                                                      "_blank",
                                                      "noopener,noreferrer",
                                                    )
                                                  }
                                                >
                                                  <LinkIcon />
                                                </Button>
                                              </Row>
                                            </Field>
                                          </Grid>
                                          <Field density="compact">
                                            <FieldLabel>
                                              <FormattedMessage {...messages.pronunciationLabel} />
                                            </FieldLabel>
                                            <Input
                                              placeholder={intl.formatMessage(
                                                messages.termPronunciationPlaceholder,
                                              )}
                                              value={draft.pronunciation}
                                              disabled={!canContribute}
                                              onChange={(event) =>
                                                store.updateTermDraft(term.id, {
                                                  pronunciation: event.target.value,
                                                })
                                              }
                                            />
                                          </Field>
                                          <GlossaryTermMatchingFields
                                            value={draft}
                                            defaults={matchingDefaults}
                                            disabled={!canContribute}
                                            onChange={(patch) =>
                                              store.updateTermDraft(term.id, patch)
                                            }
                                          />
                                          <Field density="compact">
                                            <FieldLabel>
                                              <FormattedMessage {...messages.noteLabel} />
                                            </FieldLabel>
                                            <Textarea
                                              rows={2}
                                              placeholder={intl.formatMessage(
                                                messages.termNotePlaceholder,
                                              )}
                                              value={draft.note}
                                              disabled={!canContribute}
                                              onChange={(event) =>
                                                store.updateTermDraft(term.id, {
                                                  note: event.target.value,
                                                })
                                              }
                                            />
                                          </Field>
                                          <Box
                                            display="flex"
                                            flexWrap="wrap"
                                            alignY="center"
                                            alignX="spaceBetween"
                                            spacing="1.5u"
                                            border="top"
                                            paddingTop="1.5u"
                                          >
                                            <Text numeric="tabular" size="xsmall" tone="subtle">
                                              ID {term.id} · {formatTimestamp(term.createdAt, intl)}{" "}
                                              · {formatTimestamp(term.updatedAt, intl)}
                                            </Text>
                                            {canContribute ? (
                                              <Button
                                                type="button"
                                                variant="destructive"
                                                onClick={() => store.markTermForDeletion(term.id)}
                                              >
                                                <TrashIcon />
                                                <FormattedMessage {...messages.deleteTerm} />
                                              </Button>
                                            ) : null}
                                          </Box>
                                        </Box>
                                      </TableCell>
                                    </TableRow>
                                  ) : null}
                                </Fragment>
                              );
                            })}
                            {store.newTermLocale === group.locale && canContribute ? (
                              <Fragment>
                                <TableRow>
                                  <TableCell>
                                    <Row spacing="1u" alignY="center" width="auto">
                                      <Textarea
                                        autoFocus
                                        size="compact"
                                        resize="vertical"
                                        aria-label={intl.formatMessage(messages.termLabel)}
                                        placeholder={intl.formatMessage(messages.termLabel)}
                                        value={store.newTermDraft.term}
                                        onChange={(event) =>
                                          store.updateNewTermDraft({ term: event.target.value })
                                        }
                                      />
                                    </Row>
                                  </TableCell>
                                  <TableCell>
                                    <PartOfSpeechPicker
                                      value={store.newTermDraft.partOfSpeech}
                                      onValueChange={(value) =>
                                        store.updateNewTermDraft({ partOfSpeech: value })
                                      }
                                    />
                                  </TableCell>
                                  <TableCell>
                                    <GenderPicker
                                      value={store.newTermDraft.gender ?? ""}
                                      onValueChange={(value) =>
                                        store.updateNewTermDraft({ gender: value })
                                      }
                                    />
                                  </TableCell>
                                  <TableCell>
                                    <TermTypePicker
                                      value={store.newTermDraft.termType ?? ""}
                                      onValueChange={(value) =>
                                        store.updateNewTermDraft({ termType: value })
                                      }
                                    />
                                  </TableCell>
                                  <TableCell>
                                    <Select
                                      value={store.newTermDraft.status}
                                      onValueChange={(value) =>
                                        store.updateNewTermDraft({
                                          status: (value ?? "draft") as TermDraft["status"],
                                        })
                                      }
                                    >
                                      <SelectTrigger
                                        aria-label={intl.formatMessage(messages.statusLabel)}
                                        showIcon={false}
                                        variant="ghost"
                                        size="sm"
                                      >
                                        <SelectValue>
                                          <StatusLabel status={store.newTermDraft.status} />
                                        </SelectValue>
                                      </SelectTrigger>
                                      <SelectContent>
                                        {statusOptions.map((option) => (
                                          <SelectItem key={option} value={option}>
                                            <StatusLabel status={option} />
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </TableCell>
                                  <TableCell>
                                    <Row spacing="1u" alignX="end" alignY="center" width="auto">
                                      {newTermIsDirty ? <StatusDot tone="success" /> : null}
                                      <Button
                                        type="button"
                                        size="icon-xs"
                                        variant="ghost"
                                        aria-label={intl.formatMessage(messages.cancelEdit)}
                                        onClick={() => store.cancelNewTerm()}
                                      >
                                        <TrashIcon />
                                      </Button>
                                    </Row>
                                  </TableCell>
                                </TableRow>
                                <TableRow>
                                  <TableCell colSpan={6}>
                                    <Box display="grid" spacing="2u">
                                      <Grid
                                        columns={{
                                          base: 1,
                                          small: ["2fr", { min: "14rem", max: "1fr" }],
                                        }}
                                        spacing="2u"
                                      >
                                        <Field density="compact">
                                          <FieldLabel>
                                            <FormattedMessage {...messages.descriptionLabel} />
                                          </FieldLabel>
                                          <Textarea
                                            rows={3}
                                            placeholder={intl.formatMessage(
                                              messages.termDescriptionPlaceholder,
                                            )}
                                            value={store.newTermDraft.description}
                                            onChange={(event) =>
                                              store.updateNewTermDraft({
                                                description: event.target.value,
                                              })
                                            }
                                          />
                                        </Field>
                                        <Field density="compact">
                                          <FieldLabel>
                                            <FormattedMessage {...messages.urlLabel} />
                                          </FieldLabel>
                                          <Row spacing="1u" width="auto">
                                            <Input
                                              placeholder={intl.formatMessage(
                                                messages.termUrlPlaceholder,
                                              )}
                                              value={store.newTermDraft.url}
                                              onChange={(event) =>
                                                store.updateNewTermDraft({
                                                  url: event.target.value,
                                                })
                                              }
                                            />
                                            <Button
                                              type="button"
                                              size="icon"
                                              variant="secondary"
                                              aria-label={intl.formatMessage(messages.openTermUrl)}
                                              disabled={!store.newTermDraft.url}
                                              onClick={() =>
                                                window.open(
                                                  store.newTermDraft.url,
                                                  "_blank",
                                                  "noopener,noreferrer",
                                                )
                                              }
                                            >
                                              <LinkIcon />
                                            </Button>
                                          </Row>
                                        </Field>
                                      </Grid>
                                      <Field density="compact">
                                        <FieldLabel>
                                          <FormattedMessage {...messages.pronunciationLabel} />
                                        </FieldLabel>
                                        <Input
                                          placeholder={intl.formatMessage(
                                            messages.termPronunciationPlaceholder,
                                          )}
                                          value={store.newTermDraft.pronunciation}
                                          onChange={(event) =>
                                            store.updateNewTermDraft({
                                              pronunciation: event.target.value,
                                            })
                                          }
                                        />
                                      </Field>
                                      <GlossaryTermMatchingFields
                                        value={store.newTermDraft}
                                        defaults={matchingDefaults}
                                        disabled={!canContribute}
                                        onChange={(patch) => store.updateNewTermDraft(patch)}
                                      />
                                      <Field density="compact">
                                        <FieldLabel>
                                          <FormattedMessage {...messages.noteLabel} />
                                        </FieldLabel>
                                        <Textarea
                                          rows={2}
                                          placeholder={intl.formatMessage(
                                            messages.termNotePlaceholder,
                                          )}
                                          value={store.newTermDraft.note}
                                          onChange={(event) =>
                                            store.updateNewTermDraft({ note: event.target.value })
                                          }
                                        />
                                      </Field>
                                    </Box>
                                  </TableCell>
                                </TableRow>
                              </Fragment>
                            ) : null}
                          </TableBody>
                        </Table>
                      </Box>
                    );
                  })}
                </Box>
              </Box>
            </Box>
          </div>
          {showReviewPanel && reviewTerm && reviewDraft ? (
            <Box tagName="aside">
              <Box
                display="flex"
                flexDirection="column"
                spacing="1.5u"
                borderRadius="medium"
                border="standard"
                padding="2u"
              >
                <Row spacing="1u" alignX="spaceBetween" alignY="center">
                  <Text size="small" weight="medium" tone="content">
                    <FormattedMessage {...messages.termReviewTitle} />
                  </Text>
                  <Badge variant="outline">
                    <StatusLabel status={reviewDraft.status} />
                  </Badge>
                </Row>
                <Text size="xsmall" tone="subtle">
                  <Language locale={reviewTerm.locale} />
                </Text>
                <Text size="small" weight="medium" tone="content">
                  {reviewDraft.term || intl.formatMessage(messages.termLabel)}
                </Text>
                <Box display="grid" spacing="0.5u" border="top" paddingTop="1.5u" textSize="small">
                  <Text tagName="span" tone="subtle" size="inherit">
                    <FormattedMessage {...messages.usageLabel} />
                  </Text>
                  <Text tagName="span" size="inherit">
                    <TermTypeDisplay value={reviewDraft.termType} />
                  </Text>
                </Box>
                <Box display="grid" spacing="1u" paddingTop="0.5u">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={reviewDraft.status === "draft"}
                    onClick={() => store.updateTermDraft(reviewTerm.id, { status: "draft" })}
                  >
                    <FormattedMessage {...messages.keepAsDraft} />
                  </Button>
                  <Button
                    type="button"
                    disabled={reviewDraft.status === "preferred"}
                    onClick={() => store.updateTermDraft(reviewTerm.id, { status: "preferred" })}
                  >
                    <CheckIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.approveTerm} />
                  </Button>
                </Box>
              </Box>
            </Box>
          ) : null}
        </div>
        {canContribute ? (
          <Box display="flex" width="full" alignX="end" border="top" paddingTop="2u">
            <DeleteDialog
              trigger={
                <Button type="button" variant="destructive">
                  <TrashIcon />
                  <FormattedMessage {...messages.deleteConcept} />
                </Button>
              }
              title={
                <FormattedMessage
                  {...messages.confirmDeleteConceptTitle}
                  values={{ name: conceptBreadcrumbLabel }}
                />
              }
              description={<FormattedMessage {...messages.confirmDeleteConceptDescription} />}
              confirmLabel={<FormattedMessage {...messages.deleteConcept} />}
              pending={deleteConcept.isPending}
              failure={
                deleteConcept.error ? (
                  <FailureNotice
                    title={intl.formatMessage(messages.deleteConceptFailed)}
                    reason={deleteConcept.error.message}
                  />
                ) : null
              }
              onOpenChange={(open) => {
                if (!open) deleteConcept.reset();
              }}
              onConfirm={() => deleteConcept.mutate(conceptId)}
            />
          </Box>
        ) : null}
      </Box>

      {leaveGuardDialog}
    </Box>
  );
});

/** A term that goes on Save. It keeps its place, so people can take it back. */
function RemovedTermRow({ term, onUndo }: { term: string; onUndo: () => void }) {
  const intl = useIntl();
  return (
    <TableRow background="muted">
      <TableCell colSpan={6}>
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <TrashIcon className="shrink-0 text-destructive" aria-hidden />
          <Text tagName="span" size="inherit" tone="subtle" decoration="line-through">
            {term}
          </Text>
          <Text tagName="span" size="inherit" role="status">
            <FormattedMessage {...messages.termRemovedOnSave} />
          </Text>
          <Button
            type="button"
            size="sm"
            variant="outline"
            autoFocus
            aria-label={intl.formatMessage(messages.undoRemoveTerm, { term })}
            onClick={onUndo}
          >
            <ArrowCounterClockwiseIcon />
            <FormattedMessage {...doneMarkMessages.undo} />
          </Button>
        </Row>
      </TableCell>
    </TableRow>
  );
}
