# Feature inventory: Hyperlocalise vs Crowdin, Phrase, Smartling

Internal working doc for reviewing the `/compare` pages. It is not published.

- **Hyperlocalise** features come from our own docs (`docs/platform`, `docs/cli`), marketing copy and the Iris app's tools.
- **Competitor** features come from their public websites, read on 2026-11-29. Source URLs are at the bottom.
- "Not found" means the feature was not on the public pages we read. It does not prove the feature is missing, so check before putting it on a page.

**Legend:** ✅ native · 🧩 marketplace app, partner or paid add-on · 💼 enterprise tier only · 🛎 sold as a human service · ❌ not found on public pages

---

## 1. Hyperlocalise: what we actually have

### Language: TMS and translation

**Projects and editor**
- Native projects with source and target languages, teams, access control, archive and delete.
- **Project templates:** languages, TMs and glossaries in priority order, team, editor settings. Usable in the app and the API.
- **Custom fields API:** request reference, target markets, select fields with option lists.
- **Native version branches:** create, sync from the parent, merge back, protect, delete. Branches are available over the CDN and the API.
- **Content Editor (CAT):**
  - Queue filters: untranslated, needs review, approved, has issues, skipped, hidden, unsaved.
  - Machine-or-human view, a filtered download, and bilingual-file import.
  - Source text editing, with a setting for what happens to approved translations when the source changes.
  - Merge identical strings, and automatic grouping of identical strings.
  - Segment locks, hidden strings (bulk hide), max length, tags, design URL per segment and visual context.
  - String comments, revision history with restore, and "use translation as source".
- **Board:** a kanban for issues and decisions, with custom columns and issue templates.
- **Queries:** translators ask questions, and the questions are tracked to an answer. Also available through the API and CSV import.

**Language resources**
- **Translation memory:** match bands, concordance search, segment editing and deletion, entry search with pagination, TMX import and export.
- **Glossaries:** concept-based, with import and export, and org or team ownership.
- **Spellcheck:** custom dictionaries in the CAT tool and the CLI.

**Jobs and people**
- Translation, proofread and post-edit tasks.
- **Chained tasks:** "Comes after" queues a task until the step before it is done.
- Due dates, a per-locale run activity feed, retry, cancel and mark done.
- Roles for admin, developer, translator and reviewer. A **vendor** role sees only its task's languages. Vendor team managers.

**Reports**
- Word counts, TM match bands, each person's work, time, AI usage and cost.
- **Rate cards and budgets**, paid by memory match or by **post-edit distance**.
- Available through MCP, the API and exports.

**Quality**
- **QA reports:** a quality score plus an AI **quality estimate**, with findings to review and promote to issues.
- Issues for placeholders, terminology and context.
- **Content domain presets** for medical, legal and financial (see Regulation).

**Connected TMS (run on top)**
- Crowdin, Lokalise, Phrase Strings and Smartling projects open in our editor, automations and QA.
- Glossaries and TMs can be copied into Hyperlocalise.
- The CLI syncs with Crowdin, Lokalise, Phrase, Smartling, POEditor and Lilt.

**File formats**
- 39 formats in the CLI, including ICU/FormatJS, XLIFF, ARB, xcstrings, stringsdict, RESX, PO, Fluent, Qt, Lottie, SVG, SRT, VTT, SBV, DOCX, PPTX, XLSX and PDF.
- The platform handles Office files (Word, PowerPoint, Excel) with File view editing, and PDF.

### Culture: market fit beyond translation

**Guidelines**
- Leave guidelines where they already live: **Google Drive, Notion, SharePoint**, an uploaded file, or typed text.
- Agents read them through passages and "always apply" rules.
- A **QA check against guidelines** runs before content ships.

**Domains (market research per locale)**
- Verify your site.
- Per market: **keyword research, rank tracking, AI visibility (how AI assistants answer about you), a prompt explorer, and Search Console**.
- Research feeds back into the work: market terms go into glossaries and AI-visibility notes go into guidelines.

**Localisation audit** (free, public, with a leaderboard)
- Four dimensions: Technical, Linguistic, Contextual and Visual.
- Checks include hreflang and locale routing, localized SEO metadata, international formatting (currency, numbers, dates), CTA intent, **cultural adaptation** (for example a US phone number on a local page), RTL support, font and script support, CJK typography, text overflow and layout breakage measured in a real browser, and localized images.

**Hyperlab (market experiments)**
- Ship a different feature or flow in one market, for example a new checkout in Japan while France keeps the original.
- Measure the result, then roll out. Works with Statsig.

