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
import type { ReactNode } from "react";
import {
  CaretDownIcon,
  CheckIcon,
  ClockIcon,
  GitBranchIcon,
  GitCommitIcon,
  GithubLogoIcon,
  GitPullRequestIcon,
  GoogleDriveLogoIcon,
  HandTapIcon,
  UploadSimpleIcon,
  WebhooksLogoIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { ChatIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuHint,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { UnsavedMark } from "@/components/ui/unsaved-mark";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import {
  AUTOMATION_ICON_GLYPH_TONES,
  AutomationIconTile,
} from "@/packages/automations/tracking-automations/automation-icon-tile";

import { choosingTriggersMessages as messages } from "./choosing-triggers.messages";

/** What can start an automation. */
export type AutomationTriggerId =
  | "manual"
  | "scheduled"
  | "github_push"
  | "github_pull_request"
  | "github_push_or_pull_request"
  | "contentful"
  | "source_upload"
  | "google_drive"
  | "web_chat";

type TriggerOption = {
  id: AutomationTriggerId;
  group?: "github";
  icon: Icon;
  label: MessageDescriptor;
};

const TRIGGER_OPTIONS: TriggerOption[] = [
  {
    id: "manual",
    icon: HandTapIcon,
    label: messages.manual,
  },
  {
    id: "scheduled",
    icon: ClockIcon,
    label: messages.scheduled,
  },
  {
    id: "github_push",
    group: "github",
    icon: GitCommitIcon,
    label: messages.githubPush,
  },
  {
    id: "github_pull_request",
    group: "github",
    icon: GitPullRequestIcon,
    label: messages.githubPullRequest,
  },
  {
    id: "github_push_or_pull_request",
    group: "github",
    icon: GitBranchIcon,
    label: messages.githubPushOrPullRequest,
  },
  {
    id: "contentful",
    icon: WebhooksLogoIcon,
    label: messages.contentful,
  },
  {
    id: "source_upload",
    icon: UploadSimpleIcon,
    label: messages.sourceUpload,
  },
  {
    id: "google_drive",
    icon: GoogleDriveLogoIcon,
    label: messages.googleDrive,
  },
  {
    id: "web_chat",
    icon: ChatIcon,
    label: messages.webChat,
  },
];

const TRIGGER_MENU_ICON_CLASS = cn("size-4", AUTOMATION_ICON_GLYPH_TONES.trigger);

function TriggerMenuItem({
  option,
  selected,
  unavailable,
  onSelect,
}: {
  option: TriggerOption;
  selected: boolean;
  unavailable: boolean;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem disabled={unavailable && !selected} onClick={onSelect}>
      <option.icon className={TRIGGER_MENU_ICON_CLASS} />
      <FormattedMessage {...option.label} />
      {selected ? (
        <CheckIcon className="ms-auto" />
      ) : unavailable ? (
        <DropdownMenuHint>
          <FormattedMessage {...messages.connectFirstShortcut} />
        </DropdownMenuHint>
      ) : null}
    </DropdownMenuItem>
  );
}

/** Options that share a `group` sit together in one submenu. */
const TRIGGER_GROUPS: Record<
  NonNullable<TriggerOption["group"]>,
  { icon: Icon; label: MessageDescriptor }
> = {
  github: { icon: GithubLogoIcon, label: messages.githubGroup },
};

function TriggerMenu({
  disabled,
  selected,
  unavailable,
  onSelect,
}: {
  disabled?: boolean;
  selected: TriggerOption;
  unavailable: readonly AutomationTriggerId[];
  onSelect: (trigger: AutomationTriggerId) => void;
}) {
  function renderItem(option: TriggerOption) {
    return (
      <TriggerMenuItem
        key={option.id}
        option={option}
        selected={option === selected}
        unavailable={unavailable.includes(option.id)}
        onSelect={() => {
          // Choosing the current trigger again leaves its fields as they are.
          if (option !== selected) {
            onSelect(option.id);
          }
        }}
      />
    );
  }

  const entries: ReactNode[] = [];
  const renderedGroups = new Set<string>();
  for (const option of TRIGGER_OPTIONS) {
    if (option.group === undefined) {
      entries.push(renderItem(option));
      continue;
    }
    if (renderedGroups.has(option.group)) {
      continue;
    }
    renderedGroups.add(option.group);
    const group = TRIGGER_GROUPS[option.group];
    const options = TRIGGER_OPTIONS.filter((candidate) => candidate.group === option.group);
    entries.push(
      <DropdownMenuSub key={option.group}>
        <DropdownMenuSubTrigger>
          <group.icon className={TRIGGER_MENU_ICON_CLASS} />
          <Box tagName="span" flexSize="grow">
            <FormattedMessage {...group.label} />
          </Box>
          {options.includes(selected) ? <CheckIcon /> : null}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent width="lg">{options.map(renderItem)}</DropdownMenuSubContent>
      </DropdownMenuSub>,
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="field"

            size="sm"
            width="shrink"
          />
        }
      >
        <Text tagName="span" lineClamp={1} size="inherit">
          <FormattedMessage {...selected.label} />
        </Text>
        <CaretDownIcon className="shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent width="md" align="start" sideOffset={4}>
        {entries}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What starts an automation: the trigger, then its own settings on the same line and below it. */
export function AutomationTrigger({
  trigger,
  unavailable = [],
  fields,
  details,
  cost,
  error,
  disabled,
  unsaved = false,
  onSelect,
}: {
  trigger: AutomationTriggerId;
  /** Triggers whose service must be connected first. */
  unavailable?: readonly AutomationTriggerId[];
  /** Controls that follow the trigger's name on the same line, read as prose. */
  fields?: ReactNode;
  /** Rows under the trigger line, connected to it. */
  details?: ReactNode;
  /** What running it costs, last in the panel. */
  cost?: ReactNode;
  error?: string;
  disabled?: boolean;
  /** Says "Not saved" beside the title. */
  unsaved?: boolean;
  /** Not called for the trigger that is already chosen. */
  onSelect: (trigger: AutomationTriggerId) => void;
}) {
  const selected = TRIGGER_OPTIONS.find((option) => option.id === trigger) ?? TRIGGER_OPTIONS[0]!;

  return (
    <Rows tagName="section" spacing="1u">
      <Row spacing="1u" alignY="center" constrainChildren={false}>
        <Box paddingX="1u">
          <Title tagName="h2" typographyRole="label-title" tone="subtle">
            <FormattedMessage {...messages.triggerSection} />
          </Title>
        </Box>
        {unsaved ? <UnsavedMark /> : null}
      </Row>
      <Box
        display="flex"
        flexDirection="column"
        spacing="1.5u"
        borderRadius="panel"
        border="standard"
        background="muted"
        paddingX="1.5u"
        paddingY="1.5u"
      >
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <AutomationIconTile tone="trigger">
            <selected.icon className="size-4" />
          </AutomationIconTile>
          <TriggerMenu
            disabled={disabled}
            selected={selected}
            unavailable={unavailable}
            onSelect={onSelect}
          />
          {fields}
        </Row>
        {details}
        {cost}
      </Box>
      <FieldError size="xsmall">{error}</FieldError>
    </Rows>
  );
}
