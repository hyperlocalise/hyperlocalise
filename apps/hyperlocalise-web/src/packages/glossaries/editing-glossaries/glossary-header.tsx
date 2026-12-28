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
import { BackIcon } from "@/components/ui/app-icons";
import { ProjectIconPicker } from "@/packages/projects/choosing-project-icons/project-icon-picker";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

import { LockedNote } from "@/components/ui/locked";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeaderTitle } from "@/components/ui/page-header";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/typography";

import { glossaryHeaderMessages as messages } from "./glossary-header.messages";
import { glossaryProjectsDialogMessages as projectsMessages } from "./glossary-projects-dialog.messages";

/** A project that uses the glossary, as the header names it. */
export type GlossaryHeaderProject = {
  projectId: string;
  projectName: string;
  /** The project in the TMS, for one that isn't in this workspace. */
  externalUrl: string | null;
};

/** What a link needs from the header. */
export type GlossaryLinkContent = { className: string; children: ReactNode };

const projectChipClassName =
  "relative touch-area inline-flex h-7 items-center rounded-full border border-border bg-muted-faint px-2.5 text-xs font-medium hover:underline";

/** A glossary's name, languages and projects, above its tabs. */
export function GlossaryHeader({
  glossary,
  canManage,
  canContribute,
  backLink,
  menu,
  action,
  onAddTerm,
  tabs,
  projects,
  projectsMark,
  renderProjectLink,
  onRename,
  onIconChange,
  onManageProjects,
}: {
  glossary: {
    name: string;
    /** The icon picked for it, or its automatic one. */
    icon: ProjectIcon;
    /** Whether someone picked the icon, so it can go back to the automatic one. */
    hasCustomIcon: boolean;
    description: string;
    /** Left out when no language is marked as the source. */
    sourceLocale?: string;
    targetLanguageCount: number;
    /** The team that owns it. Null when it belongs to the whole organization. */
    team: string | null;
  };
  canManage: boolean;
  canContribute: boolean;
  /** An empty link to the list of glossaries, which the header fills. */
  backLink: ReactElement;
  /** `GlossaryMenu`, for people who manage the glossary. */
  menu?: ReactNode;
  /** What people who can't add a term do instead, such as propose one. */
  action?: ReactNode;
  /** Left out for people who can't add a term. */
  onAddTerm?: () => void;
  /** `GlossaryTabs`. */
  tabs: ReactNode;
  /** The projects that use it. Left out until they have loaded. */
  projects?: readonly GlossaryHeaderProject[];
  /** Says beside the projects that they were saved. */
  projectsMark?: ReactNode;
  renderProjectLink: (project: GlossaryHeaderProject, content: GlossaryLinkContent) => ReactNode;
  /** Rejects when the name can't be saved, with the reason. */
  onRename: (name: string) => Promise<void>;
  /** Saves at once. Null goes back to the automatic icon. Rejects when it can't be saved. */
  onIconChange: (icon: ProjectIcon | null) => Promise<void>;
  onManageProjects: () => void;
}) {
  const intl = useIntl();
  const iconFailure = useFailureNotice();
  const saveIcon = async (icon: ProjectIcon | null) => {
    iconFailure.clear();
    try {
      await onIconChange(icon);
    } catch (error) {
      iconFailure.show(intl.formatMessage(messages.updateGlossaryIconFailed), error);
    }
  };
  const metaLine = [
    intl.formatMessage(messages.targetLanguageCount, { count: glossary.targetLanguageCount }),
    glossary.team,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Rows tagName="section" spacing="1.5u">
      <Button variant="ghost" size="sm" width="content" flushStart render={backLink}>
        <BackIcon data-icon="inline-start" />
        <FormattedMessage {...messages.backToList} />
      </Button>
      <Row spacing="2u" alignX="spaceBetween" alignY="start" wrap="wrap" constrainChildren={false}>
        <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.5u">
          {canManage ? (
            <>
              <PageHeaderTitle visibility="shell">{glossary.name}</PageHeaderTitle>
              <GlossaryNameField
                name={glossary.name}
                icon={
                  <ProjectIconPicker
                    value={glossary.icon}
                    isCustom={glossary.hasCustomIcon}
                    onChange={(icon) => void saveIcon(icon)}
                    onReset={() => void saveIcon(null)}
                    size="sm"
                    label={intl.formatMessage(messages.changeIcon)}
                  />
                }
                onRename={onRename}
              />
              {iconFailure.notice}
            </>
          ) : (
            <Row spacing="1u" alignY="center">
              <ProjectIconTile icon={glossary.icon} />
              <PageHeaderTitle visibility="visible">{glossary.name}</PageHeaderTitle>
            </Row>
          )}
          {glossary.description ? (
            <Text maxWidth="48rem" size="small" tone="subtle">
              {glossary.description}
            </Text>
          ) : null}
          <Text size="small" tone="subtle">
            {glossary.sourceLocale ? (
              <>
                <FormattedMessage
                  {...messages.subtitleSourceLocale}
                  values={{ language: <Language locale={glossary.sourceLocale} show="name" /> }}
                />
                {" · "}
              </>
            ) : null}
            {metaLine}
          </Text>
        </Box>
        <Row spacing="1u" alignY="center" width="auto">
          {menu}
          {onAddTerm ? (
            <Button type="button" size="sm" onClick={onAddTerm}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.addTermAction} />
            </Button>
          ) : (
            action
          )}
        </Row>
      </Row>
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Box tagName="span" paddingEnd="0.5u" textSize="xsmall" textTone="subtle">
          <FormattedMessage {...messages.usedInLabel} />
        </Box>
        {(projects ?? []).map((project) => (
          <Fragment key={project.projectId}>
            {renderProjectLink(project, {
              className: projectChipClassName,
              children: project.projectName,
            })}
          </Fragment>
        ))}
        {projects?.length === 0 ? (
          <Text tagName="span" size="xsmall" tone="subtle">
            <FormattedMessage {...messages.noProjectsAssigned} />
          </Text>
        ) : null}
        {canManage ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            shape="pill"
            disabled={!projects}
            onClick={onManageProjects}
          >
            <FormattedMessage {...projectsMessages.manage} />
          </Button>
        ) : null}
        {projectsMark}
      </Row>
      {tabs}
      {!canContribute ? (
        <LockedNote kind="viewOnly">
          <FormattedMessage {...messages.viewOnlyDescription} />
        </LockedNote>
      ) : null}
    </Rows>
  );
}

