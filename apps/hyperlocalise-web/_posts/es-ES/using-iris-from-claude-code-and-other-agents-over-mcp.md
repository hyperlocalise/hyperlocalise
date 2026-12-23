---
title: "Usar Iris desde Claude Code, Cursor y otros agentes a través de MCP"
date: 2026-11-24T00:00:00.000Z
excerpt: Iris pone a su disposición todo su conjunto de herramientas de localización creativa a través de MCP. Conecte Claude Code, Cursor, Codex u otro agente y pídale que localice imágenes, subtitule y doble vídeos, y compruebe cada mercado con su glosario mientras observa cómo se desarrolla el trabajo en la aplicación.
category: Ingeniería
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

Los agentes de programación se han vuelto muy buenos en la localización de productos. Extraen cadenas, configuran `react-intl`, abren solicitudes de cambios y comprueban los plurales. Hemos escrito sobre ese flujo de trabajo para [GitHub](/blog/github-localisation-workflow-from-pull-request-to-multilingual-release) y para [React Intl e ICU](/blog/react-intl-icu-localisation-workflow-extract-sync-and-review).

Luego, el lanzamiento necesita un vídeo, varios banners para redes sociales y una demo del producto en seis idiomas, y el agente no puede ayudar. Las herramientas creativas están diseñadas para que una persona vaya haciendo clic en una línea de tiempo o un lienzo. No hay nada que el agente pueda usar.

**[Iris](/iris)** funciona de otra manera. Todas las funciones de la aplicación también están disponibles como herramientas MCP. Conecte su agente una sola vez y podrá abrir piezas creativas, leer el texto de una imagen, adaptarlo a cada mercado, subtitular y doblar un vídeo, revisar diseños y consultar su glosario y su memoria de traducción. El trabajo se realiza en la aplicación Iris de su Mac, así que podrá supervisarlo e intervenir en cualquier momento.

Esta publicación explica en qué consiste, cómo conectarse y cómo asignar a un agente una tarea creativa de localización que pueda completar de verdad.

## Por qué el acceso a MCP es importante para el trabajo creativo

La mayoría de las herramientas creativas ofrecen un botón de exportación y algunas ofrecen una API para una tarea concreta, como «traducir este archivo de subtítulos». Ninguna de estas opciones permite que un agente ejecute todo el flujo de trabajo.

Localizar una pieza creativa es una cadena de decisiones : leer el texto, consultar los términos aprobados, traducir, redibujar o reajustar los tiempos, revisar cada mercado, corregir lo que haya fallado y pedir a una persona que lo apruebe. Un agente solo puede hacerse cargo de toda esa cadena si tiene acceso a cada eslabón.

Iris pone todo esto a disposición. El servidor muestra todas sus herramientas a cualquier agente conectado, con las entradas y salidas de cada una descritas mediante JSON Schema. También incluye las mismas páginas de habilidades que utiliza el asistente integrado de Iris, sobre localización, edición de vídeo, gráficos animados y terminología, para que el agente aprenda el flujo de trabajo adecuado antes de empezar, en lugar de tener que adivinar.

Eso significa que puedes delegar un objetivo («localiza esta campaña para Francia, Alemania y Japón») en lugar de enumerar cada paso.

## Lo que puede hacer un agente a través de Iris

| Área | Qué puede hacer el agente |
| --- | --- |
| **Imágenes** | Lee el texto integrado en un banner o anuncio para redes sociales, tradúcelo y vuelve a crear el diseño con el texto aprobado para cada mercado |
| **Vídeo** | Reconstruye el texto en pantalla de un vídeo terminado, tradúcelo y genera subtítulos sincronizados como los originales |
| **Voz** | Dobla el habla con las voces originales de los hablantes, genera nuevas locuciones para cada mercado y sincroniza el movimiento de los labios |
| **Terminología** | Consulta los términos del glosario, las traducciones aprobadas y no permitidas, y la memoria de traducción para cualquier texto |
| **Directrices** | Contrasta el texto con los documentos de marca y cumplimiento que has subido, e incluye conclusiones con referencias a las fuentes |
| **Calidad** | Comprueba cada mercado para detectar texto desbordado, subtítulos que se salgan de la pantalla y caracteres que falten, y previsualiza los fotogramas con más texto |
| **Espacio de trabajo** | Leer proyectos de localización, tareas, informes de control de calidad y automatizaciones en tu espacio de trabajo de Hyperlocalise |

El agente utiliza los mismos glosarios y la misma memoria de traducción que el resto de usuarios de tu espacio de trabajo. Cuando localiza un banner, se aplican los términos aprobados y se bloquean los términos prohibidos, igual que ocurriría si una persona utilizara la aplicación.

## Conecte su agente

Iris ejecuta su servidor MCP localmente mientras la aplicación está abierta. Solo se puede acceder a él desde su propio equipo, en una dirección fija :

```text
http://127.0.0.1:4747/mcp
```

### La forma rápida

