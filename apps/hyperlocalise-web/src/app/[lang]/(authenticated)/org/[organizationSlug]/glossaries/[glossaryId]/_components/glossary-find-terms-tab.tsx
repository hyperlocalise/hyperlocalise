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
import { useState, type ReactNode } from "react";
import { EyeSlashIcon, PlusIcon } from "@phosphor-icons/react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark, type DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useSelectionResult } from "@/components/ui/selection-result";
import { useRemovedRow, type RemovedRowState } from "@/hooks/use-removed-row";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { useRangeSelection } from "@/hooks/use-range-selection";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { FilterField, FilterSelectTrigger } from "@/components/ui/filter-field";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import type { GlossaryProjectRecord } from "@/lib/glossary/glossary-api.schema";
import type {
  GlossaryTermCandidate,
  GlossaryTermCandidateExample,
  GlossaryTermCandidatesResponse,
} from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { glossaryFindTermsMessages as messages } from "./glossary-find-terms.messages";
import { GlossaryIgnoredTermsDialog } from "./glossary-ignored-terms-dialog";
import { glossaryProjectsDialogMessages as projectsMessages } from "@/packages/glossaries/editing-glossaries/glossary-projects-dialog.messages";
import { invalidateGlossaryContents } from "./invalidate-glossary";

const ALL_PROJECTS = "all";
const MINIMUM_USES = [2, 3, 5, 10, 25, 50];
const MAX_WORDS = [1, 2, 3, 4, 5, 6];
/** The most files go-svc lists at once. */
const FILE_LIMIT = 1000;
const NO_CANDIDATES: GlossaryTermCandidate[] = [];
const candidateKey = (candidate: GlossaryTermCandidate) => candidate.term;

type CandidateFilters = {
  projectId: string;
  sourcePath: string | null;
  minOccurrences: number;
  maxWords: number;
};

