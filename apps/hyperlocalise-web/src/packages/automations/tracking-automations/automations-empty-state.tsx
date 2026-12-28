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
import { CheckIcon, ListChecksIcon } from "@phosphor-icons/react";
import { AutomationsIcon, IntegrationsIcon } from "@/components/ui/app-icons";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";

import {
  FirstRun,
  FirstRunLine,
  FirstRunMark,
  FirstRunRows,
  FirstRunSheet,
} from "@/components/ui/first-run";
import { automationsEmptyStateMessages as messages } from "./automations-empty-state.messages";

const AUTOMATION_SKETCH = [
  { trigger: "w-12", work: "w-20" },
  { trigger: "w-16", work: "w-16" },
  { trigger: "w-10", work: "w-24" },
  { trigger: "w-14", work: "w-16" },
] as const;

/** Decorative sketch: something happens, and the unicorn does the work for it. */
function AutomationPreview() {
  return (
    <FirstRunSheet>
      <FirstRunRows
        rows={AUTOMATION_SKETCH}
        renderRow={({ trigger, work }, delay) => (
          <>
            <AutomationsIcon weight="fill" className="size-3.5 shrink-0 text-muted-foreground" />
            <FirstRunLine width={trigger} />
            <FirstRunLine width={work} delay={delay} />
            <FirstRunMark delay={delay}>
              <CheckIcon weight="bold" className="size-3.5 text-foreground" />
            </FirstRunMark>
          </>
        )}
      />
    </FirstRunSheet>
  );
}

export function AutomationsEmptyState({
  assistantPrompt,
  browseLink,
}: {
  /** The box to describe a first automation, where the assistant is available. */
  assistantPrompt?: ReactNode;
  browseLink: ReactNode;
}) {
  return (
    <FirstRun
      title={<FormattedMessage {...messages.emptyTitle} />}
      description={<FormattedMessage {...messages.emptyDescription} />}
      preview={<AutomationPreview />}
      features={[
        {
          icon: AutomationsIcon,
          title: <FormattedMessage {...messages.conceptWhen} />,
          description: <FormattedMessage {...messages.conceptWhenExample} />,
        },
        {
          icon: ListChecksIcon,
          title: <FormattedMessage {...messages.conceptDo} />,
          description: <FormattedMessage {...messages.conceptDoExample} />,
        },
        {
          icon: IntegrationsIcon,
          title: <FormattedMessage {...messages.conceptUsing} />,
          description: <FormattedMessage {...messages.conceptUsingExample} />,
        },
      ]}
      action={assistantPrompt ? <Box width="full">{assistantPrompt}</Box> : null}
      secondaryAction={browseLink}
    />
  );
}
