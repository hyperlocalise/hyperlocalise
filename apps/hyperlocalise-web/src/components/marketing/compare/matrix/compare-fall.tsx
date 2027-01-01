"use client";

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
import { useEffect, useRef, useState } from "react";
import { ArrowDownIcon, ArrowRightIcon, ChatTextIcon, CheckIcon } from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";

import { marketingConversionCtaMessages } from "@/components/marketing/marketing-conversion-cta-buttons.messages";

import { AskBox } from "./ask-box";
import { flyWords, prefersReducedMotion } from "./ask-flight";
import { findAskMatch } from "./ask-matrix";
import type { CompareMatrixData, MatrixExtra, MatrixRow } from "./build-compare-matrix";
import { compareFallMessages as f } from "./compare-fall.messages";
import { compareMatrixMessages as m } from "./compare-matrix.messages";
import styles from "./compare-fall.module.css";
import { SUPPORT_ICONS, SupportMark } from "./support-mark";

/**
 * Each voice that falls, in order: whose words, and where the card hangs (percent of the screen).
 * Only those with a place on a phone hang there too.
 */
const VOICES: readonly {
  feature: string;
  platform: string;
  at: readonly [x: number, y: number];
  onPhone?: readonly [x: number, y: number];
}[] = [
  { feature: "live", platform: "memoq", at: [4, 14], onPhone: [4, 53] },
  { feature: "alllang", platform: "phrase", at: [52, 9] },
  { feature: "offline", platform: "smartling", at: [28, 11], onPhone: [51, 51] },
  { feature: "notes", platform: "crowdin", at: [77, 13], onPhone: [51, 65] },
  { feature: "cjk", platform: "phrase", at: [2, 43], onPhone: [4, 71] },
  { feature: "ignore", platform: "crowdin", at: [80, 39], onPhone: [51, 79] },
  { feature: "or", platform: "phrase", at: [7, 67], onPhone: [4, 85] },
  { feature: "dictate", platform: "phrase", at: [42, 83] },
  { feature: "agentq", platform: "smartling", at: [74, 64] },
  { feature: "nextqa", platform: "phrase", at: [20, 84] },
  { feature: "ignore", platform: "smartling", at: [60, 82] },
  { feature: "agentq", platform: "crowdin", at: [80, 79] },
];
const ROWS = [
  "offline",
  "live",
  "agentq",
  "alllang",
  "notes",
  "ignore",
  "cjk",
  "or",
  "nextqa",
  "dictate",
] as const;

/** When things happen, as shares of the way through the scene. */
const TITLE_GONE = 0.16;
const FIRST_FALL = 0.12;
const BETWEEN_FALLS = 0.045;
const FALL_LENGTH = 0.2;
/** When a card has become the chip in its cell, and how long the change takes. */
const LANDED = 0.84;
const CARD_FADE = 0.14;
const END_IN = 0.84;
const END_FADE = 0.08;
const LANDED_PX = 34;
/** How long the page takes from the first screen to the end when somebody asks. */
const WHOLE_SCENE_MS = 2200;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

type Answer = {
  question: string;
  row: MatrixRow | null;
  extra: MatrixExtra | null;
  landed: boolean;
};

/** Ties the scene to how far the page has been scrolled through it. Writes styles straight to the
 * elements, because this runs on every frame of a scroll. */
