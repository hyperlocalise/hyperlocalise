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
import { describe, expect, it } from "vite-plus/test";

import {
  failureCauseDetails,
  mainFailureCause,
  sumFailureCounts,
  workspaceKeyFailureCause,
} from "./failure-cause";

describe("failure counts", () => {
  it("adds up batches and names the most common cause", () => {
    const counts = sumFailureCounts([
      { model_timeout: 1, empty_answer: 1 },
      undefined,
      { model_timeout: 2 },
    ]);
    expect(counts).toEqual({ model_timeout: 3, empty_answer: 1 });
    expect(failureCauseDetails(counts)).toEqual({ cause: "model_timeout", failureCounts: counts });
  });

  it("gives equal counts to the first name, and nothing when no string failed", () => {
    expect(mainFailureCause({ validation_failed: 2, content_filtered: 2 })).toBe(
      "content_filtered",
    );
    expect(failureCauseDetails({})).toEqual({});
  });
});

describe("workspaceKeyFailureCause", () => {
  it("does not call the workspace's own key a problem on our side", () => {
    expect(workspaceKeyFailureCause("model_auth_failed")).toBe("provider_key_rejected");
    expect(workspaceKeyFailureCause("model_quota_exhausted")).toBe("provider_quota_exhausted");
    expect(workspaceKeyFailureCause("model_rate_limited")).toBe("model_rate_limited");
  });
});
