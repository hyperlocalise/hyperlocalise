---
title: "Flujo de trabajo de localización de GitHub: de la solicitud de cambios a la publicación multilingüe"
date: 2026-09-09T00:00:00.000Z
excerpt: Crea un flujo de trabajo práctico de localización en GitHub que compruebe las cadenas modificadas, envíe el contenido original a Hyperlocalise, recupere las traducciones revisadas y publique notas de la versión en varios idiomas.
category: Ingeniería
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

Esta guía le explica cómo configurar un flujo de trabajo de localización de GitHub con GitHub Actions, la CLI `hyperlocalise` y la plataforma Hyperlocalise. Empezará con un pequeño ejemplo y seguirá un cambio de producto desde su primera solicitud de incorporación de cambios hasta una versión multilingüe.

Al final, su flujo de trabajo abarcará cuatro etapas:

1. Un ingeniero cambia una cadena de texto en inglés de la interfaz de usuario y sus notas de la versión.
2. GitHub comprueba la solicitud de incorporación de cambios para detectar problemas de localización.
3. La CLI envía el contenido de origen a Hyperlocalise, donde el equipo revisa las traducciones.
4. GitHub obtiene los archivos revisados y publica una versión con notas en inglés, francés y alemán.

El resultado es un proceso propio del repositorio. Los ingenieros siguen trabajando en las pull requests, los revisores lingüísticos trabajan con contexto en Hyperlocalise y la versión solo utiliza las traducciones que han vuelto a Git.

Si quieres conocer el patrón de producto más amplio antes de los detalles de implementación, consulta el [caso de uso de localización de productos de GitHub](/use-cases/product-localisation).

## Qué vamos a construir

Supongamos que una aplicación web tiene esta estructura:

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

El inglés es la configuración regional de origen. El francés y el alemán son las configuraciones regionales de destino. Los archivos JSON contienen los textos del producto, mientras que los archivos Markdown contienen las notas de la versión. Hyperlocalise trata ambos como contenido traducible, por lo que el mismo ciclo de revisión abarca la interfaz y el anuncio.

Necesitarás:

- un proyecto de Hyperlocalise con `en-US` como idioma de origen y `fr-FR` y `de-DE` como idiomas de destino;
- un `HYPERLOCALISE_API_KEY` secreto de GitHub Actions ;
- un `HYPERLOCALISE_PROJECT_ID` secreto de GitHub Actions; y
- permiso para añadir flujos de trabajo y secretos del repositorio.

Utilice un entorno de GitHub como `localisation` para las credenciales de producción si su organización requiere aprobaciones de despliegue.

## Paso 1: asigna los archivos de origen y destino

Crea `i18n.yml` en la raíz del repositorio:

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

Los dos grupos dejan clara la asignación. `product` asigna un catálogo de origen a un catálogo por cada configuración regional de destino. `release-notes` asigna cada archivo Markdown en inglés al directorio equivalente de la configuración regional, conservando su nombre.

Fijar la CLI en la configuración también hace que las ejecuciones locales y de CI coincidan. Actualice la versión del ejemplo a la versión que haya probado su equipo. Si omite `version`, fije la entrada `version` en la acción de instalación.

El perfil de LLM se utiliza cuando tu proyecto genera traducciones con ese proveedor. Guarda las credenciales del proveedor en Hyperlocalise en lugar de añadirlas al flujo de trabajo. El ejecutor de GitHub solo necesita las credenciales del proyecto de Hyperlocalise.

## Paso 2: realiza un cambio en el producto

Supongamos que la versión 1.8.0 añade filtros guardados. La solicitud de cambios modifica `locales/en-US.json`:

```json
{
  "filters.save": "Save filter",
  "filters.saved": "Saved filters",
  "filters.saved.description": "Reuse filters across your workspace."
}
```

También añade `release-notes/en-US/v1.8.0.md`:

```markdown
# Saved filters

You can now save a filter and reuse it across your workspace.

## What changed

- Save a filter from any search results page.
- Rename or delete saved filters from workspace settings.
- Share the same filter criteria with your team.
```

Incluya el contenido fuente en el mismo commit que la funcionalidad. Así, los revisores tendrán en una sola solicitud de cambios la modificación del código, los textos de la interfaz y la explicación dirigida a los clientes. Además, el historial de Git permitirá saber qué redacción se publicó con cada versión.

No copies manualmente cadenas en inglés en `fr-FR.json` ni en `de-DE.json` como marcadores de posición. Un valor de origen copiado puede parecer completo en una comprobación sencilla del número de claves, aunque no se haya realizado ninguna localización.

## Paso 3: revisa las cadenas modificadas en la solicitud de incorporación de cambios

Añade `.github/workflows/localise.yml`. El primer trabajo se ejecuta en las solicitudes de incorporación de cambios y limita los hallazgos de Hyperlocalise a los cambios de GitHub:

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

