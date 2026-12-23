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
export type DayPart = "morning" | "afternoon" | "evening";

type UnicornWords = Record<DayPart | "done", string>;

/**
 * What the unicorn says, always in the language of the work and never in the reader's, so these are
 * not UI messages and must not be translated. A language without words gets a quiet unicorn. Add
 * one only when someone who speaks it has checked the words.
 */
const UNICORN_WORDS: Partial<Record<string, UnicornWords>> = {
  ar: { morning: "صباح الخير", afternoon: "مساء الخير", evening: "مساء الخير", done: "تم!" },
  da: { morning: "Godmorgen", afternoon: "God eftermiddag", evening: "Godaften", done: "Færdig!" },
  de: { morning: "Guten Morgen", afternoon: "Guten Tag", evening: "Guten Abend", done: "Fertig!" },
  en: {
    morning: "Good morning",
    afternoon: "Good afternoon",
    evening: "Good evening",
    done: "Done!",
  },
  es: {
    morning: "Buenos días",
    afternoon: "Buenas tardes",
    evening: "Buenas noches",
    done: "¡Listo!",
  },
  fil: {
    morning: "Magandang umaga",
    afternoon: "Magandang hapon",
    evening: "Magandang gabi",
    done: "Tapos na!",
  },
  fr: { morning: "Bonjour", afternoon: "Bonjour", evening: "Bonsoir", done: "Fini\u202f!" },
  it: { morning: "Buongiorno", afternoon: "Buon pomeriggio", evening: "Buonasera", done: "Fatto!" },
  ja: {
    morning: "おはようございます",
    afternoon: "こんにちは",
    evening: "こんばんは",
    done: "完成！",
  },
  ko: { morning: "좋은 아침이에요", afternoon: "안녕하세요", evening: "안녕하세요", done: "완료!" },
  nl: { morning: "Goedemorgen", afternoon: "Goedemiddag", evening: "Goedenavond", done: "Klaar!" },
  pt: { morning: "Bom dia", afternoon: "Boa tarde", evening: "Boa noite", done: "Pronto!" },
  th: { morning: "สวัสดีตอนเช้า", afternoon: "สวัสดีตอนบ่าย", evening: "สวัสดีตอนเย็น", done: "เสร็จแล้ว!" },
  vi: {
    morning: "Chào buổi sáng",
    afternoon: "Chào buổi chiều",
    evening: "Chào buổi tối",
    done: "Xong!",
  },
  "zh-Hans": { morning: "早上好", afternoon: "下午好", evening: "晚上好", done: "完成！" },
};

function wordsFor(locale: string): UnicornWords | undefined {
  try {
    const { language, script } = new Intl.Locale(locale.replaceAll("_", "-")).maximize();
    return UNICORN_WORDS[`${language}-${script}`] ?? UNICORN_WORDS[language];
  } catch {
    return undefined;
  }
}

/** "Done" in the language an agent just finished, or null when we have no word for it. */
export function unicornDoneWord(locale: string): string | null {
  return wordsFor(locale)?.done ?? null;
}

function dayPartAt(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return "morning";
  return hour >= 12 && hour < 18 ? "afternoon" : "evening";
}

/**
 * A greeting for the time of day in one of `locales`. With several, they take turns, one a day.
 * Null when we have no words for any of them.
 */
export function unicornGreeting({
  locales,
  now,
  timeZone,
}: {
  locales: readonly string[];
  now: number;
  timeZone?: string;
}): { locale: string; text: string } | null {
  const spoken = [...new Set(locales)].filter((locale) => wordsFor(locale)).toSorted();
  if (spoken.length === 0) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const day = Date.UTC(read("year"), read("month") - 1, read("day")) / 86_400_000;
  const locale = spoken[day % spoken.length]!;
  return { locale, text: wordsFor(locale)![dayPartAt(read("hour"))] };
}
