---
title: O que é uma auditoria de localização de sites?
date: 2026-08-13T00:00:00.000Z
excerpt: Traduzir um site é só o começo. Uma auditoria de localização avalia a implementação técnica, a qualidade do idioma, o contexto do produto e a experiência visual — e mostra o que corrigir primeiro.
category: Produto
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

Traduzir um site é apenas o começo da localização.

Um site pode ter páginas traduzidas e ainda assim oferecer uma experiência ruim para usuários internacionais. A ausência da tag `hreflang` pode prejudicar a descoberta do site. Uma chamada para ação não traduzida pode confundir os visitantes. Uma tradução tecnicamente correta ainda pode usar o termo errado para o produto. Uma string mais longa em alemão pode quebrar um botão em dispositivos móveis.

A pergunta que uma auditoria de localização responde não é “quantas strings foram traduzidas?” É:

> **Seu site parece ter sido feito pensando nos usuários desta região?**

A auditoria de localização da Hyperlocalise avalia um site em quatro dimensões — técnica, linguística, contextual e visual — e apresenta uma única pontuação de localização de 0 a 100, além dos problemas que devem ser corrigidos primeiro.

## O que uma auditoria de localização abrange

Uma auditoria de localização não é um verificador de traduções, nem uma auditoria genérica de site.

As ferramentas de desempenho, acessibilidade e SEO analisam a implementação. A garantia de qualidade da tradução analisa a precisão, a gramática e a fluência. Nenhuma delas oferece uma visão completa de um site multilíngue.

Uma auditoria de localização combina as duas perspectivas:

| Auditoria        | Peso   | O que ela responde                                    |
| ---------------- | -----: | ----------------------------------------------------- |
| Auditoria técnica |    25% | A localização foi implementada corretamente?                |
| Auditoria linguística |    25% | As traduções são precisas, naturais e consistentes?   |
| Auditoria contextual |    25% | A localização faz sentido no contexto do seu produto? |
| Auditoria visual     |    25% | A interface localizada parece e funciona corretamente?      |

Você recebe uma pontuação geral, uma pontuação para cada área e recomendações práticas, com gravidade, evidências e nível de confiança.

## Como interpretar a pontuação

A pontuação geral é um indicador de saúde, não substitui as constatações detalhadas. Sempre analise primeiro os problemas mais graves.

| Pontuação | Avaliação | O que significa |
| ------ | ----------------- | -------------------------------------------------------------------- |
| 90–100 | Excelente         | A experiência localizada está em ótimo estado                         |
| 75–89  | Bom               | O site está, em geral, bem localizado, com alguns pontos a melhorar |
| 50–74  | Precisa melhorar | Os usuários podem encontrar problemas de localização perceptíveis                 |
| 25–49  | Ruim              | Lacunas significativas na localização estão afetando a experiência           |
| 0–24   | Crítica           | A experiência localizada apresenta problemas graves que devem ser resolvidos |

Um site pode ter uma boa pontuação geral e ainda assim apresentar um problema crítico no checkout, no roteamento ou em uma página com alto tráfego. A pontuação indica onde procurar. Os problemas identificados mostram o que corrigir.

## Auditoria técnica : a localização foi implementada corretamente ?

A Auditoria técnica verifica a infraestrutura por trás de um site multilíngue: facilidade de descoberta, roteamento, formatação, acessibilidade e se usuários e mecanismos de busca conseguem acessar o idioma e a região corretos.

### Detecção de localidade e roteamento

Pages should declare their language and locale correctly, for example `<html lang="fr-FR">`. The audit looks for missing language declarations, incorrect language or region codes, locale/content mismatches, and inconsistent identifiers.

Também verifica se as páginas localizadas usam uma estrutura de URL consistente:

```text
/en/pricing
/fr/pricing
/de/pricing
```

Falhas comuns incluem rotas localizadas ausentes, URLs de idioma quebradas, redirecionamentos incorretos, retorno inesperado ao idioma padrão e problemas para manter o idioma selecionado.

### Seletor de idioma e `hreflang`

Os visitantes devem poder alterar o idioma sem perder a página que estão visualizando. Ao mudar de `/fr/pricing`, devem ir para `/de/pricing`, não para a página inicial em alemão.

A auditoria também verifica as relações entre as versões localizadas de uma página: ausência de `hreflang`, códigos de idioma ou região incorretos, URLs inválidas, referências recíprocas ou autorreferências ausentes, `x-default` incorreto e conflitos com URLs canônicas.

