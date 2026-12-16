#let red = rgb("#A8142C")
#let ink = rgb("#0F172A")
#let mute = rgb("#526070")
#let line-c = rgb("#D8DEE6")
#let soft = rgb("#F4F6F9")
#let gray-c = rgb("#7B8794")
#let blush = rgb("#FCEFF1")

#set document(title: "CampusUNSA: gestión del proyecto", author: "Equipo CampusUNSA")
#set page(width: 33.867cm, height: 19.05cm, margin: (x: 1.8cm, top: 1.4cm, bottom: 1.5cm), fill: white)
#set text(font: "Inter", size: 17pt, fill: ink, lang: "es")
#set par(leading: 0.62em)

#let slide(title, source, body) = page(
  footer: context [
    #set text(size: 11pt, fill: mute)
    #grid(columns: (1fr, auto), [Evidencia: #source], [#counter(page).display()])
  ],
)[
  #block(height: 1.75cm, width: 100%, text(size: 25.5pt, weight: "bold", title))
  #body
]
#let m(body) = text(fill: mute, body)
#let big(n, label, c: ink) = [
  #text(size: 38pt, weight: "bold", fill: c, n)
  #v(-0.75em)
  #text(size: 15pt, fill: mute, label)
]
#let tbl(cols, ..cells) = table(
  columns: cols, stroke: (x, y) => (bottom: 0.7pt + line-c), inset: (x: 0.2cm, y: 0.27cm), align: left + horizon, ..cells
)
#let th(b) = text(size: 13pt, weight: "bold", fill: mute, b)

// 1
#page(margin: 0pt)[
  #place(top, image("assets/campusunsa-banner-light.png", width: 100%))
  #place(bottom + left, dx: 2cm, dy: -1.5cm)[
    #text(size: 33pt, weight: "bold")[Gestión híbrida de un proyecto de software]
    #v(-0.5em)
    #text(size: 16pt, fill: mute)[Gestión de Proyecto de Software · UNSA, FIPS, EPIS · Diciembre de 2026]
    #v(-0.1em)
    #text(size: 14pt)[Italo Ccoscco Alvis · Alejandro Alfonso Huacasi · Marco Marquez Herrera · Ricardo Chambilla Perca]
  ]
]

// 2
#slide([La orientación universitaria obliga al estudiante a ir a ventanilla], [Laboratorio 3, secciones 1 y 2 (AS-IS y TO-BE). Los tiempos son estimaciones de escenario, no mediciones.])[
  #grid(columns: (1.25fr, 1fr), gutter: 1.6cm,
    [
      *Tiempo por consulta cubierta, en minutos*
      #v(0.3cm)
      #let seg(w, c, t, tc: white) = box(width: w, height: 1.5cm, fill: c, align(center + horizon, text(size: 14pt, fill: tc, t)))
      #m[Hoy: consulta presencial, 40 min]
      #v(-0.3cm)
      #stack(dir: ltr, spacing: 2pt, seg(5.1cm, red, "Llegar 13"), seg(5.9cm, red, "Cola 15"), seg(4.7cm, gray-c, "Atención 12"))
      #v(0.35cm)
      #m[Propuesta: consulta digital, 2 min]
      #v(-0.3cm)
      #seg(0.785cm, red, "2")
      #v(0.5cm)
      #block(fill: soft, inset: 0.5cm, radius: 4pt, width: 100%)[
        Con 70 % de consultas resueltas y 120 min de espera en las derivadas, el promedio global baja solo de 40 a *37,4 min*. El beneficio depende de la cobertura.
      ]
    ],
    [
      *Usuarios*
      - Estudiantes: entregas dispersas entre Classroom y Moodle, horarios y trámites.
      - Secretaría: consultas repetidas y excepciones.
      #v(0.4cm)
      *Qué sustenta la necesidad*
      - Encuesta a compañeros de primer y segundo año: la mayoría consulta en secretaría.
      #v(0.4cm)
      *Qué falta validar*
      - La encuesta no conserva muestra ni porcentajes.
      - Medir 30 consultas antes y 30 durante el piloto.
    ])
]

