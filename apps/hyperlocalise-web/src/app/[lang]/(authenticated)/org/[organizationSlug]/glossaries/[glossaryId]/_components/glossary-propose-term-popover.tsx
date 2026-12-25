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
import { useId, useMemo, useState, type FormEvent } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Language } from "@/components/ui/language";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import { glossaryProposalsMessages as messages } from "./glossary-proposals.messages";
import { invalidateGlossaryContents } from "./invalidate-glossary";

const TERM_MAX_LENGTH = 1000;
const REASON_MAX_LENGTH = 1000;

/** Lets a contributor send a term to the glossary's managers. */
export function GlossaryProposeTermPopover({
  organizationSlug,
  glossaryId,
  sourceLocale,
  targetLocales,
}: {
  organizationSlug: string;
  glossaryId: string;
  sourceLocale: string;
  /** The languages the glossary already has or needs, offered first. */
  targetLocales: readonly string[];
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const sentMark = useDoneMark();
  const id = useId();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const locales = useMemo(
    () =>
      [...new Set([...targetLocales, ...COMMON_LOCALES])].filter(
        (locale) => locale !== sourceLocale,
      ),
    [sourceLocale, targetLocales],
  );
  const [open, setOpen] = useState(false);
  const [sourceTerm, setSourceTerm] = useState("");
  const [translation, setTranslation] = useState("");
  const [pickedLocale, setPickedLocale] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const locale = pickedLocale ?? locales[0] ?? "";
  const canSubmit = Boolean(sourceTerm.trim() && translation.trim() && locale);

  const propose = useMutation({
    onMutate: failure.clear,
    mutationFn: () =>
      goSvcClient.glossary.proposals.create(organizationSlug, glossaryId, {
        sourceTerm: sourceTerm.trim(),
        translation: translation.trim(),
        locale,
        source: "contributor",
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      }),
    onSuccess: async () => {
      setOpen(false);
      setSourceTerm("");
      setTranslation("");
      setReason("");
      sentMark.show(intl.formatMessage(doneMarkMessages.sent));
      await invalidateGlossaryContents(queryClient, organizationSlug, glossaryId);
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.sendFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSubmit && !propose.isPending) propose.mutate();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" size="sm" done={sentMark.labelAt()} />}>
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...messages.proposeTerm} />
      </PopoverTrigger>
      <PopoverContent align="end" width="xl">
        <PopoverHeader>
          <PopoverTitle>
            <FormattedMessage {...messages.proposeTerm} />
          </PopoverTitle>
          <PopoverDescription>
            <FormattedMessage {...messages.proposeDescription} />
          </PopoverDescription>
        </PopoverHeader>
        <form className="grid gap-3" onSubmit={submit}>
          <Field density="compact">
            <FieldLabel htmlFor={`${id}-source`}>
              <FormattedMessage
                {...messages.sourceTerm}
                values={{ language: formatLocaleDisplayName(intl, sourceLocale) }}
              />
            </FieldLabel>
            <Input
              id={`${id}-source`}
              required
              maxLength={TERM_MAX_LENGTH}
              value={sourceTerm}
              onChange={(event) => setSourceTerm(event.currentTarget.value)}
            />
          </Field>
          <Field density="compact">
            <FieldLabel htmlFor={`${id}-locale`}>
              <FormattedMessage {...messages.language} />
            </FieldLabel>
            <Select value={locale} onValueChange={(value) => setPickedLocale(value)}>
              <SelectTrigger id={`${id}-locale`} width="full">
                <SelectValue>
                  <Language locale={locale} show="name" />
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {locales.map((option) => (
                  <SelectItem
                    key={option}
                    value={option}
                    label={formatLocaleDisplayName(intl, option)}
                  >
                    <Language locale={option} show="name" />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field density="compact">
            <FieldLabel htmlFor={`${id}-translation`}>
              <FormattedMessage {...messages.translation} />
            </FieldLabel>
            <Input
              id={`${id}-translation`}
              required
              maxLength={TERM_MAX_LENGTH}
              value={translation}
              onChange={(event) => setTranslation(event.currentTarget.value)}
            />
          </Field>
          <Field density="compact">
            <FieldLabel htmlFor={`${id}-reason`}>
              <FormattedMessage {...messages.why} />
            </FieldLabel>
            <Textarea
              id={`${id}-reason`}
              rows={2}
              maxLength={REASON_MAX_LENGTH}
              placeholder={intl.formatMessage(messages.whyPlaceholder)}
              value={reason}
              onChange={(event) => setReason(event.currentTarget.value)}
            />
          </Field>
          {failure.notice}
          <Row spacing="1u" alignX="end" width="auto">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" size="sm" pending={propose.isPending} disabled={!canSubmit}>
              <FormattedMessage {...messages.submit} />
            </Button>
          </Row>
        </form>
      </PopoverContent>
    </Popover>
  );
}
