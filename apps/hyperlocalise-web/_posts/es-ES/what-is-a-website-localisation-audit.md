---
title: ¿Qué es una auditoría de localización de sitios web?
date: 2026-08-13T00:00:00.000Z
excerpt: Traducir un sitio web es solo el principio. Una auditoría de localización puntúa la implementación técnica, la calidad lingüística, el contexto del producto y la experiencia visual, y le indica qué debe corregir primero.
category: Producto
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

Traducir un sitio web es solo el comienzo de la localización.

Un sitio puede tener páginas traducidas y, aun así, ofrecer una mala experiencia a los usuarios internacionales. La ausencia de una etiqueta `hreflang` puede dificultar que encuentren el sitio. Una llamada a la acción sin traducir puede confundir a los visitantes. Una traducción técnicamente correcta puede seguir usando un término de producto incorrecto. Una cadena más larga en alemán puede hacer que un botón no quepa en la pantalla de un móvil.

La pregunta que responde una auditoría de localización no es «¿cuántas cadenas están traducidas?», sino:

> **¿Tu sitio web parece realmente diseñado para los usuarios de esta región?**

La auditoría de localización de Hyperlocalise evalúa un sitio web en cuatro dimensiones —técnica, lingüística, contextual y visual— y ofrece una única puntuación de localización sobre 100, además de indicar qué problemas deben corregirse primero.

## Qué abarca una auditoría de localización

Una auditoría de localización no es un comprobador de traducciones ni una auditoría genérica de sitios web.

Las herramientas de rendimiento, accesibilidad y SEO analizan la implementación. El control de calidad de las traducciones evalúa la precisión, la gramática y la fluidez. Ninguna de las dos ofrece una visión completa de un sitio web multilingüe.

Una auditoría de localización combina ambas perspectivas :

| Auditoría        | Peso   | Qué responde                                         |
| ---------------- | -----: | ----------------------------------------------------- |
| Auditoría técnica | 25 % | ¿Está implementada correctamente la localización? |
| Auditoría lingüística |    25% | ¿Son las traducciones precisas, naturales y coherentes ?   |
| Auditoría contextual |    25% | ¿Tiene sentido la localización en el contexto de tu producto? |
| Auditoría visual     |    25% | ¿La interfaz de usuario localizada se ve y funciona correctamente?      |

Obtienes una puntuación general, una puntuación para cada área y conclusiones prácticas con nivel de gravedad, pruebas y nivel de confianza.

## Cómo interpretar la puntuación

La puntuación global es un indicador del estado general, no sustituye a los resultados detallados. Revise siempre primero los problemas más graves.

| Puntuación  | Valoración        | Qué significa                                                        |
| ------ | ----------------- | -------------------------------------------------------------------- |
| 90–100 | Excelente         | La experiencia localizada está en muy buen estado                   |
| 75–89 | Bueno | El sitio web está, en general, bien localizado, aunque hay algunos aspectos que mejorar |
| 50–74  | Necesita mejorar | Los usuarios pueden encontrar problemas de localización notables                 |
| 25–49  | Deficiente         | Las importantes carencias de localización están afectando a la experiencia           |
| 0–24   | Crítico          | La experiencia localizada presenta problemas importantes que deben solucionarse |

Un sitio web puede tener una buena puntuación general y aun así presentar un problema crítico en el proceso de pago, el enrutamiento o una página con mucho tráfico. La puntuación señala dónde mirar. Los hallazgos indican qué corregir.

## Auditoría técnica : ¿está implementada correctamente la localización ?

La auditoría técnica analiza la infraestructura de un sitio web multilingüe: su capacidad para ser descubierto, el enrutamiento, el formato, la accesibilidad y si los usuarios y los motores de búsqueda pueden acceder a la versión regional correcta.

### Detección de idioma y enrutamiento

Pages should declare their language and locale correctly, for example `<html lang="fr-FR">`. The audit looks for missing language declarations, incorrect language or region codes, locale/content mismatches, and inconsistent identifiers.

También comprueba si las páginas localizadas utilizan una estructura de URL coherente :

```text
/en/pricing
/fr/pricing
/de/pricing
```

Entre los problemas habituales se incluyen rutas localizadas inexistentes, URL de idioma incorrectas, redirecciones erróneas, cambios inesperados al idioma predeterminado y problemas para conservar el idioma seleccionado.

### Selector de idioma y `hreflang`

Los visitantes deberían poder cambiar el idioma sin perder la página que están viendo. Al cambiar de `/fr/pricing` deberían llegar a `/de/pricing`, no a la página de inicio en alemán.

