# Plan global de nanoState

## Motor y adaptadores
- Core de ocho clases, sin dependencias de UI. Mantener sus contratos y pruebas.
- React Bridge, Governor HOC, hooks, suscripciones selectivas, Strict Mode y SSR.
- Ejemplos React/Next.js, benchmarks, documentación y publicación Alpha.

## nanoState Studio
- Una aplicación React + Next.js + MUI con Inspector y Co-Creator como modos de trabajo.
- Inspector local con scanner AST y acceso opt-in a fragmentos; modo público mediante importación de manifiestos.
- Co-Creator: modelo editable, generación determinista, edición visual, exportación de código.
- Pendientes: arrastre libre, sincronización bidireccional, asistencia IA, validación TypeScript y trazas en vivo.
- Despliegue en Vercel independiente del motor.

## Web oficial (pendiente, no iniciar todavía)
- apps/web: React + Next.js + MUI, desplegable en Vercel.
- Presentación del microframework, documentación, ejemplos, guía de instalación, enlaces al repositorio, npm y Studio.
- Identidad visual coherente con Studio; no acoplar a las herramientas ni al core.
- Crear rama específica después de estabilizar el framework.

## Validación
Cada fase exige compilación, pruebas y revisión de navegador cuando corresponda. No considerar un despliegue realizado sin verificarlo. Studio se desarrolla en Co-Creator; la integración del adaptador React sigue en feature/react-bridge.
