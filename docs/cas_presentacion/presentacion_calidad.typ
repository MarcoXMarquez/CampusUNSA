#let red = rgb("#A8142C")
#let ink = rgb("#0F172A")
#let mute = rgb("#526070")
#let line-c = rgb("#D8DEE6")
#let soft = rgb("#F4F6F9")
#let gray-c = rgb("#7B8794")
#let blush = rgb("#FCEFF1")

#set document(title: "CampusUNSA: calidad de software", author: "Equipo CampusUNSA")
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

#let note(body, c: soft) = block(fill: c, inset: 0.45cm, radius: 4pt, width: 100%, body)
#let who(n) = text(size: 12pt, weight: "bold", fill: red, upper(n))

// 1
#page(margin: 0pt)[
  #place(top, image("../assets/campusunsa-banner-light.png", width: 100%))
  #place(bottom + left, dx: 2cm, dy: -1.5cm)[
    #text(size: 33pt, weight: "bold")[Calidad de software en CampusUNSA]
    #v(-0.5em)
    #text(size: 16pt, fill: mute)[Modelo, proceso, pruebas y mejora · Calidad de Software · UNSA, FIPS, EPIS · Diciembre de 2026]
    #v(-0.1em)
    #text(size: 14pt)[Skippie · Rick · JD · Dennis]
  ]
]

// 2
#slide([Un estudiante pierde 40 minutos por consulta presencial], [Laboratorio 3 (AS-IS / TO-BE), SRS-CAMPUSUNSA-2026 v1.0. Tiempos estimados por escenario, no medidos.])[
  #grid(columns: (1fr, 1fr), gutter: 1.4cm,
    [
      *Necesidad*
      - Entregas dispersas entre Classroom y Moodle (DUTIC).
      - Horarios y trámites se consultan en ventanilla.
      - La secretaría responde consultas repetidas.
      #v(0.3cm)
      *Usuarios*: estudiantes de pregrado y personal de secretaría.
      #v(0.3cm)
      *Valor*: tareas, horario, trámites y reglamentos en una PWA y en WhatsApp/Telegram, también sin conexión.
    ],
    [
      #grid(columns: (1fr, 1fr), gutter: 0.5cm,
        big("40 min", "consulta presencial hoy", c: red),
        big("2 min", "consulta digital resuelta"),
      )
      #v(0.4cm)
      #note[Si 30 % de consultas se derivan y esperan 2 h, el promedio solo baja a *37,4 min*: el impacto depende de la cobertura del asistente.]
      #v(0.2cm)
      #note(c: blush)[*Viabilidad*: implementación pagada por la institución (S/ 12 900 sin IGV). La suscripción por estudiante no es viable. Pendiente: medir 30 consultas antes y 30 durante el piloto.]
    ])
]

// 3
#slide([Adoptamos ISO/IEC 25010 con un umbral medible por atributo], [SRS sección 5 (NFR-01 a NFR-05); AGENTS.md sección 3; .github/workflows/ci.yml. Valores del último CI verde en main.])[
  #set text(size: 14.5pt)
  #tbl((4.6cm, 1.4fr, 1fr, 0.9fr),
    th[Característica], th[Criterio medible], th[Umbral], th[Resultado],
    [*Mantenibilidad*], [Cobertura de líneas y ramas del backend], [>= 80 %], [*84,33 %*],
    [*Seguridad*], [Cobertura de RBAC; dominio \@unsa.edu.pe; OTP], [>= 90 %; 403; 300 s], [*100 %*],
    [*Eficiencia de desempeño*], [p95 por ruta con 1 000 usuarios], [< 300 ms; 0 % 5xx], [*186 ms*],
    [*Fiabilidad*], [Ejecuciones de CI exitosas en main], [main siempre desplegable], [*83 / 91*],
    [*Adecuación funcional*], [Criterios Gherkin demostrados por historia], [100 % de historias v1.0], [*17 / 19* (piloto en curso)],
    [*Usabilidad*], [Contraste WCAG 2.1 AA, ancho 360 px, seis estados de datos], [gate de UI sin fallos], [*pasa*],
    [*Portabilidad*], [Entorno reproducible con un comando], [docker compose up], [*pasa*],
  )
  #v(0.2cm)
  #m[Elegimos ISO/IEC 25010 y no CMMI: evaluamos un producto, no la madurez de una organización de cuatro personas.]
]