function playScene(scene: HTMLElement) {
  const find = (name: string) => scene.querySelector<HTMLElement>(`[data-part="${name}"]`);
  const title = find("title");
  const actions = find("actions");
  const ask = find("ask");
  const end = find("end");
  const slot = find("slot");
  const seats = find("seats");
  const picture = find("picture");
  const cards = [...scene.querySelectorAll<HTMLElement>("[data-card]")];
  const rows = [...scene.querySelectorAll<HTMLElement>("[data-seat-row]")];
  const seatOf = (card: HTMLElement) =>
    scene.querySelector<HTMLElement>(`[data-seat="${card.dataset.card}"]`);

  let paths: { card: HTMLElement; seat: HTMLElement; x: number; y: number; scale: number }[] = [];
  let askShift = 0;
  let measured = "";
  let last = -1;
  let frame = 0;

  const measure = () => {
    for (const card of cards) {
      card.style.transform = "";
    }
    if (ask && slot) {
      ask.style.transform = "";
      askShift = slot.getBoundingClientRect().top - ask.getBoundingClientRect().top;
    }
    paths = cards.flatMap((card) => {
      const seat = seatOf(card);
      const from = card.getBoundingClientRect();
      const to = seat?.getBoundingClientRect();
      // A card without room on this screen has no size. Its cell still fills in its turn.
      return seat && to
        ? [
            {
              card,
              seat,
              x: to.left + to.width / 2 - from.left - from.width / 2,
              y: to.top + to.height / 2 - from.top - from.height / 2,
              scale: from.width > 0 ? LANDED_PX / from.width : 1,
            },
          ]
        : [];
    });
  };

  const draw = () => {
    frame = 0;
    const box = scene.getBoundingClientRect();
    const size = `${window.innerWidth}x${window.innerHeight}`;
    if (size !== measured) {
      measured = size;
      last = -1;
      measure();
    }
    const scrolled = clamp(-box.top / Math.max(1, box.height - window.innerHeight));
    const progress = prefersReducedMotion() ? (scrolled > 0.4 ? 1 : 0) : scrolled;
    if (progress === last) {
      return;
    }
    last = progress;

    const titleOpacity = clamp(1 - progress / TITLE_GONE);
    for (const part of [title, actions]) {
      if (part) {
        part.style.opacity = String(titleOpacity);
        part.inert = titleOpacity === 0;
      }
    }
    if (ask) {
      ask.style.transform = `translateY(${askShift * easeInOut(clamp(progress / FALL_LENGTH))}px)`;
    }
    // The picture belongs to the first screen only. The table stands on plain color.
    const tableOpacity = clamp((progress - FIRST_FALL) / TITLE_GONE);
    if (seats) {
      seats.style.opacity = String(tableOpacity);
    }
    if (picture) {
      picture.style.opacity = String(1 - tableOpacity);
    }
    if (end) {
      const opacity = clamp((progress - END_IN) / END_FADE);
      end.style.opacity = String(opacity);
      end.inert = opacity === 0;
    }

    const landedRows = new Set<string>();
    paths.forEach(({ card, seat, x, y, scale }, index) => {
      const t = easeInOut(clamp((progress - FIRST_FALL - index * BETWEEN_FALLS) / FALL_LENGTH));
      const landed = t > LANDED;
      card.style.transform = `translate(${x * t}px, ${y * t}px) scale(${1 + (scale - 1) * t})`;
      card.style.opacity = String(clamp(1 - (t - LANDED) / CARD_FADE));
      seat.toggleAttribute("data-landed", landed);
      if (landed) {
        landedRows.add(seat.dataset.seat?.split(":")[0] ?? "");
      }
    });
    for (const row of rows) {
      row.toggleAttribute("data-landed", landedRows.has(row.dataset.seatRow ?? ""));
    }
  };

  const request = () => {
    frame ||= requestAnimationFrame(draw);
  };
  const again = () => {
    measured = "";
    request();
  };
  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("resize", again);
  void document.fonts?.ready.then(again);
  // A longer answer moves the box and the table under it.
  const resized = new ResizeObserver(again);
  const verdict = find("verdict");
  if (verdict) {
    resized.observe(verdict);
  }
  draw();
  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
    window.removeEventListener("scroll", request);
    window.removeEventListener("resize", again);
  };
}

/**
 * The first screen of the comparison: real requests from users of other platforms hang around the
 * headline, and fall into the cells they belong to as the page moves. A visitor's own question
 * falls into our column the same way.
 */
