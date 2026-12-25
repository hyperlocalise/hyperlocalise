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
import type { ComponentProps } from "react";
import { StackIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { useAction } from "@/hooks/use-action";
import { DefaultJobTemplateSelect } from "@/packages/projects/editing-projects/default-job-template-select";

import { projectDefaultJobTemplateSettingsMessages as messages } from "./default-job-template-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

/** Picks the job template that new jobs of a project start from; each change saves right away. */
export function DefaultJobTemplateSettings({
  defaultJobTemplateId,
  options,
  isLoading,
  loadError,
  onSave,
}: {
  defaultJobTemplateId: string | null;
  options: ComponentProps<typeof DefaultJobTemplateSelect>["options"];
  isLoading: boolean;
  loadError: string | undefined;
  /** Is over once the project shows the new template. */
  onSave: (jobTemplateId: string | null) => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const save = useAction({
    onStart: failure.clear,
    run: onSave,
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved)),
    onFail: (_jobTemplateId, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const value = save.isPending ? (save.input ?? null) : defaultJobTemplateId;

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <ProjectSettingsSectionHeading
        icon={StackIcon}
        tone="spruce"
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
      />
      <DefaultJobTemplateSelect
        value={value}
        done={done.markAt()}
        options={options}
        disabled={save.isPending || isLoading}
        error={loadError}
        onChange={(next) => {
          if (next !== defaultJobTemplateId) {
            save.start(next);
          }
        }}
      />
      {failure.notice}
    </Box>
  );
}
