# Guion de presentación: CampusUNSA

Duración prevista: 12 minutos. Cuatro expositores y 13 diapositivas (`presentacion_campusunsa.pdf`).

| Expositor | Diapositivas | Tema | Criterio de la rúbrica | Tiempo |
| :---: | :---: | :--- | :---: | :---: |
| 1 | 1 a 3 | Caso, valor y viabilidad | P1 | 2:30 |
| 2 | 4 a 7 | Planificación | P2 | 3:30 |
| 3 | 8 a 10 | Ejecución y control | P3 | 3:00 |
| 4 | 11 a 13 | Artículo, producto y cierre | P4 y P5 | 3:00 |

## Expositor 1: caso, valor y viabilidad

### Diapositiva 1. Portada

Buenos días. Somos el equipo de CampusUNSA, una plataforma que reúne en un solo lugar las tareas, el horario y los trámites de los estudiantes de la universidad. Hoy no nos centraremos en el código, sino en cómo gestionamos el proyecto: qué planificamos, qué ocurrió realmente y qué decisiones tomamos a partir de esa diferencia.

### Diapositiva 2. La necesidad

El punto de partida fue una situación cotidiana. Para saber un requisito o un horario de atención, el estudiante suele ir a la secretaría de su escuela. Así lo indicó la mayoría de los compañeros de primer y segundo año que encuestamos. Modelamos ese proceso tal como funciona hoy y estimamos 40 minutos por consulta, de los cuales 28 se van en llegar y hacer cola. Con una consulta digital, el tiempo bajaría a unos 2 minutos.

Pero esa cifra solo vale para las consultas que el sistema puede resolver. Si el 30 por ciento se deriva a una persona y espera dos horas, el promedio general apenas baja a 37,4 minutos. Por eso el beneficio depende de la cobertura. También reconocemos un límite: son estimaciones, y la encuesta no conserva el tamaño de la muestra. La validación pendiente es medir 30 consultas antes del piloto y 30 durante su ejecución.

### Diapositiva 3. Valor y viabilidad

Nuestra propuesta de valor es reducir esa dispersión. El estudiante ve sus plazos sin recorrer varias plataformas, y la secretaría atiende solo las excepciones. Para evaluar la viabilidad como emprendimiento valorizamos el trabajo del equipo. El plan base, de cinco semanas cobrables, cuesta 10 287 soles con 50 céntimos y lleva a un precio sugerido de 12 900 soles sin IGV. Si proyectamos y cobramos las nueve semanas que finalmente planificamos, el precio se acerca a 23 000.

También analizamos una suscripción. Con mil usuarios dejaría 39 soles al mes, y recuperar el plan base tomaría unos 22 años. Ese cálculo supone servidores propios y aún debe medirse con los servicios en la nube que usamos ahora. La conclusión es clara: el modelo viable es una implementación pagada por la institución, no una cuota por estudiante. Con esa base, mi compañero explicará cómo planificamos el trabajo.

## Expositor 2: planificación del proyecto

### Diapositiva 4. Enfoque de gestión

Gracias. Elegimos un enfoque híbrido porque teníamos dos necesidades distintas. La fecha de entrega, los costos y los interesados requerían una línea base, propia de la gestión predictiva. Los requisitos, en cambio, iban a cambiar al conocer mejor las plataformas de la universidad, y eso pedía iteraciones cortas.

Nuestra línea base nació en el Laboratorio 3, con una propuesta llamada Secretario Jorge, planificada en seis semanas. Al unirla con la plataforma académica, replanificamos en nueve sprints semanales.

Esta tabla resume cómo cubrimos las áreas de gestión de la Guía del PMBOK en su sexta edición. Cada área tiene una práctica y un artefacto que se puede revisar. Por ejemplo, el alcance se gestionó con requisitos priorizados mediante MoSCoW; la calidad, con definiciones de listo y de terminado; y la integración, con un control formal de cambios.

### Diapositiva 5. Alcance

Partimos de 40 requisitos candidatos y decidimos uno por uno. Dieciséis formaron el alcance comprometido, trece quedaron como candidatos según el avance y once se excluyeron. Dejamos fuera lo que dependía de terceros, como el carnet en los torniquetes o la integración con el sistema académico.

Después organizamos el alcance en seis paquetes de trabajo: fundación, identidad, núcleo académico, mensajería, orientación y cierre. Cada historia pertenece a un paquete, y las 16 principales tienen criterios de aceptación escritos, de modo que podemos rastrear un requisito hasta su entrega.

### Diapositiva 6. Cronograma, recursos y costos

Esos paquetes se distribuyeron en nueve sprints de una semana, del 7 de octubre al 9 de diciembre, con 19 historias. El orden responde a dependencias: sin identidad no hay datos académicos personales, y sin vincular el canal no se pueden crear tareas por mensajería. Cada historia tuvo asignados un líder y un revisor.

En costos, la línea base de desembolso fue de 287 soles con 50 céntimos, con 15 por ciento de contingencia y un tope de 300. Aquí identificamos una brecha. Ese presupuesto se calculó para seis semanas y no lo reestimamos al pasar a nueve. Con las mismas tarifas, la proyección sube a 373 soles con 75 céntimos y supera el tope. Es una lección de integración: si cambia el cronograma, también debe revisarse el costo.

### Diapositiva 7. Interesados y riesgos

Registramos doce interesados y los clasificamos por poder e interés. La secretaría, la dirección y el área de tecnología requieren una gestión cercana, porque pueden habilitar o detener el servicio. Los estudiantes tienen menos poder formal, pero son quienes validan su utilidad.

