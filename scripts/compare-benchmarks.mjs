/**
 * Compares two outputs of `go test -bench` with several samples of each benchmark, and fails when
 * a benchmark got slower. Prints a Markdown table.
 *
 * Usage: node scripts/compare-benchmarks.mjs before.txt after.txt
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const limit = 1.2;

/** Returns the samples of each benchmark in nanoseconds, by package and name. */
export function parseBenchmarks(output) {
  const samples = new Map();
  let pkg = "";
  for (const line of output.split("\n")) {
    pkg = line.match(/^pkg: \S+?\/(?=apps\/|internal\/)(\S+)/)?.[1] ?? pkg;
    // Go adds the number of CPUs to the name: BenchmarkSave/people=4-8.
    const result = line.match(/^Benchmark(\S+?)(?:-\d+)?\s+\d+\s+([\d.]+) ns\/op/);
    if (!result) continue;
    const name = `${pkg} ${result[1]}`;
    samples.set(name, [...(samples.get(name) ?? []), Number(result[2])]);
  }
  return samples;
}

const median = (values) => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/**
 * Compares the medians. A benchmark is slower or faster only when the medians are more than 20%
 * apart and no sample of one side reaches the other side, so one slow moment on the machine is not
 * reported.
 */
export function compareBenchmarks(before, after) {
  const changes = [];
  for (const [name, samples] of after) {
    const earlier = before.get(name);
    if (!earlier) {
      changes.push({ name, after: median(samples), verdict: "new" });
      continue;
    }
    const ratio = median(samples) / median(earlier);
    let verdict = "same";
    if (ratio > limit && Math.min(...samples) > Math.max(...earlier)) verdict = "slower";
    if (ratio < 1 / limit && Math.max(...samples) < Math.min(...earlier)) verdict = "faster";
    changes.push({ name, before: median(earlier), after: median(samples), ratio, verdict });
  }
  for (const [name, samples] of before) {
    if (!after.has(name)) changes.push({ name, before: median(samples), verdict: "removed" });
  }
  return changes;
}

const time = (ns) => {
  if (ns === undefined) return "";
  const [size, unit] = [[1e9, "s"], [1e6, "ms"], [1e3, "µs"], [1, "ns"]].find(([size]) => ns >= size) ?? [1, "ns"];
  return `${(ns / size).toPrecision(3)} ${unit}`;
};

/** Returns the changes as Markdown, with the benchmarks that changed first. */
export function report(changes) {
  const table = (rows) =>
    [
      "| Benchmark | Before | After | Change | |",
      "| --- | ---: | ---: | ---: | --- |",
      ...rows.map(({ name, before, after, ratio, verdict }) => {
        const percent = ratio === undefined ? "" : `${ratio >= 1 ? "+" : ""}${Math.round((ratio - 1) * 100)}%`;
        return `| ${name} | ${time(before)} | ${time(after)} | ${percent} | ${verdict === "same" ? "" : verdict} |`;
      }),
    ].join("\n");
  const count = (verdict) => changes.filter((change) => change.verdict === verdict).length;
  const order = ["slower", "faster", "removed", "new", "same"];
  const sorted = changes.toSorted((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict));
  return `${count("slower")} slower, ${count("faster")} faster, ${count("same")} about the same.\n\n${table(sorted)}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [before, after] = process.argv.slice(2).map((path) => parseBenchmarks(readFileSync(path, "utf8")));
  if (!after?.size) {
    console.error("The second file has no benchmark results.");
    process.exit(2);
  }
  const changes = compareBenchmarks(before, after);
  process.stdout.write(report(changes));
  if (changes.some(({ verdict }) => verdict === "slower")) process.exitCode = 1;
}
