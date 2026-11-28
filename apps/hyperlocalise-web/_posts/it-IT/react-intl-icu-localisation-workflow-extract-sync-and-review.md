---
title: "Localizzazione di React Intl e ICU: estrai, sincronizza e rivedi con Hyperlocalise"
date: 2026-09-24T00:00:00.000Z
excerpt: "Integra react-intl e la sintassi dei messaggi ICU in un flusso di lavoro nativo del repository: estrai i cataloghi con la CLI di Hyperlocalise, convalida i plurali nelle pull request, revisiona in Hyperlocalise e distribuisci i JSON tradotti in produzione."
category: Ingegneria
tags:
  - react-intl
  - ICU message format
  - FormatJS
  - hyperlocalise extract
  - localization CLI
  - continuous localisation
  - software localisation
  - GitHub Actions
  - translation review
  - i18n.yml
---

React Intl mantiene i testi rivolti agli utenti in TypeScript, ma traduttori e CI hanno bisogno di un catalogo stabile su disco. La sintassi ICU — plurali, selettori, numeri e date — deve superare questo passaggio senza causare errori in fase di esecuzione.

Questa guida mostra come integrare **react-intl**, **ICU** e la **`hyperlocalise` CLI** in un unico flusso di lavoro:

1. Gli ingegneri scrivono messaggi in `defineMessages` e `<FormattedMessage />`.
2. `hl extract` aggiorna il catalogo FormatJS in inglese dal codice sorgente.
3. GitHub controlla la pull request per individuare divergenze, chiavi mancanti e problemi nella struttura ICU.
4. `hl sync push` invia il catalogo a Hyperlocalise per la revisione.
5. `hl sync pull` e `hl pack` riportano le traduzioni revisionate in `lang/*.json` per la tua app.

Il flusso rispecchia il modo in cui Hyperlocalise usa la propria app web. Per le note di rilascio e i file JSON non React nello stesso repository, combina questo tutorial con il [workflow di localizzazione su GitHub, dalla pull request al rilascio multilingue](/blog/github-localisation-workflow-from-pull-request-to-multilingual-release).

## Cosa costruiremo

Supponi di avere un'app React con Next.js o Vite con questa struttura:

```text
.
├── .github/workflows/
│   └── localise.yml
├── src/
│   ├── components/
│   │   └── saved-filters-banner.messages.ts
│   └── app/
│       └── filters-page.tsx
├── lang/
│   ├── en-US.json          # extracted source catalog (FormatJS shape)
│   ├── fr-FR.json
│   └── de-DE.json
└── i18n.yml
```

L'inglese (`en-US`) è la lingua di origine. Il francese e il tedesco sono le lingue di destinazione. Gli ID dei messaggi e i valori `defaultMessage` si trovano nei file `*.messages.ts` (moduli client) e, talvolta, in descrittori inline. Il JSON estratto è ciò che Hyperlocalise sincronizza; il JSON impacchettato è ciò che molte app importano in fase di esecuzione.

Le serviranno:

- un progetto Hyperlocalise con `en-US` come lingua di origine e le lingue di destinazione;
- `HYPERLOCALISE_API_KEY` e `HYPERLOCALISE_PROJECT_ID` come segreti di GitHub Actions; e
- `react-intl` (o `@formatjs/intl`) è già installato nell'app.

## Passaggio 1: scrivi messaggi react-intl compatibili con ICU

Mantieni i testi del prodotto nei descrittori dei messaggi, non sparsi in stringhe letterali. Usa ID espliciti, così l’estrazione e la revisione rimangono stabili quando cambia la formulazione.

`src/components/saved-filters-banner.messages.ts`:

```ts
"use client";

import { defineMessages } from "react-intl";

export const savedFiltersBannerMessages = defineMessages({
  title: {
    id: "filters.banner.title",
    defaultMessage: "Saved filters",
    description: "Heading above the saved-filters list",
  },
  savedCount: {
    id: "filters.banner.savedCount",
    defaultMessage:
      "{count, plural, =0 {No saved filters yet} one {# saved filter} other {# saved filters}}",
    description: "Banner summary of how many filters the user saved",
  },
  scope: {
    id: "filters.banner.scope",
    defaultMessage:
      "{scope, select, workspace {Shared with your workspace} personal {Only visible to you} other {Custom scope}}",
    description: "Explains who can see the saved filter set",
  },
});
```

