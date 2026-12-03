# ADR 0006 — Vistas del inspector

Explorer conserva tarjetas y navegación por destinos. Graph usa SVG nativo, una vista por estado seleccionado, flechas de posibles transiciones y colores semánticos. Permite zoom 50–250%, arrastre y navegación por destinos conocidos. La búsqueda filtra Governors, estados y señales por nombre. Source solicita un fragmento por ID de señal, únicamente cuando el servidor se inicia con --source y el usuario selecciona la señal. No acepta rutas de archivo del cliente, comprueba el directorio real y limita el tamaño. Los fragmentos pueden contener secretos: habilitar solo en proyectos propios y entorno local. El manifiesto no contiene los fragmentos.

Comando: node packages/cli/src/index.js inspect examples/static-inspector --source

No hay dependencias nuevas ni cambios en core. La resolución entre archivos y el análisis exhaustivo de flujo siguen pendientes. El gráfico representa posibilidades, no ejecución real; no es un grafo global. Validación local y visual pendientes.
