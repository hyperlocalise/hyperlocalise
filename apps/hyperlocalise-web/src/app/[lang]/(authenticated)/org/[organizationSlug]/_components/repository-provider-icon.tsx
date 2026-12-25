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
import { siBitbucket, siGithub, siGitlab } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import type { ChatRepositoryProvider } from "@/packages/inbox/following-conversations/chat-repository";

const PROVIDER_ICONS = {
  github: siGithub,
  gitlab: siGitlab,
  bitbucket: siBitbucket,
} satisfies Record<ChatRepositoryProvider, typeof siGithub>;

/** The brand mark of a repository's git provider. */
export function RepositoryProviderIcon({
  provider,
  className,
}: {
  provider: ChatRepositoryProvider;
  className?: string;
}) {
  return <SimpleBrandIcon icon={PROVIDER_ICONS[provider]} colored className={className} />;
}
