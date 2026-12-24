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
import { useMutation } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { useFailureNotice } from "@/components/ui/failure-notice";
import {
  GlossaryTermMetadataFields,
  glossaryTermMetadataToPayload,
} from "@/components/glossary/glossary-term-property-pickers";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { ContentEditorIntelligenceStore } from "@/components/content-editor/workspace/store/content-editor-intelligence-store";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { GlossaryPartOfSpeech } from "@/lib/glossary/glossary";
import { Button } from "@/components/ui/button";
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
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";

import { contentEditorIntelligencePanelMessages } from "@/components/content-editor/shared/content-editor.messages";

import {
  formatCatSharedWithTeamGlossaryName,
  type ContentEditorTeamGlossaryOption,
} from "./content-editor-team-glossary";

const CREATE_TEAM_GLOSSARY_VALUE = "__create__";

export type { ContentEditorTeamGlossaryOption };

function useAddToGlossaryStore() {
  const workspace = useOptionalCatWorkspace();
  const [localStore] = useState(() => new ContentEditorIntelligenceStore());
  return workspace?.intelligenceState ?? localStore;
}

export const ContentEditorAddToGlossary = observer(function ContentEditorAddToGlossary({
  organizationSlug,
  projectId,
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
}: {
  organizationSlug?: string;
  projectId?: string;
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
}) {
  const intl = useIntl();
  const primaryTermId = useId();
  const definitionId = useId();
  const targetTermId = useId();
  const newGlossaryNameId = useId();
  const canCreate = Boolean(
    canContribute && organizationSlug && projectId && sourceLocale && teamId,
  );
  const scopedTeamGlossaries = useMemo(
    () => teamGlossaries.filter((glossary) => glossary.teamId === teamId),
    [teamGlossaries, teamId],
  );
  const defaultGlossaryName = useMemo(
    () => formatCatSharedWithTeamGlossaryName(intl, teamName),
    [intl, teamName],
  );
  const store = useAddToGlossaryStore();
  const glossaryWizardPrimedRef = useRef(false);
  if (!glossaryWizardPrimedRef.current) {
    glossaryWizardPrimedRef.current = true;
    store.primeGlossaryWizard({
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
      ...store.glossaryCreated.filter(
        (glossary) => !seen.has(glossary.id) && glossary.teamId === teamId,
      ),
    ];
  }, [store.glossaryCreated, scopedTeamGlossaries, teamId]);
  const pickerListId = useId();
  const [pickerOpen, setPickerOpen] = useState(false);
  const selectedGlossaryId = store.glossarySelectedId;
  const isCreateDialogOpen = store.glossaryCreateDialogOpen;
  const newGlossaryName = store.glossaryNewName;
  const primaryTerm = store.glossaryPrimaryTerm;
  const definition = store.glossaryDefinition;
  const translatable = store.glossaryTranslatable;
  const targetDraft = store.glossaryTargetDraft;
  const sourceMetadata = store.glossarySourceMetadata;
  const targetMetadata = store.glossaryTargetMetadata;

  const selectedGlossary =
    glossaries.find((glossary) => glossary.id === selectedGlossaryId) ?? glossaries[0];
  const { client: goSvcClient } = useGoSvcClient();
  const canSubmit = Boolean(
    canContribute && organizationSlug && selectedGlossary && primaryTerm.trim(),
  );

  const addFailure = useFailureNotice();
  const createFailure = useFailureNotice();
  const createGlossary = useMutation({
    onMutate: createFailure.clear,
    mutationFn: async () => {
      if (!organizationSlug || !projectId) {
        throw new Error(
          intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossaryCreateFailed),
        );
      }
      const name = newGlossaryName.trim();
      if (!name) {
        throw new Error(
          intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossaryCreateFailed),
        );
      }
      try {
        return await goSvcClient.glossary.create(organizationSlug, {
          name,
          sourceLocale,
          controlLevel: "team",
          teamId,
          projectIds: [projectId],
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossaryCreateFailed),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: (body) => {
      const created: ContentEditorTeamGlossaryOption = {
        id: body.glossary.id,
        name: body.glossary.name,
        teamId,
      };
      store.rememberCreatedGlossary(created);
      onTeamGlossaryCreated?.(created);
      toast.success(
        intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossaryCreateSuccess),
      );
    },
    onError: (error: Error) => {
      createFailure.show(
        intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossaryCreateFailed),
        error,
      );
    },
  });

  const addConcept = useMutation({
    onMutate: addFailure.clear,
    mutationFn: async () => {
      if (!organizationSlug || !selectedGlossary) {
        throw new Error(
          intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossaryUnavailable),
        );
      }
      const source = primaryTerm.trim();
      const target = translatable ? targetDraft.trim() : "";
      const sourcePayload = glossaryTermMetadataToPayload(sourceMetadata);
      const targetPayload = glossaryTermMetadataToPayload(targetMetadata);
      const buildTerm = (
        locale: string,
        term: string,
        payload: ReturnType<typeof glossaryTermMetadataToPayload>,
      ) => {
        const { partOfSpeech, ...metadata } = payload;

        return {
          locale,
          term,
          forbidden: false as const,
          ...metadata,
          ...(partOfSpeech ? { partOfSpeech: partOfSpeech as GlossaryPartOfSpeech } : {}),
        };
      };
      const terms = [
        buildTerm(sourceLocale, source, sourcePayload),
        ...(target ? [buildTerm(targetLocale, target, targetPayload)] : []),
      ];
      const trimmedDefinition = definition.trim();
      try {
        return await goSvcClient.glossary.concepts.create(organizationSlug, selectedGlossary.id, {
          primaryTerm: source,
          definition: trimmedDefinition || undefined,
          translatable,
          proposalSource: "content_editor",
          terms,
        });
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossaryFailed),
          ),
          { cause: error },
        );
      }
    },
    onSuccess: () => {
      toast.success(
        intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossarySuccess),
      );
      onAdded?.();
    },
    onError: (error: Error) => {
      addFailure.show(
        intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossaryFailed),
        error,
      );
    },
  });

  if (!canContribute) {
    return null;
  }

  const isBusy = addConcept.isPending || createGlossary.isPending;
  const glossaryName =
    selectedGlossary?.name ??
    intl.formatMessage(contentEditorIntelligencePanelMessages.addToGlossaryPickerPlaceholder);
  const sharedWithTeamNote = formatCatSharedWithTeamGlossaryName(intl, teamName);

  const openCreateDialog = () => {
    setPickerOpen(false);
    store.setGlossaryCreateDialogOpen(true, defaultGlossaryName);
  };

  return (
    <Box borderRadius="panel" border="standard" background="faint" padding="1.5u">
      {showTitle ? (
        <Title tagName="h3" typographyRole="group-title" tone="content">
          <FormattedMessage {...contentEditorIntelligencePanelMessages.addToGlossaryTitle} />
        </Title>
      ) : null}
      <Box display="grid" spacing="1.5u" paddingTop={showTitle ? "1.5u" : "0"}>
        <Text size="small" tone="subtle">
          {sharedWithTeamNote}
        </Text>
        <Box display="grid" minWidth="0" spacing="1u">
          <Field density="compact">
            <FieldLabel htmlFor={primaryTermId}>
              <FormattedMessage
                {...contentEditorIntelligencePanelMessages.addToGlossaryPrimaryLabel}
              />
            </FieldLabel>
            <Input
              id={primaryTermId}
              value={primaryTerm}
              onChange={(event) => store.setGlossaryPrimaryTerm(event.target.value)}
              disabled={isBusy}
            />
          </Field>
          <GlossaryTermMetadataFields
            value={sourceMetadata}
            onChange={(draft) => store.setGlossarySourceMetadata(draft)}
            disabled={isBusy}
          />
        </Box>
        {translatable ? (
          <Box display="grid" minWidth="0" spacing="1u">
            <Field density="compact">
              <FieldLabel htmlFor={targetTermId}>
                <FormattedMessage
                  {...contentEditorIntelligencePanelMessages.addToGlossaryTargetLabel}
                />
              </FieldLabel>
              <Input
                id={targetTermId}
                value={targetDraft}
                onChange={(event) => store.setGlossaryTargetDraft(event.target.value)}
                disabled={isBusy}
              />
            </Field>
            <GlossaryTermMetadataFields
              value={targetMetadata}
              onChange={(draft) => store.setGlossaryTargetMetadata(draft)}
              disabled={isBusy}
            />
          </Box>
        ) : null}
        <Field density="compact">
          <FieldLabel htmlFor={definitionId}>
            <FormattedMessage
              {...contentEditorIntelligencePanelMessages.addToGlossaryDefinitionLabel}
            />
          </FieldLabel>
          <Textarea
            id={definitionId}
            value={definition}
            onChange={(event) => store.setGlossaryDefinition(event.target.value)}
            disabled={isBusy}
            rows={2}
          />
        </Field>
        <label className="flex min-w-0 items-center gap-2 text-sm text-foreground">
          <Checkbox
            checked={translatable}
            onCheckedChange={(checked) => store.setGlossaryTranslatable(checked === true)}
            disabled={isBusy}
          />
          <FormattedMessage
            {...contentEditorIntelligencePanelMessages.addToGlossaryTranslatableLabel}
          />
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
                  aria-label={intl.formatMessage(
                    contentEditorIntelligencePanelMessages.addToGlossaryPickerLabel,
                  )}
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
                    contentEditorIntelligencePanelMessages.addToGlossaryPickerSearchPlaceholder,
                  )}
                />
                <CommandList
                  id={pickerListId}
                  aria-label={intl.formatMessage(
                    contentEditorIntelligencePanelMessages.addToGlossaryPickerLabel,
                  )}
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
                              store.setGlossarySelectedId(glossary.id);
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
                          <FormattedMessage
                            {...contentEditorIntelligencePanelMessages.addToGlossaryCreateOption}
                          />
                        </CommandItem>
                      </CommandGroup>
                    </>
                  ) : null}
                </CommandList>
                <CommandEmpty>
                  {intl.formatMessage(
                    contentEditorIntelligencePanelMessages.addToGlossaryPickerEmpty,
                  )}
                </CommandEmpty>
              </Command>
            </PopoverContent>
          </Popover>
          <Button
            type="button"
            size="sm"
            disabled={!canSubmit || isBusy}
            onClick={() => addConcept.mutate()}
          >
            <FormattedMessage {...contentEditorIntelligencePanelMessages.addToGlossaryAction} />
          </Button>
        </Row>
        {addFailure.notice}
      </Box>
      <Dialog
        open={isCreateDialogOpen}
        onOpenChange={(open) => {
          store.setGlossaryCreateDialogOpen(open);
          createFailure.clear();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage
                {...contentEditorIntelligencePanelMessages.addToGlossaryCreateDialogTitle}
              />
            </DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field density="compact">
              <FieldLabel htmlFor={newGlossaryNameId}>
                <FormattedMessage
                  {...contentEditorIntelligencePanelMessages.addToGlossaryCreateNameLabel}
                />
              </FieldLabel>
              <Input
                id={newGlossaryNameId}
                value={newGlossaryName}
                onChange={(event) => store.setGlossaryNewName(event.target.value)}
                disabled={createGlossary.isPending}
                placeholder={defaultGlossaryName}
              />
            </Field>
          </FieldGroup>
          {createFailure.notice}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={createGlossary.isPending}
              onClick={() => {
                store.setGlossaryCreateDialogOpen(false);
                createFailure.clear();
              }}
            >
              <FormattedMessage
                {...contentEditorIntelligencePanelMessages.addToGlossaryCreateCancel}
              />
            </Button>
            <Button
              type="button"
              disabled={createGlossary.isPending || !newGlossaryName.trim() || !canCreate}
              onClick={() => createGlossary.mutate()}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage
                {...contentEditorIntelligencePanelMessages.addToGlossaryCreateAction}
              />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Box>
  );
});
