#set document(title: "Aseguramiento de la calidad de software con verificaciones automáticas en un equipo pequeño", author: "Equipo CampusUNSA")
#set page(paper: "a4", margin: (x: 1.6cm, top: 1.8cm, bottom: 2cm), numbering: "1")
#set text(font: "TeX Gyre Termes", size: 10pt, lang: "es")
#set par(justify: true, leading: 0.52em, first-line-indent: 1em, spacing: 0.6em)
#set heading(numbering: "I.A.")
#show heading.where(level: 1): it => block(above: 1em, below: 0.6em, width: 100%, align(center, text(size: 10pt, weight: "regular", smallcaps(if it.numbering != none [#counter(heading).display("I.") #h(0.3em) #it.body] else [#it.body]))))
#show heading.where(level: 2): it => block(above: 0.8em, below: 0.5em, text(style: "italic", weight: "regular", [#counter(heading).display((..n) => numbering("A.", n.pos().last())) #h(0.3em) #it.body]))
#show figure.where(kind: table): set figure(supplement: "TABLA", numbering: "I")
#show figure.where(kind: table): set figure.caption(position: top)
#show figure.caption: set text(size: 8pt)
#show figure.where(kind: image): set figure(supplement: "Fig.")
#set table(stroke: (x, y) => (top: if y <= 1 { 0.5pt } else { 0pt }, bottom: 0.5pt), inset: (x: 3pt, y: 2.6pt), align: left)
#show table: set text(size: 8pt)
#set list(indent: 0.5em)
#set enum(indent: 0.5em)

#let author(n, a) = align(center)[#text(size: 10pt, n) \ #text(size: 9pt, style: "italic", a) \ #text(size: 9pt)[Arequipa, Perú]]

#align(center, par(justify: false, text(size: 20pt)[Aseguramiento de la calidad de software con verificaciones automáticas en un equipo pequeño: estudio de caso de CampusUNSA según ISO/IEC 25010]))
#v(0.4cm)
#grid(columns: (1fr,) * 2, row-gutter: 0.3cm,
  author[Juan Diego Gutierrez Ccama][UNSA-FIPS-EPIS],
  author[Adrian Issac Mamani Quispe][UNSA-FIPS-EPIS],
  author[Ricardo Mauricio Chambilla Perca][UNSA-FIPS-EPIS],
  author[Dennis Javier Quispe Saavedra][UNSA-FIPS-EPIS],
)
#v(0.5cm)

#columns(2, gutter: 0.6cm)[
#set text(size: 9pt, weight: "bold")
#par(first-line-indent: 0pt)[_Resumen_—Los equipos pequeños de desarrollo rara vez cuentan con un área de aseguramiento de la calidad, por lo que la calidad depende de cómo se define, se mide y se verifica dentro del propio proceso. Este artículo presenta cómo se aseguró la calidad de CampusUNSA, una plataforma web progresiva y asistente por mensajería que reúne tareas, horario y trámites del estudiante de la Universidad Nacional de San Agustín. Se adoptó ISO/IEC 25010 como modelo de calidad, con un criterio medible y un umbral para siete características, y un proceso basado en desarrollo guiado por pruebas, definiciones de listo y de terminado, y siete verificaciones automáticas en integración continua. Mediante un estudio de caso único con 82 incidencias, 82 pull requests y 91 ejecuciones de integración continua en la rama principal, se observó una cobertura de ramas de 84,33 %, 844 pruebas automatizadas en verde, un percentil 95 de 186 ms con 1 000 usuarios simulados y seis defectos registrados, los de seguridad cerrados en menos de 20 minutos. Seis de los siete umbrales se cumplieron; la adecuación funcional (17 de 19 historias) depende del piloto en curso. Se concluye que los criterios de calidad se sostienen con mayor regularidad cuando se expresan como verificaciones automáticas que bloquean la integración, y se proponen mejoras para los controles que aún son manuales.]

#par(first-line-indent: 0pt)[_Palabras clave_—calidad de software, ISO/IEC 25010, aseguramiento de la calidad, pruebas automatizadas, integración continua, desarrollo guiado por pruebas, métricas de calidad]
#set text(size: 10pt, weight: "regular")

