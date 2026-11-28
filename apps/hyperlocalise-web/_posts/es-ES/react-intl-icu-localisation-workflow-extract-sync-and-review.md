---
title: "Localización de React Intl e ICU: extraer, sincronizar y revisar con Hyperlocalise"
date: 2026-09-24T00:00:00.000Z
excerpt: "Integra react-intl y la sintaxis de mensajes ICU en un flujo de trabajo nativo del repositorio: extrae catálogos con la CLI de Hyperlocalise, valida los plurales en las pull requests, revísalos en Hyperlocalise y publica el JSON traducido en producción."
category: Ingeniería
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

React Intl mantiene los textos que ve el usuario en TypeScript, pero los traductores y la integración continua necesitan un catálogo estable en disco. La sintaxis de ICU —plurales, selectores, números y fechas— debe conservarse durante ese proceso sin provocar errores en tiempo de ejecución.

Esta guía muestra cómo conectar **react-intl**, **ICU** y la **`hyperlocalise` CLI** en un único flujo de trabajo:

1. Los ingenieros escriben mensajes en `defineMessages` y `<FormattedMessage />`.
2. `hl extract` actualiza el catálogo de FormatJS en inglés desde el código fuente.
3. GitHub comprueba la solicitud de incorporación de cambios para detectar desviaciones, claves que faltan y problemas con la estructura de ICU.
4. `hl sync push` envía el catálogo a Hyperlocalise para su revisión.
5. `hl sync pull` y `hl pack` vuelven a incorporar las traducciones revisadas en `lang/*.json` para tu aplicación.

El patrón refleja cómo Hyperlocalise prueba su propia aplicación web. Para las notas de versión y el JSON que no sea de React en el mismo repositorio, combina este tutorial con el [flujo de localización de GitHub desde la solicitud de cambios hasta la publicación multilingüe](/blog/github-localisation-workflow-from-pull-request-to-multilingual-release).

## Qué construiremos

Supongamos que tienes una aplicación React con Next.js o Vite y esta estructura:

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

El inglés (`en-US`) es la configuración regional de origen. El francés y el alemán son los idiomas de destino. Los identificadores de mensaje y los valores `defaultMessage` están en archivos `*.messages.ts` (módulos de cliente) y, ocasionalmente, en descriptores en línea. El JSON extraído es lo que sincroniza Hyperlocalise; el JSON empaquetado es lo que importan muchas aplicaciones en tiempo de ejecución.

Necesitarás :

- un proyecto de Hyperlocalise con `en-US` como idioma de origen y sus configuraciones regionales de destino;
- `HYPERLOCALISE_API_KEY` y `HYPERLOCALISE_PROJECT_ID` como secretos de GitHub Actions; y
- `react-intl` (o `@formatjs/intl`) ya está instalado en la aplicación.

## Paso 1: escribe mensajes de react-intl compatibles con ICU

Mantenga el texto del producto en descriptores de mensajes, no disperso en literales de cadena. Utilice identificadores explícitos para que la extracción y la revisión sigan siendo estables cuando cambie la redacción.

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

Usa ICU dentro de `defaultMessage` cuando el texto dependa de números o enumeraciones. React Intl evalúa el mensaje completo en tiempo de ejecución; quienes traducen deben conservar las estructuras `{count, plural, ...}` y `{scope, select, ...}`, y cambiar el texto legible para las personas de cada rama.

En un componente de página, pasa los valores de ICU mediante `formatMessage` o `<FormattedMessage />`:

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

**Componentes de servidor**: no importes `*.messages.ts` desde módulos exclusivos del servidor; `defineMessages` solo está disponible en el cliente. Marca la interfaz de usuario como `"use client"` o usa objetos `{ id, defaultMessage, description }` en línea con `getIntlShape(locale).formatMessage()` en el servidor. Consulta los límites de react-intl de tu framework; el paso de extracción sigue encontrando descriptores en los archivos `.ts` y `.tsx` que analiza.

Evite `--flatten` en los mensajes ICU que tenga previsto publicar como unidades únicas de react-intl. El aplanamiento extrae las ramas plural y select para flujos de trabajo de traducción especializados; no es la opción predeterminada para los catálogos de ejecución.

## Paso 2: asigna catálogos en `i18n.yml`

Crea `i18n.yml` en la raíz del repositorio (o dentro del directorio de tu aplicación si el monorepo guarda la configuración junto a la interfaz de usuario):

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

Hyperlocalise considera el JSON de FormatJS contenido de primera clase: cada clave es un ID de mensaje y cada valor incluye `defaultMessage` y, opcionalmente, `description`. Las cadenas ICU permanecen como un único valor por ID: `run`, `check` y la sincronización no las divide en frases.

