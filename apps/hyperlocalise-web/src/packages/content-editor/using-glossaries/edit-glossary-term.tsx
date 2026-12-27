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
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FloppyDiskIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { Spinner } from "@/components/ui/spinner";
import { useAction } from "@/hooks/use-action";
import { contentLang } from "@/lib/i18n/content-language";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { localeDirection } from "@/lib/i18n/locales";
import { GlossaryTermMetadataFields } from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";
import type { ContentEditorGlossaryConceptTerm } from "@/packages/strings/describing-strings/string-types";

import { editGlossaryTermMessages as messages } from "./edit-glossary-term.messages";
import {
  glossaryTermDeletion,
  glossaryTermDraft,
  glossaryTermPatch,
  type EditableGlossaryConcept,
  type GlossaryConceptPatch,
  type GlossaryTermDraft,
} from "./glossary-term-changes";

/** How the app reads and changes a concept. Each rejects with the reason, if there is one to show. */
export type ContentEditorGlossaryTermRequests = {
  load: (glossaryId: string, conceptId: string) => Promise<EditableGlossaryConcept>;
  save: (glossaryId: string, conceptId: string, patch: GlossaryConceptPatch) => Promise<unknown>;
  deleteConcept: (glossaryId: string, conceptId: string) => Promise<unknown>;
};

/** What the dialog did to a term. The panel says so on its concept. */
export type ContentEditorGlossaryTermChange = "saved" | "deleted";

export type ContentEditorEditGlossaryTermDialogProps = {
  glossaryId: string;
  conceptId: string;
  /** The term as the card shows it. The dialog loads the saved one. */
  term: ContentEditorGlossaryConceptTerm;
  onClose: () => void;
  onChanged: (change: ContentEditorGlossaryTermChange) => void;
};

/** Changes or deletes one term of a glossary without leaving the string. */
export function ContentEditorEditGlossaryTermDialog({
  glossaryId,
  conceptId,
  term: shownTerm,
  requests,
  onClose,
  onChanged,
}: ContentEditorEditGlossaryTermDialogProps & { requests: ContentEditorGlossaryTermRequests }) {
  const intl = useIntl();
  const [concept, setConcept] = useState<EditableGlossaryConcept | null>(null);
  const [draft, setDraft] = useState<GlossaryTermDraft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadCount, setLoadCount] = useState(0);
  const [confirmsDelete, setConfirmsDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const saveFailure = useFailureNotice();

  const termId = shownTerm.id;
  useEffect(() => {
    let cancelled = false;
    requests.load(glossaryId, conceptId).then(
      (loaded) => {
        if (cancelled) return;
        const saved = loaded.terms.find(({ id }) => id === termId);
        setConcept(loaded);
        setDraft(saved ? glossaryTermDraft(saved) : null);
      },
      (error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [requests, glossaryId, conceptId, termId, loadCount]);

  const term = concept?.terms.find(({ id }) => id === termId);
  const patch = useMemo(
    () => (concept && term && draft ? glossaryTermPatch(concept, term, draft) : null),
    [concept, draft, term],
  );
  const deletion = concept && term ? glossaryTermDeletion(concept, term) : null;
  const isEmpty = draft !== null && !draft.term.trim();
  const language = formatLocaleDisplayName(intl, shownTerm.locale);

  const save = useAction({
    onStart: saveFailure.clear,
    run: (patch: GlossaryConceptPatch) => requests.save(glossaryId, conceptId, patch),
    onDone: () => {
      onClose();
      onChanged("saved");
    },
    onFail: (_, error) => saveFailure.show(intl.formatMessage(messages.saveFailed), error),
  });
  const remove = useAction({
    onStart: () => setDeleteError(null),
    run: (deletion: GlossaryConceptPatch | null) =>
      deletion
        ? requests.save(glossaryId, conceptId, deletion)
        : requests.deleteConcept(glossaryId, conceptId),
    onDone: () => {
      onClose();
      onChanged("deleted");
    },
    onFail: (_, error) => setDeleteError(error instanceof Error ? error.message : ""),
  });

  const deleteLabel = (
    <FormattedMessage {...(deletion ? messages.deleteTerm : messages.deleteConcept)} />
  );

  function reload() {
    setLoadError(null);
    setConcept(null);
    setLoadCount((count) => count + 1);
  }

  return (
    <>
      <FormDialog
        open
        onOpenChange={(open) => {
          if (!open && !save.isPending) onClose();
        }}
        title={<FormattedMessage {...messages.title} values={{ language }} />}
        description={<FormattedMessage {...messages.description} />}
        showDescription
        failure={saveFailure.notice}
        otherAction={
          term ? (
            <Button
              type="button"
              variant="ghost"
              tone="critical"
              disabled={save.isPending}
              onClick={() => setConfirmsDelete(true)}
            >
              <TrashIcon data-icon="inline-start" />
              {deleteLabel}
            </Button>
          ) : null
        }
        properties={
          draft ? (
            <GlossaryTermMetadataFields
              value={draft}
              onChange={(metadata) => setDraft({ ...draft, ...metadata })}
              disabled={save.isPending}
            />
          ) : null
        }
        submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
        submitLabel={<FormattedMessage {...messages.save} />}
        submitDisabled={!patch || isEmpty}
        pending={save.isPending}
        onSubmit={() => {
          if (patch) save.start(patch);
        }}
      >
        {loadError !== null ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.loadFailed} />}
            description={loadError}
            onRetry={reload}
          />
        ) : !concept ? (
          <Box display="flex" alignX="center" paddingY="4u">
            <Spinner size="lg" />
          </Box>
        ) : !draft ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.termGone} />}
            onRetry={reload}
          />
        ) : (
          <>
            <FormDialogName
              label={intl.formatMessage(messages.termLabel)}
              placeholder={intl.formatMessage(messages.termLabel)}
              lang={contentLang(shownTerm.locale)}
              dir={localeDirection(shownTerm.locale)}
              value={draft.term}
              error={isEmpty ? intl.formatMessage(messages.termRequired) : undefined}
              disabled={save.isPending}
              maxLength={1000}
              onValueChange={(term) => setDraft({ ...draft, term })}
            />
            <FormDialogText
              label={intl.formatMessage(messages.noteLabel)}
              placeholder={intl.formatMessage(messages.notePlaceholder)}
              value={draft.note}
              disabled={save.isPending}
              onValueChange={(note) => setDraft({ ...draft, note })}
            />
          </>
        )}
      </FormDialog>
      <DeleteDialog
        open={confirmsDelete}
        onOpenChange={(open) => {
          if (open) return;
          setConfirmsDelete(false);
          setDeleteError(null);
        }}
        title={<FormattedMessage {...messages.deleteTitle} values={{ name: term?.term ?? "" }} />}
        description={
          <FormattedMessage
            {...(deletion ? messages.deleteTermDescription : messages.deleteConceptDescription)}
            values={{ language }}
          />
        }
        warning={deletion ? <FormattedMessage {...messages.deleteTermWarning} /> : undefined}
        confirmLabel={deleteLabel}
        pending={remove.isPending}
        failure={
          deleteError === null ? null : (
            <FailureNotice
              title={intl.formatMessage(
                deletion ? messages.deleteTermFailed : messages.deleteConceptFailed,
              )}
              reason={deleteError}
            />
          )
        }
        onConfirm={() => remove.start(deletion)}
      />
    </>
  );
}

/** Renders `ContentEditorEditGlossaryTermDialog` with the app's requests. */
export type RenderEditGlossaryTerm = (props: ContentEditorEditGlossaryTermDialogProps) => ReactNode;
