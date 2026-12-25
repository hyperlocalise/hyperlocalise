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
import type { QueryClient } from "@tanstack/react-query";
import type { MessageDescriptor } from "react-intl";
import type { SimpleIcon } from "simple-icons";

import type {
  ContentEditorPushCandidate,
  ContentEditorPushItem,
  ContentEditorPushTool,
} from "@/packages/content-editor/pushing-to-tools/push-tool";

type FileQuery<T> = {
  queryKey: (
    organizationSlug: string,
    projectId: string,
    sourcePath?: string | null,
  ) => readonly unknown[];
  fetch: (input: {
    organizationSlug: string;
    projectId: string;
    sourcePath?: string | null;
  }) => Promise<T[]>;
};

/** All that differs between the tools that the content editor pushes to. */
export type ContentEditorPushConnector<
  Item extends ContentEditorPushItem = ContentEditorPushItem,
  Candidate extends ContentEditorPushCandidate = ContentEditorPushCandidate,
> = ContentEditorPushTool<Item, Candidate> & {
  logo: { src: string } | { icon: SimpleIcon };
  /** Leave it out when the queries check the path themselves. */
  isSourcePath?: (sourcePath: string) => boolean;
  /** The automations that read this file. The button shows when there is one. */
  ingestCandidates: FileQuery<{ automationId: string; name: string }>;
  pushCandidates: FileQuery<Candidate>;
  items: {
    queryKey: (organizationSlug: string, automationId: string) => readonly unknown[];
    fetch: (input: { organizationSlug: string; automationId: string }) => Promise<Item[]>;
  };
  messages: {
    button: MessageDescriptor;
    queued: MessageDescriptor;
    failed: MessageDescriptor;
  };
  queuePush: (input: {
    organizationSlug: string;
    automationId: string;
    sourcePaths: string[];
  }) => Promise<unknown>;
  invalidate: (queryClient: QueryClient, organizationSlug: string, projectId: string) => void;
};
