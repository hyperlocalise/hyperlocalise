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
import { MagnifyingGlassIcon, TextAUnderlineIcon } from "@phosphor-icons/react";
import { useId, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { SearchField } from "@/components/ui/search-field";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { CONTENT_EDITOR_SEARCH_MAX_LENGTH } from "@/packages/content-editor/filtering-strings/queue-filter";
import { isSearchPattern } from "@/packages/content-editor/filtering-strings/search-pattern";
import type { useContentEditorTagSearch } from "@/packages/content-editor/filtering-strings/tag-search";
import { contentEditorTagSearchMessages } from "@/packages/content-editor/filtering-strings/tag-search.messages";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";

import { stringsToolbarMessages } from "@/packages/content-editor/using-toolbar/strings-toolbar.messages";

/** A setting of the search, in the search box. */
function SearchToggle({
  label,
  pressed,
  onPressedChange,
  children,
}: {
  label: string;
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <InputGroupButton
            size="icon-xs"
            variant="quiet"
            aria-label={label}
            aria-pressed={pressed}
            data-active={pressed ? "" : undefined}
            onClick={() => onPressedChange(!pressed)}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Searches the strings, and turns a `tag:` word into a filter where the project has tags. */
export function StringSearch({
  search,
  onSearchChange,
  isSearching,
  tagSearch,
  wholeWord = false,
  onWholeWordChange,
  regex = false,
  onRegexChange,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  isSearching: boolean;
  /** Left out where people can't search by tag. */
  tagSearch?: ReturnType<typeof useContentEditorTagSearch>;
  wholeWord?: boolean;
  /** Left out where the search can't tell words apart. */
  onWholeWordChange?: (wholeWord: boolean) => void;
  regex?: boolean;
  /** Left out where the search has no regular expressions. */
  onRegexChange?: (regex: boolean) => void;
}) {
  const intl = useIntl();
  const errorId = useId();
  const hasSearch = search.trim() !== "";
  const wholeWordToggle =
    onWholeWordChange && (wholeWord || hasSearch) ? (
      // "cat" doesn't find "catalog".
      <SearchToggle
        label={intl.formatMessage(stringsToolbarMessages.wholeWord)}
        pressed={wholeWord}
        onPressedChange={onWholeWordChange}
      >
        <TextAUnderlineIcon aria-hidden />
      </SearchToggle>
    ) : null;
  const regexToggle =
    onRegexChange && (regex || hasSearch) ? (
      <SearchToggle
        label={intl.formatMessage(stringsToolbarMessages.regex)}
        pressed={regex}
        onPressedChange={onRegexChange}
      >
        <Text tagName="span" size="xsmall" font="mono" tone="inherit" aria-hidden>
          <bdi dir="ltr">.*</bdi>
        </Text>
      </SearchToggle>
    ) : null;
  const toggles =
    wholeWordToggle || regexToggle ? (
      <>
        {wholeWordToggle}
        {regexToggle}
      </>
    ) : null;
  // While people type, the list is still being asked for, and half a pattern is no mistake yet.
  const isInvalid = Boolean(onRegexChange) && regex && !isSearching && !isSearchPattern(search);
  const invalidProps = isInvalid
    ? { "aria-invalid": true as const, "aria-describedby": errorId }
    : {};
  return (
    <div className="group/string-search relative min-w-0 flex-1 basis-full sm:basis-40">
      {tagSearch?.active ? (
        // A finished `tag:` word becomes a Labels filter, in the row of active filters.
        <InputGroup size="sm">
          <InputGroupAddon align="inline-start">
            <MagnifyingGlassIcon className="size-4 shrink-0 text-muted-foreground" />
          </InputGroupAddon>
          <InputGroupInput
            value={tagSearch.inputValue}
            onChange={(event) => tagSearch.onInputChange(event.target.value)}
            onKeyDown={tagSearch.onInputKeyDown}
            {...tagSearch.inputProps}
            {...invalidProps}
            maxLength={CONTENT_EDITOR_SEARCH_MAX_LENGTH}
            inputMode="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder={intl.formatMessage(contentEditorTagSearchMessages.searchPlaceholder)}
            aria-label={intl.formatMessage(stringsToolbarMessages.searchAria)}
            font="mono"
            data-content-editor-string-search="true"
          />
          {isSearching || toggles ? (
            <InputGroupAddon align="inline-end">
              {isSearching ? <Spinner size="sm" /> : null}
              {toggles}
            </InputGroupAddon>
          ) : null}
        </InputGroup>
      ) : (
        <SearchField
          size="sm"
          font="mono"
          pending={isSearching}
          value={search}
          onValueChange={onSearchChange}
          maxLength={CONTENT_EDITOR_SEARCH_MAX_LENGTH}
          placeholder={intl.formatMessage(stringsToolbarMessages.searchPlaceholder)}
          label={intl.formatMessage(stringsToolbarMessages.searchAria)}
          data-content-editor-string-search="true"
          action={toggles}
          {...invalidProps}
        />
      )}
      {isSearching && tagSearch?.active ? null : (
        <ContentEditorShortcutHint shortcut="searchStrings" placement="fieldEnd" />
      )}
      {tagSearch?.suggestions}
      {isInvalid ? (
        <div
          id={errorId}
          role="alert"
          className="absolute start-0 top-full z-popover mt-1 hidden w-full min-w-48 rounded-md border border-border bg-popover px-2 py-1.5 shadow-floating group-focus-within/string-search:block"
        >
          <Text size="xsmall" tone="critical">
            <FormattedMessage {...stringsToolbarMessages.invalidRegex} />
          </Text>
        </div>
      ) : null}
    </div>
  );
}
