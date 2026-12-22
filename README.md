# GUITARVERSE · Núcleo v1

Estudio web local de amplificación y pedalera para guitarra eléctrica. Captura la señal de una interfaz de audio compatible, la procesa en tiempo real con Web Audio API / AudioWorklet y reproduce el resultado por auriculares o monitores. **Todo el audio permanece en el navegador**: [configuración de cuentas, presets en la nube y planes de demostración](SUPABASE.md).

La autoridad normativa del proyecto es [`CONSTITUCION.md`](./CONSTITUCION.md). El plan ejecutado y sus contratos están en [`specs/001-guitarverse-core/`](./specs/001-guitarverse-core/).

## Estado de implementación

- **Etapa 0 — Base técnica**: Astro + React + TypeScript estricto + Tailwind + Zustand + dnd-kit + Vitest; pipeline de compilación de AudioWorklets.
- **Etapa 1 — Captura y monitorización segura**: autorización explícita, único `AudioContext` por sesión, inicio silenciado, EC/NR/AGC solicitados en `false` y capacidades reales visibles; mute inmediato, desconexión con liberación, medidores, avisos y prueba de loopback aproximada.
- **Etapa 2 — Dinámica, drive y EQ**: noise gate y reverb personalizados con AudioWorklet; compresor, overdrive, distorsión y ecualizador paramétrico de 5 bandas con nodos nativos; bypass con crossfade de 10 ms.
- **Etapa 3 — Amplificadores y gabinete IR**: Clean/Crunch/High Gain diferenciados (ganancia, saturación, tono y master); gabinete con `ConvolverNode`; 3 IRs CC0 incluidas, validación WAV e importación de IR de usuario.
- **Etapa 4 — Modulación/tiempo y cadena editable**: chorus, delay con feedback máximo 0.85, reverb algorítmico; cadena editable con dnd-kit, teclado y botones ↑/↓.
- **Etapa 5 — Presets y pruebas**: esquema JSON `schemaVersion: 1`, migraciones explícitas, importación/exportación, persistencia IndexedDB y biblioteca de presets; pruebas automatizadas de parámetros, DSP, worklets, IR, esquema y store.
- **Etapa 6 — Herramientas de estudio (implementada, aprobada por el propietario)**: afinador cromático local, metrónomo con scheduler Web Audio, looper con AudioWorklet después de la cadena, grabación local con `MediaRecorder` y descarga sin subida, y aprendizaje MIDI de controles CC hacia parámetros numéricos y nivel maestro. Incluye la corrección crítica de los AudioWorklets (`extends AudioWorkletProcessor`), que impedía aplicar gate/reverb en navegadores reales.
- **Etapa 6 — No implementado**: servicios cloud (no son viables sin contradecir la Constitución: el audio no se envía a servidores y cualquier backend requiere aprobación explícita) y DSP avanzado con Faust/WebAssembly (aplazado hasta justificar técnicamente su necesidad).
- **Rediseño de amplificadores (implementado)**: escenario de amplificación esqueumórfico construido con CSS/SVG (cuero/vinilo, panel metálico, perillas 3D, rejilla, conos con profundidad, piloto, interruptor físico, jack de 6,35 mm, tornillos, esquineros y asa). Incluye 7 modelos originales con voicing y skin propios (BRITISH ROCK, AMERICAN CLEAN, VINTAGE BLUES, MODERN METAL, CLASS A CHIME, HIGH GAIN y ACOUSTIC AMP), formatos combo y cabezal + gabinete (1x8, 1x10, 1x12, 2x12 y 4x12), perillas reales GAIN/VOLUME/BASS/MIDDLE/TREBLE/PRESENCE/RESONANCE/MASTER/REVERB conectadas al DSP y animación opcional de conos ligada al medidor de salida. El interruptor POWER apaga el amplificador con silencio real y rampa de 25 ms, deshabilita sus controles y conserva los ajustes.

> La validación con guitarra real, interfaz de audio y navegador Chrome/Edge en Windows está pendiente y debe completarse con el checklist manual. No se declara compatibilidad ni latencia no medidas.

## Requisitos

- Node.js >= 22.23.4 y `pnpm`.
- Chrome o Edge de escritorio en Windows para la validación objetivo.
- Servir en `https://` o `localhost` (los navegadores exigen contexto seguro para `getUserMedia`).
- Auriculares para monitorizar y evitar realimentación acústica.

