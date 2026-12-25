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
import { FloppyDiskIcon, PlusIcon, ProhibitIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import {
  JobsIcon,
  ProjectFilesIcon,
  ReportsIcon,
  TranslationMemoriesIcon,
} from "@/components/ui/app-icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Row } from "@/components/ui/layout/row";
import { OptionCheckbox, OptionRow, OptionSection } from "@/components/ui/option-row";
import { TypographyP } from "@/components/ui/typography";
import type { ApiKeyPermission } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { formatAccessTokenDate, type AccessTokenSummary } from "./access-token-lifecycle";
import { apiKeysPageContentMessages as messages } from "./api-keys-page-content.messages";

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
] as const;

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
  const cannotGive = (scope: string) => !available.includes(scope) && !value.includes(scope);
  const isLimited = RESOURCES.some(
    ({ read, write }) => cannotGive(read) || (write !== null && cannotGive(write)),
  );
  return (
    <OptionSection title={<FormattedMessage {...messages.permissionsLabel} />}>
      {RESOURCES.map(({ id, Icon, read, write }) => (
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

export function CreateApiKeyDialog({
  organizationSlug,
  available,
  onClose,
  onCreated,
}: {
  organizationSlug: string;
  available: readonly string[];
  onClose: () => void;
  /** The key is only known now, so show it once. */
  onCreated: (created: { name: string; key: string }) => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [name, setName] = useState("");
  // Everything the person may give, so that a first key works at once.
  const [permissions, setPermissions] = useState<string[]>([...available]);
  const [attempted, setAttempted] = useState(false);
  const create = useMutation({
    // Returns nothing, because what a mutation returns stays in the cache.
    mutationFn: async () => {
      const { apiKey } = await client.apiKey.create(organizationSlug, {
        name: name.trim(),
        permissions: permissions as ApiKeyPermission[],
      });
      onCreated({ name: name.trim(), key: apiKey.key });
    },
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
      failure={
        create.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.createFailed)}
            reason={goSvcErrorMessage(create.error, "")}
          />
        ) : null
      }
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.createKey} />}
      pending={create.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (!nameError && !permissionsError) create.mutate();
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

export function EditApiKeyDialog({
  organizationSlug,
  apiKey,
  available,
  onClose,
  onSaved,
}: {
  organizationSlug: string;
  apiKey: AccessTokenSummary;
  available: readonly string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [permissions, setPermissions] = useState<string[]>([...apiKey.permissions]);
  const [attempted, setAttempted] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      client.apiKey.update(organizationSlug, apiKey.id, permissions as ApiKeyPermission[]),
    onSuccess: onSaved,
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
      failure={
        save.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.updateFailed)}
            reason={goSvcErrorMessage(save.error, "")}
          />
        ) : null
      }
      note={<FormattedMessage {...messages.editDescription} />}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={save.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (!error) save.mutate();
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

export function RevokeApiKeyDialog({
  organizationSlug,
  apiKey,
  onClose,
  onRevoked,
}: {
  organizationSlug: string;
  apiKey: AccessTokenSummary;
  onClose: () => void;
  onRevoked: () => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const revoke = useMutation({
    mutationFn: () => client.apiKey.revoke(organizationSlug, apiKey.id),
    onSuccess: onRevoked,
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
      failure={
        revoke.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.revokeFailed)}
            reason={goSvcErrorMessage(revoke.error, "")}
          />
        ) : null
      }
      onConfirm={() => revoke.mutate()}
    >
      <DescriptionList frame="outline">
        <DescriptionItem label={<FormattedMessage {...messages.keyPrefix} />} mono>
          {apiKey.keyPrefix}…
        </DescriptionItem>
        <DescriptionItem label={<FormattedMessage {...messages.keyLastUsed} />}>
          {formatAccessTokenDate(intl, apiKey.lastUsedAt, intl.formatMessage(messages.neverUsed))}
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
