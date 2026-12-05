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
import type { LocalisationAuditCrawledPage, LocalisationAuditFinding } from "../../types";
import {
  clampScore,
  clipFindingEvidence,
  comparableUrl,
  creditFinding,
  dominantScript,
  expectedNonLatinScript,
  formatFindingWhere,
  groupPagesByLanguage,
  isLatinScriptLanguage,
  isPlausibleCtaCopy,
  isLanguageNameLabel,
  languageDisplayName,
  languageOf,
  languagesMatch,
  looksLikeUrlOrEmail,
  looksPrimarilyEnglish,
  pageLocale,
  passingShareScore,
  pathWithoutLocale,
  sourceLanguage,
  urlRoutingLocale,
} from "../shared";
import { detectBodyLanguage, functionWordHits } from "../text-language";
import type { HeuristicCreditOutcome, HeuristicScorer } from "../types";

function scored(score: number, findings: LocalisationAuditFinding[]): HeuristicCreditOutcome {
  return { status: "scored", score: clampScore(score), findings };
}

/** Single-word labels are mostly brands, social links or words spelled the same in both languages. */
const CTA_MIN_WORDS = 2;

function wordCount(text: string): number {
  return (text.match(/\p{L}[\p{L}\p{M}'’-]*/gu) ?? []).length;
}

/** Common English call-to-action words. A title-case label without one is likely a name. */
const CTA_WORDS = new Set([
  "get",
  "start",
  "learn",
  "contact",
  "sign",
  "log",
  "book",
  "try",
  "buy",
  "download",
  "request",
  "read",
  "see",
  "view",
  "explore",
  "join",
  "subscribe",
  "talk",
  "watch",
  "discover",
  "shop",
  "create",
  "find",
  "browse",
  "apply",
  "register",
  "schedule",
  "upgrade",
  "continue",
  "submit",
  "send",
  "save",
  "chat",
  "call",
  "compare",
  "order",
  "install",
  "open",
  "go",
  "more",
  "now",
  "free",
]);

/**
 * An off-site link whose label is only capitalised words, such as `Google Play`,
 * `App Store` or `Microsoft Teams`, names another product. It stays the same in
 * every language, so it is not untranslated copy.
 */
function isExternalProductName(text: string, href: string, pageUrl: string): boolean {
  try {
    const target = new URL(href, pageUrl);
    const page = new URL(pageUrl);
    const site = (host: string) => host.toLowerCase().replace(/^www\./, "");
    const targetSite = site(target.hostname);
    const pageSite = site(page.hostname);
    // Same site, including locale subdomains such as fr.example.com and example.com.
    const sameSite =
      targetSite === pageSite ||
      targetSite.endsWith(`.${pageSite}`) ||
      pageSite.endsWith(`.${targetSite}`);
    if (sameSite) return false;
  } catch {
    return false;
  }
  const words = text.match(/\p{L}[\p{L}\p{M}'’-]*/gu) ?? [];
  return words.every((word) => /^\p{Lu}/u.test(word) && !CTA_WORDS.has(word.toLowerCase()));
}

/** A link to another locale's URL is a language switcher entry, not page copy. */
function linksToAnotherLanguage(
  href: string,
  pageUrl: string,
  pageLanguage: string | null,
): boolean {
  if (!pageLanguage) return false;
  try {
    const target = urlRoutingLocale(new URL(href, pageUrl).toString());
    return target != null && !languagesMatch(target, pageLanguage);
  } catch {
    return false;
  }
}

/**
 * Button and link labels that should be translated on a locale page.
 * Skips language switcher entries, single words and off-site product names, which
 * often stay identical across languages (`Solutions`, `LinkedIn`, `App Store`).
 */
function ctaCandidates(page: LocalisationAuditCrawledPage): Array<{
  text: string;
  tag: "<button>" | "<a>";
}> {
  const locale = pageLocale(page);
  const pageLanguage = locale ? languageOf(locale) : null;
  const seen = new Set<string>();
  const candidates: Array<{ text: string; tag: "<button>" | "<a>" }> = [];
  const push = (text: string, tag: "<button>" | "<a>") => {
    if (
      !isPlausibleCtaCopy(text) ||
      seen.has(text) ||
      wordCount(text) < CTA_MIN_WORDS ||
      isLanguageNameLabel(text)
    ) {
      return;
    }
    seen.add(text);
    candidates.push({ text, tag });
  };
  for (const text of page.buttons) {
    push(text, "<button>");
  }
  for (const anchor of page.anchors) {
    if (linksToAnotherLanguage(anchor.href, page.url, pageLanguage)) continue;
    if (isExternalProductName(anchor.text, anchor.href, page.url)) continue;
    push(anchor.text, "<a>");
  }
  return candidates;
}

function meanPageScore(pageScores: number[]): number {
  if (pageScores.length === 0) return 100;
  return (pageScores.reduce((sum, value) => sum + value, 0) / pageScores.length) * 100;
}

/**
 * Each inspected locale page scores 0–1. Non-Latin pages fail when the copy is in
 * the wrong script. Latin-script pages fail when the body text reads as the source
 * language, and otherwise lose the share of their calls to action left in the
 * source language. The credit score is the mean across pages.
 */
const scoreTranslationCompleteness: HeuristicScorer = (context) => {
  const source = sourceLanguage(context.detectedLocales);
  const sourceName = languageDisplayName(source);
  const findings: LocalisationAuditFinding[] = [];
  const pageScores: number[] = [];
  let latinAmbiguous = false;
  const sourcePages = groupPagesByLanguage(context.pages).get(source) ?? [];
  const sourceCtas = new Set(
    sourcePages.flatMap((item) => ctaCandidates(item).map((cta) => cta.text)),
  );

  for (const page of context.pages) {
    if (page.status < 200 || page.status >= 400) continue;
    const locale = pageLocale(page);
    if (!locale || languageOf(locale) === source) continue;
    const text = page.textSample;
    if (looksLikeUrlOrEmail(text) || text.length < 40) continue;

    const expected = expectedNonLatinScript(locale);
    if (expected) {
      const script = dominantScript(text);
      if (script === "latin" && looksPrimarilyEnglish(text)) {
        pageScores.push(0);
        findings.push(
          creditFinding({
            id: `completeness-untranslated-${findings.length}`,
            creditId: "translation-completeness",
            category: "linguistic",
            severity: "critical",
            title: "Locale URL still looks English",
            summary: `Content on a ${locale} URL appears primarily English in the sampled text.`,
            where: formatFindingWhere({ section: "Page body", tag: "sampled copy" }),
            url: page.url,
            evidence: clipFindingEvidence(text),
            advice: `Translate the leftover English copy on this ${locale} page.`,
            confidence: 96,
          }),
        );
      } else if (script !== expected && script === "latin") {
        pageScores.push(0);
        findings.push(
          creditFinding({
            id: `completeness-script-${findings.length}`,
            creditId: "translation-completeness",
            category: "linguistic",
            severity: "high",
            title: "Page script does not match the locale",
            summary: `A ${locale} page is dominated by Latin-script copy.`,
            where: formatFindingWhere({ section: "Page body", tag: "sampled copy" }),
            url: page.url,
            evidence: clipFindingEvidence(text),
            advice: `Write this ${locale} page in the expected script instead of leftover Latin-script copy.`,
          }),
        );
      } else {
        pageScores.push(1);
      }
      continue;
    }

    if (isLatinScriptLanguage(locale)) {
      const language = languageOf(locale);
      const bodyLanguage = detectBodyLanguage(text, source, language);
      if (bodyLanguage === source) {
        pageScores.push(0);
        findings.push(
          creditFinding({
            id: `completeness-body-${findings.length}`,
            creditId: "translation-completeness",
            category: "linguistic",
            severity: "critical",
            title: `Locale URL still reads as ${sourceName}`,
            summary: `The sampled body text on a ${locale} page is written in ${sourceName}.`,
            where: formatFindingWhere({ section: "Page body", tag: "sampled copy" }),
            url: page.url,
            evidence: clipFindingEvidence(text),
            advice: `Translate the ${sourceName} body copy on this ${locale} page.`,
            confidence: 90,
          }),
        );
        continue;
      }

      const pageCtas = ctaCandidates(page);
      // Latin-script copy cannot be judged by script; compare CTAs against the source instead.
      if (sourceCtas.size === 0 || pageCtas.length === 0) {
        if (bodyLanguage === language) {
          pageScores.push(1);
        } else {
          latinAmbiguous = true;
        }
        continue;
      }
      const overlap = pageCtas.filter((cta) => sourceCtas.has(cta.text));
      pageScores.push(1 - overlap.length / pageCtas.length);
      if (overlap.length > 0) {
        const [primary, ...others] = overlap;
        const also = others
          .slice(0, 2)
          .map((cta) => `"${cta.text}"`)
          .join(", ");
        findings.push(
          creditFinding({
            id: `completeness-cta-${findings.length}`,
            creditId: "translation-completeness",
            category: "linguistic",
            severity: "high",
            title: "Untranslated call to action",
            summary: `${overlap.length} of ${pageCtas.length} calls to action on a ${locale} page still use ${sourceName} copy.`,
            where: formatFindingWhere({
              section: primary!.tag === "<button>" ? "Primary action" : "Link",
              tag: primary!.tag,
            }),
            url: page.url,
            evidence: clipFindingEvidence(
              `Primary CTA: "${primary!.text}"${also ? `; also ${also}` : ""}`,
            ),
            advice: "Translate leftover source-language CTAs to match the surrounding locale copy.",
            confidence: 92,
          }),
        );
      }
    }
  }

  if (pageScores.length === 0) {
    return latinAmbiguous
      ? {
          status: "inconclusive",
          findings,
          evidence: { reason: "latin_script_locale_needs_review" },
        }
      : { status: "na" };
  }
  return scored(meanPageScore(pageScores), findings);
};

/**
 * Each source page that declares hreflang should list a version for every
 * language the site publishes. A missing language means that page was not
 * translated, unless the crawl found the same path in that language.
 */
const scoreTranslationCoverage: HeuristicScorer = (context) => {
  const source = sourceLanguage(context.detectedLocales);
  const targets = [
    ...new Set(context.detectedLocales.map((entry) => languageOf(entry.locale))),
  ].filter((language) => language && !languagesMatch(language, source));
  if (targets.length === 0) return { status: "na" };

  const successful = context.pages.filter((page) => page.status >= 200 && page.status < 400);
  const byLanguage = groupPagesByLanguage(successful);
  const crawledPaths = new Map<string, Set<string>>();
  for (const [language, pages] of byLanguage) {
    crawledPaths.set(
      language,
      new Set(pages.map((page) => pathWithoutLocale(page.url)).filter((path) => path != null)),
    );
  }

  const findings: LocalisationAuditFinding[] = [];
  let pairs = 0;
  let missingPairs = 0;
  for (const page of byLanguage.get(source) ?? []) {
    const declared = page.hreflang
      .map((entry) => entry.locale)
      .filter((locale) => locale.toLowerCase() !== "x-default");
    if (declared.length === 0) continue;
    const path = pathWithoutLocale(page.url);
    const missing = targets.filter(
      (target) =>
        !declared.some((locale) => languagesMatch(locale, target)) &&
        !(path != null && crawledPaths.get(target)?.has(path)),
    );
    pairs += targets.length;
    missingPairs += missing.length;
    if (missing.length === 0) continue;
    findings.push(
      creditFinding({
        id: `coverage-missing-${findings.length}`,
        creditId: "translation-coverage",
        category: "linguistic",
        severity: missing.length === targets.length ? "high" : "medium",
        title: "Page is missing in some locales",
        summary: `This page has no version in ${missing.length} of the ${targets.length} languages the site publishes.`,
        where: formatFindingWhere({ section: "Document head", tag: '<link rel="alternate">' }),
        url: page.url,
        evidence: clipFindingEvidence(
          `Missing: ${missing.map(languageDisplayName).join(", ")}. hreflang lists: ${declared.join(", ")}`,
        ),
        advice:
          "Translate this page for the missing locales, or keep untranslated sections out of the localized navigation.",
        confidence: 85,
      }),
    );
  }

  if (pairs === 0) return { status: "na" };
  return scored(passingShareScore(pairs, missingPairs), findings);
};

/** A run of Latin-script words, as found inside copy written in another script. */
const LATIN_RUN_RE = /[A-Za-z][A-Za-z'’-]*(?:[ \t,]+[A-Za-z][A-Za-z'’-]*)+/g;
/** Shorter Latin runs are usually brand names, product names or taglines. */
const MIXED_LANGUAGE_MIN_WORDS = 5;
/** English function words needed before a Latin run counts as an English sentence. */
const MIXED_LANGUAGE_MIN_FUNCTION_WORDS = 2;

function englishPassages(text: string): string[] {
  return (text.match(LATIN_RUN_RE) ?? []).filter(
    (run) =>
      run.split(/[\s,]+/).filter(Boolean).length >= MIXED_LANGUAGE_MIN_WORDS &&
      functionWordHits(run, "en") >= MIXED_LANGUAGE_MIN_FUNCTION_WORDS,
  );
}

/**
 * Pages written in a non-Latin script should not carry leftover English sentences.
 * Pages that are mostly English already fail translation completeness and are skipped.
 * Latin-script locales are not judged here: a sentence cannot be split out by script.
 */
const scoreMixedLanguage: HeuristicScorer = (context) => {
  const source = sourceLanguage(context.detectedLocales);
  if (source !== "en") return { status: "na" };
  const findings: LocalisationAuditFinding[] = [];
  let inspected = 0;
  let failing = 0;
  for (const page of context.pages) {
    if (page.status < 200 || page.status >= 400) continue;
    const locale = pageLocale(page);
    if (!locale) continue;
    const expected = expectedNonLatinScript(locale);
    const text = page.textSample;
    if (!expected || text.length < 40) continue;
    // Pages that are mostly English already fail translation completeness.
    if (dominantScript(text) === "latin" && looksPrimarilyEnglish(text)) continue;
    inspected += 1;
    const passages = englishPassages(text);
    if (passages.length === 0) continue;
    failing += 1;
    findings.push(
      creditFinding({
        id: `mixed-language-${findings.length}`,
        creditId: "mixed-language",
        category: "linguistic",
        severity: "medium",
        title: "English sentences left on a localized page",
        summary: `The sampled ${locale} copy contains ${passages.length} English ${passages.length === 1 ? "passage" : "passages"}.`,
        where: formatFindingWhere({ section: "Page body", tag: "sampled copy" }),
        url: page.url,
        evidence: clipFindingEvidence(
          passages
            .slice(0, 2)
            .map((passage) => `"${passage.trim()}"`)
            .join("; "),
        ),
        advice: `Translate the leftover English copy on this ${locale} page.`,
        confidence: 88,
      }),
    );
  }
  if (inspected === 0) return { status: "na" };
  return scored(passingShareScore(inspected, failing), findings);
};

/** Global chrome labels (nav, footer, buttons) must repeat on this many source pages. */
const TERMINOLOGY_MIN_PAGES = 2;
/** Pages with fewer links than this are landing pages without the shared chrome. */
const TERMINOLOGY_MIN_CHROME_LINKS = 5;

function normalizeChromeLabel(label: string): string | null {
  const normalized = label.replace(/\s+/g, " ").trim();
  if (normalized.length < 4 || normalized.length > 40 || !/\p{L}/u.test(normalized)) {
    return null;
  }
  return normalized;
}

function chromeLabels(page: { buttons: string[]; anchors: Array<{ text: string }> }): Set<string> {
  return new Set(
    [...page.buttons, ...page.anchors.map((anchor) => anchor.text)]
      .map(normalizeChromeLabel)
      .filter((label): label is string => label != null),
  );
}

function chromeHrefKey(href: string, pageUrl: string): string | null {
  const absolute = comparableUrl(href, pageUrl);
  if (!absolute) return null;
  return pathWithoutLocale(absolute) ?? absolute;
}

function chromeHrefKeysForLabel(
  page: { url: string; anchors: Array<{ href: string; text: string }> },
  label: string,
): Set<string> {
  const keys = new Set<string>();
  for (const anchor of page.anchors) {
    if (normalizeChromeLabel(anchor.text) !== label) continue;
    const key = chromeHrefKey(anchor.href, page.url);
    if (key) keys.add(key);
  }
  return keys;
}

function translatedCounterpartLabel(
  page: { url: string; anchors: Array<{ href: string; text: string }> },
  sourceLabel: string,
  hrefKeys: Set<string>,
): string | null {
  for (const anchor of page.anchors) {
    const label = normalizeChromeLabel(anchor.text);
    if (!label || label === sourceLabel) continue;
    const key = chromeHrefKey(anchor.href, page.url);
    if (key && hrefKeys.has(key)) return label;
  }
  return null;
}

/**
 * A label shown on every sampled source page is site chrome. If a target locale
 * shows that exact source label on some pages and a translated label on the
 * same control (matched by href) on others, terminology is inconsistent.
 * A label that is simply omitted on another template is not a translation.
 * Brand names stay consistent everywhere, so they do not trigger this.
 */
const scoreTerminologyConsistency: HeuristicScorer = (context) => {
  const source = sourceLanguage(context.detectedLocales);
  const grouped = groupPagesByLanguage(
    context.pages.filter(
      (page) =>
        page.status >= 200 &&
        page.status < 400 &&
        page.anchors.length >= TERMINOLOGY_MIN_CHROME_LINKS,
    ),
  );
  const sourcePages = grouped.get(source) ?? [];
  if (sourcePages.length < TERMINOLOGY_MIN_PAGES) {
    return { status: "na" };
  }
  const [firstSource, ...restSource] = sourcePages.map(chromeLabels);
  const sharedSourceLabels = [...firstSource!].filter((label) =>
    restSource.every((labels) => labels.has(label)),
  );

  const findings: LocalisationAuditFinding[] = [];
  let inspectedLanguages = 0;
  for (const [language, pages] of grouped) {
    if (language === source || pages.length < TERMINOLOGY_MIN_PAGES) continue;
    inspectedLanguages += 1;
    const labelsByPage = pages.map((page) => ({ page, labels: chromeLabels(page) }));
    for (const label of sharedSourceLabels) {
      const withLabel = labelsByPage.filter((entry) => entry.labels.has(label));
      const without = labelsByPage.filter((entry) => !entry.labels.has(label));
      if (withLabel.length === 0 || without.length === 0) continue;
      const hrefKeys = new Set<string>();
      for (const entry of withLabel) {
        for (const key of chromeHrefKeysForLabel(entry.page, label)) {
          hrefKeys.add(key);
        }
      }
      if (hrefKeys.size === 0) continue;
      const translated = without
        .map((entry) => ({
          page: entry.page,
          label: translatedCounterpartLabel(entry.page, label, hrefKeys),
        }))
        .find((entry) => entry.label != null);
      if (!translated?.label) continue;
      findings.push(
        creditFinding({
          id: `terminology-${findings.length}`,
          creditId: "terminology-consistency",
          category: "linguistic",
          severity: "medium",
          title: "Terminology inconsistency",
          summary: `"${label}" stays in the source language on ${withLabel.length} of ${labelsByPage.length} ${language} pages and is translated on the rest.`,
          where: formatFindingWhere({
            section: "Site chrome",
            tag: "<nav>, <footer>, or <button>",
          }),
          url: withLabel[0]?.page.url,
          evidence: clipFindingEvidence(
            `"${label}" on ${withLabel[0]?.page.url}; "${translated.label}" on ${translated.page.url}`,
          ),
          advice: `Use one translated label for "${label}" across all ${language} pages.`,
          confidence: 85,
        }),
      );
    }
  }

  if (inspectedLanguages === 0) {
    return { status: "na" };
  }
  return scored(
    passingShareScore(Math.max(sharedSourceLabels.length * inspectedLanguages, 1), findings.length),
    findings,
  );
};

const scoreCrossPageConsistency: HeuristicScorer = () => {
  // Nav-label variance across pages is usually noise for lead-gen audits
  // (e.g. "Digital gov" vs "Digital GOV") and is not scored here.
  return { status: "na" };
};

const lunaOnly: HeuristicScorer = () => ({ status: "inconclusive" });

export const linguisticHeuristicScorers: Record<string, HeuristicScorer> = {
  "translation-completeness": scoreTranslationCompleteness,
  "translation-coverage": scoreTranslationCoverage,
  "mixed-language": scoreMixedLanguage,
  "terminology-consistency": scoreTerminologyConsistency,
  "cross-page-consistency": scoreCrossPageConsistency,
  "translation-accuracy": lunaOnly,
  fluency: lunaOnly,
  "brand-voice": lunaOnly,
  "grammar-and-style": lunaOnly,
};