Páginas localizadas geralmente devem ter a si mesmas como URL canônica. Uma página de preços em francês cuja URL canônica aponta para a versão em inglês é um erro comum de SEO:

```text
/fr/pricing
canonical → /en/pricing
```

### Metadados, sitemaps e dados estruturados

Os metadados importantes da página devem ser localizados: títulos, meta descrições, títulos e descrições do Open Graph, `og:locale` e metadados de compartilhamento social.

A auditoria também verifica se as URLs localizadas aparecem no sitemap e são resolvidas corretamente e, quando aplicável, se dados estruturados como Product, WebPage, Breadcrumbs, FAQ, Organization, Article e LocalBusiness estão localizados.

### Formatação internacional e acessibilidade

Os valores específicos de cada localidade devem seguir o padrão da localidade:

```text
US:  $1,234.56
DE:  1.234,56 €
FR:  1 234,56 €
```

Isso inclui datas, horários, números, moedas, unidades de medida e fusos horários.

A localização de acessibilidade abrange `lang`, `aria-label`, nomes acessíveis, rótulos de formulário, mensagens de validação e texto de imagem `alt`.

## Auditoria linguística : o idioma está correto, natural e consistente ?

A Auditoria Linguística avalia a linguagem da página. Ela vai além de verificar se o texto foi traduzido. Ela analisa se a tradução transmite o significado correto e soa natural para os usuários da localidade de destino.

### Completude e precisão

O conteúdo não traduzido é sinalizado, enquanto nomes de marcas, nomes de produtos, URLs, endereços de e-mail, código, nomes próprios e termos em inglês usados intencionalmente são tratados como exceções esperadas.

Uma página em francês que diz:

```text
Bienvenue sur notre site.

Start your free trial
```

seria sinalizado por causa da chamada para ação não traduzida.

As verificações de precisão procuram significados omitidos ou acrescentados, interpretações incorretas, números errados, ações incorretas do produto e terminologia inadequada.

### Fluência, terminologia e voz da marca

Uma tradução pode estar tecnicamente correta e ainda assim soar pouco natural. A auditoria procura identificar expressões estranhas, estrutura frasal pouco natural, problemas de gramática e ortografia, sinais de tradução automática e convenções de escrita específicas da região.

Também identifica conceitos traduzidos de forma diferente em todo o site:

```text
Workspace

Page 1 → Espace de travail
Page 2 → Workspace
Page 3 → Espace Workspace
```

Se o projeto tiver um glossário aprovado, a terminologia do glossário tem prioridade.

A voz da marca é avaliada de acordo com o tom pretendido — profissional, amigável, conciso, técnico, conversacional, premium ou descontraído —, além da gramática e do estilo específicos do locale, como uso de maiúsculas, pontuação, formalidade e concordância.

## Revisão contextual: a tradução está correta para este produto ?

O contexto é uma das partes mais fáceis de deixar passar na localização.

Uma tradução pode estar gramaticalmente perfeita e ainda assim não ser adequada ao local em que aparece. A palavra “Cancelar” pode significar fechar uma caixa de diálogo, cancelar uma assinatura, cancelar um pedido ou interromper uma operação. A tradução correta depende do contexto do produto.

A Auditoria Contextual usa o contexto da página, da interface do usuário, da terminologia e do produto para avaliar se as traduções fazem sentido nos locais em que são usadas.

### Intenção de interface do usuário, produto e CTA

A auditoria considera onde um texto aparece — botão, navegação, formulário, modal, dica, título, mensagem de erro, notificação, menu ou checkout — e avalia a linguagem em relação aos conceitos do produto na página: nomes de recursos, planos, configurações, conceitos de conta, ações do fluxo de trabalho e terminologia do produto.

As chamadas para ação merecem atenção especial. “Comece o teste grátis”, “Reserve agora”, “Salve as alterações”, “Exclua a conta” e “Faça upgrade” devem comunicar a ação pretendida no idioma de destino, não usar um equivalente genérico.

### Glossário, memória de tradução e cultura

Se houver um glossário ou uma terminologia aprovada disponível, as traduções poderão ser verificadas quanto aos termos preferenciais e proibidos, aos nomes de produtos e à terminologia da marca.

Quando há traduções aprovadas anteriormente, a auditoria pode identificar divergências em relação à memória de tradução.

