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
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { FileTextIcon } from "@phosphor-icons/react";
import { siNotion } from "simple-icons";
import { FormattedMessage, useIntl } from "react-intl";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { RelativeTime } from "@/components/ui/relative-time";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { useBulkRun } from "@/hooks/use-bulk-run";

import { guidelineSourceProblem, type GuidelineSourceErrorCode } from "./guideline-source";
import { notionPageDialogMessages as messages } from "./notion-page-dialog.messages";

const SEARCH_DELAY_MS = 300;
/** A page of the connected Notion workspace. `title` is empty for a page without one. */
export type NotionPage = {
  id: string;
  title: string;
  /** An emoji. */
  icon?: string | null;
  lastEditedAt?: string;
};

export type NotionPages = {
  pages: NotionPage[];
  /** The first pages are on their way. */
  loading: boolean;
  /** Pages are on their way, also for another search. */
  searching: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
};

/** Why a page could not become a guideline. */
export type NotionPageProblem =
  | { kind: "unreadable"; code: GuidelineSourceErrorCode }
  | { kind: "already-linked"; guidelineId: string; title: string }
  | { kind: "other"; reason?: string };

export type AddedNotionPage =
  | { guidelineId: string; subpages: { id: string; title: string }[] }
  | { problem: NotionPageProblem };

type ChosenPage = Pick<NotionPage, "id" | "title">;
type FailedPage = { page: ChosenPage; problem: NotionPageProblem };
type RenderGuidelineLink = (link: {
  guidelineId: string;
  className: string;
  children: ReactNode;
}) => ReactNode;

/** Calls `onChange` once people stop typing. */
function useDelayedChange(value: string, onChange: (value: string) => void) {
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  useEffect(() => {
    const timeout = window.setTimeout(() => onChangeRef.current(value), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [value]);
}

function PageList({
  label,
  pages,
  chosen,
  disabled,
  onToggle,
}: {
  label: string;
  pages: NotionPage[];
  chosen: ChosenPage[];
  disabled: boolean;
  onToggle: (page: ChosenPage, checked: boolean) => void;
}) {
  return (
    <List variant="rows" aria-label={label}>
      {pages.map((page) => (
        <ListItem key={page.id}>
          <label className="flex cursor-pointer items-start gap-2.5 has-data-disabled:cursor-not-allowed">
            <Checkbox
              align="text"
              checked={chosen.some(({ id }) => id === page.id)}
              disabled={disabled}
              onCheckedChange={(checked) => onToggle(page, checked === true)}
            />
            <Text tagName="span" size="small" tone="subtle" aria-hidden="true">
              {page.icon || <FileTextIcon className="mt-0.5 size-4" />}
            </Text>
            <Box tagName="span" minWidth="0" flexSize="grow">
              <Text tagName="span" display="block" size="small" breakBehavior="anywhere">
                {page.title || <FormattedMessage {...messages.untitled} />}
              </Text>
              {page.lastEditedAt ? (
                <Text tagName="span" display="block" size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.edited}
                    values={{
                      time: <RelativeTime value={page.lastEditedAt} showTooltip={false} />,
                    }}
                  />
                </Text>
              ) : null}
            </Box>
          </label>
        </ListItem>
      ))}
    </List>
  );
}

function ConnectNotion({
  reconnect,
  integrationsLink,
}: {
  reconnect: boolean;
  integrationsLink: ReactElement;
}) {
  return (
    <Empty size="compact">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SimpleBrandIcon icon={siNotion} colored />
        </EmptyMedia>
        <EmptyTitle>
          <FormattedMessage {...(reconnect ? messages.reconnectTitle : messages.connectTitle)} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.connectHint} />
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm" render={integrationsLink}>
          <FormattedMessage {...messages.openIntegrations} />
        </Button>
      </EmptyContent>
    </Empty>
  );
}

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
                {page.title || <FormattedMessage {...messages.untitled} />}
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
  /** `expired` when Notion has to be connected again. */
  connection: "connected" | "missing" | "expired";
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
  const [search, setSearch] = useState("");
  useDelayedChange(search.trim(), onSearchChange);
  const [chosen, setChosen] = useState<ChosenPage[]>([]);
  const [failures, setFailures] = useState<FailedPage[]>([]);
  /** The guidelines made so far, and the pages they come from. */
  const [added, setAdded] = useState<{ guidelineId: string; pageId: string }[]>([]);
  /** Set in the second step: the pages inside the ones that were added. */
  const [subpages, setSubpages] = useState<ChosenPage[] | null>(null);
  const addRun = useBulkRun<"add">();
  const { pages } = found;
  const disconnected = connection !== "connected";

  const finish = (made: typeof added) => onClose(made.map(({ guidelineId }) => guidelineId));

  const toggle = (page: ChosenPage, checked: boolean) => {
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
    const inside = new Map<string, ChosenPage>();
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

  // Enter in the search field looks for pages. It must not add the chosen ones.
  const keepEnterInSearch = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) event.preventDefault();
  };

  const pageList = () => {
    if (disconnected) {
      return (
        <ConnectNotion reconnect={connection === "expired"} integrationsLink={integrationsLink} />
      );
    }
    if (found.loadFailed && pages.length === 0) {
      return (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={found.onRetry}
        />
      );
    }
    if (found.loading) {
      return (
        <Rows spacing="1u" aria-busy="true">
          <Skeleton height={8} width="full" />
          <Skeleton height={8} width="full" />
          <Skeleton height={8} width="full" />
        </Rows>
      );
    }
    if (pages.length === 0) {
      return (
        <Empty size="compact">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.noPages} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage {...messages.noPagesHint} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }
    return (
      <Rows spacing="1u">
        <PageList
          label={intl.formatMessage(messages.pages)}
          pages={pages}
          chosen={chosen}
          disabled={addRun.isRunning}
          onToggle={toggle}
        />
        {found.hasMore ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            width="content"
            pending={found.loadingMore}
            onClick={found.onLoadMore}
          >
            <FormattedMessage {...messages.showMore} />
          </Button>
        ) : null}
      </Rows>
    );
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
          <PageList
            label={intl.formatMessage(messages.subpages)}
            pages={subpages}
            chosen={chosen}
            disabled={addRun.isRunning}
            onToggle={toggle}
          />
        </>
      ) : (
        <>
          {disconnected ? null : (
            <SearchField
              autoFocus
              value={search}
              onValueChange={setSearch}
              onKeyDown={keepEnterInSearch}
              label={intl.formatMessage(messages.search)}
              placeholder={intl.formatMessage(messages.search)}
              pending={found.searching && !found.loadingMore}
            />
          )}
          {pageList()}
        </>
      )}
    </FormDialog>
  );
}
