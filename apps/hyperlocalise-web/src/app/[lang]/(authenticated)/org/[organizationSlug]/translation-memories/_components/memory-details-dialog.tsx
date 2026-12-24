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
import { toast } from "sonner";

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

import type { MemoryDetails } from "../store/translation-memories-page-store";
import { memoryDetailsDialogMessages as messages } from "./memory-details-dialog.messages";

export const MEMORY_NAME_MAX_LENGTH = 200;
/** Enough to say what a memory is for. A longer one from before this limit stays until it changes. */
export const MEMORY_DESCRIPTION_MAX_LENGTH = 280;

/** Edits the name and description of a workspace memory. The library and the memory's page share it. */
export function MemoryDetailsDialog({
  organizationSlug,
  memory,
  onClose,
}: {
  organizationSlug: string;
  /** The memory to edit, or null while the dialog is closed. */
  memory: MemoryDetails | null;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const save = useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; description?: string }) =>
      client.memory.update(organizationSlug, id, body),
    onSuccess: async (_, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: translationMemoryQueryKey(organizationSlug, id),
        }),
      ]);
      toast.success(intl.formatMessage(messages.saved));
      onClose();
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
  onSave: (changes: { id: string; name?: string; description?: string }) => void;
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
  const [initial] = useState({ name: memory.name, description: memory.description });
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [submitted, setSubmitted] = useState(false);

  const nameChanged = name.trim() !== initial.name;
  const descriptionChanged = description.trim() !== initial.description.trim();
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
    if (!nameChanged && !descriptionChanged) {
      onCancel();
      return;
    }
    // Only what changed, so someone else's edit to the other field stays.
    onSave({
      id: memory.id,
      ...(nameChanged ? { name: name.trim() } : {}),
      ...(descriptionChanged ? { description: description.trim() } : {}),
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
        <MemorySourceLocaleField sourceLocales={memory.sourceLocales} />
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

/** The source language, which entries fix, and why it cannot be edited here. */
function MemorySourceLocaleField({ sourceLocales }: { sourceLocales: readonly string[] }) {
  const intl = useIntl();
  const hint =
    sourceLocales.length === 0
      ? messages.sourceLocaleUnsetHint
      : sourceLocales.length === 1
        ? messages.sourceLocaleFixed
        : messages.sourceLocalesFixed;
  return (
    <Field density="compact">
      <FieldLabel>
        <FormattedMessage {...messages.sourceLocaleLabel} />
      </FieldLabel>
      <InputGroup>
        <InputGroupInput
          readOnly
          value={
            sourceLocales.length === 0
              ? intl.formatMessage(messages.sourceLocaleUnset)
              : sourceLocales.map((locale) => formatLocaleOptionLabel(intl, locale)).join(", ")
          }
        />
        {sourceLocales.length > 0 ? (
          <InputGroupAddon align="inline-end">
            <LockSimpleIcon aria-hidden />
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      <FieldDescription>
        <FormattedMessage {...hint} />
      </FieldDescription>
    </Field>
  );
}