= Introducción

La calidad de un producto de software no se agrega al final: se define en los requisitos, se construye en el proceso y se demuestra con evidencia. En equipos pequeños, sin un área dedicada de aseguramiento de la calidad, esta responsabilidad recae en los mismos desarrolladores, y los controles que dependen solo de su disciplina tienden a debilitarse cuando se acerca la entrega.

CampusUNSA responde a una necesidad concreta: el estudiante consulta sus entregas en Google Classroom y en Moodle, y resuelve horarios y trámites en ventanilla. Se estimó que una consulta presencial toma 40 minutos, frente a unos 2 minutos cuando se resuelve de forma digital. Que ese beneficio sea real depende de atributos de calidad: que la información sea correcta, que el sistema responda rápido en las horas punta, que proteja los datos institucionales y que funcione sin conexión.

El *objetivo general* es describir y evaluar cómo se aseguró la calidad de CampusUNSA mediante un modelo de calidad con criterios medibles y un proceso de verificación automatizado. Los objetivos específicos son:

+ *OE1.* Definir un modelo de calidad basado en ISO/IEC 25010 con criterios medibles, umbrales y trazabilidad hacia los requisitos.
+ *OE2.* Implementar un proceso de aseguramiento con roles, definiciones de listo y de terminado, y verificaciones automáticas.
+ *OE3.* Evaluar los resultados de pruebas, rendimiento, defectos y aceptación frente a los umbrales definidos.
+ *OE4.* Identificar oportunidades de mejora del propio proceso de calidad.

De ellos se derivan tres preguntas: *PI1.* ¿En qué medida el producto alcanzó los umbrales de calidad definidos? *PI2.* ¿Qué prácticas permitieron detectar y corregir defectos a tiempo? *PI3.* ¿Qué controles del proceso requieren reforzarse?

= Marco de referencia

== Modelos de calidad

ISO/IEC 25010 [1] define la calidad del producto mediante características como adecuación funcional, eficiencia de desempeño, compatibilidad, usabilidad, fiabilidad, seguridad, mantenibilidad y portabilidad, y la serie ISO/IEC 25000 propone medirlas con métricas cuantitativas. CMMI [2], en cambio, evalúa la madurez de los procesos de una organización. Para un equipo de cuatro personas que evalúa un producto, el primero resulta más pertinente.

== Pruebas y verificación continua

ISO/IEC/IEEE 29119 [3] organiza las pruebas en procesos, documentación y técnicas. El desarrollo guiado por pruebas (TDD) escribe primero la prueba que falla y luego el código que la satisface [4]. La integración continua ejecuta esas pruebas en cada cambio; Vasilescu et al. [5] la asociaron con mayor productividad sin pérdida visible de calidad, y Humble y Farley [6] proponen tratar cada verificación como una etapa que puede detener la entrega. La revisión de código aporta, además de la detección de defectos, transferencia de conocimiento [7].

== Seguridad y riesgo

OWASP Top 10 [8] incluye la falsificación de solicitudes del lado del servidor (SSRF) y la exposición de información como riesgos frecuentes en aplicaciones web. Boehm [9] distingue entre evaluar un riesgo y controlarlo efectivamente, distinción que se aplica a la prueba de rendimiento continua descrita más adelante.

= Caso de estudio

CampusUNSA consta de una aplicación web progresiva (Next.js 14), una API (FastAPI), PostgreSQL 16, Redis 7 y una pasarela de WhatsApp, con integración a Google Classroom, Moodle y Telegram (Fig. 1). El equipo planificó 19 historias de usuario en nueve sprints semanales, del 7 de octubre al 9 de diciembre de 2026, a partir de una matriz de 40 requisitos priorizados con MoSCoW y cinco requisitos no funcionales (NFR-01 a NFR-05).

#figure(image("articulo_img/arquitectura.png", width: 100%), caption: [Arquitectura del producto: cinco contenedores Docker y servicios externos.])

= Metodología

