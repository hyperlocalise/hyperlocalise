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
import type { Reporter, TestModule } from "vite-plus/test/node";

const SHOWN_FILES = 10;

/** Prints how long each phase's files took, and the slowest files, after a run of more than one. */
export class SlowestFilesReporter implements Reporter {
  onTestRunEnd(testModules: ReadonlyArray<TestModule>) {
    const files = testModules.map((testModule) => {
      const { collectDuration, setupDuration, duration } = testModule.diagnostic();
      return {
        path: testModule.relativeModuleId,
        phase: testModule.project.name,
        milliseconds: collectDuration + setupDuration + duration,
      };
    });
    if (files.length < 2) {
      return;
    }

    const phases = new Map<string, { count: number; milliseconds: number }>();
    for (const { phase, milliseconds } of files) {
      const total = phases.get(phase) ?? { count: 0, milliseconds: 0 };
      phases.set(phase, {
        count: total.count + 1,
        milliseconds: total.milliseconds + milliseconds,
      });
    }

    // Files of the parallel phase overlap, so its sum is longer than the wait.
    console.log("\nTime of all files added up");
    for (const [phase, { count, milliseconds }] of phases) {
      console.log(`${seconds(milliseconds)}  ${phase} (${count} files)`);
    }
    console.log("\nSlowest files");
    for (const { path, milliseconds } of files
      .toSorted((a, b) => b.milliseconds - a.milliseconds)
      .slice(0, SHOWN_FILES)) {
      console.log(`${seconds(milliseconds)}  ${path}`);
    }
  }
}

function seconds(milliseconds: number) {
  return `${(milliseconds / 1000).toFixed(1).padStart(8)}s`;
}