/** Finds words and phrases in the linked projects' source text, for people to add or ignore. */
export function GlossaryFindTermsTab({
  organizationSlug,
  glossaryId,
  projectsQuery,
  canReview,
  onManageProjects,
}: {
  organizationSlug: string;
  glossaryId: string;
  projectsQuery: UseQueryResult<GlossaryProjectRecord[]>;
  /** Without it, added terms wait for a manager's review. */
  canReview: boolean;
  onManageProjects?: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const restoreFailure = useFailureNotice();
  /** The terms of the last action, to show its failure in their row or in the bar. */
  const [actedTerms, setActedTerms] = useState<readonly string[]>([]);
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [filters, setFilters] = useState<CandidateFilters>({
    projectId: ALL_PROJECTS,
    sourcePath: null,
    minOccurrences: 3,
    maxWords: 4,
  });
  const [selectedTerms, setSelectedTerms] = useState<ReadonlySet<string>>(new Set());
  const [ignoredOpen, setIgnoredOpen] = useState(false);

  const projects = projectsQuery.data ?? [];
  // The picked project may have been unlinked since.
  const project = projects.find(({ projectId }) => projectId === filters.projectId);
  const sourcePath = project ? filters.sourcePath : null;

  const candidatesQuery = useQuery({
    queryKey: [
      "glossary-term-candidates",
      organizationSlug,
      glossaryId,
      project?.projectId,
      sourcePath,
      filters.minOccurrences,
      filters.maxWords,
    ],
    enabled: projects.length > 0,
    queryFn: ({ signal }) =>
      goSvcClient.glossary.termCandidates.find(
        organizationSlug,
        glossaryId,
        {
          minOccurrences: filters.minOccurrences,
          maxWords: filters.maxWords,
          ...(project ? { projectId: project.projectId } : {}),
          ...(sourcePath ? { sourcePath } : {}),
        },
        { signal },
      ),
    placeholderData: keepPreviousData,
  });

  const data = candidatesQuery.data;
  const candidates = data?.candidates ?? NO_CANDIDATES;
  const result = useSelectionResult();
  const handledRow = useRemovedRow(candidates, candidateKey, JSON.stringify(filters));
  const restoredMark = useDoneMark();

  const changeFilters = (change: Partial<CandidateFilters>) => {
    setFilters((current) => ({ ...current, ...change }));
    setSelectedTerms(new Set());
  };

  /** Takes handled terms off the list at once. The search that follows fills it up again. */
  const removeFromList = (terms: readonly string[]) => {
    const handled = new Set(terms);
    setSelectedTerms((current) => new Set([...current].filter((term) => !handled.has(term))));
    queryClient.setQueriesData<GlossaryTermCandidatesResponse>(
      { queryKey: ["glossary-term-candidates", organizationSlug, glossaryId] },
      (data) => {
        if (!data) return data;
        const candidates = data.candidates.filter(({ term }) => !handled.has(term));
        const removed = data.candidates.length - candidates.length;
        return { ...data, candidates, total: data.total - removed };
      },
    );
  };
  const invalidate = () => invalidateGlossaryContents(queryClient, organizationSlug, glossaryId);

  /** The row a single term was acted on in. The bar shows what happened to selected terms. */
  const rowOf = (terms: readonly string[]) =>
    terms.length === 1 && !selectedTerms.has(terms[0]!)
      ? candidates.find(({ term }) => term === terms[0])
      : undefined;

  const startAction = (terms: readonly string[]) => {
    failure.clear();
    result.clear();
    setActedTerms(terms);
  };

  const add = useMutation({
    onMutate: startAction,
    mutationFn: (terms: readonly string[]) =>
      goSvcClient.glossary.termCandidates.accept(organizationSlug, glossaryId, terms),
    onSuccess: ({ added, skipped, proposed }, terms) => {
      const row = rowOf(terms);
      if (row) {
        handledRow.remove(
          row,
          intl.formatMessage(
            added === 0
              ? messages.alreadyAddedMark
              : proposed
                ? messages.proposedMark
                : doneMarkMessages.added,
          ),
        );
      } else {
        result.show({
          title:
            added > 0
              ? intl.formatMessage(proposed ? messages.proposed : messages.added, { count: added })
              : undefined,
          detail:
            added > 0 && !proposed ? intl.formatMessage(messages.addedDescription) : undefined,
          reasons: skipped > 0 ? [intl.formatMessage(messages.skipped, { count: skipped })] : [],
        });
      }
      removeFromList(terms);
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.addFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
    onSettled: invalidate,
  });

  const restore = useMutation({
    onMutate: restoreFailure.clear,
    mutationFn: (terms: readonly string[]) =>
      goSvcClient.glossary.termCandidates.restore(organizationSlug, glossaryId, terms),
    onError: (error) => {
      const title = intl.formatMessage(messages.restoreFailed);
      restoreFailure.show(title, goSvcErrorMessage(error, title));
    },
    onSettled: async (_, error, terms) => {
      await invalidate();
      if (error) return;
      result.clear();
      if (terms.some((term) => handledRow.markAt(term) !== null)) handledRow.clear();
      restoredMark.show(intl.formatMessage(doneMarkMessages.restored), terms);
    },
  });

  const ignore = useMutation({
    onMutate: startAction,
    mutationFn: (terms: readonly string[]) =>
      goSvcClient.glossary.termCandidates.ignore(organizationSlug, glossaryId, terms),
    onSuccess: (_, terms) => {
      const row = rowOf(terms);
      if (row) {
        handledRow.remove(row, intl.formatMessage(messages.ignoredMark), { canUndo: true });
      } else {
        result.show({
          title: intl.formatMessage(messages.ignored, { count: terms.length }),
          action: {
            label: intl.formatMessage(doneMarkMessages.undo),
            onClick: () => restore.mutate(terms),
          },
        });
      }
      removeFromList(terms);
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.ignoreFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
    onSettled: invalidate,
  });

  if (projectsQuery.isPending) return <CandidatesSkeleton />;
  if (projectsQuery.isError) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadFailed} />}
        description={projectsQuery.error.message}
        onRetry={() => void projectsQuery.refetch()}
        retrying={projectsQuery.isFetching}
      />
    );
  }
  if (projects.length === 0) {
    return (
      <Empty size="compact" frame="dashed">
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...messages.noProjectsTitle} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.noProjectsDescription} />
          </EmptyDescription>
        </EmptyHeader>
        {onManageProjects ? (
          <EmptyContent>
            <Button type="button" variant="outline" size="sm" onClick={onManageProjects}>
              <FormattedMessage {...projectsMessages.manage} />
            </Button>
          </EmptyContent>
        ) : null}
      </Empty>
    );
  }

  const selected = candidates.filter(({ term }) => selectedTerms.has(term)).map(({ term }) => term);
  const pending = add.isPending || ignore.isPending;
  const failedTerm =
    actedTerms.length === 1 && !selectedTerms.has(actedTerms[0]!) ? actedTerms[0] : null;
  const clearSelection = () => {
    setSelectedTerms(new Set());
    failure.clear();
  };
  const selectAll = () => setSelectedTerms(new Set(candidates.map(({ term }) => term)));

  return (
    <Rows tagName="section" spacing="2u" aria-labelledby="glossary-find-terms-heading">
      <VisuallyHidden tagName="h2" id="glossary-find-terms-heading">
        <FormattedMessage {...messages.heading} />
      </VisuallyHidden>
      <Text size="small" tone="subtle" wrapStyle="pretty">
        <FormattedMessage {...(canReview ? messages.intro : messages.introProposal)} />
      </Text>
      <Grid columns={{ base: 1, small: 2, large: 4 }} spacing="1.5u">
        <FilterField
          label={intl.formatMessage(messages.project)}
          renderControl={(controlProps) => (
            <Select
              value={project?.projectId ?? ALL_PROJECTS}
              onValueChange={(projectId) =>
                changeFilters({ projectId: projectId ?? ALL_PROJECTS, sourcePath: null })
              }
            >
              <FilterSelectTrigger {...controlProps}>
                <SelectValue>
                  {project?.projectName ?? intl.formatMessage(messages.allProjects)}
                </SelectValue>
              </FilterSelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_PROJECTS} label={intl.formatMessage(messages.allProjects)}>
                  {intl.formatMessage(messages.allProjects)}
                </SelectItem>
                {projects.map(({ projectId, projectName }) => (
                  <SelectItem key={projectId} value={projectId} label={projectName}>
                    {projectName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {project ? (
          <FileFilter
            // A new project starts with an empty search field.
            key={project.projectId}
            organizationSlug={organizationSlug}
            projectId={project.projectId}
            value={sourcePath}
            onChange={(next) => changeFilters({ sourcePath: next })}
          />
        ) : null}
        <NumberFilter
          label={intl.formatMessage(messages.minimumUses)}
          value={filters.minOccurrences}
          options={MINIMUM_USES}
          format={(count) => intl.formatMessage(messages.minimumUsesValue, { count })}
          onChange={(minOccurrences) => changeFilters({ minOccurrences })}
        />
        <NumberFilter
          label={intl.formatMessage(messages.maxWords)}
          value={filters.maxWords}
          options={MAX_WORDS}
          format={(count) => intl.formatMessage(messages.maxWordsValue, { count })}
          onChange={(maxWords) => changeFilters({ maxWords })}
        />
      </Grid>

      {candidatesQuery.isPending ? <CandidatesSkeleton /> : null}
      {candidatesQuery.isError ? (
        <LoadError
          title={<FormattedMessage {...messages.loadFailed} />}
          description={goSvcErrorMessage(candidatesQuery.error, "")}
          onRetry={() => void candidatesQuery.refetch()}
          retrying={candidatesQuery.isFetching}
        />
      ) : null}
      {data && !candidatesQuery.isError ? (
        <>
          {data.truncated ? (
            <Alert announce="polite">
              <AlertTitle>
                <FormattedMessage {...messages.truncatedTitle} />
              </AlertTitle>
              <AlertDescription>
                <FormattedMessage {...messages.truncatedDescription} />
              </AlertDescription>
            </Alert>
          ) : null}
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <Text tagName="span" size="small" tone="subtle" role="status">
              <FormattedMessage
                {...(data.total > candidates.length ? messages.totalShown : messages.total)}
                values={{ count: data.total, shown: candidates.length }}
              />
            </Text>
            {candidatesQuery.isFetching ? (
              <Spinner
                size="sm"
                tone="subtle"
                aria-label={intl.formatMessage(messages.refreshing)}
              />
            ) : null}
            <Row spacing="1u" pushToEnd alignY="center" width="auto">
              {data.ignoredCount > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIgnoredOpen(true)}
                >
                  <FormattedMessage
                    {...messages.ignoredButton}
                    values={{ count: data.ignoredCount }}
                  />
                </Button>
              ) : null}
            </Row>
          </Row>
          {ignoredOpen ? null : restoreFailure.notice}
          {handledRow.rows.length === 0 ? (
            <Empty size="compact" frame="dashed">
              <EmptyHeader>
                <EmptyTitle>
                  <FormattedMessage {...messages.emptyTitle} />
                </EmptyTitle>
                <EmptyDescription>
                  <FormattedMessage
                    {...(data.scannedStrings === 0
                      ? messages.noTextDescription
                      : messages.emptyDescription)}
                  />
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <CandidatesTable
              candidates={candidates}
              handledRow={handledRow}
              restoredMark={restoredMark}
              restoring={restore.isPending}
              ignoredTerm={ignore.variables?.length === 1 ? ignore.variables[0] : null}
              onRestore={(term) => restore.mutate([term])}
              busy={candidatesQuery.isPlaceholderData}
              disabled={pending}
              selectedCount={selected.length}
              isSelected={(term) => selectedTerms.has(term)}
              onSelect={(terms, checked) =>
                setSelectedTerms((current) => {
                  const next = new Set(current);
                  for (const term of terms) {
                    if (checked) next.add(term);
                    else next.delete(term);
                  }
                  return next;
                })
              }
              onToggleAll={selected.length === candidates.length ? clearSelection : selectAll}
              onAdd={(term) => add.mutate([term])}
              onIgnore={(term) => ignore.mutate([term])}
              failedTerm={failedTerm}
              failure={failure.notice}
            />
          )}
          <SelectionBar
            count={selected.length}
            total={candidates.length}
            scope={data.total > candidates.length ? "loaded" : "list"}
            onSelectAll={selectAll}
            onClear={clearSelection}
            busy={pending}
            failure={failedTerm ? null : failure.notice}
            result={result}
          >
            <SelectionBarAction
              icon={<PlusIcon />}
              tone="success"
              onClick={() => add.mutate(selected)}
            >
              <FormattedMessage {...messages.addSelected} />
            </SelectionBarAction>
            <SelectionBarAction
              icon={<EyeSlashIcon />}
              tone="warning"
              onClick={() => ignore.mutate(selected)}
            >
              <FormattedMessage {...messages.ignoreSelected} />
            </SelectionBarAction>
          </SelectionBar>
        </>
      ) : null}
      <GlossaryIgnoredTermsDialog
        open={ignoredOpen}
        onOpenChange={setIgnoredOpen}
        organizationSlug={organizationSlug}
        glossaryId={glossaryId}
        restoring={restore.isPending}
        failure={restoreFailure.notice}
        onRestore={(term) => restore.mutate([term])}
      />
    </Rows>
  );
}

function CandidatesSkeleton() {
  return (
    <Box display="grid" spacing="1u" aria-busy="true">
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} height={14} width="full" />
      ))}
    </Box>
  );
}

