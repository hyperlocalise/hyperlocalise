---
title: "Usare Iris da Claude Code, Cursor e altri agenti tramite MCP"
date: 2026-11-24T00:00:00.000Z
excerpt: Iris rende disponibile tramite MCP il suo set completo di strumenti per la localizzazione creativa. Collega Claude Code, Cursor, Codex o un altro agente e chiedigli di localizzare le immagini, sottotitolare e doppiare i video e verificare ogni mercato rispetto al tuo glossario, mentre segui il lavoro nell'app.
category: Ingegneria
tags:
  - Iris
  - MCP
  - Model Context Protocol
  - Claude Code
  - Cursor
  - AI agents
  - creative localisation
  - video localisation
  - image localisation
  - localisation
  - localization
  - agentic workflows
---

Gli agenti di programmazione sono diventati molto bravi nella localizzazione dei prodotti. Estraggono le stringhe, configurano `react-intl`, aprono pull request e controllano i plurali. Abbiamo scritto di questo flusso di lavoro per [GitHub](/blog/github-localisation-workflow-from-pull-request-to-multilingual-release) e per [React Intl e ICU](/blog/react-intl-icu-localisation-workflow-extract-sync-and-review).

Poi il lancio richiede un video, una serie di banner per i social e una demo del prodotto in sei lingue, e l’agente non può essere d’aiuto. Gli strumenti creativi sono pensati per una persona che naviga tra una timeline o una canvas. Non c’è nulla che un agente possa invocare.

**[Iris](/iris)** funziona in modo diverso. Ogni funzionalità dell’app è anche uno strumento MCP. Collega il tuo agente una volta sola e potrà aprire le creatività, leggere il testo nelle immagini, localizzarlo per ogni mercato, sottotitolare e doppiare un video, controllare i layout e consultare il tuo glossario e la tua memoria di traduzione. Il lavoro viene svolto nell’app Iris sul tuo Mac, così puoi seguirlo e intervenire in qualsiasi momento.

Questo post spiega in cosa consiste, come connettersi e come assegnare a un agente un’attività creativa di localizzazione che possa davvero portare a termine.

## Perché l’accesso a MCP è importante per il lavoro creativo

La maggior parte degli strumenti creativi offre un pulsante di esportazione e alcuni mettono a disposizione un’API per una singola attività, come «traduci questo file di sottotitoli». Nessuno dei due consente a un agente di eseguire l’intero flusso di lavoro.

Localizzare una creatività è una catena di decisioni: leggere il testo, consultare i termini approvati, tradurre, ridisegnare o modificare i tempi, verificare ogni mercato, correggere ciò che non funziona e chiedere a una persona di approvare. Un agente può gestire l’intera catena solo se può accedere a ogni anello.

Iris rende tutto questo disponibile. Il server mette a disposizione l’intero set di strumenti per qualsiasi agente connesso, descrivendo gli input e gli output di ciascuno come JSON Schema. Include anche le stesse pagine dedicate alle competenze utilizzate dall’assistente integrato di Iris, che trattano la localizzazione, il montaggio video, la motion graphics e la terminologia, così l’agente apprende il flusso di lavoro corretto prima di iniziare, invece di procedere per tentativi.

Questo significa che può delegare un obiettivo («localizza questa campagna per Francia, Germania e Giappone») invece di elencare ogni passaggio.

## Cosa può fare un agente tramite Iris

| Area | Cosa può fare l’agente |
| --- | --- |
| **Immagini** | Leggi il testo incorporato in un banner o in un annuncio social, traducilo e ricrea il testo approvato per ogni mercato |
| **Video** | Ricrea il testo a schermo di un video completato, traducilo e genera sottotitoli sincronizzati come nell’originale |
| **Voce** | Doppia il parlato con le voci originali dei relatori, genera nuovi voiceover per ogni mercato e sincronizza i movimenti delle labbra |
| **Terminologia** | Consulta i termini del glossario, le traduzioni approvate e vietate e la memoria di traduzione per qualsiasi testo |
| **Linee guida** | Verifica i testi rispetto ai documenti di brand e conformità caricati e indica i risultati citando la fonte |
| **Qualità** | Controlla ogni mercato per individuare testo che fuoriesce, didascalie che escono dallo schermo e caratteri mancanti, quindi visualizza l’anteprima dei fotogrammi con più testo |
| **Area di lavoro** | Consulta i progetti di localizzazione, i job, i report QA e le automazioni nel tuo workspace Hyperlocalise |

L'agente utilizza gli stessi glossari e la stessa memoria di traduzione di tutti gli altri nel tuo spazio di lavoro. Quando localizza un banner, vengono applicati i termini approvati e bloccati quelli vietati, proprio come accadrebbe per una persona che usa l'app.

## Colleghi il suo agente

Iris esegue il proprio server MCP localmente mentre l’app è aperta. È raggiungibile solo dal tuo computer, a un indirizzo fisso:

```text
http://127.0.0.1:4747/mcp
```

### Il modo più rapido

