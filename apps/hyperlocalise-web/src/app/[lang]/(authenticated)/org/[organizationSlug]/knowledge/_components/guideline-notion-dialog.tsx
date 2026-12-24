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
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";

import {
  guidelineSourceProblem,
  isGuidelineSourceErrorCode,
} from "@/components/guideline-source/guideline-source";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { FormDialog } from "@/components/ui/form-dialog";
import { List, ListItem } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { guidelineDocumentPath } from "@/lib/notifications/guideline-document-path";

import {
  NotionPageList,
  NotionPagePicker,
  UntitledNotionPage,
  useNotionPages,
  type ChosenNotionPage,
} from "@/components/notion-page-picker/notion-page-picker";
import { guidelineNotionDialogMessages as messages } from "./guideline-notion-dialog.messages";

type FailedPage = { page: ChosenNotionPage; error: unknown };

function errorCode(error: unknown): string | null {
  return error instanceof GoSvcClientError ? error.code : null;
}

function FailedPages({
  organizationSlug,
  failures,
}: {
  organizationSlug: string;
  failures: FailedPage[];
}) {
  const intl = useIntl();
  const reason = (error: unknown): ReactNode => {
    const code = errorCode(error);
    if (isGuidelineSourceErrorCode(code)) return guidelineSourceProblem(code, intl);
    if (code === "guideline_source_already_linked") {
      const { documentId, title } = (error as GoSvcClientError).details as {
        documentId: string;
        title: string;
      };
      return (
        <FormattedMessage
          {...messages.alreadyLinked}
          values={{
            title,
            link: (chunks) => (
              <Link
                href={guidelineDocumentPath(organizationSlug, documentId)}
                className="underline underline-offset-2"
              >
                {chunks}
              </Link>
            ),
          }}
        />
      );
    }
    if (code === "guideline_source_unavailable") return intl.formatMessage(messages.linkFailed);
    return goSvcErrorMessage(error, intl.formatMessage(messages.linkFailed));
  };
  return (
    <Alert intent="destructive" size="compact" announce="urgent">
      <AlertTitle>
        <FormattedMessage {...messages.failed} values={{ count: failures.length }} />
      </AlertTitle>
      <AlertDescription>
        <List size="small" spacing="0.5u">
          {failures.map(({ page, error }) => (
            <ListItem key={page.id}>
              <Text tagName="span" size="inherit" weight="medium" breakBehavior="anywhere">
                {page.title || <UntitledNotionPage />}
              </Text>{" "}
              {reason(error)}
            </ListItem>
          ))}
        </List>
      </AlertDescription>
    </Alert>
  );
}

type GuidelineNotionDialogProps = {
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  /** Where the new guidelines apply, from the upload page. */
  locales: string[];
  isGlobal: boolean;
  /** The guidelines that were made. Called once, when the dialog is done. */
  onLinked: (documentIds: string[]) => void;
};

/** Picks Notion pages and makes a guideline of each, which then follows its page. */
export function GuidelineNotionDialog({
  open,
  ...props
}: GuidelineNotionDialogProps & { open: boolean }) {
  // Mounted while open, so each time starts with nothing chosen.
  return open ? <OpenGuidelineNotionDialog {...props} /> : null;
}

function OpenGuidelineNotionDialog({
  onOpenChange,
  organizationSlug,
  locales,
  isGlobal,
  onLinked,
}: GuidelineNotionDialogProps) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const picker = useNotionPages({ organizationSlug, kind: "page" });
  const [chosen, setChosen] = useState<ChosenNotionPage[]>([]);
  const [failures, setFailures] = useState<FailedPage[]>([]);
  /** The guidelines made so far, and the pages they come from. */
  const [linked, setLinked] = useState<{ documentId: string; pageId: string }[]>([]);
  /** Set in the second step: the pages inside the ones that were added. */
  const [subpages, setSubpages] = useState<ChosenNotionPage[] | null>(null);
  const linkRun = useBulkRun<"link">();

  const finish = (made: typeof linked) => {
    onOpenChange(false);
    if (made.length > 0) onLinked(made.map(({ documentId }) => documentId));
  };

  const toggle = (page: ChosenNotionPage, checked: boolean) => {
    setChosen((current) => {
      const others = current.filter(({ id }) => id !== page.id);
      return checked ? [...others, { id: page.id, title: page.title }] : others;
    });
  };

  const link = async () => {
    if (chosen.length === 0) {
      finish(linked);
      return;
    }
    setFailures([]);
    const made = [...linked];
    const failed: FailedPage[] = [];
    const inside = new Map<string, ChosenNotionPage>();
    await linkRun.run("link", {
      items: chosen,
      run: async ([page]) => {
        if (!page) return;
        try {
          const result = await client.guidelines.linkDocument(organizationSlug, {
            provider: "notion",
            externalId: page.id,
            locales,
            isGlobal,
          });
          made.push({ documentId: result.document.id, pageId: page.id });
          for (const subpage of result.subpages) inside.set(subpage.id, subpage);
        } catch (error) {
          failed.push({ page, error });
        }
      },
    });
    for (const subpage of subpages ?? []) {
      if (!chosen.some(({ id }) => id === subpage.id)) inside.delete(subpage.id);
    }
    for (const { pageId } of made) inside.delete(pageId);
    setLinked(made);
    setFailures(failed);
    // A page that is a guideline already can't work on the next try either.
    setChosen(
      failed
        .filter(({ error }) => errorCode(error) !== "guideline_source_already_linked")
        .map(({ page }) => page),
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
        if (!open && !linkRun.isRunning) finish(linked);
      }}
      title={<FormattedMessage {...(subpages ? messages.subpagesTitle : messages.title)} />}
      description={
        <FormattedMessage {...(subpages ? messages.subpagesHint : messages.description)} />
      }
      note={picker.disconnected ? undefined : <FormattedMessage {...messages.note} />}
      submitLabel={
        subpages && chosen.length === 0 ? (
          <FormattedMessage {...messages.skipSubpages} />
        ) : (
          <FormattedMessage {...messages.submit} values={{ count: chosen.length }} />
        )
      }
      submitDisabled={!subpages && chosen.length === 0}
      pending={linkRun.isRunning}
      onSubmit={() => void link()}
    >
      {failures.length > 0 ? (
        <FailedPages organizationSlug={organizationSlug} failures={failures} />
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
            disabled={linkRun.isRunning}
            onToggle={toggle}
          />
        </>
      ) : (
        <NotionPagePicker
          picker={picker}
          label={intl.formatMessage(messages.pages)}
          chosen={chosen}
          disabled={linkRun.isRunning}
          onToggle={toggle}
        />
      )}
    </FormDialog>
  );
}
