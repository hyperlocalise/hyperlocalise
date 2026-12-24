// Search Console (https://developers.google.com/webmaster-tools/v1/api_reference_index) for the
// Google accounts of server.mjs:
//   GET  /webmasters/v3/sites                                  the account's sites
//   POST /webmasters/v3/sites/{site}/searchAnalytics/query     clicks and impressions, grouped
//   POST /v1/urlInspection/index:inspect                       what Google knows about a page
//
// A site is { siteUrl, permissionLevel, rows, pages }. Every number comes from `rows`, which are
// { daysAgo, query, page, country, clicks, impressions, position }, one for a day, a search, a page
// and a country (`fra`). `pages` holds the coverage of a page by its address, such as "Submitted and
// indexed". A page that is not there is unknown to Google.
const SITES = "/webmasters/v3/sites";
const INSPECT = "/v1/urlInspection/index:inspect";
const DAY_MS = 24 * 60 * 60 * 1000;

export function isSearchConsolePath(path) {
  return path === SITES || path.startsWith(`${SITES}/`) || path === INSPECT;
}

const dayOf = ({ daysAgo }) => new Date(Date.now() - daysAgo * DAY_MS).toISOString().slice(0, 10);

function matches(row, { dimension, operator = "equals", expression }) {
  if (operator !== "equals") {
    throw new Error(`no answer for the filter operator ${operator}`);
  }
  return row[dimension] === expression;
}

function queryAnalytics(site, body) {
  const { startDate, endDate, dimensions = [], dimensionFilterGroups = [], rowLimit = 1000 } = body;
  const filters = dimensionFilterGroups.flatMap((group) => group.filters ?? []);
  const rows = (site.rows ?? [])
    .map((row) => ({ ...row, date: dayOf(row) }))
    .filter((row) => row.date >= startDate && row.date <= endDate)
    .filter((row) => filters.every((filter) => matches(row, filter)));
  const groups = Map.groupBy(rows, (row) => JSON.stringify(dimensions.map((name) => row[name])));
  const answered = [...groups].map(([keys, members]) => {
    const sum = (value) => members.reduce((total, row) => total + value(row), 0);
    const clicks = sum((row) => row.clicks);
    const impressions = sum((row) => row.impressions);
    return {
      keys: JSON.parse(keys),
      clicks,
      impressions,
      ctr: impressions ? clicks / impressions : 0,
      position: impressions ? sum((row) => row.position * row.impressions) / impressions : 0,
    };
  });
  // As in Search Console: days in order, everything else by clicks.
  answered.sort(
    dimensions[0] === "date"
      ? (a, b) => a.keys[0].localeCompare(b.keys[0])
      : (a, b) => b.clicks - a.clicks,
  );
  return { rows: answered.slice(0, rowLimit), responseAggregationType: "byProperty" };
}

function inspect(site, { inspectionUrl }) {
  const coverageState = site.pages?.[inspectionUrl];
  return {
    inspectionResult: {
      inspectionResultLink: "https://search.google.com/search-console/inspect",
      indexStatusResult: coverageState
        ? { verdict: "PASS", coverageState, robotsTxtState: "ALLOWED", indexingState: "INDEXING_ALLOWED" }
        : { verdict: "NEUTRAL", coverageState: "URL is unknown to Google" },
    },
  };
}

/** The answer to a call, or undefined when the account has no such site. */
export function answerSearchConsole(sites, method, path, body) {
  if (method === "GET" && path === SITES) {
    return {
      siteEntry: sites.map(({ siteUrl, permissionLevel = "siteOwner" }) => ({
        siteUrl,
        permissionLevel,
      })),
    };
  }
  const siteUrl =
    path === INSPECT ? body.siteUrl : decodeURIComponent(path.slice(SITES.length + 1).split("/")[0]);
  const site = sites.find((entry) => entry.siteUrl === siteUrl);
  if (!site || method !== "POST") {
    return undefined;
  }
  return path === INSPECT ? inspect(site, body) : queryAnalytics(site, body);
}
