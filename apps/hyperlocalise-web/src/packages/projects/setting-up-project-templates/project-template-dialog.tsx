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
"use client";

import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { Fragment, useState, type ReactNode } from "react";
import {
  ArrowsClockwiseIcon,
  FloppyDiskIcon,
  GlobeIcon,
  ListChecksIcon,
  PaperPlaneRightIcon,
  PlusIcon,
  ProhibitIcon,
  UserIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { PretranslationOptions } from "@/packages/projects/setting-editor-behavior/pretranslation-options";
import { MemoryRoleOption } from "@/packages/projects/using-translation-memories/memory-role-option";
import { memoryRoleSelectMessages } from "@/packages/projects/using-translation-memories/memory-role-select.messages";
import {
  DoneIcon,
  GlossariesIcon,
  NeedsReviewIcon,
  QaIcon,
  TeamsIcon,
  TranslationMemoriesIcon,
} from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import {
  OptionCheckbox,
  OptionEntry,
  OptionRow,
  OptionSection,
  OptionSelect,
  OptionText,
} from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Text } from "@/components/ui/typography";
import { COMMON_LOCALES } from "@/lib/i18n/locales";

import { defaultJobTemplateSelectMessages } from "@/packages/projects/editing-projects/default-job-template-select.messages";
import { projectTemplateDialogMessages as messages } from "./project-template-dialog.messages";
import {
  keepGlossariesForSourceLocale,
  memoryRoleOf,
  setTemplateMemoryRole,
  toggleOrderedId,
  toggleTemplateMemory,
  validateProjectTemplateForm,
  type ProjectTemplateFormErrors,
  type ProjectTemplateFormValues,
  type ProjectTemplateGlossaryOption,
} from "./project-template-form";

export type ProjectTemplateResourceOption = {
  id: string;
  name: string;
  /** False for an external, draft or archived memory, which can be neither Working nor Master. */
  canWrite?: boolean;
};

/** An active job template that new projects can preselect. */
export type JobTemplateChoice = { id: string; name: string };

type ProjectTemplateDialogProps = {
  open: boolean;
  mode: "create" | "edit";
  initialValues: ProjectTemplateFormValues;
  teams: readonly ProjectTemplateResourceOption[];
  memories: readonly ProjectTemplateResourceOption[];
  glossaries: readonly ProjectTemplateGlossaryOption[];
  /** The active job templates. */
  jobTemplates?: readonly JobTemplateChoice[];
  isSaving: boolean;
  /** Why the last save didn't work, as the `notice` of `useFailureNotice`. */
  failure?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ProjectTemplateFormValues) => void;
};

/** Makes or changes a project template: its name, then the settings that new projects start with. */
export function ProjectTemplateDialog(props: ProjectTemplateDialogProps) {
  const { open, mode, initialValues } = props;
  // What it opened with stays while it closes.
  const [opened, setOpened] = useState({ open, mode, initialValues, count: 0 });
  if (open !== opened.open) {
    setOpened(open ? { open, mode, initialValues, count: opened.count + 1 } : { ...opened, open });
  }
  return (
    <ProjectTemplateForm
      {...props}
      key={opened.count}
      mode={opened.mode}
      initialValues={opened.initialValues}
    />
  );
}