// 3
#slide([El proyecto es viable como venta institucional, no como suscripción], [Laboratorio 3, sección 5.4 y anexos de costos. La proyección usa las mismas tarifas y supone cobrar las nueve semanas.])[
  #grid(columns: (1fr, 1.35fr), gutter: 1.6cm,
    [
      *Propuesta de valor*
      #v(0.1cm)
      Un solo lugar para tareas, horario, trámites y reglamentos, disponible en la web instalable y en mensajería, también sin conexión.
      #v(0.5cm)
      *Beneficios*
      - Estudiante: menos traslados y plazos visibles.
      - Secretaría: tickets solo para excepciones.
      - Universidad: acceso restringido a cuentas institucionales.
    ],
    [
      #tbl((1.5fr, 1fr, 1fr),
        th[Concepto], th[Plan base: 5 semanas], th[Proyección: 9 semanas],
        [Trabajo del equipo], [S/ 10 000], [S/ 18 000],
        [Provisiones y contingencia], [S/ 287,50], [S/ 373,75],
        [*Costo valorizado*], [*S/ 10 287,50*], [*S/ 18 373,75*],
        [Precio sugerido, sin IGV], [S/ 12 900], [S/ 23 000 aprox.],
      )
      #v(0.35cm)
      #block(fill: blush, inset: 0.5cm, radius: 4pt, width: 100%)[
        Con 1 000 usuarios, la suscripción deja S/ 39 al mes: recuperar el plan base tomaría unos *22 años*. Por eso el modelo es una implementación pagada por la institución.
      ]
    ])
]

// 4
#slide([Combinamos líneas base predictivas con ejecución ágil], [docs/planning, docs/requirements, GitHub Projects 5, Laboratorio 3. Áreas según PMI, PMBOK Guide, 6.ª ed., 2017.])[
  #set text(size: 15.5pt)
  El plan parte del Laboratorio 3, "Secretario Jorge": seis semanas en tres sprints. Al unirlo con la plataforma académica, lo replanificamos en nueve sprints semanales.
  #v(0.1cm)
  #table(columns: (5.2cm, 1.5fr, 1fr), stroke: (x, y) => (bottom: 0.7pt + line-c), inset: (x: 0.2cm, y: 0.235cm), align: left + horizon,
    th[Área de gestión], th[Práctica aplicada], th[Artefacto],
    [*Integración*], [Control formal de cambios], [Solicitud CR-01],
    [*Alcance*], [Requisitos atómicos, MoSCoW, historias de usuario], [SRS y matriz de 40 requisitos],
    [*Cronograma*], [Nueve sprints de una semana con hitos], [Plan de sprints y milestones],
    [*Costos*], [Estimación por recurso y 15 % de contingencia], [Presupuesto del Laboratorio 3],
    [*Calidad*], [Definición de listo y de terminado, TDD, integración continua], [Script de verificación y GitHub Actions],
    [*Recursos*], [Líder y revisor asignados por historia], [Matriz de responsabilidades],
    [*Comunicaciones*], [Tablero Kanban y revisión prevista cada miércoles], [GitHub Projects y wiki],
    [*Adquisiciones*], [Software libre y planes gratuitos, sin contratos], [Desglose de costos],
    [*Riesgos*], [Probabilidad, impacto, responsable y respuesta], [Registro de diez riesgos],
    [*Interesados*], [Matriz de poder e interés], [Registro de doce interesados],
  )
]