**Multilingual Content Studio**
- One workspace for drafting and reviewing campaign content in every language, against guidelines, glossary and brand voice.

**Iris (desktop app, Mac today)** handles creative localisation natively:
- **Images:** rewrite on-image copy, edit or regenerate images, fonts per locale, check each locale's layout.
- **Video:** subtitles, transcription, **dubbing with voices and saved voices**, loudness and waveform, scene cuts and beats, on-screen text detection.
- **Motion graphics and generation:** promos, ads, explainers, and image generation for market-specific creatives.
- Also covers projects, QA, glossary, TM and guidelines, so the whole workspace is reachable from one agent.

### Regulation: compliance before publish

- **Content domain presets (medical, legal, financial):**
  - The estimator treats dosage, defined-term and amount changes as severe.
  - The lowest score threshold rises to 85 for medical and legal, 80 for financial.
  - Every Run QA step then reports that human review is needed.
- **Policy libraries as guidelines:** legal keeps the PDF in SharePoint or Drive, and agents check drafts against it, for example "German advertising: no superlatives".
- **Scheduled audits:** automations audit the product and website every day against policy.
- **Review gates:** only chosen roles approve, a workflow can pause for a reviewer, and issues are tracked until they're resolved.
- **Audit trail:** activity logs, revision history and segment locks.
- **Not covered yet:** checks run on text, so images and video are reviewed by eye. The domain presets are fixed. (Both are good "coming next" items.)

### Platform, AI and developer

**AI**
- **Iris agent** across every surface.
- **Bring your own LLM:** 11+ providers in the CLI, including OpenAI, Anthropic, Gemini, Azure OpenAI, Bedrock, Mistral, Groq, OpenRouter, AI Gateway, Ollama and LM Studio.
- Organization memory, "ask about any string", briefs on recent source changes, translate in chat.
- AI spend tracking.

**Visual workflows**
- Typed data between nodes, loops and branching, JSON parse and validate.
- Inbound webhook triggers, file-path filters, reusable child workflows.
- Built-in steps: Run QA, pause for a reviewer, route people and due dates, create jobs, scheduled follow-up of edits.
- Dry runs, published versions, undo and redo, a builder assistant, and **external MCP servers inside automations**.

**Content sync** with connected tools: ingest content, then push translations back.

**Developer**
- Public REST API with personal access tokens, and an MCP server for coding agents.
- **Signed job webhooks.**
- CDN distributions on our CDN or **your own S3**, with rotate and revoke.
- **OTA JavaScript SDK** for react-intl, next-intl, i18next, vue-i18n and svelte-i18n, with offline cache.
- CLI with `eval`, `check` and `validate`, and a GitHub Action drift check.

**Integrations (about 39 listed)**

| Group | Tools |
| --- | --- |
| Code | GitHub, GitLab, Bitbucket |
| Planning | Linear, Jira |
| Design | Figma, Canva |
| CMS | Contentful, Sanity (plus a Studio plugin), Storyblok, Webflow |
| CRM and support | HubSpot, Intercom |
| Email and messaging | Braze, Iterable, Customer.io, Mailchimp, Loops, Resend, SendGrid |
| Docs and chat | Google Drive, Notion, SharePoint, Slack (including image localisation), Microsoft Teams |
| SEO | Ahrefs, Semrush, Similarweb, Search Console |
| Experiments and ads | Statsig, Zernio |
| TMS | Crowdin, Lokalise, Phrase, Smartling |

**Pricing:** plans include the TMS, an AI credit each month, and agent runs. Enterprise adds SSO, an SLA, custom limits and help with security reviews.

---

## 2. Head-to-head matrix

### Language