export function CompareFall({
  matrix,
  locale,
  onSeeRow,
  onSkip,
}: {
  matrix: CompareMatrixData;
  locale: AppLocale;
  onSeeRow: (id: string) => void;
  onSkip: () => void;
}) {
  const intl = useIntl();
  const scene = useRef<HTMLElement>(null);
  const yourCell = useRef<HTMLTableCellElement>(null);
  const stopFlight = useRef<() => void>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);

  const allRows = matrix.groups.flatMap((group) => group.rows);
  const rows = ROWS.flatMap((id) => allRows.find((row) => row.id === id) ?? []);
  const voices = VOICES.flatMap((place) => {
    const voice = allRows.find((row) => row.id === place.feature)?.cells[place.platform]?.voices[0];
    return voice ? [{ ...place, voice, seat: `${place.feature}:${place.platform}` }] : [];
  });
  const seats = new Set(voices.map(({ seat }) => seat));

  useEffect(() => {
    if (!scene.current) {
      return;
    }
    const stopScene = playScene(scene.current);
    return () => {
      stopScene();
      stopFlight.current?.();
    };
  }, []);

  const ask = (question: string, from: DOMRect) => {
    const found = findAskMatch(question, [...allRows, ...matrix.extras]);
    const next: Answer = {
      question,
      row: found && "cells" in found ? found : null,
      extra: found && !("cells" in found) ? found : null,
      landed: false,
    };
    const end = () => {
      const box = scene.current?.getBoundingClientRect();
      return box ? window.scrollY + box.bottom - window.innerHeight : window.scrollY;
    };
    const box = scene.current?.getBoundingClientRect();
    const left = box
      ? clamp((box.bottom - window.innerHeight) / (box.height - window.innerHeight))
      : 0;

    stopFlight.current?.();
    setAnswer(next);
    stopFlight.current = flyWords({
      text: question,
      from,
      target: () => yourCell.current,
      scrollGoal: end,
      scrollMs: Math.max(1, WHOLE_SCENE_MS * left),
      onLand: () => setAnswer({ ...next, landed: true }),
    });
  };

  const shown = answer?.landed ? answer : null;
  const ours = shown?.row?.us ?? (shown?.extra ? "yes" : "unknown");
  const OurIcon = SUPPORT_ICONS[ours];
  const verdict = {
    yes: m.answerYes,
    partial: m.answerPartial,
    no: m.answerNo,
    unknown: m.answerUnknown,
  };

  return (
    <section ref={scene} className={styles.scene} data-nav-over-picture>
      <div className={styles.pin}>
        <div aria-hidden className={styles.picture} data-part="picture">
          <Image
            alt=""
            className="object-cover"
            fill
            priority
            sizes="100vw"
            src="/images/scenes/kente-ghana.webp"
          />
        </div>
        <div className={styles.last}>
          <div className={styles.end} data-part="end">
            <div aria-live="polite" className={styles.verdict} data-part="verdict">
              <p className={styles.endTitle}>
                <FormattedMessage {...(shown ? verdict[ours] : f.landedHeadline)} />
              </p>
              <p>
                {shown ? (
                  (shown.row?.description ??
                  shown.extra?.description ?? <FormattedMessage {...m.answerUnknownHelp} />)
                ) : (
                  <FormattedMessage {...f.askLead} />
                )}{" "}
                {shown?.row ? (
                  <button onClick={() => shown.row && onSeeRow(shown.row.id)} type="button">
                    <FormattedMessage {...m.seeIt} />
                    <ArrowDownIcon aria-hidden weight="bold" />
                  </button>
                ) : shown?.extra ? (
                  <a href={shown.extra.docsUrl} rel="noopener noreferrer" target="_blank">
                    <FormattedMessage {...m.howItWorks} />
                  </a>
                ) : shown ? (
                  <Link href={rewriteAppLocalePath("/contact", locale)}>
                    <FormattedMessage {...m.contact} />
                    <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" weight="bold" />
                  </Link>
                ) : null}
              </p>
            </div>
            <div className={styles.slot} data-part="slot" />
          </div>
          <div className={styles.seats} data-part="seats">
            <table aria-label={intl.formatMessage(f.tableName)}>
              <thead>
                <tr>
                  <td />
                  <th data-us scope="col">
                    <span>Hyperlocalise</span>
                  </th>
                  {matrix.columns.map((column) => (
                    <th key={column.id} scope="col">
                      <span>{column.name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className={styles.yours} data-answered={shown ? "" : undefined}>
                  <th scope="row">
                    <span>
                      {shown ? (
                        (shown.row?.name ?? shown.extra?.name ?? `“${shown.question}”`)
                      ) : (
                        <FormattedMessage {...f.yourRow} />
                      )}
                    </span>
                  </th>
                  <td ref={yourCell} data-us>
                    {shown ? (
                      <span className={styles.ourAnswer} data-support={ours}>
                        <OurIcon
                          aria-hidden
                          size={28}
                          weight={ours === "partial" ? "fill" : "bold"}
                        />
                        <span className="sr-only">{intl.formatMessage(verdict[ours])}</span>
                      </span>
                    ) : null}
                  </td>
                  {matrix.columns.map((column) => (
                    <td key={column.id}>
                      {shown?.row ? (
                        <SupportMark
                          iconOnly
                          support={shown.row.cells[column.id]?.support ?? "unknown"}
                        />
                      ) : null}
                    </td>
                  ))}
                </tr>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    data-seat-row={row.id}
                    data-wide={
                      voices.some(({ feature, onPhone }) => feature === row.id && onPhone)
                        ? undefined
                        : ""
                    }
                  >
                    <th scope="row">{row.name}</th>
                    <td data-us>
                      <CheckIcon aria-hidden size={28} weight="bold" />
                      <span className="sr-only">
                        <FormattedMessage {...m.yes} />
                      </span>
                    </td>
                    {matrix.columns.map((column) => {
                      const seat = `${row.id}:${column.id}`;
                      return (
                        <td key={column.id} data-seat={seats.has(seat) ? seat : undefined}>
                          <SupportMark
                            iconOnly
                            support={row.cells[column.id]?.support ?? "unknown"}
                          />
                          {seats.has(seat) ? (
                            <span className={styles.seat}>
                              <ChatTextIcon aria-hidden size={20} weight="fill" />
                              <span className="sr-only">
                                <FormattedMessage {...m.askedFor} />
                              </span>
                            </span>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {voices.map(({ seat, voice, at, onPhone }) => (
          <figure
            key={seat}
            className={styles.card}
            data-card={seat}
            data-upper={onPhone && onPhone[1] < 60 ? "" : undefined}
            data-wide={onPhone ? undefined : ""}
            style={
              {
                "--x": `${at[0]}%`,
                "--y": `${at[1]}%`,
                "--phone-x": `${onPhone?.[0]}%`,
                "--phone-y": `${onPhone?.[1]}%`,
              } as React.CSSProperties
            }
          >
            <blockquote dir="auto" lang="en">
              {voice.quote}
            </blockquote>
            <figcaption>
              <FormattedMessage
                {...m.voice}
                values={{ role: voice.role, platform: voice.platformName }}
              />
            </figcaption>
          </figure>
        ))}

        <div className={styles.opening}>
          <h1 data-part="title">
            <FormattedMessage {...f.headline} />
          </h1>
          <div className={styles.askPlace} data-part="ask">
            <AskBox onAsk={ask} />
          </div>
          <div className={styles.actions} data-part="actions">
            <span className={styles.onlyWide}>
              <Button
                render={<a href="/auth/sign-in" rel="noopener noreferrer" />}
                shape="pill"
                surface="dark"
                variant="outline"
              >
                <FormattedMessage {...marketingConversionCtaMessages.startForFree} />
              </Button>
            </span>
            <Button onClick={onSkip} shape="pill" surface="dark" type="button" variant="ghost">
              <FormattedMessage {...f.skip} />
              <ArrowDownIcon aria-hidden weight="bold" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
