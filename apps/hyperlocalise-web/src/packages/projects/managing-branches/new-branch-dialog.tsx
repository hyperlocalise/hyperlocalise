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
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { BranchesIcon } from "@/components/ui/app-icons";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { OperationProgress } from "@/components/ui/operation-progress";
import { PropertyMenu } from "@/components/ui/property-menu";

import { branchesPageMessages as messages } from "./branches-page.messages";
import {
  BRANCH_NAME_MAX_LENGTH,
  BRANCH_TITLE_MAX_LENGTH,
  branchLabel,
  branchNameProblem,
  typedBranchName,
  type ProjectBranch,
} from "./project-branch";
import { useOnOpen } from "./use-on-open";

export type NewBranch = { name: string; title: string | null; baseBranchName: string };

/** Asks for the name of a new branch, and which one to copy. */
export function NewBranchDialog({
  open,
  onOpenChange,
  branches,
  from,
  pending,
  failure,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branches: readonly ProjectBranch[];
  /** The branch it starts with. The default branch when left out. */
  from?: ProjectBranch;
  pending: boolean;
  failure?: ReactNode;
  onCreate: (branch: NewBranch) => void;
}) {
  const intl = useIntl();
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [sourceId, setSourceId] = useState<string | undefined>(from?.id);
  const [hasTried, setHasTried] = useState(false);
  useOnOpen(open, () => {
    setName("");
    setTitle("");
    setSourceId(from?.id);
    setHasTried(false);
  });

  const openBranches = branches.filter(({ status }) => status === "active");
  const source =
    openBranches.find(({ id }) => id === sourceId) ??
    openBranches.find(({ isDefault }) => isDefault);
  const problem = name ? branchNameProblem(name, branches) : null;

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => onOpenChange(nextOpen)}
      title={<FormattedMessage {...messages.newBranch} />}
      description={<FormattedMessage {...messages.newDescription} />}
      showDescription
      submitLabel={<FormattedMessage {...messages.createAction} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitDisabled={!source}
      pending={pending}
      progress={
        pending ? (
          <OperationProgress
            label={<FormattedMessage {...messages.creating} />}
            slowHint={<FormattedMessage {...messages.creatingSlow} />}
          />
        ) : null
      }
      failure={failure}
      note={
        source ? (
          <FormattedMessage
            {...messages.copiesCounts}
            values={{
              files: intl.formatMessage(messages.fileCount, { count: source.fileCount }),
              strings: intl.formatMessage(messages.stringCount, { count: source.keyCount }),
            }}
          />
        ) : null
      }
      properties={
        <PropertyMenu
          name={intl.formatMessage(messages.baseLabel)}
          icon={<BranchesIcon />}
          value={
            source
              ? intl.formatMessage(messages.fromBranch, { name: branchLabel(source) })
              : intl.formatMessage(messages.baseLabel)
          }
          empty={!source}
          disabled={pending}
          searchPlaceholder={intl.formatMessage(messages.fromSearch)}
          groups={[
            {
              id: "branches",
              options: openBranches.map((branch) => ({
                value: branch.id,
                label: branchLabel(branch),
                detail: branch.title?.trim() ? branch.name : undefined,
                keywords: [branch.name],
                icon: <BranchesIcon />,
                checked: branch.id === source?.id,
                onSelect: () => setSourceId(branch.id),
              })),
            },
          ]}
        />
      }
      onSubmit={() => {
        if (problem) {
          setHasTried(true);
        } else if (source) {
          onCreate({
            name: name.trim(),
            title: title.trim() || null,
            baseBranchName: source.name,
          });
        }
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        required={intl.formatMessage(messages.nameRequired)}
        // While people type, a name may still end with a dash.
        error={
          hasTried && problem
            ? intl.formatMessage(problem === "taken" ? messages.nameTaken : messages.nameInvalid)
            : undefined
        }
        maxLength={BRANCH_NAME_MAX_LENGTH}
        value={name}
        onValueChange={(value) => setName(typedBranchName(value))}
      />
      <FormDialogText
        label={intl.formatMessage(messages.titleLabel)}
        placeholder={intl.formatMessage(messages.titlePlaceholder)}
        maxLength={BRANCH_TITLE_MAX_LENGTH}
        value={title}
        onValueChange={setTitle}
      />
    </FormDialog>
  );
}
