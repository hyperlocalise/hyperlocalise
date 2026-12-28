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
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { BackIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Meter } from "@/components/ui/meter";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Text, Title } from "@/components/ui/typography";
import { contentLang } from "@/lib/i18n/content-language";
import {
  QaMqmErrorForm,
  useQaMqmSpanSelection,
  type QaMqmFormValues,
} from "@/packages/qa/reviewing-findings/qa-mqm-error-form";

import type { SampleError, SampleRules, SampleString, SeverityCounts } from "./sample";
import { sampleCheckerMessages as messages } from "./sample-checker.messages";
import { samplePoints, scoreSample } from "./sample-score";
import { RiskyNote, SampleErrorLine, SampleTranslation } from "./sample-string-text";
import { SampleScore } from "./sample-text";

export type SampleCheckerProps = {
  sourceLocale: string;
  targetLocale: string;
  /** In the order to check them. Read once: the page keeps its own answers after that. */
  strings: readonly SampleString[];
  rules: SampleRules;
  onClose: () => void;
  /** Saves that a string has no more errors than the ones marked. */
  onChecked: (stringId: string) => Promise<void>;
  onMark: (stringId: string, values: QaMqmFormValues) => Promise<SampleError>;
  onUnmark: (stringId: string, errorId: string) => Promise<void>;
  /** Sends the result. `stoppedEarly` when strings are left that nobody checked. */
  onFinish: (result: { stoppedEarly: boolean }) => Promise<void>;
};

const countBySeverity = (strings: readonly SampleString[]) => {
  const counts: SeverityCounts = {};
  for (const { severity } of strings.flatMap((string) => string.errors)) {
    counts[severity] = (counts[severity] ?? 0) + 1;
  }
  return counts;
};

/**
 * Checks a sample one string at a time: Enter for no errors, E to mark one, B to go back. Going to
 * the next string doesn't wait for the save. An answer that couldn't be saved says so and offers the
 * way back. Nothing here moves, because people go through it by keyboard, string after string.
 */
