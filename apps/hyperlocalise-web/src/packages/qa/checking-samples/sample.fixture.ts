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
import type { Person } from "@/components/ui/person-avatar";
import type { MqmDimension, MqmSeverity, MqmSubcategory } from "@/packages/qa/setting-checks/mqm";

import type { Sample, SampleError, SampleRules, SampleString } from "./sample";
import type { SampleChoice } from "./start-sample-dialog";

/** Made-up help center strings about returns, English to German. */
type Plant = [string, MqmDimension, MqmSubcategory | null, MqmSeverity, string];
const written: readonly [string, string, string, Plant?][] = [
  [
    "returns.start.title",
    "Start a return in your account, and we'll send you a label by email.",
    "Starte eine Rücksendung in deinem Konto, dann schicken wir dir ein Etikett per E-Mail.",
  ],
  [
    "returns.window.body",
    "You have 30 days to return your order. The 30 days start when your parcel arrives.",
    "Du hast 30 Tage Zeit, deine Bestellung zurückzugeben. Die 30 Tage beginnen mit dem Kauf.",
    [
      "mit dem Kauf",
      "accuracy",
      "mistranslation",
      "major",
      "The 30 days start when the parcel arrives, not when people buy.",
    ],
  ],
  [
    "refunds.timing.body",
    "We send your refund to the card you paid with. Your bank may need a few more days.",
    "Wir erstatten den Betrag auf die Karte, mit der du bezahlt hast. Deine Bank braucht eventuell ein paar Tage länger.",
  ],
  [
    "returns.sale.body",
    "Sale items can be returned too, unless the product page says they are final.",
    "Auch reduzierte Artikel kannst du zurückgeben, außer auf der Produktseite steht etwas anderes.",
    [
      "etwas anderes",
      "accuracy",
      "undertranslation",
      "minor",
      "Say that these items can't be returned.",
    ],
  ],
  [
    "exchange.how.body",
    "To exchange an item for another size, return it and place a new order.",
    "Um einen Artikel gegen eine andere Größe zu tauschen, schick ihn zurück und bestelle neu.",
  ],
  [
    "returns.fee.body",
    "Returns are free if you use the label we send you.",
    "Rücksendungen sind kostenlos, wenn Sie das Etikett benutzen, das wir dir schicken.",
    ["Sie", "style", null, "minor", "The style guide asks for “du” everywhere."],
  ],
  [
    "gift.receipt.body",
    "With a gift receipt, you get store credit instead of a refund.",
    "Mit einem Geschenkbeleg bekommst du ein Guthaben statt einer Erstattung.",
  ],
  [
    "returns.hygiene.body",
    "For hygiene reasons, we can't take back earphones once the seal is broken.",
    "Aus hygienischen Gründen können wir Kopfhörer zurücknehmen, wenn das Siegel gebrochen ist.",
    [
      "Kopfhörer zurücknehmen",
      "accuracy",
      "omission",
      "major",
      "“can't” is missing, so it says the opposite.",
    ],
  ],
  [
    "parcel.lost.body",
    "If your parcel hasn't moved for five days, contact us and we'll look for it.",
    "Wenn sich dein Paket seit fünf Tagen nicht bewegt hat, melde dich bei uns und wir suchen danach.",
  ],
  [
    "refund.partial.body",
    "We may refund less if an item comes back damaged or without its parts.",
    "Wir erstatten eventuell weniger, wenn ein Artikel beschädigt oder unvollständig zurückkommt.",
  ],
  [
    "returns.multiple.body",
    "Sending back items from two orders? Please use a separate label for each.",
    "Schickst du Artikel aus zwei Bestellungen zurück? Benutze bitte für jede ein eigenes Etikett.",
  ],
  [
    "account.guest.body",
    "You ordered without an account? Use your order number and email to find it.",
    "Du hast ohne Konto bestellt? Nutze deine Bestellnummer und E-Mail, um es zu finden.",
    [
      "es zu finden",
      "linguistic_conventions",
      "grammar",
      "minor",
      "It refers to the order: “sie”.",
    ],
  ],
  [
    "damage.photo.body",
    "Take a photo of the damage before you send the item back. It helps us refund you faster.",
    "Mach ein Foto vom Schaden, bevor du den Artikel zurückschickst. So können wir dir das Geld schneller erstatten.",
  ],
  [
    "pickup.home.body",
    "The driver can pick up your return at home on working days between 9 am and 6 pm.",
    "Der Fahrer kann deine Rücksendung werktags zwischen 9 und 16 Uhr bei dir abholen.",
    ["16 Uhr", "accuracy", "mistranslation", "major", "6 pm is 18 Uhr."],
  ],
  [
    "returns.status.body",
    "Check the status of your return at any time under Orders.",
    "Den Status deiner Rücksendung siehst du jederzeit unter Bestellungen.",
  ],
  [
    "refund.voucher.body",
    "If you paid with a voucher, we put the amount back on it.",
    "Wenn du mit einem Gutschein bezahlt hast, buchen wir den Betrag wieder darauf.",
  ],
  [
    "warranty.body",
    "Something broke after 30 days? Your two-year warranty may cover it.",
    "Ist nach 30 Tagen etwas kaputt gegangen? Vielleicht deckt es deine zweijährige Garantie ab.",
    ["kaputt gegangen", "linguistic_conventions", "spelling", "minor", "One word: kaputtgegangen."],
  ],
  [
    "label.printer.body",
    "No printer? Show the QR code at the shop and they'll print the label.",
    "Kein Drucker? Zeig den QR-Code im Shop, dort wird das Etikett ausgedruckt.",
  ],
  [
    "returns.large.body",
    "Furniture is too big for a parcel shop. We'll arrange a pickup with you.",
    "Möbel sind zu groß für einen Paketshop. Wir vereinbaren mit dir eine Abholung.",
  ],
  [
    "refund.shipping.body",
    "We also refund the shipping cost when you return the whole order.",
    "Wir erstatten auch die Versandkosten, wenn du die ganze Bestellung zurückschickst.",
  ],
  [
    "order.cancel.body",
    "You can cancel your order until we pack it. After that, please return it.",
    "Du kannst deine Bestellung stornieren, bis wir sie liefern. Danach schick sie bitte zurück.",
    [
      "liefern",
      "accuracy",
      "mistranslation",
      "major",
      "People can cancel until we pack it, not until we deliver it.",
    ],
  ],
  [
    "returns.late.body",
    "Sent it back late? We'll still check your return and let you know.",
    "Zu spät zurückgeschickt? Wir prüfen deine Rücksendung trotzdem und geben dir bescheid.",
    ["bescheid", "linguistic_conventions", "spelling", "minor", "Capital letter: Bescheid."],
  ],
  [
    "address.change.body",
    "Moved recently? Update your address before you ask for a pickup.",
    "Bist du umgezogen? Aktualisiere deine Adresse, bevor du eine Abholung bestellst.",
  ],
  [
    "contact.hours.body",
    "Our support team answers from Monday to Friday, usually within one day.",
    "Unser Support antwortet von Montag bis Freitag, meist innerhalb eines Tages.",
  ],
  [
    "refund.currency.body",
    "We refund in the currency you paid in, so the amount may change with the exchange rate.",
    "Wir erstatten in der Währung, in der du bezahlt hast. Der Betrag kann sich also mit dem Wechselkurs ändern.",
  ],
  [
    "exchange.stock.body",
    "Your size is sold out? Turn on alerts and we'll email you when it's back.",
    "Deine Größe ist ausverkauft? Schalte Benachrichtigungen ein, dann schreiben wir dir, wenn sie wieder da ist.",
  ],
];

