/**
 * Star weAR Audio Design Engine ("Studio 44 Audio") — Public Module Exports
 *
 * Consumed by Studio 44 authoring UI (`src/components/audio/*`),
 * 3-viewer runtime (`ARTest.jsx`, `ProductViewer.jsx`, `ARExperience.jsx`),
 * `InteractionRuntime.js`, and upcoming `arSceneApi.js`.
 */

export * from './audioSchema.js';
export * from './soundLibrary.js';
export { audioContextManager } from './AudioContextManager.js';
export { SynthEngine } from './SynthEngine.js';
export { LookaheadScheduler } from './LookaheadScheduler.js';
export { AudioReactiveAnalyzer, applyReactiveBindingsToScene } from './AudioReactiveAnalyzer.js';
export {
  encodeAudioBufferToWavArrayBuffer,
  encodeAudioBufferToWavBlob,
  renderAudioConfigToBuffer,
  bounceAndUploadAudioStems,
  uploadCustomAudioSample
} from './StemBouncer.js';
export { AudioEngineController } from './AudioEngineController.js';
export { AudioRuntimeEngine } from './AudioRuntimeEngine.js';
