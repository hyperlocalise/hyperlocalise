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
import { useState } from "react";
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useAction } from "@/hooks/use-action";
import { useEditedValue } from "@/hooks/use-edited-value";
import {
  projectFormHasErrors,
  projectLocalesEqual,
  projectLocalesProblems,
  type ProjectFormErrors,
  type ProjectLocales,
} from "@/packages/projects/editing-projects/project-form";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";
import { removedTargetLocales } from "./project-target-locale-removal";

type LocaleField = keyof ProjectLocales;

/**
 * The languages of a project as `LocalesSettings` changes them. They save at once: the source when
 * it is chosen, the targets when their list closes. It asks before a save that removes some, and
 * waits while a project without languages has only one of the two.
 */
export function useLocalesSetting({
  saved,
  onSave,
}: {
  saved: ProjectLocales;
  /** Resolves once the page has the new languages. */
  onSave: (locales: ProjectLocales) => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const edited = useEditedValue(saved, projectLocalesEqual);
  const [errors, setErrors] = useState<Pick<ProjectFormErrors, LocaleField>>({});
  const [asking, setAsking] = useState<{ removed: string[]; place: LocaleField } | null>(null);

  const saving = useAction({
    onStart: failure.clear,
    run: ({ locales }: { locales: ProjectLocales; place: LocaleField }) => onSave(locales),
    onDone: (_result, { locales, place }) => {
      edited.store(locales);
      done.show(intl.formatMessage(doneMarkMessages.saved), place);
    },
    onFail: (input, error) => {
      // The controls show what is saved, and Try again keeps the choice.
      edited.putBack();
      failure.show(intl.formatMessage(messages.saveFailed), error, {
        label: intl.formatMessage(messages.tryAgain),
        onClick: () => start(input.locales, input.place),
      });
    },
  });

  function start(locales: ProjectLocales, place: LocaleField) {
    edited.change(locales);
    saving.start({ locales, place });
  }

  function finish(locales: ProjectLocales, place: LocaleField) {
    if (projectLocalesEqual(locales, edited.saved)) {
      edited.putBack();
      setErrors({});
      return;
    }
    const problems = projectLocalesProblems(locales, intl);
    setErrors(problems);
    if (projectFormHasErrors(problems)) return;

    const removed = removedTargetLocales(edited.saved.targetLocales, locales.targetLocales);
    if (removed.length > 0) setAsking({ removed, place });
    else start(locales, place);
  }

  return {
    ...edited.value,
    isDirty: edited.isDirty,
    isSaving: saving.isPending,
    errors,
    failure: failure.notice,
    /** "Saved" beside the one that changed. */
    doneAt: (place: LocaleField) => done.markAt(place),
    changeSource: (sourceLocale: string) => {
      // Nothing is translated into its own locale.
      const targetLocales = edited.value.targetLocales.filter(
        (locale) => locale.toLowerCase() !== sourceLocale.toLowerCase(),
      );
      const locales = { sourceLocale, targetLocales };
      edited.change(locales);
      finish(locales, "sourceLocale");
    },
    changeTargets: (targetLocales: string[]) =>
      edited.change({ ...edited.value, targetLocales: targetLocales.toSorted() }),
    /** People are done choosing targets. */
    finishTargets: () => finish(edited.value, "targetLocales"),
    /** Languages that wait for an answer before they are removed. */
    removed: asking?.removed ?? [],
    cancelRemoval: () => {
      setAsking(null);
      edited.putBack();
    },
    confirmRemoval: () => {
      if (!asking) return;
      setAsking(null);
      start(edited.value, asking.place);
    },
  };
}

export type LocalesSettingState = ReturnType<typeof useLocalesSetting>;