const ESTIMATES = [41, 44, 47, 52, 58, 63];
const RANDOM = written.length - ESTIMATES.length;
export const sampleWords = (text: string) => text.split(" ").length;

const plantedError = (id: string, target: string, plant: Plant | undefined): SampleError[] => {
  if (!plant) return [];
  const [marked, dimension, subcategory, severity, comment] = plant;
  const spanStart = target.indexOf(marked);
  return [
    {
      id: `${id}-error`,
      dimension,
      subcategory,
      severity,
      comment,
      spanStart,
      spanEnd: spanStart + marked.length,
    },
  ];
};

/** 20 random strings and 6 risky ones, with every error a reviewer would mark. */
export const finishedStrings: SampleString[] = written.map(
  ([id, source, target, plant], index) => ({
    id,
    part: index < RANDOM ? "random" : "risky",
    source,
    target,
    words: sampleWords(source),
    estimate: index < RANDOM ? 88 : ESTIMATES[index - RANDOM]!,
    checked: true,
    errors: plantedError(id, target, plant),
  }),
);

export const unfinishedStrings = (checked: number): SampleString[] =>
  finishedStrings.map((string, index) =>
    index < checked ? string : { ...string, checked: false, errors: [] },
  );

export const sampleRules: SampleRules = { passMark: 98 };
export const ana: Person = { userId: "ana", name: "Ana Ruiz" };
export const jonas: Person = { userId: "jonas", name: "Jonas Weber" };
export const sampleReviewers: Person[] = [
  jonas,
  { userId: "lena", name: "Lena Vogt" },
  { userId: "mia", name: "Mia Tran" },
];

export const germanChoice: SampleChoice = {
  targetLocale: "de-DE",
  riskyStrings: 12,
  sizes: [
    { percent: 5, strings: 35, words: 550 },
    { percent: 10, strings: 69, words: 1085 },
    { percent: 20, strings: 138, words: 2208 },
  ],
};
export const frenchChoice: SampleChoice = {
  targetLocale: "fr-FR",
  riskyStrings: 0,
  sizes: germanChoice.sizes,
};

export const failedSample: Sample = {
  id: "sample_1",
  sourceLocale: "en-US",
  targetLocale: "de-DE",
  reviewer: jonas,
  translator: ana,
  status: "done",
  percent: 10,
  randomStrings: 69,
  riskyStrings: 12,
  checkedStrings: 81,
  words: 1085,
  passMark: 98,
  score: 97.7,
  passed: false,
  errors: { major: 4, minor: 5 },
  riskyErrors: { major: 1, minor: 3 },
  riskyChecked: 12,
  stoppedEarly: false,
  outcome: null,
  stringsLeft: 609,
  canSendBack: true,
  more: { strings: 69, words: 1123 },
};
export const passedSample: Sample = {
  ...failedSample,
  score: 99.54,
  passed: true,
  errors: { minor: 5 },
};
export const waitingSample: Sample = {
  ...failedSample,
  status: "to_do",
  checkedStrings: 0,
  riskyChecked: 0,
  errors: {},
  riskyErrors: {},
  score: 100,
};
export const checkingSample: Sample = { ...waitingSample, status: "checking", checkedStrings: 38 };
