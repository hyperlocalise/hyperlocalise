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
import { useEffect, useEffectEvent, useState } from "react";
import { isComposing } from "@ui-sdk/core";
import { useIntl } from "react-intl";

import { SearchField } from "@/components/ui/search-field";

import { contentEditorQueueFilterCategoryMessages as messages } from "./filter-categories.messages";
import { CONTENT_EDITOR_SEARCH_MAX_LENGTH } from "./queue-filter";

/** Long enough that the list doesn't load for every letter. */
const APPLY_DELAY_MS = 300;

/** The words to find in comments. They apply after a pause in typing, on Enter, or on closing. */
export function CommentTextFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  const [text, setText] = useState(value);
  // The filter as last drawn, and as last set from here. A change from elsewhere, such as Clear or
  // a saved view, replaces what is typed. Our own comes back trimmed, and must not take a space
  // off the end of a word that is still being followed by another.
  const [shown, setShown] = useState(value);
  const [applied, setApplied] = useState(value);
  if (value !== shown) {
    setShown(value);
    if (value !== applied) {
      setApplied(value);
      setText(value);
    }
  }

  const apply = useEffectEvent(() => {
    const next = text.trim();
    if (next === applied) return;
    setApplied(next);
    onChange(next);
  });
  useEffect(() => {
    const timer = setTimeout(() => apply(), APPLY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => () => apply(), []);

  return (
    <SearchField
      size="sm"
      value={text}
      onValueChange={setText}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || isComposing(event)) return;
        event.preventDefault();
        const next = text.trim();
        if (next === applied) return;
        setApplied(next);
        onChange(next);
      }}
      maxLength={CONTENT_EDITOR_SEARCH_MAX_LENGTH}
      placeholder={intl.formatMessage(messages.searchComments)}
      label={intl.formatMessage(messages.searchComments)}
      // Lets the menu's arrow keys reach the field.
      data-filter-search=""
    />
  );
}
