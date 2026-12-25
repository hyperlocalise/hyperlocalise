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
import { useState } from "react";
import { FlaskIcon, FloppyDiskIcon, PlusIcon, ProhibitIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  JobsIcon,
  ProjectFilesIcon,
  ReportsIcon,
  TranslationMemoriesIcon,
} from "@/components/ui/app-icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Row } from "@/components/ui/layout/row";
import { OptionCheckbox, OptionRow, OptionSection } from "@/components/ui/option-row";
import { TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import { formatKeyDate, type ApiKey } from "./api-keys";
import { apiKeysPageContentMessages as messages } from "./api-keys.messages";

const RESOURCES = [
  { id: "jobs", Icon: JobsIcon, read: "jobs:read", write: "jobs:write" },
  { id: "files", Icon: ProjectFilesIcon, read: "files:read", write: "files:write" },
  {
    id: "memories",
    Icon: TranslationMemoriesIcon,
    read: "memories:read",
    write: "memories:write",
  },
  { id: "reports", Icon: ReportsIcon, read: "reports:read", write: null },
  { id: "evals", Icon: FlaskIcon, read: "evals:read", write: "evals:write" },
] as const;

const errorReason = (error: unknown) => (error instanceof Error ? error.message : undefined);

/** What a key may do, with a line for each part of the app. */
function PermissionRows({
  value,
  available,
  disabled,
  onChange,
}: {
  value: readonly string[];
  /** What the person may give. One that a key already has can still be taken away. */
  available: readonly string[];
  disabled: boolean;
  onChange: (value: string[]) => void;
}) {
  // Unticking the last box must not take its line away.
  const [initial] = useState(value);
  const cannotGive = (scope: string) => !available.includes(scope) && !value.includes(scope);
  // Evals are not on for every workspace. Where they are off, their line would only raise questions.
  const resources = RESOURCES.filter(
    ({ id, read, write }) =>
      id !== "evals" ||
      [read, write].some((scope) => available.includes(scope) || initial.includes(scope)),
  );
  const isLimited = resources.some(
    ({ read, write }) => cannotGive(read) || (write !== null && cannotGive(write)),
  );
  return (
    <OptionSection title={<FormattedMessage {...messages.permissionsLabel} />}>
      {resources.map(({ id, Icon, read, write }) => (
        <OptionRow
          key={id}
          label={
            <Row spacing="0.5u" alignY="start" width="auto" constrainChildren={false}>
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
              <FormattedMessage {...messages[id]} />
            </Row>
          }
        >
          {[
            { scope: read, message: messages.read },
            { scope: write, message: messages.write },
          ].map(({ scope, message }) =>
            scope ? (
              <OptionCheckbox
                key={scope}
                // The name that the API and its docs use, in every language.
                label={scope}
                checked={value.includes(scope)}
                disabled={disabled || cannotGive(scope)}
                onCheckedChange={(checked) =>
                  onChange(checked ? [...value, scope] : value.filter((item) => item !== scope))
                }
              >
                <FormattedMessage {...message} />
              </OptionCheckbox>
            ) : null,
          )}
        </OptionRow>
      ))}
      {isLimited ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.permissionsLimited} />
        </TypographyP>
      ) : null}
    </OptionSection>
  );
}