## Instalación y comandos

```powershell
pnpm install
pnpm dev              # compila worklets y arranca Astro en localhost:4321
pnpm build            # compila worklets y genera dist/
pnpm typecheck        # tsc de aplicación + worklets
pnpm test             # Vitest (unitarias, DSP, presets)
pnpm worklets         # compila src/audio/worklets -> public/worklets
```

Si se usa el servidor en segundo plano:

```powershell
pnpm astro dev --background
pnpm astro dev status
pnpm astro dev logs
pnpm astro dev stop
```

## Uso básico

1. Abrir la aplicación: estado `desconectado`, monitorización apagada, master a `-12 dB` y silenciado.
2. Pulsar **Autorizar entrada**, elegir entrada/canal/salida cuando el navegador lo permita y revisar las capacidades reales mostradas.
3. Pulsar **Activar monitorización** (fade-in seguro). Usar auriculares y volumen bajo.
4. Editar la cadena: la cadena inicial es **Overdrive → Amplificador Crunch → Gabinete IR**; el resto de módulos (gate, compresor, distorsión, EQ, Clean, High Gain, chorus, delay, reverb) se añaden desde el desplegable. Seleccionar un módulo permite ajustar parámetros reales, alternar bypass, añadir/eliminar, reordenar con el asa (puntero o teclado) o con los botones ↑/↓. Los amplificadores y el gabinete se controlan desde el **escenario de amplificación**.
5. En el **escenario de amplificación**: elegir uno de los 7 modelos (cambia skin, formato y voicing), girar cada perilla con arrastre vertical/horizontal, rueda, flechas (Mayús para ajuste fino) o doble clic para volver al valor por defecto, y usar el interruptor **POWER** para encender o apagar el amplificador. Si hay varios amplificadores en la cadena aparecen pestañas para alternar entre ellos.
6. En la franja **GABINETE** del escenario: elegir el formato (1x8, 1x10, 1x12, 2x12 o 4x12), la respuesta impulsiva incluida o importada, activar/desactivar el IR, ajustar su nivel y la animación de conos. La importación de IR de usuario (.wav) también está disponible aquí.
7. En **Presets**, guardar la cadena actual con un nombre, recargar la aplicación si se desea, cargar/duplicar/renombrar/eliminar presets o importar/exportar JSON. Los presets v1 anteriores siguen siendo válidos: los parámetros nuevos de amplificador y gabinete se completan con sus valores por defecto.
8. **Herramientas**: activar el **afinador** (analiza la entrada antes de la cadena), iniciar el **metrónomo** (clic audible a través del master), grabar/reproducir/sobregrabar/borrar un **loop** de hasta 20 s después de la cadena y usar la **grabadora local** para capturar la salida maestra (máximo 5 minutos) y descargarla como archivo.
9. **MIDI** (Chrome/Edge de escritorio): activar Web MIDI, elegir la entrada, pulsar **MIDI** junto a una perilla del amplificador o del gabinete, a un parámetro numérico de otro módulo o al nivel maestro y mover un control CC para aprenderlo. Las asignaciones viven solo durante la sesión actual.
10. **Silenciar** aplica mute inmediato; **Desconectar y liberar** detiene tracks, grabaciones, temporizadores, MIDI y libera el contexto.

## Arquitectura