In Iris, apra **Connetti agenti tramite MCP**. Iris rileva gli agenti installati sul Mac e aggiunge il server alla configurazione di ciascuno selezionando **Connetti**. Supporta Claude Code, Claude Desktop, Cursor, VS Code (Copilot), GitHub Copilot CLI, Codex, Gemini CLI, Windsurf, Cline, Roo Code, Amp, OpenCode e diversi altri.

### A mano

Se preferisci aggiungerlo tu, registra un server MCP HTTP denominato `hyperlocalise-iris`. Per Claude Code :

```bash
claude mcp add --scope user -t http hyperlocalise-iris http://127.0.0.1:4747/mcp
```

Per Cursor, aggiungilo a `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "hyperlocalise-iris": {
      "url": "http://127.0.0.1:4747/mcp"
    }
  }
}
```

I client che possono avviare solo server locali da riga di comando possono raggiungere l’URL tramite un bridge generico come `mcp-remote`.

### Verifica la connessione

Con Iris aperta, chiedi al tuo agente:

```text
What screen do I have open in Hyperlocalise? Don't change anything.
```

Dovrebbe descrivere cosa è visualizzato sullo schermo nell'app. Se mancano gli strumenti, si assicuri che Iris sia in esecuzione. Il server esiste solo mentre l'app è aperta.

> **Il server MCP di Iris è diverso dal server MCP di Hyperlocalise ospitato[](/use-cases/localisation-for-ai-coding-agents).** Il server ospitato all’indirizzo `www.hyperlocalise.com/mcp` mette a disposizione degli agenti i tuoi progetti, i file sorgente e le chiavi di traduzione, ovunque si trovino. Il server locale di Iris aggiunge contenuti creativi (immagini, video e voce) sul tuo Mac. Molti team li collegano entrambi.

## Affidi all’agente un compito che possa portare a termine.

Gli agenti lavorano al meglio quando hanno un obiettivo chiaro, un ambito definito e un punto in cui una persona verifica il risultato. Ecco alcuni prompt efficaci:

**Localizza un banner**

```text
Open the summer-sale banner in Iris and localise it for fr-FR, de-DE and ja-JP.
Use our glossary and keep "Pro plan" in English. Check each market for overflow and
show me the results side by side. Don't export.
```

**Aggiungi i sottotitoli a un video di prodotto**

```text
Subtitle the onboarding video for es-MX and pt-BR. Split cues at natural pauses,
keep product names together, and flag any cue that overflows the caption area.
```

**Controlla il testo prima della pubblicazione**

```text
Look up the glossary terms in this ad copy for de-DE, then check the German
translation against our brand guidelines. List anything that breaks a rule,
with the guideline it breaks.
```

**Trasforma una release in materiali di lancio**

```text
Read the release notes in this PR, write a 15-second launch video script, and build it
in Iris. Then localise the on-screen copy for our five launch markets and show me
a preview of each.
```

È proprio qui che la cosa si fa interessante. Lo stesso agente che ha rilasciato la funzionalità può creare i materiali di lancio per ogni mercato, usando la stessa terminologia del prodotto.

## Tenga una persona al corrente

Iris è progettata affinché l’agente svolga il lavoro e una persona lo approvi.

- **Il lavoro è visibile.** L’agente lavora nell’app Iris sul tuo Mac, così puoi vedere le creatività cambiare man mano e intervenire in qualsiasi momento.
- **Anteprime prima delle esportazioni.** Gli agenti sono guidati a mostrare fotogrammi di anteprima e a rimandare l’esportazione finale finché non la richiede.
- **Le modifiche al glossario richiedono un accordo.** Gli agenti sono invitati a confermare con Lei un nuovo termine del glossario prima di aggiungerlo, invece di modificare silenziosamente la Sua base terminologica.
- **Le approvazioni insegnano all’area di lavoro.** Quando approva un mercato, il testo approvato viene aggiunto alla memoria dell’area di lavoro, così la prossima esecuzione dell’agente partirà da lì.

È lo stesso principio alla base di ogni flusso di lavoro di Hyperlocalise, di cui abbiamo parlato in [Dovresti creare il tuo agente di localizzazione?](/blog/should-you-build-your-own-localisation-agent): la parte difficile non è generare un output, ma mantenere il contesto, tutelare la qualità e imparare dal feedback umano.

## Per iniziare

1. **[Scarica Iris](/iris)** per Mac. È gratis; la generazione utilizza i crediti IA inclusi nei piani a pagamento a partire da 20 $ al mese.
2. Apri **Connetti gli agenti tramite MCP** e connetti gli agenti che utilizzi.
3. Chiedi al tuo agente di localizzare una risorsa che pubblicherai questo mese.

Hai appena iniziato a usare Iris? Inizia con il [post di lancio](/blog/introducing-iris-ai-localisation-engine-for-multilingual-assets) oppure leggi [Come localizzare annunci con immagini e contenuti creativi per i social in ogni mercato](/blog/how-to-localise-image-ads-and-social-creatives-for-every-market) per scoprire il flusso di lavoro che seguirà il tuo agente. I casi d’uso degli [agenti di coding basati sull’IA](/use-cases/localisation-for-ai-coding-agents) e della [localizzazione video](/use-cases/video-localisation) mostrano dove si inserisce.