/** Makes a key. The app shows it once, because it is only known then. */
export function CreateApiKeyDialog({
  available,
  onClose,
  onCreate,
}: {
  available: readonly string[];
  onClose: () => void;
  /** An error says the reason in its message. */
  onCreate: (input: { name: string; permissions: string[] }) => Promise<void>;
}) {
  const intl = useIntl();
  const [name, setName] = useState("");
  // Everything the person may give, so that a first key works at once.
  const [permissions, setPermissions] = useState<string[]>([...available]);
  const [attempted, setAttempted] = useState(false);
  const failure = useFailureNotice();
  const create = useAction({
    onStart: failure.clear,
    run: () => onCreate({ name: name.trim(), permissions }),
    onFail: (_input: void, error) =>
      failure.show(intl.formatMessage(messages.createFailed), errorReason(error)),
  });
  const nameError = name.trim() ? undefined : intl.formatMessage(messages.keyNameMissing);
  const permissionsError =
    permissions.length > 0 ? undefined : intl.formatMessage(messages.permissionsMissing);

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        // The key may still be made, and this is the only time it can be shown.
        if (!open && !create.isPending) onClose();
      }}
      title={<FormattedMessage {...messages.createDialogTitle} />}
      description={<FormattedMessage {...messages.createDialogDescription} />}
      errors={attempted ? [permissionsError] : []}
      failure={failure.notice}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.createKey} />}
      pending={create.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (!nameError && !permissionsError) create.start();
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.keyNameLabel)}
        placeholder={intl.formatMessage(messages.keyNamePlaceholder)}
        value={name}
        disabled={create.isPending}
        error={attempted ? nameError : undefined}
        onValueChange={setName}
      />
      <PermissionRows
        value={permissions}
        available={available}
        disabled={create.isPending}
        onChange={setPermissions}
      />
    </FormDialog>
  );
}

/** Changes what a key may do. */
export function EditApiKeyDialog({
  apiKey,
  available,
  onClose,
  onSave,
}: {
  apiKey: ApiKey;
  available: readonly string[];
  onClose: () => void;
  onSave: (permissions: string[]) => Promise<void>;
}) {
  const intl = useIntl();
  const [permissions, setPermissions] = useState<string[]>([...apiKey.permissions]);
  const [attempted, setAttempted] = useState(false);
  const failure = useFailureNotice();
  const save = useAction({
    onStart: failure.clear,
    run: () => onSave(permissions),
    onFail: (_input: void, reason) =>
      failure.show(intl.formatMessage(messages.updateFailed), errorReason(reason)),
  });
  const error =
    permissions.length > 0 ? undefined : intl.formatMessage(messages.permissionsMissing);

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
      title={<FormattedMessage {...messages.editTitle} />}
      description={apiKey.name}
      showDescription
      errors={attempted ? [error] : []}
      failure={failure.notice}
      note={<FormattedMessage {...messages.editDescription} />}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={save.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (!error) save.start();
      }}
    >
      <PermissionRows
        value={permissions}
        available={available}
        disabled={save.isPending}
        onChange={setPermissions}
      />
    </FormDialog>
  );
}

/** Asks before a key stops working. */
export function RevokeApiKeyDialog({
  apiKey,
  onClose,
  onRevoke,
}: {
  apiKey: ApiKey;
  onClose: () => void;
  onRevoke: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const revoke = useAction({
    onStart: failure.clear,
    run: onRevoke,
    onFail: (_input: void, error) =>
      failure.show(intl.formatMessage(messages.revokeFailed), errorReason(error)),
  });
  const owner = apiKey.owner
    ? [apiKey.owner.firstName, apiKey.owner.lastName].filter(Boolean).join(" ") ||
      apiKey.owner.email
    : null;

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={<FormattedMessage {...messages.revokeDialogTitle} values={{ name: apiKey.name }} />}
      description={<FormattedMessage {...messages.revokeDialogDescription} />}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={<FormattedMessage {...messages.revokeKey} />}
      icon={ProhibitIcon}
      destructive
      pending={revoke.isPending}
      failure={failure.notice}
      onConfirm={() => revoke.start()}
    >
      <DescriptionList frame="outline">
        <DescriptionItem label={<FormattedMessage {...messages.keyPrefix} />} mono>
          {apiKey.keyPrefix}…
        </DescriptionItem>
        <DescriptionItem label={<FormattedMessage {...messages.keyLastUsed} />}>
          {formatKeyDate(intl, apiKey.lastUsedAt, intl.formatMessage(messages.neverUsed))}
        </DescriptionItem>
        {owner ? (
          <DescriptionItem label={<FormattedMessage {...messages.keyOwner} />}>
            {owner}
          </DescriptionItem>
        ) : null}
      </DescriptionList>
    </ConfirmDialog>
  );
}
