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
import type { CSSProperties } from "react";
import type { Decorator, Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, fn, screen, waitFor, within } from "storybook/test";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorRowMenuProvider } from "@/packages/content-editor/editing-side-by-side/row-context-menu";

import type {
  ContentEditorAllLanguagesConfig,
  ContentEditorSavedTranslation,
  ContentEditorSavedTranslationState,
} from "./all-languages";
import { ContentEditorMultilingualTable } from "./all-languages-table";
import { ContentEditorMultilingualKeyPluralCell } from "./plural-cell";
import { keyPluralFormsForLocale } from "./plural-forms-of-locale";
import { ContentEditorMultilingualCell } from "./translation-cell";

const sourceStrings = [
  "Next run {detail}",
  "Today {time}",
  "Daily",
  "Tomorrow {time}",
  "Failed to update routine",
  "Weekly summary",
  "Include incomplete tasks in the weekly team summary email",
];
const translations: Record<string, string[]> = {
  fr: [
    "Prochaine exécution {detail}",
    "Aujourd’hui {time}",
    "Chaque jour",
    "Demain {time}",
    "Impossible de mettre à jour la routine",
    "Résumé hebdomadaire",
    "Inclure les tâches en cours",
  ],
  de: [
    "Nächster Lauf {detail}",
    "Heute {time}",
    "Täglich",
    "Morgen {time}",
    "Routine konnte nicht aktualisiert werden",
    "Wöchentliche Zusammenfassung",
    "Offene Aufgaben in die wöchentliche Zusammenfassung aufnehmen",
  ],
  ja: [
    "次の実行 {detail}",
    "今日 {time}",
    "毎日",
    "明日 {time}",
    "ルーチンを更新できませんでした",
    "週間のまとめ",
    "未完了のタスクを含める",
  ],
  ar: [
    "التشغيل التالي {detail}",
    "اليوم {time}",
    "يوميًا",
    "غدًا {time}",
    "تعذر تحديث الروتين",
    "الملخص الأسبوعي",
    "تضمين المهام غير المكتملة",
  ],
  vi: [
    "Lần chạy tiếp theo {detail}",
    "Hôm nay {time}",
    "Hằng ngày",
    "Ngày mai {time}",
    "Không thể cập nhật quy trình",
    "Tóm tắt hằng tuần",
    "Bao gồm công việc chưa hoàn thành",
  ],
};

const config: ContentEditorAllLanguagesConfig = {
  onSaveTranslation: fn().mockResolvedValue(undefined),
  sourceLocale: "en",
  targetLocales: ["fr", "de", "ja", "ar", "vi"],
  localeProgress: new Map([
    ["fr", { translated: 99.6, approved: 97.36 }],
    ["de", { translated: 82, approved: 40 }],
    ["ja", { translated: 61, approved: 22 }],
    ["ar", { translated: 0.4, approved: 0 }],
    ["vi", { translated: 100, approved: 100 }],
  ]),
};

function loaded(data: ContentEditorSavedTranslation | null): ContentEditorSavedTranslationState {
  return { data, isPending: false, isError: false, refetch: fn() };
}

function savedIn(index: number, locale: string) {
  if (index % 17 === 8) return loaded(null);
  const text = translations[locale]?.[index % sourceStrings.length];
  const status =
    index % 3 === 0
      ? ("approved" as const)
      : index % 7 === 4
        ? ("rejected" as const)
        : index % 5 === 1
          ? ("draft" as const)
          : ("needs_review" as const);
  return loaded({ text: text ?? "", isApproved: status === "approved", status });
}

const cellKeyOf = (segment: ContentEditorSegment, locale: string) => `${segment.id}:${locale}`;

function pluralForm(category: string, sourceText: string): ContentEditorSegment {
  return {
    id: `files-${category}`,
    key: `files.${category}`,
    index: 1,
    sourceText,
    targetText: "",
    sourceLocale: "en",
    targetLocale: "fr",
    status: "pending",
    pluralBase: "files",
    pluralCategory: category,
  };
}
const pluralForms = [pluralForm("one", "%d file"), pluralForm("other", "%d files")];
const pluralTranslations: Record<string, string[]> = {
  fr: ["%d fichier", "%d fichiers"],
  de: ["%d Datei", ""],
};

const meta = {
  title: "CAT/Multilingual table",
  component: ContentEditorMultilingualTable,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="h-dvh bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    config,
    segments: Array.from({ length: 10_000 }, (_, index) => ({
      id: `key-${index}`,
      key: `schedule.messages.${index}`,
      index: index + 1,
      sourceText: sourceStrings[index % sourceStrings.length],
      targetText: "",
      sourceLocale: "en",
      targetLocale: "fr",
      status: "pending" as const,
    })),
    selectedSegmentId: "key-0",
    onOpenTranslation: fn(),
    renderCell: (cell) => (
      <ContentEditorMultilingualCell
        {...cell}
        config={config}
        saved={savedIn(cell.segment.index - 1, cell.locale)}
        cellKey={cellKeyOf(cell.segment, cell.locale)}
      />
    ),
    renderPluralCell: (cell) => {
      const forms = keyPluralFormsForLocale(cell.forms, cell.locale, config.sourceLocale);
      return (
        <ContentEditorMultilingualKeyPluralCell
          {...cell}
          config={config}
          forms={forms}
          saved={forms.map((_, index) =>
            loaded({ text: pluralTranslations[cell.locale]?.[index] ?? "", status: "draft" }),
          )}
          cellKeyOf={(form) => cellKeyOf(form, cell.locale)}
        />
      );
    },
  },
} satisfies Meta<typeof ContentEditorMultilingualTable>;
export default meta;
type Story = StoryObj<typeof meta>;
export const LargeFile: Story = {};
export const Loading: Story = { args: { isLoading: true } };
export const Empty: Story = { args: { segments: [] } };

