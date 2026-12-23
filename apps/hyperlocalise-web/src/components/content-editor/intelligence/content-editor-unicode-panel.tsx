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
import { CaretDownIcon, TextAaIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { insertTextIntoActiveContentEditorTarget } from "@/components/content-editor/editor/content-editor-target-insert";
import { contentEditorUnicodePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SearchField } from "@/components/ui/search-field";
import { cn } from "@/lib/primitives/cn";

import {
  COMMONLY_USED_UNICODE_CHARACTERS,
  filterUnicodeCharacters,
  formatUnicodeCodePoint,
  type ContentEditorUnicodeCharacter,
} from "./content-editor-unicode-characters";

function UnicodeGlyph({ character }: { character: ContentEditorUnicodeCharacter }) {
  if (character.invisible) {
    return (
      <span className="rounded-sm border border-dashed border-border px-1 font-mono text-2xs leading-none text-muted-foreground">
        {character.shortLabel}
      </span>
    );
  }

  return (
    <Text tagName="span" size="xlarge" lineHeight="none" tone="content">
      {character.char}
    </Text>
  );
}

function UnicodeCharacterButton({
  character,
  disabled,
  onInsert,
}: {
  character: ContentEditorUnicodeCharacter;
  disabled: boolean;
  onInsert: (character: string) => void;
}) {
  const intl = useIntl();
  const code = formatUnicodeCodePoint(character.codePoint);
  const label = intl.formatMessage(contentEditorUnicodePanelMessages.insertAria, {
    // An invisible character shows its short name, so the label has it too.
    name: character.invisible ? `${character.name}, ${character.shortLabel}` : character.name,
    code,
  });

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            disabled={disabled}
            aria-label={label}
            onClick={() => onInsert(character.char)}
            className={cn(
              "flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-center transition-colors",
              "hover:bg-accent-muted focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 focus-visible:outline-none",
              "disabled:pointer-events-none disabled:opacity-50",
            )}
          />
        }
      >
        <UnicodeGlyph character={character} />
        <Text tagName="span" font="mono" size="xxsmall" lineHeight="none" tone="subtle">
          {` ${code}`}
        </Text>
      </TooltipTrigger>
      <TooltipContent>
        {character.name} · {code}
      </TooltipContent>
    </Tooltip>
  );
}

function UnicodeTableBody({
  query,
  onQueryChange,
  characters,
  canInsert,
  onInsert,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  characters: ContentEditorUnicodeCharacter[];
  canInsert: boolean;
  onInsert: (character: string) => void;
}) {
  const intl = useIntl();

  return (
    <Rows spacing="1.5u">
      <Text size="xsmall" weight="medium" tone="subtle">
        <FormattedMessage {...contentEditorUnicodePanelMessages.category} />
      </Text>
      <SearchField
        size="sm"
        value={query}
        onValueChange={onQueryChange}
        label={intl.formatMessage(contentEditorUnicodePanelMessages.searchAria)}
        placeholder={intl.formatMessage(contentEditorUnicodePanelMessages.searchPlaceholder)}
      />
      {characters.length > 0 ? (
        <Grid columns={{ base: 4, small: 5 }} spacing="0.25u">
          {characters.map((character) => (
            <UnicodeCharacterButton
              key={character.codePoint}
              character={character}
              disabled={!canInsert}
              onInsert={onInsert}
            />
          ))}
        </Grid>
      ) : (
        <Box tagName="p" paddingY="1u" textSize="small" textTone="subtle">
          <FormattedMessage {...contentEditorUnicodePanelMessages.emptySearch} values={{ query }} />
        </Box>
      )}
    </Rows>
  );
}

export function ContentEditorUnicodePanel({
  canInsert = true,
  defaultOpen = false,
  variant = "section",
  onInsertCharacter,
}: {
  canInsert?: boolean;
  defaultOpen?: boolean;
  variant?: "section" | "tab";
  onInsertCharacter?: (character: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const characters = filterUnicodeCharacters(COMMONLY_USED_UNICODE_CHARACTERS, query);

  function handleInsert(character: string) {
    if (!canInsert) {
      return;
    }
    if (insertTextIntoActiveContentEditorTarget(character)) {
      return;
    }
    onInsertCharacter?.(character);
  }

  const table = (
    <UnicodeTableBody
      query={query}
      onQueryChange={setQuery}
      characters={characters}
      canInsert={canInsert}
      onInsert={handleInsert}
    />
  );

  if (variant === "tab") {
    return (
      <Rows spacing="1.5u">
        <VisuallyHidden tagName="h3">
          <FormattedMessage {...contentEditorUnicodePanelMessages.title} />
        </VisuallyHidden>
        {table}
      </Rows>
    );
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Box
        tagName="section"
        overflow="hidden"
        borderRadius="panel"
        border="standard"
        background="canvas"
      >
        <CollapsibleTrigger className="flex w-full items-center gap-2 px-3.5 py-(--editor-item-py) text-start outline-hidden transition-colors hover:bg-accent-muted focus-visible:bg-accent-muted">
          <TextAaIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <Title
            tagName="h3"
            size="xxsmall"
            weight="medium"
            tone="content"
            flexSize="grow"
            lineClamp={1}
          >
            <FormattedMessage {...contentEditorUnicodePanelMessages.title} />
          </Title>
          {open ? null : (
            // In a narrow panel the category hint shortens first, so the title stays whole.
            <Text tagName="span" minWidth="0" lineClamp={1} size="xsmall" tone="subtle">
              <FormattedMessage {...contentEditorUnicodePanelMessages.category} />
            </Text>
          )}
          <CaretDownIcon
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t border-border px-3.5 py-(--editor-panel-py)">{table}</div>
        </CollapsibleContent>
      </Box>
    </Collapsible>
  );
}