```text
src/
├── pages/index.astro              # Shell Astro
├── layouts/Layout.astro
├── components/
│   ├── studio/StudioApp.tsx       # Única isla React persistente
│   ├── devices/DevicePanel.tsx    # Captura, selección, master y diagnóstico
│   ├── chain/ChainPanel.tsx       # Cadena editable (dnd-kit + teclado/botones)
│   ├── amp/                       # Escenario esqueumórfico: AmpStage, Knob, AmpCabinet
│   ├── modules/ModulesPanel.tsx   # Parámetros reales de pedales, aprender MIDI; aviso para amplis/gabinete
│   ├── presets/PresetLibrary.tsx  # Biblioteca local de presets
│   ├── tools/                     # Afinador, metrónomo, looper, grabadora y MIDI
│   └── ui/                        # Meter y avisos de seguridad
├── stores/studioStore.ts          # Zustand: solo estado serializable
├── audio/
│   ├── engine/                    # AudioEngine, CommandBus, ModuleChain, GraphBuilder, Looper
│   ├── devices/deviceSelection.ts
│   ├── effects/                   # Parámetros, modelos de amplificador (ampModels) y factory DSP
│   ├── extensions/config.ts       # Constantes, clamps y estados de herramientas
│   ├── midi/mappings.ts           # Identidad y comparación de objetivos MIDI
│   ├── cabinets/                  # Catálogo, validación WAV y librería de IR
│   ├── worklets/                  # Fuentes TS de AudioWorklet -> public/worklets/
│   └── dsp/                       # Funciones puras compartidas con Vitest (incl. pitch)
├── presets/                       # schema, migrations, importExport
├── persistence/indexedDb.ts       # Stores locales: presets y resources
├── types/index.ts
└── styles/                        # global.css (tokens base) y amp.css (escenario esqueumórfico)
public/
├── worklets/                      # JS generado de los worklets
└── ir/                            # 3 IRs CC0 + LICENSES.md
tests/                             # Vitest: unit, dsp, presets
```

- El motor (`AudioEngine`) es el único dueño del `AudioContext`, del grafo y de los recursos de dispositivo. La UI solo envía comandos tipados por `CommandBus` y se suscribe a eventos; nunca manipula nodos de audio.
- `ModuleChain` reconstruye la cadena en un grafo paralelo y aplica crossfade de 10 ms al intercambiar o reordenar, sin recrear el `AudioContext`.
- El looper se inserta como AudioWorklet entre el final de la cadena (`postChain`) y el master, con crossfade de 10 ms y un camino directo de respaldo (`postChainDirect`) si el worklet no está disponible. El metrónomo conecta al master; la grabación captura la salida maestra post-limitador en un `MediaStreamAudioDestinationNode`.
- Afinador, metrónomo y looper notifican su estado mediante eventos del motor; en Zustand solo se guardan metadatos serializables. Los `Blob` de grabación permanecen en el motor.
- Los tres AudioWorklet (`guitarverse-gate`, `guitarverse-reverb`, `guitarverse-looper`) extienden `AudioWorkletProcessor`; `pnpm worklets` debe ejecutarse antes de servir para regenerar `public/worklets/`.
- Los comandos de reconfiguración de dispositivo se serializan para que `startMonitoring` espere a que termine `selectDevice`.
- La persistencia usa IndexedDB (`presets` y `resources`). Los presets se validan estrictamente contra `schemaVersion: 1`; versiones futuras o JSON inválido se rechazan sin modificar los presets existentes. Las IRs de usuario se guardan como Blob con sus metadatos, nunca dentro del store de Zustand.
- Los 7 modelos de amplificador son voicings y skins propias sobre los 3 módulos DSP existentes (`amp-clean`, `amp-crunch`, `amp-high-gain`); el parámetro enum `model` identifica el modelo y la UI aplica su voicing al seleccionarlo. El DSP del amplificador amplía la cadena con `volume`, `resonance` (lowshelf 110 Hz), `presence` (highshelf 4,2 kHz) y un reverb corto por convolución con impulso procedural (sin assets externos). Los parámetros nuevos son opcionales en `ParamSpec` para mantener compatibilidad con presets v1.
- `AmpStage` es un componente React dentro de la única isla persistente: las perillas envían `setParam` al store y este al motor; nunca tocan nodos de audio. El apagado del amplificador usa el bypass del módulo con `passDryWhenBypassed: false` (silencio real, rampa de 25 ms); los pedales conservan el bypass true-bypass. La animación de conos es opcional, se guarda en `localStorage` (`gv.coneAnimation`), deriva de `meters.outputPeak` y se desactiva con `prefers-reduced-motion`.
- El escenario esqueumórfico es 100 % CSS/SVG (gradientes, texturas procedurales y SVG de escala): no hay imágenes estáticas ni logotipos comerciales. Los formatos de gabinete (1x8 a 4x12) cambian el número de conos y el tamaño visual, no el motor de IR.

## Seguridad, privacidad y límites

