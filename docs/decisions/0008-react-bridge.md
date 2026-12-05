# ADR 0008 — React Bridge

Contrato aprobado: aislamiento por montaje, suscripción por StatePort, publicación controlada, orden de notificación del Dispatcher, desmontaje y ligereza.

## API

`createGovernor(factory)` crea un contexto tipado y devuelve `Provider`, `withGovernor(Component)` y `useGovernor()`. Cada Provider crea una instancia mediante la fábrica existente del core; el contexto contiene la referencia estable a states. El contexto más cercano prevalece en montajes anidados.

`useNanoState(port)` delega directamente en useSyncExternalStore con subscribe, getSnapshot y getServerSnapshot. El setter sigue siendo port.set(value, options); no se duplica estado ni se altera la propagación. React decide cuándo renderizar y agrupar notificaciones.

La definición debe ser pura: React puede invocar inicializadores de render más de una vez, abandonar renders o renderizar en el servidor. No iniciar tareas externas durante instantiate. Las instancias descartadas sin commit no tienen suscripciones activas y quedan para GC, no se garantiza llamar dispose en ellas. Los efectos reales se ejecutan únicamente mediante operaciones explícitas posteriores al montaje.

El cleanup de un Provider confirmado difiere dispose una microtarea para distinguir el replay síncrono de Strict Mode del desmontaje definitivo. No garantiza supervivencia ante desconexión prolongada de efectos (p. ej. Activity/Offscreen); esos casos requieren validación adicional. El core conserva cancelación cooperativa. SSR exige valores iniciales deterministas e inmutables, iguales en servidor y cliente; no hay singleton global ni serialización automática.

## Dependencias

React es peer dependency del adaptador, no del core. React DOM y jsdom se usan únicamente para pruebas. No se añaden clases.

## Validación

Pruebas de aislamiento, suscripciones selectivas, contexto anidado, publicación, desmontaje, Strict Mode, SSR e hidratación. Pendiente ejecutar instalación, build, typecheck y tests; validar React 18 y Next.js reales, desconexión de efectos y benchmarks.
