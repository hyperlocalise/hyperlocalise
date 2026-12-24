import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { ElementIds, measurePage } from "./measure";

const RECT = { x: 0, y: 0, left: 0, top: 0, right: 40, bottom: 10, width: 40, height: 10 };

beforeEach(() => {
  // jsdom lays nothing out.
  const rect = () => RECT as DOMRect;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(rect);
  Range.prototype.getClientRects = () => [RECT] as unknown as DOMRectList;
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "elementsFromPoint");
});

test("tells one run of text from text with more inside it", () => {
  document.body.innerHTML = "<p>Pay now</p><p>Hi <b>Jane</b></p><script>secret</script>";
  const { texts } = measurePage(document, new ElementIds());
  expect(texts.map(({ text }) => text)).toEqual(["Pay now", null, "Jane"]);
});

test("reads text in shadow roots", () => {
  document.body.innerHTML = "<x-help></x-help>";
  document.querySelector("x-help")!.attachShadow({ mode: "open" }).innerHTML = "<i>Help</i>";
  expect(measurePage(document, new ElementIds()).texts[0]!.text).toBe("Help");
});

test("finds fields with something in them, ticked boxes and typed text too", () => {
  document.body.innerHTML = `<input><input value="a"><input type="submit" value="Send">
    <input type="checkbox"><input type="checkbox" checked><textarea>note</textarea>
    <div contenteditable="true">draft</div>`;
  expect(measurePage(document, new ElementIds()).values).toHaveLength(4);
});

test("gives no box to text a solid dialog hides, but does to text behind a tint", () => {
  document.body.innerHTML = `<p>Behind</p><div id="front"></div>`;
  const [text, front] = [...document.body.children];
  document.elementsFromPoint = () => [front!, text!, document.body];
  const boxesWith = (style: string) => {
    front!.setAttribute("style", style);
    return measurePage(document, new ElementIds()).texts[0]!.boxes.length;
  };
  expect(boxesWith("background-color: rgb(255, 255, 255)")).toBe(0);
  expect(boxesWith("background-color: rgba(0, 0, 0, 0.5)")).toBe(1);
  expect(boxesWith("background-color: rgb(255, 255, 255); opacity: 0.9")).toBe(1);
  expect(boxesWith("")).toBe(1);
});
