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
import type { GoSvcEvalsApi } from "@/lib/go-svc/go-svc-evals-api";
import type { NewEval } from "@/packages/ai/comparing-versions/eval";

/**
 * Creates what a new eval needs and starts it. It keeps what it has created, so trying again after a
 * failure uses the same test set and versions instead of making them twice.
 */
export class EvalStarter {
  private readonly created = new Map<string, Promise<string>>();

  constructor(
    private readonly evals: Pick<GoSvcEvalsApi, "createTestSet" | "createVersion" | "startRun">,
    private readonly organizationSlug: string,
  ) {}

  /** Gives the ID of the run. */
  async start({ testSet, baseline, candidate }: NewEval): Promise<string> {
    const { evals, organizationSlug } = this;
    // The strings come first: with too few of them there is no eval, and no version to leave behind.
    const testSetId =
      testSet.id ??
      (await this.once(testSet, async () => {
        const { id: _, ...body } = testSet;
        return (await evals.createTestSet(organizationSlug, body)).testSet.id;
      }));
    const versionId = async (version: NewEval["baseline"]) =>
      version.id ??
      (await this.once(version, async () => {
        const { id: _, ...body } = version;
        return (await evals.createVersion(organizationSlug, body)).version.id;
      }));
    const baselineVersionId = await versionId(baseline);
    const candidateVersionId = await versionId(candidate);
    const { run } = await evals.startRun(organizationSlug, {
      testSetId,
      baselineVersionId,
      candidateVersionId,
    });
    return run.id;
  }

  private once(what: object, create: () => Promise<string>): Promise<string> {
    const key = JSON.stringify(what);
    const earlier = this.created.get(key);
    if (earlier) return earlier;
    const id = create();
    this.created.set(key, id);
    id.catch(() => this.created.delete(key));
    return id;
  }
}
