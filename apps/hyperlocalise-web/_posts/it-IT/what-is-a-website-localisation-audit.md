---
title: Che cos’è un audit della localizzazione di un sito web ?
date: 2026-08-13T00:00:00.000Z
excerpt: Tradurre un sito web è solo l’inizio. Un audit di localizzazione assegna un punteggio all’implementazione tecnica, alla qualità linguistica, al contesto del prodotto e all’esperienza visiva, e indica cosa correggere per prima cosa.
category: Prodotto
tags:
  - localisation audit
  - website localisation
  - localisation
  - localization
  - hreflang
  - translation quality
  - visual QA
  - product localisation
  - AI translation
  - SEO
  - terminology consistency
  - RTL
---

Tradurre un sito web è solo l'inizio della localizzazione.

Un sito può avere pagine tradotte e offrire comunque un'esperienza scadente agli utenti internazionali. Un tag `hreflang` mancante può danneggiare la reperibilità. Un invito all'azione non tradotto può confondere i visitatori. Una traduzione tecnicamente corretta può comunque usare il termine sbagliato per il prodotto. Una stringa tedesca più lunga può compromettere un pulsante sui dispositivi mobili.

La domanda a cui risponde un audit di localizzazione non è «quante stringhe sono tradotte?», bensì:

> **Il tuo sito web sembra davvero pensato per gli utenti di questa area geografica?**

La verifica della localizzazione Hyperlocalise analizza un sito web sotto quattro aspetti — tecnico, linguistico, contestuale e visivo — e restituisce un unico punteggio di localizzazione su 100, oltre a indicare i problemi da risolvere per primi.

## Cosa comprende un audit di localizzazione

Un audit della localizzazione non è un correttore di traduzioni né un audit generico del sito web.

Gli strumenti per le prestazioni, l’accessibilità e la SEO valutano l’implementazione. Il controllo qualità delle traduzioni valuta l’accuratezza, la grammatica e la scorrevolezza. Nessuno dei due offre un quadro completo di un sito web multilingue.

Un audit di localizzazione combina entrambe le prospettive:

| Audit            | Peso   | A cosa risponde                                        |
| ---------------- | -----: | ----------------------------------------------------- |
| Audit tecnico  |    25% | La localizzazione è implementata correttamente?                |
| Revisione linguistica |    25% | Le traduzioni sono accurate, naturali e coerenti?   |
| Audit contestuale |    25% | La localizzazione ha senso nel contesto del tuo prodotto? |
| Audit visivo     |    25% | L’interfaccia utente localizzata ha un aspetto e un comportamento corretti?      |

Riceverai un punteggio complessivo, un punteggio per ciascuna area e indicazioni concrete con livello di gravità, elementi a supporto e grado di affidabilità.

## Come interpretare il punteggio

Il punteggio complessivo è un indicatore dello stato di salute, non sostituisce i risultati dettagliati. Esamina sempre prima i problemi più gravi.

| Punteggio | Valutazione | Cosa significa |
| ------ | ----------------- | -------------------------------------------------------------------- |
| 90–100 | Eccellente        | L’esperienza localizzata è in ottime condizioni                      |
| 75–89  | Buono             | Il sito web è generalmente ben localizzato, con alcuni aspetti da migliorare |
| 50–74  | Da migliorare | Gli utenti potrebbero riscontrare problemi di localizzazione evidenti                 |
| 25–49  | Scarso            | Gravi lacune nella localizzazione compromettono l’esperienza           |
| 0–24   | Critica           | L’esperienza localizzata presenta problemi gravi che è necessario risolvere |

Un sito web può avere un buon punteggio complessivo e avere comunque un problema critico nella procedura di pagamento, nell’instradamento o in una pagina ad alto traffico. Il punteggio indica dove guardare. I risultati indicano cosa correggere.

## Audit tecnico : la localizzazione è implementata correttamente ?