Fije la versión de la CLI en `i18n.yml` (o fije la acción de instalación) para que las máquinas locales y GitHub Actions ejecuten el mismo extractor y los mismos validadores.

## Paso 3: extrae el catálogo de origen con la CLI

Desde el directorio que contiene `i18n.yml`, actualiza el catálogo en inglés:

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

`extract` analiza `.ts` y `.tsx` en busca de descriptores en:

- `defineMessage` / `defineMessages`
- `intl.formatMessage(...)`
- `<FormattedMessage ... />`

Escribe JSON estricto de FormatJS:

```json
{
  "filters.banner.savedCount": {
    "defaultMessage": "{count, plural, =0 {No saved filters yet} one {# saved filter} other {# saved filters}}",
    "description": "Banner summary of how many filters the user saved"
  }
}
```

Si un descriptor omite `id`, la CLI genera un hash compatible con FormatJS a partir de `defaultMessage` y `description`. Los identificadores explícitos son más fáciles de revisar en las diferencias y en Hyperlocalise.

Incluya `lang/en-US.json` junto con el cambio de código. Trate la ausencia de un commit de extracción igual que trataría la ausencia de una migración: la plataforma no verá las cadenas nuevas hasta que se actualice el catálogo.

Opcional: `--prefix-id` antepone a los identificadores la ruta normalizada del archivo (`src.components.saved-filters-banner.title`). Combínalo con `hl pack --prefix-id` cuando los paquetes de ejecución esperen identificadores cortos. Los ejemplos de aquí usan identificadores lógicos estables.

## Paso 4: protege las solicitudes de incorporación de cambios con extract y `check`

Añadir `.github/workflows/localise.yml`:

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

Dos controles funcionan conjuntamente:

1. **Desfase de extracción** — si alguien modifica `defaultMessage` en el código pero se olvida de `hl extract`, el trabajo falla en `git diff`.
2. **`hyperlocalise check`** — con `github-diff: true`, valida las claves modificadas en `lang/en-US.json` y los destinos para detectar problemas como `not_localized`, `placeholder_mismatch` y **`icu_shape_mismatch`**.

Esa última comprobación es importante para ICU: una cadena en francés que omita `{count, plural, ...}` o altere el orden de las ramas puede parecer correcta a alguien que eche un vistazo rápido al JSON, pero fallará en tiempo de ejecución. Detectar cambios en la estructura en CI cuesta menos que detectarlos en producción.

Ejecuta las mismas comprobaciones localmente antes de hacer push:

```bash
hl extract src --out-file lang/en-US.json --ignore "**/*.test.ts" --ignore "**/*.test.tsx"
git diff --exit-code -- lang/en-US.json
hl check --bucket ui
```

## Paso 5: sube el catálogo extraído después de la fusión

Añade un trabajo de push al mismo flujo de trabajo:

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

Tras la fusión, `hl sync push` carga `lang/en-US.json` en el proyecto de Hyperlocalise vinculado. Volver a ejecutar extract en `main` evita una condición de carrera en la que se fusiona código sin un catálogo correspondiente en Git.

Utiliza `hl sync push --dry-run` cuando cambies las rutas de los buckets o las listas de configuraciones regionales.

## Paso 6: revisar los mensajes ICU en Hyperlocalise

Los traductores deberían ver el mensaje ICU completo, no fragmentos aislados en inglés. Durante la revisión, plantea preguntas específicas de cada configuración regional que ICU oculta en una sola cadena:

| Mensaje                    | Pregunta de revisión                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `filters.banner.savedCount` | ¿Se leen con naturalidad las ramas `=0`, `one` y `other`? ¿Se expande correctamente `#` según las reglas de plural de cada configuración regional? |
| `filters.banner.scope`      | ¿Cubre `select` todos los valores de `scope` que envía la aplicación? ¿Es `other` una alternativa segura?                             |
| Etiquetas breves            | ¿Siguen cabiendo las cadenas traducidas en los botones tras expandir los plurales ?                         |

Adjunta capturas de pantalla cuando aparezca una rama plural en un diseño con restricciones de espacio. Hyperlocalise mantiene el glosario y las instrucciones del proyecto junto al segmento. La CLI solo mueve archivos.

Apruebe las traducciones en la plataforma antes de volver a incorporarlas. La aprobación es el control lingüístico ; Git registra lo que realmente se publica.

## Paso 7: descarga las traducciones y empaquétalas para el entorno de ejecución

Añade un trabajo manual para descargar traducciones:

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

