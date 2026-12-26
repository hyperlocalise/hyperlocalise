import { expect, test } from "vite-plus/test";

import { captureOf } from "../test/capture";

import { buildPage, pageKeysOf } from "./build-page";
import { INITIAL_EDITS } from "./edits";
import type { Binding } from "./match-strings";

const bind = (captureId: number, key: string, filePath: string | null = "en.json"): Binding => ({
  captureId,
  text: "",
  key,
  filePath,
  candidates: [],
});
const html = (built: { files: Record<string, string> }) => built.files["index.html"]!;

test("hides text that is not a string, form labels included", () => {
  const capture = captureOf(
    `<p data-hl-capture-id="1">Pay now</p><p data-hl-capture-id="2">Jane <b>Example</b></p>
     <input data-hl-capture-id="3" placeholder="Jane"><input type="button" value="Account 8841">`,
  );
  const page = html(buildPage(capture, INITIAL_EDITS, [bind(1, "pay")], "Account"));
  expect(page).toContain("Pay now");
  expect(page).toContain("Xxxx <b>Xxxxxxx</b>");
  expect(page).not.toMatch(/Jane|Example|8841/);
});

test("names nodes after their string, so the next capture gives the same names", () => {
  const first = buildPage(
    captureOf(`<p data-hl-capture-id="1">A</p><p data-hl-capture-id="2">A</p>`),
    INITIAL_EDITS,
    [bind(1, "a"), bind(2, "a", null)],
    "",
  );
  const second = buildPage(
    captureOf(`<i data-hl-capture-id="7">B</i><p data-hl-capture-id="8">A</p>`),
    INITIAL_EDITS,
    [bind(7, "b"), bind(8, "a")],
    "",
  );
  expect(second.nodes[1]).toEqual(first.nodes[0]);
  expect(first.nodes[0]).toMatchObject({ key: "a", sourcePath: "en.json" });
  expect(first.nodes[1]).not.toHaveProperty("sourcePath");
  expect(new Set(first.nodes.map(({ id }) => id)).size).toBe(2);
  expect(html(first)).toContain(`data-hl-node="${first.nodes[0]!.id}"`);
});

test("says which strings the page itself cannot show", () => {
  const capture = captureOf(`<p data-hl-capture-id="1">A</p>`);
  const page = buildPage(capture, INITIAL_EDITS, [bind(1, "a"), bind(9, "in-shadow-root")], "");
  expect([...page.bound]).toEqual([1]);
  expect(page.nodes).toHaveLength(1);
});

test("hides everything inside a hidden part, a string of the project too", () => {
  const capture = captureOf(
    `<div data-hl-capture-id="1"><p data-hl-capture-id="2">Balance</p>
      <svg data-hl-capture-id="3"><path d="M0 0"/></svg><img data-hl-capture-id="4" src="hl-asset-1"></div>`,
    { resources: [{ token: "hl-asset-1", kind: "image", base64: "AAAA" }] },
  );
  const built = buildPage(
    capture,
    { ...INITIAL_EDITS, hideOtherText: false, hidden: [1] },
    [bind(2, "balance")],
    "",
  );
  expect(html(built)).not.toMatch(/Balance|<path/);
  expect(built.tokens).toEqual([]);
});

test("leaves out removed parts and what they use", () => {
  const capture = captureOf(
    `<div data-hl-capture-id="1"><p data-hl-capture-id="2">A</p><img src="hl-asset-1"></div>`,
    { resources: [{ token: "hl-asset-1", kind: "image", base64: "AAAA" }] },
  );
  const built = buildPage(capture, { ...INITIAL_EDITS, removed: [1] }, [bind(2, "a")], "");
  expect(built.nodes).toEqual([]);
  expect(built.tokens).toEqual([]);
});

test("covers in the screenshot what is hidden on the page, and form values always", () => {
  const box = (x: number) => ({ x, y: 0, width: 10, height: 10 });
  const capture = captureOf("");
  capture.measure = {
    ...capture.measure,
    texts: [
      { id: 1, text: "Pay now", boxes: [box(1)] },
      { id: 2, text: "Jane", boxes: [box(2)] },
    ],
    values: [box(3)],
    opaque: [box(4)],
  };
  const covers = (edits: Partial<typeof INITIAL_EDITS>) =>
    buildPage(capture, { ...INITIAL_EDITS, ...edits }, [bind(1, "pay")], "").covers.map(
      ({ x }) => x,
    );
  expect(new Set(covers({}))).toEqual(new Set([2, 3, 4]));
  expect(covers({ hideOtherText: false, coverEmbeds: false })).toEqual([3]);
  expect(new Set(covers({ hidden: [1] }))).toEqual(new Set([1, 2, 3, 4]));
});

test("reads the keys the page names itself", () => {
  const capture = captureOf(`<p data-hl-node="x-1" data-hl-capture-id="5">A</p>`, {
    nodes: [{ id: "x-1", key: "a" }],
  });
  expect(pageKeysOf(capture).get(5)).toMatchObject({ key: "a" });
});
