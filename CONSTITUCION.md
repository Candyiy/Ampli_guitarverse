# Constitución del Proyecto: GUITARVERSE

**Versión:** 1.0 — propuesta para aprobación

## 1. Naturaleza del proyecto
GUITARVERSE es una aplicación web de simulación de amplificadores, gabinetes y pedales para guitarra eléctrica. Su propósito es capturar la señal de una guitarra mediante una interfaz de audio compatible, procesarla localmente en tiempo real y reproducir el resultado por auriculares o monitores. Debe ser un producto funcional, no una maqueta visual.

## 2. Stack tecnológico obligatorio
- Astro: estructura, páginas y navegación de la plataforma.
- React: estudio interactivo, montado como una única isla cliente persistente durante la sesión musical.
- TypeScript: código de aplicación y motor de audio; los worklets se compilarán a JavaScript compatible.
- Tailwind CSS: estilos y diseño adaptable.
- Web Audio API y AudioWorklet: motor de audio y DSP personalizado.
- MediaDevices API: permisos, enumeración y captura de dispositivos.
- Zustand: estado de interfaz y configuración, sin almacenar muestras de audio en el estado reactivo.
- dnd-kit: organización de la cadena de efectos.
- IndexedDB: persistencia local de presets y recursos del usuario.
- pnpm: gestión de dependencias.
- Faust y WebAssembly: extensiones opcionales para DSP avanzado, previa justificación técnica.
- No se requiere backend, autenticación ni base de datos remota para el núcleo funcional. Su incorporación exige aprobación.

## 3. Reglas de dominio inmutables
1. El audio de guitarra se procesará localmente; no se enviará a servidores.
2. El sistema utilizará un único AudioContext activo por sesión y un motor independiente de React.
3. El usuario deberá autorizar explícitamente la captura y activar la monitorización. Se iniciará silenciada o con ganancia conservadora.
4. Se permitirá seleccionar la entrada, el canal cuando esté disponible y la salida cuando el navegador lo permita; en caso contrario se utilizará la salida del sistema y se informará al usuario.
5. Se solicitará desactivar cancelación de eco, reducción de ruido y ganancia automática; se comprobarán las capacidades reales del dispositivo.
6. Los efectos deberán modificar audio real. Ningún control podrá ser exclusivamente decorativo.
7. Cada efecto tendrá parámetros acotados, activación, bypass y valores iniciales seguros.
8. La cadena será editable: añadir, eliminar, ordenar y configurar módulos. Las transiciones deberán minimizar clics, saltos de volumen y cortes.
9. Se incluirá control maestro, mute inmediato, medidores de entrada/salida y protección frente a niveles excesivos y valores DSP inválidos.
10. Los presets deberán restaurar el orden, tipo, parámetros y estado de los módulos. No activarán la captura automáticamente.
11. La navegación interna del estudio no deberá reiniciar el motor; al finalizar la sesión se liberarán dispositivos y recursos.

## 4. Equipos mínimos obligatorios
| Módulo | Parámetros mínimos |
|---|---|
| Noise Gate | Threshold, attack, release |
| Compressor | Threshold, ratio, attack, release, makeup gain |
| Overdrive | Drive, tone, level |
| Distortion | Gain, tone, level |
| Amplificador Clean, Crunch y High Gain | Gain, bass, middle, treble, master |
| Gabinete | Selección de IR, nivel, bypass |
| Chorus | Rate, depth, mix |
| Delay | Time, feedback, mix |
| Reverb | Decay o selección de IR, mix |
| Ecualizador | Frecuencia y ganancia por banda |

Los amplificadores deberán implementar etapas de ganancia, saturación y filtrado coherentes. No se afirmará que reproducen fielmente equipos comerciales sin validación. Los gabinetes admitirán IR WAV válidas y recursos con licencia adecuada. Se limitará la realimentación de delay para evitar inestabilidad.

## 5. Arquitectura del audio
Flujo inicial: entrada → gate → compresor → drive → amplificador → gabinete IR → chorus → delay → reverb → salida maestra. El usuario podrá modificar el orden de los módulos de efectos.

