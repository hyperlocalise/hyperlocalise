import { createFlagsDiscoveryEndpoint, getProviderData } from "flags/next";

import {
  releaseContentEditorAllFilesFlag,
  releaseQaSandboxVcrImageFlag,
  releaseSandboxVcrImageFlag,
} from "../../../../lib/flags/release-flags";

export const GET = createFlagsDiscoveryEndpoint(async () =>
  getProviderData({
    releaseContentEditorAllFilesFlag,
    releaseSandboxVcrImageFlag,
    releaseQaSandboxVcrImageFlag,
  }),
);
