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
import { useQueries } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useEffect, useRef, useState } from "react";
import { useIntl } from "react-intl";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { useContentEditorSegmentTargetQueryOptionsFactory } from "@/components/content-editor/project-file/use-content-editor-segment-target";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";

import { ContentEditorKeyPluralTargetForms } from "../editor/content-editor-key-plural-forms";
import { multilingualMessages as messages } from "./content-editor-multilingual.messages";
import {
  cellStatus,
  cellStatusLabel,
  matchesHighlight,
  pluralFieldTakesTab,
  STATUS_BAR_CLASS_NAME,
  type CellHighlight,
  type CellStatus,
} from "./content-editor-multilingual-cell-status";
import type { MultilingualDrafts } from "./content-editor-multilingual-drafts";
import type {
  ContentEditorMultilingualConfig,
  ContentEditorMultilingualOpenCell,
} from "./content-editor-multilingual-table";

// The least complete status first: a group is only as done as its least done form.
const STATUS_ORDER: readonly CellStatus[] = [
  "error",
  "unsaved",
  "missing",
  "rejected",
  "draft",
  "needs_review",
  "approved",
];

function pluralCategoriesOf(locale: string) {
  try {
    return new Set<string>(new Intl.PluralRules(locale).resolvedOptions().pluralCategories);
  } catch {
    return new Set<string>(["other"]);
  }
}

/**
 * The forms a language's cell shows. Forms from the source file apply to every language; forms
 * added for target languages (`few` for Polish, HL-1148) only to languages that use them. The
 * source language's categories stand for the file's own forms, as go-svc's
 * `pluralFormAppliesSQL` decides for the queue's language.
 */
export function keyPluralFormsForLocale(
  forms: readonly ContentEditorSegment[],
  locale: string,
  sourceLocale: string,
) {
  const used = pluralCategoriesOf(locale);
  const source = pluralCategoriesOf(sourceLocale);
  const shown = forms.filter((form) => {
    const category = form.pluralCategory ?? "other";
    return used.has(category) || source.has(category);
  });
  return shown.length > 0 ? shown : [...forms];
}

/**
 * An All languages cell for a plural stored as a key per form (Android `<plurals>`): a line
 * per form, and a field per form while it is open. Each form saves to its own translation.
 */
