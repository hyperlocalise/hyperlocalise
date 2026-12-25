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
import { useState } from "react";
import { EyeSlashIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useSelectionResult } from "@/components/ui/selection-result";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { glossaryFindTermsMessages as messages } from "./glossary-find-terms.messages";
import { glossaryProjectsDialogMessages as projectsMessages } from "@/packages/glossaries/editing-glossaries/glossary-projects-dialog.messages";

import {
  type GlossaryIgnoredTerm,
  type GlossaryTermCandidate,
  type GlossaryTermSearch,
  type GlossaryTermSearchResult,
  type LoadedPart,
} from "./glossary-term-search";
import { IgnoredTermsDialog } from "./ignoring-terms/ignored-terms-dialog";
import { CandidatesTable } from "./listing-candidates/candidates-table";
import { TermSearchFields } from "./searching-text/term-search-fields";

const NO_CANDIDATES: readonly GlossaryTermCandidate[] = [];
const candidateKey = (candidate: GlossaryTermCandidate) => candidate.term;

/** Finds words and phrases in the linked projects' source text, for people to add or ignore. */
export function GlossaryTermFinder({
  projects,
  search,
  onSearchChange,
  files,
  filesFailed,
  found,
  outdated,
  canReview,
  onManageProjects,
  onAdd,
  onIgnore,
  onRestore,
  ignoredOpen,
  onIgnoredOpenChange,
  ignored,
}: {
  /** The projects whose text can be searched. */
  projects: LoadedPart<readonly { projectId: string; projectName: string }[]>;
  search: GlossaryTermSearch;
  onSearchChange: (search: GlossaryTermSearch) => void;
  /** The files of the picked project. */
  files: readonly string[];
  filesFailed: boolean;
  found: LoadedPart<GlossaryTermSearchResult>;
  /** True while the words of the last search show until the next ones arrive. */
  outdated: boolean;
  /** Without it, added terms wait for a manager's review. */
  canReview: boolean;
  onManageProjects?: () => void;
  /**
   * These three reject with an error whose message says why. `onAdd` says how many terms were
   * added, how many the glossary already had, and whether they wait for a review.
   */
  onAdd: (
    terms: readonly string[],
  ) => Promise<{ added: number; skipped: number; proposed: boolean }>;
  onIgnore: (terms: readonly string[]) => Promise<void>;
  /** Brings ignored terms back. Resolves once the list has them again. */
  onRestore: (terms: readonly string[]) => Promise<void>;
  ignoredOpen: boolean;
  onIgnoredOpenChange: (open: boolean) => void;
  /** The ignored terms, which are needed once their dialog is open. */
  ignored: LoadedPart<readonly GlossaryIgnoredTerm[]>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const restoreFailure = useFailureNotice();
  const [selectedTerms, setSelectedTerms] = useState<ReadonlySet<string>>(new Set());
  const [acting, setActing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  /** The terms of the last action, to show its failure in their row or in the bar. */
  const [actedTerms, setActedTerms] = useState<readonly string[]>([]);
  /** The term that was ignored in its own row, which can come back. */
  const [ignoredTerm, setIgnoredTerm] = useState<string | null>(null);

  const linked = projects.data ?? [];
  const data = found.data;
  const candidates = data?.candidates ?? NO_CANDIDATES;
  const result = useSelectionResult();
  const handledRow = useRemovedRow(candidates, candidateKey, JSON.stringify(search));
  const restoredMark = useDoneMark();

  const changeSearch = (change: Partial<GlossaryTermSearch>) => {
    onSearchChange({ ...search, ...change });
    setSelectedTerms(new Set());
  };

  const deselect = (terms: readonly string[]) => {
    const handled = new Set(terms);
    setSelectedTerms((current) => new Set([...current].filter((term) => !handled.has(term))));
  };

  /** The row a single term was acted on in. The bar shows what happened to selected terms. */
  const rowOf = (terms: readonly string[]) =>
    terms.length === 1 && !selectedTerms.has(terms[0]!)
      ? candidates.find(({ term }) => term === terms[0])
      : undefined;

  const startAction = (terms: readonly string[]) => {
    failure.clear();
    result.clear();
    setActedTerms(terms);
    setActing(true);
  };

  const showAdded = (
    terms: readonly string[],
    { added, skipped, proposed }: { added: number; skipped: number; proposed: boolean },
  ) => {
    const row = rowOf(terms);
    if (row) {
      const mark =
        added === 0
          ? messages.alreadyAddedMark
          : proposed
            ? messages.proposedMark
            : doneMarkMessages.added;
      handledRow.remove(row, intl.formatMessage(mark));
      return;
    }
    result.show({
      title:
        added > 0
          ? intl.formatMessage(proposed ? messages.proposed : messages.added, { count: added })
          : undefined,
      detail: added > 0 && !proposed ? intl.formatMessage(messages.addedDescription) : undefined,
      reasons: skipped > 0 ? [intl.formatMessage(messages.skipped, { count: skipped })] : [],
    });
  };

  const add = async (terms: readonly string[]) => {
    startAction(terms);
    try {
      showAdded(terms, await onAdd(terms));
      deselect(terms);
    } catch (error) {
      const title = intl.formatMessage(messages.addFailed);
      failure.show(title, error instanceof Error ? error.message : title);
    }
    setActing(false);
  };

  const restore = async (terms: readonly string[]) => {
    restoreFailure.clear();
    setRestoring(true);
    try {
      await onRestore(terms);
      result.clear();
      if (terms.some((term) => handledRow.markAt(term) !== null)) handledRow.clear();
      restoredMark.show(intl.formatMessage(doneMarkMessages.restored), terms);
    } catch (error) {
      const title = intl.formatMessage(messages.restoreFailed);
      restoreFailure.show(title, error instanceof Error ? error.message : title);
    }
    setRestoring(false);
  };

  const ignore = async (terms: readonly string[]) => {
    startAction(terms);
    setIgnoredTerm(terms.length === 1 ? terms[0]! : null);
    try {
      await onIgnore(terms);
      const row = rowOf(terms);
      if (row) {
        handledRow.remove(row, intl.formatMessage(messages.ignoredMark), { canUndo: true });
      } else {
        result.show({
          title: intl.formatMessage(messages.ignored, { count: terms.length }),
          action: {
            label: intl.formatMessage(doneMarkMessages.undo),
            onClick: () => void restore(terms),
          },
        });
      }
      deselect(terms);
    } catch (error) {
      const title = intl.formatMessage(messages.ignoreFailed);
      failure.show(title, error instanceof Error ? error.message : title);
    }
    setActing(false);
  };

  if (projects.error !== null) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadFailed} />}
        description={projects.error}
        onRetry={projects.onRetry}
        retrying={projects.loading}
      />
    );
  }
  if (!projects.data) return <CandidatesSkeleton />;
  if (linked.length === 0) {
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
  const pending = acting;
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
      <TermSearchFields
        projects={linked}
        search={search}
        files={files}
        filesFailed={filesFailed}
        onChange={changeSearch}
      />

      {found.error === null && !data ? <CandidatesSkeleton /> : null}
      {found.error !== null ? (
        <LoadError
          title={<FormattedMessage {...messages.loadFailed} />}
          description={found.error}
          onRetry={found.onRetry}
          retrying={found.loading}
        />
      ) : null}
      {data && found.error === null ? (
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
            {found.loading ? (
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
                  onClick={() => onIgnoredOpenChange(true)}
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
              restoring={restoring}
              ignoredTerm={ignoredTerm}
              onRestore={(term) => void restore([term])}
              busy={outdated}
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
              onAdd={(term) => void add([term])}
              onIgnore={(term) => void ignore([term])}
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
              onClick={() => void add(selected)}
            >
              <FormattedMessage {...messages.addSelected} />
            </SelectionBarAction>
            <SelectionBarAction
              icon={<EyeSlashIcon />}
              tone="warning"
              onClick={() => void ignore(selected)}
            >
              <FormattedMessage {...messages.ignoreSelected} />
            </SelectionBarAction>
          </SelectionBar>
        </>
      ) : null}
      <IgnoredTermsDialog
        open={ignoredOpen}
        onOpenChange={onIgnoredOpenChange}
        ignored={ignored}
        restoring={restoring}
        failure={restoreFailure.notice}
        onRestore={(term) => void restore([term])}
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
