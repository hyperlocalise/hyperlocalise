// The host names the mock gateway answers for, and the mock behind each one. The Dockerfile puts
// these names in the certificate. Each also needs a network alias on mock-gateway in
// docker-compose.e2e.yml: server.mjs stops at start when one is missing, because calls to that host
// would leave the stack.
//
// null: the stack has no mock for the service yet. A call gets an error and a log line instead of
// reaching the real service.
export const ROUTES = {
  // Crowdin's API, and its OAuth server.
  "api.crowdin.com": "http://crowdin-mock:4051",
  "accounts.crowdin.com": "http://crowdin-mock:4051",
  // What tests save as a connection's base URL, so they never name the real service.
  "api.crowdin-mock.test": "http://crowdin-mock:4051",
  // What go-svc calls as its AI gateway.
  "ai-gateway-mock.test": "http://ai-mock:4010",
  // Braze has a host for each cluster. The other clusters have no route.
  "rest.iad-03.braze.com": "http://braze-mock:4351",
  "api.hubapi.com": "http://hubspot-mock:4061",
  "www.googleapis.com": "http://google-drive-mock:4241",
  // TURBOPUFFER_REGION is e2e.
  "e2e.turbopuffer.com": "http://turbopuffer-mock:4040",
  "api.linear.app": "http://linear-mock:4081",
  "api.atlassian.com": "http://jira-mock:4361",
  "api.laratranslate.com": "http://lara-mock:4161",
  // DeepL has a host of its own for the keys of its free plan.
  "api.deepl.com": "http://deepl-google-mock:4281",
  "api-free.deepl.com": "http://deepl-google-mock:4281",
  "translation.googleapis.com": "http://deepl-google-mock:4281",
  // Lokalise's API, and its OAuth server.
  "api.lokalise.com": "http://lokalise-mock:4211",
  "app.lokalise.com": "http://lokalise-mock:4211",
  "api.smartling.com": "http://smartling-mock:4181",
  // Phrase TMS, with its OAuth server.
  "cloud.memsource.com": "http://phrase-mock:4201",
  // Phrase Strings, which only the hl command line calls.
  "api.phrase.com": "http://phrase-mock:4202",
  "api.poeditor.com": "http://poeditor-mock:4381",
  "api.lilt.com": "http://lilt-mock:4391",
  // The hosts of Weblate and Tolgee, and a Weblate that a company runs on a server of its own.
  "hosted.weblate.org": "http://string-tms-mock:4401",
  "weblate.harbour-e2e.test": "http://string-tms-mock:4401",
  "app.tolgee.io": "http://string-tms-mock:4402",
  "rest.api.transifex.com": "http://string-tms-mock:4403",
  "pontoon.mozilla.org": "http://string-tms-mock:4404",
  "slack.com": "http://slack-mock:4120",
  "api.github.com": "http://github-mock:4140",
  // Where the `git` in a sandbox clones and pushes.
  "github.com": "http://github-mock:4140",
  // GitLab's REST API, and Git over HTTPS for the repositories go-svc clones.
  "gitlab.com": "http://gitlab-mock:4151",
  "api.bitbucket.org": "http://bitbucket-mock:4251",
  // A customer's own S3-compatible storage: Floci, which checks the keys. Buckets go in the path.
  "storage.customer-bucket.test": "http://floci:4566",
  // A customer's own server that receives webhooks.
  "hooks.webhook-receiver.test": "http://webhook-receiver:4131",
  "api.contentful.com": "http://contentful-mock:4171",
  "upload.contentful.com": "http://contentful-mock:4171",
  // Where the files of Contentful's assets are.
  "images.ctfassets.net": "http://contentful-mock:4171",
  "api.webflow.com": "http://webflow-mock:4221",
  // Storyblok has a host for each region. The other regions have no route.
  "mapi.storyblok.com": "http://storyblok-mock:4231",
  "api-us.storyblok.com": "http://storyblok-mock:4231",
  // Sanity has a host for each project. Tests have this one.
  "api.sanity.io": "http://sanity-mock:4261",
  "harbour1.api.sanity.io": "http://sanity-mock:4261",
  // Intercom has a host for each region, and tells the token's region by which one accepts it.
  "api.intercom.io": "http://intercom-mock:4271",
  "api.eu.intercom.io": "http://intercom-mock:4271",
  "api.au.intercom.io": "http://intercom-mock:4271",
  // Customer.io has a host for each region, and a key works in one of them.
  "api.customer.io": "http://customer-io-mock:4331",
  "api-eu.customer.io": "http://customer-io-mock:4331",
  "app.loops.so": "http://loops-mock:4311",
  // Where Mailchimp says which data center an account is in, and the one that tests have.
  "login.mailchimp.com": "http://mailchimp-mock:4341",
  "us21.api.mailchimp.com": "http://mailchimp-mock:4341",
  "api.notion.com": "http://notion-mock:4491",
  "prod-files-secure.s3.us-west-2.amazonaws.com": "http://notion-mock:4491",
  // Zendesk has a host for each account and each brand. Tests have these, and nobody uses the third.
  "harbour-e2e.zendesk.com": "http://zendesk-mock:4371",
  "harbour-shop-e2e.zendesk.com": "http://zendesk-mock:4371",
  "vacant-e2e.zendesk.com": "http://zendesk-mock:4371",
  // One for each of Iterable's data centers.
  "api.iterable.com": "http://iterable-mock:4321",
  "api.eu.iterable.com": "http://iterable-mock:4321",
  "zernio.com": "http://zernio-mock:4411",
  // The MCP servers of Ahrefs and Semrush, where automations look up keywords.
  "api.ahrefs.com": "http://seo-tools-mock:4421",
  "mcp.semrush.com": "http://seo-tools-mock:4421",
  // Not a real service. It shows what a call to a service without a mock gets.
  "no-mock.test": null,
  // Vercel BotID, which decides whether a visitor is a bot. Nothing else of Vercel's API has a mock.
  "api.vercel.com": "http://botid-mock:4280",
  // DataForSEO, the search data behind Domains.
  "api.dataforseo.com": "http://dataforseo-mock:4291",
  // The part of Search Console's API that inspects a page. The rest is on www.googleapis.com.
  "searchconsole.googleapis.com": "http://google-drive-mock:4241",
};

/**
 * Websites that tests make: every name one level below this. dns.mjs answers for them, so they need
 * no network alias.
 */
export const WEBSITE_DOMAIN = "website-mock.test";
export const WEBSITE_MOCK = "http://website-mock:4301";

/**
 * The AI providers that ai-mock answers for itself, over HTTPS. Only the proxy leads there: the
 * services of the stack find it by name. Keep these the same as PROVIDER_HOSTS in
 * docker/ai-mock-e2e/server.mjs.
 */
export const AI_PROVIDER_HOSTS = [
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
  "api.groq.com",
  "api.mistral.ai",
];
export const AI_PROVIDER_MOCK = { host: "ai-mock", port: 443 };
