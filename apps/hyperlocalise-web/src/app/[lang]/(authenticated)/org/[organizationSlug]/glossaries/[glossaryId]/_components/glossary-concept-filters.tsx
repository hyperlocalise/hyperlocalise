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
  CheckCircleIcon,
  GenderIntersexIcon,
  GlobeIcon,
  TextTIcon,
  TreeStructureIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useIntl, type IntlShape } from "react-intl";

import { personFilterOption } from "@/components/ui/view-toolbar-person-option";
import {
  readableEnumLabel,
  TermStatusIcon,
} from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import { languageFilterOption } from "@/components/ui/view-toolbar-language-option";
import {
  glossaryGenderValues,
  glossaryPartOfSpeechValues,
  glossaryTermStatusValues,
  glossaryTermTypeValues,
} from "@/lib/glossary/glossary-term-properties";

import type { ConceptFilterField, ConceptFilters } from "../store/glossary-detail-page-store";
import { useGlossaryDetailPageStore } from "../store/glossary-detail-store-context";
import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";

type FilterOptions = {
  languages: readonly { locale: string; name: string }[];
  authors: readonly { userId: string; displayName: string; avatarUrl?: string | null }[];
};

const enumOptions = (values: readonly string[]) =>
  values.map((value) => ({ value, label: readableEnumLabel(value) }));

function filterCategories(
  intl: IntlShape,
  { languages, authors }: FilterOptions,
): ViewToolbarFilterCategory<ConceptFilterField>[] {
  return [
    {
      id: "linguisticStatus",
      label: intl.formatMessage(messages.filterStatusLabel),
      icon: <CheckCircleIcon className="size-4" aria-hidden />,
      choice: "one",
      options: glossaryTermStatusValues.map((status) => ({
        value: status,
        label: readableEnumLabel(status),
        icon: <TermStatusIcon status={status} />,
      })),
    },
    {
      id: "locale",
      label: intl.formatMessage(messages.filterLanguageLabel),
      icon: <GlobeIcon className="size-4" aria-hidden />,
      choice: "one",
      options: languages.map(({ locale }) => languageFilterOption(intl, locale)),
    },
    {
      id: "author",
      label: intl.formatMessage(messages.filterAuthorLabel),
      icon: <UserCircleIcon className="size-4" aria-hidden />,
      choice: "one",
      options: authors.map(({ displayName, ...author }) =>
        personFilterOption({ ...author, name: displayName }),
      ),
    },
    {
      id: "modified",
      label: intl.formatMessage(messages.filterLastModifiedLabel),
      icon: <CalendarBlankIcon className="size-4" aria-hidden />,
      choice: "one",
      operator: "none",
      options: [
        { value: "24h", label: intl.formatMessage(messages.lastModified24h) },
        { value: "7d", label: intl.formatMessage(messages.lastModified7d) },
        { value: "30d", label: intl.formatMessage(messages.lastModified30d) },
      ],
    },
    {
      id: "partOfSpeech",
      label: intl.formatMessage(messages.filterPartOfSpeechLabel),
      icon: <TextTIcon className="size-4" aria-hidden />,
      choice: "one",
      secondary: true,
      options: enumOptions(glossaryPartOfSpeechValues),
    },
    {
      id: "termType",
      label: intl.formatMessage(messages.filterTypeLabel),
      icon: <TreeStructureIcon className="size-4" aria-hidden />,
      choice: "one",
      secondary: true,
      options: enumOptions(glossaryTermTypeValues),
    },
    {
      id: "gender",
      label: intl.formatMessage(messages.filterGenderLabel),
      icon: <GenderIntersexIcon className="size-4" aria-hidden />,
      choice: "one",
      secondary: true,
      options: enumOptions(glossaryGenderValues),
    },
  ];
}

function selectedValues(filters: ConceptFilters) {
  const selected: Partial<Record<ConceptFilterField, readonly string[]>> = {};
  for (const [field, value] of Object.entries(filters)) {
    if (value) selected[field as ConceptFilterField] = [value];
  }
  return selected;
}

/** The Filter button above the concept table, with every field a concept can be found by. */
export const GlossaryConceptFilterMenu = observer(function GlossaryConceptFilterMenu(
  options: FilterOptions,
) {
  const intl = useIntl();
  const store = useGlossaryDetailPageStore();
  return (
    <ViewToolbarFilterMenu<ConceptFilterField>
      categories={filterCategories(intl, options)}
      selectedValues={selectedValues(store.conceptFilters)}
      onToggleValue={(field, value) => store.toggleConceptFilter(field, value)}
      activeCount={store.activeMenuFilterCount}
    />
  );
});

/** The filters that are on, in a row above the concept table. */
export const GlossaryConceptActiveFilters = observer(function GlossaryConceptActiveFilters(
  options: FilterOptions,
) {
  const intl = useIntl();
  const store = useGlossaryDetailPageStore();
  const categories = filterCategories(intl, options);
  const selected = selectedValues(store.conceptFilters);
  return (
    <ViewToolbarActiveFilters<ConceptFilterField>
      filters={activeFiltersOf(categories, selected)}
      categories={categories}
      selectedValues={selected}
      onToggleValue={(field, value) => store.toggleConceptFilter(field, value)}
      onRemove={(field) => store.clearConceptFilter(field)}
      onClearAll={() => store.clearAllConceptFilters()}
      variant="page"
    />
  );
});
