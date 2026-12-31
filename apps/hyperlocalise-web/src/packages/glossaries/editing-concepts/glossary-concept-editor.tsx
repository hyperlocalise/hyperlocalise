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
import { Fragment, useState, type ReactElement } from "react";
import {
  ClockCounterClockwiseIcon,
  DotsThreeIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ListEnd, type ListEndProps } from "@/components/ui/list-end";
import { LockedNote } from "@/components/ui/locked";
import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { TableCell, TableRow } from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import { ConceptFields } from "./describing-concepts/concept-fields";
import type { UploadConceptPicture } from "./describing-concepts/concept-picture-field";
import type { EditedTerm } from "./edited-concept";
import { glossaryConceptEditorMessages as messages } from "./glossary-concept-editor.messages";
import type { GlossaryConceptStore } from "./glossary-concept-store";
import { LanguageTerms } from "./listing-terms/language-terms";
import { RemovedTermRow } from "./listing-terms/removed-term-row";
import { TermDetails } from "./listing-terms/term-details";
import { TERM_COLUMNS, TermDetailsToggle, TermRow } from "./listing-terms/term-row";
import { TermLanguageDialog } from "./picking-languages/term-language-dialog";
import { TermReviewPanel } from "./reviewing-terms/term-review-panel";
import { ExactTime } from "@/components/ui/relative-time";

type TermMatchingDefaults = { caseSensitive: boolean; includeWordForms: boolean };

