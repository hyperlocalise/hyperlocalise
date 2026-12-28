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
import { useQuery } from "@tanstack/react-query";

import { readApiResponseError } from "@/lib/api-error";
import {
  CredentialField,
  type WorkflowCredential,
} from "@/packages/workflows/setting-up-steps/credential-field";

/** Loads and saves the workspace's workflow credentials. */
export function WorkspaceCredentialField({
  organizationSlug,
  value,
  onChange,
}: {
  organizationSlug: string;
  value?: string;
  onChange: (id: string) => void;
}) {
  const path = `/api/orgs/${encodeURIComponent(organizationSlug)}/visual-workflows/credentials`;
  const query = useQuery({
    queryKey: ["workflow-credentials", organizationSlug],
    queryFn: async () => {
      const response = await fetch(path, { credentials: "include" });
      if (!response.ok) throw await readApiResponseError(response, "Couldn't load credentials");
      return ((await response.json()) as { credentials: WorkflowCredential[] }).credentials;
    },
  });

  return (
    <CredentialField
      credentials={query.data ?? []}
      loadFailed={query.isError}
      value={value}
      onChange={onChange}
      onSave={async (credential) => {
        const response = await fetch(path, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(credential),
        });
        if (!response.ok) throw await readApiResponseError(response, "Couldn't save credential");
        const saved = (await response.json()) as { credential: { id: string } };
        void query.refetch();
        return saved.credential.id;
      }}
    />
  );
}
