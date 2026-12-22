---
title: "Usando o Iris com Claude Code, Cursor e outros agentes via MCP"
date: 2026-11-24T00:00:00.000Z
excerpt: A Iris disponibiliza todo o seu conjunto de ferramentas de localização criativa por meio do MCP. Conecte o Claude Code, o Cursor, o Codex ou outro agente e peça para localizar imagens, legendar e dublar vídeos e verificar cada mercado com base no seu glossário, enquanto acompanha o trabalho acontecendo no app.
category: Engenharia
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

Os agentes de programação se tornaram muito bons em localização de produtos. Eles extraem strings, integram `react-intl`, abrem pull requests e verificam plurais. Já escrevemos sobre esse fluxo de trabalho para [GitHub](/blog/github-localisation-workflow-from-pull-request-to-multilingual-release) e para [React Intl e ICU](/blog/react-intl-icu-localisation-workflow-extract-sync-and-review).

Então, o lançamento precisa de um vídeo de lançamento, um conjunto de banners para redes sociais e uma demonstração do produto em seis idiomas, e o agente não consegue ajudar. As ferramentas criativas são feitas para uma pessoa clicar em uma linha do tempo ou em uma tela. Não há nada que um agente possa acionar.

**[Iris](/iris)** funciona de um jeito diferente. Cada recurso do app também é uma ferramenta MCP. Conecte seu agente uma vez e ele poderá abrir peças criativas, ler o texto de uma imagem, localizá-lo para cada mercado, legendar e dublar um vídeo, verificar layouts e consultar seu glossário e sua memória de tradução. O trabalho acontece no app Iris no seu Mac, para que você possa acompanhar e intervir a qualquer momento.

Esta publicação aborda como isso funciona, como se conectar e como dar a um agente uma tarefa criativa de localização que ele realmente consiga concluir.

## Por que o acesso ao MCP é importante para o trabalho criativo

A maioria das ferramentas criativas oferece um botão de exportação, e algumas oferecem uma API para uma tarefa específica, como “traduzir este arquivo de legendas”. Nenhuma das duas permite que um agente execute todo o fluxo de trabalho.

Localizar uma peça criativa envolve uma série de decisões: ler o texto, consultar os termos aprovados, traduzir, redesenhar ou ajustar o tempo, verificar cada mercado, corrigir o que não funcionou e pedir a aprovação de alguém. Um agente só pode assumir essa cadeia se tiver acesso a cada etapa.

Iris disponibiliza tudo isso. O servidor lista todo o seu conjunto de ferramentas para qualquer agente conectado, com as entradas e saídas de cada ferramenta descritas como JSON Schema. Ele também inclui as mesmas páginas de habilidades que o assistente integrado do Iris usa, abrangendo localização, edição de vídeo, motion graphics e terminologia, para que o agente aprenda o fluxo de trabalho correto antes de começar, em vez de ter que adivinhar.

Isso significa que você pode delegar um resultado (“localize esta campanha para a França, a Alemanha e o Japão”) em vez de listar cada etapa.

## O que um agente pode fazer por meio do Iris

| Área | O que o agente pode fazer |
| --- | --- |
| **Imagens** | Leia o texto incorporado em um banner ou anúncio para redes sociais, traduza-o e redesenhe o texto aprovado para cada mercado |
| **Vídeo** | Recrie o texto na tela de um vídeo finalizado, traduza-o e gere legendas sincronizadas como no original |
| **Voz** | Duble as falas com as próprias vozes dos apresentadores, gere novas dublagens para cada mercado e sincronize o movimento dos lábios |
| **Terminologia** | Consulte o glossário, as traduções aprovadas e proibidas e a memória de tradução para qualquer texto |
| **Diretrizes** | Confira o texto com base nos documentos de marca e conformidade enviados, com apontamentos que citam a fonte |
| **Qualidade** | Verifique se há texto transbordando, legendas que ultrapassam os limites da tela e caracteres ausentes em cada mercado, e visualize os quadros com mais texto |
| **Espaço de trabalho** | Leia projetos de localização, tarefas, relatórios de QA e automações no seu espaço de trabalho do Hyperlocalise |

O agente usa os mesmos glossários e a mesma memória de tradução que todas as outras pessoas no seu espaço de trabalho. Ao localizar um banner, ele aplica os termos aprovados e bloqueia os termos proibidos, assim como faria uma pessoa usando o aplicativo.

## Conecte seu agente

O Iris executa seu servidor MCP localmente enquanto o app está aberto. Ele só pode ser acessado pela sua própria máquina, em um endereço fixo:

```text
http://127.0.0.1:4747/mcp
```

### O jeito rápido

No Iris, abra **Conectar agentes via MCP**. O Iris detecta os agentes instalados no seu Mac e adiciona o servidor ao arquivo de configuração de cada um usando **Conectar**. Ele é compatível com Claude Code, Claude Desktop, Cursor, VS Code (Copilot), GitHub Copilot CLI, Codex, Gemini CLI, Windsurf, Cline, Roo Code, Amp, OpenCode e vários outros.

