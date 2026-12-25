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
import { useId, type ComponentProps, type ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { SPELLCHECK_MAX_WORD_LENGTH } from "@/lib/spellcheck-dictionary/normalize-word";

import { dictionaryWordFormMessages as messages } from "./dictionary-word-form.messages";
import { checkDictionaryWord, wordLength } from "./dictionary-word-input";

/** Adds one word or phrase, and says while people type why it can't be added. */
export function DictionaryWordForm({
  word,
  onWordChange,
  pending,
  done,
  failure,
  onAdd,
}: {
  word: string;
  onWordChange: (word: string) => void;
  pending: boolean;
  /** The label of `useDoneMark`, shown on the button after a word was added. */
  done?: ComponentProps<typeof Button>["done"];
  /** The `notice` of `useFailureNotice`, shown under the field. */
  failure?: ReactNode;
  /** Gets the word as it is stored, without spaces around it. */
  onAdd: (word: string) => void;
}) {
  const intl = useIntl();
  const inputId = useId();
  const helpId = useId();
  const check = word.trim() ? checkDictionaryWord(word) : null;
  const error =
    check && !check.ok
      ? check.reason === "too_long"
        ? intl.formatMessage(messages.wordTooLong, { max: SPELLCHECK_MAX_WORD_LENGTH })
        : check.reason === "invalid_characters"
          ? intl.formatMessage(messages.wordInvalidCharacters)
          : null
      : null;

  return (
    <form
      className="grid gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!check?.ok) return;
        onAdd(check.word);
      }}
    >
      <Label htmlFor={inputId}>
        <FormattedMessage {...messages.wordLabel} />
      </Label>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        <Input
          id={inputId}
          value={word}
          aria-invalid={error ? true : undefined}
          aria-describedby={helpId}
          onChange={(event) => onWordChange(event.target.value)}
          placeholder={intl.formatMessage(messages.wordPlaceholder)}
          width="fill"
        />
        <Button type="submit" pending={pending} disabled={!check?.ok} done={done}>
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.addWord} />
        </Button>
      </Row>
      <Row
        id={helpId}
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        textSize="xsmall"
        width="auto"
        aria-live="polite"
      >
        <Text tagName="span" tone="critical" size="inherit">
          {error}
        </Text>
        {word ? (
          <Text
            tagName="span"
            size="inherit"
            flexSize="fixed"
            numeric="tabular"
            tone={wordLength(word) > SPELLCHECK_MAX_WORD_LENGTH ? "critical" : "subtle"}
          >
            <FormattedMessage
              {...messages.wordLength}
              values={{
                length: wordLength(word),
                max: SPELLCHECK_MAX_WORD_LENGTH,
              }}
            />
          </Text>
        ) : null}
      </Row>
      {failure}
    </form>
  );
}