| Capability | Hyperlocalise | Crowdin | Phrase | Smartling |
| --- | --- | --- | --- | --- |
| Projects, CAT editor, TM, glossary | ✅ | ✅ | ✅ | ✅ |
| Version branches | ✅ native, with merge and protect | ✅ | ✅ Strings only (Business+) | ❌ |
| Project templates | ✅ | ✅ | ✅ | ❌ |
| Translator queries tracked to an answer | ✅ | comments and mentions | comments | issue management |
| Issue board (kanban) | ✅ | ❌ | ❌ | issues list |
| Spellcheck with custom dictionaries | ✅ | ✅ 40+ languages | ✅ | ✅ |
| Rule-based QA checks | ✅ | ✅ 50+ checks | ✅ | ✅ |
| AI quality score per segment | ✅ quality estimate | 🧩 LQA app (MQM) | ✅ QPS, MQM 2.0 | ✅ LQA Agent, MQM |
| Chained proofread and post-edit tasks | ✅ | 💼 workflows | ✅ | ✅ |
| Vendor access limited to the task's languages | ✅ | 💼 | ✅ | 💼 |
| Pay vendors by post-edit distance | ✅ rate cards | ❌ | ❌ | ❌ |
| Run on top of another TMS | ✅ Crowdin, Lokalise, Phrase, Smartling | ❌ | ❌ | ❌ |
| Bring your own LLM keys | ✅ 11+ providers | ✅ via apps | ✅ BYO engine | ✅ AI Hub |
| OTA delivery | ✅ web JS SDK, your own S3 | ✅ iOS and Android | ✅ mobile and web (Strings) | ❌ |
| Signed job webhooks | ✅ | ✅ | ✅ | ✅ |
| MCP server for coding agents | ✅ | ✅ agent skills | ✅ | ✅ |
| File formats | 39 (CLI), plus Office and PDF | 50 | 50+ | not stated |
| Human translation services | ❌ bring your own | 🧩 vendor marketplace | 🧩 partners | 🛎 4,000+ linguists |

### Culture

| Capability | Hyperlocalise | Crowdin | Phrase | Smartling |
| --- | --- | --- | --- | --- |
| Guidelines read from Drive, Notion and SharePoint | ✅ | ❌ style guide only | ❌ style guides | ❌ style rules |
| Check copy against guidelines before publish | ✅ | ❌ | ❌ | ❌ |
| Keyword research per market | ✅ | ❌ | ❌ | 🛎 SEO service |
| Rank tracking and Search Console per locale | ✅ | ❌ | ❌ | ❌ |
| AI visibility (how assistants answer in each market) | ✅ | ❌ | ❌ | ❌ |
| Live-site localisation audit (RTL, CJK, overflow, cultural formats) | ✅ free | ❌ | ❌ | ❌ |
| Market experiments (a different feature per market) | ✅ Hyperlab | ❌ | ❌ | ❌ |
| Tone and cultural adaptation by audience | ✅ guidelines, studio | 🧩 transcreation app | ✅ Auto Adapt | ✅ Language Adaptation, style rules |
| Image copy rewrite and regeneration | ✅ Iris | ❌ assets as files | ❌ | 🧩 Adobe connectors |
| Subtitles and transcription | ✅ Iris | QA checks only, 🧩 apps | 🧩 Studio add-on | 🛎 service |
| AI dubbing and voices | ✅ Iris | 🧩 Dubbing Studio, LipDub apps | 🧩 Studio add-on | 🛎 voice-over service |
| Motion graphics and market creatives | ✅ Iris | ❌ | ❌ | ❌ |
| Website proxy translation | ❌ | ❌ | ❌ | ✅ GDN |

### Regulation

| Capability | Hyperlocalise | Crowdin | Phrase | Smartling |
| --- | --- | --- | --- | --- |
| Content domain presets (medical, legal, financial) | ✅ | ❌ | ❌ | 🛎 suitability guidance only |
| Stricter scoring and forced human review in regulated domains | ✅ | ❌ | ❌ | ❌ |
| Check against your own legal or policy documents | ✅ | ❌ | ❌ ("compliance rules", none named) | ❌ |
| Scheduled compliance audits of product and site | ✅ automations | ❌ | ❌ | ❌ |
| Harmful-content or PII flags | ❌ | 💼 AI content checks, 🧩 PII app | ✅ Studio PII detection | ❌ |
| Approval limited by role | ✅ | 💼 | ✅ | 💼 |
| Security certifications | confirm (see trust centre) | ISO 27001 | ISO 27001, SOC 2 Type II | SOC 2, ISO 27001, 42001, 17100, 13485, PCI L1, HITRUST e1 |

---

## 3. Where Hyperlocalise wins (pick from these for the pages)

**Against all three**
1. **Culture and regulation are built in, not bolted on.** None of them connects to the policy docs legal already owns or checks drafts against them before publish.
2. **Market intelligence lives in the same workspace:** keyword research, rank tracking, Search Console, AI visibility and a live-site audit. They stop at the translated file.
3. **Market experiments with Hyperlab.** No TMS lets you ship a different feature to one market and measure it.
4. **Creative localisation without add-ons.** Iris does image copy, subtitles, dubbing and motion natively. Crowdin uses marketplace apps, Phrase sells Studio as an add-on, and Smartling sells it as a human service.
5. **Regulated-content presets** that raise thresholds and force human review.
6. **Works on top of their TMS.** Not one of them works on top of another.
7. **Visual workflows with MCP servers, webhooks, loops and reviewer pauses.** These are on every plan. Phrase Orchestrator allows 3 workflows on Team and Business, and Crowdin workflows are Enterprise only.
8. **Pay vendors by post-edit distance**, with rate cards and budgets.