function ProjectTemplateForm({
  open,
  mode,
  initialValues,
  teams,
  memories,
  glossaries,
  jobTemplates = [],
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: ProjectTemplateDialogProps) {
  const intl = useIntl();
  const [values, setValues] = useState(initialValues);
  // Errors show from the first try to save, and each goes away once it is fixed.
  const [tried, setTried] = useState(false);
  const errors: ProjectTemplateFormErrors = tried ? validateProjectTemplateForm(values, intl) : {};
  const label = (message: Parameters<typeof intl.formatMessage>[0]) => intl.formatMessage(message);

  const update = (patch: Partial<ProjectTemplateFormValues>) =>
    setValues((current) => ({ ...current, ...patch }));

  function changeSourceLocale(sourceLocale: string) {
    update({
      sourceLocale,
      // Nothing is translated into its own locale.
      targetLocales: values.targetLocales.filter(
        (locale) => locale.toLowerCase() !== sourceLocale.toLowerCase(),
      ),
      glossaryIds: keepGlossariesForSourceLocale(values.glossaryIds, glossaries, sourceLocale),
    });
  }

  function handleSubmit() {
    setTried(true);
    if (Object.keys(validateProjectTemplateForm(values, intl)).length === 0) onSubmit(values);
  }

  const canWrite = (id: string) => memories.find((memory) => memory.id === id)?.canWrite !== false;
  const team = teams.find(({ id }) => id === values.teamId);
  const jobTemplate = jobTemplates.find(({ id }) => id === values.defaultJobTemplateId);

  const deliveries = [
    {
      value: "any",
      label: label(messages.deliveryAny),
      icon: <PaperPlaneRightIcon aria-hidden className="size-4" />,
    },
    {
      value: "approved",
      label: label(messages.deliveryApproved),
      icon: <DoneIcon aria-hidden className="size-4 text-success" />,
    },
    {
      value: "one_review",
      label: label(messages.deliveryOneReview),
      icon: <UserIcon aria-hidden className="size-4 text-warning" />,
    },
    {
      value: "two_reviews",
      label: label(messages.deliveryTwoReviews),
      icon: <UsersIcon aria-hidden className="size-4 text-warning" />,
    },
  ] as const;
  const sourceChanges = [
    {
      value: "stay_approved",
      label: label(messages.sourceChangeStayApproved),
      icon: <DoneIcon aria-hidden className="size-4 text-success" />,
    },
    {
      value: "needs_review",
      label: label(messages.sourceChangeNeedsReview),
      icon: <NeedsReviewIcon aria-hidden className="size-4 text-warning" />,
    },
  ] as const;

  // The name and the description are at the top, where their errors show.
  const wrongFields = [
    { error: errors.sourceLocale, field: messages.sourceLocaleLabel },
    { error: errors.targetLocales, field: messages.targetLocalesLabel },
    { error: errors.memoryIds, field: messages.memoriesLabel },
    { error: errors.glossaryIds, field: messages.glossariesLabel },
    { error: errors.projectDescription, field: messages.projectDescriptionLabel },
    { error: errors.translationContext, field: messages.translationContextLabel },
    { error: errors.placeholderPatterns, field: messages.placeholderPatternsLabel },
  ].flatMap(({ error, field }) => (error ? [label(field)] : []));

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isSaving) return;
        onOpenChange(nextOpen);
      }}
      size="2xl"
      title={
        <FormattedMessage {...(mode === "edit" ? messages.editTitle : messages.createTitle)} />
      }
      description={<FormattedMessage {...messages.dialogDescription} />}
      showDescription
      errors={[
        wrongFields.length > 0
          ? intl.formatMessage(messages.checkFields, { fields: intl.formatList(wrongFields) })
          : undefined,
      ]}
      failure={failure}
      note={mode === "edit" ? <FormattedMessage {...messages.editNote} /> : null}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={isSaving}
      onSubmit={handleSubmit}
    >
      <FormDialogName
        label={label(messages.nameLabel)}
        placeholder={label(messages.namePlaceholder)}
        value={values.name}
        disabled={isSaving}
        error={errors.name}
        onValueChange={(name) => update({ name })}
      />
      <FormDialogText
        label={label(messages.descriptionLabel)}
        placeholder={label(messages.descriptionPlaceholder)}
        value={values.description}
        disabled={isSaving}
        error={errors.description}
        onValueChange={(description) => update({ description })}
      />

      <OptionSection title={<FormattedMessage {...messages.startWith} />}>
        <OptionRow
          label={<FormattedMessage {...messages.sourceLocaleLabel} />}
          error={errors.sourceLocale}
        >
          <LocaleMenu
            showCaret
            name={label(messages.sourceLocaleLabel)}
            icon={<GlobeIcon />}
            value={values.sourceLocale}
            locales={COMMON_LOCALES}
            allowOther
            disabled={isSaving}
            onValueChange={changeSourceLocale}
          />
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...messages.targetLocalesLabel} />}
          error={errors.targetLocales}
        >
          <LocalesMenu
            showCaret
            name={label(messages.targetLocalesLabel)}
            placeholder={label(messages.targetLocalesPlaceholder)}
            value={values.targetLocales}
            sourceLocale={values.sourceLocale}
            disabled={isSaving}
            onValueChange={(targetLocales) => update({ targetLocales })}
          />
        </OptionRow>
        <OptionRow label={<FormattedMessage {...messages.teamLabel} />}>
          <PropertyMenu
            showCaret
            name={label(messages.teamLabel)}
            icon={values.teamId ? <TeamsIcon /> : <UserIcon />}
            value={team?.name ?? (values.teamId ? "…" : label(messages.creatorTeam))}
            searchPlaceholder={label(messages.teamSearch)}
            firstNumber={0}
            disabled={isSaving}
            groups={[
              {
                id: "creator",
                options: [
                  {
                    value: "creator",
                    label: label(messages.creatorTeam),
                    icon: <UserIcon />,
                    checked: values.teamId === null,
                    onSelect: () => update({ teamId: null }),
                  },
                ],
              },
              {
                id: "teams",
                options: teams.map(({ id, name }) => ({
                  value: id,
                  label: name,
                  icon: <TeamsIcon />,
                  checked: id === values.teamId,
                  onSelect: () => update({ teamId: id }),
                })),
              },
            ]}
          />
        </OptionRow>
        <OptionRow label={<FormattedMessage {...messages.jobTemplateLabel} />}>
          <PropertyMenu
            showCaret
            name={label(messages.jobTemplateLabel)}
            icon={values.defaultJobTemplateId ? <ListChecksIcon /> : <ProhibitIcon />}
            empty={!jobTemplate}
            value={
              jobTemplate?.name ??
              label(
                values.defaultJobTemplateId
                  ? defaultJobTemplateSelectMessages.unavailable
                  : defaultJobTemplateSelectMessages.none,
              )
            }
            searchPlaceholder={label(messages.jobTemplateSearch)}
            firstNumber={0}
            disabled={isSaving}
            groups={[
              {
                id: "none",
                options: [
                  {
                    value: "none",
                    label: label(defaultJobTemplateSelectMessages.none),
                    icon: <ProhibitIcon />,
                    checked: values.defaultJobTemplateId === null,
                    onSelect: () => update({ defaultJobTemplateId: null }),
                  },
                ],
              },
              {
                id: "templates",
                options: jobTemplates.map(({ id, name }) => ({
                  value: id,
                  label: name,
                  icon: <ListChecksIcon />,
                  checked: id === values.defaultJobTemplateId,
                  onSelect: () => update({ defaultJobTemplateId: id }),
                })),
              },
            ]}
          />
        </OptionRow>
        <ResourceRow
          label={label(messages.memoriesLabel)}
          help={label(messages.memoriesHint)}
          icon={<TranslationMemoriesIcon />}
          add={label(messages.addMemory)}
          search={label(messages.memoriesSearch)}
          none={label(messages.memoriesNone)}
          missing={label(messages.memoryMissing)}
          options={memories}
          selected={values.memoryIds}
          disabled={isSaving}
          error={errors.memoryIds}
          onToggle={(id) => update(toggleTemplateMemory(values, id, canWrite))}
          renderValue={(id, name) => (
            <MemoryRoleOption
              name={name}
              role={memoryRoleOf(values, id).role}
              readOnly={!canWrite(id)}
              disabled={isSaving}
              onRoleChange={(role) =>
                update({ memoryRoles: setTemplateMemoryRole(values.memoryRoles, id, { role }) })
              }
            />
          )}
          renderBelow={(id) => {
            const { role, autoPromote } = memoryRoleOf(values, id);
            return role === "master" ? (
              <OptionCheckbox
                checked={autoPromote}
                disabled={isSaving}
                onCheckedChange={(checked) =>
                  update({
                    memoryRoles: setTemplateMemoryRole(values.memoryRoles, id, {
                      autoPromote: checked,
                    }),
                  })
                }
              >
                <FormattedMessage {...memoryRoleSelectMessages.autoPromote} />
              </OptionCheckbox>
            ) : null;
          }}
        />
        <ResourceRow
          label={label(messages.glossariesLabel)}
          help={intl.formatMessage(messages.glossariesHint, { locale: values.sourceLocale })}
          icon={<GlossariesIcon />}
          renderIcon={({ id, icon }) => (
            <ProjectIconTile icon={resolveProjectIcon(icon, id)} size="xs" />
          )}
          add={label(messages.addGlossary)}
          search={label(messages.glossariesSearch)}
          none={intl.formatMessage(messages.glossariesNone, { locale: values.sourceLocale })}
          missing={label(messages.glossaryMissing)}
          options={glossaries.filter(({ sourceLocale }) => sourceLocale === values.sourceLocale)}
          selected={values.glossaryIds}
          disabled={isSaving}
          error={errors.glossaryIds}
          onToggle={(id) => update({ glossaryIds: toggleOrderedId(values.glossaryIds, id) })}
        />
      </OptionSection>

      <OptionSection title={<FormattedMessage {...messages.forTranslators} />}>
        <OptionRow
          label={<FormattedMessage {...messages.projectDescriptionLabel} />}
          error={errors.projectDescription}
        >
          <OptionText
            label={label(messages.projectDescriptionLabel)}
            placeholder={label(messages.projectDescriptionPlaceholder)}
            value={values.projectDescription}
            invalid={Boolean(errors.projectDescription)}
            disabled={isSaving}
            onValueChange={(projectDescription) => update({ projectDescription })}
          />
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...messages.translationContextLabel} />}
          error={errors.translationContext}
        >
          <OptionText
            label={label(messages.translationContextLabel)}
            placeholder={label(messages.translationContextPlaceholder)}
            value={values.translationContext}
            invalid={Boolean(errors.translationContext)}
            disabled={isSaving}
            onValueChange={(translationContext) => update({ translationContext })}
          />
        </OptionRow>
      </OptionSection>

      <OptionSection title={<FormattedMessage {...messages.inTheEditor} />}>
        {(
          [
            [
              "sourceTextEditable",
              messages.sourceTextEditableLabel,
              messages.sourceTextEditableHint,
            ],
            [
              "sourceReviewRequired",
              messages.sourceReviewRequiredLabel,
              messages.sourceReviewRequiredHint,
            ],
            ["automaticallyGroupIdenticalStrings", messages.groupingLabel, messages.groupingHint],
          ] as const
        ).map(([key, name, hint]) => (
          <OptionRow key={key} label={<FormattedMessage {...name} />}>
            <OptionCheckbox
              checked={values[key]}
              disabled={isSaving}
              onCheckedChange={(checked) => update({ [key]: checked })}
            >
              <FormattedMessage {...hint} />
            </OptionCheckbox>
          </OptionRow>
        ))}
        <OptionRow label={<FormattedMessage {...messages.sourceChangeLabel} />}>
          <OptionSelect
            label={label(messages.sourceChangeLabel)}
            value={values.approvedTranslationsOnSourceChange}
            options={sourceChanges}
            disabled={isSaving}
            onValueChange={(approvedTranslationsOnSourceChange) =>
              update({ approvedTranslationsOnSourceChange })
            }
          />
        </OptionRow>
        <OptionRow
          label={<FormattedMessage {...messages.deliveryLabel} />}
          help={<FormattedMessage {...messages.deliveryHint} />}
        >
          <OptionSelect
            label={label(messages.deliveryLabel)}
            value={values.deliveryRequirement}
            options={deliveries}
            disabled={isSaving}
            onValueChange={(deliveryRequirement) => update({ deliveryRequirement })}
          />
        </OptionRow>
      </OptionSection>

      <OptionSection title={<FormattedMessage {...messages.pretranslation} />}>
        <PretranslationOptions
          value={values.pretranslation}
          disabled={isSaving}
          onChange={(change) => update({ pretranslation: { ...values.pretranslation, ...change } })}
        />
      </OptionSection>

      <OptionSection title={<FormattedMessage {...messages.qualityLegend} />}>
        <QaRow
          values={values}
          disabled={isSaving}
          onReset={() => update({ qaCheckPolicy: null, qaScoringPolicy: null })}
        />
        <OptionRow
          label={<FormattedMessage {...messages.placeholderPatternsLabel} />}
          help={<FormattedMessage {...messages.placeholderPatternsHint} />}
          error={errors.placeholderPatterns}
        >
          <OptionText
            label={label(messages.placeholderPatternsLabel)}
            font="mono"
            dir="ltr"
            spellCheck={false}
            placeholder="%\w+%"
            value={values.placeholderPatterns}
            invalid={Boolean(errors.placeholderPatterns)}
            disabled={isSaving}
            onValueChange={(placeholderPatterns) => update({ placeholderPatterns })}
          />
        </OptionRow>
      </OptionSection>
    </FormDialog>
  );
}

