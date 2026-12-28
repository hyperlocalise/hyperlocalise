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
import { Fragment, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { useAction } from "@/hooks/use-action";
import { providerDialogMessages } from "@/packages/ai/choosing-models/provider-dialog.messages";

import { defaultModelsMessages as messages } from "./default-models.messages";

/** Something a model is used for, such as translation. */
export type ModelTask<Id extends string> = { id: Id; label: string; description: string };

/** The model each task uses, unless a job has its own. */
export function DefaultModels<Id extends string, Choice>({
  tasks,
  onChange,
  renderPicker,
}: {
  tasks: readonly ModelTask<Id>[];
  /** Done once the choice is saved. */
  onChange: (task: Id, choice: Choice) => Promise<unknown>;
  /** The picker of one task, which offers the models the workspace can use. */
  renderPicker: (
    task: ModelTask<Id>,
    picker: { isSaving: boolean; onChange: (choice: Choice) => void },
  ) => ReactNode;
}) {
  const { formatMessage: t } = useIntl();
  const done = useDoneMark();
  const failure = useFailureNotice();
  const [failedTask, setFailedTask] = useState<Id | null>(null);
  const save = useAction({
    onStart: failure.clear,
    run: ({ task, choice }: { task: Id; choice: Choice }) => onChange(task, choice),
    onDone: (_result, { task }) => done.show(t(doneMarkMessages.saved), task),
    onFail: ({ task }) => {
      setFailedTask(task);
      failure.show(t(messages.saveFailed), t(messages.saveFailedFix));
    },
  });

  return (
    <SettingsSection title={t(providerDialogMessages.preferences)}>
      {tasks.map((task) => (
        <Fragment key={task.id}>
          <SettingsItem
            label={task.label}
            done={done.markAt(task.id)}
            description={task.description}
            className="max-sm:flex-col max-sm:items-stretch max-sm:gap-3"
          >
            {renderPicker(task, {
              isSaving: save.isPending,
              onChange: (choice) => save.start({ task: task.id, choice }),
            })}
          </SettingsItem>
          {failedTask === task.id && failure.notice ? (
            <Box paddingBottom="2u">{failure.notice}</Box>
          ) : null}
        </Fragment>
      ))}
    </SettingsSection>
  );
}
