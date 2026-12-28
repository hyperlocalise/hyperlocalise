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
import { defineRule } from "@oxlint/plugins";

/** Texts about other products, and pages that are written to sell. */
const OUTSIDE = /marketing|integration-catalog|\/api\//;

/** Words that were replaced. `where` limits a word that is right elsewhere, such as a Linear issue. */
const RETIRED: readonly { words: RegExp; use: string; where?: RegExp; notIn?: RegExp }[] = [
  { words: /^(?:ask|raise) a question$/i, use: '"New query"' },
  { words: /\bOpen Editor\b/, use: '"Open editor"' },
  {
    // Not everyone can change the plan, so the button comes from `PlanWayOutButton`.
    words: /\bupgrade (?:(?:your|the) )?(?:plan|workspace)\b/i,
    use: '"Change plan"',
    notIn: /marketing/,
  },
  {
    words: /\bissues?\b(?!\s*[,}])/i,
    use: '"query"',
    where: /\/(?:packages\/queries|setting-up-queries|issue-sheet|mentioning|browsing-inbox)\//,
  },
  {
    // Not `{locale}`, a folder such as `locales/en`, or "locale-aware".
    words: /(?<![{\w/.<])\blocales?\b(?![/-])(?!\s*(?:,\s*(?:plural|select|number)\b|files?\b))/i,
    use: '"language"',
    // Other services have locales of their own, and an app may ask for one that is no language here.
    notIn:
      /marketing|integration-catalog|\/seo\/|\/api\/|connector-settings|google-drive|push-ui|distribution-delivery|srx-editor/,
  },
  {
    words: /(?<![{\w/.<]|TM )\bsegments?\b(?!\s*,)/i,
    use: '"string"',
    // Translation memories and splitting rules have segments. So do the texts a workflow joins.
    notIn:
      /marketing|integration-catalog|\/api\/|match-analysis|srx-editor|segmentation-dialog|\/workflows\//,
  },
  // The approved list of names is in DESIGN.md, "A feature has one name everywhere".
  {
    // Not `{memory}`.
    words: /(?<!translation )(?<![{\w])\bmemor(?:y|ies)\b/i,
    use: '"translation memory", or "TM" where room is short',
    notIn: OUTSIDE,
  },
  { words: /\bTM segments?\b|^translation units?$/i, use: '"TM entry"', notIn: OUTSIDE },
  {
    // Not the verb, as in "Finding context".
    words:
      /(?<![{\w])\bfindings\b|\b(?:QA|a|this|each|per|next|previous|#) finding\b(?!s? \w+ing)/i,
    use: '"QA issue"',
    notIn: OUTSIDE,
  },
  {
    words: /\b(?:AI|translation|get) recommendations?\b|(?<![{\w])\bproposals?\b/i,
    use: '"suggestion"',
    notIn: OUTSIDE,
  },
  {
    words:
      /\b(?:(?:waiting for|ready for|awaiting|pending) (?:your )?review|in review|unreviewed)\b/i,
    use: '"Needs review", or "to review" after a number,',
    notIn: OUTSIDE,
  },
  { words: /^not translated$|\bnot translated yet\b/i, use: '"untranslated"', notIn: OUTSIDE },
  { words: /^succeeded$|\bcomplete anyway\b/i, use: '"Done" or "Mark done"', notIn: OUTSIDE },
  { words: /\bteammates?\b/i, use: '"member"', notIn: OUTSIDE },
  {
    // Crowdin has organizations of its own.
    words: /\borgani[sz]ations?\b/i,
    use: '"workspace"',
    notIn: /marketing|integration-catalog|\/api\/|crowdin-user-pat|tms-provider-credential/,
  },
  { words: /\bdeadlines?\b/i, use: '"due date"', notIn: OUTSIDE },
  { words: /\bconfirm(?:ed)? exact matches\b/i, use: '"approve"', notIn: OUTSIDE },
  {
    // "Pull" stays for the command line and for Git, where translations are pulled into a repository.
    words: /\bingest|\bpull only\b|\bwrite-?back\b/i,
    use: '"import" for what comes in and "push" for what goes out',
    notIn: OUTSIDE,
  },
  { words: /\bpick(?:s|ed)?\b(?! up (?!to\b))/i, use: '"choose"', notIn: OUTSIDE },
  {
    // Other services have settings that are "enabled".
    words: /(?<![{\w])\b(?:enable|disable)[ds]?\b|\b(?:de)?activate[ds]?\b/i,
    use: '"turn on" or "turn off"',
    notIn:
      /marketing|integration-catalog|\/api\/|loops-push|tms-provider-credential|model-picker|ai-engine-page/,
  },
  { words: /\blog out\b/i, use: '"sign out"', notIn: OUTSIDE },
];
/** Issues of another service, and problems that QA finds, keep their word. */
const OTHER_ISSUES = /\b(?:QA|Linear|Jira|GitHub|GitLab)\b/;

export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "A feature has one name everywhere." },
  },
  create(context) {
    const words = RETIRED.filter(
      ({ where, notIn }) =>
        (!where || where.test(context.filename)) && !notIn?.test(context.filename),
    );
    return {
      Property(node) {
        if (node.key.type !== "Identifier" || node.key.name !== "defaultMessage") return;
        const { value } = node;
        if (value.type !== "Literal" || typeof value.value !== "string") return;
        const text = value.value;
        for (const { words: retired, use, where } of words) {
          if (!retired.test(text) || (where && OTHER_ISSUES.test(text))) continue;
          context.report({
            node: value,
            message: `A feature has one name everywhere. Say ${use} here.`,
          });
        }
      },
    };
  },
});
