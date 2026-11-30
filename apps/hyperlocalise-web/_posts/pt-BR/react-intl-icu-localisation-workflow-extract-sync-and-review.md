---
title: "Localização de React Intl e ICU: extraia, sincronize e revise com o Hyperlocalise"
date: 2026-09-24T00:00:00.000Z
excerpt: "Integre react-intl e a sintaxe de mensagens ICU a um fluxo de trabalho nativo do repositório: extraia catálogos com a CLI do Hyperlocalise, valide plurais em pull requests, revise no Hyperlocalise e envie o JSON traduzido para produção."
category: Engenharia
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

O React Intl mantém os textos exibidos ao usuário no TypeScript, mas tradutores e CI precisam de um catálogo estável em disco. A sintaxe ICU — plurais, seleções, números e datas — precisa ser preservada nessa transferência sem causar erros em tempo de execução.

Este guia mostra como integrar **react-intl**, **ICU** e a **`hyperlocalise` CLI** em um único fluxo de trabalho:

1. Engenheiros escrevem mensagens em `defineMessages` e `<FormattedMessage />`.
2. `hl extract` atualiza o catálogo do FormatJS em inglês a partir da origem.
3. O GitHub verifica a pull request em busca de divergências, chaves ausentes e problemas na estrutura do ICU.
4. `hl sync push` envia o catálogo para a Hyperlocalise revisar.
5. `hl sync pull` e `hl pack` trazem as traduções revisadas de volta para `lang/*.json` do seu app.

O padrão corresponde à forma como a Hyperlocalise usa seu próprio aplicativo web. Para notas de versão e arquivos JSON sem React no mesmo repositório, combine este tutorial com o [fluxo de localização do GitHub, da solicitação de pull ao lançamento multilíngue](/blog/github-localisation-workflow-from-pull-request-to-multilingual-release).

## O que vamos construir

Considere um app React com Next.js ou Vite com esta estrutura:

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

Inglês (`en-US`) é o idioma de origem. Francês e alemão são os idiomas de destino. Os IDs de mensagem e os valores `defaultMessage` ficam em arquivos `*.messages.ts` (módulos do cliente) e, ocasionalmente, em descritores inline. O JSON extraído é o que o Hyperlocalise sincroniza; o JSON empacotado é o que muitos aplicativos importam em tempo de execução.

Você vai precisar de:

- um projeto Hyperlocalise com `en-US` como origem e suas localidades de destino;
- `HYPERLOCALISE_API_KEY` e `HYPERLOCALISE_PROJECT_ID` como segredos do GitHub Actions; e
- `react-intl` (ou `@formatjs/intl`) já está instalado no app.

## Etapa 1: escreva mensagens do react-intl com suporte a ICU

Mantenha o conteúdo do produto nos descritores de mensagem, em vez de espalhá-lo por literais de string. Use IDs explícitos para que a extração e a revisão permaneçam estáveis quando o texto mudar.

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

Use ICU dentro de `defaultMessage` quando o texto depender de números ou enums. O React Intl avalia a mensagem completa em tempo de execução ; os tradutores devem preservar os esqueletos `{count, plural, ...}` e `{scope, select, ...}` enquanto alteram as opções legíveis para as pessoas.

Em um componente de página, passe os valores ICU por `formatMessage` ou `<FormattedMessage />`:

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

**Componentes de servidor:** não importe `*.messages.ts` de módulos exclusivos do servidor — `defineMessages` é exclusivo do cliente. Marque a UI como `"use client"` ou use objetos `{ id, defaultMessage, description }` inline com `getIntlShape(locale).formatMessage()` no servidor. Consulte os limites do react-intl do seu framework; a etapa de extração ainda encontra descritores nos arquivos `.ts` e `.tsx` que verifica.

Evite `--flatten` em mensagens ICU que você pretende enviar como unidades únicas do react-intl. O achatamento move as ramificações de plural e select para workflows de tradução especializados; ele não é o padrão para catálogos de runtime.

## Etapa 2: mapear catálogos em `i18n.yml`

Crie `i18n.yml` na raiz do repositório (ou no diretório do seu app, se o monorepo mantiver a configuração junto à interface do usuário):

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

O Hyperlocalise trata o JSON do FormatJS como conteúdo de primeira classe: cada chave é um ID de mensagem, e cada valor inclui `defaultMessage` e, opcionalmente, `description`. As strings ICU permanecem em um único valor por ID — `run`, `check` e a sincronização não as divide em frases.