// 4
#slide([Cada requisito se rastrea hasta una prueba y una evidencia], [requirements-matrix.xlsx; agile-sprint-plan.md; docs/testing/us\*.md; docs/testing/evidence/ (41 carpetas).])[
  #let step(t, d) = block(fill: soft, inset: 0.35cm, radius: 4pt, width: 100%, height: 3.4cm)[#text(weight: "bold", t) \ #text(size: 13pt, fill: mute, d)]
  #let arrow = align(center + horizon, text(size: 22pt, fill: red, sym.arrow.r))
  #grid(columns: (1fr, 0.3fr, 1fr, 0.3fr, 1fr, 0.3fr, 1fr, 0.3fr, 1fr), gutter: 0.1cm,
    step("Requisito", "40 en la matriz, priorizados con MoSCoW"), arrow,
    step("Historia", "19 US en GitHub con líder y revisor"), arrow,
    step("Criterio", "Given-When-Then en la definición de listo"), arrow,
    step("Prueba", "pytest, Vitest o Playwright"), arrow,
    step("Evidencia", "PR, log de CI, capturas claro/oscuro"),
  )
  #v(0.5cm)
  *Ejemplo: US-03 control de acceso por roles*
  #set text(size: 14.5pt)
  #tbl((1fr, 2.4fr),
    [Criterio], [Dado un estudiante, cuando accede a la cola de tickets, entonces recibe 403.],
    [Prueba], [`backend/tests/test_rbac.py`, 45 casos con gate propio de cobertura >= 90 %.],
    [Evidencia], [`docs/testing/us03-rbac.md` y el paso "Verify RBAC Coverage" del CI.],
  )
]

// 5
#slide([El proceso convierte la definición de terminado en controles], [agile-sprint-plan.md sección 3; AGENTS.md secciones 3.1 y 3.2; CONTRIBUTING.md.])[
  #grid(columns: (1fr, 1fr), gutter: 1.3cm,
    [
      *Ciclo por historia*
      + Definición de listo: valor, Gherkin, contratos, líder y revisor.
      + TDD: prueba en rojo antes de la lógica.
      + Defecto: primero se reproduce con una prueba fallida.
      + PR con evidencia: salida del oráculo y capturas.
      + Merge solo con CI verde; sin `--force`.
      + Wiki actualizada al cerrar la incidencia.
    ],
    [
      *Roles*
      #set text(size: 15pt)
      #tbl((1fr, 1.4fr),
        th[Rol], th[Responsabilidad],
        [Líder de historia], [Pruebas, implementación, evidencia],
        [Revisor], [Revisión del PR y criterios],
        [Responsable de QA], [Pruebas de caja negra y carga],
        [Agentes de IA], [Mismas reglas vía AGENTS.md],
      )
      #v(0.2cm)
      #note[Las reglas de estilo también son defectos: emojis, `any`, colores hex o tamaños arbitrarios en componentes fallan el gate.]
    ])
]

// 6
#slide([Siete puertas automáticas deciden si un cambio entra a main], [scripts/verify.sh; .github/workflows/ci.yml, codeql.yml, dependency-review.yml, pr-hygiene.yml.])[
  #set text(size: 15pt)
  #tbl((5.2cm, 1.6fr, 1fr),
    th[Puerta], th[Qué verifica], th[Falla si],
    [*Estático*], [Ruff, ESLint, TypeScript estricto], [hay un error],
    [*Unitario backend*], [pytest con cobertura de ramas], [< 80 % global o < 90 % RBAC],
    [*Componentes*], [Vitest y React Testing Library], [una prueba falla],
    [*Navegador*], [Playwright 360 y 768 px, claro y oscuro], [un flujo falla],
    [*Rendimiento*], [Locust, 1 000 usuarios, 5 min], [p95 >= 300 ms o hay 5xx],
    [*Seguridad*], [CodeQL, revisión de dependencias, Dependabot], [alerta alta o licencia no permitida],
    [*Higiene*], [Commits convencionales, cero emojis, directivas UI], [viola una regla],
  )
  #v(0.2cm)
  #m[El mismo conjunto corre en local con `./scripts/verify.sh` (oráculo de verificación) y en GitHub Actions.]
]

