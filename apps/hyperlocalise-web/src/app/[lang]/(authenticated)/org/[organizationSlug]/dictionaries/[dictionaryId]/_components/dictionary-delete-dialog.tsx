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
import { memo, type ReactNode } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import type { DictionaryStatus } from "../../_components/dictionary-status";
import { dictionaryDeleteDialogMessages as messages } from "./dictionary-delete-dialog.messages";

/** Projects named in the dialog before the rest are counted. */
const NAMED_PROJECTS = 3;

/** The projects that use the dictionary, or why they are not known. */
export type DictionaryDeleteProjects = readonly string[] | "loading" | "failed";

type DeleteDialogContentProps = {
  dictionaryName: string;
  /** Words in every locale. */
  wordCount: number;
  status: DictionaryStatus;
  projects: DictionaryDeleteProjects;
  archiving: boolean;
  deleting: boolean;
  /** The `notice` of `useFailureNotice`, shown above the buttons. */
  failure?: ReactNode;
  onArchive: () => void;
  onDelete: () => void;
};

/**
 * Asks before a dictionary is deleted for good: what goes with it, where spellcheck changes, and
 * archiving as the way to keep it.
 */
export function DictionaryDeleteDialog({
  open,
  onOpenChange,
  ...content
}: DeleteDialogContentProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const pending = content.archiving || content.deleting;
  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent>
        <DeleteDialogBody {...content} open={open} />
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Keeps what it last showed while the dialog fades out, after the dictionary has changed. */
const DeleteDialogBody = memo(
  function DeleteDialogBody({
    dictionaryName,
    wordCount,
    status,
    projects,
    archiving,
    deleting,
    failure,
    onArchive,
    onDelete,
  }: DeleteDialogContentProps & { open: boolean }) {
    const pending = archiving || deleting;
    return (
      <>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <FormattedMessage {...messages.title} />
          </AlertDialogTitle>
          <AlertDialogDescription>
            <FormattedMessage {...messages.deletes} values={{ dictionaryName, count: wordCount }} />{" "}
            {wordCount > 0 ? (
              <>
                <SpellcheckImpact status={status} projects={projects} wordCount={wordCount} />{" "}
              </>
            ) : null}
            <FormattedMessage {...messages.permanent} />
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failure}
        <AlertDialogFooter>
          {status === "archived" ? null : (
            <AlertDialogAction
              type="button"
              variant="ghost"
              pending={archiving}
              disabled={pending}
              onClick={onArchive}
            >
              <FormattedMessage {...messages.archiveInstead} />
            </AlertDialogAction>
          )}
          <AlertDialogCancel disabled={pending}>
            <FormattedMessage {...messages.cancel} />
          </AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant="destructive"
            pending={deleting}
            disabled={pending}
            onClick={onDelete}
          >
            <TrashIcon data-icon="inline-start" />
            <FormattedMessage {...messages.confirm} />
          </AlertDialogAction>
        </AlertDialogFooter>
      </>
    );
  },
  (_, next) => !next.open,
);

/** What spellcheck does once the words are gone. Only an active dictionary is in use. */
function SpellcheckImpact({
  status,
  projects,
  wordCount,
}: Pick<DeleteDialogContentProps, "status" | "projects" | "wordCount">) {
  const intl = useIntl();
  const active = status === "active";
  if (projects === "loading" || projects === "failed") {
    return (
      <FormattedMessage
        {...(!active
          ? messages.notInUse
          : projects === "failed"
            ? messages.projectsFailed
            : messages.projectsLoading)}
        values={{ count: wordCount }}
      />
    );
  }
  if (projects.length === 0) return <FormattedMessage {...messages.noProjects} />;
  const hidden = projects.length - NAMED_PROJECTS;
  const names = intl.formatList(
    hidden > 0
      ? [
          ...projects.slice(0, NAMED_PROJECTS),
          intl.formatMessage(messages.moreProjects, { count: hidden }),
        ]
      : projects,
    { type: "conjunction" },
  );
  return (
    <FormattedMessage
      {...(active ? messages.flagsAgain : messages.notInUseInProjects)}
      values={{ projects: names, count: wordCount }}
    />
  );
}
