---
title: "Flusso di localizzazione di GitHub: dalla pull request al rilascio multilingue"
date: 2026-09-09T00:00:00.000Z
excerpt: Crea un flusso di lavoro pratico per la localizzazione su GitHub che controlli le stringhe modificate, invii i contenuti originali a Hyperlocalise, recuperi le traduzioni revisionate e pubblichi note di rilascio multilingue.
category: Ingegneria
tags:
  - github localization
  - GitHub localisation workflow
  - localize release notes
  - multilingual release
  - localization GitHub Actions
  - localisation CLI
  - continuous localisation
  - software localisation
  - release automation
  - translation review
---

Questa guida spiega come configurare un flusso di lavoro di localizzazione GitHub con GitHub Actions, la CLI `hyperlocalise` e la piattaforma Hyperlocalise. Inizierai con un piccolo esempio e seguirai una modifica al prodotto dal suo primo pull request fino a una release multilingue.

Al termine, il tuo flusso di lavoro includerà quattro fasi:

1. Un ingegnere modifica una stringa dell’interfaccia utente in inglese e le relative note di rilascio.
2. GitHub controlla la pull request per individuare problemi di localizzazione.
3. La CLI invia i contenuti sorgente a Hyperlocalise, dove il team revisiona le traduzioni.
4. GitHub recupera i file revisionati e pubblica una release con note in inglese, francese e tedesco.

Il risultato è un processo integrato nel repository. Gli ingegneri continuano a lavorare nelle pull request, i revisori linguistici operano con il contesto in Hyperlocalise e la release utilizza solo le traduzioni che sono state reintegrate in Git.

