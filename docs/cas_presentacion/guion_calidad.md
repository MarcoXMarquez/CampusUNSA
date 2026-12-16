# Guion de presentación: calidad de software en CampusUNSA

Duración prevista: 12 minutos. Cuatro expositores y 13 diapositivas (`presentacion_calidad.pdf`).

| Expositor | Diapositivas | Tema | Criterios | Tiempo |
| :--- | :---: | :--- | :---: | :---: |
| Skippie | 1 a 4 | Caso, modelo de calidad y trazabilidad | C1, C2 | 3:00 |
| Rick | 5 a 7 | Proceso, puertas de calidad y pruebas | C2, C3, C5 | 3:00 |
| JD | 8 y 9 | Rendimiento, defectos y seguridad | C3 | 2:30 |
| Dennis | 10 a 13 | Aceptación, mejora, artículo y cierre | C3, C4, C5 | 3:30 |

## Skippie: caso, modelo y trazabilidad

### Diapositiva 1. Portada

Buenos días. Somos el equipo de CampusUNSA, una plataforma que reúne las tareas, el horario y los trámites de los estudiantes de la UNSA. Hoy no vamos a mostrar funcionalidades, sino cómo aseguramos su calidad: qué modelo usamos, cómo lo medimos y qué aprendimos cuando los números no salieron como esperábamos.

### Diapositiva 2. Caso e impacto

El problema es cotidiano. Para conocer un requisito o un horario, el estudiante suele ir a secretaría. Estimamos 40 minutos por consulta presencial frente a 2 minutos en una consulta digital resuelta. Pero el beneficio depende de la cobertura: si el 30 por ciento de las consultas se deriva a una persona, el promedio apenas baja a 37,4 minutos. Por eso la calidad del asistente es parte del caso de negocio. En cuanto a la viabilidad, el modelo que funciona es una implementación pagada por la institución, no una suscripción por estudiante. Estas cifras son estimaciones; validarlas es parte del piloto pendiente.

### Diapositiva 3. Modelo de calidad

Elegimos ISO/IEC 25010 porque evalúa el producto. CMMI mide la madurez de una organización, y con cuatro personas no era pertinente. Para cada característica que nos importaba definimos un criterio medible y un umbral. Mantenibilidad: cobertura del backend de al menos 80 por ciento, y obtuvimos 84,33. Seguridad: 100 por ciento de cobertura en el control de acceso. Eficiencia: percentil 95 por debajo de 300 milisegundos con mil usuarios, y el peor caso fue 186. En adecuación funcional llevamos 17 de 19 historias; las dos restantes se completan con el piloto, que está en curso.

### Diapositiva 4. Trazabilidad

Para que todo esto sea verificable, cuidamos la trazabilidad. Cada uno de los 40 requisitos de la matriz pasa a una historia en GitHub, con líder y revisor. Cada historia tiene criterios en formato Dado-Cuando-Entonces; cada criterio, una prueba automática; y cada prueba, evidencia en el PR y en el CI. Por ejemplo, en la historia de control de acceso: si un estudiante intenta abrir la cola de tickets, recibe un 403. Eso lo verifican 45 pruebas con un umbral propio de 90 por ciento de cobertura. Rick explicará el proceso que sostiene esta cadena.

## Rick: proceso, puertas de calidad y pruebas

### Diapositiva 5. Proceso y roles

Gracias. Nuestro proceso convierte la definición de terminado en controles concretos. Una historia solo empieza si tiene valor, criterios y responsables. Luego aplicamos TDD: primero escribimos la prueba que falla y después la lógica. Si aparece un defecto, se reproduce con una prueba antes de corregirlo. Ningún cambio entra sin CI verde y sin evidencia en el PR. Como usamos asistentes de IA, todos siguen las mismas reglas desde un único archivo, AGENTS.md. Incluso las reglas de estilo cuentan como defectos: un color escrito a mano en un componente hace fallar la verificación.

### Diapositiva 6. Puertas automáticas

Esta tabla muestra las siete puertas automáticas del pipeline. Cada una tiene una condición de falla objetiva: cobertura menor a 80, una prueba en rojo, un p95 sobre 300 milisegundos o una alerta de seguridad. Lo importante es que el mismo conjunto se ejecuta en local con un solo comando, el oráculo de verificación, y en GitHub Actions. Así, lo que pasa en la máquina del desarrollador pasa también en el servidor.

### Diapositiva 7. Resultados de pruebas

