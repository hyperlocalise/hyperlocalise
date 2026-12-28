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
    words: /(?<![{\w/.<])\bsegments?\b(?!\s*,)/i,
    use: '"string"',
    // Translation memories and splitting rules have segments. So do the texts a workflow joins.
    notIn:
      /marketing|integration-catalog|\/api\/|tm-segment|match-analysis|srx-editor|segmentation-dialog|\/workflows\//,
  },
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
