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
import { useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

import { dictionaryEditDetailsMessages as messages } from "./dictionary-edit-details-dialog.messages";

export function DictionaryEditDetailsDialog({
  open,
  onOpenChange,
  name,
  description,
  pending,
  error,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  description: string;
  pending: boolean;
  error?: string | null;
  onSave: (values: { name: string; description: string }) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent size="lg">
        {open ? (
          <DictionaryEditDetailsForm
            name={name}
            description={description}
            pending={pending}
            error={error}
            onCancel={() => onOpenChange(false)}
            onSave={onSave}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function DictionaryEditDetailsForm({
  name: initialName,
  description: initialDescription,
  pending,
  error,
  onCancel,
  onSave,
}: {
  name: string;
  description: string;
  pending: boolean;
  error?: string | null;
  onCancel: () => void;
  onSave: (values: { name: string; description: string }) => void;
}) {
  const intl = useIntl();
  const nameId = useId();
  const nameHelpId = useId();
  const descriptionId = useId();
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [submitted, setSubmitted] = useState(false);
  const nameMissing = !name.trim();

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (nameMissing) return;
        onSave({ name: name.trim(), description: description.trim() });
      }}
    >
      <DialogHeader>
        <DialogTitle>
          <FormattedMessage {...messages.title} />
        </DialogTitle>
        <DialogDescription>
          <FormattedMessage {...messages.description} />
        </DialogDescription>
      </DialogHeader>
      <Box display="grid" spacing="0.75u">
        <Label htmlFor={nameId}>
          <FormattedMessage {...messages.nameLabel} />
        </Label>
        <Input
          id={nameId}
          value={name}
          autoFocus
          maxLength={200}
          aria-describedby={nameHelpId}
          aria-invalid={submitted && nameMissing}
          onChange={(event) => setName(event.target.value)}
        />
        <p
          id={nameHelpId}
          className={
            submitted && nameMissing ? "text-xs text-destructive" : "text-xs text-muted-foreground"
          }
        >
          {intl.formatMessage(submitted && nameMissing ? messages.nameRequired : messages.nameHelp)}
        </p>
      </Box>
      <Box display="grid" spacing="0.75u">
        <Label htmlFor={descriptionId}>
          <FormattedMessage {...messages.descriptionLabel} />
        </Label>
        <Textarea
          id={descriptionId}
          value={description}
          rows={3}
          maxLength={10000}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Box>
      {error ? (
        <Text size="small" tone="critical">
          {error}
        </Text>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          <FormattedMessage {...messages.cancel} />
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner data-icon="inline-start" /> : null}
          <FormattedMessage {...messages.save} />
        </Button>
      </DialogFooter>
    </form>
  );
}