/** The name as its own field: Enter or leaving it saves, Escape puts the old name back. */
function GlossaryNameField({
  name,
  icon,
  onRename,
}: {
  name: string;
  /** Stands before the name. */
  icon: ReactNode;
  onRename: (name: string) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const saved = useDoneMark();
  const [draft, setDraft] = useState(name);
  const [saving, setSaving] = useState(false);
  const skipSaveRef = useRef(false);

  useEffect(() => setDraft(name), [name]);

  const save = async () => {
    const newName = draft.trim();
    if (!newName || newName === name) {
      setDraft(name);
      return;
    }
    failure.clear();
    setSaving(true);
    try {
      await onRename(newName);
      saved.show(intl.formatMessage(doneMarkMessages.saved));
    } catch (error) {
      // The typed name stays, so people can try again.
      failure.show(intl.formatMessage(messages.updateGlossaryNameFailed), error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Row spacing="1u" alignY="center">
        {icon}
        <Textarea
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={() => {
            if (skipSaveRef.current) {
              skipSaveRef.current = false;
              return;
            }
            void save();
          }}
          onKeyDown={(event) => {
            if (isComposing(event)) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.blur();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              skipSaveRef.current = true;
              setDraft(name);
              failure.clear();
              event.currentTarget.blur();
            }
          }}
          disabled={saving}
          aria-label={intl.formatMessage(messages.editName)}
          rows={1}
          variant="title"
          titleSize="lg"
          width="content"
        />
        {saved.markAt()}
      </Row>
      {failure.notice}
    </>
  );
}
