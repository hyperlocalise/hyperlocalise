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
import { BookOpenTextIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useSpellcheckDictionaryContext } from "@/components/content-editor/project-file/spellcheck-dictionary-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";

import { contentEditorAddToDictionaryMessages as messages } from "./content-editor-add-to-dictionary.messages";

/** "Add to dictionary" for a flagged word: pick the dictionary and whether every locale gets it. */
export function ContentEditorAddToDictionary({ word }: { word: string }) {
  const intl = useIntl();
  const dictionary = useSpellcheckDictionaryContext();
  const groupId = useId();
  const allLocalesId = useId();
  const [open, setOpen] = useState(false);
  const [dictionaryId, setDictionaryId] = useState<string | null>(null);
  const [allLocales, setAllLocales] = useState(false);
  const selectedId = dictionaryId ?? dictionary.defaultDictionaryId;
  const others = dictionary.dictionaries.filter((entry) => entry.id !== selectedId);

  async function add() {
    try {
      await dictionary.addWord(word, { dictionaryId: selectedId ?? undefined, allLocales });
      setOpen(false);
    } catch {
      // The context already shows the error.
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDictionaryId(null);
          setAllLocales(false);
        }
      }}
    >
      <PopoverTrigger
        disabled={dictionary.isAdding}
        render={<Button type="button" variant="outline" size="sm" className="mt-2" />}
      >
        <BookOpenTextIcon data-icon="inline-start" />
        <FormattedMessage {...messages.trigger} />
      </PopoverTrigger>
      <PopoverContent align="start" width="lg" spacing="1.5u" className="grid">
        <p className="text-sm font-semibold">
          <FormattedMessage {...messages.title} values={{ word, locale: dictionary.locale }} />
        </p>
        {dictionary.dictionaries.length > 1 ? (
          <fieldset className="grid gap-1.5" aria-labelledby={groupId}>
            <legend id={groupId} className="mb-1 text-xs font-semibold text-muted-foreground">
              <FormattedMessage {...messages.dictionaryLabel} />
            </legend>
            {dictionary.dictionaries.map((entry, index) => (
              <label
                key={entry.id}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-sm",
                  entry.id === selectedId ? "border-primary bg-primary-muted" : "border-border",
                )}
              >
                <input
                  type="radio"
                  name={groupId}
                  checked={entry.id === selectedId}
                  onChange={() => setDictionaryId(entry.id)}
                  className="size-4 accent-primary"
                />
                <span className="min-w-0 flex-1 truncate font-medium">{entry.name}</span>
                <span className="text-xs text-muted-foreground">
                  <FormattedMessage {...messages.priority} values={{ rank: index + 1 }} />
                </span>
              </label>
            ))}
          </fieldset>
        ) : others.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            <FormattedMessage
              {...messages.alsoUses}
              values={{
                others: intl.formatList(
                  others.map((entry) => entry.name),
                  { type: "conjunction" },
                ),
              }}
            />
          </p>
        ) : null}
        <div className="flex items-center gap-2">
          <Checkbox
            id={allLocalesId}
            checked={allLocales}
            onCheckedChange={(checked) => setAllLocales(checked === true)}
          />
          <Label htmlFor={allLocalesId} className="text-sm font-normal">
            <FormattedMessage {...messages.allLocales} />
          </Label>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={dictionary.isAdding || !selectedId}
            onClick={() => void add()}
          >
            {dictionary.isAdding ? <Spinner data-icon="inline-start" /> : null}
            <FormattedMessage {...messages.add} />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
