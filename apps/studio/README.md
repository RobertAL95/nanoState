# nanoState Studio

Aplicación única React 19 / Next.js 16 / MUI 7. Inspector y Co-Creator comparten tema y navegación. Core y scanner permanecen independientes.

## Local

Desde la raíz: `pnpm install`, `pnpm --filter @nanostate/scanner... build`, `pnpm studio examples/static-inspector --source`. Abrir http://127.0.0.1:4179. Sin argumento de directorio, `pnpm studio` abre modo importación. `--source` habilita lectura de fragmentos por ID únicamente en loopback. El CLI original sigue disponible como compatibilidad durante la migración.

## Vercel

Root Directory: apps/studio; Framework: Next.js; branch Co-Creator; incluir archivos fuera de Root Directory. Usar configuración de vercel.json. No activar NANOSTATE_LOCAL ni NANOSTATE_SOURCE. El Inspector público importa Manifest v2; no lee disco del visitante. Generar el manifiesto localmente con `node packages/cli/src/index.js scan examples/static-inspector > manifest.json`.

## Co-Creator

Modelo editable JSON, guardado local, exportación TypeScript, código por bloque, señales internas, Parallel y Priority. No ejecuta código de usuario. Sin arrastre libre, IA, sincronización bidireccional de código arbitrario ni cuentas. La web oficial será otro proyecto del monorepo y no se implementa todavía.

## Validación

`pnpm test:studio` comprueba modelo y servidor heredado; `pnpm --filter @nanostate/studio build` valida el nuevo frontend. Verificar ambas pestañas en navegador. El lockfile requiere regeneración con pnpm install antes de desplegar.
