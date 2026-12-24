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
import { memo, useId, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LockSimpleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Textarea } from "@/components/ui/textarea";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { translationMemoryQueryKey } from "@/lib/memory/translation-memory-query";

import { ProjectSourceLocalePicker } from "../../projects/_components/project-locale-picker";
import type { MemoryDetails } from "../store/translation-memories-page-store";
import { memoryDetailsDialogMessages as messages } from "./memory-details-dialog.messages";
import { MemoryTargetLocalesField } from "./memory-target-locales-field";

export const MEMORY_NAME_MAX_LENGTH = 200;
/** Enough to say what a memory is for. A longer one from before this limit stays until it changes. */
export const MEMORY_DESCRIPTION_MAX_LENGTH = 280;

type MemoryChanges = {
  name?: string;
  description?: string;
  sourceLocale?: string;
  targetLocales?: string[];
};

/** Edits the name, description and languages of a workspace memory. The library and the memory's page share it. */
export function MemoryDetailsDialog({
  organizationSlug,
  memory,
  onSaved,
  onClose,
}: {
  organizationSlug: string;
  /** The memory to edit, or null while the dialog is closed. */
  memory: MemoryDetails | null;
  /** Runs once the page has the new details. */
  onSaved: (memoryId: string) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const save = useMutation({
    mutationFn: ({ id, ...body }: MemoryChanges & { id: string }) =>
      client.memory.update(organizationSlug, id, body),
    onSuccess: async (_, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: translationMemoryQueryKey(organizationSlug, id),
        }),
      ]);
      onClose();
      onSaved(id);
    },
  });

  return (
    <Dialog
      open={memory !== null}
      onOpenChange={(open) => {
        if (open || save.isPending) return;
        save.reset();
        onClose();
      }}
    >
      <DialogContent size="md">
        <MemoryDetailsBody
          memory={memory}
          isSaving={save.isPending}
          error={
            save.error
              ? goSvcErrorMessage(save.error, intl.formatMessage(messages.saveFailed))
              : null
          }
          onCancel={() => {
            save.reset();
            onClose();
          }}
          onSave={save.mutate}
        />
      </DialogContent>
    </Dialog>
  );
}

type MemoryDetailsFormProps = {
  isSaving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (changes: MemoryChanges & { id: string }) => void;
};

/** Keeps the last memory on show while the dialog fades out, after the caller has cleared it. */
const MemoryDetailsBody = memo(
  function MemoryDetailsBody({
    memory,
    ...props
  }: MemoryDetailsFormProps & { memory: MemoryDetails | null }) {
    return memory ? <MemoryDetailsForm key={memory.id} memory={memory} {...props} /> : null;
  },
  (_, next) => next.memory === null,
);

