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
import type { UxAuditPage } from "@/packages/ux-audits/checking-markets/ux-audit";

export type UxAuditPageLink = { url: string; text: string };

/** Looked for in this order, in an address and in a link's own words. */
const PAGE_WORDS: ReadonlyArray<{ page: UxAuditPage; words: RegExp }> = [
  {
    page: "pricing",
    words:
      /pricing|prices?\b|plans?\b|tarif|preise?\b|precios?|pre[cç]os?|prijzen|cennik|priser?\b|harga|料金|価格|价格|價格|定价|요금|가격|bảng giá|ราคา|тариф|цены|أسعار/i,
  },
  {
    page: "sign_up",
    words:
      /sign-?_?\s?up|register|registration|create-?\s?account|get-?\s?started|free-?\s?trial|inscription|registrieren|registro|cadastr|registrati|daftar|新規登録|会員登録|注册|註冊|회원가입|đăng ký|สมัคร|регистрац|تسجيل/i,
  },
  {
    page: "product",
    words:
      /products?\b|features?\b|shop\b|store\b|collections?\b|catalog|services?\b|produits?|produkte?|productos?|produtos?|prodotti|producten|produk|製品|商品|機能|产品|產品|제품|상품|sản phẩm|สินค้า|продукт|товар|منتجات/i,
  },
  {
    page: "help",
    words:
      /help|support|faq|contact|aide|hilfe|kontakt|ayuda|contacto|ajuda|contato|aiuto|bantuan|ヘルプ|サポート|お問い合わせ|帮助|聯絡|联系|고객|문의|도움|trợ giúp|liên hệ|ช่วยเหลือ|ติดต่อ|помощь|контакт|مساعدة/i,
  },
];

/** Never opened: they need an account, change something, or come after an order was started. */
const NEVER_OPENED =
  /log-?_?(?:in|out)|sign-?_?(?:in|out)|\/account|cart|basket|checkout|payment|unsubscribe|delete|\/admin/i;
const NOT_A_PAGE = /\.(?:pdf|zip|png|jpe?g|gif|svg|webp|mp4|xml|json|csv|docx?|xlsx?|dmg|exe)$/i;

const siteOf = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** An address of the same website, a language's own subdomain included. */
export function isSameSite(url: string, siteUrl: string) {
  if (!URL.canParse(url) || !URL.canParse(siteUrl)) return false;
  const host = siteOf(new URL(url).hostname);
  const site = siteOf(new URL(siteUrl).hostname);
  return host === site || host.endsWith(`.${site}`) || site.endsWith(`.${host}`);
}

function pageOf(link: UxAuditPageLink): UxAuditPage {
  const url = new URL(link.url);
  // A part of a site can have a host of its own, such as help.example.com.
  const [part = "", ...rest] = url.hostname.split(".");
  const address = `${rest.length > 1 ? part : ""}${decodedPath(url)}`;
  const byPath = PAGE_WORDS.find(({ words }) => words.test(address));
  const byText = PAGE_WORDS.find(({ words }) => words.test(link.text));
  return (byPath ?? byText)?.page ?? "other";
}

function decodedPath(url: URL) {
  try {
    return decodeURIComponent(url.pathname);
  } catch {
    return url.pathname;
  }
}

/**
 * The pages to open after the first one: one of each kind that the page links to, then others in
 * the page's own order.
 */
export function chooseUxAuditPages(input: {
  siteUrl: string;
  /** Where the first page ended up, which isn't opened again. */
  homeUrl: string;
  links: readonly UxAuditPageLink[];
  limit: number;
}): Array<{ url: string; page: UxAuditPage }> {
  const withoutHash = (value: string) => {
    const url = new URL(value);
    url.hash = "";
    return url.href.replace(/\/$/, "");
  };
  const seen = new Set([withoutHash(input.homeUrl), withoutHash(input.siteUrl)]);
  const candidates = input.links.flatMap((link) => {
    if (!isSameSite(link.url, input.siteUrl)) return [];
    const url = new URL(link.url);
    if (!/^https?:$/.test(url.protocol)) return [];
    if (NEVER_OPENED.test(url.href) || NOT_A_PAGE.test(url.pathname)) return [];
    const key = withoutHash(link.url);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ url: key, page: pageOf(link) }];
  });
  const firstOfKind = PAGE_WORDS.flatMap(
    ({ page }) => candidates.find((candidate) => candidate.page === page) ?? [],
  );
  const others = candidates.filter(({ page }) => page === "other");
  return [...firstOfKind, ...others].slice(0, input.limit);
}