L’audit tecnico verifica l’infrastruttura alla base di un sito web multilingue: reperibilità, instradamento, formattazione, accessibilità e possibilità per utenti e motori di ricerca di raggiungere la versione locale corretta.

### Rilevamento delle impostazioni locali e instradamento

Le pagine dovrebbero dichiarare correttamente la lingua e le impostazioni locali, ad esempio `<html lang="fr-FR">`. La verifica cerca dichiarazioni della lingua mancanti, codici di lingua o di area geografica errati, incongruenze tra impostazioni locali e contenuto e identificatori non coerenti.

Verifica anche se le pagine localizzate utilizzano una struttura URL coerente:

```text
/en/pricing
/fr/pricing
/de/pricing
```

I problemi più comuni includono percorsi localizzati mancanti, URL dei locali non funzionanti, reindirizzamenti errati, passaggio imprevisto al locale predefinito e problemi di persistenza del locale.

### Selettore della lingua e `hreflang`

I visitatori dovrebbero poter cambiare lingua senza perdere la pagina che stanno visualizzando. Passando da `/fr/pricing` si dovrebbe arrivare a `/de/pricing`, non alla homepage tedesca.

L'audit verifica anche le relazioni tra le versioni localizzate di una pagina: `hreflang` mancante, codici di lingua o regione errati, URL non validi, riferimenti reciproci o a sé stessi mancanti, `x-default` errato e conflitti con gli URL canonici.

In genere, le pagine localizzate dovrebbero avere un URL canonico che punta a sé stesse. Una pagina dei prezzi in francese il cui URL canonico punta alla versione inglese è un errore SEO comune:

```text
/fr/pricing
canonical → /en/pricing
```

### Metadati, sitemap e dati strutturati

I metadati importanti della pagina devono essere localizzati: titoli, meta descrizioni, titoli e descrizioni Open Graph, `og:locale` e metadati per la condivisione sui social.

L’audit verifica inoltre se gli URL localizzati compaiono nella sitemap e vengono risolti correttamente e, ove applicabile, se i dati strutturati come Product, WebPage, Breadcrumbs, FAQ, Organization, Article e LocalBusiness sono localizzati.

### Formattazione internazionale e accessibilità

I valori dipendenti dalle impostazioni locali devono rispettare la localizzazione:

```text
US:  $1,234.56
DE:  1.234,56 €
FR:  1 234,56 €
```

Ciò include date, orari, numeri, valute, unità di misura e fusi orari.

La localizzazione dell'accessibilità comprende `lang`, `aria-label`, nomi accessibili, etichette dei moduli, messaggi di convalida e testo `alt` delle immagini.

## Verifica linguistica: la lingua è accurata, naturale e coerente?

La verifica linguistica valuta il testo della pagina. Non si limita a controllare se è stato tradotto, ma verifica se la traduzione comunica il significato corretto e suona naturale per gli utenti della lingua e dell’area geografica di destinazione.

### Completezza e accuratezza

I contenuti non tradotti vengono segnalati, mentre i nomi di brand e prodotti, gli URL, gli indirizzi email, il codice, i nomi propri e i termini inglesi intenzionali sono considerati eccezioni previste.

Una pagina in francese che recita:

```text
Bienvenue sur notre site.

Start your free trial
```

verrebbe segnalato per la call to action non tradotta.

I controlli di accuratezza individuano significati omessi o aggiunti, interpretazioni errate, numeri sbagliati, azioni del prodotto errate e terminologia non corretta.

### Scorrevolezza, terminologia e tono del brand

Una traduzione può essere tecnicamente corretta e risultare comunque innaturale. La revisione verifica la presenza di formulazioni goffe, costruzioni innaturali, problemi grammaticali e ortografici, errori tipici della traduzione automatica e convenzioni di scrittura specifiche della lingua.

Individua anche i concetti tradotti in modo diverso in tutto il sito:

```text
Workspace

Page 1 → Espace de travail
Page 2 → Workspace
Page 3 → Espace Workspace
```

Se il progetto dispone di un glossario approvato, la terminologia del glossario ha la precedenza.

La voce del brand viene valutata in base al tono previsto — professionale, amichevole, conciso, tecnico, colloquiale, premium o giocoso — e alla grammatica e allo stile specifici della lingua, come l’uso delle maiuscole, la punteggiatura, il grado di formalità e le concordanze.

## Verifica contestuale: la traduzione è corretta per questo prodotto ?

Il contesto è uno degli aspetti della localizzazione più facili da trascurare.

Una traduzione può essere grammaticalmente perfetta e comunque non essere adatta al contesto in cui appare. La parola "Annulla" potrebbe significare chiudere una finestra di dialogo, disdire un abbonamento, annullare un ordine o interrompere un'operazione. La traduzione corretta dipende dal contesto del prodotto.

L'audit contestuale utilizza il contesto della pagina, dell'interfaccia utente, della terminologia e del prodotto per valutare se le traduzioni hanno senso nel contesto in cui vengono utilizzate.

### Intento di UI, prodotto e CTA

L’audit considera dove compare una stringa — su un pulsante, nella navigazione, in un modulo, in una finestra modale, in un tooltip, in un’intestazione, in un messaggio di errore, in una notifica, in un menu o al checkout — e valuta il linguaggio in base ai concetti del prodotto presenti nella pagina: nomi delle funzionalità, piani, impostazioni, concetti relativi all’account, azioni del flusso di lavoro e terminologia del prodotto.

Gli inviti all’azione meritano particolare attenzione. «Inizia la prova gratuita», «Prenota ora», «Salva le modifiche», «Elimina l’account» e «Passa a un piano superiore» devono comunicare l’azione prevista nella lingua di destinazione, non un equivalente generico.

### Glossario, memoria di traduzione e cultura

Se è disponibile un glossario o una terminologia approvata, le traduzioni possono essere verificate rispetto ai termini preferiti e vietati, ai nomi dei prodotti e alla terminologia del marchio.

Quando esistono traduzioni approvate in precedenza, l’audit può individuare le differenze rispetto alla memoria di traduzione.

L’adattamento culturale prende in esame valute, date, unità di misura, indirizzi, numeri di telefono, metodi di pagamento, esempi locali, riferimenti culturali e modi di dire. Non tutte le differenze sono errori. Quando opportuno, i risultati delle verifiche culturali vengono presentati come raccomandazioni o aspetti da esaminare.

Anche il contesto del pubblico è importante. Un linguaggio adatto a un prodotto di viaggio per i consumatori potrebbe non esserlo per uno strumento aziendale per sviluppatori, un prodotto finanziario o un servizio sanitario.

## Audit visivo: il sito web localizzato funziona davvero?

Le lingue cambiano le dimensioni, la forma e il layout dei contenuti. L’audit visivo valuta le pagine renderizzate per individuare problemi che non possono essere rilevati analizzando solo le stringhe sorgente.

### Overflow, layout ed espansione del testo

In inglese, "Start free trial" diventa "Kostenlose Testversion starten" in tedesco. Se la versione tedesca non entra più nel pulsante, l'audit lo segnala.

Altri problemi visivi includono testo tagliato o troncato, puntini di sospensione imprevisti, contenuti che fuoriescono dai limiti nella navigazione e nelle tabelle, elementi sovrapposti, griglie non funzionanti, contenuti disallineati, contenuti delle finestre modali che fuoriescono dai limiti, interruzioni di riga impreviste e spaziatura errata.

Le pagine localizzate possono comportarsi in modo diverso anche alle larghezze dello schermo di dispositivi mobili, tablet e desktop. L’audit può valutare i layout principali in corrispondenza di questi punti di interruzione.

### RTL, font e risorse localizzate

