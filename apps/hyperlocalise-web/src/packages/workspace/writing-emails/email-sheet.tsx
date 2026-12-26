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
import { useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import { EMAIL_NAMES, type EmailType } from "./email-names";
import { EmailPreviewSection } from "./email-preview";
import { EmailTextField } from "./email-text-field";
import {
  EVERY_LANGUAGE,
  hasOwnWords,
  type EmailDraft,
  type EmailLayout,
  type EmailRules,
  type EmailText,
  type SavedEmail,
  type SaveEmailResult,
} from "./emails";
import { useEmailPreview, type LoadEmailPreview } from "./use-email-preview";
import { writingEmailsMessages as messages } from "./writing-emails.messages";

export type EmailSheetProps = {
  type: EmailType;
  /** The words of this email that are saved, in any language. */
  saved: readonly SavedEmail[];
  rules: EmailRules;
  /** Where a test goes: the address of the person writing. */
  testAddress: string;
  loadPreview: LoadEmailPreview;
  onSave: (draft: EmailDraft, expectedRevision: number) => Promise<SaveEmailResult>;
  onSendTest: (draft: EmailDraft) => Promise<void>;
  onClose: () => void;
};

const BLANK: EmailText = { subject: "", message: "" };
const errorReason = (error: unknown) => (error instanceof Error ? error.message : undefined);

export function EmailLanguage({ locale }: { locale: string }) {
  return locale === EVERY_LANGUAGE ? (
    <FormattedMessage {...messages.everyLanguage} />
  ) : (
    <Language locale={locale} show="name" />
  );
}

/** Writes one email. Mount it when it opens, so it starts from the saved words. */
export function EmailSheet({
  type,
  saved,
  rules,
  testAddress,
  loadPreview,
  onSave,
  onSendTest,
  onClose,
}: EmailSheetProps) {
  const intl = useIntl();
  const panelRef = useRef<HTMLDivElement>(null);
  const languageRef = useRef<HTMLButtonElement>(null);
  // What this person saved or was shown here is newer than the list of the page.
  const [known, setKnown] = useState<readonly SavedEmail[]>(saved);
  const wordsIn = (locale: string) => known.find((email) => email.locale === locale);

  const [locale, setLocale] = useState<string>(
    () => saved.find((email) => hasOwnWords(email))?.locale ?? EVERY_LANGUAGE,
  );
  const base = wordsIn(locale);
  const [text, setText] = useState<EmailText>(() => pick(base));
  const [layout, setLayout] = useState<EmailLayout>("single");
  /** Where people want to go while something is not saved. */
  const [leavingTo, setLeavingTo] = useState<{ locale: string } | "close" | null>(null);

  const draft: EmailDraft = { type, locale, ...text };
  const problems = {
    subject: rules.problem("subject", text.subject, type),
    message: rules.problem("message", text.message, type),
  };
  const hasProblem = problems.subject !== null || problems.message !== null;
  const isChanged = !isSameText(text, pick(base));
  const { preview, isError, retry } = useEmailPreview({
    load: loadPreview,
    draft,
    layout,
    paused: problems.subject?.kind === "too_long" || problems.message?.kind === "too_long",
  });

  const failure = useFailureNotice();
  const saveMark = useDoneMark();
  const testMark = useDoneMark();

  const change = (next: Partial<EmailText>) => {
    failure.clear();
    setText((current) => ({ ...current, ...next }));
  };
  const remember = (email: SavedEmail) =>
    setKnown((emails) => [...emails.filter((other) => other.locale !== email.locale), email]);

  const save = useAction({
    onStart: failure.clear,
    run: (sent: EmailDraft) => onSave(sent, base?.revision ?? 0),
    onDone: (result, sent) => {
      if (result.status === "changed") {
        const theirs = result.latest;
        if (theirs) remember(theirs);
        failure.show(
          intl.formatMessage(messages.saveFailed),
          intl.formatMessage(messages.changedReason),
          theirs
            ? {
                label: <FormattedMessage {...messages.showTheirs} />,
                onClick: () => setText(pick(theirs)),
              }
            : undefined,
        );
        return;
      }
      remember(result.saved);
      // The server trims the ends. What was typed meanwhile stays.
      setText((current) => (isSameText(current, sent) ? pick(result.saved) : current));
      saveMark.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onFail: (_draft, error) =>
      failure.show(intl.formatMessage(messages.saveFailed), errorReason(error)),
  });

  const sendTest = useAction({
    onStart: failure.clear,
    run: onSendTest,
    onDone: () => testMark.show(intl.formatMessage(messages.testSent)),
    onFail: (_draft, error) =>
      failure.show(intl.formatMessage(messages.sendTestFailed), errorReason(error)),
  });

  const leave = (to: { locale: string } | "close") => {
    setLeavingTo(null);
    if (to === "close") {
      onClose();
      return;
    }
    failure.clear();
    setLocale(to.locale);
    setText(pick(wordsIn(to.locale)));
  };
  const askToLeave = (to: { locale: string } | "close") => {
    if (save.isPending) return;
    if (isChanged) setLeavingTo(to);
    else leave(to);
  };

  const locales = [EVERY_LANGUAGE, ...rules.locales];

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) askToLeave("close");
      }}
    >
      <SheetContent
        ref={panelRef}
        size="2xl"
        // The sheet moves the focus once its code has loaded, and people can be writing by then.
        initialFocus={() => {
          const focused = document.activeElement;
          return focused instanceof HTMLElement && panelRef.current?.contains(focused)
            ? focused
            : languageRef.current;
        }}
      >
        <SheetHeader divider>
          <SheetTitle>
            <FormattedMessage {...EMAIL_NAMES[type]} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...messages.sheetDescription} />
          </SheetDescription>
        </SheetHeader>
        <SheetBody>
          <Box paddingTop="3u">
            <Rows spacing="3u">
              <Field density="compact">
                <FieldLabel>
                  <FormattedMessage {...messages.languageLabel} />
                </FieldLabel>
                <Select
                  value={locale}
                  disabled={save.isPending}
                  onValueChange={(next) => {
                    if (next && next !== locale) askToLeave({ locale: next });
                  }}
                >
                  <SelectTrigger ref={languageRef} width="full">
                    <SelectValue>
                      <EmailLanguage locale={locale} />
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {locales.map((option) => (
                      <SelectItem key={option} value={option}>
                        <EmailLanguage locale={option} />
                        {hasOwnWords(pick(wordsIn(option))) ? (
                          <Text tagName="span" size="xsmall" tone="subtle">
                            <FormattedMessage {...messages.ownWords} />
                          </Text>
                        ) : null}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {locale === EVERY_LANGUAGE ? (
                  <FieldDescription>
                    <FormattedMessage {...messages.languageHelp} />
                  </FieldDescription>
                ) : null}
              </Field>
              <EmailTextField
                label={intl.formatMessage(messages.subjectLabel)}
                value={text.subject}
                onChange={(subject) => change({ subject })}
                variables={rules.variables(type)}
                problem={problems.subject}
                placeholder={preview?.standardSubject}
              />
              <EmailTextField
                label={intl.formatMessage(messages.messageLabel)}
                value={text.message}
                onChange={(message) => change({ message })}
                variables={rules.variables(type)}
                problem={problems.message}
                placeholder={intl.formatMessage(messages.messagePlaceholder)}
                multiline
              />
              <EmailPreviewSection
                preview={preview}
                isError={isError}
                onRetry={retry}
                layout={layout}
                onLayoutChange={setLayout}
              />
              <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={hasProblem}
                  pending={sendTest.isPending}
                  done={testMark.labelAt()}
                  onClick={() => sendTest.start(draft)}
                >
                  <FormattedMessage {...messages.sendTest} />
                </Button>
                <Text size="small" tone="subtle" breakBehavior="anywhere">
                  <FormattedMessage {...messages.testHelp} values={{ email: testAddress }} />
                </Text>
              </Row>
            </Rows>
          </Box>
        </SheetBody>
        <SheetFooter divider>
          {failure.notice}
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            {hasOwnWords(text) ? (
              <Button
                type="button"
                variant="ghost"
                disabled={save.isPending}
                onClick={() => change(BLANK)}
              >
                <FormattedMessage {...messages.useOurWords} />
              </Button>
            ) : null}
            <Box display="flex" pushToEnd spacing="1u">
              <Button type="button" variant="outline" onClick={() => askToLeave("close")}>
                <FormattedMessage {...messages.close} />
              </Button>
              <Button
                type="button"
                disabled={!isChanged || hasProblem}
                pending={save.isPending}
                done={saveMark.labelAt()}
                onClick={() => save.start(draft)}
              >
                <FormattedMessage {...messages.save} />
              </Button>
            </Box>
          </Row>
        </SheetFooter>
        <ConfirmDialog
          open={leavingTo !== null}
          onOpenChange={(open) => {
            if (!open) setLeavingTo(null);
          }}
          title={<FormattedMessage {...messages.discardTitle} />}
          description={<FormattedMessage {...messages.discardDescription} />}
          confirmLabel={<FormattedMessage {...messages.discard} />}
          cancelLabel={<FormattedMessage {...messages.keepWriting} />}
          destructive
          onConfirm={() => {
            if (leavingTo) leave(leavingTo);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

function pick(email: SavedEmail | undefined): EmailText {
  return email ? { subject: email.subject, message: email.message } : BLANK;
}

function isSameText(one: EmailText, other: EmailText) {
  return one.subject === other.subject && one.message === other.message;
}
