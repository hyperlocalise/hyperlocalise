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
import {
  CalendarBlankIcon,
  CaretCircleDownIcon,
  CheckSquareIcon,
  HashIcon,
  LinkIcon,
  ListChecksIcon,
  TextTIcon,
  type Icon,
} from "@phosphor-icons/react";

import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";

import type { CustomField, CustomFieldType } from "./custom-field";
import { definingFieldsMessages as messages } from "./defining-fields.messages";

/** How each type of field is named and drawn, the same everywhere. */
export const fieldTypes = {
  text: { icon: TextTIcon, label: messages.typeText, hint: messages.typeTextHint },
  single_select: {
    icon: CaretCircleDownIcon,
    label: messages.typeOneChoice,
    hint: messages.typeOneChoiceHint,
  },
  multi_select: {
    icon: ListChecksIcon,
    label: messages.typeSeveralChoices,
    hint: messages.typeSeveralChoicesHint,
  },
  number: { icon: HashIcon, label: messages.typeNumber, hint: messages.typeNumberHint },
  date: { icon: CalendarBlankIcon, label: messages.typeDate, hint: messages.typeDateHint },
  url: { icon: LinkIcon, label: messages.typeLink, hint: messages.typeLinkHint },
  checkbox: { icon: CheckSquareIcon, label: messages.typeYesNo, hint: messages.typeYesNoHint },
} satisfies Record<
  CustomFieldType,
  { icon: Icon; label: typeof messages.typeText; hint: typeof messages.typeText }
>;

const OPTION_TONES = [1, 2, 3, 4, 5, 6, 7].map((step) => `category-${step}` as StatusDotTone);

/** The colored dot of a choice. The color follows from its place in the list. */
export function FieldOptionDot({ field, optionId }: { field: CustomField; optionId: string }) {
  const index = field.options.findIndex((option) => option.id === optionId);
  return <StatusDot tone={OPTION_TONES[Math.max(0, index) % OPTION_TONES.length]!} />;
}
