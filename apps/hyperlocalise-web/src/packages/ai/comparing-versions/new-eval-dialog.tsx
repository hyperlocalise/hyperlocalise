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
import type { ModelGroup } from "@/packages/ai/choosing-models/model-picker";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import type { EvalTestSet, EvalVersion, NewEval } from "./eval";
import { newEvalDialogMessages as messages } from "./new-eval-dialog.messages";
import {
  emptyVersion,
  expectedCalls,
  findModel,
  isSameVersion,
  newEvalFrom,
  SAMPLE_SIZES,
  versionProblems,
  type EvalDraft,
  type VersionDraft,
} from "./new-eval-draft";
import { VersionFields } from "./setting-up-versions/version-fields";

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
  /** The keys of the models that the two versions start with. */
  startModels: { baseline: string; candidate: string };
  /** The name of a language in the app's language. */
  languageName: (locale: string) => string;
  /** Creates what is new and starts the eval. */
  onStart: (newEval: NewEval) => Promise<void>;
};

const NEW = "new";

/** Picks the strings and the two versions of an eval. */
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
  models,
  startModels,
  languageName,
  onStart,
}: NewEvalDialogProps) {
  const intl = useIntl();
  const [draft, setDraft] = useState<EvalDraft>(() => ({
    projectId: null,
    testSetId: null,
    targetLocale: null,
    size: "300",
    baseline: emptyVersion(startModels.baseline),
    candidate: emptyVersion(startModels.candidate),
  }));
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  const [failureReason, setFailureReason] = useState<string | null>(null);
  const change = (changes: Partial<EvalDraft>) => setDraft((now) => ({ ...now, ...changes }));

  const project = projects?.find(({ id }) => id === draft.projectId);
  const projectTestSets = testSets.filter(({ projectId }) => projectId === draft.projectId);
  /** A version is named after what sets it apart. */
  const versionName = (version: VersionDraft) => {
    const exampleCount = Number(version.exampleCount);
    const parts = [
      findModel(models, version.model)?.name ?? version.model,
      exampleCount > 0 && intl.formatMessage(messages.nameExamples, { count: exampleCount }),
      version.hasOwnPrompt && intl.formatMessage(messages.nameOwnPrompt),
      version.instructions.trim() && intl.formatMessage(messages.nameInstructions),
    ];
    return intl.formatList(
      parts.filter((part): part is string => Boolean(part)),
      { type: "unit" },
    );
  };

  const newEval = newEvalFrom(draft, {
    testSet: intl.formatMessage(messages.testSetName, {
      project: project?.name ?? "",
      language: languageName(draft.targetLocale ?? "en"),
      date: intl.formatDate(new Date(), { dateStyle: "medium" }),
    }),
    version: versionName,
  });
  const sameVersion = isSameVersion(draft.baseline, draft.candidate);

  async function submit() {
    setSubmitted(true);
    const hasProblems =
      sameVersion ||
      versionProblems(draft.baseline).size > 0 ||
      versionProblems(draft.candidate).size > 0;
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
      errors={[submitted && sameVersion ? intl.formatMessage(messages.sameVersion) : undefined]}
      failure={
        failureReason !== null ? (
          <FailureNotice title={intl.formatMessage(messages.startFailed)} reason={failureReason} />
        ) : null
      }
      note={
        <FormattedMessage {...messages.calls} values={{ count: expectedCalls(draft, testSets) }} />
      }
    >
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
                      targetLocale:
                        option.targetLocales.length === 1 ? option.targetLocales[0]! : null,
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
              label={<FormattedMessage {...messages.language} />}
              error={
                submitted && !draft.targetLocale ? (
                  <FormattedMessage {...messages.chooseLanguage} />
                ) : undefined
              }
            >
              <PropertyMenu
                name={intl.formatMessage(messages.language)}
                value={
                  draft.targetLocale
                    ? languageName(draft.targetLocale)
                    : intl.formatMessage(messages.chooseLanguage)
                }
                icon={draft.targetLocale ? <LanguageFlag locale={draft.targetLocale} /> : undefined}
                empty={!draft.targetLocale}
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
                      checked: locale === draft.targetLocale,
                      onSelect: () => change({ targetLocale: locale }),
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
      {(["baseline", "candidate"] as const).map((role) => (
        <VersionFields
          key={role}
          title={intl.formatMessage(messages[role])}
          draft={draft[role]}
          onChange={(changes) =>
            setDraft((now) => ({ ...now, [role]: { ...now[role], ...changes } }))
          }
          versions={versions}
          models={models}
          generatedName={versionName(draft[role])}
          showProblems={submitted}
        />
      ))}
    </FormDialog>
  );
}
