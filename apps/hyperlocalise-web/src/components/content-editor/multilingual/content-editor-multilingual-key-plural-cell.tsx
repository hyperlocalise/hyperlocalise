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
import { Column } from "@/components/ui/layout/column";
import { useQueries } from "@tanstack/react-query";
import { isComposing } from "@ui-sdk/core";
import { observer } from "mobx-react-lite";
import { useEffect, useRef, useState } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { MultilingualCellRow } from "@/components/content-editor/multilingual/content-editor-multilingual-cell-row";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { useContentEditorSegmentTargetQueryOptionsFactory } from "@/components/content-editor/project-file/use-content-editor-segment-target";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorKeyPluralTargetForms } from "@/packages/content-editor/translating-plurals/key-plural-forms";
import { multilingualMessages as messages } from "./content-editor-multilingual.messages";
import {
  cellStatus,
  cellStatusLabel,
  matchesHighlight,
  pluralFieldTakesTab,
  type CellHighlight,
  type CellStatus,
} from "./content-editor-multilingual-cell-status";
import { ContentEditorMultilingualStatusIcon } from "./content-editor-multilingual-status-icon";
import type { MultilingualDrafts } from "@/packages/content-editor/keeping-drafts/drafts-store";
import { saveMultilingualDraft } from "@/packages/content-editor/keeping-drafts/save-draft";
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

const CLDR_ORDER = ["zero", "one", "two", "few", "many", "other"];

/**
 * A plural's forms with the ones only other target languages use, which the queue leaves
 * out: the `other` form names them. They copy the `other` form's source, as ingest does, and
 * are in CLDR order. Only for showing and editing a row; the row's own forms stay its strings.
 */