A adaptação cultural considera moedas, datas, medidas, endereços, números de telefone, convenções de pagamento, exemplos locais, referências culturais e expressões idiomáticas. Nem toda diferença é um erro. Quando apropriado, os apontamentos culturais são apresentados como recomendações ou questões para análise.

O contexto do público também importa. Uma linguagem adequada para um produto de viagens voltado ao consumidor pode não funcionar para uma ferramenta empresarial para desenvolvedores, um produto financeiro ou um serviço de saúde.

## Auditoria visual: o site localizado realmente funciona?

Os idiomas alteram o tamanho, a forma e o layout do conteúdo. A Auditoria Visual avalia páginas renderizadas para encontrar problemas que não podem ser detectados apenas pelas strings de origem.

### Transbordamento, layout e expansão de texto

O inglês “Start free trial” vira o alemão “Kostenlose Testversion starten”. Se a versão em alemão não couber mais no botão, a auditoria sinaliza isso.

Outros problemas visuais incluem texto cortado ou truncado, reticências inesperadas, transbordamento da navegação e das tabelas, elementos sobrepostos, grades quebradas, conteúdo desalinhado, transbordamento de modais, quebras de linha inesperadas e espaçamento incorreto.

As páginas localizadas também podem se comportar de maneira diferente em dispositivos móveis, tablets e desktops. A auditoria pode avaliar os principais layouts nesses pontos de quebra.

### RTL, fontes e recursos localizados

Para idiomas RTL, como árabe e hebraico, a auditoria verifica a direção do texto, o espelhamento do layout, a navegação, o alinhamento, os ícones, os formulários, as barras laterais e os modais.

A tipografia deve oferecer suporte aos sistemas de escrita do idioma de destino — incluindo árabe, chinês, japonês, coreano, tailandês, vietnamita e cirílico. Glifos ausentes, fontes substitutas inesperadas, tipografia inconsistente, altura de linha incorreta e problemas de renderização são sinalizados.

Os recursos visuais específicos de cada idioma também são importantes. Uma página em francês que contém uma captura de tela de uma interface em inglês apresenta uma lacuna de localização, mesmo que todas as strings da página estejam traduzidas.

A auditoria também verifica se as mudanças de localização alteram a hierarquia visual: títulos que ficam longos demais, CTAs que quebram linha, textos importantes que perdem destaque, cards com alturas inconsistentes e navegação difícil de percorrer rapidamente.

## Como os achados são priorizados

Nem todo problema tem o mesmo impacto. Cada achado recebe um nível de gravidade para que as equipes possam corrigir primeiro o que é mais importante.

**Problemas críticos** podem prejudicar gravemente a experiência localizada: uma localidade indisponível, uma página totalmente sem tradução, a localidade errada sendo exibida, a moeda incorreta no checkout, uma falha grave no layout RTL ou uma rota localizada inacessível.

Problemas **graves** afetam a usabilidade, o SEO ou a qualidade da tradução: falta `hreflang`, CTA principal não traduzido, erro grave de tradução, navegação quebrada, texto importante cortado ou terminologia incorreta do produto.

Problemas **moderados** são perceptíveis e devem ser corrigidos: inconsistência terminológica, metadados não localizados, conteúdo secundário não traduzido, pequenos problemas de transbordamento visual ou texto alternativo não localizado.

Os apontamentos **baixos** são melhorias de qualidade: formulações um pouco artificiais, pequenas inconsistências de estilo, pequenos problemas de formatação ou melhorias opcionais nos metadados.

Os itens **Informações** são recomendações ou oportunidades que não são necessariamente erros.

As constatações baseadas em IA também incluem um nível de confiança, quando apropriado. Constatações com alto nível de confiança têm maior probabilidade de serem objetivas ou determinísticas — por exemplo, ausência de `hreflang`. Constatações com menor nível de confiança, como um possível problema de adaptação cultural, devem ser tratadas como recomendações para análise, e não como erros definitivos.

## Como funciona a auditoria

A auditoria começa com uma URL de site, identifica os idiomas disponíveis, rastreia as páginas localizadas, extrai conteúdo e metadados, renderiza as páginas e, em seguida, executa os quatro mecanismos de análise antes de calcular as pontuações e gerar um relatório.

A detecção de localidades usa sinais como a estrutura da URL, `hreflang`, mapas do site, seletores de idioma, metadados HTML e domínios ou subdomínios.

