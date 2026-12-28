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
import { makeAutoObservable } from "mobx";

import { normalizeAppLocale } from "@/lib/app-i18n/locales";

/** Where a person was on a page when they left it, and how they had come to it. */
export type PageVisit = {
  /** The page's address without its query. The trail knows pages by a decoded copy of it. */
  pathname: string;
  /** The filters, open tab and open panel, as they stand in the address. */
  search: string;
  scrollTop: number;
  /** The page's own name, such as "My Jobs" or a job's title. */
  name?: string;
  /** The page they went to from here, so that its row can be found again. */
  leftFor?: string;
  /** The page they came from, when it is not above this one in the path. */
  origin?: string;
  /** The filters that a list does not write to its address, as JSON by the list's name. */
  kept?: Record<string, string>;
};

type SavedTrail = { pages: [string, PageVisit][]; current: string | null };

const MAX_PAGES = 60;

/** Compares pages without their language, query or escaping. */
export function pagePathOf(href: string): string {
  const path = href.split(/[?#]/, 1)[0]!;
  const [, first = "", ...rest] = path.split("/");
  const withoutLocale = normalizeAppLocale(first) ? `/${rest.join("/")}` : path;
  try {
    return decodeURIComponent(withoutLocale);
  } catch {
    return withoutLocale;
  }
}

function routeOf(path: string) {
  const [, org, slug, ...segments] = path.split("/");
  return org === "org" && slug ? { slug, segments } : null;
}

/** A page of the navigation, such as Glossaries or the jobs of a project. People find it there. */
function isSection(path: string) {
  const [area, , page] = routeOf(path)?.segments ?? [];
  const depth = routeOf(path)?.segments.length ?? 0;
  if (depth <= 1) return true;
  if (area === "projects") return (depth === 3 && page !== "strings") || page === "settings";
  return depth === 2 && (area === "settings" || area === "hyperlab");
}

function isAbove(path: string, other: string) {
  return other.startsWith(`${path}/`);
}

function parentOf(path: string) {
  return path.slice(0, path.lastIndexOf("/"));
}

/**
 * Remembers the pages of one browser tab: how each list was left, and which page led to the open
 * one. The path in the header uses it for its links and for "← My Jobs".
 */
export class TrailStore {
  private pages = new Map<string, PageVisit>();
  private current: string | null = null;
  private goingBackTo: string | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  /** The page that led to the open one, or null when the path already says it. */
  get origin(): { href: string; name?: string } | null {
    const path = this.current ? this.pages.get(this.current)?.origin : undefined;
    const visit = path ? this.pages.get(path) : undefined;
    return visit ? { href: this.hrefAsLeft(visit.pathname), name: visit.name } : null;
  }

  /** The address of a page with the filters it was left with. */
  hrefAsLeft(href: string) {
    if (href.includes("?")) return href;
    const search = this.pages.get(pagePathOf(href))?.search;
    return search ? `${href}?${search}` : href;
  }

  /** Call when someone follows a link of the path or "← My Jobs", so the page opens as it was. */
  goBackTo(href: string) {
    this.goingBackTo = pagePathOf(href);
  }

  /**
   * Takes in the address that is open now. Returns how the page was left when someone comes back to
   * it, and null when it opens afresh.
   */
  arrive(pathname: string, search: string, isHistoryMove: boolean): PageVisit | null {
    const path = pagePathOf(pathname);
    const from = this.current;
    const known = this.pages.get(path);
    if (from === path && known) {
      known.search = search;
      return null;
    }

    const fromVisit = from ? this.pages.get(from) : undefined;
    const goesBack = this.goingBackTo === path || fromVisit?.origin === path;
    const returns = isHistoryMove || goesBack;
    this.goingBackTo = null;
    this.current = path;
    if (fromVisit) fromVisit.leftFor = path;

    const visit: PageVisit = {
      pathname,
      search,
      scrollTop: returns ? (known?.scrollTop ?? 0) : 0,
      name: known?.name,
      leftFor: returns ? known?.leftFor : undefined,
      kept: returns ? known?.kept : undefined,
      origin: this.originOf(path, from, known, isHistoryMove),
    };
    // Last in, so that the oldest page is dropped first.
    this.pages.delete(path);
    this.pages.set(path, visit);
    if (this.pages.size > MAX_PAGES) this.pages.delete(this.pages.keys().next().value!);

    return returns && known ? { ...visit } : null;
  }

  keptText(name: string): string | undefined {
    return this.current ? this.pages.get(this.current)?.kept?.[name] : undefined;
  }

  keep(name: string, text: string) {
    const visit = this.current ? this.pages.get(this.current) : undefined;
    if (visit) visit.kept = { ...visit.kept, [name]: text };
  }

  setName(name: string) {
    const visit = this.current ? this.pages.get(this.current) : undefined;
    if (visit) visit.name = name;
  }

  setScrollTop(scrollTop: number) {
    const visit = this.current ? this.pages.get(this.current) : undefined;
    if (visit) visit.scrollTop = scrollTop;
  }

  serialize(): string {
    const saved: SavedTrail = { pages: [...this.pages], current: this.current };
    return JSON.stringify(saved);
  }

  /** `referrer` is the page whose link loaded this one in full, if any, so that it still counts. */
  restore(text: string, referrer?: string) {
    try {
      const saved = JSON.parse(text) as SavedTrail;
      this.pages = new Map(saved.pages);
      this.current = referrer && pagePathOf(referrer) === saved.current ? saved.current : null;
    } catch {
      this.pages = new Map();
    }
  }

  private originOf(
    path: string,
    from: string | null,
    known: PageVisit | undefined,
    isHistoryMove: boolean,
  ) {
    if (isSection(path)) return undefined;
    if (isHistoryMove) return known?.origin;
    if (!from || routeOf(from)?.slug !== routeOf(path)?.slug || isAbove(from, path)) {
      return undefined;
    }
    // Back from a page that was opened here, such as from a job's editor to the job.
    if (known?.leftFor === from) return known.origin;
    if (isAbove(path, from)) return undefined;
    // The next job of the same list still belongs to where the first one was opened.
    if (parentOf(path) === parentOf(from)) return this.pages.get(from)?.origin;
    return from;
  }
}