La auditoría también comprueba las relaciones entre las versiones traducidas de una página : referencias `hreflang` ausentes, códigos de idioma o región incorrectos, URL no válidas, referencias recíprocas o a sí misma ausentes, `x-default` incorrectas y conflictos con las URL canónicas.

Las páginas localizadas deberían tenerse a sí mismas como URL canónica. Que una página de precios en francés tenga como canónica la versión en inglés es un error SEO habitual:

```text
/fr/pricing
canonical → /en/pricing
```

### Metadatos, mapas del sitio y datos estructurados

Los metadatos importantes de la página deben localizarse: títulos, metadescripciones, títulos y descripciones de Open Graph, `og:locale` y metadatos para compartir en redes sociales.

La auditoría también comprueba si las URL localizadas aparecen en el mapa del sitio y se resuelven correctamente y, cuando procede, si están localizados los datos estructurados, como Product, WebPage, Breadcrumbs, FAQ, Organization, Article y LocalBusiness.

### Formato internacional y accesibilidad

Los valores dependientes de la configuración regional deben ajustarse a ella:

```text
US:  $1,234.56
DE:  1.234,56 €
FR:  1 234,56 €
```

Eso incluye fechas, horas, números, monedas, unidades de medida y zonas horarias.

La localización para la accesibilidad incluye `lang`, `aria-label`, nombres accesibles, etiquetas de formularios, mensajes de validación y texto `alt` de las imágenes.

## Revisión lingüística: ¿el idioma es preciso, natural y coherente?

La auditoría lingüística evalúa el idioma de la página. Va más allá de comprobar si el texto se ha traducido. Analiza si la traducción transmite el significado adecuado y suena natural para los usuarios de la variante lingüística de destino.

### Exhaustividad y precisión

El contenido sin traducir se marca, mientras que los nombres de marca, los nombres de productos, las URL, las direcciones de correo electrónico, el código, los nombres propios y la terminología en inglés que se usa intencionadamente se consideran excepciones previstas.

Una página en francés que dice:

```text
Bienvenue sur notre site.

Start your free trial
```

Se marcaría por tener la llamada a la acción sin traducir.

Las comprobaciones de precisión buscan significados omitidos o añadidos, interpretaciones incorrectas, cifras erróneas, acciones incorrectas del producto y terminología incorrecta.

### Fluidez, terminología y voz de marca

Una traducción puede ser técnicamente correcta y aun así sonar poco natural. La auditoría busca expresiones forzadas, estructuras poco naturales, problemas gramaticales y ortográficos, errores propios de la traducción automática y convenciones de escritura específicas de la región.

También identifica conceptos traducidos de forma diferente en todo el sitio :

```text
Workspace

Page 1 → Espace de travail
Page 2 → Workspace
Page 3 → Espace Workspace
```

Si el proyecto tiene un glosario aprobado, la terminología del glosario tiene prioridad.

La voz de marca se evalúa según el tono previsto —profesional, cercano, conciso, técnico, conversacional, prémium o desenfadado—, así como la gramática y el estilo propios de cada región, como el uso de mayúsculas, la puntuación, el grado de formalidad y la concordancia.

## Auditoría contextual: ¿es correcta la traducción para este producto?

El contexto es uno de los aspectos más fáciles de pasar por alto en la localización.

Una traducción puede ser gramaticalmente perfecta y aun así no ser adecuada para el lugar donde aparece. La palabra «Cancel» puede referirse a cerrar un cuadro de diálogo, cancelar una suscripción, cancelar un pedido o detener una operación. La traducción adecuada depende del contexto del producto.

La auditoría contextual utiliza el contexto de la página, la interfaz de usuario, la terminología y el producto para evaluar si las traducciones tienen sentido en el lugar donde se utilizan.

### Intención de la interfaz de usuario, del producto y de las llamadas a la acción

La auditoría tiene en cuenta dónde aparece una cadena —en un botón, la navegación, un formulario, un modal, una ayuda emergente, un encabezado, un mensaje de error, una notificación, un menú o el proceso de pago— y evalúa el lenguaje en relación con los conceptos del producto que aparecen en la página: nombres de funciones, planes, ajustes, conceptos de cuenta, acciones del flujo de trabajo y terminología del producto.

Las llamadas a la acción merecen especial atención. «Iniciar prueba gratuita», «Reservar ahora», «Guardar cambios», «Eliminar cuenta» y «Mejorar» deben comunicar la acción prevista en el idioma de destino, no una equivalencia genérica.

### Glosario, memoria de traducción y cultura

Si hay disponible un glosario o terminología aprobada, se pueden revisar las traducciones para comprobar que se ajustan a los términos preferidos y prohibidos, los nombres de productos y la terminología de marca.

