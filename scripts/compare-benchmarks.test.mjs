import assert from "node:assert/strict";
import { test } from "node:test";

import { compareBenchmarks, parseBenchmarks, report } from "./compare-benchmarks.mjs";

const verdicts = (before, after) =>
  compareBenchmarks(new Map([["save", before]]), new Map([["save", after]])).map(({ verdict }) => verdict);

test("reads every sample of each benchmark", () => {
  const output = `2026/12/22 21:20:49 INFO auth ok GET /v1/orgs
goos: linux
pkg: github.com/hyperlocalise/hyperlocalise/apps/go-svc
BenchmarkDatabaseEditorSave/save/people=16-4         \t       5\t  41507872 ns/op
BenchmarkDatabaseEditorSave/save/people=16-4         \t       5\t  41000000 ns/op
pkg: github.com/hyperlocalise/hyperlocalise/internal/i18n/qavalidate
BenchmarkGlossaryFindingsByGlossarySize/terms=100-4 \t 5 \t 1234.5 ns/op \t 12 B/op \t 3 allocs/op
PASS`;
  assert.deepEqual(
    [...parseBenchmarks(output)],
    [
      ["apps/go-svc DatabaseEditorSave/save/people=16", [41507872, 41000000]],
      ["internal/i18n/qavalidate GlossaryFindingsByGlossarySize/terms=100", [1234.5]],
    ],
  );
});

test("reports a change of more than 20% that every sample shows", () => {
  assert.deepEqual(verdicts([100, 101, 102], [130, 131, 132]), ["slower"]);
  assert.deepEqual(verdicts([130, 131, 132], [100, 101, 102]), ["faster"]);
  assert.deepEqual(verdicts([100, 101, 102], [115, 116, 117]), ["same"]);
  // One slow sample before, so the machine may be the reason.
  assert.deepEqual(verdicts([100, 101, 140], [130, 131, 132]), ["same"]);
});

test("does not fail for a benchmark that only one side has", () => {
  const changes = compareBenchmarks(new Map([["old", [1]]]), new Map([["new", [1]]]));
  assert.deepEqual(changes.map(({ name, verdict }) => [name, verdict]), [["new", "new"], ["old", "removed"]]);
});

test("puts slower benchmarks first", () => {
  const before = new Map([["a", [1e6]], ["b", [2e9]]]);
  const after = new Map([["a", [1e6]], ["b", [3e9]]]);
  const text = report(compareBenchmarks(before, after));
  assert.match(text, /^1 slower, 0 faster, 1 about the same\./);
  assert.match(text, /\| b \| 2\.00 s \| 3\.00 s \| \+50% \| slower \|\n\| a \|/);
});
