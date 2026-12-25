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
import { useState, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { FormDialog } from "@/components/ui/form-dialog";
import { List, ListItem } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { useBulkRun } from "@/hooks/use-bulk-run";
import {
  NotionPageList,
  NotionPagePicker,
  UntitledNotionPage,
  type ChosenNotionPage,
  type NotionConnection,
  type NotionPages,
} from "@/packages/notion/choosing-pages/notion-page-picker";

import { guidelineSourceProblem, type GuidelineSourceErrorCode } from "./guideline-source";
import { notionPageDialogMessages as messages } from "./notion-page-dialog.messages";

/** Why a page could not become a guideline. */
export type NotionPageProblem =
  | { kind: "unreadable"; code: GuidelineSourceErrorCode }
  | { kind: "already-linked"; guidelineId: string; title: string }
  | { kind: "other"; reason?: string };

export type AddedNotionPage =
  | { guidelineId: string; subpages: { id: string; title: string }[] }
  | { problem: NotionPageProblem };

type FailedPage = { page: ChosenNotionPage; problem: NotionPageProblem };
type RenderGuidelineLink = (link: {
  guidelineId: string;
  className: string;
  children: ReactNode;
}) => ReactNode;

function FailedPages({
  failures,
  renderGuidelineLink,
}: {
  failures: FailedPage[];
  renderGuidelineLink: RenderGuidelineLink;
}) {
  const intl = useIntl();
  const reason = (problem: NotionPageProblem): ReactNode => {
    if (problem.kind === "unreadable") return guidelineSourceProblem(problem.code, intl);
    if (problem.kind === "other") return problem.reason || intl.formatMessage(messages.linkFailed);
    return (
      <FormattedMessage
        {...messages.alreadyLinked}
        values={{
          title: problem.title,
          link: (children) =>
            renderGuidelineLink({
              guidelineId: problem.guidelineId,
              className: "underline underline-offset-2",
              children,
            }),
        }}
      />
    );
  };
  return (
    <Alert intent="destructive" size="compact" announce="urgent">
      <AlertTitle>
        <FormattedMessage {...messages.failed} values={{ count: failures.length }} />
      </AlertTitle>
      <AlertDescription>
        <List size="small" spacing="0.5u">
          {failures.map(({ page, problem }) => (
            <ListItem key={page.id}>
              <Text tagName="span" size="inherit" weight="medium" breakBehavior="anywhere">
                {page.title || <UntitledNotionPage />}
              </Text>{" "}
              {reason(problem)}
            </ListItem>
          ))}
        </List>
      </AlertDescription>
    </Alert>
  );
}

/**
 * Picks Notion pages and makes a guideline of each, which then follows its page. Show it only while
 * it is open, so each time starts with nothing chosen.
 */
export function NotionPageDialog({
  connection,
  found,
  onSearchChange,
  integrationsLink,
  renderGuidelineLink,
  onAdd,
  onClose,
}: {
  connection: NotionConnection;
  /** The pages that fit the search. */
  found: NotionPages;
  /** Called once people stop typing. */
  onSearchChange: (search: string) => void;
  integrationsLink: ReactElement;
  /** Leads to a guideline that exists already. */
  renderGuidelineLink: RenderGuidelineLink;
  /** Makes a guideline of one page. Says what went wrong instead of throwing. */
  onAdd: (pageId: string) => Promise<AddedNotionPage>;
  /** Called once, with the guidelines that were made. */
  onClose: (guidelineIds: string[]) => void;
}) {
  const intl = useIntl();
  const [chosen, setChosen] = useState<ChosenNotionPage[]>([]);
  const [failures, setFailures] = useState<FailedPage[]>([]);
  /** The guidelines made so far, and the pages they come from. */
  const [added, setAdded] = useState<{ guidelineId: string; pageId: string }[]>([]);
  /** Set in the second step: the pages inside the ones that were added. */
  const [subpages, setSubpages] = useState<ChosenNotionPage[] | null>(null);
  const addRun = useBulkRun<"add">();
  const disconnected = connection !== "connected";

  const finish = (made: typeof added) => onClose(made.map(({ guidelineId }) => guidelineId));

  const toggle = (page: ChosenNotionPage, checked: boolean) => {
    setChosen((current) => {
      const others = current.filter(({ id }) => id !== page.id);
      return checked ? [...others, { id: page.id, title: page.title }] : others;
    });
  };

  const addChosen = async () => {
    if (chosen.length === 0) {
      finish(added);
      return;
    }
    setFailures([]);
    const made = [...added];
    const failed: FailedPage[] = [];
    const inside = new Map<string, ChosenNotionPage>();
    await addRun.run("add", {
      items: chosen,
      run: async ([page]) => {
        if (!page) return;
        const result = await onAdd(page.id);
        if ("problem" in result) {
          failed.push({ page, problem: result.problem });
          return;
        }
        made.push({ guidelineId: result.guidelineId, pageId: page.id });
        for (const subpage of result.subpages) inside.set(subpage.id, subpage);
      },
    });
    for (const subpage of subpages ?? []) {
      if (!chosen.some(({ id }) => id === subpage.id)) inside.delete(subpage.id);
    }
    for (const { pageId } of made) inside.delete(pageId);
    setAdded(made);
    setFailures(failed);
    // A page that is a guideline already can't work on the next try either.
    setChosen(
      failed.filter(({ problem }) => problem.kind !== "already-linked").map(({ page }) => page),
    );
    if (inside.size > 0) {
      setSubpages([...failed.map(({ page }) => page), ...inside.values()]);
    } else if (failed.length === 0) {
      finish(made);
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open && !addRun.isRunning) finish(added);
      }}
      title={<FormattedMessage {...(subpages ? messages.subpagesTitle : messages.title)} />}
      description={
        <FormattedMessage {...(subpages ? messages.subpagesHint : messages.description)} />
      }
      note={disconnected ? undefined : <FormattedMessage {...messages.note} />}
      submitLabel={
        subpages && chosen.length === 0 ? (
          <FormattedMessage {...messages.skipSubpages} />
        ) : (
          <FormattedMessage {...messages.submit} values={{ count: chosen.length }} />
        )
      }
      submitDisabled={!subpages && chosen.length === 0}
      pending={addRun.isRunning}
      onSubmit={() => void addChosen()}
    >
      {failures.length > 0 ? (
        <FailedPages failures={failures} renderGuidelineLink={renderGuidelineLink} />
      ) : null}
      {subpages ? (
        <>
          <Text size="small" tone="subtle" wrapStyle="pretty">
            <FormattedMessage {...messages.subpagesHint} />
          </Text>
          <NotionPageList
            label={intl.formatMessage(messages.subpages)}
            pages={subpages}
            chosen={chosen}
            disabled={addRun.isRunning}
            onToggle={toggle}
          />
        </>
      ) : (
        <NotionPagePicker
          connection={connection}
          found={found}
          onSearchChange={onSearchChange}
          integrationsLink={integrationsLink}
          label={intl.formatMessage(messages.pages)}
          chosen={chosen}
          disabled={addRun.isRunning}
          onToggle={toggle}
        />
      )}
    </FormDialog>
  );
}
