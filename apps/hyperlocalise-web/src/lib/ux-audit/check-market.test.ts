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
import "dotenv/config";

import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({ judge: vi.fn(), allowed: vi.fn(async (_url: string) => true) }));

vi.mock("./judge-pages", () => ({ judgeUxAuditPages: mocks.judge }));
vi.mock("@/lib/localisation-audit/audit-browser-url-guard", () => ({
  isAllowedBrowserUrl: mocks.allowed,
}));

import {
  judgeUxAuditMarket,
  uxAuditSessionFor,
  visitUxAuditCheckout,
  visitUxAuditMarket,
  type OpenUxAuditBrowser,
} from "./check-market";
import { notifyUxAuditChanged } from "./notify-audit-changed";
import { beginUxAudit, finishUxAudit, listUxAuditCaptures } from "./store";

const fixture = createAuthTestFixture();
const SITE = "https://shop.example/";

async function seedAudit(
  countries = ["JP"],
  values: Partial<typeof schema.uxAudits.$inferInsert> = {},
) {
  const organizationId =
    values.organizationId ?? (await fixture.createLocalWorkosIdentity()).organization.id;
  const [audit] = await db
    .insert(schema.uxAudits)
    .values({ siteUrl: SITE, siteKey: "shop.example", ...values, organizationId })
    .returning();
  await db.insert(schema.uxAuditMarkets).values(
    countries.map((country, position) => ({
      auditId: audit!.id,
      country,
      locale: `en-${country}`,
      position,
    })),
  );
  const begun = await beginUxAudit(audit!.id);
  return { auditId: audit!.id, organizationId, marketIds: begun!.marketIds };
}

const readAudit = async (auditId: string) =>
  (await db.select().from(schema.uxAudits).where(eq(schema.uxAudits.id, auditId)))[0]!;
const readMarket = async (marketId: string) =>
  (await db.select().from(schema.uxAuditMarkets).where(eq(schema.uxAuditMarkets.id, marketId)))[0]!;

const judgedProblem = (captureId: string, title: string, knownProblemId: string | null = null) => ({
  knownProblemId,
  captureId,
  category: "prices",
  title,
  headline: title,
  reason: "They can't tell what they will pay.",
  devices: ["desktop"],
  impact: 8,
  confidence: 9,
  ease: 5,
});

type FakePage = { status?: number; html?: string; links?: string[]; opens?: () => void };

/** A browser that knows a few pages of the site. */
function browserWith(pages: Record<string, FakePage>, countryApplied: boolean | null = true) {
  const opened: string[] = [];
  const headers = vi.fn(async () => undefined);
  const close = vi.fn(async () => undefined);
  const context = {
    setExtraHTTPHeaders: headers,
    newPage: async () => {
      let url = "";
      const current = () => pages[url] ?? { status: 404 };
      return {
        setViewportSize: async () => undefined,
        goto: async (to: string) => {
          url = to;
          opened.push(to);
          current().opens?.();
          return {
            status: () => current().status ?? 200,
            headers: () => ({ "content-type": "text/html; charset=utf-8" }),
          };
        },
        waitForLoadState: async () => undefined,
        waitForTimeout: async () => undefined,
        url: () => url,
        content: async () => current().html ?? "<p>Shop</p>",
        evaluate: async (expression: string) =>
          expression.includes("scrollTo")
            ? undefined
            : {
                title: "Shop",
                language: "en",
                elements: [],
                height: 1200,
                links: (current().links ?? []).map((href) => ({ url: href, text: "" })),
              },
        screenshot: async () => Buffer.from("jpeg"),
        close: async () => undefined,
      };
    },
  };
  const open = vi.fn(async () =>
    ok({ context, close, countryApplied, sessionId: "s", connectUrl: "c", ownsContext: false }),
  ) as unknown as OpenUxAuditBrowser;
  return { open, opened, close, headers };
}