Con `github-diff: true`, la acción obtiene el parche de la solicitud de incorporación de cambios y se lo pasa a `hyperlocalise check --diff-stdin`. En los catálogos estructurados compatibles, las anotaciones se centran en las claves modificadas por esta solicitud de incorporación de cambios, en lugar de pedir al autor que resuelva tareas pendientes no relacionadas.

La acción también sube su informe JSON y su resumen en texto. Conserva esos archivos cuando falle una comprobación: permiten distinguir los errores estructurales, las traducciones que faltan y los problemas de contenido de los fallos de instalación o configuración.

Este control es la primera etapa de revisión, no la revisión lingüística. Detecta problemas del repositorio desde el principio, mientras un revisor sigue decidiendo si cada traducción es precisa, coherente y adecuada para el producto.

## Paso 4: sube el contenido fuente combinado a Hyperlocalise

Añade un segundo trabajo al mismo flujo de trabajo `localise.yml`:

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

Este es el límite del push. Después de que el pull request de la funcionalidad se integre en `main`, `hl sync push` lee los buckets de `i18n.yml` y envía las fuentes JSON y Markdown en inglés al proyecto de Hyperlocalise vinculado.

El trabajo tiene permisos de solo lectura en el repositorio porque envía contenido, pero no modifica Git. Sus credenciales solo están disponibles en el paso que las necesita. El filtro `paths` evita que las fusiones no relacionadas generen ejecuciones de sincronización innecesarias.

Puedes ejecutar la misma operación antes de confirmar los cambios:

```bash
export HYPERLOCALISE_API_KEY="your-api-key"
export HYPERLOCALISE_PROJECT_ID="your-project-id"
hl sync push --dry-run
hl sync push
```

Use `--dry-run` al cambiar las asignaciones de buckets. Le permite revisar el plan antes de actualizar el proyecto remoto.

## Paso 5: revisar juntos las cadenas del producto y las notas de la versión

Una vez completada la sincronización del contenido de origen, revisa el contenido nuevo en Hyperlocalise. Las cadenas de la interfaz de usuario y las notas de la versión siguen en categorías separadas, pero comparten la terminología del proyecto, las instrucciones y las configuraciones regionales de destino.

Para este ejemplo, quien revise debería comprobar algo más que la precisión literal:

| Contenido       | Pregunta de revisión                                      |
| --------------- | -------------------------------------------------------- |
| `filters.save`  | ¿Se entiende claramente como una acción y no como un estado guardado ?    |
| `filters.saved` | ¿El término coincide con el texto de navegación y configuración ?        |
| Descripción     | ¿Encaja en la interfaz de usuario y mantiene la terminología «workspace»? |
| Título de la versión   | ¿Utiliza el mismo nombre que la función del producto?        |
| Viñetas de la versión | ¿Son coherentes los comandos, los nombres de los menús y los resultados para los usuarios ? |

Adjunta el contexto del producto o capturas de pantalla cuando una cadena breve resulte ambigua. Un traductor que solo ve «Guardar filtro» no puede saber si es la etiqueta de un botón, un mensaje emergente o el encabezado de una página. Ahí es donde la plataforma complementa la CLI: Git mueve archivos, mientras que Hyperlocalise aporta los conocimientos necesarios para tomar una decisión lingüística acertada.

Resuelve los comentarios de revisión y aprueba las traducciones según el flujo de trabajo de tu proyecto antes de volver a incorporarlas.

## Paso 6: incorpora las traducciones revisadas a GitHub

Añada una tercera tarea a `localise.yml` :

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

Ejecuta este trabajo desde la pestaña **Actions** tras revisarlo. `hl sync pull` escribe el contenido de destino en las rutas de `i18n.yml`, generando archivos como:

```text
locales/fr-FR.json
locales/de-DE.json
release-notes/fr-FR/v1.8.0.md
release-notes/de-DE/v1.8.0.md
```

El flujo de trabajo abre una solicitud de incorporación de cambios en lugar de confirmar directamente los cambios en `main`. Así se mantiene la protección de ramas, los ingenieros pueden ejecutar la aplicación con cada configuración regional y queda constancia de las traducciones exactas incluidas en la versión.

En producción, fija las acciones de terceros en SHA de commit completos según tu política de dependencias. Las etiquetas de versión principal que se actualizan mantienen este tutorial legible, pero las referencias inmutables reducen el riesgo en la cadena de suministro.

## Paso 7: prueba la solicitud de incorporación de cambios traducida

La comprobación automática volverá a ejecutarse porque la solicitud de cambios de traducción modifica `locales/**` y `release-notes/**`. Añada también las pruebas propias de su aplicación a las comprobaciones obligatorias.

Como mínimo, verifica :

- todos los catálogos de destino contienen las nuevas claves ;
- los marcadores de posición y los argumentos de ICU coinciden con el original ;
- los botones traducidos se ajustan a los tamaños de pantalla admitidos ;
- Los encabezados, las listas, los enlaces y los fragmentos de código de Markdown siguen mostrándose correctamente;
- el producto y las notas de la versión usan el mismo nombre de la funcionalidad; y
- Las cadenas de origen no se filtraron en los archivos de destino.