### Manualmente

Se preferir adicionar por conta própria, registre um servidor MCP HTTP chamado `hyperlocalise-iris`. Para o Claude Code:

```bash
claude mcp add --scope user -t http hyperlocalise-iris http://127.0.0.1:4747/mcp
```

Para o Cursor, adicione isso a `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "hyperlocalise-iris": {
      "url": "http://127.0.0.1:4747/mcp"
    }
  }
}
```

Clientes que só conseguem iniciar servidores locais pela linha de comando podem acessar a URL por meio de uma ponte genérica, como `mcp-remote`.

### Verifique a conexão

Com o Iris aberto, pergunte ao seu agente:

```text
What screen do I have open in Hyperlocalise? Don't change anything.
```

Deve descrever o que está na tela do aplicativo. Se as ferramentas estiverem faltando, certifique-se de que o Iris esteja em execução. O servidor só existe enquanto o aplicativo está aberto.

> **O servidor MCP da Iris é diferente do servidor MCP da [Hyperlocalise MCP server](/use-cases/localisation-for-ai-coding-agents) hospedado.** O servidor hospedado em `www.hyperlocalise.com/mcp` dá aos agentes acesso aos seus projetos, arquivos de origem e chaves de tradução de qualquer lugar. O servidor local da Iris adiciona recursos criativos (imagens, vídeos e voz) ao seu Mac. Muitas equipes conectam os dois.

## Dê ao agente uma tarefa que ele possa concluir.

Os agentes fazem seu melhor trabalho quando têm um resultado claro, um escopo definido e um ponto em que uma pessoa verifica o resultado. Alguns prompts que funcionam bem:

**Localize um banner**

```text
Open the summer-sale banner in Iris and localise it for fr-FR, de-DE and ja-JP.
Use our glossary and keep "Pro plan" in English. Check each market for overflow and
show me the results side by side. Don't export.
```

**Legende um vídeo de produto**

```text
Subtitle the onboarding video for es-MX and pt-BR. Split cues at natural pauses,
keep product names together, and flag any cue that overflows the caption area.
```

**Revise o texto antes de publicar**

```text
Look up the glossary terms in this ad copy for de-DE, then check the German
translation against our brand guidelines. List anything that breaks a rule,
with the guideline it breaks.
```

**Transforme uma versão em materiais de lançamento**

```text
Read the release notes in this PR, write a 15-second launch video script, and build it
in Iris. Then localise the on-screen copy for our five launch markets and show me
a preview of each.
```

É aí que as coisas ficam interessantes. O mesmo agente que lançou o recurso pode produzir os materiais de lançamento para todos os mercados, usando a mesma terminologia do produto.

## Mantenha uma pessoa envolvida

O Iris foi desenvolvido para que o agente faça o trabalho e uma pessoa o aprove.

- **O trabalho fica visível.** O agente trabalha no app Iris no seu Mac, então você pode ver as criações mudarem conforme ele avança e intervir a qualquer momento.
- **Pré-visualizações antes das exportações.** Os agentes são orientados a mostrar quadros de pré-visualização e deixar a exportação final para quando você solicitar.
- **As alterações no glossário precisam ser acordadas.** Os agentes são orientados a confirmar com você um novo termo do glossário antes de adicioná-lo, em vez de alterar silenciosamente sua base terminológica.
- **As aprovações ensinam o espaço de trabalho.** Quando você aprova um mercado, o texto aprovado é salvo na memória do espaço de trabalho, para que a próxima execução do agente comece a partir dele.

Esse é o mesmo princípio por trás de todos os fluxos de trabalho da Hyperlocalise, que abordamos em [Você deveria criar seu próprio agente de localização?](/blog/should-you-build-your-own-localisation-agent): a parte difícil não é gerar resultados, mas manter o contexto, proteger a qualidade e aprender com o feedback humano.

## Comece

1. **[Baixe o Iris](/iris)** para Mac. É grátis; a geração usa créditos de IA incluídos nos planos pagos a partir de US$ 20 por mês.
2. Abra **Conectar agentes via MCP** e conecte os agentes que você usa.
3. Peça ao seu agente para localizar um recurso que você vai lançar este mês.

Está começando a usar o Iris? Comece pelo [post de lançamento](/blog/introducing-iris-ai-localisation-engine-for-multilingual-assets) ou leia [Como localizar anúncios com imagens e criativos para redes sociais para cada mercado](/blog/how-to-localise-image-ads-and-social-creatives-for-every-market) para conhecer o fluxo de trabalho que seu agente seguirá. Os casos de uso de [agentes de programação com IA](/use-cases/localisation-for-ai-coding-agents) e [localização de vídeos](/use-cases/video-localisation) mostram onde isso se encaixa.
