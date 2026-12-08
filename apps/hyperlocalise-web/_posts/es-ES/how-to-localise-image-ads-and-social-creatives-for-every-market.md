---
title: Cómo adaptar los anuncios con imágenes y las creatividades para redes sociales a cada mercado
date: 2026-11-24T00:00:00.000Z
excerpt: Traducir el pie de foto es fácil. El texto integrado en el banner es lo que ralentiza las campañas en varios mercados. Esta guía explica cómo localizar anuncios con imágenes, creatividades para redes sociales y fotografías de producto para que la versión de cada mercado parezca creada allí.
category: Producto
tags:
  - Iris
  - ad localisation
  - creative localisation
  - image localisation
  - social media localisation
  - marketing localisation
  - transcreation
  - localisation
  - localization
  - terminology consistency
  - visual QA
  - RTL
---

Tu campaña se lanza en ocho mercados el lunes. El texto de los anuncios está traducido, los textos de las publicaciones están listos y las páginas de destino ya están publicadas.

Entonces alguien pregunta por los banners.

El titular, la oferta y la llamada a la acción forman parte de la imagen. Cada mercado necesita su propia versión, así que un diseñador vuelve a abrir el archivo original, pega las traducciones, descubre que el titular en alemán no cabe, reduce el tamaño, descubre que falta la tipografía japonesa y repite el proceso para cada tamaño y cada mercado. Después de cuarenta recursos, la campaña se lanza el jueves y un mercado sigue mostrando el precio del trimestre pasado.

Esta guía explica cómo localizar correctamente anuncios de imagen y creatividades para redes sociales: qué decidir antes de empezar, cómo gestionar el texto integrado en la imagen y cómo revisar cada mercado antes de publicar. En las partes prácticas, usaremos **[Iris](/iris)**, la app de Hyperlocalise para Mac que permite gestionar recursos multilingües, pero la lista de comprobación es aplicable independientemente de las herramientas que uses.

## Por qué los anuncios con imágenes son la parte más difícil de localizar de una campaña

El texto de un producto o de un sitio web se encuentra en cadenas. Puedes extraerlo, traducirlo y volver a introducirlo. El texto de una imagen no funciona así.

- **El texto forma parte de la imagen.** A menos que alguien haya guardado un archivo fuente con capas para cada tamaño, no hay nada que sustituir.
- **Cada mercado multiplica el trabajo.** Un concepto × cuatro tamaños × ocho mercados son 32 recursos, y cada cambio de texto hace que el recuento empiece de nuevo.
- **El espacio es fijo.** Un titular que cabe en inglés puede ser un 30 % más largo en alemán, y el recuadro no se amplía.
- **Los sistemas de escritura se comportan de forma diferente.** El japonés y el tailandés ajustan las líneas sin espacios entre palabras. El árabe se lee de derecha a izquierda. Muchas fuentes de marca no tienen glifos para ninguno de ellos.
- **Los anuncios tienen normas.** Las condiciones de las ofertas, los precios, los avisos legales y las afirmaciones prohibidas varían según el mercado, y un error en la publicidad de pago es público y costoso.

Así que el problema no es realmente la traducción. Es reconstruir el material en cada mercado sin alterar el diseño, los términos de marca ni el texto legal.

## Paso 1: Decida los mercados, no solo los idiomas

Empieza con una lista de mercados escrita en forma de códigos de configuración regional: `fr-FR`, `de-DE`, `ja-JP`, `pt-BR`, `ar-AE`.

El idioma por sí solo no basta. El español de España y el de México difieren en vocabulario, tono y formalidad. El portugués de Brasil y el de Portugal difieren más de lo que la mayoría de los equipos espera. Un precio que se muestra como `€49` en Francia se escribe `49 €`. Una oferta de «Black Friday» puede no significar nada, o referirse a fechas equivocadas, en algunos mercados.

Para cada mercado, anote :

- **Tratamiento.** Formal o informal (`tu`/`vous`, `du`/`Sie`).
- **Oferta y precios.** Moneda, formato y si la oferta se aplica o no.
- **Contenido legal.** Avisos legales, términos y cualquier contenido exigido por los organismos reguladores.
- **¿Traducir o reescribir?** Un juego de palabras o una referencia cultural puede requerir un texto nuevo, no una traducción. Eso es [transcreación](/blog/hyperlocalisation-why-global-growth-needs-more-than-translation), y es una decisión que hay que tomar desde el principio, no descubrir durante la revisión.