El revisor también debería abrir el producto renderizado. La revisión a nivel de archivo detecta errores terminológicos, pero no puede revelar un botón recortado ni un salto de línea que oculte texto importante.

Integra la solicitud de incorporación de cambios de traducción solo cuando se superen esas comprobaciones. Git ahora contiene el estado lingüístico aprobado de la versión.

## Paso 8 : publicar notas de la versión multilingües

GitHub Releases solo tiene un cuerpo para cada versión, así que reúne cada idioma en un único documento Markdown. Añade `.github/workflows/release.yml` :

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

Crea la etiqueta solo después de que se hayan fusionado las solicitudes de incorporación de cambios de la funcionalidad y de la traducción:

```bash
git switch main
git pull --ff-only
git tag v1.8.0
git push origin v1.8.0
```

El trabajo de publicación falla si faltan las notas de alguna configuración regional o están vacías. Es intencionado. Una alternativa silenciosa etiquetaría una publicación incompleta como multilingüe; si el trabajo falla, el equipo sabe exactamente qué archivo debe volver a revisión.

La misma etiqueta puede activar tus trabajos de compilación y despliegue. Haz que el trabajo de publicación dependa de esos trabajos si los binarios deben estar disponibles antes de que se publique el anuncio.

## Cómo funciona el flujo completo

El flujo de trabajo de localización de GitHub ya completado sigue una dirección clara:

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

Cada transición tiene una única responsabilidad. Las solicitudes de incorporación de cambios revisan los cambios del repositorio. Hyperlocalise revisa las decisiones lingüísticas. Las etiquetas publican un estado inmutable ya revisado.

## Errores frecuentes

### La comprobación de PR informa de traducciones no relacionadas

Confirma que la acción se ejecuta ante un evento `pull_request` y establece `github-diff: true`. La acción necesita `pull-requests: read` para poder obtener el parche. La comprobación limitada al diff se aplica a los archivos de traducción estructurados compatibles; mantén las comprobaciones de todo el proyecto en un trabajo programado aparte si también quieres tener visibilidad del trabajo pendiente.

### El push de origen no se puede autenticar

Comprueba que tanto `HYPERLOCALISE_API_KEY` como `HYPERLOCALISE_PROJECT_ID` existan en el entorno de GitHub seleccionado. Los secretos del entorno no están disponibles a menos que el trabajo declare ese entorno, y los entornos protegidos pueden quedar pendientes de aprobación.

### Al descargar las traducciones, no se genera ningún diff de Git.

Confirme primero que el trabajo de traducción ha finalizado en el mismo proyecto llamado `HYPERLOCALISE_PROJECT_ID`. Después, compruebe las rutas de destino en `i18n.yml`. Ejecute `hl sync pull --dry-run` localmente para inspeccionar la descarga prevista sin sobrescribir archivos.

### No se pueden encontrar las notas de esta versión.

La etiqueta y el nombre de archivo Markdown deben coincidir exactamente. La etiqueta `v1.8.0` espera `release-notes/<locale>/v1.8.0.md`. Mantén `v` en ambos lugares o cambia la construcción de rutas del flujo de trabajo en una única actualización deliberada de la convención.

### Las traducciones llegan después del lanzamiento del producto.

No convierta la sincronización de las traducciones en una tarea posterior a la publicación sin seguimiento. Exija la pull request de traducción antes de crear la etiqueta, o incluya la localización como una comprobación explícita de la versión candidata en su flujo de despliegue.

## Lista de verificación del lanzamiento

Antes de etiquetar una versión multilingüe, confirme que :

- [ ] cadenas de origen y notas de la versión en inglés combinadas;
- [ ] se ha superado la comprobación de localización de la solicitud de incorporación de cambios;
- [ ] `hl sync push` completado después de la fusión;
- [ ] los idiomas de destino se revisaron y aprobaron en Hyperlocalise;
- [ ] `hl sync pull` abrió una solicitud de cambios de traducción;
- [ ] Se han superado las comprobaciones automatizadas, lingüísticas y visuales ;
- [ ] se haya fusionado la solicitud de incorporación de cambios de traducción; y
- [ ] cada configuración regional de las notas de la versión tiene un archivo no vacío que coincide con la etiqueta.

## Mantén la localización dentro del proceso de lanzamiento.

La parte importante de la localización de GitHub no es el YAML. Es la secuencia de traspasos con responsables claros.

La CLI `hyperlocalise` conecta los archivos del repositorio con la plataforma. La acción de GitHub ofrece a los ingenieros información rápida sobre las cadenas modificadas. Hyperlocalise proporciona a los revisores lingüísticos el contexto y el flujo de aprobación que Git por sí solo no puede ofrecer. La etiqueta final publica exactamente lo que ha revisado el equipo.

Eso convierte la localización de una tarea posterior al desarrollo en parte del propio lanzamiento.

[Explora Hyperlocalise para la localización de productos](/use-cases/product-localisation) para conectar tus repositorios, revisar flujos de trabajo y gestionar lanzamientos multilingües.