// 5
#slide([De 40 requisitos candidatos, 16 formaron el alcance comprometido], [requirements-matrix.xlsx; SRS, secciones 2 a 4; agile-sprint-plan.md, sección 2.])[
  #let bar(w, c, n, t) = box(width: w, height: 1.7cm, fill: c, inset: 0.3cm, align(left + horizon, text(fill: white)[#text(size: 24pt, weight: "bold", n) #h(0.15cm) #text(size: 14pt, t)]))
  #stack(dir: ltr, spacing: 2pt, bar(12.05cm, red, "16", "Queda: alcance v1.0"), bar(9.8cm, rgb("#5B6676"), "13", "Puede ser: candidatos"), bar(8.28cm, gray-c, "11", "Se va: excluidos"))
  #v(0.55cm)
  *Estructura de desglose del trabajo*
  #v(0.1cm)
  #let wp(n, t, d) = block(fill: soft, inset: 0.35cm, radius: 4pt, width: 100%, height: 4.7cm)[
    #text(size: 13pt, fill: red, weight: "bold", n) \ #text(size: 15pt, weight: "bold", t)
    #v(-0.1cm)
    #text(size: 13pt, fill: mute, d)
  ]
  #grid(columns: (1fr,) * 6, gutter: 0.3cm,
    wp("1 · S1", "Fundación", "Docker, integración continua, arquitectura"),
    wp("2 · S2", "Identidad", "Acceso institucional y roles"),
    wp("3 · S3-S4", "Núcleo académico", "Classroom, tablero, horario, modo sin conexión"),
    wp("4 · S5-S6", "Mensajería", "Vinculación, WhatsApp, lenguaje natural"),
    wp("5 · S7", "Orientación", "Trámites y tickets de secretaría"),
    wp("6 · S8-S9", "Cierre", "Reglamentos, carga, piloto y versión 1.0"),
  )
  #v(0.25cm)
  Se excluyó lo que dependía de terceros: carnet en torniquetes, aforo del comedor e integración con SISUNSA.
]

// 6
#slide([El plan integró seis paquetes, nueve semanas y cuatro integrantes], [agile-sprint-plan.md; Laboratorio 3, sección 5. El presupuesto original cubría seis semanas.])[
  #grid(columns: (1.75fr, 1fr), gutter: 1.3cm,
    [
      #let u = 1.48cm
      #let row(t, s, n, d) = (text(size: 14.5pt, t), box(width: 9 * u, height: 0.85cm)[
        #for i in range(10) { place(dx: i * u, std.line(angle: 90deg, length: 0.85cm, stroke: 0.5pt + line-c)) }
        #place(dx: s * u, dy: 0.1cm, rect(width: n * u - 2pt, height: 0.65cm, fill: red, radius: 2pt))
        #place(dx: s * u, dy: 0.1cm, box(width: n * u, height: 0.65cm, align(center + horizon, text(size: 12pt, fill: white, d))))
      ])
      #grid(columns: (3.9cm, auto), row-gutter: 0.28cm, align: left + horizon,
        [], stack(dir: ltr, ..range(1, 10).map(i => box(width: u, align(center, text(size: 13pt, fill: mute)[S#i])))),
        ..row("Fundación", 0, 1, "1"), ..row("Identidad", 1, 1, "2"), ..row("Académico", 2, 2, "4"),
        ..row("Mensajería", 4, 2, "4"), ..row("Orientación", 6, 1, "2"), ..row("Cierre", 7, 2, "6"),
        [], box(width: 9 * u)[#set text(size: 13pt, fill: mute); 7 oct #h(1fr) 11 nov #h(1fr) 9 dic],
      )
      #v(0.2cm)
      #text(size: 14pt, fill: mute)[El número indica las historias planificadas por paquete: 19 en total.]
      #v(0.15cm)
      *Dependencia principal:* identidad antes que datos académicos; vinculación de canal antes que tareas por mensajería.
    ],
    [
      *Recursos*
      - Cuatro integrantes.
      - Cada historia con líder y revisor.
      #v(0.35cm)
      *Presupuesto de desembolso*
      #tbl((1fr, auto),
        [Provisiones], [S/ 250,00],
        [Contingencia, 15 %], [S/ 37,50],
        [*Línea base, 6 semanas*], [*S/ 287,50*],
        [Tope del equipo], [S/ 300,00],
        [Proyección, 9 semanas], [#text(fill: red, weight: "bold")[S/ 373,75]],
      )
      #v(0.1cm)
      Al ampliar el plazo no reestimamos el costo: es una brecha de integración.
    ])
]

// 7
#slide([Los riesgos previstos orientaron decisiones de alcance y diseño], [Laboratorio 3, secciones 3.1 y 5.3; SRS, sección 4; incidencias 3, 14, 42 y 144.])[
  #grid(columns: (1fr, 2.1fr), gutter: 1.1cm,
    [
      *Interesados: poder e interés*
      #v(0.1cm)
      #set text(size: 13.5pt)
      #let q(t, d, f) = block(fill: f, width: 100%, height: 4.4cm, inset: 0.3cm, radius: 4pt)[*#t* \ #v(-0.1cm) #d]
      #grid(columns: (1fr, 1fr), gutter: 0.2cm,
        q("Mantener satisfecho", "Meta, Telegram, docente", soft), q("Gestionar de cerca", "Secretaría, dirección, TI, equipo", blush),
        q("Monitorear", "Tutores, comunidades libres", soft), q("Mantener informado", "Estudiantes", soft))
      #m[Arriba, mayor poder. A la derecha, mayor interés.]
    ],
    [
      #set text(size: 14.5pt)
      #tbl((1.15fr, 0.75fr, 1.75fr),
        th[Riesgo], th[Prob. / impacto], th[Respuesta aplicada],
        [Bloqueo de apps inviable en móvil], [Alta / alto], [*Evitar:* el requisito 34 salió del alcance],
        [Respuestas incorrectas de IA], [Media / alto], [*Mitigar:* respuesta con cita oficial o derivación a secretaría],
        [Acceso a datos ajenos], [Media / alto], [*Mitigar:* control por roles, con cobertura mínima propia de 90 %],
        [Canal de WhatsApp no habilitado], [Media / alto], [*Contingencia:* Telegram y la web siguen disponibles],
        [Baja disponibilidad del equipo], [Media / alto], [*Vigilar:* hubo retraso en los sprints 4 a 6, sin causa registrada],
        [Cuellos de botella detectados tarde], [Añadido por CR-01], [*Mitigar:* prueba de carga adelantada al sprint 3],
      )
    ])
]