Usa ICU all'interno di `defaultMessage` quando il testo dipende da numeri o enumerazioni. React Intl valuta il messaggio completo in fase di esecuzione; i traduttori devono preservare `{count, plural, ...}` e `{scope, select, ...}`, modificando i rami leggibili dall'utente.

In un componente di pagina, passa i valori ICU tramite `formatMessage` o `<FormattedMessage />`:

```tsx
"use client";

import { FormattedMessage, useIntl } from "react-intl";
import { savedFiltersBannerMessages } from "../components/saved-filters-banner.messages";

export function FiltersPage({ savedCount, scope }: { savedCount: number; scope: string }) {
  const intl = useIntl();

  return (
    <section>
      <h1>
        <FormattedMessage {...savedFiltersBannerMessages.title} />
      </h1>
      <p>{intl.formatMessage(savedFiltersBannerMessages.savedCount, { count: savedCount })}</p>
      <p>{intl.formatMessage(savedFiltersBannerMessages.scope, { scope })}</p>
    </section>
  );
}
```

**Componenti server:** non importate `*.messages.ts` da moduli solo server: `defineMessages` è solo client. Contrassegnate l’interfaccia utente con `"use client"` oppure usate oggetti `{ id, defaultMessage, description }` inline con `getIntlShape(locale).formatMessage()` sul server. Consultate le indicazioni sui confini di react-intl del vostro framework: la fase di estrazione trova comunque i descrittori nei file `.ts` e `.tsx` che analizza.

Evita `--flatten` nei messaggi ICU che intendi distribuire come singole unità react-intl. Il flattening porta i rami plural e select a un livello superiore per flussi di lavoro di traduzione specializzati; non è l'impostazione predefinita per i cataloghi di runtime.

## Passaggio 2: mappa i cataloghi in `i18n.yml`

Crea `i18n.yml` nella directory principale del repository (o nella directory della tua app se il monorepo tiene la configurazione accanto all’interfaccia utente):

```yaml
version: hyperlocalise@1.14.0

locales:
  source: en-US
  targets:
    - fr-FR
    - de-DE

buckets:
  ui:
    files:
      - from: lang/{{source}}.json
        to: lang/{{target}}.json

llm:
  profiles:
    default:
      provider: openai
      model: gpt-6-luna

hyperlocalise:
  project_id_env: HYPERLOCALISE_PROJECT_ID
  api_base_url: https://hyperlocalise.com/api
  api_key_env: HYPERLOCALISE_API_KEY
```

Hyperlocalise considera i JSON di FormatJS contenuti di prima classe: ogni chiave è un ID di messaggio, ogni valore include `defaultMessage` e, facoltativamente, `description`. Le stringhe ICU restano un unico valore per ID: `run`, `check` e la sincronizzazione non le suddividono in frasi.

Fissa la versione della CLI in `i18n.yml` (oppure fissa l’azione di installazione) così le macchine locali e GitHub Actions eseguono lo stesso estrattore e gli stessi validatori.

## Passaggio 3: estrai il catalogo sorgente con la CLI

Dalla directory che contiene `i18n.yml`, aggiorna il catalogo inglese:

```bash
export HYPERLOCALISE_API_KEY="your-api-key"
export HYPERLOCALISE_PROJECT_ID="your-project-id"

hl extract src \
  --out-file lang/en-US.json \
  --ignore "**/*.test.ts" \
  --ignore "**/*.test.tsx" \
  --ignore "**/*.stories.tsx" \
  --ignore "**/__tests__/**"
```

`extract` esegue la scansione di `.ts` e `.tsx` alla ricerca di descrittori in:

- `defineMessage` / `defineMessages`
- `intl.formatMessage(...)`
- `<FormattedMessage ... />`

Genera JSON rigoroso per FormatJS:

```json
{
  "filters.banner.savedCount": {
    "defaultMessage": "{count, plural, =0 {No saved filters yet} one {# saved filter} other {# saved filters}}",
    "description": "Banner summary of how many filters the user saved"
  }
}
```

Se un descrittore omette `id`, la CLI genera un hash compatibile con FormatJS a partire da `defaultMessage` e `description`. Gli ID espliciti sono più facili da esaminare nelle differenze e in Hyperlocalise.

Esegui il commit di `lang/en-US.json` insieme alla modifica del codice. Considera un commit di estrazione mancante come una migrazione mancante: la piattaforma non vedrà le nuove stringhe finché il catalogo non viene aggiornato.

