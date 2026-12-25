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
import { FormattedMessage, useIntl } from "react-intl";

import {
  OptionInput,
  OptionRow,
  OptionSection,
  OptionSelect,
  OptionText,
} from "@/components/ui/option-row";
import { ModelPicker, type ModelGroup } from "@/packages/ai/choosing-models/model-picker";

import { EVAL_NAME_MAX_LENGTH, EVAL_PROMPT_MAX_LENGTH, type EvalVersion } from "../eval";
import { newEvalDialogMessages as messages } from "../new-eval-dialog.messages";
import { EXAMPLE_COUNTS, findModel, versionProblems, type VersionDraft } from "../new-eval-draft";

const NEW = "new";

/** One of the two versions of a new eval: one from an earlier eval, or its settings. */
export function VersionFields({
  title,
  draft,
  onChange,
  versions,
  models,
  generatedName,
  showProblems,
}: {
  title: string;
  draft: VersionDraft;
  onChange: (changes: Partial<VersionDraft>) => void;
  versions: readonly EvalVersion[];
  models: ModelGroup[];
  /** The name it gets when people type none. */
  generatedName: string;
  /** What is missing shows once people try to start the eval. */
  showProblems: boolean;
}) {
  const intl = useIntl();
  const model = findModel(models, draft.model);
  const problems = versionProblems(draft);
  const tooLong = (max: number) => intl.formatMessage(messages.nameTooLong, { max });

  return (
    <OptionSection
      title={title}
      value={
        versions.length > 0 ? (
          <OptionSelect
            label={title}
            value={draft.savedId ?? NEW}
            options={[
              { value: NEW, label: intl.formatMessage(messages.setUpVersion) },
              ...versions.map(({ id, name }) => ({ value: id, label: name })),
            ]}
            onValueChange={(value) => onChange({ savedId: value === NEW ? null : value })}
          />
        ) : undefined
      }
    >
      {draft.savedId ? null : (
        <>
          {model ? (
            <OptionRow label={<FormattedMessage {...messages.model} />}>
              <ModelPicker
                variant="pill"
                showCaret
                label={intl.formatMessage(messages.model)}
                value={model}
                groups={models}
                onChange={(key) => {
                  if (key) onChange({ model: key });
                }}
              />
            </OptionRow>
          ) : null}
          <OptionRow
            label={<FormattedMessage {...messages.examples} />}
            help={<FormattedMessage {...messages.examplesHelp} />}
          >
            <OptionSelect
              label={intl.formatMessage(messages.examples)}
              value={draft.exampleCount}
              options={EXAMPLE_COUNTS.map((count) => ({
                value: count,
                label: intl.formatMessage(messages.examplesOption, { count: Number(count) }),
              }))}
              onValueChange={(exampleCount) => onChange({ exampleCount })}
            />
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.prompt} />}
            error={
              problems.has("promptTooLong")
                ? tooLong(EVAL_PROMPT_MAX_LENGTH)
                : showProblems && problems.has("noPrompt")
                  ? intl.formatMessage(messages.promptPlaceholder)
                  : undefined
            }
          >
            <OptionSelect
              label={intl.formatMessage(messages.prompt)}
              value={draft.hasOwnPrompt ? "own" : "standard"}
              options={[
                { value: "standard", label: intl.formatMessage(messages.standardPrompt) },
                { value: "own", label: intl.formatMessage(messages.ownPrompt) },
              ]}
              onValueChange={(value) => onChange({ hasOwnPrompt: value === "own" })}
            />
            {draft.hasOwnPrompt ? (
              <OptionText
                label={intl.formatMessage(messages.promptPlaceholder)}
                placeholder={intl.formatMessage(messages.promptPlaceholder)}
                value={draft.basePrompt}
                invalid={problems.has("promptTooLong")}
                onValueChange={(basePrompt) => onChange({ basePrompt })}
              />
            ) : null}
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.instructions} />}
            error={
              problems.has("instructionsTooLong") ? tooLong(EVAL_PROMPT_MAX_LENGTH) : undefined
            }
          >
            <OptionText
              label={intl.formatMessage(messages.instructions)}
              placeholder={intl.formatMessage(messages.instructionsPlaceholder)}
              value={draft.instructions}
              invalid={problems.has("instructionsTooLong")}
              onValueChange={(instructions) => onChange({ instructions })}
            />
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.name} />}
            error={problems.has("nameTooLong") ? tooLong(EVAL_NAME_MAX_LENGTH) : undefined}
          >
            <OptionInput
              label={intl.formatMessage(messages.name)}
              placeholder={generatedName}
              value={draft.name}
              width="full"
              invalid={problems.has("nameTooLong")}
              onValueChange={(name) => onChange({ name })}
            />
          </OptionRow>
        </>
      )}
    </OptionSection>
  );
}
