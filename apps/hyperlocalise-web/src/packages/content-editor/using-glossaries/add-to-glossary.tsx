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
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { GlossariesIcon, TeamsIcon } from "@/components/ui/app-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import {
  GlossaryTermMetadataFields,
  type GlossaryTermMetadataDraft,
  glossaryTermMetadataToPayload,
} from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";
import type { GlossaryPartOfSpeech } from "@/lib/glossary/glossary-term-properties";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Checkbox } from "@/components/ui/checkbox";
import { useAction } from "@/hooks/use-action";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Language } from "@/components/ui/language";
import { localeDirection } from "@/lib/i18n/locales";
import { Text, Title } from "@/components/ui/typography";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Textarea } from "@/components/ui/textarea";
import { useRequired } from "@/components/ui/use-form-mistakes";

import { addToGlossaryMessages } from "./add-to-glossary.messages";

import { ContentEditorAddToGlossaryStore } from "./add-to-glossary-store";
import {
  formatCatSharedWithTeamGlossaryName,
  type ContentEditorTeamGlossaryOption,
} from "./team-glossary";

const CREATE_TEAM_GLOSSARY_VALUE = "__create__";

type ConceptTerm = {
  locale: string;
  term: string;
  forbidden: false;
  partOfSpeech?: GlossaryPartOfSpeech;
} & Omit<ReturnType<typeof glossaryTermMetadataToPayload>, "partOfSpeech">;

/** What the form asks the app to do. Each rejects with the reason, if there is one to show. */
export type ContentEditorAddToGlossaryRequests = {
  createGlossary: (glossary: {
    name: string;
    sourceLocale: string;
    teamId: string;
  }) => Promise<{ id: string; name: string }>;
  createConcept: (
    glossaryId: string,
    concept: {
      primaryTerm: string;
      definition?: string;
      translatable: boolean;
      terms: ConceptTerm[];
    },
  ) => Promise<unknown>;
};

export type ContentEditorAddToGlossaryProps = {
  teamId: string;
  teamName: string;
  sourceLocale: string;
  targetLocale: string;
  sourceTerm: string;
  targetTerm: string;
  teamGlossaries: ContentEditorTeamGlossaryOption[];
  canContribute: boolean;
  /** Left out where a heading above the form already says it. A dialog always has its title. */
  showTitle?: boolean;
  /** Shows the form as a dialog, for a page without a panel to put it in. */
  onClose?: () => void;
  onAdded?: () => void;
  onTeamGlossaryCreated?: (glossary: ContentEditorTeamGlossaryOption) => void;
};