El registro de riesgos influyó en el producto. Como el bloqueo de aplicaciones no era viable en una aplicación web, lo evitamos retirándolo del alcance. Para reducir respuestas incorrectas de la inteligencia artificial, el asistente cita la fuente oficial o deriva la consulta. Y si WhatsApp no está disponible, quedan Telegram y la web. A continuación veremos qué ocurrió al ejecutar este plan.

## Expositor 3: ejecución y control

### Diapositiva 8. Plan frente a resultado real

Para controlar el avance comparamos las historias planificadas con las cerradas en cada sprint. Los tres primeros cumplieron o superaron el plan. En el cuarto apareció la desviación, y en el quinto llegamos al punto más bajo: cinco historias cerradas de nueve planificadas, es decir, un índice de 56 por ciento. En el sprint 7 volvimos al 100 por ciento, y terminamos con 17 de 19.

De esas 17 historias, once cerraron dentro de su fecha y seis se retrasaron entre cinco y diez días. El retraso coincide con un aumento de carga: el sprint 4 tenía tres historias en el plan inicial y cerró once incidencias. A favor ayudó haber adelantado tres semanas la extracción de tareas con lenguaje natural, lo que liberó capacidad en el sprint 6.

### Diapositiva 9. Control de cambios

El mejor ejemplo de control de cambios es la solicitud CR-01. Nos pidieron verificar el sistema con mil usuarios en cada sprint, no solo al final. Evaluamos el impacto, estimado en cinco puntos, protegimos el sprint que estaba en curso e incorporamos el cambio en el siguiente, que tenía capacidad. La primera corrida mostró que las conexiones a la base de datos se agotaban. Lo corregimos en el sprint 3, con seis sprints por delante.

No siempre fuimos igual de rigurosos. El tablero pasó de 21 a 82 incidencias: 77 están terminadas y 5 siguen en espera. De ese total, 34 se crearon desde el 3 de diciembre, sobre todo por rediseño y correcciones. Ese crecimiento no pasó por una solicitud de cambio. La acción correctiva que proponemos es que ninguna incidencia ingrese sin milestone, responsable y prioridad.

### Diapositiva 10. Control de calidad

En calidad, los controles automáticos dieron buenos resultados. La cobertura del backend es de 84,33 por ciento, por encima de la meta de 80; pasan 470 pruebas; y 83 de 91 ejecuciones en la rama principal fueron exitosas. Con mil usuarios simulados, el peor percentil 95 fue de 186 milisegundos, frente a un límite de 300. Esta medición se hizo en un entorno aislado, así que no la presentamos como capacidad de producción.

Al auditar el proceso encontramos tres desviaciones. La prueba de carga pasó a ser manual y se omitió en las últimas 34 ejecuciones. Ninguno de los 82 cambios integrados tiene una aprobación humana registrada, aunque nuestra definición de terminado la exigía. Y parte de la documentación de planificación quedó desactualizada. Para cada caso proponemos una acción correctiva. Estos hallazgos también dieron origen a nuestra propuesta de artículo.

## Expositor 4: artículo, producto y cierre

### Diapositiva 11. Propuesta de artículo

Gracias. El artículo que proponemos parte de una pregunta: ¿qué controla realmente una gestión híbrida en un equipo pequeño? Planteamos un estudio de caso sobre CampusUNSA, con datos del propio repositorio: 82 incidencias, 82 cambios integrados y 391 ejecuciones de integración continua. Los indicadores son los que acabamos de presentar: avance, desviación en días, crecimiento del alcance, cobertura y cumplimiento de la revisión.

El resultado más interesante es el contraste. Lo que estaba automatizado y era obligatorio, como la cobertura mínima, se cumplió. Lo que dependía de la disciplina del equipo, como la revisión o el control del alcance, se degradó al acercarse la entrega. Reconocemos las limitaciones: es un solo caso, nosotros somos parte de él y aún no medimos a usuarios reales. Hoy presentamos la estructura y los primeros datos; falta redactar el manuscrito.

### Diapositiva 12. Producto

En cuanto al producto, la aplicación está operativa. Muestra las tareas ordenadas por urgencia, calcula la próxima clase, responde consultas sobre trámites y reglamentos mediante el asistente Hugo y traza rutas a pie dentro del campus. También permite vincular canales de mensajería.

Para que otra persona pueda reproducirlo, el entorno completo se levanta con un comando de Docker, y un segundo comando ejecuta todas las verificaciones. El repositorio incluye la especificación de requisitos, la arquitectura, el plan de sprints y una wiki de 40 páginas.

### Diapositiva 13. Cierre y lecciones

Para el cierre, relacionamos cada paquete con sus incidencias. De las 19 historias planificadas, 17 están cerradas. Siguen abiertas la de objetos perdidos, que era candidata, y la del piloto con la versión 1.0, que es obligatoria. Por eso no afirmamos que el proyecto esté formalmente cerrado. Faltan el piloto con 30 estudiantes, el acta de aceptación, el registro del gasto real y la publicación de la versión.

Nos llevamos tres lecciones. Adelantar el riesgo técnico nos dio tiempo para corregirlo. Un control que no es obligatorio se abandona cuando aumenta la presión. Y ampliar el plazo obliga a revisar también el costo y el alcance. CampusUNSA nos dejó un producto que funciona, pero sobre todo la evidencia necesaria para entender cómo lo construimos y qué haríamos mejor. Muchas gracias. Quedamos atentos a sus preguntas.
