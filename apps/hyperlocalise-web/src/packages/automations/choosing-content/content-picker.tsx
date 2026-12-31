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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";

import { choosingContentMessages as messages } from "./choosing-content.messages";
import { withSelectedItems, type ContentItem } from "./content-item";
import { OptionNote } from "./option-note";

/** Chooses any number of items from a list with a search field. No choice means all of them. */
export function ContentPicker({
  label,
  icon,
  hint,
  error,
  disabled,
  loading,
  loadError,
  unavailable,
  items: listed,
  selectedIds,
  emptyLabel,
  required = false,
  onChange,
}: {
  label: string;
  /** Stands for the kind of thing that is chosen, such as a folder. */
  icon?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  disabled?: boolean;
  loading: boolean;
  /** Shown in place of the picker when the list couldn't be loaded. */
  loadError?: ReactNode;
  /** Says what to choose first, or that there is nothing to choose from. */
  unavailable?: ReactNode;
  items: readonly ContentItem[];
  selectedIds: string[];
  /** Says that nothing is chosen, so everything is translated. */
  emptyLabel: string;
  /** No choice doesn't mean all of them, and `emptyLabel` says what to do. */
  required?: boolean;
  onChange: (ids: string[]) => void;
}) {
  const intl = useIntl();
  const items = withSelectedItems([...listed], selectedIds);
  const chosen = new Set(selectedIds);
  const chosenNames = items.filter(({ id }) => chosen.has(id)).map(({ name }) => name);
  return (
    <OptionRow label={label} help={hint} error={error}>
      {unavailable ? (
        <OptionNote>{unavailable}</OptionNote>
      ) : loading ? (
        <OptionNote state="loading">
          <FormattedMessage {...messages.loading} />
        </OptionNote>
      ) : loadError ? (
        <OptionNote state="failed">{loadError}</OptionNote>
      ) : (
        <PropertyMenu
          multiple
          showCaret
          width="xl"
          name={label}
          icon={icon}
          value={
            chosenNames.length > 0 ? intl.formatList(chosenNames, { type: "unit" }) : emptyLabel
          }
          empty={required && chosenNames.length === 0}
          searchPlaceholder={intl.formatMessage(messages.search)}
          emptyMessage={intl.formatMessage(messages.noItemsFound)}
          disabled={disabled || items.length === 0}
          groups={[
            {
              id: "all",
              options: required
                ? []
                : [
                    {
                      value: "all",
                      label: emptyLabel,
                      icon,
                      checked: chosenNames.length === 0,
                      onSelect: () => onChange([]),
                    },
                  ],
            },
            {
              id: "items",
              options: items.map(({ id, name, detail }) => ({
                value: `item:${id}`,
                label: name,
                description: detail,
                keywords: [id],
                icon,
                checked: chosen.has(id),
                onSelect: () =>
                  onChange(
                    chosen.has(id)
                      ? selectedIds.filter((selected) => selected !== id)
                      : [...selectedIds, id],
                  ),
              })),
            },
          ]}
        />
      )}
    </OptionRow>
  );
}
