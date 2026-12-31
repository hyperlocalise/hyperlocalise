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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { FormattedMessage, useIntl } from "react-intl";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { CreateHyperlabKeyDialog } from "@/packages/hyperlab/managing-keys/create-key-dialog";
import type { HyperlabClientKey } from "@/packages/hyperlab/managing-keys/key";
import { HyperlabKeysSection } from "@/packages/hyperlab/managing-keys/keys-section";
import { RevokeHyperlabKeyDialog } from "@/packages/hyperlab/managing-keys/revoke-key-dialog";
import { createKeyDialogMessages } from "@/packages/hyperlab/managing-keys/create-key-dialog.messages";
import { revokeKeyDialogMessages } from "@/packages/hyperlab/managing-keys/revoke-key-dialog.messages";

import { hyperlabQueryKeys, readHyperlabJson, useHyperlabClient } from "./hyperlab-api";
import { loadedFrom } from "./hyperlab-queries";
import { hyperlabKeysMessages as messages } from "./hyperlab-keys.messages";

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

/** Lists the keys, with the dialog that revokes one. */
export function WorkspaceHyperlabKeysSection({
  organizationSlug,
  canWrite,
  onCreate,
}: {
  organizationSlug: string;
  canWrite: boolean;
  onCreate: () => void;
}) {
  const { revoke, reload } = useKeyChanges(organizationSlug);
  return (
    <HyperlabKeysSection
      keys={loadedFrom(useHyperlabKeysQuery(organizationSlug, true))}
      canWrite={canWrite}
      onCreate={onCreate}
      onRevoke={revoke}
      onReload={reload}
      flagsLink={<ViewHyperlabFlagsLink organizationSlug={organizationSlug} />}
    />
  );
}

export function ViewHyperlabFlagsLink({ organizationSlug }: { organizationSlug: string }) {
  return (
    <Button
      size="sm"
      variant="link"
      render={<OrgNavLink href={buildHyperlabPath(organizationSlug, "flags")} />}
    >
      <FormattedMessage {...messages.viewFlags} />
    </Button>
  );
}

export function WorkspaceCreateHyperlabKeyDialog({
  organizationSlug,
  onClose,
}: {
  organizationSlug: string;
  onClose: () => void;
}) {
  const { create, reload } = useKeyChanges(organizationSlug);
  return <CreateHyperlabKeyDialog onCreate={create} onReload={reload} onClose={onClose} />;
}

export function WorkspaceRevokeHyperlabKeyDialog({
  organizationSlug,
  apiKey,
  onClose,
  onRevoked,
}: {
  organizationSlug: string;
  apiKey: HyperlabClientKey;
  onClose: () => void;
  onRevoked: () => void;
}) {
  const { revoke, reload } = useKeyChanges(organizationSlug);
  return (
    <RevokeHyperlabKeyDialog
      apiKey={apiKey}
      onRevoke={() => revoke(apiKey.id)}
      onReload={reload}
      onClose={onClose}
      onRevoked={onRevoked}
    />
  );
}

function useKeyChanges(organizationSlug: string) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  return {
    /** Not a mutation: what one returns stays in the cache, and this returns the secret. */
    create: async (name: string) => {
      const response = await client.keys.$post({ param: { organizationSlug }, json: { name } });
      const { key } = await readHyperlabJson<{ key: HyperlabClientKey & { secret: string } }>(
        response,
        intl.formatMessage(createKeyDialogMessages.createFailed),
      );
      return key;
    },
    revoke: async (keyId: string) =>
      readHyperlabJson(
        await client.keys[":keyId"].$delete({ param: { organizationSlug, keyId } }),
        intl.formatMessage(revokeKeyDialogMessages.revokeFailedDescription),
      ),
    reload: () =>
      queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.keys(organizationSlug) }),
  };
}