**Against Crowdin specifically**
- Native creative, dubbing and LQA. Crowdin's version of each is a third-party app.
- Guidelines from Drive, Notion and SharePoint, versus a style guide field.
- Vendors, workflows, custom QA and SAML are Enterprise-only at Crowdin.
- Web OTA and a bring-your-own S3 CDN, versus Crowdin's mobile-first OTA.
- An issue board and translator queries.
- Domains, audit and Hyperlab: Crowdin has nothing comparable.

**Against Phrase specifically**
- One product. Phrase splits into TMS, Strings, Orchestrator, Studio, Portal and Data, each with its own limits and add-ons.
- Branching is Strings-only and Business+ at Phrase. Ours is native on projects.
- Studio (dubbing and subtitles) and Phrase Data are paid add-ons. Iris and Reports are included.
- Phrase's "compliance rules" are unnamed. We have domain presets plus checks against your own policies.

**Against Smartling specifically**
- No branches or OTA found at Smartling. We have both. Smartling has [signed webhooks](https://help.smartling.com/en-us/articles/16966098-smartling-webhooks-technical-reference).
- Smartling's culture and SEO work is a human service. Ours is self-serve tooling.
- Smartling keeps TM for 180 days on Core. Check our retention so we can say ours is unlimited.

## 4. Where they're genuinely stronger (keep the pages fair)

- **Crowdin:** a 700+ app marketplace, crowdsourcing and community translation, more QA check types out of the box, and mobile OTA SDKs.
- **Phrase:** enterprise scale and depth, 30+ MT engines with Autoselect, custom MT training, a submitter portal, vendor bidding, and SOC 2 Type II plus EU/US data residency.
- **Smartling:** in-house human translation (4,000+ linguists, a satisfaction guarantee), the GDN website proxy, and the broadest certification list (HITRUST, ISO 13485, ISO 42001).

## 5. What the current compare pages miss

The pages today have nine table rows and mostly talk about "translation, creative, release". Rows worth adding or rewording:

- **Language:**
  - Version branches.
  - An issue board and translator queries.
  - QA estimate and score.
  - Rate cards with post-edit pricing.
  - Web OTA with your own S3.
  - Signed webhooks.
  - Working on top of an existing TMS.
- **Culture:**
  - Guidelines from Drive, Notion and SharePoint.
  - Keyword research and rank tracking per market.
  - AI visibility.
  - The live-site audit.
  - Hyperlab market experiments.
  - Native image, subtitles and dubbing work in Iris.
- **Regulation:**
  - Content domain presets.
  - Checks against your own policy documents.
  - Scheduled audits.
  - Approval limited by role.
  - An audit trail.

## 6. Verify before publishing

1. **Our security certifications:** what the trust centre can claim (SOC 2? ISO 27001?).
2. **TM retention** on our plans, to use against Smartling's 180 days on Core.
3. **Iris on more platforms:** is it on the roadmap? The current page says it is.
4. **Lokalise is also connected.** Decide whether to add a Lokalise compare page.
5. **Competitor "❌" cells:** spot-check each one we put on a page, especially:
   - Crowdin custom QA, webhooks on non-Enterprise plans.
   - Phrase "compliance rules".
   - Smartling branches, OTA.
6. **Crowdin's language count:** its own pages say both 150+ and 300+.

## Sources (read 2026-11-29)

- **Crowdin:**
  - crowdin.com/features, /pricing, /enterprise
  - /features/ai-translation, /features/quality-assurance, /features/agents-to-provide-context-with-crowdin, /features/ota-content-delivery
  - store.crowdin.com
  - support.crowdin.com/enterprise/ and /enterprise/supported-formats/
- **Phrase:**
  - phrase.com/platform/, /pricing/
  - /products/phrase-tms/, /products/phrase-strings/, /products/phrase-orchestrator/, /products/phrase-language-ai/
  - /quality-evaluation/, /platform/ai-solutions/quality-performance-score/, /platform/analytics/, /platform/phrase-studio/
  - /integrations/, /security/
- **Smartling:**
  - smartling.com/software/, /plans, /translation-management-system
  - /software/cat-tool, /software/ai-translation-solutions, /software/quality, /software/api, /software/translation-analytics
  - /ai-hub, /website-translation-proxy, /translation-services, /security
- **Hyperlocalise:**
  - `docs/platform/**` and `docs/cli/**`
  - `apps/hyperlocalise-web/src/components/marketing/**`
  - Iris MCP tool list