// 7
#slide([844 pruebas automatizadas pasan en cada integración], [Log de la ejecución 47985591269 de ci.yml en main, diciembre de 2026.])[
  #grid(columns: (1fr,) * 4, gutter: 0.6cm,
    big("470", "pruebas pytest"), big("261", "pruebas Vitest en 47 archivos"), big("68", "casos Playwright"), big("45", "pruebas RBAC"),
  )
  #v(0.6cm)
  #grid(columns: (1.1fr, 1fr), gutter: 1.2cm,
    [
      *Cobertura del backend*
      #v(0.2cm)
      #let barw = 15cm
      #box(width: barw, height: 1.1cm, fill: soft)[
        #place(box(width: barw * 0.8433, height: 1.1cm, fill: red))
        #place(dx: barw * 0.8, box(width: 2pt, height: 1.1cm, fill: ink))
      ]
      #v(-0.1cm)
      #m[84,33 % en 6 800 sentencias y 1 810 ramas · meta 80 %]
    ],
    [
      #note[*Decisión*: medimos cobertura de ramas, no solo de líneas, porque los defectos de seguridad que encontramos estaban en ramas de error (excepciones y entradas maliciosas).]
    ])
]

// 8
#slide([La prueba de carga continua encontró un defecto en el sprint 3], [change-request-cr01-continuous-load-testing.md; us15-peak-load-verification.md; scripts/run_load_tests.py.])[
  #grid(columns: (1fr, 1fr), gutter: 1.4cm,
    [
      *CR-01*: verificar 1 000 usuarios en cada sprint, no solo antes del lanzamiento.
      #v(0.2cm)
      - Perfil pico: 1 000 cuentas institucionales, 50 por segundo, 5 minutos medidos.
      - Rutas reales: horario 40 %, Classroom 20 %, DUTIC 20 %, tareas 20 %.
      - Red Docker aislada con PostgreSQL y Redis propios.
      #v(0.2cm)
      #note(c: blush)[Primera corrida: se agotaba el pool de conexiones a PostgreSQL. Se corrigió con seis sprints por delante.]
    ],
    [
      #grid(columns: (1fr, 1fr), gutter: 0.5cm,
        big("186 ms", "peor p95 por ruta", c: red), big("300 ms", "umbral de la DoD"),
      )
      #v(0.3cm)
      #grid(columns: (1fr, 1fr), gutter: 0.5cm,
        big("0 %", "errores 5xx"), big("1 000", "usuarios simulados"),
      )
      #v(0.3cm)
      #m[Entorno aislado: no lo presentamos como capacidad de producción.]
    ])
]

// 9
#slide([Los defectos de seguridad se cerraron en menos de 20 minutos], [Incidencias con etiqueta bug: #75, #76, #82, #91, #123, #137; alertas de CodeQL (4 corregidas); 39 PR de Dependabot.])[
  #set text(size: 14.5pt)
  #tbl((1.2cm, 2.3fr, 1.2fr, 0.8fr),
    th[N.º], th[Defecto], th[Origen], th[Cierre],
    [75], [Excepciones expuestas en el health check], [CodeQL], [9 min],
    [76], [ReDoS polinomial en el parser de tareas], [CodeQL], [11 min],
    [82], [Timeout de la prueba del oráculo en CI], [CI], [10 min],
    [91], [SSRF en la sincronización iCal de Moodle], [CodeQL], [18 min],
    [123], [Detalle de tarea no cabía en móvil], [Revisión UI], [17 min],
    [137], [Hallazgos de auditoría completa del repositorio], [Auditoría], [3,3 días],
  )
  #v(0.2cm)
  #note[Regla aplicada: cada defecto se reproduce primero con una prueba que falla; la prueba queda como regresión. Una prueba inestable (latencia del webhook) se corrigió en #212 sin desactivarla.]
]

