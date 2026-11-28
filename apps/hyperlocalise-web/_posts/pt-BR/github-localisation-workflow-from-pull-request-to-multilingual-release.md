---
title: "Fluxo de localização do GitHub: do pull request ao lançamento multilíngue"
date: 2026-09-09T00:00:00.000Z
excerpt: Crie um fluxo de trabalho prático de localização no GitHub que verifique as strings alteradas, envie o conteúdo de origem para o Hyperlocalise, traga de volta as traduções revisadas e publique notas de versão multilíngues.
category: Engenharia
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

Este guia mostra como configurar um fluxo de trabalho de localização no GitHub com o GitHub Actions, a CLI `hyperlocalise` e a plataforma Hyperlocalise. Você começará com um pequeno exemplo e acompanhará uma alteração de produto desde o primeiro pull request até uma versão multilíngue.

Ao final, seu fluxo de trabalho abrangerá quatro etapas:

1. Um engenheiro altera um texto da interface em inglês e suas notas de versão.
2. O GitHub verifica o pull request em busca de problemas de localização.
3. A CLI envia o conteúdo de origem para o Hyperlocalise, onde a equipe revisa as traduções.
4. O GitHub busca os arquivos revisados e publica uma versão com notas em inglês, francês e alemão.

O resultado é um processo nativo do repositório. Os engenheiros permanecem nas pull requests, os revisores linguísticos trabalham com contexto no Hyperlocalise, e o lançamento usa apenas as traduções que voltaram para o Git.

Se você quiser conhecer o padrão mais amplo do produto antes dos detalhes de implementação, consulte o [caso de uso de localização de produtos do GitHub](/use-cases/product-localisation).

## O que vamos construir

Suponha que uma aplicação web tenha esta estrutura:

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

O inglês é a localidade de origem. Francês e alemão são localidades de destino. Os arquivos JSON contêm o texto do produto, enquanto os arquivos Markdown contêm as notas de versão. O Hyperlocalise considera ambos como conteúdo traduzível, então o mesmo ciclo de revisão abrange a interface e o anúncio.

Você vai precisar de:

- um projeto Hyperlocalise com `en-US` como localidade de origem e `fr-FR` e `de-DE` como destinos;
- um `HYPERLOCALISE_API_KEY` segredo do GitHub Actions ;
- um `HYPERLOCALISE_PROJECT_ID` segredo do GitHub Actions; e
- permissão para adicionar fluxos de trabalho e segredos do repositório.

Use um ambiente do GitHub, como `localisation`, para credenciais de produção se sua organização exigir aprovações de implantação.

## Etapa 1 : mapeie os arquivos de origem e de destino

Crie `i18n.yml` na raiz do repositório:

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

Os dois buckets deixam explícita a propriedade. `product` mapeia um catálogo de origem para um catálogo por localidade de destino. `release-notes` mapeia cada arquivo Markdown em inglês para o diretório equivalente da localidade, preservando o nome do arquivo.

Fixar a CLI na configuração também faz com que as execuções locais e de CI sejam consistentes. Atualize a versão do exemplo para a versão que sua equipe testou. Se você omitir `version`, fixe a entrada `version` na ação de instalação.

O perfil do LLM é usado quando seu projeto gera traduções com esse provedor. Armazene as credenciais do provedor no Hyperlocalise, em vez de adicioná-las ao fluxo de trabalho. O runner do GitHub precisa apenas das credenciais do projeto Hyperlocalise.

## Etapa 2: faça uma alteração no produto

Suponha que a versão 1.8.0 adicione filtros salvos. O pull request altera `locales/en-US.json`:

```json
{
  "filters.save": "Save filter",
  "filters.saved": "Saved filters",
  "filters.saved.description": "Reuse filters across your workspace."
}
```

Isso também adiciona `release-notes/en-US/v1.8.0.md`:

```markdown
# Saved filters

You can now save a filter and reuse it across your workspace.

## What changed

- Save a filter from any search results page.
- Rename or delete saved filters from workspace settings.
- Share the same filter criteria with your team.
```

Faça o commit do conteúdo de origem junto com o recurso. Assim, os revisores recebem a alteração no código, o texto da interface e a explicação voltada aos clientes em uma única pull request. Isso também permite consultar o histórico do Git para saber qual texto foi publicado em cada versão.

Não copie manualmente textos em inglês para `fr-FR.json` ou `de-DE.json` como placeholders. Um valor de origem copiado pode parecer completo em uma simples verificação de contagem de chaves, embora nenhuma localização tenha sido feita.

## Etapa 3: verifique as strings alteradas no pull request

Adicione `.github/workflows/localise.yml`. O primeiro job é executado em pull requests e limita as ocorrências encontradas pelo Hyperlocalise às alterações do GitHub:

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

