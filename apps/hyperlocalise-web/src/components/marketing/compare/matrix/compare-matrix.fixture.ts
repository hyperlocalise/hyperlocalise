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
import type { CompareMatrixData } from "./build-compare-matrix";
import { buildPlatformMatrix } from "./build-compare-matrix";
import { compareFallMessages } from "./compare-fall.messages";
import { compareMatrixMessages } from "./compare-matrix.messages";

const LONG_NAMES = [
  "Zusammenarbeit in Echtzeit mit Benutzerberechtigungen",
  "Rechtschreibprüfung für Chinesisch, Japanisch und Koreanisch",
  "Qualitätssicherungshinweise",
  "KI",
  "Bildschirmfotos den richtigen Zeichenfolgen automatisch zuordnen",
];
const LONG_TEXT =
  "Alle Beteiligten sehen sofort, wer gerade an welcher Stelle arbeitet, und jede Änderung erscheint, während sie eingegeben wird, ohne dass die Seite neu geladen werden muss.";
const LONG_QUOTE =
  "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft is one of our terms, and every time it appears the check complains about its length, so the whole team now ignores every warning, including the ones that matter to our customers.";

/** The matrix as a long language such as German would fill it, with the longest words people use. */
export function buildWorstCaseMatrix(): CompareMatrixData {
  const matrix = buildPlatformMatrix("de");
  return {
    ...matrix,
    columns: matrix.columns.map((column, index) =>
      index === 1 ? { ...column, name: "Phrase Localization Suite Enterprise" } : column,
    ),
    groups: matrix.groups.map((group) => ({
      ...group,
      name: "Ergebnisse, denen alle vertrauen können",
      rows: group.rows.map((row, index) => ({
        ...row,
        name: LONG_NAMES[index % LONG_NAMES.length] ?? row.name,
        description: index === 3 ? "Ja." : LONG_TEXT,
        cells: Object.fromEntries(
          Object.entries(row.cells).map(([id, cell]) => [
            id,
            {
              ...cell,
              note: cell.support === "partial" ? LONG_TEXT : cell.note,
              voices: cell.voices.map((voice) => ({
                ...voice,
                quote: id === "phrase" ? LONG_QUOTE : voice.quote,
                role: "Lokalisierungsbeauftragte",
              })),
            },
          ]),
        ),
      })),
    })),
  };
}

/** Labels at the length a German translation would have. */
export const worstCaseMessages: Record<string, string> = {
  [compareFallMessages.headline.id]:
    "Genau danach fragen die Menschen ihre Lokalisierungsplattform immer wieder",
  [compareFallMessages.landedHeadline.id]:
    "Jede Stimme hat ihren Platz. Und jede Antwort steht in einer einzigen Spalte.",
  [compareFallMessages.askLead.id]: "Was sollte Ihre Plattform Ihrer Meinung nach können?",
  [compareFallMessages.skip.id]: "Direkt zum vollständigen Vergleich springen",
  [compareFallMessages.yourRow.id]: "Hier landet Ihre eigene Frage, sobald Sie sie stellen",
  [compareMatrixMessages.askPlaceholder.id]: "Ich wünschte, unsere Plattform könnte…",
  [compareMatrixMessages.ask.id]: "Nachfragen",
  [compareMatrixMessages.filterAll.id]: "Sämtliche Funktionen",
  [compareMatrixMessages.filterAsked.id]: "Worum andere Anbieter gebeten wurden",
  [compareMatrixMessages.filterShared.id]: "Was alle Plattformen können",
  [compareMatrixMessages.filterAhead.id]: "Wo andere Plattformen uns voraus sind",
  [compareMatrixMessages.allTopics.id]: "Sämtliche Themenbereiche",
  [compareMatrixMessages.tellUs.id]: "Brauchen Sie das? Sagen Sie es uns",
  [compareMatrixMessages.partial.id]: "Teilweise vorhanden",
  [compareMatrixMessages.unknown.id]: "Nicht gefunden",
  [compareMatrixMessages.askedFor.id]: "Ausdrücklich gewünscht",
  [compareMatrixMessages.youAsked.id]: "Ihre Frage",
};