Facoltativo: `--prefix-id` antepone agli ID il percorso normalizzato del file (`src.components.saved-filters-banner.title`). Abbinalo a `hl pack --prefix-id` quando i bundle di runtime si aspettano ID brevi. Gli esempi qui usano invece ID logici stabili.

## Passaggio 4: proteggi le pull request con extract e `check`

Aggiungi `.github/workflows/localise.yml` :

```yaml
name: Localise

on:
  pull_request:
    paths:
      - "i18n.yml"
      - "lang/**"
      - "src/**/*.ts"
      - "src/**/*.tsx"
      - ".github/workflows/localise.yml"
  push:
    branches: [main]
    paths:
      - "i18n.yml"
      - "lang/en-US.json"
      - "src/**/*.ts"
      - "src/**/*.tsx"
  workflow_dispatch:
    inputs:
      pull_translations:
        description: Pull reviewed translations into a pull request
        required: true
        type: boolean
        default: true

concurrency:
  group: localise-${{ github.event_name }}-${{ github.ref }}
  cancel-in-progress: false

jobs:
  check:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: read
    steps:
      - uses: actions/checkout@v4

      - name: Install Hyperlocalise
        uses: hyperlocalise/hyperlocalise/install@v1
        with:
          version: config

      - name: Verify extracted catalog matches source
        run: |
          set -euo pipefail
          hl extract src \
            --out-file lang/en-US.json \
            --ignore "**/*.test.ts" \
            --ignore "**/*.test.tsx" \
            --ignore "**/*.stories.tsx" \
            --ignore "**/__tests__/**"
          git diff --exit-code -- lang/en-US.json

      - name: Check localisation content
        uses: hyperlocalise/hyperlocalise@v1
        with:
          check: check
          config-path: i18n.yml
          hyperlocalise-version: config
          github-diff: true
          fail-on-findings: true
          upload-artifact: true
```

Due controlli lavorano insieme:

1. **Disallineamento dell'estrazione** — se qualcuno modifica `defaultMessage` nel codice ma dimentica `hl extract`, il job fallisce su `git diff`.
2. **`hyperlocalise check`** — con `github-diff: true`, convalida le chiavi modificate in `lang/en-US.json` e i testi tradotti per individuare problemi come `not_localized`, `placeholder_mismatch` e **`icu_shape_mismatch`**.

Quest’ultimo controllo è importante per ICU: una stringa francese che omette `{count, plural, ...}` o permuta i rami può sembrare corretta a chi scorre rapidamente il JSON, ma non funzionerà in fase di esecuzione. Rilevare le discrepanze strutturali in CI costa meno che scoprirle in produzione.

Esegui gli stessi controlli in locale prima di eseguire il push:

```bash
hl extract src --out-file lang/en-US.json --ignore "**/*.test.ts" --ignore "**/*.test.tsx"
git diff --exit-code -- lang/en-US.json
hl check --bucket ui
```

## Passaggio 5: esegui il push del catalogo estratto dopo il merge

Aggiungi un job di push allo stesso workflow:

```yaml
push-sources:
  if: github.event_name == 'push'
  runs-on: ubuntu-latest
  environment: localisation
  permissions:
    contents: read
  steps:
    - uses: actions/checkout@v4

    - name: Install Hyperlocalise
      uses: hyperlocalise/hyperlocalise/install@v1
      with:
        version: config

    - name: Refresh source catalog
      run: |
        hl extract src \
          --out-file lang/en-US.json \
          --ignore "**/*.test.ts" \
          --ignore "**/*.test.tsx" \
          --ignore "**/*.stories.tsx" \
          --ignore "**/__tests__/**"

    - name: Push sources
      run: hl sync push
      env:
        HYPERLOCALISE_API_KEY: ${{ secrets.HYPERLOCALISE_API_KEY }}
        HYPERLOCALISE_PROJECT_ID: ${{ secrets.HYPERLOCALISE_PROJECT_ID }}
```

Dopo il merge, `hl sync push` carica `lang/en-US.json` nel progetto Hyperlocalise collegato. Rieseguire extract su `main` evita una race condition in cui il codice viene unito senza un catalogo corrispondente in Git.

Utilizzi `hl sync push --dry-run` quando modifica i percorsi dei bucket o gli elenchi delle impostazioni locali.

