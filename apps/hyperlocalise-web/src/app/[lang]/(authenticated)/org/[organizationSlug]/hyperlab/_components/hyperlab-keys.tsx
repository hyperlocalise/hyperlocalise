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
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useState } from "react";
import Link from "next/link";
import { ArrowSquareOutIcon, PlusIcon, ProhibitIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { CopyOnceDialog } from "@/components/ui/copy-once-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Text, TypographyP } from "@/components/ui/typography";

import { HYPERLOCALISE_DOCS_ORIGIN } from "@/packages/workspace/connecting-agents/developer-resource-urls";
import {
  HyperlabRequestError,
  hyperlabQueryKeys,
  readHyperlabJson,
  useHyperlabClient,
  type HyperlabClientKey,
} from "./hyperlab-api";
import { hyperlabKeysMessages as messages } from "./hyperlab-keys.messages";
import {
  HyperlabEmptyState,
  HyperlabLoadError,
  HyperlabLoadingRows,
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "./hyperlab-ui";

const KEY_NAME_MAX_LENGTH = 128;
const HYPERLAB_KEY_GUIDE_URL = `${HYPERLOCALISE_DOCS_ORIGIN}/platform/hyperlab#for-developers`;

export function useHyperlabKeysQuery(organizationSlug: string, enabled: boolean) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: hyperlabQueryKeys.keys(organizationSlug),
    enabled,
    queryFn: async () => {
      const response = await client.keys.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ keys: HyperlabClientKey[] }>(
        response,
        intl.formatMessage(messages.loadFailed),
      );
      return body.keys;
    },
  });
}

export function ApiKeyStatusBadge({ revoked }: { revoked: boolean }) {
  return revoked ? (
    <StatusBadge status="stopped">
      <FormattedMessage {...messages.statusRevoked} />
    </StatusBadge>
  ) : (
    <StatusBadge status="done">
      <FormattedMessage {...messages.statusActive} />
    </StatusBadge>
  );
}

function KeyDate({ value }: { value: string | null }) {
  const intl = useIntl();
  return value ? (
    <time dateTime={value} className="whitespace-nowrap tabular-nums">
      {intl.formatDate(value, { dateStyle: "medium" })}
    </time>
  ) : (
    <FormattedMessage {...messages.neverUsed} />
  );
}

