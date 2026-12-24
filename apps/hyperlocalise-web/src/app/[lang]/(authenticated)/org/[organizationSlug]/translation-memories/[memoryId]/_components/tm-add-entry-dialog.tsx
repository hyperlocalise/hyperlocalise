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

import { useRef } from "react";
import { KeyIcon, PlusIcon, TranslateIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogTextFrame } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { StatusIcon } from "@/components/ui/status-panel";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { localeDirection } from "@/lib/i18n/locales";

import { tmAddEntryDialogMessages } from "./tm-add-entry-dialog.messages";
import { TmEntryPlaceholderCheck } from "./tm-entry-placeholder-check";
import { TM_ENTRY_STATUS_MESSAGES, tmEntryEffectMessage } from "./tm-entry-review-state";
import { tmEntryReviewStateMessages as reviewStateMessages } from "./tm-entry-review-state.messages";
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
  const failure = useFailureNotice();

  const saveEntry = useMutation({
    onMutate: failure.clear,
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
    onError: (error) => failure.show(intl.formatMessage(messages.saveEntryFailed), error.message),
  });

  const reviewStatus = canReview ? form.reviewStatus : "pending";
  const reviewLabel = intl.formatMessage(reviewStateMessages.label);
  const keyLabel = intl.formatMessage(tmAddEntryDialogMessages.keyLabel);

  return (
    <FormDialog
      open={store.dialog === "add-entry"}
      onOpenChange={(open) => {
        if (open || saveEntry.isPending) return;
        store.closeDialog("add-entry");
        failure.clear();
      }}
      size="2xl"
      title={<FormattedMessage {...messages.addEntryDialogTitle} />}
      description={<FormattedMessage {...messages.addEntryDialogDescription} />}
      submitLabel={<FormattedMessage {...messages.addEntry} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitDisabled={!store.canSubmitEntry}
      pending={saveEntry.isPending}
      failure={failure.notice}
      note={
        store.canSubmitEntry ? null : (
          <FormattedMessage {...tmAddEntryDialogMessages.textsMissing} />
        )
      }
      onSubmit={() => saveEntry.mutate(form)}
    >
      <Grid columns={{ small: 2, base: 1 }} spacing="1.5u">
        <FormDialogTextFrame
          heading={
            <LocaleMenu
              name={intl.formatMessage(messages.sourceLocaleLabel)}
              value={form.sourceLocale || null}
              placeholder={intl.formatMessage(tmAddEntryDialogMessages.sourceLocalePlaceholder)}
              locales={buildTmEntryLocaleOptions({ localeCoverage })}
              allowOther
              showCaret
              onValueChange={(sourceLocale) => store.patchEntryForm({ sourceLocale })}
            />
          }
          help={
            store.sourceLocaleOrigin ? (
              <FormattedMessage
                {...(store.sourceLocaleOrigin === "memory"
                  ? tmAddEntryDialogMessages.sourceLocaleHint
                  : tmAddEntryDialogMessages.sourceLocaleProjectHint)}
              />
            ) : null
          }
          label={intl.formatMessage(messages.sourceTextLabel)}
          placeholder={intl.formatMessage(messages.sourceTextLabel)}
          lang={form.sourceLocale || undefined}
          dir={localeDirection(form.sourceLocale)}
          autoFocus
          value={form.sourceText}
          onValueChange={(sourceText) => store.patchEntryForm({ sourceText })}
        />
        <FormDialogTextFrame
          heading={
            <LocaleMenu
              name={intl.formatMessage(messages.targetLocaleLabel)}
              value={form.targetLocale || null}
              placeholder={intl.formatMessage(tmAddEntryDialogMessages.targetLocalePlaceholder)}
              icon={<TranslateIcon />}
              locales={buildTmEntryLocaleOptions({ localeCoverage })}
              allowOther
              showCaret
              onValueChange={(targetLocale) => store.patchEntryForm({ targetLocale })}
            />
          }
          label={intl.formatMessage(messages.targetTextLabel)}
          placeholder={intl.formatMessage(messages.targetTextLabel)}
          lang={form.targetLocale || undefined}
          dir={localeDirection(form.targetLocale)}
          ref={targetRef}
          value={form.targetText}
          onValueChange={(targetText) => store.patchEntryForm({ targetText })}
        />
      </Grid>
      <TmEntryPlaceholderCheck
        source={form.sourceText}
        target={form.targetText}
        targetRef={targetRef}
        onTargetChange={(targetText) => store.patchEntryForm({ targetText })}
      />
      <Box>
        <OptionRow
          label={reviewLabel}
          help={<FormattedMessage {...tmEntryEffectMessage(reviewStatus)} />}
        >
          <OptionSelect
            label={reviewLabel}
            value={reviewStatus}
            options={(canReview ? APPROVER_STATUSES : DRAFT_ONLY).map((status) => ({
              value: status,
              label: intl.formatMessage(TM_ENTRY_STATUS_MESSAGES[status]),
              icon: (
                <StatusIcon size="small" status={status === "approved" ? "passed" : "waiting"} />
              ),
            }))}
            disabled={!canReview || saveEntry.isPending}
            onValueChange={(status) => store.patchEntryForm({ reviewStatus: status })}
          />
        </OptionRow>
        <OptionRow
          label={keyLabel}
          help={<FormattedMessage {...tmAddEntryDialogMessages.keyHint} />}
        >
          <OptionInput
            label={keyLabel}
            icon={<KeyIcon />}
            width="full"
            maxLength={1000}
            value={form.key}
            onValueChange={(key) => store.patchEntryForm({ key })}
          />
        </OptionRow>
      </Box>
    </FormDialog>
  );
});