/** The page of one concept: what it means and its terms in every language, to read or to change. */
export const GlossaryConceptEditor = observer(function GlossaryConceptEditor({
  store,
  conceptName,
  sourceLocale,
  locales,
  matchingDefaults,
  canContribute,
  historyLink,
  termsPage,
  pictureUrl,
  onUploadPicture,
  onCancel,
  onSave,
  onDelete,
}: {
  /** What people typed. The app fills it with the saved concept and saves what it holds. */
  store: GlossaryConceptStore;
  conceptName: string;
  sourceLocale: string;
  /** The languages to offer for a new term. */
  locales: readonly string[];
  /** How the glossary matches a term that doesn't say. */
  matchingDefaults: TermMatchingDefaults;
  canContribute: boolean;
  historyLink?: ReactElement;
  /** Which of the saved terms are loaded. */
  termsPage?: Pick<ListEndProps, "shown" | "total" | "onShowMore" | "isLoadingMore">;
  /** Where to load a stored picture from. */
  pictureUrl: (fileId: string) => string;
  /** Left out where the glossary can't hold pictures. */
  onUploadPicture?: UploadConceptPicture;
  onCancel: () => void;
  /** Both reject with an error whose message says why. */
  onSave: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const intl = useIntl();
  const saveFailure = useFailureNotice();
  const savedMark = useDoneMark();
  const [saving, setSaving] = useState(false);
  const [askingToDelete, setAskingToDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { isCreatingConcept, sourceTermText, isDirty, termGroups } = store;
  const canDelete = canContribute && !isCreatingConcept;

  const save = async () => {
    saveFailure.clear();
    setSaving(true);
    try {
      await onSave();
      // The app opens the page of a new concept.
      if (!isCreatingConcept) savedMark.show(intl.formatMessage(doneMarkMessages.saved));
    } catch (error) {
      saveFailure.show(intl.formatMessage(messages.saveConceptFailed), error);
    }
    setSaving(false);
  };

  const deleteConcept = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await onDelete();
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : intl.formatMessage(messages.deleteConceptFailed),
      );
    }
    setDeleting(false);
  };

  const addTerm = (locale: string) => {
    if (isCreatingConcept) store.addCreatingTerm(locale, `new-${crypto.randomUUID()}`);
    else store.startNewTerm(locale);
  };

  const reviewTerm = termGroups
    .filter((group) => group.locale !== sourceLocale)
    .flatMap((group) => group.terms)
    .find((term) => !store.deletedTermIds.has(term.id));
  const showReviewPanel = Boolean(!isCreatingConcept && canContribute && reviewTerm);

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
        controls={
          <>
            {historyLink ? (
              <Button variant="outline" render={historyLink}>
                <ClockCounterClockwiseIcon data-icon="inline-start" />
                <FormattedMessage {...messages.conceptHistory} />
              </Button>
            ) : null}
            {canDelete ? (
              <ConceptMenu name={conceptName} onDelete={() => setAskingToDelete(true)} />
            ) : null}
          </>
        }
        actions={
          canContribute ? (
            <>
              <Button type="button" variant="outline" onClick={onCancel}>
                <FormattedMessage {...messages.cancelTermAction} />
              </Button>
              <Button
                type="button"

                pending={saving}
                done={savedMark.labelAt()}
                disabled={!store.canSave}
                onClick={() => void save()}
              >
                <FormattedMessage
                  {...(isCreatingConcept ? messages.saveTerm : messages.saveChanges)}
                />
              </Button>
            </>
          ) : null
        }
      />
      {canContribute ? null : (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.viewOnly} />
        </LockedNote>
      )}
      {saveFailure.notice}
      <ViewOnlyFields when={!canContribute}>
        <Columns spacing="4u" collapseBelow="large">
          <Column width="fluid">
            <Rows spacing="2u">
              <Row
                spacing="1u"
                alignX="spaceBetween"
                alignY="center"
                constrainChildren={false}
                collapseBelow="small"
              >
                <Column width="fluid">
                  <SearchField
                    label={intl.formatMessage(messages.filterLanguages)}
                    placeholder={intl.formatMessage(messages.filterLanguages)}
                    value={store.languageFilter}
                    disabled={isDirty}
                    onValueChange={(value) => store.setLanguageFilter(value)}
                  />
                </Column>
                {canContribute ? (
                  <Button
                    type="button"
                    variant="outline"
                    width="full-on-mobile"
                    disabled={locales.length === 0}
                    onClick={() => store.setLocalePickerOpen(true)}
                  >
                    <PlusIcon />
                    <FormattedMessage {...messages.addTerm} />
                  </Button>
                ) : null}
              </Row>
              <TermLanguageDialog
                open={store.localePickerOpen}
                onOpenChange={(open) => store.setLocalePickerOpen(open)}
                locales={locales}
                onPick={addTerm}
              />
              <Box display="grid" spacing="2u">
                {isCreatingConcept
                  ? store.creatingTermGroups.map((group) => (
                      <LanguageTerms
                        key={group.locale}
                        locale={group.locale}
                        isSource={group.locale === sourceLocale}
                        onAddTerm={canContribute ? () => addTerm(group.locale) : undefined}
                      >
                        {group.terms.map((term) => (
                          <CreatingTerm
                            key={term.id}
                            store={store}
                            termId={term.id}
                            isSource={term.locale === sourceLocale}
                            matchingDefaults={matchingDefaults}
                          />
                        ))}
                      </LanguageTerms>
                    ))
                  : null}
                {termGroups.map((group) => (
                  <LanguageTerms
                    key={group.locale}
                    locale={group.locale}
                    isSource={group.locale === sourceLocale}
                    onAddTerm={canContribute ? () => store.startNewTerm(group.locale) : undefined}
                  >
                    {group.terms.map((term) => (
                      <SavedTerm
                        key={term.id}
                        store={store}
                        term={term}
                        canContribute={canContribute}
                        matchingDefaults={matchingDefaults}
                      />
                    ))}
                    {store.newTermLocale === group.locale && canContribute ? (
                      <AddedTerm store={store} matchingDefaults={matchingDefaults} />
                    ) : null}
                  </LanguageTerms>
                ))}
              </Box>
              {!isCreatingConcept &&
              termsPage &&
              (termsPage.onShowMore || !store.languageFilter) ? (
                <ListEnd things="terms" {...termsPage} />
              ) : null}
            </Rows>
          </Column>
          <Column width="19rem">
            <Rows spacing="3u">
              {showReviewPanel && reviewTerm ? (
                <TermReviewPanel
                  locale={reviewTerm.locale}
                  draft={store.termDraftFor(reviewTerm)}
                  onStatusChange={(status) => store.updateTermDraft(reviewTerm.id, { status })}
                />
              ) : null}
              <ConceptFields
                name={sourceTermText}
                draft={store.conceptDraft}
                uploadingPicture={store.uploadingPicture}
                pictureUrl={pictureUrl}
                onUploadPicture={onUploadPicture}
                onUploadingPictureChange={(uploading) => store.setUploadingPicture(uploading)}
                onChange={(patch) => store.updateConceptDraft(patch)}
              />
            </Rows>
          </Column>
        </Columns>
      </ViewOnlyFields>
      <DeleteDialog
        open={askingToDelete}
        title={
          <FormattedMessage
            {...messages.confirmDeleteConceptTitle}
            values={{ name: conceptName }}
          />
        }
        description={<FormattedMessage {...messages.confirmDeleteConceptDescription} />}
        confirmLabel={<FormattedMessage {...messages.deleteConcept} />}
        pending={deleting}
        failure={
          deleteError !== null ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteConceptFailed)}
              reason={deleteError}
            />
          ) : null
        }
        onOpenChange={(open) => {
          setAskingToDelete(open);
          if (!open) setDeleteError(null);
        }}
        onConfirm={() => void deleteConcept()}
      />
    </Box>
  );
});

