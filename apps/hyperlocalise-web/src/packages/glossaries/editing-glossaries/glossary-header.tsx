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
import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { ArrowLeftIcon, LockSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage, useIntl } from "react-intl";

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
  "inline-flex h-7 items-center rounded-full border border-border bg-muted-faint px-2.5 text-xs font-medium hover:underline";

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
  onManageProjects,
}: {
  glossary: {
    name: string;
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
  onManageProjects: () => void;
}) {
  const intl = useIntl();
  const metaLine = [
    intl.formatMessage(messages.targetLanguageCount, { count: glossary.targetLanguageCount }),
    glossary.team,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Rows tagName="section" spacing="1.5u">
      <Button variant="ghost" size="sm" width="content" flushStart render={backLink}>
        <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
        <FormattedMessage {...messages.backToList} />
      </Button>
      <Row spacing="2u" alignX="spaceBetween" alignY="start" wrap="wrap" constrainChildren={false}>
        <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.5u">
          {canManage ? (
            <>
              <PageHeaderTitle visibility="shell">{glossary.name}</PageHeaderTitle>
              <GlossaryNameField name={glossary.name} onRename={onRename} />
            </>
          ) : (
            <PageHeaderTitle visibility="visible">{glossary.name}</PageHeaderTitle>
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
        <Box
          tagName="p"
          display="flex"
          alignY="center"
          spacing="1u"
          borderRadius="medium"
          border="standard"
          background="muted"
          paddingX="1.5u"
          paddingY="1u"
          textSize="small"
          textTone="subtle"
        >
          <LockSimpleIcon className="size-4 shrink-0" />
          <Text tagName="span" size="inherit">
            <Text tagName="span" weight="semibold" tone="content" size="inherit">
              <FormattedMessage {...messages.viewOnlyTitle} />
            </Text>{" "}
            <FormattedMessage {...messages.viewOnlyDescription} />
          </Text>
        </Box>
      ) : null}
    </Rows>
  );
}

/** The name as its own field: Enter or leaving it saves, Escape puts the old name back. */
function GlossaryNameField({
  name,
  onRename,
}: {
  name: string;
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