- Captura y monitorización son siempre explícitas; cargar un preset no autoriza la entrada ni activa la captura.
- Se solicitan `echoCancellation`, `noiseSuppression` y `autoGainControl` en `false`; la UI muestra los valores efectivos del track.
- Mute inmediato y limitador maestro activo por defecto; los parámetros se sanean y acotan (`NaN`/`Infinity` no alcanzan el DSP).
- `delay.feedback` está limitado a `0.85`; el guardado y la importación rechazan valores superiores.
- La prueba de loopback mide ida y vuelta con una señal conocida y se etiqueta como **aproximada / dependiente del hardware**; nunca se presenta `baseLatency` como latencia total.
- IRs admitidas: WAV PCM 16/24 bits, mono o estéreo, duración ≤ 5 s y tamaño ≤ 10 MB.
- Las 3 IRs incluidas son síntesis del proyecto bajo CC0 1.0 Universal; el detalle está en [`public/ir/LICENSES.md`](./public/ir/LICENSES.md). Las IRs importadas por el usuario son responsabilidad de este en cuanto a licencia y origen.
- Afinador, looper, metrónomo y MIDI funcionan íntegramente en el navegador; la grabación se genera en memoria y solo se descarga si el usuario lo pide. No hay backend, cuentas ni telemetría.
- El afinador está pensado para señal monofónica y se apoya en la entrada previa a la cadena; no sustituye a un afinador polifónico. El looper no guarda samples en disco ni persiste entre recargas; las asignaciones MIDI tampoco se persisten.
- Metrónomo y looper son independientes entre sí (sin sincronización automática). La grabación captura la salida maestra, por lo que el mute del master produce silencio grabado.
- Apagar un amplificador con **POWER** corta su salida por completo (no pasa señal seca): en estado OFF el LED se apaga, las perillas y el selector de modelo se deshabilitan y la configuración se conserva para volver a encenderlo. El apagado del amplificador no sustituye al mute del master ni a la desconexión del dispositivo.
- Los nombres, acabados y voicings de los modelos de amplificador son originales de GUITARVERSE; no reproducen logotipos, gráficos ni marcas comerciales.

## Pruebas automatizadas

Última ejecución local (2026-12-22):

- `pnpm typecheck`: OK (aplicación y worklets).
- `pnpm test`: **15 archivos, 65 pruebas OK**.
- `pnpm build`: OK.

Cobertura actual de Vitest:

- `tests/unit/`: parámetros y rangos (`PARAM_SPECS`), modelos de amplificador y compatibilidad de voicings con los rangos DSP (`ampModels`), sanitización y master, selección/capacidades de dispositivo, validación WAV de IR, utilidades numéricas, clamps/estado de extensiones, MIDI puro y flujo MIDI del motor (activar, aprender CC, aplicar a master, eliminar, liberar).
- `tests/dsp/`: curva de saturación, detección de tono del afinador (A4, E2, silencio, referencia alternativa) y worklets de gate/reverb/looper ejecutados con un arnés que exige herencia real de `AudioWorkletProcessor`, registra los procesadores y usa señales conocidas (grabación, bucle, parada, sobregrabación, limpieza).
- `tests/presets/`: round-trip export→import→export, rechazo de JSON/versión/tipo/rango/IDs/fechas, carga de preset en el motor sin activar captura, IR ausente con bypass y aviso, migración de presets v1 sin los parámetros opcionales nuevos, y acciones de la biblioteca en el store.
- `tests/unit/irLoader.test.ts` y `public/ir/LICENSES.md` cubren formato y licencias de IR.

Además se ejecutó una comprobación automatizada en Chrome headless con dispositivo de audio simulado: autorización, monitorización, cadena por defecto (overdrive → amp-crunch → cabinet), afinador, metrónomo, grabación/reproducción/parada/sobregrabación/borrado de loop, grabación local con archivo resultante y descarga habilitada, sin errores de consola ni excepciones. También se midió la salida grabada con un tono de prueba de 440 Hz para confirmar que la señal procesada contiene armónicos y nivel audible. No sustituye la validación con hardware real.

Para el rediseño de amplificadores se verificó en Chrome headless (escritorio 1440 px y móvil 390 px, sin desbordamiento horizontal): render de los modelos y skins, cambio de modelo con voicing y formato de gabinete, perillas por teclado/rueda/arrastre/doble clic, apagado POWER con LED apagado y 9 perillas deshabilitadas, gabinetes de 1 y 4 conos, franja de gabinete con IR y formatos, y ausencia de errores de consola o excepciones. La comprobación auditiva con guitarra y dispositivo real sigue pendiente.

