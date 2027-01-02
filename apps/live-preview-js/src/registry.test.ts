// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ACTIVE_ATTRIBUTE, StringRegistry, type FormatDraft } from "./registry";

/** Lets the mutation observer run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

let registry: StringRegistry | null = null;

function follow(html: string, options: { format?: FormatDraft } = {}) {
  document.body.innerHTML = html;
  const onStringsChange = vi.fn();
  registry = new StringRegistry(document, {
    keyAttribute: "data-i18n-key",
    sourcePathAttribute: "data-i18n-source-path",
    format: options.format,
    onStringsChange,
    onPageChange: vi.fn(),
  });
  registry.start();
  return { registry, onStringsChange };
}

function draft(followed: StringRegistry, key: string, text: string) {
  const id = followed.list().find((string) => string.key === key)!.id;
  followed.show({ locale: "fr", activeId: id, texts: new Map([[id, text]]) });
}

const textOf = (selector: string) => document.querySelector(selector)?.textContent;

describe("StringRegistry", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    registry?.stop();
    registry = null;
  });

  it("lists each string once, with its places and the file it names", () => {
    const { registry } = follow(`
      <a data-i18n-key="cta">Buy</a>
      <button data-i18n-key="cta">Buy</button>
      <main data-i18n-source-path="shop.json"><p data-i18n-key="cta">Buy</p></main>
      <p data-i18n-key="">No key</p>`);

    expect(registry.list()).toEqual([
      { id: "s1", key: "cta", count: 2 },
      { id: "s2", key: "cta", sourcePath: "shop.json", count: 1 },
    ]);
  });

  it("shows a draft in every place and gives the page its own text back", () => {
    const { registry } = follow(
      `<a data-i18n-key="cta"><svg></svg> Buy </a><button data-i18n-key="cta">Buy</button>`,
    );

    draft(registry, "cta", "<b>Acheter</b>");
    expect(textOf("a")).toBe(" <b>Acheter</b> ");
    expect(textOf("button")).toBe("<b>Acheter</b>");
    expect(document.querySelector("button b")).toBeNull();
    expect(document.querySelector("button")!.hasAttribute(ACTIVE_ATTRIBUTE)).toBe(true);

    registry.stop();
    expect(textOf("a")).toBe(" Buy ");
    expect(textOf("button")).toBe("Buy");
    expect(document.querySelector("button")!.hasAttribute(ACTIVE_ATTRIBUTE)).toBe(false);
  });

  it("gives a place its own text back when its string has no draft any more", () => {
    const { registry } = follow(`<p data-i18n-key="a">One</p><p data-i18n-key="b">Two</p>`);
    draft(registry, "a", "Un");
    draft(registry, "b", "Deux");

    expect(document.body.textContent).toBe("OneDeux");
  });

  it("leaves formatted text alone", () => {
    const { registry } = follow(`<p data-i18n-key="sale">Save <strong>50%</strong> today</p>`);
    draft(registry, "sale", "Économisez 50 %");

    expect(textOf("p")).toBe("Save 50% today");
    expect(registry.checkLayout()?.counts.unsupported).toBe(1);
  });

  it("keeps the draft when the page renders the text again, and restores the newest text", async () => {
    const { registry } = follow(`<p data-i18n-key="cart">1 item</p>`);
    draft(registry, "cart", "Panier");

    document.querySelector("p")!.firstChild!.nodeValue = "2 items";
    await settle();
    expect(textOf("p")).toBe("Panier");

    registry.stop();
    expect(textOf("p")).toBe("2 items");
  });

  it("restores text the page wrote just before it stopped", () => {
    const { registry } = follow(`<p data-i18n-key="cart">1 item</p>`);
    draft(registry, "cart", "Panier");

    document.querySelector("p")!.firstChild!.nodeValue = "2 items";
    registry.stop();

    expect(textOf("p")).toBe("2 items");
  });

  it("follows the page to another route and back, with the same ids", async () => {
    const { registry, onStringsChange } = follow(`<p data-i18n-key="home">Home</p>`);
    draft(registry, "home", "Accueil");
    const old = document.querySelector("p")!;

    document.body.innerHTML = `<p data-i18n-key="about">About</p>`;
    await settle();
    expect(registry.list()).toEqual([{ id: "s2", key: "about", count: 1 }]);
    expect(old.textContent).toBe("Home");

    document.body.innerHTML = `<p data-i18n-key="home">Home</p><i data-i18n-key="home">Home</i>`;
    await settle();
    expect(registry.list()).toEqual([{ id: "s1", key: "home", count: 2 }]);
    expect(document.body.textContent).toBe("AccueilAccueil");
    expect(onStringsChange).toHaveBeenCalledTimes(3);
  });

  it("follows an element that starts to show another string", async () => {
    const { registry } = follow(`<p data-i18n-key="a">One</p><p data-i18n-key="b">Two</p>`);
    draft(registry, "a", "Un");

    const [first, second] = Array.from(document.querySelectorAll("p"));
    first!.setAttribute("data-i18n-key", "b");
    second!.setAttribute("data-i18n-key", "a");
    await settle();

    expect(first!.textContent).toBe("One");
    expect(second!.textContent).toBe("Un");
  });

  it("registers elements by hand and forgets them", () => {
    const { registry } = follow(`<p>Hello</p>`);
    const element = document.querySelector("p")!;

    const forget = registry.register(element, { key: "hello" });
    draft(registry, "hello", "Bonjour");
    expect(element.textContent).toBe("Bonjour");

    forget();
    expect(registry.list()).toEqual([]);
    expect(element.textContent).toBe("Hello");
  });

  it("formats drafts, and shows the raw text while a draft does not parse", () => {
    const { registry } = follow(`<p data-i18n-key="hi">Hello Ana</p>`, {
      format: (text, { key, locale }) => {
        if (!text.includes("}")) throw new Error("does not parse");
        return text.replace("{name}", `${key}-${locale}`);
      },
    });

    draft(registry, "hi", "Salut {name}");
    expect(textOf("p")).toBe("Salut hi-fr");
    draft(registry, "hi", "Salut {na");
    expect(textOf("p")).toBe("Salut {na");
  });
});
