import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { ElementIds } from "../capture/measure";

import { LivePage } from "./page";
import type { FromPage, LiveText } from "./protocol";

let live: LivePage;
let sent: FromPage[];

const lastTexts = (): LiveText[] => {
  const message = sent.findLast(({ type }) => type === "texts");
  return message?.type === "texts" ? message.texts : [];
};
const idOf = (text: string) => lastTexts().find((item) => item.text === text)!.id;
const show = (id: number, text: string | null) =>
  live.receive({ type: "show", entries: [{ id, text }] });

function open(body: string) {
  document.body.innerHTML = body;
  live.start();
}

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  live = new LivePage(document, new ElementIds(), (message) => sent.push(message));
});

afterEach(() => {
  live.stop();
  vi.useRealTimers();
});

/** Lets the observer and its timer run. */
const settle = () => vi.advanceTimersByTimeAsync(400);

test("puts a translation in place as plain text, and everything back at the end", () => {
  const page = "<p>\n  Pay now </p><p>Hi <b>Jane</b></p>";
  open(page);
  const id = lastTexts()[0]!.id;
  show(id, "<b>Payer</b>");
  expect(document.querySelector("p")!.textContent).toBe("\n  <b>Payer</b> ");
  expect(document.querySelector("p")!.children).toHaveLength(0);
  live.stop();
  expect(document.body.innerHTML).toBe(page);
});

test("still knows the page's own text while a translation is shown", async () => {
  open("<p>Pay now</p>");
  const id = idOf("Pay now");
  show(id, "Payer");
  document.body.insertAdjacentHTML("beforeend", "<p>New</p>");
  await settle();
  expect(lastTexts().map(({ text }) => text)).toEqual(["Pay now", "New"]);
  expect(idOf("Pay now")).toBe(id);
});

test("does not take its own changes for the page's", async () => {
  open("<p>Pay now</p>");
  show(idOf("Pay now"), "Payer");
  await settle();
  expect(sent).toHaveLength(1);
});

test("never writes over text the page changed itself", async () => {
  open("<p>Pay now</p>");
  const id = idOf("Pay now");
  show(id, "Payer");
  const node = document.querySelector("p")!.firstChild as Text;
  node.data = "Paid";
  show(id, "Payer");
  expect(node.data).toBe("Paid");
  await settle();
  expect(lastTexts()[0]!.text).toBe("Paid");
  live.stop();
  expect(node.data).toBe("Paid");
});

test("restores the text of a string that is no longer shown translated", () => {
  open("<p>Pay now</p>");
  const id = idOf("Pay now");
  show(id, "Payer");
  show(id, null);
  expect(document.body.textContent).toBe("Pay now");
});
