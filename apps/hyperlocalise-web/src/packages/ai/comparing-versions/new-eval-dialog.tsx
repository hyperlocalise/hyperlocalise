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
import { PlayIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { LanguageFlag } from "@/components/ui/language";
import { OptionRow, OptionSection, OptionSelect } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Box } from "@/components/ui/layout/box";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { ModelPicker, type ModelGroup } from "@/packages/ai/choosing-models/model-picker";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

import { isTranslationEngine, type EvalTestSet, type EvalVersion, type NewEval } from "./eval";
import { newEvalDialogMessages as messages } from "./new-eval-dialog.messages";
import {
  EMPTY_PROMPT,
  expectedCalls,
  findModel,
  isSameVersion,
  languagesOf,
  modelsOf,
  newEvalFrom,
  SAMPLE_SIZES,
  promptProblems,
  sharedModelInUse,
  versionsOf,
  type EvalDraft,
  type EvalSubject,
  type PromptDraft,
  type VersionDraft,
} from "./new-eval-draft";
import { PromptFields } from "./setting-up-versions/prompt-fields";

export type EvalProject = {
  id: string;
  name: string;
  icon?: ProjectIcon | null;
  targetLocales: readonly string[];
};

export type NewEvalDialogProps = {
  open: boolean;
  onClose: () => void;
  /** Undefined while they load. */
  projects: readonly EvalProject[] | undefined;
  projectsFailed: boolean;
  /** From earlier evals. */
  testSets: readonly EvalTestSet[];
  versions: readonly EvalVersion[];
  /** Keyed by the ID of the AI Gateway. */
  models: ModelGroup[];
  /** Translation engines, keyed the same way. They take no prompt, so only models can be compared. */
  engines?: ModelGroup[];
  /** The keys of the models that the two versions start with. */
  startModels: { baseline: string; candidate: string };
  /**
   * The key of the model that translates a language today. The current version starts with it when
   * all chosen languages share it. Undefined while that isn't known.
   */
  modelInUse?: (locale: string) => string | undefined;
  /** The name of a language in the app's language. */
  languageName: (locale: string) => string;
  /** Creates what is new and starts the eval. */
  onStart: (newEval: NewEval) => Promise<void>;
};

const NEW = "new";
const SUBJECTS = ["models", "prompts"] as const satisfies readonly EvalSubject[];

/** Picks whether to compare models or prompts, the strings, and the two versions of an eval. */
export function NewEvalDialog(props: NewEvalDialogProps) {
  // Each time it opens it starts empty, and keeps what was chosen while it fades out.
  const [opened, setOpened] = useState({ open: props.open, count: 0 });
  if (opened.open !== props.open) {
    setOpened({ open: props.open, count: opened.count + (props.open ? 1 : 0) });
  }
  return <NewEvalForm key={opened.count} {...props} />;
}

