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
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SearchField } from "@/components/ui/search-field";
import { Spinner } from "@/components/ui/spinner";
import { CONTENT_EDITOR_SEARCH_MAX_LENGTH } from "@/packages/content-editor/filtering-strings/queue-filter";
import type { useContentEditorTagSearch } from "@/packages/content-editor/filtering-strings/tag-search";
import { contentEditorTagSearchMessages } from "@/packages/content-editor/filtering-strings/tag-search.messages";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";

import { stringsToolbarMessages } from "@/packages/content-editor/using-toolbar/strings-toolbar.messages";

/** Searches the strings, and turns a `tag:` word into a filter where the project has tags. */
export function StringSearch({
  search,
  onSearchChange,
  isSearching,
  tagSearch,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  isSearching: boolean;
  /** Left out where people can't search by tag. */
  tagSearch?: ReturnType<typeof useContentEditorTagSearch>;
}) {
  const intl = useIntl();
  return (
    <div className="relative min-w-0 flex-1 basis-full sm:basis-40">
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
          {isSearching ? (
            <InputGroupAddon align="inline-end">
              <Spinner size="sm" />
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
        />
      )}
      {isSearching && tagSearch?.active ? null : (
        <ContentEditorShortcutHint shortcut="searchStrings" placement="fieldEnd" />
      )}
      {tagSearch?.suggestions}
    </div>
  );
}