## Passaggio 6: rivedi i messaggi ICU in Hyperlocalise

I traduttori dovrebbero vedere l’intero messaggio ICU, non frammenti inglesi isolati. In fase di revisione, ponete domande specifiche per la lingua che ICU nasconde in un’unica stringa :

| Messaggio                   | Domanda di revisione                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `filters.banner.savedCount` | I rami `=0`, `one` e `other` suonano naturali? `#` si espande correttamente secondo le regole di pluralizzazione di ciascuna lingua? |
| `filters.banner.scope`      | `select` copre ogni valore `scope` che l’app invia ? `other` è un’alternativa sicura ?                             |
| Etichette brevi                | Le stringhe tradotte continuano a stare nei pulsanti dopo l'espansione al plurale ?                                                |

Allega screenshot quando un ramo plurale compare in un layout vincolato. Hyperlocalise mantiene il glossario e le istruzioni del progetto insieme al segmento: la CLI si limita a spostare i file.

Approva le traduzioni sulla piattaforma prima di recuperarle. L’approvazione è il passaggio di controllo linguistico ; Git registra ciò che viene effettivamente rilasciato.

## Passaggio 7: scarica le traduzioni e crea il pacchetto per il runtime

Aggiungi un job manuale per il pull:

```yaml
pull-translations:
  if: github.event_name == 'workflow_dispatch' && inputs.pull_translations
  runs-on: ubuntu-latest
  environment: localisation
  permissions:
    contents: write
    pull-requests: write
  steps:
    - uses: actions/checkout@v4

    - name: Install Hyperlocalise
      uses: hyperlocalise/hyperlocalise/install@v1
      with:
        version: config

    - name: Refresh source catalog
      run: |
        hl extract src --out-file lang/en-US.json \
          --ignore "**/*.test.ts" \
          --ignore "**/*.test.tsx"

    - name: Pull reviewed translations
      run: hl sync pull
      env:
        HYPERLOCALISE_API_KEY: ${{ secrets.HYPERLOCALISE_API_KEY }}
        HYPERLOCALISE_PROJECT_ID: ${{ secrets.HYPERLOCALISE_PROJECT_ID }}

    - name: Pack locale catalogs
      run: hl pack --bucket ui

    - name: Create translation pull request
      uses: peter-evans/create-pull-request@v8
      with:
        branch: hyperlocalise/reviewed-translations
        delete-branch: true
        commit-message: "chore(i18n): sync reviewed react-intl catalogs"
        title: "chore(i18n): sync reviewed react-intl catalogs"
        body: |
          Pulls reviewed UI strings from Hyperlocalise.

          - `hl sync pull` — download target locale JSON
          - `hl pack` — strip translator metadata, keep id → defaultMessage

          Verify ICU placeholders, plural branches, and layout in fr-FR and de-DE before merging.
        labels: localization
```

`sync pull` scrive `lang/fr-FR.json` e `lang/de-DE.json` nel formato FormatJS (ID, `defaultMessage`, a volte `description`). `hl pack` rimuove `description` e altri metadati preservando ICU in ogni `defaultMessage`, pronti per i bundler che importano JSON per ogni locale.

Esempio di voce francese impacchettata:

```json
{
  "filters.banner.savedCount": {
    "defaultMessage": "{count, plural, =0 {Aucun filtre enregistré} one {# filtre enregistré} other {# filtres enregistrés}}"
  }
}
```

Apri la pull request di traduzione nell'app, cambia lingua e prova `count = 0`, `count = 1` e `count = 5`. Le regressioni ICU spesso si verificano solo con le regole plurali delle lingue non inglesi.

## Passaggio 8: caricare i cataloghi nell'app

Importa i file di localizzazione impacchettati e mappali in `IntlProvider` o `createIntl` :

```tsx
import frFR from "../lang/fr-FR.json";
import deDE from "../lang/de-DE.json";

const catalogs = {
  "fr-FR": flattenFormatJSCatalog(frFR),
  "de-DE": flattenFormatJSCatalog(deDE),
};

function flattenFormatJSCatalog(
  catalog: Record<string, { defaultMessage: string } | string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(catalog).map(([id, value]) => [
      id,
      typeof value === "string" ? value : value.defaultMessage,
    ]),
  );
}
```