function NewEvalForm({
  open,
  onClose,
  projects,
  projectsFailed,
  testSets,
  versions,
  models: aiModels,
  engines = [],
  startModels,
  modelInUse,
  languageName,
  onStart,
}: NewEvalDialogProps) {
  const intl = useIntl();
  const [chosen, setDraft] = useState<
    Omit<EvalDraft, "models"> & { models: Partial<EvalDraft["models"]> }
  >(() => ({
    projectId: null,
    testSetId: null,
    targetLocales: [],
    size: "300",
    subject: "models",
    models: {},
    prompts: { baseline: EMPTY_PROMPT, candidate: EMPTY_PROMPT },
  }));
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [failureReason, setFailureReason] = useState<string | null>(null);
  const inUse = modelInUse && sharedModelInUse(languagesOf(chosen, testSets), modelInUse);
  const models = chosen.subject === "models" ? [...aiModels, ...engines] : aiModels;
  const listed = (key: string | undefined) => (key && findModel(models, key) ? key : undefined);
  const draft: EvalDraft = {
    ...chosen,
    models: modelsOf(
      { baseline: listed(chosen.models.baseline), candidate: listed(chosen.models.candidate) },
      startModels,
      listed(inUse),
    ),
  };
  // The models that read the prompt which both versions share. An engine reads none.
  const promptReaders = [draft.models.baseline, draft.models.candidate].filter(
    (model) => !isTranslationEngine(model),
  );
  const change = (changes: Partial<EvalDraft>) => setDraft((now) => ({ ...now, ...changes }));

  const project = projects?.find(({ id }) => id === draft.projectId);
  const projectTestSets = testSets.filter(({ projectId }) => projectId === draft.projectId);
  /** A version is named after what sets it apart. */
  const versionName = ({ model, prompt }: VersionDraft) => {
    const exampleCount = Number(prompt.exampleCount);
    const parts = [
      findModel(models, model)?.name ?? model,
      exampleCount > 0 && intl.formatMessage(messages.nameExamples, { count: exampleCount }),
      prompt.instructions.trim() && intl.formatMessage(messages.nameInstructions),
    ];
    return intl.formatList(
      parts.filter((part): part is string => Boolean(part)),
      { type: "unit" },
    );
  };

  const { targetLocales } = draft;
  const hasLanguage = targetLocales.length > 0;
  const comparesPrompts = draft.subject === "prompts";
  const drafted = versionsOf(draft);
  const newEval = newEvalFrom(
    draft,
    {
      testSet: (locale) =>
        intl.formatMessage(messages.testSetName, {
          project: project?.name ?? "",
          language: languageName(locale),
          date: formatFullDay(new Date(), intl),
        }),
      version: versionName,
      second: (name) => intl.formatMessage(messages.nameSecond, { name }),
    },
    versions,
  );
  const sameVersion = isSameVersion(draft);
  const changePrompt = (role: "baseline" | "candidate", changes: Partial<PromptDraft>) =>
    setDraft((now) => ({
      ...now,
      prompts: { ...now.prompts, [role]: { ...now.prompts[role], ...changes } },
    }));
  const modelRow = (role: "baseline" | "candidate", label: string) => {
    const model = findModel(models, draft.models[role]);
    return model ? (
      <OptionRow label={label}>
        <ModelPicker
          variant="pill"
          showCaret
          label={label}
          value={model}
          groups={models}
          onChange={(key) => {
            if (key) setDraft((now) => ({ ...now, models: { ...now.models, [role]: key } }));
          }}
        />
      </OptionRow>
    ) : null;
  };

  async function submit() {
    setSubmitted(true);
    const hasProblems =
      sameVersion ||
      promptProblems(drafted.baseline.prompt).size > 0 ||
      promptProblems(drafted.candidate.prompt).size > 0;
    if (!newEval || hasProblems) return;
    setFailureReason(null);
    setPending(true);
    try {
      await onStart(newEval);
    } catch (error) {
      setFailureReason(error instanceof Error ? error.message : "");
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      size="2xl"
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      submitLabel={<FormattedMessage {...messages.start} />}
      submitIcon={<PlayIcon data-icon="inline-start" />}
      pending={pending}
      onSubmit={() => void submit()}
      errors={[
        submitted && sameVersion
          ? intl.formatMessage(comparesPrompts ? messages.samePrompt : messages.sameModel)
          : undefined,
      ]}
      failure={
        failureReason !== null ? (
          <FailureNotice title={intl.formatMessage(messages.startFailed)} reason={failureReason} />
        ) : null
      }
      note={
        <FormattedMessage {...messages.calls} values={{ count: expectedCalls(draft, testSets) }} />
      }
    >
      <OptionRow
        label={<FormattedMessage {...messages.compare} />}
        help={
          <FormattedMessage
            {...(comparesPrompts
              ? messages.promptsHelp
              : promptReaders.length === 2
                ? messages.modelsHelp
                : messages.enginesHelp)}
          />
        }
      >
        <Box paddingStart="1u" paddingBottom="0.5u">
          <SegmentedControl
            size="compact"
            aria-label={intl.formatMessage(messages.compare)}
            value={draft.subject}
            onValueChange={(subject) => {
              // What is missing in the other kind of eval is not people's mistake yet.
              setSubmitted(false);
              change({ subject });
            }}
          >
            {SUBJECTS.map((subject) => (
              <SegmentedControlItem key={subject} value={subject}>
                <FormattedMessage {...messages[subject]} />
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        </Box>
      </OptionRow>
      <OptionSection title={<FormattedMessage {...messages.strings} />}>
        <OptionRow
          label={<FormattedMessage {...messages.project} />}
          error={
            submitted && !draft.projectId ? (
              <FormattedMessage {...messages.projectRequired} />
            ) : undefined
          }
        >
          <PropertyMenu
            name={intl.formatMessage(messages.project)}
            value={project?.name ?? intl.formatMessage(messages.chooseProject)}
            icon={
              project ? (
                <ProjectIconTile icon={resolveProjectIcon(project.icon, project.id)} size="2xs" />
              ) : undefined
            }
            empty={!project}
            searchPlaceholder={intl.formatMessage(messages.searchProjects)}
            loading={projects === undefined && !projectsFailed}
            error={projectsFailed ? intl.formatMessage(messages.projectsFailed) : null}
            showCaret
            groups={[
              {
                id: "projects",
                options: (projects ?? []).map((option) => ({
                  value: option.id,
                  label: option.name,
                  icon: (
                    <ProjectIconTile icon={resolveProjectIcon(option.icon, option.id)} size="2xs" />
                  ),
                  checked: option.id === draft.projectId,
                  onSelect: () =>
                    change({
                      projectId: option.id,
                      testSetId: null,
                      targetLocales: option.targetLocales.length === 1 ? option.targetLocales : [],
                    }),
                })),
              },
            ]}
          />
        </OptionRow>
        {projectTestSets.length > 0 ? (
          <OptionRow
            label={<FormattedMessage {...messages.sample} />}
            help={<FormattedMessage {...messages.sampleHelp} />}
          >
            <OptionSelect
              label={intl.formatMessage(messages.sample)}
              value={draft.testSetId ?? NEW}
              options={[
                { value: NEW, label: intl.formatMessage(messages.newSample) },
                ...projectTestSets.map((testSet) => ({
                  value: testSet.id,
                  label: intl.formatMessage(messages.testSetOption, {
                    name: testSet.name,
                    count: testSet.stringCount,
                  }),
                })),
              ]}
              onValueChange={(value) => change({ testSetId: value === NEW ? null : value })}
            />
          </OptionRow>
        ) : null}
        {project && !draft.testSetId ? (
          <>
            <OptionRow
              label={<FormattedMessage {...messages.languages} />}
              help={<FormattedMessage {...messages.languagesHelp} />}
              error={
                submitted && !hasLanguage ? (
                  <FormattedMessage {...messages.chooseLanguage} />
                ) : undefined
              }
            >
              <PropertyMenu
                multiple
                name={intl.formatMessage(messages.languages)}
                value={
                  !hasLanguage
                    ? intl.formatMessage(messages.chooseLanguage)
                    : targetLocales.length === 1
                      ? languageName(targetLocales[0]!)
                      : intl.formatMessage(messages.languageCount, { count: targetLocales.length })
                }
                icon={
                  targetLocales.length === 1 ? (
                    <LanguageFlag locale={targetLocales[0]!} />
                  ) : undefined
                }
                empty={!hasLanguage}
                onSelectAll={
                  targetLocales.length < project.targetLocales.length
                    ? () => change({ targetLocales: project.targetLocales })
                    : undefined
                }
                onClear={hasLanguage ? () => change({ targetLocales: [] }) : undefined}
                searchPlaceholder={intl.formatMessage(messages.searchLanguages)}
                showCaret
                groups={[
                  {
                    id: "languages",
                    options: project.targetLocales.map((locale) => ({
                      value: locale,
                      label: languageName(locale),
                      keywords: [locale],
                      icon: <LanguageFlag locale={locale} />,
                      checked: targetLocales.includes(locale),
                      onSelect: () =>
                        change({
                          targetLocales: targetLocales.includes(locale)
                            ? targetLocales.filter((other) => other !== locale)
                            : [...targetLocales, locale],
                        }),
                    })),
                  },
                ]}
              />
            </OptionRow>
            <OptionRow
              label={<FormattedMessage {...messages.size} />}
              help={<FormattedMessage {...messages.sizeHelp} />}
            >
              <OptionSelect
                label={intl.formatMessage(messages.size)}
                value={draft.size}
                options={SAMPLE_SIZES.map((size) => ({
                  value: size,
                  label: intl.formatMessage(messages.sizeOption, { count: Number(size) }),
                }))}
                onValueChange={(size) => change({ size })}
              />
            </OptionRow>
          </>
        ) : null}
      </OptionSection>
      {comparesPrompts ? (
        <>
          <OptionSection title={<FormattedMessage {...messages.sharedModel} />}>
            {modelRow("baseline", intl.formatMessage(messages.model))}
          </OptionSection>
          {(["baseline", "candidate"] as const).map((role) => (
            <PromptFields
              key={role}
              title={intl.formatMessage(
                role === "baseline" ? messages.currentPrompt : messages.newPrompt,
              )}
              draft={draft.prompts[role]}
              onChange={(changes) => changePrompt(role, changes)}
              versions={versions}
              generatedName={versionName(drafted[role])}
            />
          ))}
        </>
      ) : (
        <>
          <OptionSection title={<FormattedMessage {...messages.models} />}>
            {modelRow("baseline", intl.formatMessage(messages.currentModel))}
            {modelRow("candidate", intl.formatMessage(messages.newModel))}
          </OptionSection>
          {promptReaders.length > 0 ? (
            <PromptFields
              title={
                promptReaders.length === 2
                  ? intl.formatMessage(messages.sharedPrompt)
                  : intl.formatMessage(messages.promptOf, {
                      model: findModel(models, promptReaders[0]!)?.name ?? promptReaders[0]!,
                    })
              }
              draft={draft.prompts.baseline}
              onChange={(changes) => changePrompt("baseline", changes)}
              versions={versions}
            />
          ) : null}
        </>
      )}
    </FormDialog>
  );
}
