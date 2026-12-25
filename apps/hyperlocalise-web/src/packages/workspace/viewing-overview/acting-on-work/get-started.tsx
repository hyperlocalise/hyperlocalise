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
import { isValidElement, useId, type ReactElement, type ReactNode } from "react";
import type { Icon } from "@phosphor-icons/react";
import { XIcon } from "@phosphor-icons/react/ssr";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import {
  DoneIcon,
  GlossariesIcon,
  JobsIcon,
  MembersIcon,
  ProjectFilesIcon,
  ProjectsIcon,
  SyncIcon,
  TranslationMemoriesIcon,
} from "@/components/ui/app-icons";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconTile } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Meter } from "@/components/ui/meter";
import { Text, Title } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { HYPERLOCALISE_DOCS_ORIGIN } from "@/packages/workspace/connecting-agents/developer-resource-urls";

import { OverviewSectionLabel } from "../listing-work/section";
import type { OverviewLinkRenderer, OverviewLinks } from "../overview-links";
import type { GetStartedStepId, OverviewGetStarted } from "../overview-mode";
import { overviewStateMessages as messages } from "../overview-state.messages";

const FILE_FORMATS_URL = `${HYPERLOCALISE_DOCS_ORIGIN}/platform/file-formats`;

type StepAction =
  | { kind: "link"; href: string; label: string }
  /** Another site, in a new tab. It never does the step, so it is never the main button. */
  | { kind: "docs"; href: string; label: string }
  | { kind: "import"; label: string };

type StepContent = {
  icon: Icon;
  title: string;
  detail: string;
  /** What there is now, once the step is done. */
  result?: string | null;
  /** Null while an earlier step has to come first. */
  action: StepAction | null;
};

function stepContent(
  id: GetStartedStepId,
  { firstProjectId, fileCount }: OverviewGetStarted,
  projectName: string | null,
  links: OverviewLinks,
  intl: IntlShape,
): StepContent {
  switch (id) {
    case "project":
      return {
        icon: ProjectsIcon,
        title: intl.formatMessage(messages.projectStepTitle),
        detail: intl.formatMessage(messages.projectStepDetail),
        result: projectName,
        action: {
          kind: "link",
          href: links.createProject,
          label: intl.formatMessage(messages.projectStepAction),
        },
      };
    case "content":
      return {
        icon: ProjectFilesIcon,
        title: intl.formatMessage(messages.contentStepTitle),
        detail: intl.formatMessage(
          firstProjectId ? messages.contentStepDetail : messages.contentStepDetailLocked,
        ),
        result:
          fileCount > 0
            ? intl.formatMessage(messages.contentStepFiles, { count: fileCount })
            : null,
        action: firstProjectId
          ? {
              kind: "link",
              href: links.files(firstProjectId),
              label: intl.formatMessage(messages.contentStepAction),
            }
          : {
              kind: "docs",
              href: FILE_FORMATS_URL,
              label: intl.formatMessage(messages.contentStepFormats),
            },
      };
    case "languageAssets":
      return {
        icon: TranslationMemoriesIcon,
        title: intl.formatMessage(messages.languageAssetsStepTitle),
        detail: intl.formatMessage(messages.languageAssetsStepDetail),
        action: { kind: "import", label: intl.formatMessage(messages.languageAssetsStepAction) },
      };
    case "job":
      return {
        icon: JobsIcon,
        title: intl.formatMessage(messages.jobStepTitle),
        detail: intl.formatMessage(messages.jobStepDetail),
        action: firstProjectId
          ? {
              kind: "link",
              href: links.newJob(firstProjectId),
              label: intl.formatMessage(messages.jobStepAction),
            }
          : null,
      };
    case "teammates":
      return {
        icon: MembersIcon,
        title: intl.formatMessage(messages.teammatesStepTitle),
        detail: intl.formatMessage(messages.teammatesStepDetail),
        action: {
          kind: "link",
          href: links.inviteTeammates,
          label: intl.formatMessage(messages.teammatesStepAction),
        },
      };
    case "delivery":
      return {
        icon: SyncIcon,
        title: intl.formatMessage(messages.deliveryStepTitle),
        detail: intl.formatMessage(messages.deliveryStepDetail),
        action: firstProjectId
          ? {
              kind: "link",
              href: links.sync(firstProjectId),
              label: intl.formatMessage(messages.deliveryStepAction),
            }
          : null,
      };
    default:
      return assertNever(id);
  }
}

/**
 * The first steps of a workspace, up to its first delivery. They tick themselves from the
 * workspace's own data. Only the next one is tinted and has the solid button.
 */
