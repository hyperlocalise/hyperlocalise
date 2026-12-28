import { describe, expect, it } from "vite-plus/test";

import { lint } from "../test/lint.ts";

const rule = "own-pages-same-tab";

describe("hyperlocalise/own-pages-same-tab", () => {
  it.each([
    `<a href="/org/acme/integrations" target="_blank" />`,
    '<a href={`/org/${slug}/integrations`} target="_blank" />',
    `<a href={contentEditorHref} target="_blank" />`,
    `<a href={finding.editorHref} target="_blank" />`,
    `<a href={buildProjectPath(slug, id)} target="_blank" />`,
    `<Link href={href} target="_blank" />`,
  ])("reports %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toHaveLength(1);
  });

  it.each([
    `<a href={contentEditorHref} />`,
    `<Link href="/org/acme/jobs" />`,
    `<Link href="https://docs.example.com" target="_blank" />`,
    `<a href="https://docs.example.com" target="_blank" />`,
    `<a href={project.externalUrl} target="_blank" />`,
  ])("allows %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toEqual([]);
  });
});