Cuando existen traducciones aprobadas previamente, la auditoría puede detectar desviaciones respecto a la memoria de traducción.

La adaptación cultural tiene en cuenta la moneda, las fechas, las unidades de medida, las direcciones, los números de teléfono, las formas de pago, los ejemplos locales, las referencias culturales y las expresiones idiomáticas. No todas las diferencias son errores. Cuando corresponde, los hallazgos sobre adaptación cultural se presentan como recomendaciones o cuestiones que conviene revisar.

El contexto de la audiencia también importa. Un lenguaje adecuado para un producto de viajes dirigido al consumidor puede no serlo para una herramienta empresarial para desarrolladores, un producto financiero o el sector sanitario.

## Auditoría visual : ¿funciona realmente el sitio web localizado ?

Los idiomas cambian el tamaño, la forma y la disposición del contenido. La auditoría visual evalúa las páginas renderizadas para detectar problemas que no se pueden identificar únicamente a partir de las cadenas de origen.

### Desbordamiento, diseño y expansión del texto

«Iniciar prueba gratis» se convierte en alemán en «Kostenlose Testversion starten». Si la versión alemana ya no cabe en el botón, la auditoría lo señala.

Otros problemas visuales incluyen texto recortado o truncado, puntos suspensivos inesperados, desbordamiento de la navegación y las tablas, elementos superpuestos, cuadrículas rotas, contenido desalineado, desbordamiento de los cuadros de diálogo, saltos de línea inesperados y espaciado incorrecto.

Las páginas localizadas también pueden comportarse de forma distinta en los anchos para móviles, tabletas y escritorio. La auditoría puede evaluar diseños clave en esos puntos de ruptura.

### RTL, fuentes y recursos localizados

Para idiomas RTL como el árabe y el hebreo, la auditoría comprueba la dirección del texto, el reflejo del diseño, la navegación, la alineación, los iconos, los formularios, las barras laterales y los cuadros de diálogo.

La tipografía debe ser compatible con los sistemas de escritura de destino, incluidos el árabe, el chino, el japonés, el coreano, el tailandés, el vietnamita y el cirílico. Se señalan los glifos que faltan, las fuentes de sustitución inesperadas, las inconsistencias tipográficas, la altura de línea incorrecta y los problemas de renderizado.

Los recursos visuales específicos de cada idioma también importan. Una página en francés que contiene una captura de pantalla de una interfaz en inglés sigue presentando una carencia de localización, aunque se hayan traducido todos los textos de la página.

La auditoría también comprueba si los cambios de localización alteran la jerarquía visual: encabezados que se alargan demasiado, llamadas a la acción que ocupan varias líneas, texto importante que pierde énfasis, tarjetas de altura desigual y una navegación difícil de recorrer de un vistazo.

## Cómo se priorizan los hallazgos

No todos los problemas tienen el mismo impacto. A cada hallazgo se le asigna un nivel de gravedad para que los equipos puedan corregir primero lo más importante.

Los problemas **críticos** pueden dañar gravemente la experiencia localizada: una configuración regional no disponible, una página sin traducir, que se muestre la configuración regional incorrecta, una moneda de pago incorrecta, un problema grave en el diseño de derecha a izquierda o una ruta localizada inaccesible.

Los problemas **graves** afectan a la usabilidad, al SEO o a la calidad de la traducción : falta `hreflang`, una llamada a la acción principal sin traducir, un error grave de traducción, navegación defectuosa, texto importante cortado o terminología de producto incorrecta.

Los problemas de nivel **medio** son perceptibles y deben abordarse: incoherencia terminológica, metadatos sin localizar, contenido secundario sin traducir, desbordamiento visual leve o texto alternativo sin localizar.

Los hallazgos de nivel **bajo** son mejoras de calidad: redacción ligeramente poco natural, pequeñas incoherencias de estilo, problemas menores de formato o mejoras opcionales de metadatos.

Los elementos de **información** son recomendaciones u oportunidades que no son necesariamente errores.

Los hallazgos generados por IA también incluyen un nivel de confianza cuando procede. Es más probable que los hallazgos con un nivel de confianza alto sean objetivos o deterministas; por ejemplo, que falte `hreflang`. Los hallazgos con un nivel de confianza más bajo, como un posible problema de adaptación cultural, deben tratarse como recomendaciones para revisar y no como errores definitivos.

## Cómo funciona la auditoría

La auditoría comienza con una URL de un sitio web, detecta los idiomas disponibles, rastrea las páginas localizadas, extrae el contenido y los metadatos, renderiza las páginas y, a continuación, ejecuta los cuatro motores de análisis antes de calcular las puntuaciones y generar un informe.