export function HyperlabKeysSection({
  organizationSlug,
  canWrite,
  onCreate,
}: {
  organizationSlug: string;
  canWrite: boolean;
  onCreate: () => void;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const [revoking, setRevoking] = useState<HyperlabClientKey | null>(null);
  const keysQuery = useHyperlabKeysQuery(organizationSlug, true);
  const keys = keysQuery.data;

  let body;
  if (keysQuery.isPending) {
    body = <HyperlabLoadingRows rows={3} />;
  } else if (!keys) {
    body = <HyperlabLoadError error={keysQuery.error} onRetry={() => void keysQuery.refetch()} />;
  } else if (keys.length === 0) {
    body = (
      <HyperlabEmptyState
        scene="memory"
        title={<FormattedMessage {...messages.emptyTitle} />}
        description={
          <FormattedMessage {...(canWrite ? messages.emptyDescription : messages.emptyReadOnly)} />
        }
        action={
          canWrite ? (
            <Button type="button" size="sm" onClick={onCreate}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.create} />
            </Button>
          ) : null
        }
      />
    );
  } else {
    body = (
      <HyperlabTable
        headers={[
          <FormattedMessage key="name" {...messages.columnName} />,
          <FormattedMessage key="prefix" {...messages.columnPrefix} />,
          <FormattedMessage key="created" {...messages.columnCreated} />,
          <FormattedMessage key="used" {...messages.columnLastUsed} />,
          <FormattedMessage key="status" {...messages.columnStatus} />,
          <span key="actions" className="relative">
            <VisuallyHidden>
              <FormattedMessage {...messages.columnActions} />
            </VisuallyHidden>
          </span>,
        ]}
      >
        {keys.map((key) => (
          <HyperlabTableRow key={key.id} flash={done.labelAt(key.id) !== null}>
            <HyperlabTableCell>
              <Text tagName="span" weight="medium" breakBehavior="word" size="inherit">
                {key.name}
              </Text>
            </HyperlabTableCell>
            <HyperlabTableCell>
              <code className="font-mono text-xs text-muted-foreground">{key.keyPrefix}…</code>
            </HyperlabTableCell>
            <HyperlabTableCell>
              <KeyDate value={key.createdAt} />
            </HyperlabTableCell>
            <HyperlabTableCell>
              <KeyDate value={key.lastUsedAt} />
            </HyperlabTableCell>
            <HyperlabTableCell>
              <ApiKeyStatusBadge revoked={key.revokedAt !== null} />
            </HyperlabTableCell>
            <HyperlabTableCell align="end">
              {canWrite && !key.revokedAt ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  tone="critical"
                  aria-label={intl.formatMessage(messages.revokeLabel, { name: key.name })}
                  onClick={() => setRevoking(key)}
                >
                  <FormattedMessage {...messages.revoke} />
                </Button>
              ) : null}
            </HyperlabTableCell>
          </HyperlabTableRow>
        ))}
      </HyperlabTable>
    );
  }

  return (
    <Rows tagName="section" spacing="1.5u" data-testid="hyperlab-keys">
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.intro} />
      </TypographyP>
      {/* A failed refresh keeps the list, so a revoke dialog stays open over it. */}
      {keys && keysQuery.isError ? (
        <HyperlabLoadError
          size="compact"
          error={keysQuery.error}
          onRetry={() => void keysQuery.refetch()}
        />
      ) : null}
      {body}
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.copyNote} />
        </TypographyP>
        <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto">
          <ViewHyperlabFlagsLink organizationSlug={organizationSlug} />
          <Button
            size="sm"
            variant="link"
            render={<a href={HYPERLAB_KEY_GUIDE_URL} target="_blank" rel="noreferrer" />}
          >
            <FormattedMessage {...messages.guide} />
            <ArrowSquareOutIcon data-icon="inline-end" />
          </Button>
        </Row>
      </Row>
      {revoking ? (
        <RevokeHyperlabKeyDialog
          key={revoking.id}
          organizationSlug={organizationSlug}
          apiKey={revoking}
          onClose={() => setRevoking(null)}
          onRevoked={() =>
            done.show(
              intl.formatMessage(messages.revokedToast, { name: revoking.name }),
              revoking.id,
            )
          }
        />
      ) : null}
    </Rows>
  );
}

export function ViewHyperlabFlagsLink({ organizationSlug }: { organizationSlug: string }) {
  return (
    <Button
      size="sm"
      variant="link"
      render={<Link href={buildHyperlabPath(organizationSlug, "flags")} />}
    >
      <FormattedMessage {...messages.viewFlags} />
    </Button>
  );
}

type RevealedKey = { name: string; prefix: string; secret: string };

/**
 * Creates a key and shows its secret once. The secret lives only in this component's state: not
 * in the query or mutation cache, a store, storage, the URL or a toast. Closing drops it.
 */