/**
 * QA settings new projects copy. Custom QA checks and scoring come from saving a project as a
 * template (or the API); here they can be reset to the project defaults.
 */
function QaRow({
  values: { qaCheckPolicy, qaScoringPolicy },
  disabled,
  onReset,
}: {
  values: ProjectTemplateFormValues;
  disabled: boolean;
  onReset: () => void;
}) {
  const intl = useIntl();
  const custom = [
    ...(qaCheckPolicy
      ? [
          intl.formatMessage(messages.qaCustomChecks, {
            checks: Object.values(qaCheckPolicy).filter((check) => check?.enabled).length,
          }),
        ]
      : []),
    ...(qaScoringPolicy ? [intl.formatMessage(messages.qaCustomScoring)] : []),
  ];
  return (
    <OptionRow
      label={<FormattedMessage {...messages.qaPolicyLabel} />}
      help={custom.length === 0 ? <FormattedMessage {...messages.qaDefaultHelp} /> : null}
    >
      <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u" paddingX="1u">
        <QaIcon aria-hidden className="size-3.5 shrink-0" />
        <Text size="small">
          {custom.length > 0
            ? intl.formatList(custom, { type: "unit" })
            : intl.formatMessage(messages.qaDefault)}
        </Text>
        {custom.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="compact"
            disabled={disabled}
            onClick={onReset}
          >
            <ArrowsClockwiseIcon data-icon="inline-start" />
            <FormattedMessage {...messages.qaPolicyUseDefaults} />
          </Button>
        ) : null}
      </Box>
    </OptionRow>
  );
}

