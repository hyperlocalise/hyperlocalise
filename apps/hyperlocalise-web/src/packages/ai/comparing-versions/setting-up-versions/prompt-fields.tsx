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
import { EVAL_NAME_MAX_LENGTH, EVAL_PROMPT_MAX_LENGTH, type EvalVersion } from "../eval";
import { newEvalDialogMessages as messages } from "../new-eval-dialog.messages";
import {
  EXAMPLE_COUNTS,
  earlierPrompts,
  promptFrom,
  promptProblems,
  type PromptDraft,
} from "../new-eval-draft";

/** What a version tells its model: the prompt, instructions and examples. */
export function PromptFields({
  title,
  draft,
  onChange,
  versions,
  generatedName,
  showProblems,
}: {
  title: string;
  draft: PromptDraft;
  onChange: (changes: Partial<PromptDraft>) => void;
  /** From earlier evals, to start from their prompts. */
  versions: readonly EvalVersion[];
  /** The name it gets when people type none. Left out when people can't name it. */
  generatedName?: string;
  /** What is missing shows once people try to start the eval. */
  showProblems: boolean;
}) {
  const intl = useIntl();
  const problems = promptProblems(draft);
  const tooLong = (max: number) => intl.formatMessage(messages.nameTooLong, { max });
  const earlier = earlierPrompts(versions);

  return (
    <OptionSection title={title}>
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
            ...earlier.map(({ id, name }) => ({
              value: id,
              label: name,
              description: intl.formatMessage(messages.earlierPrompt),
            })),
          ]}
          onValueChange={(value) => {
            // An earlier prompt fills in the fields, where people can change it.
            const chosen = earlier.find(({ id }) => id === value);
            onChange(chosen ? promptFrom(chosen) : { hasOwnPrompt: value === "own" });
          }}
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
        optional
        error={problems.has("instructionsTooLong") ? tooLong(EVAL_PROMPT_MAX_LENGTH) : undefined}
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
      {generatedName === undefined ? null : (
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
      )}
    </OptionSection>
  );
}