export function CreateHyperlabKeyDialog({
  organizationSlug,
  onClose,
}: {
  organizationSlug: string;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const [name, setName] = useState("");
  const [revealed, setRevealed] = useState<RevealedKey | null>(null);
  const [attempted, setAttempted] = useState(false);

  const createMutation = useMutation({
    // Returns nothing, because what a mutation returns stays in the cache.
    mutationFn: async () => {
      const response = await client.keys.$post({
        param: { organizationSlug },
        json: { name: name.trim() },
      });
      const { key } = await readHyperlabJson<{ key: HyperlabClientKey & { secret: string } }>(
        response,
        intl.formatMessage(messages.createFailed),
      );
      setRevealed({ name: key.name, prefix: key.keyPrefix, secret: key.secret });
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.keys(organizationSlug) }),
  });

  if (revealed) {
    return (
      <CopyOnceDialog
        title={<FormattedMessage {...messages.revealTitle} />}
        description={
          <FormattedMessage
            {...messages.revealNote}
            values={{ prefix: <code>{revealed.prefix}</code> }}
          />
        }
        label={revealed.name}
        value={revealed.secret}
        copyLabel={<FormattedMessage {...messages.copy} />}
        dismissDescription={
          <FormattedMessage {...messages.dismissDescription} values={{ name: revealed.name }} />
        }
        onClose={onClose}
      />
    );
  }

  const nameError = name.trim() ? undefined : intl.formatMessage(messages.nameMissing);
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        // The request may still make a key, and this dialog is the only place that can show it.
        if (!open && !createMutation.isPending) onClose();
      }}
      title={<FormattedMessage {...messages.create} />}
      description={<FormattedMessage {...messages.createDescription} />}
      showDescription
      failure={
        createMutation.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.createFailedTitle)}
            reason={
              createMutation.error instanceof HyperlabRequestError
                ? createMutation.error.message
                : intl.formatMessage(messages.createFailed)
            }
          />
        ) : null
      }
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.createSubmit} />}
      pending={createMutation.isPending}
      onSubmit={() => {
        setAttempted(true);
        if (!nameError) createMutation.mutate();
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={name}
        maxLength={KEY_NAME_MAX_LENGTH}
        disabled={createMutation.isPending}
        error={attempted ? nameError : undefined}
        onValueChange={setName}
      />
    </FormDialog>
  );
}

export function RevokeHyperlabKeyDialog({
  organizationSlug,
  apiKey,
  onClose,
  onRevoked,
}: {
  organizationSlug: string;
  apiKey: HyperlabClientKey;
  onClose: () => void;
  /** Runs once the list has the key's new status. */
  onRevoked: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const revokeMutation = useMutation({
    mutationFn: async () => {
      const response = await client.keys[":keyId"].$delete({
        param: { organizationSlug, keyId: apiKey.id },
      });
      await readHyperlabJson(response, intl.formatMessage(messages.revokeFailedDescription));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.keys(organizationSlug) });
      onRevoked();
      onClose();
    },
    // After a failure too: the list must show the status the server has, never a guess.
    onError: () =>
      queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.keys(organizationSlug) }),
  });

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={<FormattedMessage {...messages.revokeTitle} values={{ name: apiKey.name }} />}
      description={<FormattedMessage {...messages.revokeDescription} />}
      cancelLabel={<FormattedMessage {...messages.cancel} />}
      confirmLabel={<FormattedMessage {...messages.revokeConfirm} />}
      icon={ProhibitIcon}
      destructive
      pending={revokeMutation.isPending}
      warning={<FormattedMessage {...messages.revokeAdvice} />}
      failure={
        revokeMutation.error ? (
          <FailureNotice
            title={intl.formatMessage(messages.revokeFailedTitle)}
            reason={
              revokeMutation.error instanceof HyperlabRequestError &&
              revokeMutation.error.status < 500
                ? revokeMutation.error.message
                : intl.formatMessage(messages.revokeFailedDescription)
            }
          />
        ) : null
      }
      onConfirm={() => revokeMutation.mutate()}
    >
      <DescriptionList frame="outline">
        <DescriptionItem label={<FormattedMessage {...messages.columnPrefix} />} mono>
          {apiKey.keyPrefix}…
        </DescriptionItem>
        <DescriptionItem label={<FormattedMessage {...messages.columnLastUsed} />}>
          <KeyDate value={apiKey.lastUsedAt} />
        </DescriptionItem>
      </DescriptionList>
    </ConfirmDialog>
  );
}
