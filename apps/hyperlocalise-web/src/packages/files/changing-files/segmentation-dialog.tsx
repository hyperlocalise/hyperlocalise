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
import { useMemo, useState } from "react";
import {
  FileHtmlIcon,
  FileMdIcon,
  FloppyDiskIcon,
  ProhibitIcon,
  SlidersHorizontalIcon,
  TextAlignLeftIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import {
  createStarterSrxDocument,
  parseSrxXml,
  serializeSrxXml,
  type SrxDocumentModel,
  validateSrxDocument,
} from "@/lib/i18n/srx/srx-document";
import { SRX_CUSTOM_XML_PLACEHOLDER } from "@/lib/i18n/srx/srx-template-samples";

import type { FileSettingsDialogProps } from "./file-settings-dialog-props";
import { segmentationDialogMessages as messages } from "./segmentation-dialog.messages";
import { SrxEditor } from "./srx-editor";

/** How strings are split, in the order people choose from. */
const SPLIT_OPTIONS = [
  {
    value: "off",
    label: messages.off,
    note: messages.offNote,
    icon: <ProhibitIcon aria-hidden className="size-4 text-muted-foreground" />,
  },
  {
    value: "default",
    label: messages.templateDefault,
    note: messages.templateDefaultNote,
    icon: <TextAlignLeftIcon aria-hidden className="size-4 text-primary" />,
  },
  {
    value: "html",
    label: messages.templateHtml,
    note: messages.templateHtmlNote,
    icon: <FileHtmlIcon aria-hidden className="size-4 text-primary" />,
  },
  {
    value: "markdown",
    label: messages.templateMarkdown,
    note: messages.templateMarkdownNote,
    icon: <FileMdIcon aria-hidden className="size-4 text-primary" />,
  },
  {
    value: "custom",
    label: messages.custom,
    note: messages.customNote,
    icon: <SlidersHorizontalIcon aria-hidden className="size-4 text-primary" />,
  },
] as const;

type Split = (typeof SPLIT_OPTIONS)[number]["value"];

/** How the strings of a file are split, as it is saved. */
export type FileSegmentation = {
  enabled: boolean;
  template: "default" | "html" | "markdown" | "custom";
  customSrxXml: string | null;
};

type SegmentationDraft = { split: Split; rules: SrxDocumentModel; rulesNotReadable: boolean };

function resolveCustomSrxModel(xml: string | null | undefined): {
  model: SrxDocumentModel;
  parseFailed: boolean;
} {
  const source = xml?.trim() || SRX_CUSTOM_XML_PLACEHOLDER;
  const parsed = parseSrxXml(source);
  if (parsed.ok) {
    return { model: parsed.model, parseFailed: false };
  }
  const fallback = parseSrxXml(SRX_CUSTOM_XML_PLACEHOLDER);
  return {
    model: fallback.ok ? fallback.model : createStarterSrxDocument(),
    parseFailed: true,
  };
}

function readSegmentation(settings: FileSegmentation): SegmentationDraft {
  const { model, parseFailed } = resolveCustomSrxModel(settings.customSrxXml);
  return {
    split: settings.enabled ? settings.template : "off",
    rules: model,
    rulesNotReadable: parseFailed,
  };
}

/** Built-in rules stay chosen while splitting is off. Custom rules go. */
function templateWhenOff(settings: FileSegmentation | null) {
  return settings && settings.template !== "custom" ? settings.template : "default";
}

/** Whether the strings of a file are split into sentences, and by which rules. */
export function SegmentationDialog({
  open,
  onOpenChange,
  settings,
  loadFailure,
  saving = false,
  failure,
  onSave,
}: FileSettingsDialogProps<
  FileSegmentation & { supportsSegmentation: boolean },
  FileSegmentation
>) {
  const intl = useIntl();
  const saved = useMemo(() => (settings ? readSegmentation(settings) : null), [settings]);
  /** Null until people change something. */
  const [edited, setEdited] = useState<SegmentationDraft | null>(null);
  /** The first rule that can't be used, found when people save. */
  const [wrongRule, setWrongRule] = useState<string | null>(null);
  const draft = edited ?? saved;
  const canSplit = settings?.supportsSegmentation ?? false;
  const split = draft?.split ?? "off";

  function save() {
    if (!draft) return;
    const issue = split === "custom" ? validateSrxDocument(draft.rules)[0] : undefined;
    setWrongRule(issue?.message ?? null);
    if (issue) return;
    onSave({
      enabled: split !== "off",
      template: split === "off" ? templateWhenOff(settings) : split,
      customSrxXml: split === "custom" ? serializeSrxXml(draft.rules) : null,
    });
  }

  const rulesLabel = intl.formatMessage(messages.rulesLabel);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      // Rules have two long fields side by side.
      size={split === "custom" ? "3xl" : "xl"}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      submitLabel={<FormattedMessage {...messages.save} />}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitDisabled={!canSplit}
      pending={saving}
      failure={
        wrongRule ? (
          <FailureNotice
            title={intl.formatMessage(messages.saveFailed)}
            reason={intl.formatMessage(messages.validationFailed, { detail: wrongRule })}
          />
        ) : (
          failure
        )
      }
      warning={
        split === "custom" && draft?.rulesNotReadable ? (
          <FormattedMessage {...messages.customXmlParseFailed} />
        ) : null
      }
      note={canSplit ? <FormattedMessage {...messages.saveNote} /> : null}
      onSubmit={save}
    >
      {loadFailure && !draft ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          description={loadFailure.reason}
          onRetry={loadFailure.onRetry}
          retrying={loadFailure.retrying}
        />
      ) : !draft ? (
        <Skeleton height={16} width="full" />
      ) : !canSplit ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.unsupportedFormat} />
        </Text>
      ) : (
        <>
          <Box>
            <OptionRow
              label={rulesLabel}
              help={SPLIT_OPTIONS.filter(({ value }) => value === split).map(({ value, note }) => (
                <FormattedMessage key={value} {...note} />
              ))}
            >
              <OptionSelect
                label={rulesLabel}
                value={split}
                disabled={saving}
                // The rules stay, in case people choose them again before saving.
                onValueChange={(next) => setEdited({ ...draft, split: next })}
                options={SPLIT_OPTIONS.map(({ value, label, note, icon }) => ({
                  value,
                  label: intl.formatMessage(label),
                  description: intl.formatMessage(note),
                  icon,
                }))}
              />
            </OptionRow>
          </Box>
          {split === "custom" ? (
            <SrxEditor
              model={draft.rules}
              disabled={saving}
              onChange={(rules) => setEdited({ ...draft, rules, rulesNotReadable: false })}
            />
          ) : null}
        </>
      )}
    </FormDialog>
  );
}
