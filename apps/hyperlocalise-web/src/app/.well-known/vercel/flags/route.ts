import { createFlagsDiscoveryEndpoint, getProviderData } from "flags/next";

import {
  releaseContentEditorAllFilesFlag,
  releaseQaSandboxVcrImageFlag,
  releaseSandboxVcrImageFlag,
} from "../../../../lib/flags/release-flags";
import { workspaceDomainsFlag } from "../../../../lib/flags/workspace-flags";

export const GET = createFlagsDiscoveryEndpoint(async () =>
  getProviderData({
    workspaceDomainsFlag,
    releaseContentEditorAllFilesFlag,
    releaseSandboxVcrImageFlag,
    releaseQaSandboxVcrImageFlag,
  }),
);