export function SampleChecker({
  sourceLocale,
  targetLocale,
  strings: initialStrings,
  rules,
  onClose,
  onChecked,
  onMark,
  onUnmark,
  onFinish,
}: SampleCheckerProps) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [strings, setStrings] = useState(initialStrings);
  const [index, setIndex] = useState(() => {
    const open = initialStrings.findIndex((string) => !string.checked);
    return open < 0 ? 0 : open;
  });
  const [ending, setEnding] = useState(() => initialStrings.every((string) => string.checked));
  const [marking, setMarking] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const saves = useRef(new Set<Promise<boolean>>());
  // The last answer goes to the end. People who went back from there walk through the strings.
  const seenEnd = useRef(ending);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const total = strings.length;
  const string = strings[index]!;
  const result = scoreSample(strings, rules);
  const allChecked = result.checked === total;

  // Screen readers start with the new string, and Enter goes to the page instead of the last button.
  const place = ending ? "end" : string.id;
  const lastPlace = useRef(place);
  useEffect(() => {
    if (lastPlace.current === place) return;
    lastPlace.current = place;
    headingRef.current?.focus();
  }, [place]);

  const change = (id: string, update: (string: SampleString) => Partial<SampleString>) =>
    setStrings((now) => now.map((one) => (one.id === id ? { ...one, ...update(one) } : one)));

  const goTo = (to: number) => {
    setMarking(false);
    setEnding(false);
    setIndex(to);
  };

  const end = () => {
    seenEnd.current = true;
    setMarking(false);
    setEnding(true);
  };

  /** Saves in the background, and takes the answer back when that fails. */
  const save = (work: Promise<void>, title: string, position: number, undo: () => void) => {
    const saved = work.then(
      () => true,
      (error: unknown) => {
        undo();
        failure.show(title, error, {
          label: intl.formatMessage(messages.openString, { position }),
          onClick: () => goTo(position - 1),
        });
        return false;
      },
    );
    saves.current.add(saved);
    void saved.then(() => saves.current.delete(saved));
  };

  const answer = () => {
    const { id, checked } = string;
    if (!checked) {
      change(id, () => ({ checked: true }));
      save(
        onChecked(id),
        intl.formatMessage(messages.failedToSave, { position: index + 1 }),
        index + 1,
        () => change(id, () => ({ checked: false })),
      );
    }
    // The next one that is still open, also when it comes before this one.
    const isOpen = (one: SampleString) => !one.checked && one.id !== id;
    const nextOpen = strings.findIndex(isOpen);
    if (nextOpen < 0 && !seenEnd.current) end();
    else if (index + 1 < total) goTo(index + 1);
    else if (nextOpen >= 0) goTo(nextOpen);
    else end();
  };

  const remove = (error: SampleError) => {
    const { id } = string;
    change(id, (one) => ({ errors: one.errors.filter((other) => other.id !== error.id) }));
    save(onUnmark(id, error.id), intl.formatMessage(messages.failedToRemove), index + 1, () =>
      change(id, (one) => ({ errors: [...one.errors, error] })),
    );
  };

  async function finish() {
    failure.clear();
    setFinishing(true);
    try {
      const saved = await Promise.all(saves.current);
      if (saved.includes(false)) {
        failure.show(
          intl.formatMessage(messages.failedToFinish),
          intl.formatMessage(messages.notAllSaved),
        );
        return;
      }
      await onFinish({ stoppedEarly: !allChecked });
    } catch (error) {
      failure.show(intl.formatMessage(messages.failedToFinish), error);
    } finally {
      setFinishing(false);
    }
  }

  const canAnswer = !ending && !marking;
  useShortcutGroup(
    canAnswer
      ? {
          id: "check-sample",
          label: intl.formatMessage(messages.shortcuts),
          priority: SHORTCUT_PRIORITY.page,
          shortcuts: [
            {
              id: "check-sample-next",
              label: intl.formatMessage(messages.noErrors),
              keys: "enter",
              run: answer,
            },
            {
              id: "check-sample-mark",
              label: intl.formatMessage(messages.markError),
              keys: "e",
              run: () => setMarking(true),
            },
            {
              id: "check-sample-back",
              label: intl.formatMessage(messages.back),
              keys: "b",
              run: () => goTo(Math.max(0, index - 1)),
            },
          ],
        }
      : null,
  );

  const heading = (text: string) => (
    <Title tagName="h1" typographyRole="page-title">
      {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- Title takes no ref, and focus goes here. */}
      <span ref={headingRef} tabIndex={-1} className="outline-none">
        {text}
      </span>
    </Title>
  );
  const close = (
    <Button
      size="icon-sm"
      variant="quiet"
      aria-label={intl.formatMessage(messages.close)}
      onClick={onClose}
    >
      <XIcon />
    </Button>
  );

  if (ending) {
    const random = strings.filter((one) => one.part === "random");
    const risky = strings.filter((one) => one.part === "risky");
    return (
      <Page>
        <Row spacing="2u" alignY="center" alignX="spaceBetween">
          {heading(
            allChecked
              ? intl.formatMessage(messages.allChecked, { total })
              : intl.formatMessage(messages.stopped, { checked: result.checked }),
          )}
          {close}
        </Row>
        <SampleScore
          result={{
            ...result,
            passMark: rules.passMark,
            words: random.reduce((sum, one) => sum + one.words, 0),
            errors: countBySeverity(random),
            riskyErrors: countBySeverity(risky),
            randomStrings: random.length,
            riskyStrings: risky.length,
            riskyChecked: risky.filter((one) => one.checked).length,
            checkedStrings: result.checked,
            stoppedEarly: !allChecked,
          }}
        />
        <Rows spacing="2u">
          <Text size="small">
            <FormattedMessage {...messages.finishHelp} />
          </Text>
          {failure.notice}
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Button
              pending={finishing}
              disabled={!allChecked && !result.lost}
              onClick={() => void finish()}
            >
              <FormattedMessage {...messages.finish} />
            </Button>
            <Button variant="outline" disabled={finishing} onClick={() => setEnding(false)}>
              <FormattedMessage {...messages.goBack} />
            </Button>
          </Row>
        </Rows>
      </Page>
    );
  }

  return (
    <Page>
      <Rows spacing="1.5u">
        <Row spacing="2u" alignY="center" alignX="spaceBetween">
          {heading(intl.formatMessage(messages.position, { position: index + 1, total }))}
          {close}
        </Row>
        <Meter
          label={intl.formatMessage(messages.progress)}
          valueLabel={`${intl.formatNumber(result.checked)} / ${intl.formatNumber(total)}`}
          value={result.checked}
          max={total}
          animated={false}
        />
        <Row
          spacing="1u"
          alignY="center"
          alignX="spaceBetween"
          wrap="wrap"
          constrainChildren={false}
        >
          <Box role="status">
            <Text size="small" numeric="tabular" tone={result.lost ? "critical" : "content"}>
              {result.critical ? (
                <FormattedMessage {...messages.lostCritical} />
              ) : result.allowed === 0 && !result.lost ? (
                <FormattedMessage {...messages.noneAllowed} />
              ) : (
                <FormattedMessage
                  {...(result.lost ? messages.lost : messages.points)}
                  values={{ points: result.points, allowed: result.allowed }}
                />
              )}
            </Text>
          </Box>
          {result.lost && !allChecked ? (
            <Button size="sm" variant="outline" onClick={end}>
              <FormattedMessage {...messages.stop} />
            </Button>
          ) : null}
        </Row>
      </Rows>

      {failure.notice}

      <CurrentString
        key={string.id}
        string={string}
        sourceLocale={sourceLocale}
        targetLocale={targetLocale}
        rules={rules}
        marking={marking}
        canGoBack={index > 0}
        onMarking={setMarking}
        onAnswer={answer}
        onBack={() => goTo(index - 1)}
        onMark={async (values) => {
          const error = await onMark(string.id, values);
          change(string.id, (one) => ({ errors: [...one.errors, error], checked: true }));
        }}
        onRemove={remove}
      />
    </Page>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <Box
      centered
      width="full"
      maxWidth="article"
      display="flex"
      flexDirection="column"
      spacing="4u"
    >
      {children}
    </Box>
  );
}

