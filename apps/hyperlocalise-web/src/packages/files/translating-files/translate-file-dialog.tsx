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
import { DatabaseIcon, ProhibitIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import type { AiCost } from "@/components/ui/ai-cost";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { translateFileDialogMessages as messages } from "./translate-file-dialog.messages";

/** What fills a string before the agent translates it. */
export type Pretranslation = "project" | "job" | "none";

/** Has the agent translate one file into some of the project's locales. */
export function TranslateFileDialog({
  open,
  onOpenChange,
  sourcePath,
  problem,
  sourceLocale,
  targetLocales,
  selectedLocales,
  onSelectedLocalesChange,
  pretranslation,
  onPretranslationChange,
  pretranslationOptions,
  model,
  creating = false,
  failure,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourcePath: string | null;
  /** Why the file can't be translated, whatever people choose here. */
  problem?: "no_source_file" | "unsupported_format";
  sourceLocale: string;
  /** The locales of the project. */
  targetLocales: string[];
  selectedLocales: string[];
  onSelectedLocalesChange: (locales: string[]) => void;
  pretranslation: Pretranslation;
  onPretranslationChange: (pretranslation: Pretranslation) => void;
  /** The settings to change for this job, shown while `pretranslation` is `job`. */
  pretranslationOptions: ReactNode;
  model: {
    /** The menu to choose the model. */
    property: ReactNode;
    /** The chosen model can't be used. */
    error?: string;
    /** What the chosen model leaves out. */
    note?: ReactNode;
    /** What the job costs before it runs. */
    cost?: AiCost | null;
  };
  creating?: boolean;
  /** Why the job was not created. */
  failure?: ReactNode;
  onSubmit: () => void;
}) {
  const intl = useIntl();
  const fileProblem =
    problem === "no_source_file"
      ? intl.formatMessage(messages.uploadSourceRequired)
      : problem === "unsupported_format"
        ? intl.formatMessage(messages.unsupportedFormat)
        : null;
  const noTargetLocales = targetLocales.length === 0;
  const pretranslationHelp = {
    project: messages.pretranslationProjectHelp,
    job: messages.pretranslationOverrideDescription,
    none: messages.forceUntranslatedDescription,
  }[pretranslation];

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next || !creating) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      errors={[model.error]}
      failure={failure}
      note={
        noTargetLocales || fileProblem ? null : selectedLocales.length === 0 ? (
          <FormattedMessage {...messages.localesRequired} />
        ) : null
      }
      aiCost={noTargetLocales || fileProblem ? null : model.cost}
      submitLabel={<FormattedMessage {...messages.submit} />}
      submitIcon={<UnicornIcon data-icon="inline-start" />}
      submitDisabled={Boolean(fileProblem) || selectedLocales.length === 0}
      closeOnly={
        noTargetLocales || fileProblem ? <FormattedMessage {...messages.close} /> : undefined
      }
      pending={creating}
      onSubmit={onSubmit}
    >
      <OptionRow label={<FormattedMessage {...messages.fileLabel} />} error={fileProblem}>
        <Box
          tagName="span"
          display="inline-flex"
          alignY="center"
          spacing="1u"
          minWidth="0"
          paddingStart="1u"
        >
          {sourcePath ? <FileKindIcon path={sourcePath} size="small" /> : null}
          <MiddleCutText>{sourcePath ?? intl.formatMessage(messages.thisFile)}</MiddleCutText>
        </Box>
      </OptionRow>
      <OptionRow
        label={<FormattedMessage {...messages.targetLocalesLabel} />}
        error={noTargetLocales ? intl.formatMessage(messages.noTargetLocales) : null}
      >
        <LocalesMenu
          showCaret
          name={intl.formatMessage(messages.targetLocalesLabel)}
          placeholder={intl.formatMessage(messages.localesPlaceholder)}
          locales={targetLocales}
          sourceLocale={sourceLocale}
          value={selectedLocales}
          onValueChange={onSelectedLocalesChange}
          disabled={noTargetLocales || creating}
        />
      </OptionRow>
      {noTargetLocales || fileProblem ? null : (
        <>
          <OptionRow label={<FormattedMessage {...messages.modelLabel} />}>
            {model.property}
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.pretranslationLabel} />}
            help={<FormattedMessage {...pretranslationHelp} />}
          >
            <OptionSelect<Pretranslation>
              label={intl.formatMessage(messages.pretranslationLabel)}
              value={pretranslation}
              options={[
                {
                  value: "project",
                  label: intl.formatMessage(messages.pretranslationProject),
                  icon: <DatabaseIcon />,
                },
                {
                  value: "job",
                  label: intl.formatMessage(messages.pretranslationOverride),
                  icon: <SlidersHorizontalIcon />,
                },
                {
                  value: "none",
                  label: intl.formatMessage(messages.forceUntranslated),
                  icon: <ProhibitIcon />,
                },
              ]}
              disabled={creating}
              onValueChange={onPretranslationChange}
            />
          </OptionRow>
          {pretranslation === "job" ? pretranslationOptions : null}
          {model.note}
        </>
      )}
    </FormDialog>
  );
}