function MemoryDetailsForm({
  memory,
  isSaving,
  error,
  onCancel,
  onSave,
}: MemoryDetailsFormProps & { memory: MemoryDetails }) {
  const intl = useIntl();
  const countId = useId();
  // What the person started from. `memory` can be refreshed while they type, and comparing with the
  // newer values would send an untouched field back and undo someone else's edit.
  const [initial] = useState({
    name: memory.name,
    description: memory.description,
    sourceLocale: memory.sourceLocale ?? "",
    targetLocales: memory.targetLocales,
  });
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [sourceLocale, setSourceLocale] = useState(initial.sourceLocale);
  const [targetLocales, setTargetLocales] = useState(initial.targetLocales);
  const [submitted, setSubmitted] = useState(false);

  const nameChanged = name.trim() !== initial.name;
  const descriptionChanged = description.trim() !== initial.description.trim();
  // With entries the language is fixed, also when they came while the dialog was open.
  const sourceLocaleChanged =
    memory.sourceLocales.length === 0 && sourceLocale !== initial.sourceLocale;
  const targetLocalesChanged =
    targetLocales.toSorted().join() !== initial.targetLocales.toSorted().join();
  const tooLong = (max: number) => intl.formatMessage(messages.nameTooLong, { max });
  const nameError = !name.trim()
    ? intl.formatMessage(messages.nameRequired)
    : name.trim().length > MEMORY_NAME_MAX_LENGTH
      ? tooLong(MEMORY_NAME_MAX_LENGTH)
      : undefined;
  const descriptionError =
    descriptionChanged && description.trim().length > MEMORY_DESCRIPTION_MAX_LENGTH
      ? tooLong(MEMORY_DESCRIPTION_MAX_LENGTH)
      : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (isSaving || nameError || descriptionError) return;
    if (!nameChanged && !descriptionChanged && !sourceLocaleChanged && !targetLocalesChanged) {
      onCancel();
      return;
    }
    // Only what changed, so someone else's edit to another field stays.
    onSave({
      id: memory.id,
      ...(nameChanged ? { name: name.trim() } : {}),
      ...(descriptionChanged ? { description: description.trim() } : {}),
      ...(sourceLocaleChanged ? { sourceLocale } : {}),
      ...(targetLocalesChanged ? { targetLocales } : {}),
    });
  }

  return (
    <form onSubmit={submit} className="contents">
      <DialogHeader>
        <DialogTitle>
          <FormattedMessage {...messages.title} />
        </DialogTitle>
        <DialogDescription>
          <FormattedMessage {...messages.description} />
        </DialogDescription>
      </DialogHeader>
      <Box display="grid" spacing="2u">
        <Field density="compact">
          <FieldLabel>
            <FormattedMessage {...messages.nameLabel} />
          </FieldLabel>
          <Input
            value={name}
            disabled={isSaving}
            onChange={(event) => setName(event.target.value)}
          />
          <FieldError errors={submitted && nameError ? [{ message: nameError }] : undefined} />
        </Field>
        <Field density="compact">
          <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
            <FieldLabel>
              <FormattedMessage {...messages.descriptionLabel} />
            </FieldLabel>
            <Box
              tagName="span"
              id={countId}
              textNumeric="tabular"
              textSize="xsmall"
              textTone={descriptionError ? "critical" : "subtle"}
            >
              <FormattedMessage
                {...messages.characterCount}
                values={{
                  current: description.trim().length,
                  max: MEMORY_DESCRIPTION_MAX_LENGTH,
                }}
              />
            </Box>
          </Row>
          <Textarea
            value={description}
            disabled={isSaving}
            aria-describedby={countId}
            onChange={(event) => setDescription(event.target.value)}
          />
          <FieldError errors={descriptionError ? [{ message: descriptionError }] : undefined} />
        </Field>
        {memory.sourceLocales.length > 0 ? (
          <FixedSourceLocaleField memory={memory} />
        ) : (
          <ProjectSourceLocalePicker
            value={sourceLocale}
            onChange={(locale) => {
              setSourceLocale(locale);
              setTargetLocales(targetLocales.filter((target) => target !== locale));
            }}
            disabled={isSaving}
            description={<FormattedMessage {...messages.sourceLocaleHint} />}
          />
        )}
        <MemoryTargetLocalesField
          value={targetLocales}
          onChange={setTargetLocales}
          sourceLocale={sourceLocale}
          disabled={isSaving}
          description={<FormattedMessage {...messages.targetLocalesHint} />}
        />
      </Box>
      {error && !isSaving ? (
        <Alert intent="destructive" announce="urgent">
          <WarningCircleIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={isSaving} onClick={onCancel}>
          <FormattedMessage {...messages.cancel} />
        </Button>
        <Button
          type="submit"
          pending={isSaving}
          pendingLabel={<FormattedMessage {...messages.saving} />}
        >
          <FormattedMessage {...messages.save} />
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The source language of a memory with entries, and why it cannot be edited. */
function FixedSourceLocaleField({ memory }: { memory: MemoryDetails }) {
  const intl = useIntl();
  const locales = [
    ...new Set([...(memory.sourceLocale ? [memory.sourceLocale] : []), ...memory.sourceLocales]),
  ];
  return (
    <Field density="compact">
      <FieldLabel>
        <FormattedMessage {...messages.sourceLocaleLabel} />
      </FieldLabel>
      <InputGroup>
        <InputGroupInput
          readOnly
          value={locales.map((locale) => formatLocaleOptionLabel(intl, locale)).join(", ")}
        />
        <InputGroupAddon align="inline-end">
          <LockSimpleIcon aria-hidden />
        </InputGroupAddon>
      </InputGroup>
      <FieldDescription>
        <FormattedMessage
          {...(locales.length === 1 ? messages.sourceLocaleFixed : messages.sourceLocalesFixed)}
        />
      </FieldDescription>
    </Field>
  );
}