/** A cell over the limit marks the letters and says how much to cut. The others show nothing. */
export const LengthLimits: Story = {
  args: { segments: meta.args.segments.map((segment) => ({ ...segment, maxLength: 24 })) },
  play: async ({ canvas }) => {
    await expect((await canvas.findAllByText(/^\d+ over$/)).length).toBeGreaterThan(0);
  },
};

/** Translations are on white. One that nobody can change is as grey as the sources. */
export const LockedStrings: Story = {
  args: {
    segments: meta.args.segments
      .slice(0, 6)
      .map((segment, index) => ({ ...segment, isLocked: index % 2 === 1 })),
  },
  play: async ({ canvas }) => {
    const backgroundOf = async (name: RegExp) =>
      getComputedStyle(await canvas.findByRole("button", { name })).backgroundColor;
    const clear = "rgba(0, 0, 0, 0)";
    await expect(await backgroundOf(/messages\.1 in French/)).not.toBe(clear);
    await expect(await backgroundOf(/messages\.1 in German/)).toBe(clear);
    await expect(await backgroundOf(/messages\.2 in French/)).toBe(clear);
  },
};

/** A plural kept as a key per form has a line for each form. */
export const PluralForms: Story = { args: { segments: pluralForms } };

/** The workspace root sets the density and the person's text size. */
const atDoubleSize: Decorator = (Story) => (
  <div
    data-density="compact"
    className="flex h-full min-h-0 flex-col"
    style={{ "--editor-text-scale": 2 } as CSSProperties}
  >
    <Story />
  </div>
);

/** Rows are as high as their text at 200%. */
export const LargerText: Story = { args: { textSize: 200 }, decorators: [atDoubleSize] };

export const LargerPluralForms: Story = {
  args: { textSize: 200, segments: pluralForms },
  decorators: [atDoubleSize],
};

/** The field opens over the cell, and Escape closes it again. */
export const OpenCell: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: /^Edit schedule\.messages\.0 in French/ }),
    );
    await expect(
      await canvas.findByRole("textbox", { name: "Edit schedule.messages.0 in French" }),
    ).toBeVisible();
  },
};

/** What people who manage strings can do from a right-click on a row. */
const withRowMenu: Decorator = (Story) => (
  <ContentEditorRowMenuProvider
    value={{
      getCheckedSegmentIds: () => new Set(["key-0"]),
      checkForRowMenu: fn(),
      releaseRowMenu: fn(),
      clearChecked: fn(),
      approve: fn(),
      hide: fn(),
      lock: fn(),
      editLabels: fn(),
      createTask: fn(),
      shareUrlOf: () => "https://example.com/string",
    }}
  >
    <Story />
  </ContentEditorRowMenuProvider>
);

/**
 * A right-click on a translation opens the menu of its string. Approve and Lock are for the language
 * that the page is on, French here, so another language leaves them out.
 */
export const RightClick: Story = {
  args: {
    onAddToIssueSheet: fn(),
    onOpenInLanguage: fn(),
    segments: [
      {
        id: "key-0",
        key: "schedule.messages.0",
        index: 1,
        sourceText: sourceStrings[0]!,
        targetText: translations.fr![0]!,
        sourceLocale: "en",
        targetLocale: "fr",
        status: "needs_review",
      },
    ],
  },
  decorators: [withRowMenu],
  play: async ({ canvas, args, userEvent }) => {
    await fireEvent.contextMenu(await canvas.findByRole("button", { name: /in French/ }));
    const french = await screen.findByRole("menu", { name: "String actions" });
    await waitFor(() =>
      expect(within(french).getByRole("menuitem", { name: /^Approve Needs review/ })).toBeVisible(),
    );
    await expect(within(french).getByRole("menuitem", { name: "Lock string" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    await fireEvent.contextMenu(canvas.getByRole("button", { name: /in German/ }));
    const german = await screen.findByRole("menu", { name: "String actions" });
    await waitFor(() =>
      expect(within(german).getByRole("menuitem", { name: "Labels…" })).toBeVisible(),
    );
    await expect(within(german).queryByRole("menuitem", { name: /^Approve/ })).toBeNull();
    await expect(within(german).queryByRole("menuitem", { name: "Lock string" })).toBeNull();
    await userEvent.click(within(german).getByRole("menuitem", { name: "Open in German" }));
    await expect(args.onOpenInLanguage).toHaveBeenCalledWith(
      expect.objectContaining({ id: "key-0" }),
      "de",
    );
  },
};