export const ContentEditorAddToGlossary = observer(function ContentEditorAddToGlossary({
  teamId,
  teamName,
  sourceLocale,
  targetLocale,
  sourceTerm,
  targetTerm,
  teamGlossaries,
  canContribute,
  showTitle = true,
  onClose,
  onAdded,
  onTeamGlossaryCreated,
  requests,
  store: keptStore,
}: ContentEditorAddToGlossaryProps & {
  /** Left out where concepts can't be saved, which disables the buttons. */
  requests?: ContentEditorAddToGlossaryRequests;
  /** Keeps the created glossaries after the form closes. */
  store?: ContentEditorAddToGlossaryStore;
}) {
  const intl = useIntl();
  const definitionId = useId();
  const canCreate = Boolean(canContribute && requests && sourceLocale && teamId);
  const scopedTeamGlossaries = useMemo(
    () => teamGlossaries.filter((glossary) => glossary.teamId === teamId),
    [teamGlossaries, teamId],
  );
  const defaultGlossaryName = useMemo(
    () => formatCatSharedWithTeamGlossaryName(intl, teamName),
    [intl, teamName],
  );
  const [ownStore] = useState(() => new ContentEditorAddToGlossaryStore());
  const store = keptStore ?? ownStore;
  const glossaryWizardPrimedRef = useRef(false);
  if (!glossaryWizardPrimedRef.current) {
    glossaryWizardPrimedRef.current = true;
    store.prime({
      sourceTerm,
      targetTerm,
      selectedGlossaryId: scopedTeamGlossaries[0]?.id ?? "",
      defaultGlossaryName,
    });
  }
  const glossaries = useMemo(() => {
    const seen = new Set(scopedTeamGlossaries.map((glossary) => glossary.id));
    return [
      ...scopedTeamGlossaries,
      ...store.created.filter((glossary) => !seen.has(glossary.id) && glossary.teamId === teamId),
    ];
  }, [store.created, scopedTeamGlossaries, teamId]);
  const selectedGlossaryId = store.selectedId;
  const isCreateDialogOpen = store.createDialogOpen;
  const newGlossaryName = store.newName;
  const primaryTerm = store.primaryTerm;
  const definition = store.definition;
  const translatable = store.translatable;
  const targetDraft = store.targetDraft;
  const sourceMetadata = store.sourceMetadata;
  const targetMetadata = store.targetMetadata;

  const selectedGlossary =
    glossaries.find((glossary) => glossary.id === selectedGlossaryId) ?? glossaries[0];
  const canSubmit = Boolean(canContribute && requests && selectedGlossary && primaryTerm.trim());

  const created = useDoneMark();
  const addFailure = useFailureNotice();
  const createFailure = useFailureNotice();
  const createGlossary = useAction({
    onStart: createFailure.clear,
    run: async ({ requests }: { requests: ContentEditorAddToGlossaryRequests }) =>
      requests.createGlossary({ name: newGlossaryName.trim(), sourceLocale, teamId }),
    onDone: ({ id, name }) => {
      const glossary: ContentEditorTeamGlossaryOption = { id, name, teamId };
      store.rememberCreated(glossary);
      onTeamGlossaryCreated?.(glossary);
      created.show(intl.formatMessage(doneMarkMessages.created));
    },
    onFail: (_, error) => {
      createFailure.show(
        intl.formatMessage(addToGlossaryMessages.addToGlossaryCreateFailed),
        error,
      );
    },
  });

  const addConcept = useAction({
    onStart: addFailure.clear,
    run: async ({
      requests,
      glossaryId,
    }: {
      requests: ContentEditorAddToGlossaryRequests;
      glossaryId: string;
    }) => {
      const source = primaryTerm.trim();
      const target = translatable ? targetDraft.trim() : "";
      const buildTerm = (
        locale: string,
        term: string,
        draft: GlossaryTermMetadataDraft,
      ): ConceptTerm => {
        const { partOfSpeech, ...metadata } = glossaryTermMetadataToPayload(draft);

        return {
          locale,
          term,
          forbidden: false,
          ...metadata,
          ...(partOfSpeech ? { partOfSpeech: partOfSpeech as GlossaryPartOfSpeech } : {}),
        };
      };
      await requests.createConcept(glossaryId, {
        primaryTerm: source,
        definition: definition.trim() || undefined,
        translatable,
        terms: [
          buildTerm(sourceLocale, source, sourceMetadata),
          ...(target ? [buildTerm(targetLocale, target, targetMetadata)] : []),
        ],
      });
    },
    onDone: () => onAdded?.(),
    onFail: (_, error) => {
      addFailure.show(intl.formatMessage(addToGlossaryMessages.addToGlossaryFailed), error);
    },
  });

  if (!canContribute) {
    return null;
  }

  const isBusy = addConcept.isPending || createGlossary.isPending;
  const sharedWithTeamNote = formatCatSharedWithTeamGlossaryName(intl, teamName);

  const start = () => {
    if (!requests || !selectedGlossary) return;
    addConcept.start({ requests, glossaryId: selectedGlossary.id });
  };

  const definitionField = (
    <Field density="compact">
      <FieldLabel htmlFor={definitionId}>
        <FormattedMessage {...addToGlossaryMessages.addToGlossaryDefinitionLabel} />
      </FieldLabel>
      <Textarea
        id={definitionId}
        value={definition}
        onChange={(event) => store.setDefinition(event.target.value)}
        disabled={isBusy}
        rows={2}
      />
    </Field>
  );

  const terms = (
    <>
      <ConceptTermFields
        label={<FormattedMessage {...addToGlossaryMessages.addToGlossaryPrimaryLabel} />}
        locale={sourceLocale}
        term={primaryTerm}
        required={intl.formatMessage(addToGlossaryMessages.addToGlossaryPrimaryRequired)}
        onTermChange={(term) => store.setPrimaryTerm(term)}
        metadata={sourceMetadata}
        onMetadataChange={(draft) => store.setSourceMetadata(draft)}
        disabled={isBusy}
      />
      {translatable ? (
        <ConceptTermFields
          label={<FormattedMessage {...addToGlossaryMessages.addToGlossaryTargetLabel} />}
          locale={targetLocale}
          term={targetDraft}
          onTermChange={(term) => store.setTargetDraft(term)}
          metadata={targetMetadata}
          onMetadataChange={(draft) => store.setTargetMetadata(draft)}
          disabled={isBusy}
        />
      ) : null}
    </>
  );

  const translatableField = (
    <label className="flex min-w-0 items-center gap-2 text-sm text-foreground">
      <Checkbox
        checked={translatable}
        onCheckedChange={(checked) => store.setTranslatable(checked === true)}
        disabled={isBusy}
      />
      <FormattedMessage {...addToGlossaryMessages.addToGlossaryTranslatableLabel} />
    </label>
  );

  const glossaryPicker = (
    <PropertyMenu
      name={intl.formatMessage(addToGlossaryMessages.addToGlossaryPickerLabel)}
      value={
        selectedGlossary?.name ?? (
          <FormattedMessage {...addToGlossaryMessages.addToGlossaryPickerPlaceholder} />
        )
      }
      empty={!selectedGlossary}
      icon={<GlossariesIcon />}
      showCaret
      disabled={isBusy}
      searchPlaceholder={intl.formatMessage(
        addToGlossaryMessages.addToGlossaryPickerSearchPlaceholder,
      )}
      groups={[
        {
          id: "glossaries",
          options: glossaries.map(({ id, name }) => ({
            value: id,
            label: name,
            icon: <GlossariesIcon />,
            checked: selectedGlossary?.id === id,
            onSelect: () => store.setSelectedId(id),
          })),
        },
        {
          id: "create",
          options: canCreate
            ? [
                {
                  value: CREATE_TEAM_GLOSSARY_VALUE,
                  label: intl.formatMessage(addToGlossaryMessages.addToGlossaryCreateOption),
                  icon: <PlusIcon />,
                  onSelect: () => store.setCreateDialogOpen(true, defaultGlossaryName),
                },
              ]
            : [],
        },
      ]}
      emptyMessage={intl.formatMessage(addToGlossaryMessages.addToGlossaryPickerEmpty)}
    />
  );

  const form = onClose ? (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open && !isBusy) onClose();
      }}
      size="2xl"
      title={<FormattedMessage {...addToGlossaryMessages.addToGlossaryTitle} />}
      description={sharedWithTeamNote}
      failure={addFailure.notice}
      properties={glossaryPicker}
      note={
        <Row spacing="1u" alignY="center" width="auto" wrap="wrap">
          <TeamsIcon aria-hidden className="size-4 shrink-0" />
          <Text size="small" breakBehavior="anywhere">
            {sharedWithTeamNote}
          </Text>
          {created.markAt()}
        </Row>
      }
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...addToGlossaryMessages.addToGlossaryAction} />}
      submitDisabled={!requests || createGlossary.isPending}
      missing={[
        !selectedGlossary && intl.formatMessage(addToGlossaryMessages.addToGlossaryPickerRequired),
      ]}
      pending={addConcept.isPending}
      onSubmit={start}
    >
      <Grid columns={{ small: translatable ? 2 : 1, base: 1 }} spacing="2u">
        {terms}
      </Grid>
      {definitionField}
      {translatableField}
    </FormDialog>
  ) : (
    <Box borderRadius="panel" border="standard" background="faint" padding="1.5u">
      {showTitle ? (
        <Title tagName="h3" typographyRole="group-title" tone="content">
          <FormattedMessage {...addToGlossaryMessages.addToGlossaryTitle} />
        </Title>
      ) : null}
      <Box display="grid" spacing="1.5u" paddingTop={showTitle ? "1.5u" : "0"}>
        <Text size="small" tone="subtle">
          {sharedWithTeamNote}
        </Text>
        {terms}
        {definitionField}
        {translatableField}
        <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
          {glossaryPicker}
          <Button type="button" size="sm" disabled={!canSubmit || isBusy} onClick={start}>
            <FormattedMessage {...addToGlossaryMessages.addToGlossaryAction} />
          </Button>
        </Row>
        {/* Under the glossary it created, where a long name can't push it out. */}
        {created.markAt()}
        {addFailure.notice}
      </Box>
    </Box>
  );

  return (
    <>
      {form}
      <FormDialog
        open={isCreateDialogOpen}
        onOpenChange={(open) => {
          if (createGlossary.isPending) return;
          store.setCreateDialogOpen(open);
          createFailure.clear();
        }}
        title={<FormattedMessage {...addToGlossaryMessages.addToGlossaryCreateDialogTitle} />}
        description={sharedWithTeamNote}
        failure={createFailure.notice}
        note={
          <Row spacing="1u" alignY="center" width="auto">
            <TeamsIcon aria-hidden className="size-4 shrink-0" />
            <Text size="small" breakBehavior="anywhere">
              {sharedWithTeamNote}
            </Text>
          </Row>
        }
        submitLabel={<FormattedMessage {...addToGlossaryMessages.addToGlossaryCreateAction} />}
        submitDisabled={!canCreate}
        pending={createGlossary.isPending}
        onSubmit={() => {
          if (requests) createGlossary.start({ requests });
        }}
      >
        <FormDialogName
          label={intl.formatMessage(addToGlossaryMessages.addToGlossaryCreateNameLabel)}
          placeholder={defaultGlossaryName}
          value={newGlossaryName}
          required={intl.formatMessage(addToGlossaryMessages.addToGlossaryNameRequired)}
          disabled={createGlossary.isPending}
          onValueChange={(name) => store.setNewName(name)}
        />
      </FormDialog>
    </>
  );
});

function ConceptTermFields({
  label,
  locale,
  term,
  required,
  onTermChange,
  metadata,
  onMetadataChange,
  disabled,
}: {
  label: ReactNode;
  locale: string;
  term: string;
  /** What to enter, when the dialog needs this term. */
  required?: string;
  onTermChange: (term: string) => void;
  metadata: GlossaryTermMetadataDraft;
  onMetadataChange: (draft: GlossaryTermMetadataDraft) => void;
  disabled: boolean;
}) {
  const id = useId();
  const missing = useRequired(term, required);
  return (
    <Box display="grid" minWidth="0" spacing="1u" alignY="start">
      <Field density="compact">
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Text tagName="span" size="small" tone="subtle">
            <Language locale={locale} show="name" />
          </Text>
        </Row>
        <Input
          id={id}
          lang={contentLang(locale)}
          dir={localeDirection(locale)}
          value={term}
          onChange={(event) => onTermChange(event.target.value)}
          disabled={disabled}
        />
        <FieldError>{missing}</FieldError>
      </Field>
      <GlossaryTermMetadataFields
        value={metadata}
        onChange={onMetadataChange}
        disabled={disabled}
      />
    </Box>
  );
}
