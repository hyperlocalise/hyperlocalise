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
"use client";

import { useId, useRef } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { Textarea } from "@/components/ui/textarea";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { tmAddEntryDialogMessages } from "./tm-add-entry-dialog.messages";
import { TmEntryLocaleField } from "./tm-entry-locale-field";
import { TmEntryPlaceholderCheck } from "./tm-entry-placeholder-check";
import { TmEntryReviewStateField } from "./tm-entry-review-state";
import { translationMemoryDetailPageContentMessages as messages } from "./translation-memory-detail-page-content.messages";
import { buildTmEntryLocaleOptions } from "../store/tm-entry-list-state";
import type { TmEntryForm } from "../store/translation-memory-detail-store";
import { useTranslationMemoryDetailStore } from "../store/translation-memory-detail-store-context";

const APPROVER_STATUSES = ["pending", "approved"] as const;
const DRAFT_ONLY = ["pending"] as const;

export const TmAddEntryDialog = observer(function TmAddEntryDialog({
  organizationSlug,
  memoryId,
  localeCoverage,
  canReview,
  onAdded,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  /** Whether the entry can be saved as approved. */
  canReview: boolean;
  onAdded: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const store = useTranslationMemoryDetailStore();
  const { client } = useGoSvcClient();
  const form = store.entryForm;
  const targetRef = useRef<HTMLTextAreaElement>(null);
  const sourceId = useId();
  const targetId = useId();
  const keyId = useId();

  const saveEntry = useMutation({
    mutationFn: async (values: TmEntryForm) => {
      const key = values.key.trim();
      try {
        return await client.memory.entries.create(organizationSlug, memoryId, {
          sourceLocale: values.sourceLocale.trim(),
          targetLocale: values.targetLocale.trim(),
          sourceText: values.sourceText.trim(),
          targetText: values.targetText.trim(),
          matchScore: 100,
          reviewStatus: canReview ? values.reviewStatus : "pending",
          ...(key ? { key } : {}),
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveEntryFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async () => {
      await onAdded();
      store.closeDialog("add-entry");
      toast.success(intl.formatMessage(messages.entryAdded));
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog
      open={store.dialog === "add-entry"}
      onOpenChange={(open) => {
        if (!open) store.closeDialog("add-entry");
      }}
    >
      <DialogContent size="2xl">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.addEntryDialogTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.addEntryDialogDescription} />
          </DialogDescription>
        </DialogHeader>
        <Rows spacing="2u">
          <Grid columns={{ medium: 2, base: 1 }} spacing="1.5u">
            <Rows spacing="0.5u">
              <TmEntryLocaleField
                label={intl.formatMessage(messages.sourceLocaleLabel)}
                value={form.sourceLocale}
                locales={buildTmEntryLocaleOptions({
                  localeCoverage,
                  selected: form.sourceLocale,
                })}
                onValueChange={(sourceLocale) => store.patchEntryForm({ sourceLocale })}
              />
              {store.sourceLocaleOrigin ? (
                <FieldDescription>
                  <FormattedMessage
                    {...(store.sourceLocaleOrigin === "memory"
                      ? tmAddEntryDialogMessages.sourceLocaleHint
                      : tmAddEntryDialogMessages.sourceLocaleProjectHint)}
                  />
                </FieldDescription>
              ) : null}
            </Rows>
            <TmEntryLocaleField
              label={intl.formatMessage(messages.targetLocaleLabel)}
              value={form.targetLocale}
              locales={buildTmEntryLocaleOptions({
                localeCoverage,
                selected: form.targetLocale,
              })}
              onValueChange={(targetLocale) => store.patchEntryForm({ targetLocale })}
            />
            <Field density="compact">
              <FieldLabel htmlFor={sourceId}>
                <FormattedMessage {...messages.sourceTextLabel} />
              </FieldLabel>
              <Textarea
                id={sourceId}
                value={form.sourceText}
                onChange={(event) => store.patchEntryForm({ sourceText: event.target.value })}
              />
            </Field>
            <Field density="compact">
              <FieldLabel htmlFor={targetId}>
                <FormattedMessage {...messages.targetTextLabel} />
              </FieldLabel>
              <Textarea
                id={targetId}
                ref={targetRef}
                value={form.targetText}
                onChange={(event) => store.patchEntryForm({ targetText: event.target.value })}
              />
            </Field>
          </Grid>
          <TmEntryPlaceholderCheck
            source={form.sourceText}
            target={form.targetText}
            targetRef={targetRef}
            onTargetChange={(targetText) => store.patchEntryForm({ targetText })}
          />
          <Field density="compact">
            <FieldLabel htmlFor={keyId}>
              <FormattedMessage {...tmAddEntryDialogMessages.keyLabel} />
            </FieldLabel>
            <Input
              id={keyId}
              value={form.key}
              maxLength={1000}
              onChange={(event) => store.patchEntryForm({ key: event.target.value })}
            />
            <FieldDescription>
              <FormattedMessage {...tmAddEntryDialogMessages.keyHint} />
            </FieldDescription>
          </Field>
          <TmEntryReviewStateField
            value={canReview ? form.reviewStatus : "pending"}
            options={canReview ? APPROVER_STATUSES : DRAFT_ONLY}
            onValueChange={(status) =>
              store.patchEntryForm({ reviewStatus: status === "approved" ? "approved" : "pending" })
            }
          />
        </Rows>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => store.closeDialog("add-entry")}>
            <FormattedMessage {...messages.cancelAddEntry} />
          </Button>
          <Button
            type="button"
            disabled={!store.canSubmitEntry || saveEntry.isPending}
            onClick={() => saveEntry.mutate(form)}
          >
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.addEntry} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
});