La detección de la configuración regional utiliza señales como la estructura de la URL, `hreflang`, los mapas del sitio, los selectores de idioma, los metadatos HTML y los dominios o subdominios.

Es importante ver cómo se renderiza la página real. Los problemas visuales causados por el contenido traducido a menudo no aparecen en el código HTML fuente. El informe incluye la puntuación general de localización, las puntuaciones de cuatro módulos, los problemas agrupados por gravedad, las páginas afectadas, las pruebas, el nivel de confianza y las acciones recomendadas.

## De los hallazgos a la calidad continua

Una auditoría no debería limitarse a decirte qué está mal.

Cuando Hyperlocalise identifica un problema, el hallazgo puede convertirse en el punto de partida para solucionarlo: se puede traducir el contenido sin traducir, revisar las incoherencias terminológicas según los términos aprobados, actualizar las infracciones del glosario, localizar los metadatos que faltan y corregir los desbordamientos visuales en el texto o el diseño.

Eso crea un flujo de trabajo continuo: auditar, identificar problemas, solucionarlos, volver a auditar, supervisar y detectar regresiones.

La localización no es un proyecto puntual. Cada nueva funcionalidad, página, lanzamiento o traducción puede introducir nuevos problemas: nuevas cadenas en inglés, traducciones que faltan, incumplimientos del glosario, un `hreflang` roto, metadatos incorrectos, desbordamientos visuales o regresiones de enrutamiento.

Para los equipos que publican continuamente, el objetivo es pasar de una auditoría puntual de localización a una supervisión continua de la calidad de la localización.

Este es el mismo cambio que describimos en [¿Qué es la inteligencia de traducción?](/blog/what-is-translation-intelligence): el resultado de la traducción ya no es el cuello de botella. El criterio, el contexto y la detección de regresiones sí lo son.

## Preguntas frecuentes

### ¿Es esto un comprobador de traducciones?

No exactamente. Un comprobador de traducciones se centra principalmente en la calidad lingüística. La auditoría de localización de Hyperlocalise evalúa todo el sitio web localizado, incluida la implementación técnica, el SEO, el contexto del producto y la interfaz visual.

### ¿Un sitio web traducido obtiene automáticamente una buena puntuación?

No. Un sitio web puede tener todo el contenido traducido y aun así presentar problemas con `hreflang`, el enrutamiento de idiomas y regiones, la moneda, el formato de fecha, la terminología, el contexto del producto, el diseño visual y la accesibilidad. La puntuación evalúa la experiencia general.

### ¿Puede la auditoría detectar contenido sin traducir?

Sí. Analiza las páginas localizadas para identificar contenido que parece seguir en el idioma de origen, teniendo en cuenta los nombres de marca, las URL, los nombres de productos y otros contenidos que pueden dejarse sin cambios intencionadamente.

### ¿Puede detectar traducciones incorrectas?

La auditoría puede identificar posibles problemas de significado, fluidez, terminología, gramática y coherencia. Los hallazgos generados por IA incluyen información sobre el nivel de confianza para que los equipos puedan distinguir los hallazgos fiables de los elementos que pueden requerir una revisión humana.

### ¿Puede detectar problemas visuales ?

Sí. La auditoría visual evalúa las páginas localizadas renderizadas y puede identificar desbordamientos de texto, diseños rotos, problemas de diseño adaptable, problemas de RTL y problemas con recursos localizados.

### ¿Una puntuación baja significa que el sitio web no se puede usar ?

No necesariamente. La puntuación es un indicador del estado de salud. Revise siempre los hallazgos individuales y su gravedad. Un sitio web puede tener una buena puntuación general y, aun así, presentar un problema crítico que afecte a una página importante o a un flujo de usuario.

## Encuentre los problemas de localización antes que sus usuarios.

Las auditorías tradicionales de sitios web miden el rendimiento, la accesibilidad y el SEO. El control de calidad de las traducciones mide la precisión, la gramática y la fluidez. Una auditoría de localización plantea cuatro preguntas a la vez:

- ¿Está implementada correctamente la localización ?
- ¿La traducción es correcta y natural ?
- ¿Es adecuado para el producto, el público y la situación?
- ¿La experiencia localizada funciona realmente para los usuarios ?

En conjunto, esas respuestas ofrecen una imagen más completa del estado de la localización.

Si desarrolla productos para más de un mercado, merece la pena tener esa visión antes de que los clientes detecten las carencias por sí mismos. [Solicite una auditoría de localización gratuita](/localisation-audit) o descubra más sobre la [localización contextual](/blog/ai-translation-is-not-enough-context-aware-localisation).