Se desideri conoscere il modello di prodotto più ampio prima dei dettagli di implementazione, consulta il [caso d'uso della localizzazione del prodotto GitHub](/use-cases/product-localisation).

## Cosa costruiremo

Si supponga che un'applicazione web abbia questa struttura:

```text
.
├── .github/workflows/
│   ├── localise.yml
│   └── release.yml
├── locales/
│   ├── en-US.json
│   ├── de-DE.json
│   └── fr-FR.json
├── release-notes/
│   ├── en-US/v1.8.0.md
│   ├── de-DE/v1.8.0.md
│   └── fr-FR/v1.8.0.md
└── i18n.yml
```

L’inglese è la lingua di origine. Il francese e il tedesco sono le lingue di destinazione. I file JSON contengono i testi del prodotto, mentre i file Markdown contengono le note di rilascio. Hyperlocalise considera entrambi contenuti traducibili, così lo stesso ciclo di revisione copre sia l’interfaccia sia l’annuncio.

Ti serviranno:

- un progetto Hyperlocalise con `en-US` come lingua di origine e `fr-FR` e `de-DE` come lingue di destinazione ;
- un `HYPERLOCALISE_API_KEY` segreto di GitHub Actions ;
- un `HYPERLOCALISE_PROJECT_ID` segreto di GitHub Actions; e
- autorizzazione ad aggiungere workflow e segreti del repository.

Utilizzi un ambiente GitHub come `localisation` per le credenziali di produzione se la Sua organizzazione richiede approvazioni per la distribuzione.

## Passaggio 1: mappa i file di origine e di destinazione

Crea `i18n.yml` nella directory principale del repository:

```yaml
version: hyperlocalise@1.14.0

locales:
  source: en-US
  targets:
    - fr-FR
    - de-DE

buckets:
  product:
    files:
      - from: locales/{{source}}.json
        to: locales/{{target}}.json
  release-notes:
    files:
      - from: release-notes/{{source}}/*.md
        to: release-notes/{{target}}/*.md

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

I due bucket rendono esplicita la proprietà. `product` associa un catalogo sorgente a un catalogo per ogni lingua di destinazione. `release-notes` associa ogni file Markdown in inglese alla directory della lingua corrispondente, mantenendone il nome.

Bloccare la versione della CLI nella configurazione fa sì che le esecuzioni locali e quelle CI usino la stessa versione. Aggiorna la versione di esempio alla release che il tuo team ha testato. Se ometti `version`, blocca invece l'input `version` nell'azione di installazione.

Il profilo LLM viene utilizzato quando il progetto genera traduzioni con quel provider. Archivia le credenziali del provider in Hyperlocalise invece di aggiungerle al flusso di lavoro. Il runner GitHub ha bisogno solo delle credenziali del progetto Hyperlocalise.

## Passaggio 2: apporta una modifica al prodotto

Supponiamo che la versione 1.8.0 aggiunga i filtri salvati. La pull request modifica `locales/en-US.json`:

```json
{
  "filters.save": "Save filter",
  "filters.saved": "Saved filters",
  "filters.saved.description": "Reuse filters across your workspace."
}
```

Inoltre aggiunge `release-notes/en-US/v1.8.0.md` :

```markdown
# Saved filters

You can now save a filter and reuse it across your workspace.

## What changed

- Save a filter from any search results page.
- Rename or delete saved filters from workspace settings.
- Share the same filter criteria with your team.
```

Esegui il commit dei contenuti sorgente insieme alla funzionalità. In questo modo, i revisori possono esaminare in un'unica pull request le modifiche al codice, i testi dell'interfaccia e la spiegazione destinata ai clienti. Inoltre, la cronologia Git permette di sapere quale formulazione è stata inclusa in una versione.

Non copiare manualmente stringhe inglesi in `fr-FR.json` o `de-DE.json` come segnaposto. Un valore sorgente copiato può sembrare completo a un semplice controllo del numero di chiavi, anche se non è stata effettuata alcuna localizzazione.

## Fase 3: controlla le stringhe modificate nella pull request

Aggiungi `.github/workflows/localise.yml`. Il primo job viene eseguito sulle pull request e limita i problemi rilevati da Hyperlocalise alle modifiche nel diff di GitHub :

```yaml
name: Localise

on:
  pull_request:
    paths:
      - "i18n.yml"
      - "locales/**"
      - "release-notes/**"
      - ".github/workflows/localise.yml"
  push:
    branches: [main]
    paths:
      - "i18n.yml"
      - "locales/en-US.json"
      - "release-notes/en-US/**"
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

      - name: Check changed localisation content
        uses: hyperlocalise/hyperlocalise@v1
        with:
          check: check
          config-path: i18n.yml
          hyperlocalise-version: config
          github-diff: true
          fail-on-findings: true
          upload-artifact: true
```

Con `github-diff: true`, l’azione recupera la patch della pull request e la passa a `hyperlocalise check --diff-stdin`. Per i cataloghi strutturati supportati, le annotazioni si concentrano sulle chiavi modificate da questa pull request, invece di chiedere all’autore di risolvere arretrati non correlati.

L’azione carica anche il report JSON e il riepilogo testuale. Conserva questi artefatti quando un controllo non riesce: consentono di distinguere gli errori strutturali, le traduzioni mancanti e i problemi relativi ai contenuti da un errore di installazione o configurazione.

Questo controllo è il primo filtro di revisione, non la revisione linguistica. Individua tempestivamente i problemi del repository, mentre spetta ancora a un revisore decidere se ogni traduzione è accurata, coerente e adatta al prodotto.

## Passaggio 4: invia il contenuto sorgente unificato a Hyperlocalise

Aggiungi un secondo job allo stesso workflow `localise.yml`:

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

    - name: Push source content
      run: hl sync push
      env:
        HYPERLOCALISE_API_KEY: ${{ secrets.HYPERLOCALISE_API_KEY }}
        HYPERLOCALISE_PROJECT_ID: ${{ secrets.HYPERLOCALISE_PROJECT_ID }}
```

Questo è il punto di passaggio del push. Dopo che la pull request della funzionalità viene unita a `main`, `hl sync push` legge i bucket in `i18n.yml` e invia i sorgenti in inglese in formato JSON e Markdown al progetto Hyperlocalise collegato.

Il job dispone di permessi di sola lettura sul repository, perché invia contenuti ma non modifica Git. Le sue credenziali sono disponibili solo nel passaggio che ne ha bisogno. Il filtro `paths` impedisce che merge non correlati avviino esecuzioni di sincronizzazione non necessarie.

Puoi eseguire la stessa operazione prima di eseguire il commit:

```bash
export HYPERLOCALISE_API_KEY="your-api-key"
export HYPERLOCALISE_PROJECT_ID="your-project-id"
hl sync push --dry-run
hl sync push
```

Usa `--dry-run` quando modifichi le mappature dei bucket. Ti consente di esaminare il piano prima di aggiornare il progetto remoto.

## Passaggio 5: rivedi insieme le stringhe del prodotto e le note di rilascio

Una volta completata la sincronizzazione della sorgente, esamina i nuovi contenuti in Hyperlocalise. Le stringhe dell’interfaccia utente e le note di rilascio restano in sezioni separate, ma condividono la terminologia del progetto, le istruzioni e le lingue di destinazione.

Per questo esempio, un revisore dovrebbe verificare non solo la correttezza letterale:

| Contenuto       | Domanda di revisione                                     |
| --------------- | -------------------------------------------------------- |
| `filters.save`  | È chiaramente un'azione, anziché uno stato salvato?    |
| `filters.saved` | Il termine corrisponde al testo di navigazione e delle impostazioni?        |
| Descrizione     | Si adatta all’interfaccia utente e mantiene la terminologia «workspace» ? |
| Titolo della release   | Usa lo stesso nome della funzionalità del prodotto?        |
| Note di rilascio | I comandi, i nomi dei menu e i risultati per l’utente sono coerenti ? |

Allega il contesto del prodotto o degli screenshot quando una stringa breve è ambigua. Un traduttore che vede solo «Salva filtro» non può sapere se è l’etichetta di un pulsante, un messaggio toast o un’intestazione di pagina. È qui che la piattaforma completa la CLI: Git sposta i file, mentre Hyperlocalise fornisce le informazioni necessarie per prendere una decisione linguistica corretta.

Risolva i commenti di revisione e approvi le traduzioni secondo il flusso di lavoro del progetto prima di reimportarle. Consideri l’approvazione un criterio di rilascio, non un passaggio amministrativo.

## Passaggio 6: importare le traduzioni revisionate in GitHub

Aggiungi un terzo job a `localise.yml`:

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

    - name: Pull reviewed translations
      run: hl sync pull
      env:
        HYPERLOCALISE_API_KEY: ${{ secrets.HYPERLOCALISE_API_KEY }}
        HYPERLOCALISE_PROJECT_ID: ${{ secrets.HYPERLOCALISE_PROJECT_ID }}

    - name: Create translation pull request
      uses: peter-evans/create-pull-request@v8
      with:
        branch: hyperlocalise/reviewed-translations
        delete-branch: true
        commit-message: "chore(i18n): sync reviewed translations"
        title: "chore(i18n): sync reviewed translations"
        body: |
          Pulls the latest reviewed product strings and release notes from
          Hyperlocalise. Check terminology, placeholders, links, and locale
          coverage before merging.
        labels: localization
```

Esegui questo job dalla scheda **Actions** dopo la revisione. `hl sync pull` scrive i contenuti tradotti nei percorsi in `i18n.yml`, creando file come:

```text
locales/fr-FR.json
locales/de-DE.json
release-notes/fr-FR/v1.8.0.md
release-notes/de-DE/v1.8.0.md
```

Il flusso di lavoro apre una pull request invece di eseguire il commit direttamente in `main`. In questo modo si mantiene la protezione del branch, si dà agli ingegneri la possibilità di eseguire l’applicazione con ciascuna lingua e si registrano le traduzioni esatte incluse nella release.

Per la produzione, fissate le azioni di terze parti su SHA di commit completi, secondo la vostra policy sulle dipendenze. I tag delle versioni principali che si spostano mantengono leggibile questo tutorial, ma i riferimenti immutabili riducono i rischi per la supply chain.

## Passaggio 7: testa la pull request tradotta

Il controllo automatizzato verrà eseguito di nuovo perché la pull request di traduzione modifica `locales/**` e `release-notes/**`. Aggiungi anche i test della tua applicazione ai controlli obbligatori.

Verifica almeno :

- ogni catalogo di destinazione contiene le nuove chiavi ;
- i segnaposto e gli argomenti ICU corrispondono al testo originale ;
- i pulsanti tradotti si adattano alle dimensioni supportate del viewport;
- Le intestazioni Markdown, gli elenchi, i link e gli span di codice vengono comunque visualizzati correttamente ;
- il prodotto e le note di rilascio usano lo stesso nome della funzionalità; e
- le stringhe sorgente non sono finite nei file di destinazione.

Il revisore dovrebbe anche aprire il prodotto visualizzato. La revisione a livello di file rileva gli errori terminologici, ma non può individuare un pulsante tagliato o un'interruzione di riga che nasconde testo importante.

Unisci la pull request di traduzione solo quando questi controlli vengono superati. Git ora contiene lo stato linguistico approvato della release.

## Passaggio 8: pubblica le note di rilascio in più lingue

GitHub Releases ha un solo corpo della release, quindi assembla ogni lingua in un unico documento Markdown. Aggiungi `.github/workflows/release.yml`:

```yaml
name: Release

on:
  push:
    tags:
      - "v*"

permissions:
  contents: write

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Build multilingual release notes
        env:
          VERSION: ${{ github.ref_name }}
        run: |
          set -euo pipefail
          mkdir -p dist

          for locale in en-US fr-FR de-DE; do
            file="release-notes/${locale}/${VERSION}.md"
            test -s "${file}" || {
              echo "Missing release notes: ${file}" >&2
              exit 1
            }
          done

          {
            printf '# English\n\n'
            cat "release-notes/en-US/${VERSION}.md"
            printf '\n\n---\n\n# Français\n\n'
            cat "release-notes/fr-FR/${VERSION}.md"
            printf '\n\n---\n\n# Deutsch\n\n'
            cat "release-notes/de-DE/${VERSION}.md"
          } > dist/release-notes.md

      - name: Publish GitHub release
        env:
          GH_TOKEN: ${{ github.token }}
        run: gh release create "${{ github.ref_name }}" --verify-tag --notes-file dist/release-notes.md
```

Crea il tag solo dopo che le pull request della funzionalità e della traduzione sono state unite:

```bash
git switch main
git pull --ff-only
git tag v1.8.0
git push origin v1.8.0
```

Il job di rilascio fallisce se mancano le note di una qualsiasi lingua o se sono vuote. È una scelta intenzionale. Un fallback silenzioso farebbe sembrare multilingue una release incompleta; un job fallito indica al team esattamente quale file deve tornare in revisione.

Lo stesso tag può attivare i job di compilazione e distribuzione. Fai dipendere il job di rilascio da questi job se i binari devono esistere prima che l’annuncio venga pubblicato.

## Come funziona il flusso completo?

Il flusso di lavoro di localizzazione su GitHub completato segue una direzione chiara:

```text
feature branch
    │
    ├─ change English strings and release notes
    └─ pull request: Hyperlocalise check + application tests
             │
             ▼
           main
             │
             └─ hl sync push → Hyperlocalise
                                  │
                                  ├─ translate
                                  ├─ review
                                  └─ approve
                                       │
                                       ▼
                              manual hl sync pull
                                       │
                                       ▼
                           translation pull request
                                       │
                                       ├─ checks
                                       ├─ visual QA
                                       └─ merge
                                            │
                                            ▼
                                       version tag
                                            │
                                            └─ multilingual GitHub release
```

Ogni transizione ha una responsabilità. Le pull request esaminano le modifiche al repository. Hyperlocalise esamina le decisioni linguistiche. I tag pubblicano uno stato immutabile già revisionato.

## Modalità di errore comuni

### Il controllo della PR segnala traduzioni non correlate

Conferma che l’azione venga eseguita in corrispondenza di un evento `pull_request` e imposti `github-diff: true`. L’azione ha bisogno di `pull-requests: read` per recuperare la patch. Il controllo limitato alle differenze si applica ai file di traduzione strutturati supportati; se vuoi anche avere visibilità sulle attività arretrate, mantieni i controlli sull’intero progetto in un job pianificato separato.

### Il push del codice sorgente non riesce ad autenticarsi

Verifica che sia `HYPERLOCALISE_API_KEY` sia `HYPERLOCALISE_PROJECT_ID` siano presenti nell'ambiente GitHub selezionato. I segreti dell'ambiente non sono disponibili se il job non dichiara quell'ambiente e gli ambienti protetti potrebbero richiedere un'approvazione.

### Il recupero delle traduzioni non genera alcuna differenza in Git.

Per prima cosa, conferma che il lavoro di traduzione sia terminato nello stesso progetto denominato `HYPERLOCALISE_PROJECT_ID`. Poi controlla i percorsi di destinazione in `i18n.yml`. Esegui `hl sync pull --dry-run` localmente per esaminare il download pianificato senza sovrascrivere i file.

### La release non riesce a trovare le proprie note

Il tag e il nome del file Markdown devono corrispondere esattamente. Il tag `v1.8.0` si aspetta `release-notes/<locale>/v1.8.0.md`. Mantieni `v` in entrambe le posizioni oppure modifica la costruzione del percorso del workflow con un aggiornamento deliberato della convenzione.

### Le traduzioni arriveranno dopo il rilascio del prodotto.

Non trasformare la sincronizzazione delle traduzioni in un’attività post-rilascio non tracciata. Rendi obbligatoria la pull request di traduzione prima di creare il tag oppure considera la localizzazione un controllo esplicito della release candidate nel flusso di deployment.

## Checklist di rilascio

Prima di contrassegnare una versione multilingue, verifichi che :

- [ ] stringhe sorgente e note di rilascio in inglese unite;
- [ ] il controllo di localizzazione della pull request è stato superato;
- [ ] `hl sync push` completato dopo l'unione;
- [ ] le lingue di destinazione sono state revisionate e approvate in Hyperlocalise;
- [ ] `hl sync pull` ha aperto una pull request di traduzione ;
- [ ] controlli automatizzati, linguistici e visivi superati;
- [ ] la pull request di traduzione è stata integrata; e
- [ ] ogni locale delle note di rilascio ha un file non vuoto corrispondente al tag.

## Integra la localizzazione nel processo di rilascio

La parte importante della localizzazione di GitHub non è lo YAML, ma la sequenza di passaggi di consegne con responsabilità chiare.

La `hyperlocalise` CLI collega i file del repository alla piattaforma. L’azione GitHub fornisce agli ingegneri un riscontro rapido sulle stringhe modificate. Hyperlocalise offre ai revisori linguistici il contesto e il flusso di approvazione che Git da solo non può fornire. Il tag finale pubblica esattamente ciò che il team ha revisionato.

Questo trasforma la localizzazione da un’attività da svolgere dopo lo sviluppo in parte integrante del rilascio stesso.

[Scopri Hyperlocalise per la localizzazione dei prodotti](/use-cases/product-localisation) per collegare i tuoi repository, i flussi di revisione e le release multilingue.
