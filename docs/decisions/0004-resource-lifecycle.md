# ADR 0004 — Liberación de recursos y límites explícitos

No se agregan clases ni recolector de basura. Se amplían State, Dispatcher, ExecutionChain, Governor y ResourceMonitor.

El historial diagnóstico se desactiva por defecto. retainHistory: true habilita el buffer limitado por historyLimit (100 por defecto). El resultado de set conserva su resumen acotado como valor devuelto al consumidor, no como historial persistente. Al terminar una cadena se elimina su registro activo y se vacía su registro temporal de índices. Al destruir un Governor se rechazan las operaciones en cola, se solicita cancelación cooperativa de cadenas activas, se eliminan suscripciones, señales, referencias a valores iniciales y actuales, registros internos e historial. dispose es idempotente. Leer un estado destruido produce error.

recommendedIterations (10), recommendedSignals (100) y continuousExecutionMs (16) siguen siendo advertencias orientativas. maxIterations y maxSignals son máximos opcionales por plan directo, validados antes de mutar. Sin declaración se usa Number.MAX_SAFE_INTEGER como límite representable; no son garantías de rendimiento. maxPending limita la cola por instancia (100 por defecto). Superar un máximo rechaza la operación; no recorta vueltas. No hay límite acumulado de transiciones hijas todavía.

La liberación elimina referencias propias, no fuerza el GC. Un efecto del usuario que no coopera con AbortSignal puede seguir pendiente y retener recursos; las conexiones y temporizadores externos requieren limpieza del desarrollador. No hay rollback de efectos externos. La exclusividad multi-Governor y detección completa de deadlocks siguen pendientes. Validación local y benchmarks pendientes.

Este ADR sustituye la retención automática del ADR 0002.