/** What people rarely do with a concept, and can't take back. */
function ConceptMenu({ name, onDelete }: { name: string; onDelete: () => void }) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.moreActions, { name });
  return (
    <DropdownMenu presentation="auto">
      <DropdownMenuTrigger
        render={<Button type="button" size="icon" variant="quiet" aria-label={label} />}
      >
        <DotsThreeIcon weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label={label}>
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <TrashIcon />
          <FormattedMessage {...messages.deleteConcept} />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A term of a concept that is not saved yet. */
const CreatingTerm = observer(function CreatingTerm({
  store,
  termId,
  isSource,
  matchingDefaults,
}: {
  store: GlossaryConceptStore;
  termId: string;
  isSource: boolean;
  matchingDefaults: TermMatchingDefaults;
}) {
  const term = store.creatingTermDrafts.find(({ id }) => id === termId);
  if (!term) return null;
  const isExpanded = store.expandedCreatingTermIds.has(termId);
  return (
    <Fragment>
      <TermRow
        draft={term}
        autoFocus={store.creatingTermDrafts.at(-1)?.id === termId}
        required={isSource}
        onChange={(patch) => store.updateCreatingTermDraft(termId, patch)}
        action={
          <TermDetailsToggle
            open={isExpanded}
            onToggle={() => store.toggleExpandedCreatingTerm(termId)}
          />
        }
      />
      {isExpanded ? (
        <TableRow background="muted">
          <TableCell colSpan={TERM_COLUMNS}>
            <TermDetails
              draft={term}
              defaults={matchingDefaults}
              onChange={(patch) => store.updateCreatingTermDraft(termId, patch)}
            >
              {!isSource ? (
                <Box display="flex" alignX="end" border="top" paddingTop="1.5u">
                  <DeleteTermButton onDelete={() => store.removeCreatingTerm(termId)} />
                </Box>
              ) : null}
            </TermDetails>
          </TableCell>
        </TableRow>
      ) : null}
    </Fragment>
  );
});

/** A saved term, with what people changed since. */
const SavedTerm = observer(function SavedTerm({
  store,
  term,
  canContribute,
  matchingDefaults,
}: {
  store: GlossaryConceptStore;
  term: EditedTerm;
  canContribute: boolean;
  matchingDefaults: TermMatchingDefaults;
}) {
  const draft = store.termDraftFor(term);
  if (store.deletedTermIds.has(term.id)) {
    return <RemovedTermRow term={draft.term} onUndo={() => store.restoreTerm(term.id)} />;
  }
  const isExpanded = store.expandedTermIds.has(term.id);
  return (
    <Fragment>
      <TermRow
        draft={draft}
        editable={canContribute}
        changed={store.isTermDirty(term)}
        onChange={(patch) => store.updateTermDraft(term.id, patch)}
        action={
          <TermDetailsToggle open={isExpanded} onToggle={() => store.toggleExpandedTerm(term.id)} />
        }
      />
      {isExpanded ? (
        <TableRow background="muted">
          <TableCell colSpan={TERM_COLUMNS}>
            <TermDetails
              draft={draft}
              defaults={matchingDefaults}
              onChange={(patch) => store.updateTermDraft(term.id, patch)}
            >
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
                  ID {term.id} · <ExactTime value={term.createdAt} /> ·{" "}
                  <ExactTime value={term.updatedAt} />
                </Text>
                {canContribute ? (
                  <DeleteTermButton onDelete={() => store.markTermForDeletion(term.id)} />
                ) : null}
              </Box>
            </TermDetails>
          </TableCell>
        </TableRow>
      ) : null}
    </Fragment>
  );
});

/** The term people are adding to a saved concept. Its details are always open. */
const AddedTerm = observer(function AddedTerm({
  store,
  matchingDefaults,
}: {
  store: GlossaryConceptStore;
  matchingDefaults: TermMatchingDefaults;
}) {
  const intl = useIntl();
  return (
    <Fragment>
      <TermRow
        draft={store.newTermDraft}
        changed={store.newTermIsDirty}
        autoFocus
        onChange={(patch) => store.updateNewTermDraft(patch)}
        action={
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={intl.formatMessage(messages.cancelEdit)}
            onClick={() => store.cancelNewTerm()}
          >
            <TrashIcon />
          </Button>
        }
      />
      <TableRow>
        <TableCell colSpan={TERM_COLUMNS}>
          <TermDetails
            draft={store.newTermDraft}
            defaults={matchingDefaults}
            onChange={(patch) => store.updateNewTermDraft(patch)}
          />
        </TableCell>
      </TableRow>
    </Fragment>
  );
});

function DeleteTermButton({ onDelete }: { onDelete: () => void }) {
  return (
    <Button type="button" variant="destructive" onClick={onDelete}>
      <TrashIcon />
      <FormattedMessage {...messages.deleteTerm} />
    </Button>
  );
}