- Utilizar nodos nativos cuando sean suficientes: GainNode, BiquadFilterNode, DynamicsCompressorNode, WaveShaperNode, DelayNode y ConvolverNode.
- Utilizar AudioWorklet para algoritmos personalizados; se prohíbe ScriptProcessorNode.
- Evitar operaciones bloqueantes, acceso a red y asignaciones innecesarias dentro del procesamiento DSP.
- Suavizar cambios de parámetros mediante automatización o interpolación.
- Mantener una gestión explícita de canales mono y estéreo, frecuencia de muestreo y ciclo de vida de nodos.
- Solicitar latencyHint: interactive. No garantizar tamaños de buffer ni acceso directo a ASIO desde el navegador.

## 6. Interfaz y experiencia de usuario
- Estética oscura profesional, inspirada en equipos musicales, con diseños originales.
- Pedalera visual con perillas, interruptores, indicadores y controles accesibles mediante teclado.
- Panel de configuración de dispositivos, niveles y diagnóstico.
- Biblioteca de presets locales con creación, edición, duplicación, eliminación e importación/exportación JSON versionado.
- Mostrar estados reales: desconectado, conectado, monitorizando, error y dispositivo no disponible.
- Priorizar escritorio; la adaptación móvil no implica garantizar compatibilidad de interfaces USB móviles.

## 7. Rendimiento y compatibilidad
- Prioridad inicial: Chrome y Edge de escritorio en Windows; comprobar otros navegadores antes de declarar soporte.
- Ejecutar en HTTPS o localhost.
- Objetivo de ingeniería: latencia total de ida y vuelta inferior a 20 ms cuando el hardware lo permita; preferiblemente inferior a 10 ms. No es una garantía.
- Medir latencia real mediante prueba de loopback cuando sea posible. No presentar baseLatency u outputLatency como latencia total de entrada y salida.
- Probar desconexiones, permisos denegados, suspensión del contexto, cambios de dispositivo y sobrecarga de CPU.
- Advertir sobre monitorización directa simultánea, realimentación acústica y niveles altos; recomendar auriculares y volumen inicial bajo.

## 8. Organización y calidad del código
Separar src/audio/engine, effects, amplifiers, cabinets, worklets y dsp de src/components, stores, pages y persistencia. Los módulos DSP tendrán interfaces tipadas y reutilizables. Validar parámetros y archivos importados. No introducir dependencias innecesarias, secretos en el cliente ni recursos sin licencia. Documentar instalación, arquitectura y limitaciones.

## 9. Desarrollo por etapas
1. Captura, monitorización segura, selección de dispositivos y prueba de latencia.
2. Gate, compresor, drive, distorsión y ecualización.
3. Amplificadores y gabinete IR.
4. Chorus, delay, reverb y cadena editable.
5. Presets, interfaz profesional y pruebas integrales.
6. Extensiones sujetas a aprobación: afinador, metrónomo, looper, grabación, MIDI, DSP avanzado y servicios en la nube.

## 10. Criterios de aceptación
- La guitarra física se escucha procesada a través de una interfaz compatible.
- Todos los módulos obligatorios producen cambios audibles verificables y tienen bypass funcional.
- Se pueden reorganizar efectos y recuperar presets tras recargar la aplicación.
- El usuario puede silenciar y desconectar la sesión de forma segura.
- Las pruebas automatizadas cubren parámetros, serialización y DSP con señales conocidas; las pruebas manuales incluyen guitarra e interfaz reales, latencia y estabilidad durante una sesión prolongada.
- El proyecto compila, pasa comprobaciones de tipos y documenta las pruebas realizadas y pendientes.
- No se declara compatibilidad, fidelidad sonora ni rendimiento que no se hayan comprobado.

## 11. Gobernanza
Esta constitución prevalece sobre prompts, especificaciones, planes y decisiones de implementación. Los cambios de stack, alcance obligatorio, privacidad o arquitectura requieren autorización explícita del propietario. El agente deberá informar conflictos, limitaciones y decisiones pendientes antes de alterar estas reglas. Cada modificación incrementará la versión y documentará su motivo.

## Referencias técnicas
- https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet
- https://developer.mozilla.org/en-US/docs/Web/API/AudioContext
- https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API
