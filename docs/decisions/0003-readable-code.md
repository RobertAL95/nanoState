# ADR 0003 — Código sencillo y legible

Estado: decisión de estilo aprobada por el responsable del proyecto.

- Escribir la lógica como JavaScript convencional, con TypeScript estricto para contratos y seguridad de tipos.
- Usar nombres descriptivos en inglés, comentarios explicativos en español y bloques de control claros.
- Preferir interfaces con nombre a tipos compuestos difíciles de leer. Conservar genéricos y tipos exclusivos cuando protejan contratos reales.
- Preferir inferencia de tipos, async/await, bucles sencillos y funciones pequeñas.
- Mantener clases, campos privados nativos, readonly, fachadas congeladas y métodos arrow. Los constructores son la excepción sintáctica.
- No sacrificar el orden explícito, la exclusividad declarada, los límites de memoria ni las pruebas para reducir líneas.
- Toda refactorización debe preservar el comportamiento público y ejecutar las pruebas existentes antes de considerarse validada.

La prioridad es que un desarrollador junior pueda seguir la lógica sin conocer patrones avanzados. La refactorización inicial de iteraciones queda pendiente de compilación y pruebas locales. Las limitaciones de ADR 0002 permanecen vigentes.