Com `github-diff: true`, a ação busca o patch da pull request e o passa para `hyperlocalise check --diff-stdin`. Para catálogos estruturados compatíveis, as anotações se concentram nas chaves alteradas por esta pull request, em vez de exigir que o autor resolva pendências não relacionadas.

A ação também faz upload do relatório JSON e do resumo em texto. Mantenha esses arquivos quando uma verificação falhar: eles ajudam a distinguir erros estruturais, traduções ausentes e problemas de conteúdo de uma falha de instalação ou configuração.

Esta verificação é a primeira etapa de revisão, não a revisão linguística. Ela identifica problemas no repositório logo no início, enquanto um revisor ainda decide se cada tradução é precisa, consistente e adequada ao produto.

## Etapa 4: enviar o conteúdo de origem mesclado para o Hyperlocalise

Adicione um segundo job ao mesmo `localise.yml` workflow:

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

Este é o limite do push. Depois que o pull request da funcionalidade for mesclado em `main`, `hl sync push` lê os buckets em `i18n.yml` e envia as fontes em inglês nos formatos JSON e Markdown para o projeto Hyperlocalise vinculado.

O job tem permissão somente de leitura no repositório porque envia conteúdo, mas não modifica o Git. Suas credenciais ficam apenas na etapa que precisa delas. O filtro `paths` impede que merges não relacionados criem execuções de sincronização desnecessárias.

Você pode executar a mesma operação antes de fazer o commit:

```bash
export HYPERLOCALISE_API_KEY="your-api-key"
export HYPERLOCALISE_PROJECT_ID="your-project-id"
hl sync push --dry-run
hl sync push
```

Use `--dry-run` ao alterar mapeamentos de bucket. Isso permite inspecionar o plano antes de atualizar o projeto remoto.

## Etapa 5: revisar as strings do produto e as notas de versão em conjunto

Quando a sincronização da fonte for concluída, revise o novo conteúdo no Hyperlocalise. As strings da interface e as notas da versão permanecem em categorias separadas, mas compartilham a terminologia do projeto, as instruções e os idiomas de destino.

Neste exemplo, um revisor deve verificar mais do que a precisão literal :

| Conteúdo         | Pergunta de revisão                                      |
| --------------- | -------------------------------------------------------- |
| `filters.save`  | Isso está claramente descrito como uma ação, e não como um estado salvo?    |
| `filters.saved` | O termo corresponde ao texto de navegação e configurações?        |
| Descrição     | Cabe na interface e mantém a terminologia de “workspace”? |
| Título da versão   | Usa o mesmo nome do recurso do produto?        |
| Tópicos da versão | Os comandos, nomes dos menus e resultados para o usuário estão consistentes?  |

Anexe o contexto do produto ou capturas de tela quando uma frase curta for ambígua. Um tradutor que vê apenas “Salvar filtro” não tem como saber se é o rótulo de um botão, uma notificação ou o título de uma página. É nesse ponto que a plataforma complementa a CLI: o Git move arquivos, enquanto o Hyperlocalise reúne o conhecimento necessário para tomar uma decisão linguística acertada.

Resolva os comentários de revisão e aprove as traduções de acordo com o fluxo de trabalho do seu projeto antes de trazê-las de volta. Trate a aprovação como um critério de liberação, não como uma etapa administrativa.

## Etapa 6: importe as traduções revisadas para o GitHub

Adicione um terceiro job a `localise.yml`:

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

Execute este job na guia **Actions** após a revisão. `hl sync pull` grava o conteúdo de destino nos caminhos em `i18n.yml`, produzindo arquivos como:

```text
locales/fr-FR.json
locales/de-DE.json
release-notes/fr-FR/v1.8.0.md
release-notes/de-DE/v1.8.0.md
```

O fluxo de trabalho abre uma pull request em vez de fazer commit diretamente em `main`. Isso preserva a proteção de branch, dá aos engenheiros a oportunidade de executar o aplicativo com cada localidade e registra as traduções exatas incluídas na versão.

Para produção, fixe as ações de terceiros em SHAs de commit completos, de acordo com sua política de dependências. Tags principais mutáveis mantêm este tutorial legível, mas referências imutáveis reduzem o risco na cadeia de suprimentos.

## Etapa 7: teste a pull request traduzida

A verificação automatizada será executada novamente porque o pull request de tradução altera `locales/**` e `release-notes/**`. Adicione também os testes do seu aplicativo às verificações obrigatórias.

No mínimo, verifique:

- todos os catálogos de destino contêm as novas chaves ;
- os placeholders e os argumentos ICU correspondem aos do texto de origem;
- os botões traduzidos cabem nos tamanhos de viewport compatíveis;
- Títulos, listas, links e trechos de código em Markdown continuam sendo exibidos corretamente ;
- o produto e as notas da versão usam o mesmo nome do recurso; e
- As strings de origem não vazaram para os arquivos de destino.

