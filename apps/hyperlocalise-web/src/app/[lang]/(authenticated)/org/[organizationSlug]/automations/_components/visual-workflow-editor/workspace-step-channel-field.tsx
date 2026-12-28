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
import type { ComponentProps } from "react";

import { StepChannelField } from "@/packages/workflows/setting-up-steps/step-channel-field";

import { useSlackChannelOptions } from "./slack-channel-options";

/** Loads the workspace's Slack channels for the channel of a step. */
export function WorkspaceStepChannelField({
  organizationSlug,
  ...field
}: Omit<ComponentProps<typeof StepChannelField>, "channels"> & { organizationSlug?: string }) {
  const channels = useSlackChannelOptions(organizationSlug).data ?? [];
  return <StepChannelField {...field} channels={channels} />;
}
