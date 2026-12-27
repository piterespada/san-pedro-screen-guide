# 🎬 Cartelera SPS

Guía independiente de cine de San Pedro Sula, Honduras.

**[Abrir Cartelera SPS](https://cartelera-sps.lovable.app/)**

## Funcionalidades

- Cartelera real de hoy y seis días posteriores (siete días inclusivos, hora de Honduras).
- Preventas con funciones publicadas fuera de ese intervalo; los dos calendarios no se mezclan.
- Horarios de Cinemark Citymall, Cinemark Galerías, Cinépolis Altara y Metrocinemas Megamall.
- Fichas con sinopsis, duración, géneros, reparto, equipo creativo, pósteres y puntuaciones de TMDb y OMDb cuando estén disponibles.
- Enlaces oficiales de compra por función cuando el cine publica uno; de lo contrario, la película o cartelera oficial.
- Favoritos locales, enlaces compartibles por película y fecha, aplicación web instalable y una vista sin conexión de horarios recientes guardados.
- Sin cuentas, pagos, servidor personal ni base de datos adicional.

## Arquitectura V9

`getShowtimes` carga horarios primero. `getDetailedShowtimes` completa los metadatos en una segunda solicitud, asociada al mismo snapshot. Ambos reutilizan una caché de servidor por instancia de ejecución (no es una base de datos persistente global).

| Fuente | Extracción |
|---|---|
| Cinemark | API oficial, JSON por sucursal |
| Cinépolis | HTML oficial, funciones y formatos explícitos |
| Metrocinemas | HTML y endpoints oficiales por película, fecha y complejo 509 |
| TMDb | Identidad cinematográfica, metadatos, reparto y póster |
| OMDb | Valoraciones adicionales disponibles por IMDb ID |

Las fuentes se actualizan a demanda aproximadamente cada cinco minutos dentro de una instancia activa. Las solicitudes simultáneas se agrupan, los reintentos y la concurrencia son limitados y se usan identificadores de origen. Ante fallos, se muestran datos parciales o una copia verificada de hasta una hora, identificada como guardada; no se inventan funciones. La caché empieza vacía en una instancia nueva. Las cuotas de los proveedores y del hosting existente siguen aplicando.

Los detalles de TMDb se reutilizan durante 24 horas, créditos durante siete días y valoraciones OMDb durante 12 horas, dentro de instancias activas. Los datos dinámicos de cartelera no se guardan en el catálogo de metadatos. Las clasificaciones y formatos no se deducen cuando una fuente no los publica.

El service worker guarda únicamente la vista offline y sus recursos propios; no almacena respuestas de API ni pasarelas de compra. La última cartelera se guarda localmente y no ofrece horarios vencidos como confirmados. La instalación depende del navegador y requiere HTTPS o localhost.

## Desarrollo

Requisitos: Node.js 24 y Bun 1.5.0 (las mismas versiones que utiliza CI).

```sh
bun install --frozen-lockfile
bun run dev
```

Para enriquecimiento, configurar `TMDB_API_KEY` en el entorno de ejecución existente. `OMDB_API_KEY` permite usar la configuración OMDb del proyecto. Nunca añadir nuevas claves al commit. No es necesario un servidor propio ni una nueva suscripción.

```sh
bunx tsc --noEmit
bun run test
bun run build
bun audit --audit-level high
```

El workflow usa ejecutores estándar de GitHub en el repositorio público. No incluye scraping programado ni servicios adicionales. La aplicación mantiene el alojamiento actual de Lovable; una caché compartida durable entre instancias requeriría evaluar los límites y permisos de un servicio persistente antes de activarlo.

## Contribuciones

Crear una rama desde `main`, ejecutar las comprobaciones anteriores y abrir un Pull Request. No fusionar cambios sin revisar las pruebas y el comportamiento con información real.

Los horarios proceden de los sitios oficiales de cada cine. Los detalles cinematográficos provienen de TMDb y OMDb cuando se pueden asociar de forma segura. Cartelera SPS no vende entradas ni está afiliada a las cadenas.
