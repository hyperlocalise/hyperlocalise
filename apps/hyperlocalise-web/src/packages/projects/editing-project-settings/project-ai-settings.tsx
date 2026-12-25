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
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useAction } from "@/hooks/use-action";
import { AiSwitch } from "@/packages/ai/switching-ai/ai-switch";
import { aiSwitchMessages as messages } from "@/packages/ai/switching-ai/ai-switch.messages";

import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

/** The project's own AI switch, as a section of its settings. */
export function ProjectAiSettings({
  ai,
  isError,
  canManage,
  onChange,
}: {
  /** Undefined until loaded. `offAbove` is the wider switch that has AI off, if one has. */
  ai: { isOff: boolean; offAbove: "workspace" | "team" | null } | undefined;
  isError: boolean;
  canManage: boolean;
  onChange: (aiDisabled: boolean) => Promise<unknown>;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const failure = useFailureNotice();
  const update = useAction({
    onStart: failure.clear,
    run: onChange,
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved)),
    onFail: (_aiDisabled, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      paddingX="2u"
      paddingTop="2u"
    >
      <ProjectSettingsSectionHeading
        icon={UnicornIcon}
        tone="beam"
        title={intl.formatMessage(messages.sectionTitle)}
      />
      {ai ? (
        <AiSwitch
          scope="project"
          aiDisabled={ai.isOff}
          offAbove={ai.offAbove}
          canChange={canManage}
          isSaving={update.isPending}
          done={done.markAt()}
          failure={failure.notice}
          onChange={(aiDisabled) => update.start(aiDisabled)}
        />
      ) : isError ? (
        <Text size="small" tone="critical">
          {intl.formatMessage(messages.loadFailed)}
        </Text>
      ) : (
        <Spinner />
      )}
    </Box>
  );
}