## Paso 2: Deje lista su terminología antes de que nadie traduzca

La mayoría de los errores de localización de anuncios son terminológicos, no gramaticales: traducir el nombre del producto cuando debería mantenerse en inglés, usar la marca registrada de un competidor para una función genérica o volver a incluir en un mercado una afirmación que el departamento jurídico retiró el trimestre pasado.

Antes de localizar nada, asegúrese de que su glosario incluya:

- **Nombres de productos y funciones, y si se traduce cada uno.**
- **Traducciones aprobadas** para términos recurrentes de campañas como «prueba gratuita», «por tiempo limitado» y «regístrate».
- **Términos prohibidos, es decir, palabras que nunca deben aparecer en un mercado determinado.**
- **Eslóganes**, con una versión aprobada por mercado en lugar de una traducción nueva en cada campaña.

En Hyperlocalise, Iris consulta los mismos glosarios y la misma memoria de traducción que la aplicación web. Se aplican las traducciones aprobadas y se bloquean los términos prohibidos en los textos que aparecen en pantalla y en las instrucciones para generar imágenes. Si tus reglas están en un manual de marca o en un documento de cumplimiento, súbelo como [guía](/product/guidelines) y comprueba que los textos las cumplan. Encontrarás más información sobre la gestión y el cumplimiento en [Cómo mantener una voz de marca y una terminología coherentes en todos los mercados](/blog/how-to-keep-brand-voice-and-terminology-consistent-across-markets).

## Paso 3: Localiza el texto dentro de la imagen

Hay dos puntos de partida y cada uno requiere un enfoque diferente.

### Tienes una imagen terminada

Este es el caso más habitual. Tienes un PNG o JPEG aplanado de una agencia o una herramienta de diseño, y el texto está integrado en la imagen.

En Iris, el flujo es :

1. **Abre la imagen como creativo.**
2. **Lee el texto de la imagen.** Iris localiza cada fragmento de texto y registra dónde aparece, para que obtengas el titular, la oferta, la llamada a la acción y la letra pequeña como elementos separados.
3. **Traduzca y revise esos elementos** según su glosario y memoria de traducción. Revise el texto, no la imagen, lo que resulta más rápido y fácil de compartir con los revisores de cada mercado.
4. **Localiza la imagen para cada mercado.** Iris redibuja el texto aprobado en la misma posición y estilo, manteniendo la fotografía, el producto y la composición tal como estaban.

Cada resultado se guarda como la versión de la pieza creativa de ese mercado y se muestra junto al original, para que puedas comparar los mercados en paralelo. No se necesita ningún archivo con capas ni una imagen de fondo limpia.

### Lo está diseñando desde cero.

Si la pieza creativa aún no existe, crea la original en Iris a partir de un brief. Incluye los colores de marca, la tipografía que utilizas, la composición, el texto exacto entre comillas, y el logotipo y las imágenes del producto como referencias. Después, localízala de la misma forma.

Redacte el texto original teniendo en cuenta la localización:

- **Mantén el titular breve.** Cada palabra que elimines en inglés ahorra aún más en alemán.
- **No unas fragmentos de texto.** «Ahorra» + «20 %» + «hoy» no funciona en idiomas con un orden de palabras diferente. Escribe la frase completa.
- **Deje espacio.** Prevea alrededor de un tercio más de espacio del que necesita el inglés.

Si la creatividad se va a publicar en muchos mercados y va a cambiar a menudo, considera usar capas de texto editables en lugar de incluir el texto en la imagen. El texto editable se puede modificar y se traduce como cualquier otro mensaje.

## Paso 4: Comprueba el diseño en todos los mercados

Este es el paso que los equipos se saltan, y es el que los clientes notan.

Las traducciones varían en longitud. El alemán, el finés y el francés suelen ocupar entre un 20 y un 35 % más que el inglés. El chino y el japonés son más breves, lo que puede dejar espacios vacíos poco estéticos. El árabe y el hebreo se leen de derecha a izquierda, por lo que los diseños alineados a la izquierda quedan mal. El tailandés, el japonés y el chino parten las líneas sin espacios, así que los saltos de línea pueden aparecer en lugares inesperados.

Para cada mercado, comprueba:

| Comprobación | Qué buscar |
| --- | --- |
| **Desbordamiento** | Texto cortado, que sobresale del borde o se solapa con el producto |
| **Saltos de línea** | Palabras sueltas en la última línea, o saltos que dividen un nombre de marca o un precio |
| **Dirección** | Texto de derecha a izquierda alineado a la derecha o centrado, manteniendo el equilibrio de la composición |
| **Fuentes** | Caracteres que faltan (cuadros vacíos) o una fuente de sustitución que no coincide con la marca |
| **Números** | Precios, porcentajes y fechas escritos según las convenciones de ese mercado |
| **Adecuación** | Texto que sigue siendo lo bastante breve como para leerse en el segundo de atención que suele conseguir un anuncio en redes sociales |

Iris detecta estos problemas, y puede previsualizar cada mercado a tamaño completo antes de aprobarlo. Para las campañas de larga duración, realice las mismas comprobaciones que haría en una [auditoría de localización de sitios web](/blog/what-is-a-website-localisation-audit), ya que se aplica la misma idea a los recursos creativos.

## Paso 5: Revisión con personas que conocen el mercado

La IA te ayuda a crear un primer borrador sólido para cualquier mercado. Aun así, una persona que conozca el mercado debería aprobar todo lo que pagues por mostrar a los clientes.

Agiliza la revisión:

- **Envíe a los revisores el texto y la imagen renderizada**, no una hoja de cálculo con cadenas sin contexto.
- **Haz preguntas específicas.** ¿Suena natural el titular ? ¿Está clara la oferta ? ¿Hay algo que no encaje con la marca o resulte arriesgado ?
- **Corrige los problemas desde el origen.** Si un término es incorrecto, corrígelo en el glosario en lugar de hacerlo en una sola imagen, para que todos los recursos posteriores lo incluyan correctamente.
- **Guarda las aprobaciones.** Cuando un mercado da su aprobación, el espacio de trabajo recuerda el texto aprobado, para que la próxima campaña parta de él en lugar de empezar desde cero.

## Paso 6: Exportar y medir por mercado

Exporta solo los mercados aprobados. Asigna a los archivos un nombre que incluya el concepto, el tamaño y el idioma para que los compradores de medios no suban el banner en francés al conjunto de anuncios en alemán.

Después, trata la localización como algo que puedes medir. Compara el porcentaje de clics y las conversiones de cada mercado con los de un grupo de control que solo haya recibido una traducción, o con los resultados de la campaña anterior. Si un mercado obtiene peores resultados, ahora puedes cambiar el texto creativo en cuestión de minutos, en lugar de días. Ahí es donde la [experimentación por mercados](/use-cases/market-experimentation) empieza a ser práctica.

## Una lista de comprobación para tu próxima campaña

- [ ] Mercados enumerados como códigos de configuración regional, con registro, oferta y textos legales para cada uno
- [ ] Se ha decidido si traducir o reescribir los titulares y eslóganes.
- [ ] El glosario incluye nombres de productos, términos recurrentes de campañas y términos prohibidos.
- [ ] Texto redactado de forma breve, en frases completas y con margen para ampliarlo.
- [ ] Texto de la imagen leído, traducido y revisado según el glosario
- [ ] Todos los mercados se han previsualizado para comprobar el desbordamiento, los saltos de línea, la dirección, las fuentes y los números
- [ ] Aprobado por un revisor que conoce cada mercado
- [ ] Aprobaciones guardadas para que la próxima campaña se base en ellas
- [ ] Archivos nombrados por concepto, tamaño y configuración regional; resultados registrados por mercado

## Pruébalo con un activo

No tienes que cambiar todo el proceso de tus campañas para notar la diferencia. Elige un banner que vayas a publicar este mes y un mercado que lleves tiempo dejando para más adelante. Localízalo en Iris, comprueba la maquetación y compara el resultado y el tiempo que te ha llevado con tu proceso actual.

Iris se puede descargar gratis para Mac, y la generación utiliza créditos de IA incluidos en los planes de pago desde 20 $ al mes. Lee la [publicación de lanzamiento de Iris](/blog/introducing-iris-ai-localisation-engine-for-multilingual-assets) para conocer todos los detalles, descubre el caso de uso de [localización de creatividades publicitarias y para redes sociales](/use-cases/ad-creative-localisation) o **[descarga Iris](/iris)** y empieza con tu próxima campaña.
