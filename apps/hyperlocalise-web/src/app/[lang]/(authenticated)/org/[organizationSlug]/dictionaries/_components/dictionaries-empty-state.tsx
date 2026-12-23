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
import { CheckIcon, FolderSimpleIcon, PlusIcon, TagIcon, TextAaIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";

import {
  WorkspaceEmptyState,
  WorkspaceEmptyStateLine,
  WorkspaceEmptyStateMark,
  WorkspaceEmptyStateRows,
  WorkspaceEmptyStateSheet,
} from "../../_components/workspace-empty-state";
import { dictionariesEmptyStateMessages as messages } from "./dictionaries-empty-state.messages";
import { dictionariesPageViewMessages } from "./dictionaries-page-view.messages";

const DICTIONARY_SKETCH = [
  { word: "w-16", wave: 8 },
  { word: "w-24", wave: 12 },
  { word: "w-12", wave: 6 },
  { word: "w-20", wave: 10 },
] as const;

/** The red line spellcheck draws under a word it doesn't know. */
function SpellcheckWave({ waves, delay }: { waves: number; delay: { animationDelay: string } }) {
  return (
    <svg
      viewBox={`0 0 ${waves * 8} 4`}
      className="empty-state-unflag absolute start-0 top-full mt-0.5 h-1 w-full text-destructive"
      style={delay}
    >
      <path
        d={`M0 2 ${"q2 -3 4 0 t4 0 ".repeat(waves)}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
    </svg>
  );
}

/** Decorative sketch: the unicorn accepts each word, and its spelling mark goes away. */
function DictionaryPreview() {
  return (
    <WorkspaceEmptyStateSheet>
      <WorkspaceEmptyStateRows
        rows={DICTIONARY_SKETCH}
        renderRow={({ word, wave }, delay) => (
          <>
            <Box position="relative" display="flex">
              <WorkspaceEmptyStateLine width={word} />
              <SpellcheckWave waves={wave} delay={delay} />
            </Box>
            <WorkspaceEmptyStateMark delay={delay}>
              <CheckIcon weight="bold" className="size-3 text-foreground" />
            </WorkspaceEmptyStateMark>
          </>
        )}
      />
    </WorkspaceEmptyStateSheet>
  );
}

export function DictionariesEmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <WorkspaceEmptyState
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      preview={<DictionaryPreview />}
      features={[
        {
          icon: TagIcon,
          title: <FormattedMessage {...messages.nameTitle} />,
          description: <FormattedMessage {...messages.nameDescription} />,
        },
        {
          icon: TextAaIcon,
          title: <FormattedMessage {...messages.wordsTitle} />,
          description: <FormattedMessage {...messages.wordsDescription} />,
        },
        {
          icon: FolderSimpleIcon,
          title: <FormattedMessage {...messages.projectsTitle} />,
          description: <FormattedMessage {...messages.projectsDescription} />,
        },
      ]}
      action={
        <Button type="button" onClick={onCreate}>
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...dictionariesPageViewMessages.createDictionary} />
        </Button>
      }
    />
  );
}
