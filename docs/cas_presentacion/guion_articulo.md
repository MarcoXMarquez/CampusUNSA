# Guion de presentación del artículo

Artículo: "Aseguramiento de la calidad de software con verificaciones automáticas en un equipo pequeño: estudio de caso de CampusUNSA según ISO/IEC 25010" (`Articulo Final.pdf`).

Duración prevista: 5 minutos.

| Expositor | Secciones | Tiempo |
| :--- | :--- | :---: |
| Juan Diego Gutierrez Ccama | Título, problema y objetivos (I) | 1:15 |
| Adrian Issac Mamani Quispe | Marco de referencia y metodología (II a IV) | 1:15 |
| Ricardo Mauricio Chambilla Perca | Resultados (V) | 1:15 |
| Dennis Javier Quispe Saavedra | Discusión y conclusiones (VI y VII) | 1:15 |

## Juan Diego: problema y objetivos

Buenos días. Nuestro artículo se titula "Aseguramiento de la calidad de software con verificaciones automáticas en un equipo pequeño", y es un estudio de caso de CampusUNSA según ISO/IEC 25010.

Partimos de un problema común: los equipos pequeños no tienen un área de aseguramiento de la calidad. La calidad depende de cómo el propio equipo la define, la mide y la verifica. En CampusUNSA esto es importante, porque el beneficio para el estudiante depende de atributos de calidad concretos: información correcta, respuesta rápida en horas punta, datos protegidos y funcionamiento sin conexión.

Nuestro objetivo general es describir y evaluar cómo aseguramos esa calidad. Tenemos cuatro objetivos específicos: definir un modelo de calidad medible, implementar un proceso de aseguramiento, evaluar los resultados frente a los umbrales e identificar mejoras para el propio proceso.

## Adrian: marco y metodología

Gracias. Como modelo elegimos ISO/IEC 25010, porque evalúa la calidad del producto. CMMI evalúa la madurez de una organización, y con un equipo de cuatro personas no era lo más pertinente. Nos apoyamos además en ISO/IEC/IEEE 29119 para las pruebas, en el desarrollo guiado por pruebas y en la integración continua.

Para cada característica definimos un criterio medible y un umbral. Por ejemplo, la mantenibilidad se mide con una cobertura de ramas de al menos 80 por ciento, y la eficiencia, con un percentil 95 menor a 300 milisegundos para mil usuarios. Estos umbrales se verifican con siete controles automáticos en la integración continua.

El método es un estudio de caso único. Usamos datos del repositorio: 82 incidencias, 82 pull requests y 91 ejecuciones en la rama principal, y los contrastamos con la documentación del proyecto.

## Ricardo: resultados

Gracias. Seis de las siete características alcanzaron su umbral. La cobertura llegó a 84,33 por ciento, pasaron 844 pruebas automatizadas y el peor percentil 95 fue de 186 milisegundos. La adecuación funcional va en 17 de 19 historias; las dos restantes dependen del piloto, que está en curso.

En cuanto a los defectos, la prueba de carga temprana detectó en el sprint 3 que se agotaban las conexiones a la base de datos, con tiempo suficiente para corregirlo. CodeQL detectó tres defectos de seguridad, que se cerraron en menos de 20 minutos y quedaron cubiertos con pruebas de regresión. Además, las pruebas de aceptación de caja negra pasaron 40 de 40.

## Dennis: discusión y conclusiones

Gracias. La principal lección es que los criterios de calidad se sostienen mejor cuando se expresan como verificaciones automáticas que bloquean la integración. También vimos que medir temprano convierte un riesgo en un control efectivo.

Identificamos tres oportunidades de mejora: registrar la revisión entre pares con una aprobación obligatoria, ejecutar la prueba de carga cada noche y registrar cada incidencia con milestone, responsable y prioridad. Como limitaciones, es un solo caso y el rendimiento se midió en un entorno aislado.

Como trabajo futuro, ejecutaremos el piloto con 30 estudiantes para medir la calidad en uso. Muchas gracias.