function NumberFilter({
  label,
  value,
  options,
  format,
  onChange,
}: {
  label: string;
  value: number;
  options: readonly number[];
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <FilterField
      label={label}
      renderControl={(controlProps) => (
        <Select
          value={String(value)}
          onValueChange={(next) => {
            if (next) onChange(Number(next));
          }}
        >
          <FilterSelectTrigger {...controlProps}>
            <SelectValue>{format(value)}</SelectValue>
          </FilterSelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option} value={String(option)} label={format(option)}>
                {format(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}

function FileFilter({
  organizationSlug,
  projectId,
  value,
  onChange,
}: {
  organizationSlug: string;
  projectId: string;
  value: string | null;
  onChange: (sourcePath: string | null) => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const filesQuery = useQuery({
    queryKey: ["glossary-find-terms-files", organizationSlug, projectId],
    queryFn: async ({ signal }) => {
      const { files } = await goSvcClient.project.files(
        organizationSlug,
        projectId,
        { limit: FILE_LIMIT, resourceType: "file" },
        { signal },
      );
      return [...new Set(files.map((file) => file.sourcePath))];
    },
  });
  return (
    <FilterField
      label={intl.formatMessage(messages.file)}
      renderControl={(controlProps) => (
        <Combobox
          items={filesQuery.data ?? []}
          itemToValue={(path) => path}
          itemToLabel={(path) => path}
          value={value}
          onValueChange={(next) => onChange(next ?? null)}
        >
          <ComboboxInput
            {...controlProps}
            triggerLabel={intl.formatMessage(messages.file)}
            placeholder={intl.formatMessage(messages.allFiles)}
            showClear={value !== null}
            clearLabel={intl.formatMessage(messages.clearFile)}
          />
          <ComboboxContent>
            <ComboboxEmpty>
              <FormattedMessage
                {...(filesQuery.isError ? messages.filesFailed : messages.noFiles)}
              />
            </ComboboxEmpty>
            <ComboboxList>
              {(path: string) => (
                <ComboboxItem key={path} value={path}>
                  {path}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      )}
    />
  );
}

function CandidatesTable({
  candidates,
  handledRow,
  restoredMark,
  restoring,
  ignoredTerm,
  onRestore,
  busy,
  disabled,
  selectedCount,
  isSelected,
  onSelect,
  onToggleAll,
  onAdd,
  onIgnore,
  failedTerm,
  failure,
}: {
  candidates: readonly GlossaryTermCandidate[];
  /** Keeps the term that was just added or ignored in its place. */
  handledRow: RemovedRowState<GlossaryTermCandidate>;
  restoredMark: DoneMarkState;
  restoring: boolean;
  /** The term that was ignored in its own row, which can come back. */
  ignoredTerm: string | null | undefined;
  onRestore: (term: string) => void;
  busy: boolean;
  disabled: boolean;
  selectedCount: number;
  isSelected: (term: string) => boolean;
  onSelect: (terms: readonly string[], checked: boolean) => void;
  onToggleAll: () => void;
  onAdd: (term: string) => void;
  onIgnore: (term: string) => void;
  /** The row whose action failed, and the notice that says so. */
  failedTerm: string | null | undefined;
  failure: ReactNode;
}) {
  const intl = useIntl();
  const allSelected = candidates.length > 0 && selectedCount === candidates.length;
  const select = useRangeSelection({
    ids: candidates.map(({ term }) => term),
    selectedCount,
    onSelect,
  });
  return (
    <Table
      minWidth="xlarge"
      frame="outline"
      busy={busy}
      aria-labelledby="glossary-find-terms-heading"
    >
      <TableHeader>
        <TableRow>
          <TableHead width="icon">
            <Checkbox
              checked={allSelected || (selectedCount > 0 && "indeterminate")}
              disabled={disabled}
              onCheckedChange={onToggleAll}
              aria-label={intl.formatMessage(messages.selectAll)}
            />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.columnTerm} />
          </TableHead>
          <TableHead numeric>
            <FormattedMessage {...messages.columnUses} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.columnExample} />
          </TableHead>
          <TableHead hideLabel>
            <FormattedMessage {...messages.columnActions} />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {handledRow.rows.map(({ term, occurrences, examples }) => {
          const handledMark = handledRow.markAt(term);
          return (
            <TableRow key={term} selected={isSelected(term)} alignY="top">
              <TableCell>
                <Checkbox
                  checked={isSelected(term)}
                  disabled={disabled || handledMark !== null}
                  onCheckedChange={(checked, { shiftKey }) =>
                    select(term, checked === true, shiftKey)
                  }
                  aria-label={intl.formatMessage(messages.selectTerm, { term })}
                />
              </TableCell>
              <TableCell maxWidth="medium">
                <Text weight="medium" breakBehavior="anywhere" size="inherit">
                  {term}
                </Text>
              </TableCell>
              <TableCell numeric>{intl.formatNumber(occurrences)}</TableCell>
              <TableCell maxWidth="large">
                <Rows spacing="1u">
                  <CandidateExamples term={term} examples={examples} />
                  {term === failedTerm ? failure : null}
                </Rows>
              </TableCell>
              <TableCell>
                <Row spacing="1u" alignX="end" alignY="center" width="auto">
                  {handledMark ?? restoredMark.markAt(term)}
                  {handledMark ? (
                    term === ignoredTerm ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        pending={restoring}
                        aria-label={intl.formatMessage(messages.undoIgnoreTerm, { term })}
                        onClick={() => onRestore(term)}
                      >
                        <FormattedMessage {...doneMarkMessages.undo} />
                      </Button>
                    ) : null
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={disabled}
                        aria-label={intl.formatMessage(messages.ignoreTerm, { term })}
                        onClick={() => onIgnore(term)}
                      >
                        <EyeSlashIcon data-icon="inline-start" />
                        <FormattedMessage {...messages.ignore} />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={disabled}
                        aria-label={intl.formatMessage(messages.addTerm, { term })}
                        onClick={() => onAdd(term)}
                      >
                        <PlusIcon data-icon="inline-start" />
                        <FormattedMessage {...messages.add} />
                      </Button>
                    </>
                  )}
                </Row>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function CandidateExamples({
  term,
  examples,
}: {
  term: string;
  examples: readonly GlossaryTermCandidateExample[];
}) {
  const intl = useIntl();
  const [expanded, setExpanded] = useState(false);
  const more = examples.length - 1;
  return (
    <Rows spacing="1u">
      {(expanded ? examples : examples.slice(0, 1)).map((example, index) => (
        <Rows key={index} spacing="0.25u">
          <Text size="inherit" breakBehavior="anywhere" wrapStyle="pretty">
            {example.before}
            <Text tagName="span" size="inherit" weight="semibold">
              {example.match}
            </Text>
            {example.after}
          </Text>
          <Text size="xsmall" tone="subtle" breakBehavior="anywhere">
            {example.sourcePath ? (
              <FormattedMessage
                {...messages.examplePlace}
                values={{ project: example.projectName, file: example.sourcePath }}
              />
            ) : (
              example.projectName
            )}
          </Text>
        </Rows>
      ))}
      {more > 0 ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          width="content"
          flushStart
          aria-expanded={expanded}
          aria-label={intl.formatMessage(
            expanded ? messages.fewerExamplesFor : messages.moreExamplesFor,
            { count: more, term },
          )}
          onClick={() => setExpanded(!expanded)}
        >
          <FormattedMessage
            {...(expanded ? messages.fewerExamples : messages.moreExamples)}
            values={{ count: more }}
          />
        </Button>
      ) : null}
    </Rows>
  );
}