A renderização da página real é importante. Problemas visuais causados pelo conteúdo traduzido muitas vezes não aparecem no código-fonte HTML. O relatório inclui a Pontuação geral de localização, as pontuações dos quatro módulos, problemas agrupados por gravidade, páginas afetadas, evidências, nível de confiança e ações recomendadas.

## Das descobertas à qualidade contínua

Uma auditoria não deve se limitar a dizer o que está errado.

Quando o Hyperlocalise identifica um problema, essa constatação pode se tornar o ponto de partida para corrigi-lo: o conteúdo não traduzido pode ser traduzido, as inconsistências terminológicas podem ser revisadas com base nos termos aprovados, as violações do glossário podem ser corrigidas, os metadados ausentes podem ser localizados e os problemas de texto que ultrapassa os limites visuais podem ser resolvidos no texto ou no layout.

Isso cria um fluxo de trabalho contínuo: auditar, encontrar problemas, corrigi-los, auditar novamente, monitorar e detectar regressões.

A localização não é um projeto pontual. Cada novo recurso, página, lançamento ou tradução pode introduzir novos problemas — novos textos em inglês, traduções ausentes, violações do glossário, `hreflang`, metadados incorretos, conteúdo excedendo os limites visuais ou regressões no roteamento.

Para equipes que lançam continuamente, o objetivo é passar de uma auditoria pontual de localização para o monitoramento contínuo da qualidade da localização.

Essa é a mesma mudança que descrevemos em [O que é inteligência de tradução?](/blog/what-is-translation-intelligence): o resultado da tradução não é mais o gargalo. O que importa agora é o julgamento, o contexto e a detecção de regressões.

## Perguntas frequentes

### Isto é um verificador de tradução ?

Não exatamente. Um verificador de tradução se concentra principalmente na qualidade do idioma. A Auditoria de Localização da Hyperlocalise avalia todo o site localizado, incluindo a implementação técnica, o SEO, o contexto do produto e a interface visual.

### Um site traduzido recebe automaticamente uma boa pontuação?

Não. Um site pode ter o conteúdo totalmente traduzido e ainda apresentar problemas com `hreflang`, roteamento de localidade, moeda, formatação de datas, terminologia, contexto do produto, layout visual e acessibilidade. A pontuação avalia a experiência geral.

### A auditoria consegue detectar conteúdo não traduzido?

Sim. Ele analisa páginas localizadas para identificar conteúdo que parece permanecer no idioma de origem, levando em conta nomes de marcas, URLs, nomes de produtos e outros conteúdos que podem permanecer inalterados intencionalmente.

### É possível detectar traduções ruins?

A auditoria pode identificar possíveis problemas relacionados a significado, fluência, terminologia, gramática e consistência. As descobertas geradas por IA incluem informações sobre o nível de confiança para que as equipes possam distinguir as descobertas mais confiáveis dos itens que talvez precisem de revisão humana.

### Ele consegue detectar problemas visuais?

Sim. A Auditoria Visual avalia páginas localizadas renderizadas e pode identificar estouro de texto, layouts quebrados, problemas de responsividade, problemas de RTL e problemas com recursos localizados.

### Uma pontuação baixa significa que o site é inutilizável?

Não necessariamente. A pontuação é um indicador de saúde. Sempre analise os problemas individuais e a gravidade deles. Um site pode ter uma boa pontuação geral e ainda assim apresentar um problema crítico que afeta uma página importante ou uma jornada do usuário.

## Identifique problemas de localização antes que seus usuários os encontrem.

Auditorias tradicionais de sites avaliam desempenho, acessibilidade e SEO. A QA de tradução avalia precisão, gramática e fluência. Uma auditoria de localização faz quatro perguntas ao mesmo tempo:

- A localização foi implementada corretamente ?
- A tradução está correta e natural?
- É adequado para o produto, o público e a situação?
- A experiência localizada funciona de fato para os usuários?

Juntas, essas respostas oferecem um panorama mais completo da saúde da localização.

Se você está desenvolvendo produtos para mais de um mercado, vale a pena ter essa visão antes que os próprios clientes encontrem as lacunas. [Faça uma auditoria de localização gratuita](/localisation-audit) ou saiba mais sobre [localização contextual](/blog/ai-translation-is-not-enough-context-aware-localisation).
