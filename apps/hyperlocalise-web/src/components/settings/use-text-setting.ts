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

/**
 * What is typed into a `TextSetting`, and whether it is right and saved. Call it in the page, not
 * in a section that comes and goes, so that the text outlives it. `isDirty` is for the page's
 * leave guard.
 */
export function useTextSetting({
  saved,
  format = (value) => value,
  clean = (value) => value.trim(),
  check = () => null,
  onSave,
  failed,
  refusal = () => null,
}: {
  saved: string;
  /** How the text looks while people type it, such as capitals for a code. */
  format?: (value: string) => string;
  /** Gives the text as it is saved. Without spaces around it when left out. */
  clean?: (value: string) => string;
  /** Says what to enter instead, or null when the text is right. */
  check?: (value: string) => string | null;
  /** Resolves once the page has the new value. */
  onSave: (value: string) => Promise<unknown>;
  /** What didn't work when a save fails, such as "Couldn't save the project settings". */
  failed: string;
  /** Says what to enter instead when the server refused the text itself, or null. */
  refusal?: (error: unknown) => string | null;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const edited = useEditedValue(saved, (left, right) => clean(left) === clean(right));
  const [error, setError] = useState<string | null>(null);

  const saving = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: (_result, value) => {
      edited.store(value);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onFail: (_value, cause) => {
      const refused = refusal(cause);
      if (refused) setError(refused);
      else failure.show(failed, cause);
    },
  });

  return {
    value: edited.value,
    isDirty: edited.isDirty,
    isSaving: saving.isPending,
    error,
    /** Why the last save failed, when that isn't about the text. */
    failure: failure.notice,
    /** "Saved", for two seconds. */
    done: done.markAt(),
    change: (typed: string) => {
      const value = format(typed);
      edited.change(value);
      // A message goes as soon as the text is right, and none comes while people still type.
      if (error) setError(check(clean(value)));
    },
    /** People left the field. An empty one is not wrong yet: they may still come back to it. */
    leave: () => {
      const value = clean(edited.value);
      if (edited.isDirty && value) setError(check(value));
    },
    cancel: () => {
      edited.putBack();
      setError(null);
      failure.clear();
    },
    /** Says whether the text is right, and so on its way. */
    save: () => {
      if (saving.isPending) return true;
      const value = clean(edited.value);
      const problem = edited.isDirty ? check(value) : null;
      setError(problem);
      if (problem) return false;
      if (edited.isDirty) saving.start(value);
      else edited.putBack();
      return true;
    },
  };
}

export type TextSettingState = ReturnType<typeof useTextSetting>;