Se realizó un estudio de caso único y descriptivo, según Runeson y Höst [10]. Las fuentes fueron los metadatos del repositorio en GitHub (82 incidencias, 82 pull requests integrados y 91 ejecuciones de integración continua en la rama principal), los registros de la última ejecución exitosa, la especificación de requisitos, el plan de sprints, la solicitud de cambio CR-01 y los reportes de carga, con corte al 15 de diciembre de 2026. Siguiendo a Kalliamvakou et al. [11], los datos de GitHub se contrastaron con los documentos del proyecto.

== Modelo de calidad (OE1)

Para cada característica de ISO/IEC 25010 relevante para el producto se definió un criterio medible, un umbral y el instrumento que lo verifica (Tabla I). Los umbrales provienen de los requisitos no funcionales y de la definición de terminado.

#figure(table(columns: (auto, 1fr, auto),
  table.header([*Característica*], [*Criterio medible*], [*Umbral*]),
  [Mantenibilidad], [Cobertura de líneas y ramas del backend (pytest)], [≥ 80 %],
  [Seguridad], [Cobertura del control de acceso; dominio institucional; vigencia de OTP], [≥ 90 %; 403; 300 s],
  [Eficiencia], [p95 por ruta con 1 000 usuarios (Locust)], [< 300 ms; 0 % 5xx],
  [Fiabilidad], [Ejecuciones exitosas de CI en la rama principal], [Rama desplegable],
  [Adecuación funcional], [Historias con criterios Gherkin demostrados], [100 % de v1.0],
  [Usabilidad], [WCAG 2.1 AA, 360 px, seis estados de datos], [Sin fallos],
  [Portabilidad], [Entorno reproducible con un comando], [Sin fallos],
), caption: [Modelo de calidad del producto según ISO/IEC 25010]))

La trazabilidad sigue la cadena requisito → historia → criterio de aceptación (Dado-Cuando-Entonces) → prueba automática → evidencia en el pull request y en la integración continua.

== Proceso de aseguramiento (OE2)

La definición de listo exige valor, criterios Gherkin, contratos externos y responsables (líder y revisor). La definición de terminado exige pruebas en verde, cobertura ≥ 80 %, cero errores de linter, revisión del pull request, criterios demostrados y, desde la solicitud CR-01, la prueba de carga. Todo defecto se reproduce primero con una prueba que falla. Las reglas se centralizan en un único archivo que también siguen los asistentes de IA usados por el equipo.

Las verificaciones automáticas se agrupan en siete puertas (Tabla II), que se ejecutan en local con un script de verificación y en GitHub Actions.

#figure(table(columns: (auto, 1fr, auto),
  table.header([*Puerta*], [*Herramienta*], [*Falla si*]),
  [Estática], [Ruff, ESLint, TypeScript estricto], [Hay errores],
  [Unitaria], [pytest con cobertura de ramas], [< 80 % o < 90 % RBAC],
  [Componentes], [Vitest, React Testing Library], [Falla una prueba],
  [Navegador], [Playwright, 360 y 768 px, claro y oscuro], [Falla un flujo],
  [Rendimiento], [Locust, 1 000 usuarios, 5 min], [p95 ≥ 300 ms o 5xx],
  [Seguridad], [CodeQL, revisión de dependencias, Dependabot], [Alerta alta],
  [Higiene], [Commits convencionales, directivas de UI], [Viola una regla],
), caption: [Verificaciones automáticas del proceso])

== Indicadores

Se midieron la cobertura de ramas, el número de pruebas por nivel, la tasa de éxito de la integración continua, el p95 por ruta, el número de defectos y su tiempo de cierre, y la proporción de historias aceptadas.

= Resultados

== Cumplimiento de los umbrales (PI1)

La Tabla III contrasta cada umbral con el valor observado. Seis de las siete características alcanzaron su umbral. La adecuación funcional llega a 17 de 19 historias: las dos restantes, el piloto con 30 estudiantes y una historia candidata, están en curso.

