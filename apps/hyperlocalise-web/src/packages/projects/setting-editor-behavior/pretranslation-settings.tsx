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
import { SettingsSection } from "@/components/settings/settings-section";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import type { PretranslationPolicy } from "@/lib/projects/pretranslation-policy";

import { projectContentEditorBehaviorMessages } from "./editor-behavior-settings.messages";
import { PretranslationFields } from "./pretranslation-fields";
import { projectPretranslationMessages as messages } from "./pretranslation-settings.messages";

/** How a project's jobs fill strings before people translate. Each setting saves by itself. */
export function PretranslationSettings({
  policy,
  isLoading,
  isError,
  canManage,
  onChange,
}: {
  policy: PretranslationPolicy | undefined;
  isLoading: boolean;
  /** `EditorBehaviorSettings` above it says so, since both load together. */
  isError: boolean;
  /** `EditorBehaviorSettings` says who may, too. */
  canManage: boolean;
  onChange: (change: Partial<PretranslationPolicy>) => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const update = useAction({
    onStart: failure.clear,
    run: onChange,
    onDone: (_result, change) =>
      done.show(intl.formatMessage(doneMarkMessages.saved), Object.keys(change)[0]),
    onFail: (_change, error) =>
      failure.show(intl.formatMessage(projectContentEditorBehaviorMessages.updateError), error),
  });

  return (
    <SettingsSection
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
    >
      {isLoading || !policy ? (
        isError ? null : (
          <LoadingRows rows={3} value flush />
        )
      ) : (
        <ViewOnlyFields when={!canManage}>
          <PretranslationFields
            idPrefix="project-pretranslation"
            value={policy}
            markAt={done.markAt}
            disabled={update.isPending}
            onChange={(change) => update.start(change)}
          />
        </ViewOnlyFields>
      )}
      {failure.notice}
    </SettingsSection>
  );
}