O revisor também deve abrir o produto renderizado. A revisão no nível do arquivo detecta erros de terminologia, mas não revela um botão cortado nem uma quebra de linha que oculta informações importantes.

Mescle a pull request de tradução somente quando essas verificações forem aprovadas. O Git agora contém o estado de idioma aprovado para esta versão.

## Etapa 8: publique as notas de versão multilíngues

O GitHub Releases tem um único corpo de versão, então reúna cada localidade em um único documento Markdown. Adicione `.github/workflows/release.yml`:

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

Crie a tag somente depois que as pull requests de funcionalidade e tradução forem mescladas:

```bash
git switch main
git pull --ff-only
git tag v1.8.0
git push origin v1.8.0
```

O job de lançamento falha se as notas de qualquer localidade estiverem ausentes ou vazias. Isso é intencional. Um fallback silencioso classificaria uma versão incompleta como multilíngue; a falha do job informa à equipe exatamente qual arquivo precisa voltar para revisão.

A mesma tag pode acionar seus jobs de build e implantação. Faça o job de release depender desses jobs se os binários precisarem existir antes de o anúncio ser publicado.

## Como funciona o fluxo completo

O fluxo de trabalho de localização do GitHub concluído tem uma direção clara:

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

Cada transição tem uma responsabilidade. Os pull requests revisam as alterações no repositório. O Hyperlocalise revisa as decisões linguísticas. As tags publicam um estado imutável e já revisado.

## Modos comuns de falha

### A verificação do PR aponta traduções não relacionadas.

Confirme que a ação é executada em um evento `pull_request` e define `github-diff: true`. A ação precisa de `pull-requests: read` para buscar o patch. A verificação limitada ao diff se aplica a arquivos de tradução estruturados compatíveis; mantenha as verificações do projeto inteiro em um job agendado separado se também quiser ter visibilidade do backlog.

### O push da origem não consegue autenticar.

Verifique se `HYPERLOCALISE_API_KEY` e `HYPERLOCALISE_PROJECT_ID` existem no ambiente do GitHub selecionado. Os segredos do ambiente não ficam disponíveis a menos que o job declare esse ambiente, e ambientes protegidos podem aguardar aprovação.

### Baixar traduções não gera um diff no Git

Primeiro, confirme que o trabalho de tradução foi concluído no mesmo projeto chamado `HYPERLOCALISE_PROJECT_ID`. Em seguida, verifique os caminhos de destino em `i18n.yml`. Execute `hl sync pull --dry-run` localmente para inspecionar o download planejado sem sobrescrever arquivos.

### Não foi possível encontrar as notas da versão.

A tag e o nome do arquivo Markdown devem corresponder exatamente. A tag `v1.8.0` espera `release-notes/<locale>/v1.8.0.md`. Mantenha o `v` em ambos os lugares ou altere a construção do caminho do fluxo de trabalho em uma única atualização deliberada da convenção.

### As traduções chegam após o lançamento do produto.

Não transforme a sincronização das traduções em uma tarefa pós-lançamento sem acompanhamento. Exija a solicitação de pull request de tradução antes de criar a tag ou inclua a localização como uma verificação explícita da versão candidata no fluxo de implantação.

## Checklist de lançamento

Antes de marcar uma versão multilíngue, confirme que :

- [ ] strings de origem e notas de versão em inglês mescladas;
- [ ] a verificação de localização do pull request foi aprovada;
- [ ] `hl sync push` concluído após a mesclagem;
- [ ] Os idiomas de destino foram revisados e aprovados no Hyperlocalise;
- [ ] `hl sync pull` abriu um pull request de tradução;
- [ ] verificações automatizadas, linguísticas e visuais aprovadas;
- [ ] a pull request de tradução foi mesclada; e
- [ ] cada localidade das notas de versão tem um arquivo não vazio correspondente à tag.

## Mantenha a localização integrada ao processo de lançamento

A parte mais importante da localização do GitHub não é o YAML. É a sequência de repasses com responsabilidades bem definidas.

A CLI `hyperlocalise` conecta os arquivos do repositório à plataforma. A ação do GitHub fornece feedback rápido sobre as strings alteradas. O Hyperlocalise oferece aos revisores de idiomas o contexto e o fluxo de aprovação que o Git, sozinho, não pode fornecer. A tag final publica exatamente o que a equipe revisou.

Isso transforma a localização de uma tarefa pós-desenvolvimento em parte do próprio lançamento.

[Conheça o Hyperlocalise para localização de produtos e conecte seus repositórios, fluxos de revisão e lançamentos multilíngues.](/use-cases/product-localisation)