// 8
#slide([El avance cayó a 56 % en el sprint 5 y se recuperó en el sprint 7], [agile-sprint-plan.md frente a la fecha de cierre en GitHub Issues 1 a 19. Corte: 9 de diciembre de 2026.])[
  #grid(columns: (1.9fr, 1fr), gutter: 1.3cm,
    [
      *Historias acumuladas: planificadas y cerradas*
      #h(0.5cm) #box(width: 0.4cm, height: 0.4cm, fill: gray-c) #text(size: 14pt)[Plan] #h(0.3cm) #box(width: 0.4cm, height: 0.4cm, fill: red) #text(size: 14pt)[Real]
      #v(0.1cm)
      #let plan = (1, 3, 4, 7, 9, 11, 13, 18, 19)
      #let real = (2, 3, 5, 5, 5, 10, 13, 17, 17)
      #let k = 0.44cm
      #let b(v, c) = stack(dir: ttb, spacing: 0.1cm, align(center, text(size: 13pt, str(v))), rect(width: 0.82cm, height: v * k, fill: c, radius: (top: 3pt)))
      #grid(columns: (2.05cm,) * 9, align: center + bottom, row-gutter: 0.15cm,
        ..plan.zip(real).map(((p, r)) => stack(dir: ltr, spacing: 2pt, align(bottom, b(p, gray-c)), align(bottom, b(r, red)))),
        grid.cell(colspan: 9, std.line(length: 100%, stroke: 0.8pt + gray-c)),
        ..range(1, 10).map(i => text(size: 14pt)[S#i]),
        ..plan.zip(real).map(((p, r)) => text(size: 13pt, weight: if r < p { "bold" } else { "regular" }, fill: if r < p { red } else { mute })[#str(calc.round(r / p * 100)) %]),
      )
      #v(-0.05cm)
      #text(size: 14pt, fill: mute)[Porcentaje: índice de avance, historias cerradas entre planificadas. Al corte siguen abiertas las incidencias 16 y 18.]
    ],
    [
      #big("11 de 17", "historias cerradas dentro de su fecha")
      #v(0.35cm)
      #big("5 a 10 días", "de retraso en las otras seis: US-05 a US-09 y US-11", c: red)
      #v(0.35cm)
      *Análisis*
      - El sprint 4 cerró 11 incidencias cuando el plan inicial tenía 3.
      - US-10 se adelantó tres semanas y alivió el sprint 6.
    ])
]

// 9
#slide([Un cambio se gestionó formalmente; el crecimiento final, no], [change-request-cr01; incidencias 42 y 48; tablero github.com/users/MarcoXMarquez/projects/5 al 14 de diciembre de 2026.])[
  #grid(columns: (1fr, 1fr), gutter: 1.6cm,
    [
      *CR-01: prueba de carga continua*
      #tbl((auto, 1fr),
        th[Solicitud], [Verificar 1 000 usuarios en cada sprint, no solo al final],
        th[Impacto], [5 puntos iniciales y unos 2 por sprint],
        th[Decisión], [Proteger el sprint 2 e ingresar en el 3, que tenía capacidad],
        th[Línea base], [Nueva cláusula en la definición de terminado],
        th[Resultado], [Entregado el 28 de octubre],
      )
      #v(0.2cm)
      La primera corrida reveló agotamiento de conexiones a la base de datos. Se corrigió en el sprint 3, con seis sprints por delante.
    ],
    [
      *Alcance registrado en el tablero*
      #v(0.1cm)
      #let hb(w, c, n, t) = [#box(width: w, height: 1.1cm, fill: c, radius: (right: 3pt)) #h(0.2cm) #box(height: 1.1cm, align(horizon)[*#n*]) \ #v(-0.35cm) #m(text(size: 14pt, t)) #v(0.15cm)]
      #hb(3.1cm, gray-c, "21", "incidencias al iniciar, 7 de octubre")
      #hb(12.1cm, red, "82", "incidencias al cerrar el sprint 9: 77 terminadas y 5 en espera")
      #v(0.1cm)
      #block(fill: blush, inset: 0.5cm, radius: 4pt, width: 100%)[
        *34 incidencias se crearon desde el 3 de diciembre*, sobre todo rediseño y corrección, sin solicitud de cambio.
      ]
      #v(0.1cm)
      *Acción correctiva propuesta:* toda incidencia nueva ingresa con milestone, responsable y prioridad.
    ])
]

