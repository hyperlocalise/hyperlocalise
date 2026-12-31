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
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useRouter } from "next/navigation";
import { useIntl } from "react-intl";

import { HyperlabAudienceLibrary as AudienceLibrary } from "@/packages/hyperlab/browsing-library/audience-library";
import { HyperlabFlagLibrary as FlagLibrary } from "@/packages/hyperlab/browsing-library/flag-library";
import { buildHyperlabKeysPath } from "@/components/app-shell/navigation-config";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import { createFlagDialogMessages } from "@/packages/hyperlab/editing-flags/create-flag-dialog.messages";

import { hyperlabQueryKeys, readHyperlabJson, useHyperlabClient } from "./hyperlab-api";
import { libraryPaths } from "./hyperlab-links";
import { loadedFrom, useHyperlabAudiencesQuery, useHyperlabFlagsQuery } from "./hyperlab-queries";
import { SearchMatch } from "@/components/ui/search-match";

type LibraryProps = {
  organizationSlug: string;
  /** Set inside a project's Releases. The library still lists the whole workspace. */
  projectId?: string;
  canWrite: boolean;
  /** The views of the page around it, and what goes below them. */
  views?: ReactNode;
  note?: ReactNode;
};

export function HyperlabAudienceLibrary({
  organizationSlug,
  projectId,
  canWrite,
  views,
  note,
}: LibraryProps) {
  const paths = libraryPaths(organizationSlug, "audiences", projectId);
  return (
    <AudienceLibrary
      audiences={loadedFrom(useHyperlabAudiencesQuery(organizationSlug))}
      projectId={projectId}
      views={views}
      note={note}
      createLink={canWrite ? <OrgNavLink href={paths.item("new")} /> : null}
      renderAudienceLink={({ id, name }) => (
        <OrgNavLink
          href={paths.item(id)}
          className="font-medium break-words underline-offset-4 hover:underline"
        >
          <SearchMatch text={name} />
        </OrgNavLink>
      )}
    />
  );
}

export function HyperlabFlagLibrary({
  organizationSlug,
  projectId,
  canWrite,
  views,
  note,
}: LibraryProps) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const paths = libraryPaths(organizationSlug, "flags", projectId);

  async function createFlag(json: {
    key: string;
    kind: HyperlabFlag["kind"];
    description?: string;
  }) {
    const response = await client.flags.$post({ param: { organizationSlug }, json });
    const { flag } = await readHyperlabJson<{ flag: HyperlabFlag }>(
      response,
      intl.formatMessage(createFlagDialogMessages.createFlagFailed),
    );
    await queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.flags(organizationSlug) });
    router.push(paths.item(flag.id));
  }

  return (
    <FlagLibrary
      flags={loadedFrom(useHyperlabFlagsQuery(organizationSlug))}
      projectId={projectId}
      views={views}
      note={note}
      onCreate={canWrite ? createFlag : null}
      keysLink={<OrgNavLink href={buildHyperlabKeysPath(organizationSlug)} />}
      renderFlagLink={({ id, key }) => (
        <OrgNavLink
          href={paths.item(id)}
          className="font-mono text-xs font-medium wrap-anywhere underline-offset-4 hover:underline"
        >
          <SearchMatch text={key} />
        </OrgNavLink>
      )}
    />
  );
}
