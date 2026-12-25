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
import { FileTextIcon, UserIcon, type Icon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";
import { Rows } from "@/components/ui/layout/rows";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { HYPERLOCALISE_DOCS_ORIGIN } from "@/packages/workspace/connecting-agents/developer-resource-urls";

import type { OverviewLinkRenderer, OverviewLinks } from "../overview-links";
import type { OverviewSetupStep } from "../overview-mode";
import { overviewStateMessages as messages } from "../overview-state.messages";
import { OverviewActionRow, type OverviewRowAction } from "./action-row";

const FILE_FORMATS_URL = `${HYPERLOCALISE_DOCS_ORIGIN}/platform/file-formats`;

function setupStepContent(
  id: OverviewSetupStep["id"],
  links: OverviewLinks,
  firstProjectId: string | null,
): {
  icon: Icon;
  title: keyof typeof messages;
  detail: keyof typeof messages;
  action: { href: string; label: keyof typeof messages; external?: boolean };
  variant: OverviewRowAction["variant"];
} {
  switch (id) {
    case "project":
      return {
        icon: ProjectsIcon,
        title: "projectStepTitle",
        detail: "projectStepDetail",
        action: { href: links.createProject, label: "projectStepAction" },
        variant: "default",
      };
    case "content":
      return firstProjectId
        ? {
            icon: FileTextIcon,
            title: "contentStepTitle",
            detail: "contentStepDetail",
            action: {
              href: links.files(firstProjectId),
              label: "contentStepAction",
            },
            variant: "default",
          }
        : {
            icon: FileTextIcon,
            title: "contentStepTitle",
            detail: "contentStepDetailLocked",
            action: { href: FILE_FORMATS_URL, label: "contentStepFormats", external: true },
            variant: "link",
          };
    case "teammates":
      return {
        icon: UserIcon,
        title: "teammatesStepTitle",
        detail: "teammatesStepDetail",
        action: { href: links.inviteTeammates, label: "teammatesStepAction" },
        variant: "outline",
      };
    default:
      return assertNever(id);
  }
}

/** The first steps of a new workspace. */
export function OverviewSetupRows({
  links,
  steps,
  firstProjectId,
  renderLink,
}: {
  links: OverviewLinks;
  steps: readonly OverviewSetupStep[];
  firstProjectId: string | null;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  return (
    <Rows tagName="ul" spacing="1u">
      {steps.map((step, index) => {
        const content = setupStepContent(step.id, links, firstProjectId);
        return (
          <OverviewActionRow
            key={step.id}
            icon={content.icon}
            tone="primary"
            statusTone={step.done ? "neutral" : "primary"}
            title={intl.formatMessage(messages[content.title])}
            detail={intl.formatMessage(messages[content.detail])}
            status={
              step.done
                ? intl.formatMessage(messages.stepDone)
                : intl.formatMessage(messages.stepNumber, { number: index + 1 })
            }
            action={
              step.done
                ? null
                : {
                    href: content.action.href,
                    label: intl.formatMessage(messages[content.action.label]),
                    external: content.action.external,
                    variant: content.variant,
                  }
            }
            renderLink={renderLink}
          />
        );
      })}
    </Rows>
  );
}