#figure(table(columns: (auto, auto, 1fr),
  table.header([*Característica*], [*Umbral*], [*Observado*]),
  [Mantenibilidad], [≥ 80 %], [84,33 % (6 800 sentencias, 1 810 ramas)],
  [Seguridad], [≥ 90 %], [100 % en control de acceso (45 pruebas)],
  [Eficiencia], [< 300 ms], [Peor p95 de 186 ms; 0 % 5xx],
  [Fiabilidad], [Desplegable], [83 de 91 ejecuciones exitosas],
  [Adecuación], [100 %], [17 de 19 historias (piloto en curso)],
  [Usabilidad], [Sin fallos], [Puerta de UI aprobada],
  [Portabilidad], [Sin fallos], [`docker compose up`],
), caption: [Umbrales de calidad y valores observados])

En la última ejecución en la rama principal pasaron 844 pruebas: 470 del backend, 261 de componentes en 47 archivos, 68 de navegador y 45 específicas del control de acceso.

== Detección y corrección de defectos (PI2)

*Rendimiento.* La solicitud CR-01 adelantó la prueba de carga del sprint 8 al sprint 3. El perfil simula 1 000 cuentas institucionales sobre las rutas reales (horario 40 %, Classroom 20 %, Moodle 20 %, tareas 20 %) en una red Docker aislada. La primera corrida reveló el agotamiento del pool de conexiones a PostgreSQL, corregido con seis sprints por delante.

*Seguridad y fiabilidad.* Se registraron seis defectos formales (Tabla IV). CodeQL detectó tres de seguridad, que se cerraron en menos de 20 minutos con una prueba de regresión. Una prueba inestable de latencia se corrigió sin desactivarla.

#figure(table(columns: (auto, 1fr, auto, auto),
  table.header([*N.º*], [*Defecto*], [*Origen*], [*Cierre*]),
  [75], [Excepciones expuestas en health check], [CodeQL], [9 min],
  [76], [ReDoS en el parser de tareas], [CodeQL], [11 min],
  [82], [Timeout de prueba del oráculo en CI], [CI], [10 min],
  [91], [SSRF en sincronización iCal], [CodeQL], [18 min],
  [123], [Detalle de tarea en móvil], [Revisión UI], [17 min],
  [137], [Hallazgos de auditoría del repositorio], [Auditoría], [3,3 días],
), caption: [Registro de defectos])

*Aceptación.* Se añadieron diez pruebas de caja negra con un estudiante de QA real y un backend descartable, sin respuestas simuladas: acceso institucional, creación y persistencia de tareas, completar y deshacer, horario y recuperación sin conexión. Ejecutadas en dos anchos y dos temas, pasaron 40 de 40.

== Oportunidades de mejora del proceso (PI3)

La revisión del proceso identificó tres puntos. La prueba de carga pasó a ejecución manual para acortar el pipeline en la etapa final. La revisión entre pares se realizó de manera informal y no quedó registrada en GitHub. Y el rediseño de interfaz amplió el tablero de 21 a 82 incidencias sin pasar por una solicitud de cambio.

= Discusión

*Lo automático se sostuvo con regularidad.* La cobertura, las pruebas y el análisis de seguridad se cumplieron durante todo el proyecto porque el pipeline los ejecutaba en cada cambio, en línea con lo reportado por Vasilescu et al. [5]. Medir la cobertura por ramas fue pertinente: los defectos de seguridad estaban en ramas de error (excepciones y entradas maliciosas).

*Medir temprano permitió corregir a tiempo.* CR-01 convirtió el riesgo de rendimiento en un control efectivo, en el sentido de Boehm [9]: el defecto apareció cuando aún había margen para corregirlo.

*Los controles manuales necesitan un mecanismo.* La revisión entre pares y la prueba de carga estaban en la definición de terminado, pero la rama principal no las exigía. Las mejoras propuestas son: (1) requerir una aprobación en la rama principal; (2) ejecutar la prueba de carga cada noche y antes de cada versión; y (3) registrar toda incidencia nueva con milestone, responsable y prioridad.