// 10
#slide([La calidad se automatizó, pero tres controles se debilitaron], [CI 47985591269 y 47011636297; PR 149; load-summary.json de US-05; revisiones de los PR en GitHub.])[
  #grid(columns: (1fr,) * 4, gutter: 0.6cm,
    big("84,33 %", "cobertura del backend; meta: 80 %"),
    big("470", "pruebas principales del backend aprobadas"),
    big("83 de 91", "ejecuciones de integración exitosas en main"),
    big("186 ms", "peor p95 con 1 000 usuarios; límite: 300 ms"),
  )
  #v(0.5cm)
  #tbl((1.1fr, 1.5fr, 1.4fr),
    th[Control previsto], th[Desviación encontrada], th[Acción correctiva propuesta],
    [Prueba de carga en cada cambio], [Desde el PR 149 es manual: se omitió en las últimas *34 ejecuciones* de main], [Restituirla como ejecución nocturna y exigirla antes de publicar],
    [Aprobación del revisor en cada PR], [Ninguna aprobación humana registrada en *82 PR* integrados], [Activar la aprobación obligatoria en la rama principal],
    [Documentos de plan al día], [Hoja de ruta y registro de cambios detenidos en el sprint 3], [Actualizarlos en el cierre de cada sprint],
  )
  #v(0.2cm)
  #text(size: 14pt, fill: mute)[La carga se midió en un entorno Docker aislado, con datos sintéticos y una petición cada 5 segundos por usuario. No equivale a la capacidad en producción.]
]

