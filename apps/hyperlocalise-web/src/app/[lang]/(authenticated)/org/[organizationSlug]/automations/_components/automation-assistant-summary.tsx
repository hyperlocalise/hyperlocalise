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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { AssistantSummary } from "@/packages/automations/asking-the-assistant/assistant-summary";

import { useAutomationAssistant } from "./automation-assistant-provider";
import { AUTOMATION_ASSISTANT_INTEGRATION_LABELS } from "./automation-assistant-words";

/** What the assistant did to this page's form. Renders nothing where the assistant is not offered. */
export function AutomationAssistantSummary({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const assistant = useAutomationAssistant();
  if (!assistant) {
    return null;
  }
  return (
    <AssistantSummary
      mode={assistant.mode}
      working={assistant.working}
      callCount={assistant.appliedCallCount}
      changeCount={assistant.appliedChangeCount}
      nextSteps={assistant.steps.map((step) =>
        step.kind === "connect"
          ? {
              kind: "connect",
              integration: intl.formatMessage(
                AUTOMATION_ASSISTANT_INTEGRATION_LABELS[step.integration],
              ),
            }
          : step,
      )}
      renderIntegrationsLink={(words) => (
        // oxlint-disable-next-line hyperlocalise/own-pages-same-tab -- The automation is not saved yet.
        <OrgNavLink
          href={`/org/${organizationSlug}/integrations`}
          target="_blank"
          className="underline"
        >
          {words}
        </OrgNavLink>
      )}
    />
  );
}