Fixe a versão da CLI em `i18n.yml` (ou fixe a ação de instalação) para que as máquinas locais e o GitHub Actions executem o mesmo extrator e os mesmos validadores.

## Etapa 3: extraia o catálogo de origem usando a CLI

A partir do diretório que contém `i18n.yml`, atualize o catálogo em inglês:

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

`extract` analisa `.ts` e `.tsx` em busca de descritores em:

- `defineMessage` / `defineMessages`
- `intl.formatMessage(...)`
- `<FormattedMessage ... />`

Ele gera JSON estrito do FormatJS:

```json
{
  "filters.banner.savedCount": {
    "defaultMessage": "{count, plural, =0 {No saved filters yet} one {# saved filter} other {# saved filters}}",
    "description": "Banner summary of how many filters the user saved"
  }
}
```

Se um descritor omitir `id`, a CLI gera um hash compatível com FormatJS a partir de `defaultMessage` e `description`. IDs explícitos são mais fáceis de revisar em diffs e no Hyperlocalise.

Inclua o commit `lang/en-US.json` junto com a alteração de código. Trate a ausência de um commit de extração da mesma forma que trataria a ausência de uma migração: a plataforma nunca vê novas strings até que o catálogo seja atualizado.

Opcional: `--prefix-id` prefixa os IDs com o caminho de arquivo normalizado (`src.components.saved-filters-banner.title`). Use-o junto com `hl pack --prefix-id` quando os pacotes de runtime esperarem IDs curtos. Os exemplos aqui usam IDs lógicos estáveis.

## Etapa 4: proteja pull requests com extract e `check`

Adicionar `.github/workflows/localise.yml` :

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

Duas verificações funcionam em conjunto:

1. **Descompasso na extração** — se alguém editar `defaultMessage` no código, mas esquecer `hl extract`, a tarefa falhará em `git diff`.
2. **`hyperlocalise check`** — com `github-diff: true`, valida as chaves alteradas em `lang/en-US.json` e os destinos em busca de problemas como `not_localized`, `placeholder_mismatch` e **`icu_shape_mismatch`**.

Essa última verificação é importante para o ICU: uma string em francês que omita `{count, plural, ...}` ou permute os ramos pode parecer correta para alguém que esteja examinando o JSON por alto, mas falhará em tempo de execução. Detectar desvios na estrutura no CI sai mais barato do que detectá-los em produção.

Execute as mesmas verificações localmente antes de fazer o push:

```bash
hl extract src --out-file lang/en-US.json --ignore "**/*.test.ts" --ignore "**/*.test.tsx"
git diff --exit-code -- lang/en-US.json
hl check --bucket ui
```

## Etapa 5: envie o catálogo extraído após o merge

Adicione um job de push ao mesmo fluxo de trabalho:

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

Após a mesclagem, `hl sync push` envia `lang/en-US.json` para o projeto Hyperlocalise vinculado. Executar novamente o extract em `main` evita uma condição de corrida em que o código é mesclado sem um catálogo correspondente no Git.

Use `hl sync push --dry-run` ao alterar caminhos de buckets ou listas de localidades.

## Etapa 6: revise as mensagens ICU no Hyperlocalise

Os tradutores devem ver a mensagem ICU completa, não fragmentos isolados em inglês. Durante a revisão, façam perguntas específicas do idioma que o ICU oculta em uma única string:

| Mensagem                    | Pergunta de revisão                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `filters.banner.savedCount` | As ramificações de `=0`, `one` e `other` soam naturais? `#` é expandido corretamente de acordo com as regras de plural de cada localidade? |
| `filters.banner.scope`      | `select` abrange todos os valores de `scope` que o app envia ? `other` é uma alternativa segura ?                             |
| Rótulos curtos                | As traduções ainda cabem nos botões após a expansão do plural?                                                |

Anexe capturas de tela quando uma ramificação de plural aparecer em um layout restrito. O Hyperlocalise mantém o glossário e as instruções do projeto junto ao segmento — a CLI apenas move arquivos.

Aprove as traduções na plataforma antes de trazê-las de volta. A aprovação é a etapa de controle do idioma; o Git registra o que realmente é publicado.

## Etapa 7: buscar traduções e empacotá-las para execução

Adicione um job manual de pull:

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