export const ContentEditorMultilingualKeyPluralCell = observer(
  function ContentEditorMultilingualKeyPluralCell({
    config,
    forms: allForms,
    locale,
    pending,
    drafts,
    active,
    highlight,
    onActivate,
    onFinish,
    onOpenTranslation,
    onOpenCell,
  }: {
    config: ContentEditorMultilingualConfig;
    forms: readonly ContentEditorSegment[];
    locale: string;
    pending: boolean;
    drafts: MultilingualDrafts;
    active: boolean;
    highlight: CellHighlight;
    onActivate: () => void;
    onFinish: (direction?: "down" | "next" | "previous") => void;
    onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
    onOpenCell?: (cell: ContentEditorMultilingualOpenCell) => void;
  }) {
    const intl = useIntl();
    const forms = keyPluralFormsForLocale(allForms, locale, config.sourceLocale);
    const queryOptions = useContentEditorSegmentTargetQueryOptionsFactory();
    const sourcePathOf = (form: ContentEditorSegment) =>
      config.identities?.get(form.id)?.sourcePath || form.sourcePath || config.sourcePath;
    const cellKeyOf = (form: ContentEditorSegment) =>
      JSON.stringify([config.projectId, sourcePathOf(form), form.id, locale]);
    const queries = useQueries({
      queries: forms.map((form) => {
        const identity = config.identities?.get(form.id);
        return queryOptions({
          organizationSlug: config.organizationSlug,
          projectId: config.projectId,
          sourcePath: sourcePathOf(form),
          externalResourceId: identity?.externalResourceId ?? config.externalResourceId,
          resourceType: identity?.resourceType ?? config.resourceType,
          targetLocale: locale,
          externalStringId: form.id,
          enabled: !pending,
          priority: active,
        });
      }),
    });
    const [focusedFormId, setFocusedFormId] = useState<string | null>(null);
    const editable =
      config.canEdit !== false &&
      Boolean(config.onSaveTranslation) &&
      forms.some((form) => !form.isLocked && !(form.outsideTask && locale === form.targetLocale));
    const openTranslation = config.onOpenTranslation ?? onOpenTranslation;
    const label = intl.formatMessage(messages.open, {
      key: forms[0]?.pluralBase ?? forms[0]?.key ?? "",
      language: formatLocaleDisplayName(intl, locale),
    });
    const loaded = queries.every((query) => query.data !== undefined);
    const loadedTexts = queries.map((query) => query.data?.text ?? "");
    useEffect(() => {
      if (!active || !editable || pending || !loaded) return;
      forms.forEach((form, index) => drafts.get(cellKeyOf(form), loadedTexts[index] ?? ""));
      const first = forms[0];
      if (first) onOpenCell?.({ key: cellKeyOf(first), text: loadedTexts[0] ?? "" });
      // eslint-disable-next-line react-hooks/exhaustive-deps -- once per load of the open cell
    }, [active, editable, pending, loaded, drafts, locale]);
    const cancelled = useRef(false);
    const buttonRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
      if (!active && cancelled.current) {
        buttonRef.current?.focus();
        cancelled.current = false;
      }
    }, [active]);

    if (pending || queries.some((query) => query.isPending)) {
      return <Skeleton className="row-start-2 mx-4 h-4 w-3/4 self-center" />;
    }
    const cells = forms.map((form) => drafts.cells.get(cellKeyOf(form)));
    const textOf = (index: number) => {
      const draft = cells[index];
      return draft?.dirty || draft?.error ? draft.text : queries[index]?.data?.text;
    };
    const save = () => {
      if (!editable || !config.onSaveTranslation) return;
      forms.forEach((form, index) => {
        const draft = cells[index];
        if (draft?.dirty) {
          void draft.save((text) => config.onSaveTranslation!(form, locale, text));
        }
      });
    };

    if (active && editable && cells.every(Boolean)) {
      const editing = forms.map((form, index) => ({ ...form, targetText: cells[index]!.text }));
      const errors = cells.map((draft) => draft?.error).filter(Boolean);
      return (
        <div
          className="absolute inset-x-1 top-1 z-40 min-h-[calc(100%-0.5rem)] rounded-md bg-background px-3 py-2 shadow-floating ring-2 ring-ring"
          onBlur={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            if (!cancelled.current) save();
            cancelled.current = false;
          }}
          onKeyDownCapture={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              cancelled.current = true;
              for (const draft of cells) draft?.cancel();
              onFinish();
            } else if (event.key === "Tab" && pluralFieldTakesTab(event)) {
              // Tab moves between the forms before it leaves the cell.
              return;
            } else if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) {
              event.preventDefault();
              event.stopPropagation();
              save();
              onFinish(event.key === "Enter" ? "down" : event.shiftKey ? "previous" : "next");
            }
          }}
        >
          <ContentEditorKeyPluralTargetForms
            forms={editing}
            locale={locale}
            focusedFormId={
              focusedFormId ??
              editing.find((form) => form.targetText.trim().length === 0)?.id ??
              editing[0]!.id
            }
            editable
            onFocusForm={setFocusedFormId}
            onFormChange={(formId, text) => {
              const index = forms.findIndex((form) => form.id === formId);
              cells[index]?.change(text);
            }}
          />
          {errors.length > 0 ? (
            <p role="alert" className="py-1 text-xs text-destructive">
              {errors[0]}
            </p>
          ) : null}
          {cells.some((draft) => draft?.saving) ? (
            <p role="status" className="text-xs text-muted-foreground">
              {intl.formatMessage(messages.saving)}
            </p>
          ) : null}
        </div>
      );
    }

    const statuses = forms.map((_, index) =>
      cellStatus({
        text: textOf(index),
        status: queries[index]?.data?.status,
        isApproved: queries[index]?.data?.isApproved,
        dirty: cells[index]?.dirty,
        error: cells[index]?.error,
      }),
    );
    const status =
      STATUS_ORDER.find((candidate) => statuses.includes(candidate)) ?? ("missing" as const);
    const statusBarClassName = STATUS_BAR_CLASS_NAME[status];
    const dimmed = !matchesHighlight(highlight, status, false);
    return (
      <button
        ref={buttonRef}
        type="button"
        disabled={!editable && !openTranslation}
        data-status={status}
        className={cn(
          "relative row-span-full w-full ps-4 pe-3 text-start text-sm transition-[opacity,background-color] hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          dimmed && "opacity-35",
        )}
        aria-label={label}
        aria-description={cellStatusLabel(intl, status)}
        onClick={() => {
          if (!editable) {
            if (forms[0]) openTranslation?.(forms[0], locale);
            return;
          }
          cancelled.current = false;
          onActivate();
        }}
      >
        {statusBarClassName ? (
          <span
            aria-hidden
            className={cn(
              "absolute inset-y-2.5 start-1.5 w-[3px] rounded-full",
              statusBarClassName,
            )}
          />
        ) : null}
        <ul className="space-y-0.5 py-2">
          {forms.map((form, index) => {
            const text = textOf(index);
            return (
              <li key={form.id} className="flex min-w-0 items-baseline gap-2">
                <span className="w-10 shrink-0 font-mono text-[11px] text-muted-foreground">
                  {form.pluralCategory}
                </span>
                <span
                  dir="auto"
                  className={cn(
                    "line-clamp-1 min-w-0 break-words",
                    !text && "text-muted-foreground",
                  )}
                >
                  {text || intl.formatMessage(messages.missing)}
                </span>
              </li>
            );
          })}
        </ul>
      </button>
    );
  },
);