## Validación manual pendiente (hardware real)

Completar en Chrome y Edge de escritorio en Windows con guitarra e interfaz real; ver [`specs/001-guitarverse-core/quickstart.md`](./specs/001-guitarverse-core/quickstart.md):

- [ ] Arranque seguro: `desconectado`, mute inicial, sin petición automática de permisos.
- [ ] Permiso denegado: estado de error claro con acción recomendada.
- [ ] Autorización y monitorización con auriculares; EC/NR/AGC reales visibles.
- [ ] Cambio de entrada/canal/salida y fallback a salida del sistema cuando `setSinkId` no está disponible.
- [ ] Cambio/desconexión de dispositivo durante monitorización: mute, aviso y paso a estado seguro.
- [ ] Verificación audible de los 12 módulos, de cada parámetro mínimo y del bypass.
- [ ] Añadir, eliminar y reordenar durante monitorización sin reinicio ni cortes severos (crossfade 10 ms).
- [ ] Guardar preset, recargar, cargar y comprobar orden/tipos/parámetros/bypass/master sin activar captura.
- [ ] Exportar e importar JSON; probar JSON inválido y `schemaVersion` futura sin perder presets.
- [ ] Importar IR de usuario válida e inválida; comprobar avisos y cambios audibles.
- [ ] Prueba de loopback con hardware y condiciones documentadas (resultado aproximado).
- [ ] Cadena completa aplicada sobre guitarra real (gate/reverb/amplis/gabinete audibles; verificar que el fallo de worklets no vuelve a aparecer).
- [ ] Afinador con las seis cuerdas y referencia A4 variable; comprobar nota, cents y confianza.
- [ ] Metrónomo audible, acento del primer pulso y silencio al mutar el master.
- [ ] Looper: grabar, detener, reproducir, sobregrabar, borrar y comprobar que el camino seco sigue sonando si el worklet no carga.
- [ ] Grabación local con guitarra: iniciar/detener/descargar y reproducir el archivo; comprobar límite de 5 minutos, descartar y comportamiento con master silenciado.
- [ ] MIDI con controlador físico: seleccionar entrada, aprender CC en un parámetro de módulo y en el master, mover el control y comprobar respuesta y borrado.
- [ ] Comprobar avisos y estados cuando Web MIDI o `MediaRecorder` no están disponibles.
- [ ] Amplificadores — escenario visual: comprobar los 7 modelos (skin, chasis combo o cabezal + gabinete, panel, perillas, rejilla, conos, piloto, logo y tornillos) en escritorio y móvil, sin desbordamientos ni solapes.
- [ ] Amplificadores — perillas: probar GAIN, VOLUME, BASS, MIDDLE, TREBLE, PRESENCE, RESONANCE, MASTER y REVERB con arrastre, rueda, flechas, Mayús (ajuste fino), doble clic (valor por defecto) y foco de teclado; confirmar cambio audible y valor mostrado.
- [ ] Amplificadores — POWER: al apagar, LED apagado, silencio total sin señal seca, controles deshabilitados y ajustes conservados; al encender de nuevo, sin clics ni saltos y con el voicing intacto.
- [ ] Amplificadores — modelos: cambiar entre los 7 modelos y comprobar que el voicing, el formato y el tamaño de gabinete se aplican de forma audible y coherente.
- [ ] Amplificadores — gabinetes: probar 1x8, 1x10, 1x12, 2x12 y 4x12 (número de conos y aspecto), IR incluida/importada, ON/OFF del IR, nivel e importación desde la franja de gabinete.
- [ ] Amplificadores — animación de conos: activar/desactivar, comprobar que sigue la amplitud de salida, que se conserva tras recargar y que respeta `prefers-reduced-motion`.
- [ ] Amplificadores — MIDI: aprender un CC sobre una perilla del amplificador y sobre el nivel del gabinete, mover el control físico y comprobar respuesta y borrado.
- [ ] Amplificadores — presets: guardar/cargar un preset con modelo, parámetros nuevos y tamaño de gabinete; cargar un preset v1 antiguo y confirmar que se completa sin errores.
- [ ] Sesión prolongada de 30 minutos sin glitches crecientes.

Estos puntos quedan pendientes hasta disponer de hardware real; no deben darse por verificados solo con las pruebas automáticas.
