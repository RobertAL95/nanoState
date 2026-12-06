# Web oficial de nanoState

Landing independiente del motor: Next.js 16, React 19 y Material UI 7.

## Despliegue en Vercel

1. Importar el repositorio RobertAL95/nanoState.
2. Seleccionar apps/web como Root Directory y Next.js como Framework Preset.
3. En Settings > Environments > Production, establecer feature/official-website como rama de producción (en algunas interfaces: Settings > Git).
4. Desplegar esa rama. Node.js 22.x; no requiere variables de entorno.
5. Comprobar la página, los enlaces npm/GitHub, el botón Copy y el modal de Don Rémolo.

La web no depende de los paquetes locales del motor. Se instala con npm dentro de apps/web, fuera del workspace pnpm. No modificar el core ni fusionar la rama para publicar.

## Desarrollo

Desde apps/web: npm install, npm run dev, npm run build.
Interfaz en inglés para presentación internacional. Don Rémolo todavía no tiene URL pública; se muestra un modal. Los paquetes se anuncian como Alpha, no como estables.
