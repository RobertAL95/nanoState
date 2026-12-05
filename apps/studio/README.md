# nanoState Co-Creator — MVP experimental

Editor visual estático, independiente del core. Desde la raíz: `pnpm studio` o `node apps/studio/server.mjs 4179`. Abrir http://127.0.0.1:4179. Pruebas: `pnpm test:studio`.

Crear Governors, estados, señales internas y bloques Parallel; configurar escrituras, propagación y emisiones ordenadas. Doble clic sobre nodos para inspeccionar el código; los efectos personalizados y Priority se escriben en el panel. Exportar JSON editable y archivos TypeScript por Governor. El código generado requiere @nanostate/core del branch actual; no constituye una aplicación React completa. Las expresiones personalizadas no se ejecutan ni se comprueban en el editor. Validarlas con TypeScript antes de usarlas.

El JSON editable es independiente del manifiesto de inspección: no se garantiza reconstrucción arbitraria de TypeScript ni sincronización bidireccional. Los datos se guardan en localStorage del navegador y pueden exportarse. No hay cuentas, backend, colaboración ni IA. El lienzo tiene disposición automática; las conexiones se configuran en propiedades, no mediante arrastre libre. Evitar guardar secretos.

## Vercel

Importar RobertAL95/nanoState en Vercel, seleccionar la rama Co-Creator para el despliegue (o configurarla como Production Branch), Root Directory apps/studio. Usar Other / configuración de vercel.json, output public; sin variables de entorno ni dependencias. El servidor local no se despliega. Verificar el deployment antes de compartirlo. No se ha publicado automáticamente.