describe("checking a market", () => {
  afterEach(async () => {
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("visits from the market without answering a site's challenges", () => {
    expect(uxAuditSessionFor("VN")).toEqual({ country: "VN", recoversBlockedPages: false });
    expect(uxAuditSessionFor("SG")).toEqual({ region: "sg", recoversBlockedPages: false });
  });

  it("keeps each page on both devices, then saves what is wrong with them", async () => {
    const { auditId, marketIds } = await seedAudit();
    const marketId = marketIds[0]!;
    const browser = browserWith({
      [SITE]: { links: [`${SITE}pricing`, `${SITE}gone`] },
      [`${SITE}pricing`]: {},
    });

    expect(await visitUxAuditMarket(marketId, browser.open)).toBe(true);
    expect(browser.close).toHaveBeenCalledOnce();
    expect(browser.headers).toHaveBeenCalledWith({ "Accept-Language": "en-JP,en;q=0.9" });
    const captures = await listUxAuditCaptures(marketId);
    // The page that wasn't found is left out, and stops nothing.
    expect(captures.map(({ page, device, response }) => [page, device, response])).toEqual([
      ["home", "desktop", "200, text/html"],
      ["home", "phone", "200, text/html"],
      ["pricing", "desktop", "200, text/html"],
      ["pricing", "phone", "200, text/html"],
    ]);

    mocks.judge.mockResolvedValue({
      found: [judgedProblem(captures[2]!.id, "Prices show in US dollars")],
      fixedProblemIds: [],
    });
    await judgeUxAuditMarket(marketId);
    expect(mocks.judge.mock.calls[0]?.[0].captures[0].image).toEqual(Buffer.from("jpeg"));
    expect(await readMarket(marketId)).toMatchObject({ status: "checked", currentPage: null });
    await finishUxAudit(auditId);
    expect(await readAudit(auditId)).toMatchObject({ status: "finished", errorCode: null });
  });

  it("stops at a page that blocks it, and asks for no other", async () => {
    const { auditId, marketIds } = await seedAudit();
    const browser = browserWith({
      [SITE]: { links: [`${SITE}pricing`, `${SITE}about`] },
      [`${SITE}pricing`]: { status: 403 },
      [`${SITE}about`]: {},
    });
    expect(await visitUxAuditMarket(marketIds[0]!, browser.open)).toBe(false);
    expect(browser.opened).toEqual([SITE, `${SITE}pricing`]);
    expect(await readMarket(marketIds[0]!)).toMatchObject({
      status: "not_finished",
      reason: "blocked",
      currentPage: "pricing",
    });
    await finishUxAudit(auditId);
    expect((await readAudit(auditId)).status).toBe("failed");
  });

  it("doesn't report a market that it couldn't browse from", async () => {
    const { marketIds } = await seedAudit(["VN", "KP"]);
    const elsewhere = browserWith({ [SITE]: {} }, false);
    expect(await visitUxAuditMarket(marketIds[0]!, elsewhere.open)).toBe(false);
    expect(elsewhere.opened).toEqual([]);
    expect(elsewhere.close).toHaveBeenCalledOnce();
    const refused: OpenUxAuditBrowser = async () =>
      err({ code: "tilion_session_create_failed", status: 422 });
    await visitUxAuditMarket(marketIds[1]!, refused);
    for (const marketId of marketIds) {
      expect((await readMarket(marketId)).reason).toBe("country_unavailable");
    }
  });

  it("opens nothing that isn't public", async () => {
    const { marketIds } = await seedAudit();
    mocks.allowed.mockResolvedValueOnce(false);
    const browser = browserWith({ [SITE]: {} });
    expect(await visitUxAuditMarket(marketIds[0]!, browser.open)).toBe(false);
    expect(browser.opened).toEqual([]);
  });

  it("stops when the audit is cancelled, and leaves it cancelled", async () => {
    const { auditId, marketIds } = await seedAudit();
    const marketId = marketIds[0]!;
    let cancelled = Promise.resolve();
    const browser = browserWith({
      [SITE]: { links: [`${SITE}pricing`] },
      [`${SITE}pricing`]: {
        opens: () => {
          cancelled = (async () => {
            await db
              .update(schema.uxAudits)
              .set({ status: "cancelled" })
              .where(eq(schema.uxAudits.id, auditId));
            await db
              .update(schema.uxAuditMarkets)
              .set({ status: "not_finished", reason: "cancelled" })
              .where(eq(schema.uxAuditMarkets.id, marketId));
          })();
        },
        get html() {
          return "<p>Pricing</p>";
        },
      },
    });
    mocks.allowed.mockImplementation(async () => {
      await cancelled;
      return true;
    });
    expect(await visitUxAuditMarket(marketId, browser.open)).toBe(false);
    expect(await listUxAuditCaptures(marketId)).toHaveLength(2);
    const files = await db
      .select({ id: schema.storedFiles.id })
      .from(schema.storedFiles)
      .innerJoin(
        schema.uxAudits,
        eq(schema.uxAudits.organizationId, schema.storedFiles.organizationId),
      )
      .where(eq(schema.uxAudits.id, auditId));
    expect(files).toHaveLength(2);
    await finishUxAudit(auditId);
    expect((await readAudit(auditId)).status).toBe("cancelled");
    expect((await readMarket(marketId)).reason).toBe("cancelled");
  });

  it("goes through the checkout only when it was asked for, and the site is verified", async () => {
    const browser = browserWith({ [SITE]: {} });
    const plain = await seedAudit();
    expect(await visitUxAuditCheckout(plain.marketIds[0]!, browser.open)).toBe(true);
    const unverified = await seedAudit(["JP"], { includesCheckout: true });
    expect(await visitUxAuditCheckout(unverified.marketIds[0]!, browser.open)).toBe(true);
    expect(browser.open).not.toHaveBeenCalled();
    expect((await readMarket(unverified.marketIds[0]!)).checkout).toBeNull();
  });

  it("knows a problem again, sees when it is fixed, and says what is new", async () => {
    const { organization, user } = await fixture.createLocalWorkosIdentity();
    const check = async (
      judge: (captureId: string) => {
        found: ReturnType<typeof judgedProblem>[];
        fixedProblemIds: string[];
      },
    ) => {
      const audit = await seedAudit(["JP"], {
        organizationId: organization.id,
        trigger: "weekly",
        requestedByUserId: null,
      });
      const marketId = audit.marketIds[0]!;
      await visitUxAuditMarket(marketId, browserWith({ [SITE]: {} }).open);
      const [capture] = await listUxAuditCaptures(marketId);
      mocks.judge.mockResolvedValue(judge(capture!.id));
      await judgeUxAuditMarket(marketId);
      await finishUxAudit(audit.auditId);
      await notifyUxAuditChanged(audit.auditId);
      const saved = await db
        .select()
        .from(schema.uxAuditFindings)
        .where(eq(schema.uxAuditFindings.auditMarketId, marketId));
      return { ...audit, marketId, saved };
    };
    const fixedBy = async (problemId: string) =>
      (
        await db
          .select({ marketId: schema.uxAuditProblems.fixedByMarketId })
          .from(schema.uxAuditProblems)
          .where(eq(schema.uxAuditProblems.id, problemId))
      )[0]!.marketId;
    const notes = async () =>
      (
        await db
          .select()
          .from(schema.issueNotifications)
          .where(eq(schema.issueNotifications.recipientUserId, user.id))
      ).map(({ type, payload }) => ({ type, ...payload }));
    await db.insert(schema.uxAuditSchedules).values({
      organizationId: organization.id,
      createdByUserId: user.id,
      siteUrl: SITE,
      siteKey: "shop.example",
      markets: [{ country: "JP", locale: "ja-JP" }],
      includesCheckout: false,
      nextRunAt: new Date(Date.now() + 86_400_000),
    });

    // In a first check everything is found for the first time, so nothing is called new.
    const first = await check((id) => ({
      found: [judgedProblem(id, "US dollars")],
      fixedProblemIds: [],
    }));
    const { problemId } = first.saved[0]!;
    expect(first.saved[0]!.isNew).toBe(false);
    expect(await notes()).toEqual([]);

    const second = await check((id) => ({
      found: [judgedProblem(id, "Prices in dollars", problemId)],
      fixedProblemIds: [],
    }));
    expect(mocks.judge.mock.lastCall?.[0].known).toMatchObject([
      { id: problemId, title: "US dollars" },
    ]);
    expect(second.saved).toMatchObject([{ problemId, isNew: false }]);
    expect(await notes()).toEqual([]);

    const third = await check((id) => ({
      found: [judgedProblem(id, "No tax")],
      fixedProblemIds: [problemId],
    }));
    expect(await fixedBy(problemId)).toBe(third.marketId);
    expect(third.saved).toMatchObject([{ isNew: true }]);
    expect(await notes()).toMatchObject([
      { type: "ux_audit_changed", newProblemCount: 1, fixedProblemCount: 1 },
    ]);
    await notifyUxAuditChanged(third.auditId);
    expect(await notes()).toHaveLength(1);

    const fourth = await check((id) => ({
      found: [judgedProblem(id, "US dollars", problemId)],
      fixedProblemIds: [],
    }));
    expect(fourth.saved).toMatchObject([{ problemId, isNew: true }]);
    expect(await fixedBy(problemId)).toBeNull();
  });
});