En Iris, abre **Conectar agentes mediante MCP**. Iris detecta los agentes instalados en tu Mac y añade el servidor a la configuración de cada uno al pulsar **Conectar**. Es compatible con Claude Code, Claude Desktop, Cursor, VS Code (Copilot), GitHub Copilot CLI, Codex, Gemini CLI, Windsurf, Cline, Roo Code, Amp, OpenCode y varios más.

### A mano

Si prefieres añadirlo por tu cuenta, registra un servidor MCP HTTP llamado `hyperlocalise-iris`. Para Claude Code:

```bash
claude mcp add --scope user -t http hyperlocalise-iris http://127.0.0.1:4747/mcp
```

Para Cursor, añádelo a `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "hyperlocalise-iris": {
      "url": "http://127.0.0.1:4747/mcp"
    }
  }
}
```

Los clientes que solo pueden iniciar servidores locales de línea de comandos pueden acceder a la URL a través de un puente genérico como `mcp-remote`.

### Comprueba la conexión

Con Iris abierto, pregunta a tu agente:

```text
What screen do I have open in Hyperlocalise? Don't change anything.
```

Debe describir lo que aparece en pantalla en la aplicación. Si faltan las herramientas, asegúrese de que Iris esté en ejecución. El servidor solo existe mientras la aplicación está abierta.

> **El servidor MCP de Iris es diferente del [servidor MCP alojado de Hyperlocalise](/use-cases/localisation-for-ai-coding-agents).** El servidor alojado en `www.hyperlocalise.com/mcp` proporciona a los agentes tus proyectos, archivos de origen y claves de traducción desde cualquier lugar. El servidor local de Iris añade contenido creativo (imágenes, vídeo y voz) en tu Mac. Muchos equipos conectan ambos.

## Asigna al agente una tarea que pueda completar.

Los agentes trabajan mejor cuando tienen un objetivo claro, un alcance definido y un punto en el que una persona revisa el resultado. Algunos ejemplos de instrucciones que funcionan bien:

**Localiza un banner**

```text
Open the summer-sale banner in Iris and localise it for fr-FR, de-DE and ja-JP.
Use our glossary and keep "Pro plan" in English. Check each market for overflow and
show me the results side by side. Don't export.
```

**Subtitula un vídeo de producto**

```text
Subtitle the onboarding video for es-MX and pt-BR. Split cues at natural pauses,
keep product names together, and flag any cue that overflows the caption area.
```

**Revisa el texto antes de publicarlo**

```text
Look up the glossary terms in this ad copy for de-DE, then check the German
translation against our brand guidelines. List anything that breaks a rule,
with the guideline it breaks.
```

**Convierte una versión en recursos de lanzamiento**

```text
Read the release notes in this PR, write a 15-second launch video script, and build it
in Iris. Then localise the on-screen copy for our five launch markets and show me
a preview of each.
```

Ahí es donde esto se pone interesante. El mismo agente que lanzó la funcionalidad puede crear los materiales de lanzamiento para todos los mercados con la misma terminología que usa el producto.

## Mantenga a alguien al tanto.

Iris está diseñado para que el agente haga el trabajo y una persona lo apruebe.

- **El trabajo es visible.** El agente trabaja en la app Iris de su Mac, así que puede ver cómo cambian las creatividades a medida que avanza e intervenir en cualquier momento.
- **Vistas previas antes de exportar.** Se guía a los agentes para que muestren fotogramas de vista previa y esperen a que solicite la exportación final.
- **Los cambios en el glosario requieren acuerdo.** Se indica a los agentes que confirmen con usted cualquier nuevo término del glosario antes de añadirlo, en lugar de modificar su base terminológica sin avisar.
- **Las aprobaciones enseñan al espacio de trabajo.** Cuando aprueba un mercado, el texto aprobado se guarda en la memoria del espacio de trabajo, para que la próxima ejecución del agente parta de él.

Ese es el mismo principio que subyace a todos los flujos de trabajo de Hyperlocalise, que abordamos en [¿Debería crear su propio agente de localización?](/blog/should-you-build-your-own-localisation-agent): la parte difícil no es generar resultados, sino mantener el contexto, proteger la calidad y aprender de los comentarios de las personas.

## Empezar

1. **[Descargue Iris](/iris)** para Mac. Es gratis; la generación utiliza el crédito de IA incluido en los planes de pago desde 20 $ al mes.
2. Abra **Conectar agentes mediante MCP** y conecte los agentes que utiliza.
3. Pida a su agente que localice uno de los recursos que publicará este mes.

¿Acabas de descubrir Iris? Empieza por la [publicación de lanzamiento](/blog/introducing-iris-ai-localisation-engine-for-multilingual-assets) o lee [Cómo localizar anuncios con imágenes y creatividades para redes sociales en cada mercado](/blog/how-to-localise-image-ads-and-social-creatives-for-every-market) para conocer el flujo de trabajo que seguirá tu agente. Los casos de uso de [agentes de programación con IA](/use-cases/localisation-for-ai-coding-agents) y [localización de vídeo](/use-cases/video-localisation) muestran dónde encaja esto.