/** One string with its answers. A new one for each string, so that nothing selected stays behind. */
function CurrentString({
  string,
  sourceLocale,
  targetLocale,
  rules,
  marking,
  canGoBack,
  onMarking,
  onAnswer,
  onBack,
  onMark,
  onRemove,
}: {
  string: SampleString;
  sourceLocale: string;
  targetLocale: string;
  rules: SampleRules;
  marking: boolean;
  canGoBack: boolean;
  onMarking: (marking: boolean) => void;
  onAnswer: () => void;
  onBack: () => void;
  onMark: (values: QaMqmFormValues) => Promise<void>;
  onRemove: (error: SampleError) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [pending, setPending] = useState(false);
  // Words can be selected before E is pressed, so that marking them takes one key.
  const selection = useQaMqmSpanSelection(string.target);
  const hasErrors = string.errors.length > 0;

  // E leaves focus on the translation, where the words to mark are.
  const { textRef } = selection;
  useEffect(() => {
    if (marking) textRef.current?.focus();
  }, [marking, textRef]);

  const stopMarking = () => {
    failure.clear();
    selection.clear();
    onMarking(false);
  };

  // The form closes on Escape itself, but not from the translation, which is outside it.
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || pending) return;
    event.preventDefault();
    stopMarking();
  });
  useEffect(() => {
    const text = textRef.current;
    if (!marking || !text) return;
    const listener = (event: KeyboardEvent) => onEscape(event);
    text.addEventListener("keydown", listener);
    return () => text.removeEventListener("keydown", listener);
  }, [marking, textRef]);

  async function mark(values: QaMqmFormValues) {
    failure.clear();
    setPending(true);
    try {
      await onMark(values);
      stopMarking();
    } catch (error) {
      failure.show(intl.formatMessage(messages.failedToMark), error);
    } finally {
      setPending(false);
    }
  }

  return (
    <Rows spacing="4u">
      <Rows spacing="2u">
        <Rows spacing="0.5u">
          <Row
            spacing="1u"
            alignY="center"
            alignX="spaceBetween"
            wrap="wrap"
            constrainChildren={false}
          >
            <Text tagName="span" size="small" tone="subtle">
              <Language locale={sourceLocale} show="name" />
            </Text>
            {string.part === "risky" && string.estimate !== null ? (
              <RiskyNote estimate={string.estimate} />
            ) : null}
          </Row>
          <Text
            dir="auto"
            size="large"
            lang={contentLang(sourceLocale)}
            breakBehavior="anywhere"
            preserveWhitespace
          >
            {string.source}
          </Text>
        </Rows>
        <Rows spacing="0.5u">
          <Text tagName="span" size="small" tone="subtle">
            <Language locale={targetLocale} show="name" />
          </Text>
          <SampleTranslation
            string={string}
            locale={targetLocale}
            selected={selection.span}
            textRef={textRef}
          />
        </Rows>
        {hasErrors ? (
          <Rows spacing="1u">
            {string.errors.map((error) => (
              <SampleErrorLine
                key={error.id}
                target={string.target}
                locale={targetLocale}
                error={error}
                onRemove={marking ? undefined : () => onRemove(error)}
              />
            ))}
          </Rows>
        ) : null}
      </Rows>
      {marking ? (
        <Rows spacing="1u">
          <QaMqmErrorForm
            mode="annotate"
            targetText={string.target}
            selection={selection}
            locale={targetLocale}
            pending={pending}
            pointsFor={(severity, dimension) => samplePoints({ severity, dimension }, rules)}
            onCancel={stopMarking}
            onSubmit={(values) => void mark(values)}
          />
          {failure.notice}
        </Rows>
      ) : (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Button size="lg" onClick={onAnswer}>
            <FormattedMessage {...(hasErrors ? messages.next : messages.noErrors)} />
            <Shortcut keys="enter" tone="onPrimary" />
          </Button>
          <Button size="lg" variant="outline" onClick={() => onMarking(true)}>
            <FormattedMessage {...(hasErrors ? messages.markAnother : messages.markError)} />
            <Shortcut keys="e" />
          </Button>
          {canGoBack ? (
            <Button size="lg" variant="quiet" onClick={onBack}>
              <BackIcon data-icon="inline-start" />
              <FormattedMessage {...messages.back} />
              <Shortcut keys="b" />
            </Button>
          ) : null}
        </Row>
      )}
    </Rows>
  );
}