Alcuni team mantengono i valori predefiniti in inglese solo nel codice sorgente e caricano i file JSON solo per le lingue di destinazione: entrambi gli approcci funzionano se `defaultMessage` nel codice e `lang/en-US.json` restano allineati tramite extract.

## Come funziona il flusso completo

```text
feature branch
    │
    ├─ edit *.messages.ts / FormattedMessage
    ├─ hl extract → lang/en-US.json
    └─ pull request
           ├─ extract drift check
           └─ hyperlocalise check (ICU + keys, diff-scoped)
                    │
                    ▼
                  main
                    │
                    ├─ hl extract
                    └─ hl sync push → Hyperlocalise
                                         │
                                         ├─ translate + review ICU
                                         └─ approve
                                              │
                                              ▼
                                   workflow_dispatch
                                              │
                                              ├─ hl sync pull
                                              ├─ hl pack
                                              └─ translation pull request
                                                       │
                                                       └─ merge → deploy
```

Extract collega il codice ai cataloghi. Sync collega i cataloghi ai revisori. Pack collega il JSON revisionato al tuo pacchetto.

## Cause comuni di errore

### La pull request non supera il controllo per deriva dell’estrazione

Esegui `hl extract` localmente con gli stessi pattern `--ignore` di CI, esegui il commit di `lang/en-US.json` e fai push. Se gli ID saltano in modo imprevisto, verifica che i descrittori includano campi `id` stabili.

### `icu_shape_mismatch` in una traduzione altrimenti “buona”

Confronta l’ordine dei rami e i nomi dei segnaposto con `en-US`. Esegui `hl check --check icu_shape_mismatch --locale fr-FR` localmente. Correggi il JSON di destinazione o rimanda il segmento in revisione: non disattivare il controllo per i messaggi ICU reali.

### Il runtime mostra `MISSING_TRANSLATION` oppure l’inglese nella lingua di destinazione

Conferma che la pull request di traduzione sia stata unita, `hl pack` sia stato eseguito e che gli import puntino ai file inclusi nel pacchetto. Verifica che gli ID dei messaggi nel codice corrispondano alle chiavi nel JSON (incluse eventuali convenzioni `--prefix-id`).

### `hl sync pull` non cambia nulla

Conferma le approvazioni nel progetto indicato da `HYPERLOCALISE_PROJECT_ID`. Esegui `hl sync pull --dry-run`. Assicurati che i percorsi `i18n.yml` `to:` corrispondano a quelli da cui l'app importa i cataloghi.

### ICU è stato rimosso per errore dai file compressi

Usa il valore predefinito `hl pack` con JSON FormatJS: mantiene intatto `defaultMessage`. Non eseguire pack con flussi di lavoro pensati per JSON annidato semplice, a meno che questa non sia la struttura del tuo catalogo.

## Checklist di rilascio

Prima di rilasciare una funzionalità che dipende da nuovi testi :

- [ ] Descrittori dei messaggi uniti a quelli estratti `lang/en-US.json`
- [ ] L'estratto della pull request e `hyperlocalise check` sono stati approvati.
- [ ] `hl sync push` è stato eseguito su `main`
- [ ] Locali di destinazione revisionati e approvati in Hyperlocalise
- [ ] Pull request di traduzione integrata (`sync pull` + `pack`)
- [ ] QA manuale sui rami plurali e `select` per ogni lingua
- [ ] Il deploy in produzione usa gli artefatti uniti `lang/*.json`

## Tieni l’estratto aggiornato

React Intl incoraggia a tenere i testi vicino al codice; Hyperlocalise promuove traduzioni verificate e gestite tramite file. Il comando **`hl extract`** unisce questi due approcci senza dover adottare una CLI FormatJS separata per i cataloghi di base.

Usa **`check`** per proteggere la struttura ICU nelle pull request. Usa **sync** per il flusso di lavoro dei revisori. Usa **`pack`** per mantenere leggeri i bundle di produzione, mentre i traduttori conservano metadati completi in Git tra un pull e l’altro.

Per una panoramica più ampia del rilascio di GitHub, incluse le note di rilascio in Markdown insieme alle stringhe dell’interfaccia utente, continua con [Flusso di lavoro di localizzazione di GitHub: dalla pull request al rilascio multilingue](/blog/github-localisation-workflow-from-pull-request-to-multilingual-release), oppure [scopri la localizzazione dei prodotti su Hyperlocalise](/use-cases/product-localisation).
