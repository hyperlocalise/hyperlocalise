import { expect, test } from "vite-plus/test";

import { formatJsonValue, parseJsonText, parseOptionalJsonText } from "./hyperlab-json";

test("reads any JSON value", () => {
  expect(parseJsonText('{"a":[1,{"a":"}\\""}],"b":null}')).toEqual({
    ok: true,
    value: { a: [1, { a: '}"' }], b: null },
  });
  expect(parseJsonText('"text"')).toEqual({ ok: true, value: "text" });
  expect(parseOptionalJsonText(" ")).toEqual({ ok: true, value: null });
});

test("refuses broken JSON and an empty setting", () => {
  expect(parseJsonText("{a:1}")).toEqual({ ok: false, problem: { kind: "invalid" } });
  expect(parseJsonText("")).toEqual({ ok: false, problem: { kind: "invalid" } });
});

test("finds a repeated key at any depth, escapes included", () => {
  expect(parseJsonText('{"a":{"x":1,"x":2}}')).toEqual({
    ok: false,
    problem: { kind: "duplicate", key: "x" },
  });
  expect(parseJsonText('{"a":1,"\\u0061":2}')).toMatchObject({ problem: { key: "a" } });
  expect(parseJsonText('[{"a":"a"},{"a":"a"}]')).toMatchObject({ ok: true });
});

test("formats a saved value", () => {
  expect(formatJsonValue({ a: 1 })).toBe('{\n  "a": 1\n}');
  expect(formatJsonValue(null)).toBe("");
});
