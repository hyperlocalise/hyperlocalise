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
import { useQuery } from "@tanstack/react-query";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

/** The workspace's members, to filter Contributors by and for their pictures. Someone who left is not among them. */
export function useReportPeople(organizationSlug: string, enabled: boolean) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: ["org-members", organizationSlug, "reports"],
    queryFn: () => client.member.list(organizationSlug),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}