// 10
#slide([Pruebas de aceptación de caja negra con un estudiante real de QA], [PR #161 (incidencia #160); frontend/e2e; docs/testing/evidence/.])[
  #grid(columns: (1fr, 1fr), gutter: 1.4cm,
    [
      *Qué cubren*: 10 flujos del estudiante contra un backend descartable, sin respuestas simuladas.
      - Acceso institucional y cierre de sesión.
      - Crear, validar y persistir una tarea personal.
      - Completar y deshacer.
      - Horario semanal y próxima clase.
      - Recuperación de tareas sin conexión.
    ],
    [
      #big("40 / 40", "ejecuciones: 10 casos × 360 y 768 px × claro y oscuro", c: red)
      #v(0.4cm)
      *Aceptación*
      - 17 de 19 historias cerradas con criterios demostrados.
      - Fuera de alcance de E2E: OAuth de Google, Classroom y Moodle (requieren entornos externos).
      #v(0.2cm)
      #note(c: blush)[Pendiente: piloto con 30 estudiantes y acta de aceptación (US-16).]
    ])
]

// 11
#slide([La revisión del proceso dejó tres oportunidades de mejora], [Historial de GitHub Actions, PR y GitHub Projects al 15 de diciembre de 2026.])[
  #set text(size: 15pt)
  #tbl((1.5fr, 1.3fr, 1.5fr),
    th[Observación], th[Contexto], th[Mejora propuesta],
    [La prueba de carga pasó a ejecución manual], [Reducir el tiempo del pipeline en la etapa final], [Ejecutarla cada noche y antes de cada versión],
    [La revisión entre pares no queda registrada en GitHub], [Revisión informal en un equipo pequeño], [Requerir una aprobación en la rama main],
    [El rediseño amplió el tablero de incidencias], [Mejoras de experiencia acordadas en equipo], [Registrar cada incidencia con milestone, responsable y prioridad],
  )
  #v(0.3cm)
  #note[Los controles automáticos se sostuvieron durante todo el proyecto; los siguientes pasos buscan automatizar también los controles manuales.]
]

// 12
#slide([Artículo: controles automáticos frente a controles por disciplina], [Datos del repositorio CampusUNSA: 82 incidencias, 82 PR integrados, 91 ejecuciones de CI en main.])[
  #grid(columns: (1fr, 1fr), gutter: 1.3cm,
    [
      *Pregunta*: en un equipo pequeño asistido por IA, ¿qué criterios de calidad se sostienen hasta la entrega?
      #v(0.2cm)
      *Método*: estudio de caso con métricas extraídas del repositorio y modelo ISO/IEC 25010.
      #v(0.2cm)
      *Indicadores*: cobertura, p95, tasa de CI verde, tiempo de cierre de defectos, cumplimiento de revisión.
    ],
    [
      *Resultado preliminar*: los umbrales automáticos se mantuvieron estables; los controles manuales mostraron más variación cerca de la entrega.
      #v(0.2cm)
      *Limitaciones*: un solo caso, autores participantes, sin medición con usuarios reales.
      #v(0.2cm)
      *Estado*: estructura, datos y referencias listos; falta redactar el manuscrito.
      #v(0.2cm)
      #m[Referencias base: ISO/IEC 25010:2023; ISO/IEC 29119; Beck, TDD by Example (2002).]
    ])
]

// 13
#slide([Un producto operativo, reproducible y con evidencia de calidad], [README.md; docker-compose.yml; docs/architecture; wiki del proyecto.])[
  #grid(columns: (1fr, 1fr), gutter: 1.3cm,
    [
      *Producto*
      - Tablero de tareas por urgencia (Classroom y Moodle).
      - Horario y próxima clase; funciona sin conexión.
      - Asistente Hugo con RAG sobre reglamentos y derivación a secretaría.
      - Navegación peatonal en el campus.
      #v(0.2cm)
      *Reproducir*: `docker compose up -d` y `./scripts/verify.sh`.
    ],
    [
      *Lecciones*
      + Medir desde el sprint 3 encontró el defecto a tiempo.
      + Un control que no bloquea se abandona bajo presión.
      + La trazabilidad hace defendible cada resultado.
      #v(0.3cm)
      #note(c: blush)[*Siguiente paso*: piloto con 30 estudiantes, aprobación obligatoria en main y carga nocturna.]
    ])
]