export function OverviewGetStartedSection({
  getStarted,
  projectName,
  links,
  onHide,
  renderLink,
}: {
  getStarted: OverviewGetStarted;
  /** The first project, shown once there is one. */
  projectName: string | null;
  links: OverviewLinks;
  onHide?: () => void;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const { steps, nextStep } = getStarted;
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <Rows tagName="section" spacing="1.5u" aria-label={intl.formatMessage(messages.setupLabel)}>
      <Row spacing="2u" alignX="spaceBetween" alignY="center">
        <Row spacing="1.5u" alignY="center" width="auto">
          <OverviewSectionLabel>{intl.formatMessage(messages.setupLabel)}</OverviewSectionLabel>
          <Box hideBelow="small">
            <ProgressMeter value={doneCount} max={steps.length} />
          </Box>
          <Text size="small" weight="medium" numeric="tabular">
            <FormattedMessage
              {...messages.setupProgress}
              values={{ done: doneCount, total: steps.length }}
            />
          </Text>
        </Row>
        {onHide ? (
          <Button type="button" variant="quiet" size="compact" onClick={onHide}>
            <XIcon data-icon="inline-start" aria-hidden />
            <FormattedMessage {...messages.setupHide} />
          </Button>
        ) : null}
      </Row>
      <Box border="standard" borderRadius="panel" background="surface" overflow="hidden">
        <Rows tagName="ol" role="list" spacing="0" dividers>
          {steps.map(({ id, done }) => {
            const content = stepContent(id, getStarted, projectName, links, intl);
            return done ? (
              <DoneStep key={id} title={content.title} result={content.result} />
            ) : (
              <OpenStep
                key={id}
                content={content}
                isNext={id === nextStep}
                links={links}
                renderLink={renderLink}
              />
            );
          })}
        </Rows>
      </Box>
    </Rows>
  );
}

function ProgressMeter({ value, max }: { value: number; max: number }) {
  return (
    <Column width="7rem" alignY="center">
      <Meter value={value} max={max} tone="positive" />
    </Column>
  );
}

/** One line: a finished step only needs to be recognised. */
function DoneStep({ title, result }: { title: string; result?: string | null }) {
  const titleId = useId();
  return (
    <Box tagName="li" aria-labelledby={titleId} paddingX="2u" paddingY="1u">
      <Row spacing="1.5u" alignY="center">
        <IconTile tone="success">
          <DoneIcon className="size-[18px]" aria-hidden />
        </IconTile>
        <Row spacing="1u" spacingY="0" alignY="baseline" wrap="wrap" constrainChildren={false}>
          <Title tagName="h2" id={titleId} typographyRole="row-title" tone="content">
            {title}
          </Title>
          {result ? (
            <Text size="small" tone="subtle" breakBehavior="anywhere">
              {result}
            </Text>
          ) : null}
        </Row>
        <Box flexSize="fixed">
          <Text size="small" weight="medium" tone="positive">
            <FormattedMessage {...messages.stepDone} />
          </Text>
        </Box>
      </Row>
    </Box>
  );
}

function OpenStep({
  content,
  isNext,
  links,
  renderLink,
}: {
  content: StepContent;
  isNext: boolean;
  links: OverviewLinks;
  renderLink: OverviewLinkRenderer;
}) {
  const titleId = useId();
  const { icon: StepIcon, title, detail, action } = content;
  return (
    <Box
      tagName="li"
      aria-labelledby={titleId}
      aria-current={isNext ? "step" : undefined}
      paddingX="2u"
      paddingY="1.5u"
      background={isNext ? "primary" : undefined}
    >
      <Row spacing="1.5u" alignY="center" collapseBelow="small">
        <Row spacing="1.5u" alignY="center">
          <IconTile tone={isNext ? "primary" : "content"}>
            <StepIcon className="size-[18px]" aria-hidden />
          </IconTile>
          <Box flexSize="fill">
            <Title tagName="h2" id={titleId} typographyRole="row-title" tone="content">
              {title}
            </Title>
            <Text size="small" tone="subtle" wrapStyle="pretty">
              {detail}
            </Text>
          </Box>
        </Row>
        {action ? (
          <Box flexSize="fixed">
            <StepButton
              action={action}
              title={title}
              isNext={isNext}
              links={links}
              renderLink={renderLink}
            />
          </Box>
        ) : null}
      </Row>
    </Box>
  );
}

function StepButton({
  action,
  title,
  isNext,
  links,
  renderLink,
}: {
  action: StepAction;
  title: string;
  isNext: boolean;
  links: OverviewLinks;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const variant = isNext ? "default" : "outline";
  // The name also says which step this is.
  const name = intl.formatMessage(messages.actionLabel, { action: action.label, title });
  switch (action.kind) {
    case "link":
      return renderLink({
        href: action.href,
        className: cn(buttonVariants({ variant, size: "sm" })),
        ariaLabel: name,
        children: action.label,
      });
    case "docs":
      return (
        <a
          href={action.href}
          target="_blank"
          rel="noreferrer"
          className={cn(buttonVariants({ variant: "link", size: "sm" }))}
          aria-label={name}
        >
          {action.label}
        </a>
      );
    case "import":
      return (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button type="button" variant={variant} size="sm" aria-label={name} />}
          >
            {action.label}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              render={menuLink(
                renderLink,
                links.importMemory,
                <>
                  <TranslationMemoriesIcon aria-hidden />
                  <FormattedMessage {...messages.importMemory} />
                </>,
              )}
            />
            <DropdownMenuItem
              render={menuLink(
                renderLink,
                links.importGlossary,
                <>
                  <GlossariesIcon aria-hidden />
                  <FormattedMessage {...messages.importGlossary} />
                </>,
              )}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      );
    default:
      return assertNever(action);
  }
}

/** The app's link as an element, which a menu item takes over. Its content has to be its own. */
function menuLink(
  renderLink: OverviewLinkRenderer,
  href: string,
  children: ReactNode,
): ReactElement | undefined {
  const link = renderLink({ href, children });
  return isValidElement(link) ? link : undefined;
}