export function withOtherLocalePluralForms(
  forms: readonly ContentEditorSegment[],
): ContentEditorSegment[] {
  const other = forms.find((form) => form.otherLocalePluralForms?.length);
  if (!other?.otherLocalePluralForms) return [...forms];
  const have = new Set(forms.map((form) => form.id));
  const added = other.otherLocalePluralForms
    .filter((form) => !have.has(form.id))
    .map((form): ContentEditorSegment => ({
      ...other,
      id: form.id,
      key: form.key,
      pluralCategory: form.pluralCategory,
      targetText: "",
      otherLocalePluralForms: undefined,
      targetStatus: undefined,
    }));
  const rank = (form: ContentEditorSegment) => CLDR_ORDER.indexOf(form.pluralCategory ?? "other");
  return [...forms, ...added].sort((a, b) => rank(a) - rank(b));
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
    /** The form being edited, so Details follows it: each form is its own string. */
    onOpenCell?: (form: ContentEditorSegment, cell: ContentEditorMultilingualOpenCell) => void;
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
      forms.some(
        (form) =>
          !form.sourceReviewPending &&
          !((form.isLocked || form.outsideTask) && locale === form.targetLocale),
      );
    const openTranslation = config.onOpenTranslation ?? onOpenTranslation;
    const label = intl.formatMessage(messages.open, {
      key: forms[0]?.pluralBase ?? forms[0]?.key ?? "",
      language: formatLocaleDisplayName(intl, locale),
    });
    const loaded = queries.every((query) => query.data !== undefined);
    const loadedTexts = queries.map((query) => query.data?.text ?? "");
    // The form that opens: the first empty one, else the first.
    const openingFormId = (
      forms[loadedTexts.findIndex((text) => text.trim().length === 0)] ?? forms[0]
    )?.id;
    const reportForm = (formId: string) => {
      const index = forms.findIndex((form) => form.id === formId);
      const form = forms[index];
      if (!form) return;
      const key = cellKeyOf(form);
      onOpenCell?.(form, { key, text: drafts.cells.get(key)?.text ?? loadedTexts[index] ?? "" });
    };
    useEffect(() => {
      if (!active) {
        setFocusedFormId(null);
        return;
      }
      if (!editable || pending || !loaded) return;
      forms.forEach((form, index) => drafts.get(cellKeyOf(form), loadedTexts[index] ?? ""));
      if (openingFormId) reportForm(openingFormId);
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
      return (
        <MultilingualCellRow>
          <Skeleton height={4} width="3/4" />
        </MultilingualCellRow>
      );
    }
    // A form whose read failed would show as missing and keep the cell from opening.
    const failed = queries.filter((query) => query.isError && query.data === undefined);
    if (failed.length > 0) {
      return (
        <MultilingualCellRow>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"

                  onClick={() => {
                    for (const query of failed) void query.refetch();
                  }}
                />
              }
            >
              {intl.formatMessage(messages.retry)}
            </TooltipTrigger>
            <TooltipContent>{intl.formatMessage(messages.failed)}</TooltipContent>
          </Tooltip>
        </MultilingualCellRow>
      );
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
          void saveMultilingualDraft(draft, (text) =>
            config.onSaveTranslation!(form, locale, text),
          );
        }
      });
    };

    if (active && editable && cells.every(Boolean)) {
      const editing = forms.map((form, index) => ({ ...form, targetText: cells[index]!.text }));
      const errors = cells.map((draft) => draft?.error).filter(Boolean);
      return (
        <div
          className="absolute inset-x-1 top-1 z-30 min-h-[calc(100%-0.5rem)] rounded-md bg-background px-3 py-2 shadow-floating ring-2 ring-ring"
          onBlur={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            if (!cancelled.current) save();
            cancelled.current = false;
          }}
          onKeyDownCapture={(event) => {
            if (isComposing(event)) return;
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
            focusedFormId={focusedFormId ?? openingFormId ?? editing[0]!.id}
            editable
            onFocusForm={(formId) => {
              if (formId === (focusedFormId ?? openingFormId)) return;
              setFocusedFormId(formId);
              reportForm(formId);
            }}
            onFormChange={(formId, text) => {
              const index = forms.findIndex((form) => form.id === formId);
              cells[index]?.change(text);
            }}
          />
          {errors.length > 0 ? (
            <Box tagName="p" role="alert" paddingY="0.5u" textSize="xsmall" textTone="critical">
              {errors[0]}
            </Box>
          ) : null}
          {cells.some((draft) => draft?.saving) ? (
            <Text role="status" size="xsmall" tone="subtle">
              {intl.formatMessage(messages.saving)}
            </Text>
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
    const dimmed = !matchesHighlight(highlight, status, false);
    return (
      <button
        ref={buttonRef}
        type="button"
        disabled={!editable && !openTranslation}
        data-status={status}
        className={cn(
          "relative row-span-full w-full ps-8 pe-3 text-start text-sm transition-[opacity,background-color] hover:bg-accent-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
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
        <ContentEditorMultilingualStatusIcon status={status} className="absolute start-2 top-2.5" />
        <Box tagName="ul" display="flex" flexDirection="column" spacing="0.25u" paddingY="1u">
          {forms.map((form, index) => {
            const text = textOf(index);
            return (
              <Row
                tagName="li"
                key={form.id}
                spacing="1u"
                alignY="baseline"
                width="auto"
                minWidth="0"
              >
                <Column
                  tagName="span"
                  width="2.5rem"
                  alignY="baseline"
                  textSize="xxsmall"
                  textTone="subtle"
                >
                  <Text tagName="span" font="mono" size="inherit">
                    {form.pluralCategory}
                  </Text>
                </Column>
                <Text
                  tagName="span"
                  dir="auto"
                  display="block"
                  size="inherit"
                  minWidth="0"
                  lineClamp={1}
                  tone={text ? undefined : "subtle"}
                >
                  {text || intl.formatMessage(messages.missing)}
                </Text>
              </Row>
            );
          })}
        </Box>
      </button>
    );
  },
);