Per le lingue RTL, come l’arabo e l’ebraico, il controllo verifica la direzione del testo, l’inversione del layout, la navigazione, l’allineamento, le icone, i moduli, le barre laterali e le finestre modali.

La tipografia deve supportare gli alfabeti di destinazione, inclusi arabo, cinese, giapponese, coreano, tailandese, vietnamita e cirillico. I glifi mancanti, i font di fallback imprevisti, la tipografia incoerente, l’interlinea errata e i problemi di rendering vengono segnalati.

Anche le risorse visive specifiche per lingua sono importanti. Una pagina in francese che contiene uno screenshot dell’interfaccia in inglese presenta una lacuna di localizzazione, anche se tutte le stringhe della pagina sono tradotte.

L’audit verifica anche se le modifiche di localizzazione alterano la gerarchia visiva: titoli troppo lunghi, inviti all’azione che vanno a capo, testi importanti che perdono enfasi, schede di altezze incoerenti e una navigazione difficile da scorrere rapidamente.

## Come vengono assegnate le priorità ai risultati

Non tutti i problemi hanno lo stesso impatto. A ogni rilievo viene assegnato un livello di gravità, così i team possono correggere prima quelli più importanti.

I problemi **critici** possono compromettere gravemente l’esperienza localizzata: una lingua non disponibile, una pagina completamente non tradotta, la lingua errata visualizzata, una valuta di pagamento errata, un grave problema di layout RTL o un percorso localizzato inaccessibile.

I problemi **gravi** influiscono sull’usabilità, sulla SEO o sulla qualità della traduzione: `hreflang` mancante, CTA principale non tradotta, grave errore di traduzione, navigazione non funzionante, testo importante troncato o terminologia del prodotto errata.

**I problemi di gravità media** sono evidenti e dovrebbero essere risolti: incoerenza terminologica, metadati localizzati mancanti, contenuti secondari non tradotti, lievi problemi di sbordamento visivo o testo alternativo localizzato mancante.

I rilievi **bassi** sono miglioramenti della qualità: formulazioni leggermente innaturali, lievi incoerenze stilistiche, piccoli problemi di formattazione o miglioramenti facoltativi dei metadati.

Gli elementi **Info** sono raccomandazioni o opportunità che non sono necessariamente errori.

I risultati basati sull’IA includono anche, ove opportuno, un livello di affidabilità. I risultati con un alto livello di affidabilità sono più probabilmente oggettivi o deterministici, ad esempio la mancanza di `hreflang`. I risultati con un livello di affidabilità più basso, come un possibile problema di adattamento culturale, dovrebbero essere considerati suggerimenti da valutare, anziché errori certi.

## Come funziona l’audit

L’audit parte da un URL del sito web, individua le lingue disponibili, esegue la scansione delle pagine localizzate, estrae contenuti e metadati, esegue il rendering delle pagine, quindi avvia i quattro motori di analisi prima di calcolare i punteggi e generare un report.

Il rilevamento delle impostazioni locali usa segnali quali la struttura degli URL, `hreflang`, le sitemap, i selettori di lingua, i metadati HTML e i domini o sottodomini.

La visualizzazione della pagina effettiva è importante. I problemi visivi causati dai contenuti tradotti spesso non sono presenti nel codice HTML sorgente. Il report include il punteggio complessivo di localizzazione, i punteggi dei quattro moduli, i problemi suddivisi per gravità, le pagine interessate, le evidenze, il livello di affidabilità e le azioni consigliate.

## Dai risultati alla qualità continua

Un audit non dovrebbe limitarsi a indicare cosa non va.

Quando Hyperlocalise rileva un problema, la segnalazione può diventare il punto di partenza per risolverlo: i contenuti non tradotti possono essere tradotti, le incoerenze terminologiche possono essere verificate rispetto ai termini approvati, le violazioni del glossario possono essere corrette, i metadati mancanti possono essere localizzati e i problemi di overflow visivo possono essere risolti intervenendo sul testo o sul layout.

