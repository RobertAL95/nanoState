# ADR 0005 — Manifiesto e inspector estático

Protocol define un manifiesto versionado (1), scanner usa AST y símbolos de TypeScript sin ejecutar código del proyecto, devtools renderiza HTML con JavaScript nativo y CLI sirve rutas fijas en loopback. El core no cambia ni depende de estos paquetes.

Primera versión experimental: detecta importaciones nombradas de govern desde @nanostate/core (incluyendo alias), callbacks inline, state desestructurado, declaraciones locales, signal y llamadas set/context.set. Las anotaciones JSDoc @nanoState transaction/common/consequence son semánticas; el resto queda unclassified. El manifiesto describe posibilidades, no orden real de ramas ni trazas vivas. Identificadores dependen de archivo y posición, no son estables entre ediciones. Configuraciones dinámicas quedan marcadas; no se ejecutan ni se infieren valores desconocidos.

El inspector consulta el manifiesto cada dos segundos, sin ejecutar la aplicación. No sirve archivos fuente ni valores iniciales. Se limita a nombres, posiciones y metadatos; fragmentos de código, gráfico visual de aristas, resolución entre archivos, aliases de estados, callbacks externos, namespaces, diagnóstico exhaustivo y optimización incremental quedan pendientes. El scanner lee archivos fuente locales, omite symlinks y directorios generados. No es un analizador de flujo completo. No usar el inspector en producción.

Desde la raíz: pnpm install, pnpm build, pnpm typecheck, pnpm test. Luego node packages/cli/src/index.js scan examples/static-inspector o node packages/cli/src/index.js inspect examples/static-inspector. Abrir http://127.0.0.1:4178. Validación local pendiente.