`sync pull` escribe `lang/fr-FR.json` y `lang/de-DE.json` con el formato de FormatJS (ids, `defaultMessage` y, a veces, `description`). `hl pack` elimina `description` y otros metadatos, pero conserva ICU en cada `defaultMessage`, listo para los empaquetadores que importan JSON por idioma.

Ejemplo de entrada francesa empaquetada:

```json
{
  "filters.banner.savedCount": {
    "defaultMessage": "{count, plural, =0 {Aucun filtre enregistré} one {# filtre enregistré} other {# filtres enregistrés}}"
  }
}
```

Abra la solicitud de incorporación de cambios de traducción en la aplicación, cambie de idioma y pruebe `count = 0`, `count = 1` y `count = 5`. Las regresiones de ICU suelen aparecer solo con reglas de pluralización distintas de las del inglés.

## Paso 8: carga los catálogos en la aplicación

Importa los archivos de configuración regional empaquetados y asígnalos a `IntlProvider` o `createIntl`:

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

Algunos equipos mantienen los valores predeterminados en inglés solo en el código fuente y cargan JSON únicamente para los idiomas de destino; ambos patrones funcionan si `defaultMessage` en el código y `lang/en-US.json` se mantienen sincronizados mediante extract.

## Cómo se comporta el flujo completo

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

Extract conecta el código con los catálogos. Sync conecta los catálogos con los revisores. Pack conecta el JSON revisado con tu paquete.

## Modos de fallo habituales

### La solicitud de incorporación de cambios falla por discrepancias en la extracción.

Ejecute `hl extract` localmente con los mismos patrones de `--ignore` que en CI, cree el commit `lang/en-US.json` y haga push. Si los identificadores cambian inesperadamente, compruebe que los descriptores incluyen campos `id` estables.

### `icu_shape_mismatch` en una traducción por lo demás «buena»

Compara el orden de las ramas y los nombres de los marcadores de posición con `en-US`. Ejecuta `hl check --check icu_shape_mismatch --locale fr-FR` localmente. Corrige el JSON de destino o devuelve el segmento para su revisión; no desactives la comprobación de mensajes ICU reales.

### Runtime muestra `MISSING_TRANSLATION` o inglés en una configuración regional de destino

Confirma que la pull request de traducción se haya integrado, que se haya ejecutado `hl pack` y que las importaciones apunten a los archivos empaquetados. Verifica que los identificadores de mensaje del código coincidan con las claves del JSON (incluida cualquier convención `--prefix-id`).

### `hl sync pull` no cambia nada

Confirma las aprobaciones en el proyecto al que hace referencia `HYPERLOCALISE_PROJECT_ID`. Ejecuta `hl sync pull --dry-run`. Asegúrate de que las rutas `i18n.yml` `to:` coincidan con las rutas desde las que la aplicación importa los catálogos.

### Se eliminó ICU de los archivos empaquetados por error

Use default `hl pack` en JSON de FormatJS: mantiene `defaultMessage` intacto. No ejecutes pack con flujos de trabajo pensados para JSON anidado simple, a menos que ese sea el formato de tu catálogo.

## Lista de verificación del lanzamiento

Antes de lanzar una funcionalidad que dependa de nuevos textos :

- [ ] Descriptores de mensajes combinados con extraídos `lang/en-US.json`
- [ ] Extracto de la solicitud de incorporación de cambios y `hyperlocalise check` superados
- [ ] `hl sync push` se ejecutó el `main`
- [ ] Idiomas de destino revisados y aprobados en Hyperlocalise
- [ ] Pull request de traducción fusionado (`sync pull` + `pack`)
- [ ] Pruebas manuales de QA de las ramas plural y `select` para cada configuración regional
- [ ] El despliegue de producción utiliza los artefactos fusionados `lang/*.json`

## Mantén a extract al tanto.

React Intl fomenta mantener los textos junto al código; Hyperlocalise fomenta las traducciones revisadas y almacenadas en archivos. El comando **`hl extract`** conecta ambos mundos sin necesidad de adoptar una CLI independiente de FormatJS para catálogos básicos.

Utiliza **`check`** para proteger la estructura de ICU en las solicitudes de incorporación de cambios. Usa **sync** para el flujo de trabajo de revisión. Utiliza **`pack`** para que los paquetes de producción sigan siendo ligeros mientras los traductores conservan metadatos enriquecidos en Git entre pulls.

Para una historia de lanzamiento de GitHub más amplia, que incluya notas de versión en Markdown junto con cadenas de interfaz, continúe con [el flujo de trabajo de localización de GitHub: de la solicitud de incorporación de cambios a la publicación multilingüe](/blog/github-localisation-workflow-from-pull-request-to-multilingual-release) o [explore la localización de productos en Hyperlocalise](/use-cases/product-localisation).