Questo crea un flusso di lavoro continuo: effettuare un audit, individuare i problemi, risolverli, ripetere l’audit, monitorare e rilevare le regressioni.

La localizzazione non è un progetto una tantum. Ogni nuova funzionalità, pagina, rilascio o traduzione può introdurre nuovi problemi: nuove stringhe in inglese, traduzioni mancanti, violazioni del glossario, problemi con `hreflang`, metadati errati, testo che non rientra nell’interfaccia o regressioni di routing.

Per i team che rilasciano continuamente, l’obiettivo è passare da un audit di localizzazione una tantum al monitoraggio continuo della qualità della localizzazione.

Questo è lo stesso cambiamento che abbiamo descritto in [Che cos’è la Translation Intelligence?](/blog/what-is-translation-intelligence) : l’output della traduzione non è più il collo di bottiglia. Lo sono il giudizio, il contesto e il rilevamento delle regressioni.

## Domande frequenti

### È un verificatore di traduzioni?

Non esattamente. Un sistema di verifica delle traduzioni si concentra principalmente sulla qualità linguistica. L’audit di localizzazione di Hyperlocalise valuta l’intero sito web localizzato, inclusi l’implementazione tecnica, la SEO, il contesto del prodotto e l’interfaccia utente visiva.

### Un sito web tradotto ottiene automaticamente un buon punteggio?

No. Un sito web può avere contenuti completamente tradotti e presentare comunque problemi con `hreflang`, il routing delle lingue, la valuta, la formattazione delle date, la terminologia, il contesto del prodotto, il layout visivo e l’accessibilità. Il punteggio valuta l’esperienza complessiva.

### L’audit può rilevare i contenuti non tradotti?

Sì. Analizza le pagine localizzate per identificare i contenuti che sembrano essere rimasti nella lingua di origine, tenendo conto dei nomi dei brand, degli URL, dei nomi dei prodotti e di altri contenuti che potrebbero essere intenzionalmente lasciati invariati.

### È in grado di rilevare le traduzioni sbagliate?

L’audit può individuare potenziali problemi di significato, scorrevolezza, terminologia, grammatica e coerenza. I risultati basati sull’IA includono informazioni sul livello di affidabilità, così i team possono distinguere quelli più attendibili da quelli che potrebbero richiedere una revisione umana.

### Può rilevare problemi visivi?

Sì. La verifica visiva valuta le pagine localizzate così come vengono visualizzate e può individuare testi che fuoriescono dai contenitori, layout compromessi, problemi di responsività, problemi RTL e problemi con le risorse localizzate.

### Un punteggio basso significa che il sito web è inutilizzabile?

Non necessariamente. Il punteggio è un indicatore dello stato di salute. Esamina sempre i singoli risultati e la loro gravità. Un sito web può avere un buon punteggio complessivo e, allo stesso tempo, presentare un problema critico che interessa una pagina importante o un flusso utente.

## Trova i problemi di localizzazione prima che li trovino i tuoi utenti.

I tradizionali audit dei siti web misurano prestazioni, accessibilità e SEO. Il controllo qualità delle traduzioni misura accuratezza, grammatica e fluidità. Un audit di localizzazione pone contemporaneamente quattro domande :

- La localizzazione è implementata correttamente?
- La traduzione è corretta e naturale?
- È appropriato per il prodotto, il pubblico e la situazione?
- L’esperienza localizzata funziona davvero per gli utenti ?

Nel loro insieme, queste risposte offrono un quadro più completo dello stato di salute della localizzazione.

Se stai sviluppando prodotti per più mercati, è utile avere questa panoramica prima che siano i clienti a individuare le lacune. [Richiedi un audit gratuito della localizzazione](/localisation-audit) oppure scopri di più sulla [localizzazione sensibile al contesto](/blog/ai-translation-is-not-enough-context-aware-localisation).