*Limitaciones.* Es un solo caso pequeño y los autores participaron en él. El rendimiento se midió en un entorno aislado y no representa la capacidad en producción. La calidad en uso aún no se ha medido con usuarios reales.

= Conclusiones

Se definió un modelo de calidad basado en ISO/IEC 25010 con siete criterios medibles y trazables (OE1), y un proceso con TDD, definiciones de listo y de terminado y siete verificaciones automáticas (OE2). El producto alcanzó seis de siete umbrales, con 84,33 % de cobertura, 844 pruebas en verde y un p95 de 186 ms con 1 000 usuarios (OE3, PI1). La prueba de carga temprana y el análisis estático detectaron defectos de rendimiento y seguridad a tiempo (PI2). Los controles que conviene reforzar son la revisión registrada y la prueba de carga periódica (OE4, PI3).

Como trabajo futuro se propone ejecutar el piloto con 30 estudiantes para medir la calidad en uso (tareas a tiempo y consultas resueltas), automatizar los controles manuales identificados y repetir la medición de rendimiento en el entorno de producción.

#heading(numbering: none)[Disponibilidad de datos]

Código, incidencias, pull requests, CR-01 y reportes de prueba: https://github.com/MarcoXMarquez/CampusUNSA.

#heading(numbering: none)[Referencias]

#set text(size: 8pt)
#set par(first-line-indent: 0pt, hanging-indent: 1.6em, spacing: 0.45em)
[1] ISO/IEC 25010:2023, _Systems and software engineering — Systems and software Quality Requirements and Evaluation (SQuaRE) — Product quality model_. Ginebra: ISO, 2023.

[2] CMMI Institute, _CMMI Model V2.0_. Pittsburgh, PA, EE. UU., 2018.

[3] ISO/IEC/IEEE 29119-1:2022, _Software and systems engineering — Software testing — Part 1: General concepts_. Ginebra: ISO, 2022.

[4] K. Beck, _Test-Driven Development: By Example_. Boston, MA, EE. UU.: Addison-Wesley, 2002.

[5] B. Vasilescu, Y. Yu, H. Wang, P. Devanbu y V. Filkov, "Quality and productivity outcomes relating to continuous integration in GitHub," en _Proc. ESEC/FSE_, 2015, pp. 805–816.

[6] J. Humble y D. Farley, _Continuous Delivery_. Upper Saddle River, NJ, EE. UU.: Addison-Wesley, 2010.

[7] A. Bacchelli y C. Bird, "Expectations, outcomes, and challenges of modern code review," en _Proc. 35th Int. Conf. Softw. Eng. (ICSE)_, 2013, pp. 712–721.

[8] OWASP Foundation, _OWASP Top 10:2021_, 2021. [En línea]. Disponible en: https://owasp.org/Top10/

[9] B. W. Boehm, "Software risk management: Principles and practices," _IEEE Softw._, vol. 8, n.º 1, pp. 32–41, 1991.

[10] P. Runeson y M. Höst, "Guidelines for conducting and reporting case study research in software engineering," _Empirical Softw. Eng._, vol. 14, n.º 2, pp. 131–164, 2009.

[11] E. Kalliamvakou et al., "The promises and perils of mining GitHub," en _Proc. 11th Working Conf. Mining Softw. Repositories (MSR)_, 2014, pp. 92–101.
]

#pagebreak()
#set text(size: 10pt)
#align(center, smallcaps[Anexo. Evidencias de interfaz del producto])
#v(0.4cm)
#grid(columns: (1fr,) * 4, gutter: 0.4cm,
  figure(image("articulo_img/tareas.png", height: 9cm), caption: [Tareas por urgencia]),
  figure(image("articulo_img/horario.png", height: 9cm), caption: [Horario]),
  figure(image("articulo_img/asistente.png", height: 9cm), caption: [Asistente: consultas]),
  figure(image("articulo_img/tramite.png", height: 9cm), caption: [Trámite guiado]),
)
#v(0.3cm)
#text(size: 9pt)[Nota: evidencia de interfaz verificada con las pruebas de la Sección V; la validación con usuarios finales forma parte del piloto en curso.]