/** Memories or glossaries, in the order in which new projects use them. */
function ResourceRow<Option extends ProjectTemplateResourceOption>({
  label,
  help,
  icon,
  renderIcon,
  add,
  search,
  none,
  missing,
  options,
  selected,
  disabled,
  error,
  onToggle,
  renderValue,
  renderBelow,
}: {
  label: string;
  /** Shown while nothing is chosen. */
  help: string;
  icon: ReactNode;
  /** An option's own icon, in place of `icon`. */
  renderIcon?: (option: Option) => ReactNode;
  add: string;
  search: string;
  /** Says that there is nothing to add. */
  none: string;
  /** In place of the name of one that is not in `options`. */
  missing: string;
  options: readonly Option[];
  selected: readonly string[];
  disabled: boolean;
  error?: string;
  onToggle: (id: string) => void;
  /** A value of its own, such as a memory's role. */
  renderValue?: (id: string, name: string) => ReactNode;
  renderBelow?: (id: string) => ReactNode;
}) {
  const intl = useIntl();
  return (
    <OptionRow
      label={label}
      help={
        selected.length === 0
          ? help
          : selected.length > 1
            ? intl.formatMessage(messages.usedInOrder)
            : null
      }
      error={error}
    >
      <Box width="full" display="grid">
        {selected.map((id) => {
          const known = options.find((option) => option.id === id);
          const name = known?.name ?? missing;
          return (
            <Fragment key={id}>
              <OptionEntry
                icon={known && renderIcon ? renderIcon(known) : icon}
                name={name}
                muted={!known}
                removeLabel={intl.formatMessage(messages.removeResource, { name })}
                disabled={disabled}
                onRemove={() => onToggle(id)}
              >
                {known ? renderValue?.(id, name) : null}
              </OptionEntry>
              {known ? <Box paddingStart="3u">{renderBelow?.(id)}</Box> : null}
            </Fragment>
          );
        })}
        <Box display="flex">
          <PropertyMenu
            multiple
            name={label}
            value={add}
            icon={<PlusIcon />}
            empty
            searchPlaceholder={search}
            emptyMessage={none}
            disabled={disabled}
            groups={[
              {
                id: "resources",
                options: options.map((option) => ({
                  value: option.id,
                  label: option.name,
                  icon: renderIcon ? renderIcon(option) : icon,
                  checked: selected.includes(option.id),
                  onSelect: () => onToggle(option.id),
                })),
              },
            ]}
          />
        </Box>
      </Box>
    </OptionRow>
  );
}
