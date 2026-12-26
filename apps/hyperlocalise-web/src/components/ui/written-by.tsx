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
import type { Icon } from "@phosphor-icons/react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { cn } from "@/lib/primitives/cn";

import { ImportIcon, PersonIcon, TranslationMemoriesIcon } from "./app-icons";
import { writtenByMessages as messages } from "./written-by.messages";

/**
 * Who wrote a text.
 *
 * - `ai`: an AI model, whether a job or the agent ran it.
 * - `aiEdited`: an AI model, and then a person changed it.
 * - `memory`: filled in from the translation memory.
 * - `person`: a person.
 * - `import`: came with a file or an integration that doesn't say who wrote it.
 */
export type Writer = "ai" | "aiEdited" | "memory" | "person" | "import";

/** The one icon, color and word of each writer. The unicorn keeps its own colors. */
const WRITERS: Record<Writer, { icon: Icon; iconClassName?: string; label: MessageDescriptor }> = {
  ai: { icon: UnicornIcon, label: messages.ai },
  aiEdited: { icon: UnicornIcon, label: messages.aiEdited },
  memory: {
    icon: TranslationMemoriesIcon,
    iconClassName: "text-category-4",
    label: messages.memory,
  },
  person: { icon: PersonIcon, iconClassName: "text-category-1", label: messages.person },
  import: { icon: ImportIcon, iconClassName: "text-category-3", label: messages.import },
};

/** A writer's word, where it has to be a string, such as the label of a filter option. */
export function writerMessage(writer: Writer): MessageDescriptor {
  return WRITERS[writer].label;
}

/** A writer's icon alone, only where the word stands beside it, such as in a filter option. */
export function WriterIcon({ writer }: { writer: Writer }) {
  const { icon: WriterGlyph, iconClassName } = WRITERS[writer];
  return <WriterGlyph aria-hidden className={cn("size-4 shrink-0", iconClassName)} />;
}

/**
 * Who wrote a translation: an icon and a word. It takes the size and weight of the text around it.
 * It is about the text, not about who saved or approved it: name that person with `PersonAvatar`.
 */
export function WrittenBy({ writer }: { writer: Writer }) {
  const { icon: WriterGlyph, iconClassName, label } = WRITERS[writer];
  return (
    <span
      data-slot="written-by"
      data-writer={writer}
      className="inline-flex shrink-0 items-center gap-1 align-bottom whitespace-nowrap text-foreground"
    >
      <WriterGlyph aria-hidden className={cn("size-[1.2em] shrink-0", iconClassName)} />
      <FormattedMessage {...label} />
    </span>
  );
}
