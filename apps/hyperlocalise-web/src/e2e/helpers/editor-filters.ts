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
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";

import { contentEditorAdvancedFilterMessages as filterMessages } from "@/packages/content-editor/filtering-strings/advanced-filter.messages";
import { contentEditorQueueFilterCategoryMessages as fieldMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import {
  compactAdvancedQueueFilter,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import { filterQueue, queueFilterField, SAVED } from "./content-editor-fixture";
import { uiText } from "./ui-text";

/** The fields with one value, by their name in the Filter menu and the name of each option. */
const ONE_VALUE_FIELDS = {
  qaIssues: {
    field: filterMessages.qaIssues,
    options: { with: fieldMessages.any, without: fieldMessages.noQaIssues },
  },
  comments: {
    field: filterMessages.comments,
    options: { with: fieldMessages.withComments, without: fieldMessages.withoutComments },
  },
  visibility: {
    field: filterMessages.visibility,
    options: {
      visible: filterNameMessages.filterNotHidden,
      hidden: filterNameMessages.filterHidden,
    },
  },
  stringType: {
    field: filterMessages.stringType,
    options: {
      plain: filterMessages.typePlain,
      plural: filterMessages.typePlural,
      icu: filterMessages.typeIcu,
      asset: filterMessages.typeAsset,
    },
  },
  repetitions: {
    field: fieldMessages.repetitions,
    options: { repeated: fieldMessages.repeated, not_repeated: fieldMessages.notRepeated },
  },
  numbers: {
    field: fieldMessages.numbers,
    options: { only: fieldMessages.onlyNumbers, not_only: fieldMessages.notOnlyNumbers },
  },
  inlineTags: {
    field: fieldMessages.inlineTags,
    options: { with: fieldMessages.withInlineTags, without: fieldMessages.withoutInlineTags },
  },
  translationStatus: {
    field: filterMessages.translationStatus,
    options: {
      translated: filterMessages.translated,
      untranslated: filterMessages.untranslated,
      partially_translated: filterMessages.partiallyTranslated,
    },
  },
  approvalStatus: {
    field: filterMessages.approvalStatus,
    options: {
      approved: filterMessages.approved,
      not_approved: filterMessages.notApproved,
      partially_approved: filterMessages.partiallyApproved,
    },
  },
  screenshots: {
    field: filterMessages.screenshots,
    options: {
      with: filterMessages.screenshotsWith,
      without: filterMessages.screenshotsWithout,
      auto_only: filterMessages.screenshotsAutoOnly,
    },
  },
} as const;

/**
 * How the editor asks for a filter chosen in the menu. The first value that is also a quick filter
 * is asked for as one, and the rest as advanced fields.
 */
export function queueAskFor(filter: ContentEditorAdvancedQueueFilter): {
  queueFilter?: "qa_issues" | "with_comments" | "hidden" | "not_hidden";
  advanced?: ContentEditorAdvancedQueueFilter;
} {
  const advanced = compactAdvancedQueueFilter(filter);
  const rest = (key: keyof ContentEditorAdvancedQueueFilter) => {
    delete advanced[key];
    return Object.keys(advanced).length > 0 ? advanced : undefined;
  };
  if (advanced.qaIssues === "with") {
    return { queueFilter: "qa_issues", advanced: rest("qaIssues") };
  }
  if (advanced.comments === "with") {
    return { queueFilter: "with_comments", advanced: rest("comments") };
  }
  if (advanced.visibility) {
    return {
      queueFilter: advanced.visibility === "hidden" ? "hidden" : "not_hidden",
      advanced: rest("visibility"),
    };
  }
  return { advanced };
}

/** Types the days of the Added or Updated field, and closes the menu. */
export async function filterByDates(
  page: Page,
  field: MessageDescriptor,
  dates: { from?: string; to?: string },
) {
  await queueFilterField(page, field, async () => {
    for (const [label, value] of [
      [viewToolbarMessages.dateFrom, dates.from],
      [viewToolbarMessages.dateTo, dates.to],
    ] as const) {
      if (value) {
        const input = page.getByLabel(uiText(label), { exact: true });
        await input.fill(value);
        // A typed date counts once its field is left.
        await input.blur();
      }
    }
  });
}

async function filterByLabels(
  page: Page,
  field: MessageDescriptor,
  labels: readonly string[],
  match: "all" | "any",
) {
  for (const label of labels) {
    await filterQueue(page, field, label);
  }
  if (match === "all") {
    const operator = (message: MessageDescriptor) =>
      uiText(viewToolbarMessages.changeMatch, { field: uiText(field), match: uiText(message) });
    await page.getByRole("button", { name: operator(fieldMessages.anyOf), exact: true }).click();
    await page
      .getByRole("menuitemradio", { name: uiText(fieldMessages.allOf), exact: true })
      .click();
    await page.keyboard.press("Escape");
  }
}

/** Chooses each value of a filter in the Filter menu, as a person does. */
export async function chooseFilters(page: Page, filter: ContentEditorAdvancedQueueFilter) {
  for (const [key, { field, options }] of Object.entries(ONE_VALUE_FIELDS)) {
    const value = filter[key as keyof typeof ONE_VALUE_FIELDS];
    if (value) {
      await filterQueue(
        page,
        field,
        uiText((options as Record<string, MessageDescriptor>)[value]!),
      );
    }
  }
  if (filter.withoutLabels) {
    await filterQueue(page, fieldMessages.labels, uiText(fieldMessages.noLabel));
  }
  if (filter.includeLabelIds?.length) {
    const match = filter.includeLabelMode === "include_any" ? "any" : "all";
    await filterByLabels(page, fieldMessages.labels, filter.includeLabelIds, match);
  }
  if (filter.excludeLabelIds?.length) {
    const match = filter.excludeLabelMode === "exclude_any" ? "any" : "all";
    await filterByLabels(page, fieldMessages.excludedLabels, filter.excludeLabelIds, match);
  }
  if (filter.addedFrom || filter.addedTo) {
    const dates = { from: filter.addedFrom, to: filter.addedTo };
    await filterByDates(page, fieldMessages.added, dates);
  }
  if (filter.updatedFrom || filter.updatedTo) {
    const dates = { from: filter.updatedFrom, to: filter.updatedTo };
    await filterByDates(page, fieldMessages.updated, dates);
  }
}

/** The X of one of the active filters. */
export function removeFilterButton(page: Page, field: MessageDescriptor) {
  return page.getByRole("button", {
    name: uiText(viewToolbarMessages.removeFilter, { field: uiText(field) }),
    exact: true,
  });
}

/** The row of active filters under the toolbar, which is gone while no filter is on. */
export function activeFilters(page: Page) {
  return page.locator("[data-slot=view-toolbar-active-filters]");
}

/** Takes every filter off with the row's Clear. */
export async function clearFilters(page: Page) {
  const row = activeFilters(page);
  if ((await row.count()) === 0) return;
  await row.getByRole("button", { name: uiText(viewToolbarMessages.clearFilters) }).click();
  await row.waitFor({ state: "detached", timeout: SAVED.timeout });
}
