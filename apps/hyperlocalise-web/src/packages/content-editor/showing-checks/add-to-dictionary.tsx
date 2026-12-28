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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { DictionariesIcon } from "@/components/ui/app-icons";
import { useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useSpellcheckDictionaryContext } from "./spellcheck-dictionary";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Language } from "@/components/ui/language";

import { contentEditorAddToDictionaryMessages as messages } from "./add-to-dictionary.messages";

/**
 * "Add to dictionary" for a flagged word: pick the dictionary and whether every locale gets it. The
 * word is no longer flagged after that and takes this button with it, so the list of checks says
 * that it worked.
 */
export function ContentEditorAddToDictionary({
  word,
  onAdded,
}: {
  word: string;
  onAdded?: (dictionaryName: string) => void;
}) {
  const intl = useIntl();
  const dictionary = useSpellcheckDictionaryContext();
  const allLocalesId = useId();
  const failure = useFailureNotice();
  const [open, setOpen] = useState(false);
  const [dictionaryId, setDictionaryId] = useState<string | null>(null);
  const [allLocales, setAllLocales] = useState(false);
  const selectedId = dictionaryId ?? dictionary.defaultDictionaryId;
  const others = dictionary.dictionaries.filter((entry) => entry.id !== selectedId);

  async function add() {
    failure.clear();
    try {
      await dictionary.addWord(word, { dictionaryId: selectedId ?? undefined, allLocales });
      setOpen(false);
      onAdded?.(dictionary.dictionaries.find((entry) => entry.id === selectedId)?.name ?? "");
    } catch (error) {
      failure.show(intl.formatMessage(messages.failed), error);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          failure.clear();
          setDictionaryId(null);
          setAllLocales(false);
        }
      }}
    >
      <Box paddingTop="1u">
        <PopoverTrigger
          disabled={dictionary.isAdding}
          render={<Button type="button" variant="outline" size="sm" />}
        >
          <DictionariesIcon data-icon="inline-start" />
          <FormattedMessage {...messages.trigger} />
        </PopoverTrigger>
      </Box>
      <PopoverContent align="start" width="lg" spacing="1.5u">
        <Text size="small" weight="semibold">
          <FormattedMessage
            {...messages.title}
            values={{ word, locale: <Language locale={dictionary.locale} show="code" /> }}
          />
        </Text>
        {dictionary.dictionaries.length > 1 ? (
          <RadioGroup
            label={<FormattedMessage {...messages.dictionaryLabel} />}
            variant="card"
            value={selectedId}
            onValueChange={setDictionaryId}
          >
            {dictionary.dictionaries.map((entry, index) => (
              <RadioGroupItem
                key={entry.id}
                value={entry.id}
                trailing={<FormattedMessage {...messages.priority} values={{ rank: index + 1 }} />}
              >
                {entry.name}
              </RadioGroupItem>
            ))}
          </RadioGroup>
        ) : others.length > 0 ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...messages.alsoUses}
              values={{
                others: intl.formatList(
                  others.map((entry) => entry.name),
                  { type: "conjunction" },
                ),
              }}
            />
          </Text>
        ) : null}
        <Row spacing="1u" alignY="center" width="auto">
          <Checkbox
            id={allLocalesId}
            checked={allLocales}
            onCheckedChange={(checked) => setAllLocales(checked === true)}
          />
          <Label htmlFor={allLocalesId} weight="regular">
            <FormattedMessage {...messages.allLocales} />
          </Label>
        </Row>
        {failure.notice}
        <Row spacing="1u" alignX="end" width="auto">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            size="sm"
            pending={dictionary.isAdding}
            disabled={!selectedId}
            onClick={() => void add()}
          >
            <FormattedMessage {...messages.add} />
          </Button>
        </Row>
      </PopoverContent>
    </Popover>
  );
}
