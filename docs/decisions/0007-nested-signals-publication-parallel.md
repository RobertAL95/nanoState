# ADR 0007 — Señales internas, publicación y concurrencia explícita

Decisión experimental acordada el 4 de diciembre de 2026. Sustituye la notificación inmediata de los ADR anteriores. El core continúa independiente de React; se conserva el dispatcher central y se agrega exclusivamente la clase Parallel (ocho clases).

## Señales

Los índices principales siguen siendo números enteros consecutivos desde 0. Cada señal admite una lista interna de un único nivel, declarada con índices de texto como '0.0', '0.1'. Se registra primero el padre y luego sus internas. La última interna requiere {end: true}; no se permite otra interna después de end. Las internas se ejecutan en orden antes del efecto del padre. end no publica ni detiene la cadena principal. until sigue siendo inclusivo y se refiere a índices principales. repeat repite toda la lista autorizada; los límites directos de trabajo cuentan también las internas. Los resultados pueden contener índices numéricos y de texto.

## Publicación

Cada set raíz crea un ámbito temporal de escritura. getSnapshot devuelve exclusivamente el valor publicado; los efectos leen valores preparados con context.read(state) y escriben mediante await context.set(state,value,options). Las transiciones internas del mismo Governor comparten el ámbito de la raíz. silent omite efectos, no la publicación final. Al completar correctamente la raíz se publican los cambios pendientes en orden de primera escritura pendiente. context.emit(a,b) publica anticipadamente esos estados en el orden solicitado; context.emit() publica todos los pendientes. Los snapshots se actualizan antes de notificar en orden. Una emisión no corta el ciclo. No se repiten notificaciones para valores iguales según Object.is. En caso de fallo o cancelación se descartan los valores todavía no publicados; los ya emitidos y los efectos externos no se revierten. Usar valores inmutables y no mutar objetos por referencia.

El programador debe usar context.set dentro de efectos y reservar state.set para iniciar operaciones externas: una llamada directa inicia otra cadena independiente y no puede atribuirse de forma segura al contexto asíncrono en navegadores. No esperar set directo del mismo Governor durante un bloqueo. onComplete mantiene su contrato anterior: continuación después de la publicación y liberación del bloqueo; su eventual fallo no revierte las publicaciones. La cancelación sigue siendo cooperativa. Las revisiones publicadas impiden sobrescrituras obsoletas cuando se cruzan cadenas raíz.

## Parallel y Priority

state.parallel([1,2], options?) registra un bloque de índices principales consecutivos, ya declarados y sin solapamientos. No se puede cortar un bloque con until. Las ramas empiezan concurrentemente, mantienen su orden interno y la lista principal espera a todas. No se crean threads. Cada rama prepara sus propias escrituras y lee su ámbito más los valores preparados por el padre. La primera versión solo admite context.set con silent en ramas y exige emitir después del bloque; no se ejecutan cascadas adicionales dentro de una rama ni se publica desde ella. Es una restricción deliberada para evitar efectos incompatibles con la resolución posterior. El resto de la lista puede propagar los estados explícitamente.

Por defecto un conflicto de escritura entre ramas dispara un error y solicita cancelar las demás. Priority es una función síncrona opcional que recibe {state,candidates}, con candidatos ordenados por índice principal, y devuelve el valor elegido. No se infiere prioridad. No comprueba tipos de valor en runtime; el programador debe devolver un valor compatible, sin efectos secundarios. No hay rollback de peticiones, temporizadores u otros efectos externos. El bloque espera el cierre de las ramas antes de liberar sus referencias; una rama no cooperativa puede retrasarlo. El orden de finalización de ramas puede variar.

## Fallos y recursos

Un error detiene la lista, cancela cooperativamente su cadena y se informa en consola desde la raíz. Se descartan escrituras no publicadas. No se almacenan ámbitos temporales tras el cierre. Se mantienen los límites anteriores y la retención de diagnóstico opt-in. No hay límite agregado de cascadas entre estados ni detección exhaustiva de deadlocks. El usuario puede retener recursos externos o referencias voluntariamente; el motor no puede forzar el GC.

## Pendientes

Validar la compilación y todas las pruebas en el repositorio; verificar cancelación y concurrencia con escenarios adicionales. Actualizar el manifiesto, scanner e inspector para representar los índices internos, end, bloques Parallel, Priority y emisiones (el inspector anterior no conoce estas declaraciones). Después implementar React Bridge/HOC, useSyncExternalStore con referencia estable por Governor, Strict Mode, SSR, Next.js, trazas vivas y benchmarks. React recibirá las notificaciones en orden de publicación, pero conserva el control del renderizado y batching.
