import { expect, test } from "vite-plus/test";

import { cleanAttributes, styleReferences } from "./clean-attributes";

function cleaned(markup: string, css: string) {
  document.body.innerHTML = markup;
  const element = document.body.firstElementChild!;
  cleanAttributes(element, styleReferences([css]));
  return element.outerHTML;
}

test("drops attributes that can name a person, unless a style needs them", () => {
  const markup =
    '<div id="user-8841" class="card" data-email="jane@example.test" data-state="open" title="Jane"></div>';
  expect(cleaned(markup, "")).toBe('<div class="card"></div>');
  expect(cleaned(markup, '.card[data-state="open"]{color:red}[data-email]{color:red}')).toBe(
    '<div class="card" data-state="open"></div>',
  );
  expect(cleaned(markup, "#user-8841{color:red}")).toContain('id="user-8841"');
});

test("keeps no address, only links inside the page", () => {
  expect(cleaned('<a href="/pay?token=1">Pay</a>', "")).toBe("<a>Pay</a>");
  expect(cleaned('<a href="#top">Up</a>', "")).toBe('<a href="#top">Up</a>');
});