// 11
#slide([Propuesta de artículo: ¿qué controla realmente una gestión híbrida?], [Propuesta del equipo; resultados tomados de GitHub e integración continua. Manuscrito por redactar.])[
  #text(size: 18pt, style: "italic")[Gestión híbrida y controles automatizados de calidad en un proyecto universitario de software: estudio de caso de CampusUNSA]
  #v(0.25cm)
  #set text(size: 15.5pt)
  #tbl((4.4cm, 1fr),
    th[Problema], [Los equipos pequeños adoptan prácticas ágiles, pero pocas veces contrastan el plan con evidencia de ejecución.],
    th[Enfoque y método], [Estudio de caso único. Datos del repositorio entre el 7 de octubre y el 9 de diciembre: 82 incidencias, 82 PR integrados y 391 ejecuciones de integración continua.],
    th[Indicadores], [Índice de avance, desviación en días, crecimiento del alcance, cobertura, éxito de integración y cumplimiento de revisión.],
    th[Resultados], [Avance de 56 % a 100 % entre los sprints 5 y 7; 11 de 17 historias en fecha; alcance de 21 a 82; cobertura de 84,33 %.],
    th[Discusión], [Lo automatizado y obligatorio se cumplió. Lo que dependía de disciplina manual, como la revisión y el alcance, se degradó.],
    th[Limitaciones], [Un solo caso, autores participantes y sin medición de usuarios.],
    th[Referencias], [PMI, _PMBOK Guide_, 6.ª ed., 2017. Schwaber y Sutherland, _The Scrum Guide_, 2020. Runeson y Höst, _Empirical Software Engineering_ 14, 2009.],
  )
]

// 12
#slide([El producto funciona y se puede reproducir desde el repositorio], [docs/testing/evidence; README.md; CI 47985591269: pruebas de backend (470), frontend (261) y extremo a extremo (68).])[
  #let shot(p, t) = [#box(clip: true, radius: 8pt, stroke: 0.8pt + line-c, image("testing/evidence/" + p, height: 10.6cm)) #v(-0.25cm) #text(size: 13.5pt, t)]
  #grid(columns: (auto, auto, auto, auto, 1fr), gutter: 0.45cm,
    shot("us05/after-360-light.png", [Tareas por urgencia]),
    shot("horario-187/horario-390-light.png", [Horario y próxima clase]),
    shot("hybrid-rag-198/hugo-chat-390-light.png", [Asistente Hugo]),
    shot("campus-nav-191/nav-active-390-light.png", [Rutas en el campus]),
    [
      #set text(size: 15pt)
      *Entregables*
      - Web instalable, API y mensajería.
      - Requisitos, arquitectura y plan.
      - Wiki de 40 páginas.
      #v(0.2cm)
      *Reproducción*
      #set text(size: 12pt)
      #block(fill: soft, inset: 0.3cm, radius: 4pt, width: 100%)[
        `docker compose up -d` \ `./scripts/verify.sh`
      ]
    ])
  #v(0.05cm)
  #text(size: 14pt, fill: mute)[Next.js 14 · FastAPI · PostgreSQL 16 · Redis 7 · Evolution API. La captura de Tareas corresponde a la versión del sprint 4.]
]

// 13
#slide([Cerramos 17 de 19 historias; faltan el piloto y la versión 1.0], [GitHub Issues 1 a 19; milestones 5, 8 y 9; repositorio sin etiquetas de versión al 14 de diciembre de 2026.])[
  #grid(columns: (1.2fr, 1fr), gutter: 1.5cm,
    [
      *Entregables y estado de aceptación*
      #set text(size: 15pt)
      #tbl((1.1fr, 1.1fr, 1.3fr),
        th[Paquete], th[Incidencias], th[Estado],
        [Fundación], [1], [Cerrada],
        [Identidad], [2, 3], [Cerradas],
        [Núcleo académico], [4 a 7], [Cerradas],
        [Mensajería], [8 a 11], [Cerradas],
        [Orientación], [12, 13], [Cerradas],
        [Cierre], [14, 15, 17, 19], [Cerradas],
        [Cierre], [#text(fill: red)[*16, 18*]], [#text(fill: red)[*Abiertas*]],
      )
      #v(0.1cm)
      #m[Cerrada significa integrada y verificada por el equipo. Falta la aceptación formal de secretaría y estudiantes.]
    ],
    [
      *Para el cierre formal*
      + Piloto de cinco días con 30 estudiantes.
      + Acta de aceptación de los interesados.
      + Registro del gasto real.
      + Publicación de la versión 1.0.0.
      #v(0.4cm)
      *Lecciones aprendidas*
      - Adelantar el riesgo técnico dio tiempo para corregirlo.
      - Un control que no es obligatorio se abandona bajo presión.
      - Ampliar el plazo exige reestimar costo y alcance.
    ])
]