En la última ejecución en main pasaron 844 pruebas: 470 del backend, 261 de componentes, 68 de navegador y 45 específicas de control de acceso. La cobertura es de 84,33 por ciento, medida por ramas y no solo por líneas. Tomamos esa decisión porque los defectos de seguridad que encontramos estaban en ramas de error, como excepciones o entradas maliciosas, que la cobertura de líneas suele pasar por alto. JD presentará esos defectos.

## JD: rendimiento, defectos y seguridad

### Diapositiva 8. Prueba de carga continua

Gracias. Un buen ejemplo de calidad continua es la solicitud de cambio CR-01. La idea era verificar mil usuarios en cada sprint, y no solo antes del lanzamiento. Simulamos mil cuentas institucionales sobre las rutas reales que usa el estudiante, con la distribución del pico de la mañana. La primera corrida falló: se agotaban las conexiones a PostgreSQL. Como fue en el sprint 3, lo corregimos con seis sprints por delante. Hoy el peor p95 es de 186 milisegundos, sin errores 5xx. Es un entorno aislado, así que no lo presentamos como capacidad de producción.

### Diapositiva 9. Registro de defectos

Registramos seis defectos formales. Tres eran de seguridad y los detectó CodeQL: un ReDoS en el parser de tareas, una SSRF en la sincronización de Moodle y excepciones expuestas en el health check. Todos se cerraron en menos de 20 minutos, siempre con una prueba que primero falla y luego queda como regresión. El caso más largo fue una auditoría completa del repositorio, que tomó algo más de tres días. También corregimos una prueba inestable de latencia sin desactivarla, porque desactivar una prueba es esconder un riesgo. Dennis continúa con la aceptación.

## Dennis: aceptación, mejora, artículo y cierre

### Diapositiva 10. Pruebas de aceptación

Gracias. Para la aceptación añadimos pruebas de caja negra. Las pruebas anteriores simulaban la sesión y las respuestas del API, así que complementamos con diez casos con un estudiante de QA real sobre un backend descartable: acceso, crear y completar tareas, horario y recuperación sin conexión. Cada caso corre en 360 y 768 píxeles, en modo claro y oscuro: 40 de 40 pasan. Dejamos fuera OAuth, Classroom y Moodle porque requieren entornos externos. La aceptación formal queda pendiente del piloto con 30 estudiantes.

### Diapositiva 11. Oportunidades de mejora

También revisamos nuestro propio proceso, y encontramos tres oportunidades de mejora. La prueba de carga pasó a ejecución manual para acortar el pipeline en la etapa final; proponemos ejecutarla cada noche y antes de cada versión. La revisión entre pares se hacía de forma informal y no queda registrada en GitHub; la mejora es exigir una aprobación en la rama main. Y el rediseño amplió el tablero de incidencias, así que cada nueva incidencia debe llevar milestone, responsable y prioridad. En resumen, los controles automáticos se sostuvieron durante todo el proyecto, y el siguiente paso es automatizar también los manuales.

### Diapositiva 12. Propuesta de artículo

Ese contraste es la base de nuestro artículo. La pregunta es qué criterios de calidad se sostienen hasta la entrega en un equipo pequeño asistido por IA. El método es un estudio de caso con métricas extraídas del repositorio y organizadas según ISO/IEC 25010. El resultado preliminar es que los umbrales automáticos se mantuvieron estables, mientras que los controles manuales variaron más cerca de la entrega. Como limitaciones, es un solo caso y aún no incluye mediciones con usuarios reales. Tenemos la estructura y los datos; falta redactar el manuscrito.

### Diapositiva 13. Producto y cierre

El producto está operativo: tablero de tareas por urgencia, horario sin conexión, el asistente Hugo y navegación dentro del campus. Cualquiera puede reproducirlo con dos comandos: uno levanta el entorno y otro ejecuta todas las verificaciones. Nos llevamos tres lecciones. Medir desde el sprint 3 nos permitió encontrar el defecto a tiempo. Un control que no bloquea se abandona bajo presión. Y la trazabilidad permite defender cada resultado con evidencia. Muchas gracias; quedamos atentos a sus preguntas.

## Preguntas probables

- **¿Por qué 80 % de cobertura?** Es el umbral de NFR-04 y la práctica habitual de la industria; además, el control de acceso exige 90 % por su riesgo.
- **¿Por qué no CMMI?** Evaluamos un producto y no la madurez organizacional; ISO/IEC 25010 ofrece características medibles para el producto.
- **¿El p95 de 186 ms vale para producción?** No. Se midió en una red Docker aislada; la medición en la nube es parte del piloto.