`sync pull` gera `lang/fr-FR.json` e `lang/de-DE.json` no formato do FormatJS (IDs, `defaultMessage` e, às vezes, `description`). `hl pack` remove `description` e outros metadados, preservando o ICU em cada `defaultMessage` — pronto para bundlers que importam JSON por idioma.

Exemplo de entrada compactada em francês:

```json
{
  "filters.banner.savedCount": {
    "defaultMessage": "{count, plural, =0 {Aucun filtre enregistré} one {# filtre enregistré} other {# filtres enregistrés}}"
  }
}
```

Abra a pull request de tradução no app, alterne entre localidades e teste `count = 0`, `count = 1` e `count = 5`. Regressões do ICU costumam aparecer apenas em regras de pluralização que não sejam do inglês.

## Etapa 8: carregar os catálogos no app

Importe os arquivos de localidade empacotados e mapeie-os para `IntlProvider` ou `createIntl`:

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

Algumas equipes mantêm os padrões em inglês apenas no código-fonte e carregam JSON somente para os idiomas de destino — ambos os padrões funcionam se `defaultMessage` no código e `lang/en-US.json` permanecerem alinhados por meio da extração.

## Como funciona o fluxo completo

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

O Extract conecta o código aos catálogos. O Sync conecta os catálogos aos revisores. O Pack conecta o JSON revisado ao seu pacote.

## Modos de falha comuns

### Pull request falha por divergência na extração

Execute `hl extract` localmente com os mesmos padrões de `--ignore` que o CI, faça commit de `lang/en-US.json` e envie. Se os IDs saltarem inesperadamente, confirme se os descritores incluem campos `id` estáveis.

### `icu_shape_mismatch` em uma tradução que, de resto, é “boa”

Compare a ordem dos ramos e os nomes dos placeholders com `en-US`. Execute `hl check --check icu_shape_mismatch --locale fr-FR` localmente. Corrija o JSON de destino ou envie o segmento de volta para revisão — não desative a verificação para mensagens ICU reais.

### O ambiente de execução mostra `MISSING_TRANSLATION` ou inglês em uma localidade de destino

Confirme que o pull request de tradução foi mesclado, que `hl pack` foi executado e que as importações apontam para os arquivos empacotados. Verifique se os IDs das mensagens no código correspondem às chaves no JSON (incluindo qualquer convenção `--prefix-id`).

### `hl sync pull` não muda nada

Confirme as aprovações no projeto referenciado por `HYPERLOCALISE_PROJECT_ID`. Execute `hl sync pull --dry-run`. Garanta que os caminhos `i18n.yml` `to:` correspondam ao local onde o app importa os catálogos.

### O ICU foi removido dos arquivos compactados por engano

Use o padrão `hl pack` no JSON do FormatJS — isso mantém `defaultMessage` sem alterações. Não execute pack com workflows destinados a JSON aninhado simples, a menos que esse seja o formato do seu catálogo.

## Lista de verificação de lançamento

Antes de lançar um recurso que dependa de um novo texto:

- [ ] Descritores de mensagem mesclados com os extraídos `lang/en-US.json`
- [ ] A extração do pull request e `hyperlocalise check` passaram
- [ ] `hl sync push` foi executado em `main`
- [ ] Locales de destino revisados e aprovados no Hyperlocalise
- [ ] Pull request de tradução mesclado (`sync pull` + `pack`)
- [ ] QA manual das ramificações de plural e `select` por localidade
- [ ] A implantação em produção usa os artefatos mesclados `lang/*.json`

## Mantenha a extração no fluxo.

O React Intl incentiva manter os textos junto ao código; o Hyperlocalise incentiva traduções revisadas e armazenadas em arquivos. O comando **`hl extract`** conecta esses dois mundos sem exigir o uso de uma CLI separada do FormatJS para catálogos básicos.

Use **`check`** para proteger a estrutura do ICU em pull requests. Use **sync** para o fluxo de trabalho de revisão. Use **`pack`** para manter os pacotes de produção enxutos enquanto os tradutores mantêm metadados completos no Git entre os pulls.

Para conhecer melhor o processo de lançamento do GitHub — incluindo notas de lançamento em Markdown junto com textos da interface — continue com [Fluxo de localização do GitHub: da pull request à versão multilíngue](/blog/github-localisation-workflow-from-pull-request-to-multilingual-release) ou [explore a localização de produtos no Hyperlocalise](/use-cases/product-localisation).
