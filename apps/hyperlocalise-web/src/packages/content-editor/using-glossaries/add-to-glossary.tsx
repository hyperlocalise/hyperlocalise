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
import { useId, useMemo, useRef, useState } from "react";
import { CaretDownIcon, PlusIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { TeamsIcon } from "@/components/ui/app-icons";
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
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useAction } from "@/hooks/use-action";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";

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
  showTitle?: boolean;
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
  const primaryTermId = useId();
  const definitionId = useId();
  const targetTermId = useId();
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
  const pickerListId = useId();
  const [pickerOpen, setPickerOpen] = useState(false);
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
  const glossaryName =
    selectedGlossary?.name ??
    intl.formatMessage(addToGlossaryMessages.addToGlossaryPickerPlaceholder);
  const sharedWithTeamNote = formatCatSharedWithTeamGlossaryName(intl, teamName);

  const openCreateDialog = () => {
    setPickerOpen(false);
    store.setCreateDialogOpen(true, defaultGlossaryName);
  };

  return (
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
        <Box display="grid" minWidth="0" spacing="1u">
          <Field density="compact">
            <FieldLabel htmlFor={primaryTermId}>
              <FormattedMessage {...addToGlossaryMessages.addToGlossaryPrimaryLabel} />
            </FieldLabel>
            <Input
              id={primaryTermId}
              value={primaryTerm}
              onChange={(event) => store.setPrimaryTerm(event.target.value)}
              disabled={isBusy}
            />
          </Field>
          <GlossaryTermMetadataFields
            value={sourceMetadata}
            onChange={(draft) => store.setSourceMetadata(draft)}
            disabled={isBusy}
          />
        </Box>
        {translatable ? (
          <Box display="grid" minWidth="0" spacing="1u">
            <Field density="compact">
              <FieldLabel htmlFor={targetTermId}>
                <FormattedMessage {...addToGlossaryMessages.addToGlossaryTargetLabel} />
              </FieldLabel>
              <Input
                id={targetTermId}
                value={targetDraft}
                onChange={(event) => store.setTargetDraft(event.target.value)}
                disabled={isBusy}
              />
            </Field>
            <GlossaryTermMetadataFields
              value={targetMetadata}
              onChange={(draft) => store.setTargetMetadata(draft)}
              disabled={isBusy}
            />
          </Box>
        ) : null}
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
        <label className="flex min-w-0 items-center gap-2 text-sm text-foreground">
          <Checkbox
            checked={translatable}
            onCheckedChange={(checked) => store.setTranslatable(checked === true)}
            disabled={isBusy}
          />
          <FormattedMessage {...addToGlossaryMessages.addToGlossaryTranslatableLabel} />
        </label>
        <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="field"
                  size="xs"
                  shape="pill"
                  width="shrink"
                  disabled={isBusy}
                  role="combobox"
                  aria-expanded={pickerOpen}
                  aria-controls={pickerOpen ? pickerListId : undefined}
                  aria-haspopup="listbox"
                  aria-label={intl.formatMessage(addToGlossaryMessages.addToGlossaryPickerLabel)}
                />
              }
            >
              <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
                {glossaryName}
              </Text>
              <CaretDownIcon className="size-3" />
            </PopoverTrigger>
            <PopoverContent align="start" side="top" padding="0" spacing="0">
              <Command>
                <CommandInput
                  placeholder={intl.formatMessage(
                    addToGlossaryMessages.addToGlossaryPickerSearchPlaceholder,
                  )}
                />
                <CommandList
                  id={pickerListId}
                  aria-label={intl.formatMessage(addToGlossaryMessages.addToGlossaryPickerLabel)}
                >
                  {glossaries.length > 0 ? (
                    <CommandGroup>
                      <CommandItems
                        items={glossaries}
                        search={(glossary) => ({ label: glossary.name })}
                      >
                        {(glossary) => (
                          <CommandItem
                            key={glossary.id}
                            value={glossary.id}
                            checked={selectedGlossary?.id === glossary.id}
                            onSelect={() => {
                              store.setSelectedId(glossary.id);
                              setPickerOpen(false);
                            }}
                          >
                            {glossary.name}
                          </CommandItem>
                        )}
                      </CommandItems>
                    </CommandGroup>
                  ) : null}
                  {canCreate ? (
                    <>
                      {glossaries.length > 0 ? <CommandSeparator /> : null}
                      <CommandGroup>
                        <CommandItem value={CREATE_TEAM_GLOSSARY_VALUE} onSelect={openCreateDialog}>
                          <PlusIcon className="size-4" />
                          <FormattedMessage {...addToGlossaryMessages.addToGlossaryCreateOption} />
                        </CommandItem>
                      </CommandGroup>
                    </>
                  ) : null}
                </CommandList>
                <CommandEmpty>
                  {intl.formatMessage(addToGlossaryMessages.addToGlossaryPickerEmpty)}
                </CommandEmpty>
              </Command>
            </PopoverContent>
          </Popover>
          <Button
            type="button"
            size="sm"
            disabled={!canSubmit || isBusy}
            onClick={() => {
              if (!requests || !selectedGlossary) return;
              addConcept.start({ requests, glossaryId: selectedGlossary.id });
            }}
          >
            <FormattedMessage {...addToGlossaryMessages.addToGlossaryAction} />
          </Button>
        </Row>
        {/* Under the glossary it created, where a long name can't push it out. */}
        {created.markAt()}
        {addFailure.notice}
      </Box>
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
        submitDisabled={!newGlossaryName.trim() || !canCreate}
        pending={createGlossary.isPending}
        onSubmit={() => {
          if (requests) createGlossary.start({ requests });
        }}
      >
        <FormDialogName
          label={intl.formatMessage(addToGlossaryMessages.addToGlossaryCreateNameLabel)}
          placeholder={defaultGlossaryName}
          value={newGlossaryName}
          disabled={createGlossary.isPending}
          onValueChange={(name) => store.setNewName(name)}
        />
      </FormDialog>
    </Box>
  );
});
