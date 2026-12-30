import React, { useEffect, useState, useRef, useCallback, Fragment } from 'react';
import { useParams } from 'react-router-dom';
import 'aframe';
import 'mind-ar/dist/mindar-image-aframe.prod.js';
import * as THREE from 'three';
import BuyNowButton from '../components/BuyNowButton';
import ARLightDiagnosticsDrawer from '../components/ARLightDiagnosticsDrawer';
import ARAnimationCameraHUD from '../components/ARAnimationCameraHUD';
import { ArmatureManager, bindTargetToArmature, unbindArmature, RigAnimationBridge } from '../rigging';
import {
  InteractionRuntime,
  analyzeInteractionTimelinePolicy,
  applyInteractionGovernanceToAnimationManager,
  getGroupIdFromKey,
  resolveTargetObjectInScene
} from '../interactions';
import { AudioRuntimeEngine } from '../audio';
import { useAuth } from '../context/AuthContext';
import { isYouTubeShortUrl, resolveSceneVideoTargets, getVideoTargetMaterialSlots } from '../utils/aframe-components';
import { registerSurfaceScatterComponent } from '../utils/surfaceScatter';
import { db, storage } from '../firebase';

// Initialize Surface Scattering & Instanced Foliage Distribution component
registerSurfaceScatterComponent();
import { doc, getDoc, getDocFromServer, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { ref, getDownloadURL } from 'firebase/storage';

// Disable Three.js internal caching to guarantee latest GLTF/GLB models are always fetched
if (typeof THREE !== 'undefined' && THREE.Cache) {
  THREE.Cache.enabled = false;
  THREE.Cache.clear();
}

const ARExperience = ({ propBatchId, onBack, isTestMode }) => {
  const { batchId: routeBatchId } = useParams();
  const batchId = (propBatchId || routeBatchId || '').trim();

  // Superuser Authentication Guard - Diagnostics and DevTools are strictly restricted to authenticated superusers
  const { currentUser, isSuperAdmin, isSuperUser } = useAuth();
  const isSuperUserAuthenticated = Boolean(
    currentUser && (
      isSuperAdmin ||
      isSuperUser ||
      currentUser.email?.toLowerCase() === 'brandonrobinson81@gmail.com'
    )
  );

  const [arData, setArData] = useState(null);
  const [customLights, setCustomLights] = useState([]);
  const [liveStudioLighting, setLiveStudioLighting] = useState(null);
  const [livePortalConfig, setLivePortalConfig] = useState(null);
  const [liveParticleConfig, setLiveParticleConfig] = useState(null);
  const [error, setError] = useState(null);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [mediaPlaying, setMediaPlaying] = useState(true);
  const [mediaMuted, setMediaMuted] = useState(false);
  const [liveRiggingConfig, setLiveRiggingConfig] = useState(null);
  const arArmatureManagerRef = useRef(null);
  const [liveAudioConfig, setLiveAudioConfig] = useState(null);
  const arAudioRuntimeRef = useRef(null);
  const arAudioRafRef = useRef(null);

  // Real-Time Batch Lighting, Fog, Particles & Scene Synchronization
  // Automatically syncs newly added or modified lights/effects when saved from ARTest or another admin session
  useEffect(() => {
    if (!batchId) return;
    const cleanBatchId = String(batchId).trim();
    if (!cleanBatchId) return;

    const batchDocRef = doc(db, 'batches', cleanBatchId);
    const unsubscribe = onSnapshot(batchDocRef, (docSnap) => {
      if (!docSnap.exists()) return;
      const bData = docSnap.data();
      if (!bData) return;

      const incomingLights = bData.customLights || bData.ar_config?.customLights || bData.ar_config?.lighting?.customLights;
      if (Array.isArray(incomingLights)) {
        setCustomLights((prev) => {
          if (JSON.stringify(prev) !== JSON.stringify(incomingLights)) {
            console.log('[ARExperience] Real-time batch lighting sync received from Firestore:', incomingLights);
            return incomingLights;
          }
          return prev;
        });
      }

      const incomingPortal = bData.portalConfig || bData.ar_config?.portalConfig || bData.portal_config || bData.ar_config?.portal_config || bData.portal || null;
      if (incomingPortal && typeof incomingPortal === 'object') {
        setLivePortalConfig((prev) => {
          if (JSON.stringify(prev) !== JSON.stringify(incomingPortal)) {
            console.log('[ARExperience] Real-time batch portal sync received from Firestore:', incomingPortal);
            return incomingPortal;
          }
          return prev;
        });
      }

      const incomingParticles = bData.particleConfig || bData.ar_config?.particleConfig || bData.particle_config || bData.ar_config?.particle_config || bData.particlesConfig || bData.particles;
      if (incomingParticles && typeof incomingParticles === 'object') {
        setLiveParticleConfig((prev) => {
          if (JSON.stringify(prev) !== JSON.stringify(incomingParticles)) {
            console.log('[ARExperience] Real-time batch particle sync received from Firestore:', incomingParticles);
            return incomingParticles;
          }
          return prev;
        });
      }

      const incomingAnimation = bData.animationConfig || bData.ar_config?.animationConfig || null;
      if (incomingAnimation && typeof incomingAnimation === 'object' && incomingAnimation.targets && Object.keys(incomingAnimation.targets).length > 0) {
        setLiveAnimationConfig((prev) => {
          if (JSON.stringify(prev) !== JSON.stringify(incomingAnimation)) {
            console.log('[ARExperience] Real-time batch animation sync received from Firestore:', Object.keys(incomingAnimation.targets));
            return incomingAnimation;
          }
          return prev;
        });
      }

      const incomingGroups = bData.sceneGroups || bData.ar_config?.sceneGroups || null;
      if (Array.isArray(incomingGroups)) {
        setLiveSceneGroups((prev) => (JSON.stringify(prev) !== JSON.stringify(incomingGroups) ? incomingGroups : prev));
      }

      const incomingRig = bData.riggingConfig || bData.ar_config?.riggingConfig || null;
      if (incomingRig && typeof incomingRig === 'object' && Array.isArray(incomingRig.armatures)) {
        setLiveRiggingConfig((prev) => (JSON.stringify(prev) !== JSON.stringify(incomingRig) ? incomingRig : prev));
      }

      const incomingInteractions = bData.interactionsGraph || bData.ar_config?.interactionsGraph || null;
      if (incomingInteractions && typeof incomingInteractions === 'object') {
        setLiveInteractionsGraph((prev) =>
          JSON.stringify(prev) !== JSON.stringify(incomingInteractions) ? incomingInteractions : prev
        );
      }

      const incomingAudio = bData.audioConfig || bData.ar_config?.audioConfig || null;
      if (incomingAudio && typeof incomingAudio === 'object') {
        setLiveAudioConfig((prev) =>
          JSON.stringify(prev) !== JSON.stringify(incomingAudio) ? incomingAudio : prev
        );
      }

      setLiveStudioLighting((prev) => {
        const next = { ...(prev || {}) };
        let changed = false;
        const lightingKeys = [
          'ambientColor', 'ambientIntensity',
          'dir1Color', 'dir1Intensity', 'dir1Position',
          'dir2Color', 'dir2Intensity', 'dir2Position',
          'rimColor', 'rimIntensity', 'rimPosition',
          'exposure', 'envPreset', 'envIntensity', 'envImage', 'fogColor', 'fogDensity'
        ];
        lightingKeys.forEach((k) => {
          const val = bData[k] ?? bData.ar_config?.[k];
          if (val !== undefined && next[k] !== val) {
            next[k] = val;
            changed = true;
          }
        });
        return changed ? next : prev;
      });

      // Force scene recompilation so Three.js renders updated lights immediately
      const sceneEl = sceneRef.current || document.querySelector('a-scene');
      if (sceneEl) {
        sceneEl.querySelectorAll('[ar-custom-lights]').forEach((el) => {
          const comp = el.components?.['ar-custom-lights'];
          if (comp && typeof comp.rebuildLights === 'function') {
            comp.rebuildLights();
          }
        });
        sceneEl.querySelectorAll('[ar-particle-system]').forEach((el) => {
          const comp = el.components?.['ar-particle-system'];
          if (comp && typeof comp.buildParticles === 'function') {
            comp.buildParticles();
          }
        });
      }
    }, (err) => {
      console.warn('[ARExperience] Real-time batch snapshot warning:', err);
    });

    const handleStorageChange = (e) => {
      if (e.key === `starwear_live_preview_config_${cleanBatchId}` && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed.customLights)) {
            setCustomLights(parsed.customLights);
          }
          if (parsed.portalConfig && typeof parsed.portalConfig === 'object') {
            setLivePortalConfig(parsed.portalConfig);
          }
          if (parsed.particleConfig && typeof parsed.particleConfig === 'object') {
            setLiveParticleConfig(parsed.particleConfig);
          }
          if (parsed.animationConfig && typeof parsed.animationConfig === 'object') {
            setLiveAnimationConfig(parsed.animationConfig);
          }
          if (Array.isArray(parsed.sceneGroups)) {
            setLiveSceneGroups(parsed.sceneGroups);
          }
          if (parsed.riggingConfig && typeof parsed.riggingConfig === 'object') {
            setLiveRiggingConfig(parsed.riggingConfig);
          }
          if (parsed.interactionsGraph && typeof parsed.interactionsGraph === 'object') {
            setLiveInteractionsGraph(parsed.interactionsGraph);
          }
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorageChange);

    return () => {
      unsubscribe();
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [batchId]);

  useEffect(() => {
    const handleMuteStatus = (e) => {
      if (e && e.detail && typeof e.detail.muted === 'boolean') {
        setMediaMuted(e.detail.muted);
      }
    };
    window.addEventListener('starwear-video-mute-status', handleMuteStatus);
    return () => window.removeEventListener('starwear-video-mute-status', handleMuteStatus);
  }, []);

  useEffect(() => {
    document.documentElement.style.backgroundColor = '#0b0f19';
    return () => {
      document.documentElement.style.backgroundColor = '';
    };
  }, []);
  const [cameraEnabled, setCameraEnabled] = useState(!isTestMode);
  const [trackingStatus, setTrackingStatus] = useState('INITIALIZING'); // INITIALIZING | SCANNING | DETECTED | ERROR
  const [forceShowModel, setForceShowModel] = useState(false);

  // Live AR Animation System State & Camera Feed HUD Binding
  const [arAnimManager, setArAnimManager] = useState(null);
  const arAnimManagerRef = useRef(null);
  const [arAnimSnapshot, setArAnimSnapshot] = useState(null);
  const [liveAnimationConfig, setLiveAnimationConfig] = useState(null);
  const [liveSceneGroups, setLiveSceneGroups] = useState(null);
  const [liveInteractionsGraph, setLiveInteractionsGraph] = useState(null);
  const arInteractionRuntimeRef = useRef(null);
  const arInteractionRafRef = useRef(null);

  useEffect(() => {
    let unsub = null;
    let subscribedMgr = null;

    const bindManager = (mgr) => {
      if (!mgr || subscribedMgr === mgr) return;
      subscribedMgr = mgr;
      arAnimManagerRef.current = mgr;
      setArAnimManager(mgr);
      setArAnimSnapshot(mgr.getSnapshot());
      if (unsub) unsub();
      unsub = mgr.subscribe((snap) => setArAnimSnapshot(snap));
    };

    const tryBind = () => {
      const animEl = document.getElementById('ar-animation-system-experience');
      const domMgr = animEl?.components?.['ar-animation-system']?.manager;
      const existing = domMgr || window.__starwearAnimationManagers?.arexperience;
      if (existing) {
        bindManager(existing);
        return true;
      }
      return false;
    };

    tryBind();
    const pollTimer = setInterval(() => {
      if (tryBind()) clearInterval(pollTimer);
    }, 250);

    const onReady = (e) => {
      if (e.detail?.manager && e.detail?.instanceId === 'arexperience') {
        bindManager(e.detail.manager);
      }
    };
    window.addEventListener('starwear-animation-manager-ready', onReady);
    return () => {
      clearInterval(pollTimer);
      window.removeEventListener('starwear-animation-manager-ready', onReady);
      if (unsub) unsub();
      subscribedMgr = null;
    };
  }, []);

  // Re-sync AR animation targets & directly push animationConfig object into ar-animation-system
  // (bypasses any HTML attribute length/encoding quirks and guarantees immediate playback on marker lock)
  useEffect(() => {
    const syncAndApply = () => {
      const animEl = document.getElementById('ar-animation-system-experience');
      const animComp = animEl?.components?.['ar-animation-system'];
      if (!animComp) return;
      const candidateCfg =
        (liveAnimationConfig?.targets && Object.keys(liveAnimationConfig.targets).length > 0 ? liveAnimationConfig : null) ||
        (arData?.config?.animationConfig?.targets && Object.keys(arData.config.animationConfig.targets).length > 0 ? arData.config.animationConfig : null) ||
        (arData?.animationConfig?.targets && Object.keys(arData.animationConfig.targets).length > 0 ? arData.animationConfig : null) ||
        liveAnimationConfig ||
        arData?.config?.animationConfig ||
        arData?.animationConfig ||
        null;
      const activeGroups =
        (Array.isArray(liveSceneGroups) && liveSceneGroups.length > 0 ? liveSceneGroups : null) ||
        (Array.isArray(arData?.config?.sceneGroups) && arData.config.sceneGroups.length > 0 ? arData.config.sceneGroups : null) ||
        (Array.isArray(arData?.sceneGroups) && arData.sceneGroups.length > 0 ? arData.sceneGroups : null) ||
        [];
      const activeInteractions =
        liveInteractionsGraph ||
        arData?.config?.interactionsGraph ||
        arData?.interactionsGraph ||
        arData?.ar_config?.interactionsGraph ||
        null;
      if (typeof window !== 'undefined') {
        window.__starwearSceneGroups = activeGroups;
      }
      if (typeof animComp.setGroups === 'function') {
        animComp.setGroups(activeGroups);
      }
      if (typeof animComp.setInteractionGraph === 'function') {
        animComp.setInteractionGraph(activeInteractions);
      }
      if (candidateCfg && typeof animComp.applyConfigObject === 'function') {
        animComp.applyConfigObject(candidateCfg);
      }
      animComp.syncSceneTargets?.();
      if (trackingStatus === 'DETECTED' || !cameraEnabled || forceShowModel) {
        if (animComp.manager) {
          applyInteractionGovernanceToAnimationManager(animComp.manager, activeInteractions, {
            autoPlayAllowed: animComp.manager.autoPlayOnMarker !== false,
            userPaused: Boolean(animComp._userPausedInAR)
          });
        }
      }
    };

    syncAndApply();
    const t1 = setTimeout(syncAndApply, 250);
    const t2 = setTimeout(syncAndApply, 700);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [cameraEnabled, forceShowModel, trackingStatus, liveAnimationConfig, liveSceneGroups, liveInteractionsGraph, arData, arAnimManager]);

  // Hydrate saved Armature & Rigging configurations into ARExperience so rigged skeletal animations play on marker lock
  useEffect(() => {
    const rigCfg =
      (liveRiggingConfig?.armatures?.length ? liveRiggingConfig : null) ||
      (arData?.config?.riggingConfig?.armatures?.length ? arData.config.riggingConfig : null) ||
      (arData?.riggingConfig?.armatures?.length ? arData.riggingConfig : null) ||
      null;
    if (!rigCfg) return undefined;

    let cancelled = false;
    let retryTimer = null;
    const hydrateRigs = async (attempt = 0) => {
      const animEl = document.getElementById('ar-animation-system-experience');
      const animMgr = animEl?.components?.['ar-animation-system']?.manager || arAnimManager;
      const scopeId = !cameraEnabled ? 'preview-anchor' : (forceShowModel ? 'force-preview-anchor' : 'target-entity');
      const scopeEl = document.getElementById(scopeId) || document.querySelector('a-scene');
      const scopeObj3D = scopeEl?.object3D;
      if (!scopeObj3D || cancelled) return;

      const resolveArTarget = (type, id) => {
        if (type === 'model') {
          const mEl =
            scopeEl?.querySelector?.('a-gltf-model, #ar-model, #preview-model, #ar-model-forced') ||
            document.getElementById('ar-model');
          const meshObj = mEl?.getObject3D?.('mesh');
          if (!meshObj) return null;
          return meshObj;
        }
        let found = null;
        scopeObj3D.traverse((node) => {
          if (found) return;
          if (type === 'geometry' && node.userData?.geometryId === id) found = node;
          else if (type === 'customModel' && node.userData?.modelId === id && node.userData?.isCustomModel && node.isGroup) found = node;
          else if (type === 'text3d' && node.userData?.textId === id) found = node;
        });
        return found;
      };

      // Wait until all bound rig target meshes (e.g. async .glb downloads) have mounted
      const requiredBound = (rigCfg.armatures || []).filter((a) => a?.isBound && a?.targetType);
      const missingTarget = requiredBound.some((a) => !resolveArTarget(a.targetType, a.targetId));
      if (missingTarget && attempt < 15) {
        retryTimer = setTimeout(() => hydrateRigs(attempt + 1), 350);
        return;
      }

      const T = (typeof window !== 'undefined' && window.AFRAME?.THREE) || THREE;
      if (arArmatureManagerRef.current) {
        arArmatureManagerRef.current.getAllArmatures().forEach((a) => unbindArmature(arArmatureManagerRef.current, a.id, { silent: true }));
        arArmatureManagerRef.current.dispose();
        arArmatureManagerRef.current = null;
      }

      const armMgr = new ArmatureManager({ THREE_LIB: T, sceneRoot: scopeObj3D });
      arArmatureManagerRef.current = armMgr;
      const bridge = new RigAnimationBridge(armMgr, animMgr || null);
      const imported = armMgr.importStateJSON(rigCfg);

      for (const arm of imported) {
        if (cancelled) return;
        if (arm.isBound && arm.targetType) {
          const tObj = resolveArTarget(arm.targetType, arm.targetId);
          if (tObj) {
            await bindTargetToArmature(armMgr, arm.id, tObj, {
              enterPoseMode: false,
              forceRecompute: false,
              shouldCancel: () => cancelled
            });
            if (cancelled) return;
          }
        }
        if (!cancelled && animMgr) {
          bridge.syncArmatureTarget(arm.id);
        }
      }

      if (!cancelled && animMgr) {
        if (typeof animMgr.ensureForwardPlayback === 'function') {
          animMgr.ensureForwardPlayback();
        }
        if (typeof animMgr._evaluateAllAtTime === 'function') {
          animMgr._evaluateAllAtTime(animMgr.currentTime, { syncActions: true });
        }
        if (trackingStatus === 'DETECTED' || !cameraEnabled || forceShowModel) {
          const activeInteractions =
            liveInteractionsGraph ||
            arData?.config?.interactionsGraph ||
            arData?.interactionsGraph ||
            arData?.ar_config?.interactionsGraph ||
            null;
          applyInteractionGovernanceToAnimationManager(animMgr, activeInteractions, {
            autoPlayAllowed: animMgr.autoPlayOnMarker !== false,
            userPaused: false
          });
        }
      }
    };

    const timer = setTimeout(() => hydrateRigs(0), 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(retryTimer);
      if (arArmatureManagerRef.current) {
        arArmatureManagerRef.current.getAllArmatures().forEach((a) => unbindArmature(arArmatureManagerRef.current, a.id, { silent: true }));
        arArmatureManagerRef.current.dispose();
        arArmatureManagerRef.current = null;
      }
    };
  }, [liveRiggingConfig, liveInteractionsGraph, arData, arAnimManager, cameraEnabled, forceShowModel, trackingStatus]);

  // Run the Studio 44 Audio Runtime Engine in ARExperience (synced with MindAR targetFound/targetLost & floating mute button)
  useEffect(() => {
    const activeAudio =
      liveAudioConfig ||
      arData?.config?.audioConfig ||
      arData?.audioConfig ||
      arData?.ar_config?.audioConfig ||
      null;

    if (arAudioRafRef.current) {
      cancelAnimationFrame(arAudioRafRef.current);
      arAudioRafRef.current = null;
    }
    if (arAudioRuntimeRef.current) {
      arAudioRuntimeRef.current.dispose();
      arAudioRuntimeRef.current = null;
    }

    if (!activeAudio || !activeAudio.enabled) {
      return undefined;
    }

    const runtime = new AudioRuntimeEngine(activeAudio, {
      THREE_LIB: THREE,
      startMuted: mediaMuted,
      syncGlobalMute: true,
      getCamera: () => {
        const sceneEl = sceneRef.current || document.querySelector('a-scene');
        return sceneEl?.camera || document.getElementById('experience-camera')?.getObject3D?.('camera') || null;
      },
      resolveTarget: (targetKey) => {
        const sceneEl = sceneRef.current || document.querySelector('a-scene');
        const scopeId = forceShowModel && cameraEnabled
          ? 'force-preview-anchor'
          : (cameraEnabled ? 'target-entity' : 'preview-anchor');
        const scopeEl = document.getElementById(scopeId) || sceneEl;
        const animMgr =
          document.getElementById('ar-animation-system-experience')?.components?.['ar-animation-system']?.manager ||
          arAnimManagerRef.current ||
          null;
        return resolveTargetObjectInScene(targetKey, { animMgr, scopeEl, sceneRoot: sceneEl?.object3D || null });
      }
    });

    if (!runtime.hasPlayableAudio()) {
      runtime.dispose();
      return undefined;
    }

    arAudioRuntimeRef.current = runtime;

    // If marker is already detected or we're in 3D preview mode, start immediately
    if (trackingStatus === 'DETECTED' || !cameraEnabled || forceShowModel) {
      runtime.onTargetFound();
    }

    const tickAudio = () => {
      if (arAudioRuntimeRef.current === runtime) {
        runtime.update();
        arAudioRafRef.current = requestAnimationFrame(tickAudio);
      }
    };
    arAudioRafRef.current = requestAnimationFrame(tickAudio);

    return () => {
      if (arAudioRafRef.current) {
        cancelAnimationFrame(arAudioRafRef.current);
        arAudioRafRef.current = null;
      }
      if (arAudioRuntimeRef.current === runtime) {
        runtime.dispose();
        arAudioRuntimeRef.current = null;
      }
    };
  }, [liveAudioConfig, arData, cameraEnabled, forceShowModel, trackingStatus, mediaMuted]);

  // Run the Interactive State & Trigger Runtime in ARExperience (activates on marker lock or 3D preview)
  useEffect(() => {
    const activeInteractions =
      liveInteractionsGraph ||
      arData?.config?.interactionsGraph ||
      arData?.interactionsGraph ||
      arData?.ar_config?.interactionsGraph ||
      null;
    const policy = analyzeInteractionTimelinePolicy(activeInteractions);
    const isSceneLive = trackingStatus === 'DETECTED' || !cameraEnabled || forceShowModel;

    if (!policy.hasEnabledRules || !isSceneLive) {
      if (arInteractionRafRef.current) {
        cancelAnimationFrame(arInteractionRafRef.current);
        arInteractionRafRef.current = null;
      }
      if (arInteractionRuntimeRef.current) {
        arInteractionRuntimeRef.current.stop();
        arInteractionRuntimeRef.current = null;
      }
      return undefined;
    }

    let cancelled = false;
    let startTimer = null;

    const startRuntime = () => {
      if (cancelled) return;
      const sceneEl = sceneRef.current || document.querySelector('a-scene');
      if (!sceneEl || !sceneEl.object3D) {
        startTimer = setTimeout(startRuntime, 250);
        return;
      }

      const scopeId = forceShowModel && cameraEnabled
        ? 'force-preview-anchor'
        : (cameraEnabled ? 'target-entity' : 'preview-anchor');
      const scopeEl = document.getElementById(scopeId) || sceneEl;
      const animEl = document.getElementById('ar-animation-system-experience');
      const animComp = animEl?.components?.['ar-animation-system'];
      const animMgr = animComp?.manager || arAnimManagerRef.current || null;
      animComp?.syncSceneTargets?.();

      const activeGroups =
        (Array.isArray(liveSceneGroups) && liveSceneGroups.length > 0 ? liveSceneGroups : null) ||
        (Array.isArray(arData?.config?.sceneGroups) && arData.config.sceneGroups.length > 0 ? arData.config.sceneGroups : null) ||
        (Array.isArray(arData?.sceneGroups) && arData.sceneGroups.length > 0 ? arData.sceneGroups : null) ||
        [];

      const resolveArObject = (targetKey) =>
        resolveTargetObjectInScene(targetKey, { animMgr, sceneRoot: sceneEl.object3D, scopeEl });

      const resolveArGroupMembers = (groupKey) => {
        const gid = getGroupIdFromKey(groupKey);
        if (!gid) return [];
        const grp = activeGroups.find((g) => g.id === gid);
        if (!grp) return [];
        const rawMembers = Array.isArray(grp.itemIds)
          ? grp.itemIds
          : (Array.isArray(grp.members) ? grp.members : []);
        const out = [];
        for (let i = 0; i < rawMembers.length; i++) {
          const it = rawMembers[i];
          if (!it?.type) continue;
          const mKey = it.type === 'model' ? 'model' : `${it.type}:${it.id}`;
          const mObj = resolveArObject(mKey);
          if (mObj) out.push({ key: mKey, object: mObj });
        }
        return out;
      };

      if (arInteractionRuntimeRef.current) {
        arInteractionRuntimeRef.current.stop();
        arInteractionRuntimeRef.current = null;
      }

      const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME?.THREE) || THREE;
      const runtime = new InteractionRuntime({
        THREE_LIB,
        resolveObject: resolveArObject,
        resolveGroupMembers: resolveArGroupMembers,
        getMaterialByUUID: (matUuid) => {
          if (!matUuid || !sceneEl?.object3D) return null;
          let found = null;
          sceneEl.object3D.traverse((node) => {
            if (found || !node.isMesh || !node.material) return;
            const list = Array.isArray(node.material) ? node.material : [node.material];
            for (let i = 0; i < list.length; i++) {
              if (list[i]?.uuid === matUuid) {
                found = list[i];
                break;
              }
            }
          });
          return found;
        },
        getCamera: () => sceneEl?.camera || document.getElementById('experience-camera')?.getObject3D?.('camera') || null,
        getControls: () => controlsRef.current || window.__arOrbitControls || null,
        getCanvas: () => sceneEl?.canvas || null,
        getAnimationManager: () =>
          document.getElementById('ar-animation-system-experience')?.components?.['ar-animation-system']?.manager ||
          arAnimManagerRef.current ||
          null,
        getArmatureManager: () => arArmatureManagerRef.current,
        getAudioEngine: () => arAudioRuntimeRef.current
      });

      arInteractionRuntimeRef.current = runtime;
      runtime.start(activeInteractions, {
        viewerMode: true,
        autoPlayUngated: animMgr ? animMgr.autoPlayOnMarker !== false : true,
        userPaused: Boolean(animComp?._userPausedInAR)
      });

      // Re-index pointer targets once async custom models finish mounting
      const onAsyncModelLoaded = () => {
        if (arInteractionRuntimeRef.current === runtime && runtime.isPlaying) {
          animComp?.syncSceneTargets?.();
          runtime._rebuildPointerTargetCache();
        }
      };
      sceneEl.addEventListener('model-loaded', onAsyncModelLoaded);
      sceneEl.addEventListener('custom-model-loaded', onAsyncModelLoaded);
      window.addEventListener('starwear-custom-model-loaded', onAsyncModelLoaded);
      runtime.__cleanupAsyncListeners = () => {
        sceneEl.removeEventListener('model-loaded', onAsyncModelLoaded);
        sceneEl.removeEventListener('custom-model-loaded', onAsyncModelLoaded);
        window.removeEventListener('starwear-custom-model-loaded', onAsyncModelLoaded);
      };

      let lastTs = performance.now();
      const tick = (now) => {
        if (cancelled || arInteractionRuntimeRef.current !== runtime || !runtime.isPlaying) {
          arInteractionRafRef.current = null;
          return;
        }
        const dt = (now - lastTs) / 1000;
        lastTs = now;
        runtime.update(dt);
        arInteractionRafRef.current = requestAnimationFrame(tick);
      };
      arInteractionRafRef.current = requestAnimationFrame(tick);
    };

    startTimer = setTimeout(startRuntime, 300);

    return () => {
      cancelled = true;
      if (startTimer) clearTimeout(startTimer);
      if (arInteractionRafRef.current) {
        cancelAnimationFrame(arInteractionRafRef.current);
        arInteractionRafRef.current = null;
      }
      if (arInteractionRuntimeRef.current) {
        arInteractionRuntimeRef.current.__cleanupAsyncListeners?.();
        arInteractionRuntimeRef.current.stop();
        arInteractionRuntimeRef.current = null;
      }
    };
  }, [liveInteractionsGraph, liveSceneGroups, arData, trackingStatus, cameraEnabled, forceShowModel, arAnimManager]);

  // Diagnostics State
  const [diagnosticLogs, setDiagnosticLogs] = useState([]);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const sceneRef = useRef(null);

  // Studio4D4 Style OrbitControls & Camera References
  const controlsRef = useRef(null);
  const cameraRef = useRef(null);
  const defaultCamPosRef = useRef(new THREE.Vector3(0, 0.4, 2.5));
  const defaultTargetRef = useRef(new THREE.Vector3(0, 0, 0));
  const [cameraAutoRotate, setCameraAutoRotate] = useState(false);
  const cameraTransitionIdRef = useRef(null);

  const getOrbitControls = useCallback(() => {
    if (controlsRef.current) return controlsRef.current;
    if (typeof window !== 'undefined' && window.__arOrbitControls) {
      controlsRef.current = window.__arOrbitControls;
      return window.__arOrbitControls;
    }
    const cameraEl = document.getElementById('experience-camera');
    if (cameraEl && cameraEl.orbitControls) {
      controlsRef.current = cameraEl.orbitControls;
      return cameraEl.orbitControls;
    }
    if (cameraEl && cameraEl.components && cameraEl.components['orbit-camera-controls']?.controls) {
      controlsRef.current = cameraEl.components['orbit-camera-controls'].controls;
      return controlsRef.current;
    }
    return null;
  }, []);

  const getThreeCamera = useCallback(() => {
    if (cameraRef.current) return cameraRef.current;
    if (typeof window !== 'undefined' && window.__arOrbitCamera) {
      cameraRef.current = window.__arOrbitCamera;
      return window.__arOrbitCamera;
    }
    const sceneEl = sceneRef.current || document.querySelector('a-scene');
    const cam = sceneEl?.camera || document.getElementById('experience-camera')?.getObject3D('camera');
    if (cam) cameraRef.current = cam;
    return cam;
  }, []);

  const toggleCameraAutoRotate = () => {
    setCameraAutoRotate((prev) => {
      const next = !prev;
      const controls = getOrbitControls();
      if (controls) {
        controls.autoRotate = next;
      }
      return next;
    });
  };

  const transitionCamera = useCallback((toPos, toTarget, duration = 350) => {
    if (cameraTransitionIdRef.current) {
      cancelAnimationFrame(cameraTransitionIdRef.current);
      cameraTransitionIdRef.current = null;
    }

    const camera = getThreeCamera();
    const controls = getOrbitControls();
    if (!camera) return;

    if (!controls) {
      camera.position.copy(toPos);
      if (toTarget) camera.lookAt(toTarget);
      camera.updateMatrixWorld();
      return;
    }

    const startPos = camera.position.clone();
    const startTarget = controls.target ? controls.target.clone() : new THREE.Vector3(0, 0, 0);
    const targetEnd = toTarget ? toTarget.clone() : startTarget.clone();
    const startTime = performance.now();

    const animateTransition = (currentTime) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1.0);
      const ease = progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;

      camera.position.lerpVectors(startPos, toPos, ease);
      controls.target.lerpVectors(startTarget, targetEnd, ease);
      camera.lookAt(controls.target);
      controls.update();

      if (progress < 1.0) {
        cameraTransitionIdRef.current = requestAnimationFrame(animateTransition);
      } else {
        cameraTransitionIdRef.current = null;
      }
    };

    cameraTransitionIdRef.current = requestAnimationFrame(animateTransition);
  }, [getThreeCamera, getOrbitControls]);

  const setCameraView = useCallback((viewName) => {
    const camera = getThreeCamera();
    const controls = getOrbitControls();
    if (!camera || !controls) return;

    const target = controls.target ? controls.target.clone() : new THREE.Vector3(0, 0, 0);
    const currentDist = camera.position.distanceTo(target);
    const dist = Math.max(0.5, currentDist > 0.1 ? currentDist : defaultCamPosRef.current.length());

    const newPos = new THREE.Vector3();

    switch (viewName) {
      case 'perspective':
      case 'reset':
        target.copy(defaultTargetRef.current);
        newPos.copy(defaultCamPosRef.current);
        break;
      case 'front':
        newPos.set(target.x, target.y, target.z + dist);
        break;
      case 'back':
        newPos.set(target.x, target.y, target.z - dist);
        break;
      case 'left':
        newPos.set(target.x - dist, target.y, target.z);
        break;
      case 'right':
        newPos.set(target.x + dist, target.y, target.z);
        break;
      case 'top':
        newPos.set(target.x, target.y + dist, target.z + 0.0001);
        break;
      case 'bottom':
        newPos.set(target.x, target.y - dist, target.z + 0.0001);
        break;
      default:
        target.copy(defaultTargetRef.current);
        newPos.copy(defaultCamPosRef.current);
        break;
    }

    transitionCamera(newPos, target, 350);
  }, [getThreeCamera, getOrbitControls, transitionCamera]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      if (e.key === 'f' || e.key === 'F') {
        if (!cameraEnabled) {
          e.preventDefault();
          setCameraView('reset');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cameraEnabled, setCameraView]);

  const logToScreen = (tag, data) => {
    if (!isSuperUserAuthenticated) return;
    const payload = typeof data === 'object' ? JSON.stringify(data, null, 2) : String(data);
    const timestamp = new Date().toLocaleTimeString();
    setDiagnosticLogs((prev) => [
      { id: Date.now() + Math.random(), time: timestamp, tag, text: payload },
      ...prev.slice(0, 49) // Keep last 50 logs
    ]);
  };

  // Helper to add timestamp-based cache buster to URLs
  const addCacheBuster = (url, cacheKey) => {
    if (!url) return '';
    const sep = url.includes('?') ? '&' : '?';
    const cb = cacheKey || Date.now();
    return `${url}${sep}_cb=${cb}`;
  };

  // 1. Fetch AR Data & Config with strict cache bypassing
  useEffect(() => {
    let isMounted = true;

    // Clear Three.js memory cache on mount
    if (typeof THREE !== 'undefined' && THREE.Cache) {
      THREE.Cache.clear();
    }

    const fetchPayload = async () => {
      try {
        let data = null;
        try {
          logToScreen('ROUTER_FETCH', `Loading configuration for batch: ${batchId}...`);
          const response = await fetch(`https://loomrouter-5qjmmwdvcq-uc.a.run.app/s/${batchId}?t=${Date.now()}`, {
            cache: 'no-store',
            headers: {
              'Cache-Control': 'no-cache, no-store, must-revalidate',
              'Pragma': 'no-cache',
              'Expires': '0'
            }
          });
          if (response.ok) {
            data = await response.json();
            logToScreen('ROUTER_PAYLOAD', data);
          } else {
            logToScreen('ROUTER_WARN', `Batch router returned HTTP ${response.status}. Falling back to Firestore...`);
          }
        } catch (fetchErr) {
          logToScreen('ROUTER_FETCH_WARN', `Batch router request failed (${fetchErr.message}). Falling back to Firestore...`);
        }

        // Fetch live ar_config directly from Firestore server (bypassing local client cache)
        let liveConfig = null;
        let batchDocData = null;
        let assetDocData = null;

        try {
          let batchSnap = null;
          try {
            batchSnap = await getDocFromServer(doc(db, 'batches', batchId));
          } catch {
            batchSnap = await getDoc(doc(db, 'batches', batchId));
          }

          if (batchSnap && batchSnap.exists()) {
            batchDocData = batchSnap.data();
          }
        } catch (fsErr) {
          logToScreen('FIRESTORE_BATCH_WARN', fsErr.message);
        }

        const targetAssetId = batchDocData?.asset_id || batchDocData?.assetId || data?.asset_id || data?.assetId || batchId;

        try {
          let assetSnap = null;
          try {
            assetSnap = await getDocFromServer(doc(db, 'assets', targetAssetId));
          } catch {
            assetSnap = await getDoc(doc(db, 'assets', targetAssetId));
          }
          if (assetSnap && assetSnap.exists()) {
            assetDocData = assetSnap.data();
          }
        } catch (fsErr) {
          logToScreen('FIRESTORE_ASSET_WARN', fsErr.message);
        }

        if (!data || !data.arExperience || !data.arExperience.modelUrl) {
          const docSource = assetDocData || batchDocData;
          if (docSource) {
            const rawGltf = docSource.gltf_url || docSource.modelUrl || docSource.arExperience?.modelUrl || docSource.gltf_file_path || '';
            let resolvedGltf = rawGltf;
            if (rawGltf && !rawGltf.startsWith('http')) {
              try {
                resolvedGltf = await getDownloadURL(ref(storage, rawGltf));
              } catch (storageGltfErr) {
                console.warn('Could not resolve gltf storage path:', storageGltfErr);
              }
            }
            const rawMind = docSource.mind_file_url || docSource.mind_url || docSource.trackingConfig?.mindUrl || docSource.mind_file_path || '';
            let resolvedMind = rawMind;
            if (rawMind && !rawMind.startsWith('http')) {
              try {
                resolvedMind = await getDownloadURL(ref(storage, rawMind));
              } catch (storageMindErr) {
                console.warn('Could not resolve mind storage path:', storageMindErr);
              }
            }
            data = {
              asset_id: targetAssetId,
              arExperience: {
                modelUrl: resolvedGltf,
                config: docSource.arExperience?.config || docSource.ar_config || docSource.config || {}
              },
              trackingConfig: {
                mindUrl: resolvedMind
              }
            };
          }
        }

        const docSource = assetDocData || batchDocData;
        const hasSceneContent = Boolean(
          (Array.isArray(docSource?.additionalGeometries) && docSource.additionalGeometries.length > 0) ||
          (Array.isArray(docSource?.ar_config?.additionalGeometries) && docSource.ar_config.additionalGeometries.length > 0) ||
          (Array.isArray(docSource?.customModels) && docSource.customModels.length > 0) ||
          (Array.isArray(docSource?.ar_config?.customModels) && docSource.ar_config.customModels.length > 0) ||
          (Array.isArray(docSource?.custom3DTexts) && docSource.custom3DTexts.length > 0) ||
          (Array.isArray(docSource?.ar_config?.custom3DTexts) && docSource.ar_config.custom3DTexts.length > 0) ||
          docSource?.video_url || docSource?.videoUrl || docSource?.ar_config?.videoUrl ||
          docSource?.portalConfig?.enabled || docSource?.ar_config?.portalConfig?.enabled ||
          batchDocData?.portalConfig?.enabled || batchDocData?.ar_config?.portalConfig?.enabled ||
          docSource?.particleConfig?.enabled || docSource?.ar_config?.particleConfig?.enabled ||
          batchDocData?.particleConfig?.enabled || batchDocData?.ar_config?.particleConfig?.enabled
        );

        if (!data || !data.arExperience || (!data.arExperience.modelUrl && !hasSceneContent)) {
          throw new Error('No 3D experience configuration found for this batch.');
        }

        if (data?.arExperience && !data.arExperience.modelUrl && hasSceneContent) {
          data.arExperience.modelUrl = '';
        }

        const extractConfigFields = (docData) => {
          if (!docData || typeof docData !== 'object') return {};
          const cfg = {};
          if (docData.scene && typeof docData.scene === 'object') Object.assign(cfg, docData.scene);
          if (docData.ar_config?.scene && typeof docData.ar_config.scene === 'object') Object.assign(cfg, docData.ar_config.scene);
          if (docData.config && typeof docData.config === 'object') Object.assign(cfg, docData.config);
          if (docData.arExperience?.config && typeof docData.arExperience.config === 'object') Object.assign(cfg, docData.arExperience.config);
          if (docData.ar_config && typeof docData.ar_config === 'object') Object.assign(cfg, docData.ar_config);
          if (docData.lighting && typeof docData.lighting === 'object') Object.assign(cfg, docData.lighting);
          if (docData.lightingConfig && typeof docData.lightingConfig === 'object') Object.assign(cfg, docData.lightingConfig);
          if (docData.ar_config?.lighting && typeof docData.ar_config.lighting === 'object') Object.assign(cfg, docData.ar_config.lighting);
          if (docData.ar_config?.lightingConfig && typeof docData.ar_config.lightingConfig === 'object') Object.assign(cfg, docData.ar_config.lightingConfig);
          const pConfig = docData.portalConfig || docData.ar_config?.portalConfig || docData.portal_config;
          if (pConfig && typeof pConfig === 'object') cfg.portalConfig = pConfig;

          const partConfig = docData.particleConfig || docData.ar_config?.particleConfig || docData.particle_config || docData.ar_config?.particle_config || docData.particlesConfig || docData.particles;
          if (partConfig && typeof partConfig === 'object') cfg.particleConfig = partConfig;
          if (Array.isArray(docData.additionalGeometries)) cfg.additionalGeometries = docData.additionalGeometries;
          if (Array.isArray(docData.custom3DTexts)) cfg.custom3DTexts = docData.custom3DTexts;
          if (Array.isArray(docData.customLights)) cfg.customLights = docData.customLights;
          if (Array.isArray(docData.lighting?.customLights)) cfg.customLights = docData.lighting.customLights;
          if (Array.isArray(docData.scatterLayers)) cfg.scatterLayers = docData.scatterLayers;
          if (Array.isArray(docData.ar_config?.additionalGeometries)) cfg.additionalGeometries = docData.ar_config.additionalGeometries;
          if (Array.isArray(docData.ar_config?.custom3DTexts)) cfg.custom3DTexts = docData.ar_config.custom3DTexts;
          if (Array.isArray(docData.ar_config?.customLights)) cfg.customLights = docData.ar_config.customLights;
          if (Array.isArray(docData.ar_config?.lighting?.customLights)) cfg.customLights = docData.ar_config.lighting.customLights;
          if (Array.isArray(docData.ar_config?.scatterLayers)) cfg.scatterLayers = docData.ar_config.scatterLayers;
          if (Array.isArray(docData.config?.custom3DTexts)) cfg.custom3DTexts = docData.config.custom3DTexts;
          if (Array.isArray(docData.config?.customLights)) cfg.customLights = docData.config.customLights;
          if (Array.isArray(docData.config?.scatterLayers)) cfg.scatterLayers = docData.config.scatterLayers;

          const directLightingKeys = [
            'ambientColor', 'ambientIntensity',
            'dir1Color', 'dir1Intensity', 'dir1Position',
            'dir2Color', 'dir2Intensity', 'dir2Position',
            'rimColor', 'rimIntensity', 'rimPosition',
            'exposure', 'envPreset', 'envIntensity', 'hdrIntensity',
            'fogColor', 'fogDensity',
            'modelScale', 'modelPosition', 'modelRotation',
            'modelRotX', 'modelRotY', 'modelRotZ',
            'modelPosX', 'modelPosY', 'modelPosZ', 'modelRotSpeed',
            'matMetalness', 'matRoughness', 'matEmissive', 'matEmissiveIntensity',
            'matWireframe', 'matOpacity', 'meshOverrides',
            'matTransmission', 'matIor', 'matThickness',
            'matClearcoat', 'matClearcoatRoughness',
            'matSheen', 'matSheenRoughness', 'matSheenColor',
            'matNormalScale', 'matNormalMapUrl',
            'matDisplacementScale', 'matDisplacementBias', 'matDisplacementMapUrl',
            'matEmissiveMapUrl'
          ];
          directLightingKeys.forEach((key) => {
            if (docData[key] !== undefined && docData[key] !== null) {
              cfg[key] = docData[key];
            } else if (docData.ar_config?.[key] !== undefined && docData.ar_config?.[key] !== null) {
              cfg[key] = docData.ar_config[key];
            } else if (docData.config?.[key] !== undefined && docData.config?.[key] !== null) {
              cfg[key] = docData.config[key];
            }
          });
          if (cfg.envIntensity === undefined && cfg.hdrIntensity !== undefined) {
            cfg.envIntensity = cfg.hdrIntensity;
          }
          return cfg;
        };

        const assetCfg = extractConfigFields(assetDocData);
        const batchCfg = extractConfigFields(batchDocData);

        const mergedFsConfig = {
          ...assetCfg,
          ...(assetDocData?.ar_config?.portalConfig ? { portalConfig: assetDocData.ar_config.portalConfig } : {}),
          ...(assetDocData?.portalConfig ? { portalConfig: assetDocData.portalConfig } : {}),
          ...(assetDocData?.ar_config?.particleConfig ? { particleConfig: assetDocData.ar_config.particleConfig } : {}),
          ...(assetDocData?.particleConfig ? { particleConfig: assetDocData.particleConfig } : {}),
          ...batchCfg,
          ...(batchDocData?.ar_config?.portalConfig ? { portalConfig: batchDocData.ar_config.portalConfig } : {}),
          ...(batchDocData?.portalConfig ? { portalConfig: batchDocData.portalConfig } : {}),
          ...(batchDocData?.ar_config?.particleConfig ? { particleConfig: batchDocData.ar_config.particleConfig } : {}),
          ...(batchDocData?.particleConfig ? { particleConfig: batchDocData.particleConfig } : {}),
          ...(batchDocData?.ar_config?.particle_config ? { particleConfig: batchDocData.ar_config.particle_config } : {}),
          ...(batchDocData?.particle_config ? { particleConfig: batchDocData.particle_config } : {}),
          ...(Array.isArray(assetDocData?.additionalGeometries) ? { additionalGeometries: assetDocData.additionalGeometries } : {}),
          ...(Array.isArray(batchDocData?.additionalGeometries) ? { additionalGeometries: batchDocData.additionalGeometries } : {}),
          ...(Array.isArray(assetDocData?.custom3DTexts) ? { custom3DTexts: assetDocData.custom3DTexts } : {}),
          ...(Array.isArray(assetDocData?.ar_config?.custom3DTexts) ? { custom3DTexts: assetDocData.ar_config.custom3DTexts } : {}),
          ...(Array.isArray(batchDocData?.custom3DTexts) ? { custom3DTexts: batchDocData.custom3DTexts } : {}),
          ...(Array.isArray(batchDocData?.ar_config?.custom3DTexts) ? { custom3DTexts: batchDocData.ar_config.custom3DTexts } : {}),
          ...(Array.isArray(assetDocData?.customLights) ? { customLights: assetDocData.customLights } : {}),
          ...(Array.isArray(assetDocData?.ar_config?.customLights) ? { customLights: assetDocData.ar_config.customLights } : {}),
          ...(Array.isArray(assetDocData?.ar_config?.lighting?.customLights) ? { customLights: assetDocData.ar_config.lighting.customLights } : {}),
          ...(Array.isArray(batchDocData?.customLights) ? { customLights: batchDocData.customLights } : {}),
          ...(Array.isArray(batchDocData?.ar_config?.customLights) ? { customLights: batchDocData.ar_config.customLights } : {}),
          ...(Array.isArray(batchDocData?.ar_config?.lighting?.customLights) ? { customLights: batchDocData.ar_config.lighting.customLights } : {}),
          ...(Array.isArray(assetDocData?.scatterLayers) ? { scatterLayers: assetDocData.scatterLayers } : {}),
          ...(Array.isArray(assetDocData?.ar_config?.scatterLayers) ? { scatterLayers: assetDocData.ar_config.scatterLayers } : {}),
          ...(Array.isArray(batchDocData?.scatterLayers) ? { scatterLayers: batchDocData.scatterLayers } : {}),
          ...(Array.isArray(batchDocData?.ar_config?.scatterLayers) ? { scatterLayers: batchDocData.ar_config.scatterLayers } : {})
        };
        const hasFsConfig = Object.keys(mergedFsConfig).length > 0;
        if (hasFsConfig) {
          liveConfig = mergedFsConfig;
          logToScreen('FIRESTORE_CONFIG', 'Using live Firestore configuration merged from batches and assets.');
        }

        const toTimestampMs = (val) => {
          if (!val) return 0;
          if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
          if (typeof val.toMillis === 'function') {
            try { return val.toMillis(); } catch { return 0; }
          }
          if (typeof val === 'object' && typeof val.seconds === 'number') {
            return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1e6);
          }
          const parsed = Date.parse(String(val));
          return Number.isFinite(parsed) ? parsed : 0;
        };

        // Check local preview calibration config (for instant preview from AR Test editor)
        let localPreviewConfig = null;
        try {
          const batchSpecificStored = localStorage.getItem(`starwear_live_preview_config_${batchId}`);
          if (batchSpecificStored) {
            const candidate = JSON.parse(batchSpecificStored);
            const fsUpdatedMs = Math.max(
              toTimestampMs(batchDocData?.ar_config?.updatedAt),
              toTimestampMs(batchDocData?.updatedAt),
              toTimestampMs(assetDocData?.ar_config?.updatedAt),
              toTimestampMs(assetDocData?.updatedAt),
              toTimestampMs(liveConfig?.updatedAt)
            );
            const localUpdatedMs = Math.max(
              toTimestampMs(candidate?.updatedAt),
              toTimestampMs(candidate?.ar_config?.updatedAt)
            );
            // Only apply localStorage cache over Firestore if Firestore has no timestamp
            // or localStorage was saved at/after Firestore (within a 5s clock/roundtrip grace window)
            if (hasFsConfig && fsUpdatedMs > 0 && (localUpdatedMs === 0 || fsUpdatedMs > localUpdatedMs + 5000)) {
              logToScreen('LOCAL_PREVIEW_CONFIG', `Skipped stale local calibration cache for ${batchId} in favor of newer Firestore config.`);
            } else {
              localPreviewConfig = candidate;
              logToScreen('LOCAL_PREVIEW_CONFIG', `Loaded active calibration config for ${batchId} from AR Test session.`);
            }
          } else if (!hasFsConfig) {
            const lastStored = localStorage.getItem('starwear_live_preview_config_last');
            if (lastStored) {
              localPreviewConfig = JSON.parse(lastStored);
              logToScreen('LOCAL_PREVIEW_CONFIG', 'Loaded fallback calibration config from AR Test session.');
            }
          }
        } catch { }

        // Check URL search params for preview overrides (e.g. ?portal=1, ?particles=1, ?particle=1)
        let urlPortalOverride = null;
        let urlParticlesOverride = null;
        try {
          const searchParams = new URLSearchParams(window.location.search);
          if (searchParams.get('portal') === '1' || searchParams.get('portal') === 'true') {
            urlPortalOverride = { enabled: true };
          }
          if (
            searchParams.get('particles') === '1' ||
            searchParams.get('particles') === 'true' ||
            searchParams.get('particle') === '1' ||
            searchParams.get('particle') === 'true'
          ) {
            urlParticlesOverride = { enabled: true };
          }
        } catch { }

        const isFlipX = !!(
          liveConfig?.videoFlipX ??
          liveConfig?.video_flip_x ??
          data?.arExperience?.config?.videoFlipX ??
          data?.ar_config?.videoFlipX ??
          data?.videoFlipX ??
          false
        );

        // Fetch Global Tracking defaults from settings/tracking in Firestore
        let globalTracking = null;
        try {
          const globalTrackingSnap = await getDoc(doc(db, 'settings', 'tracking'));
          if (globalTrackingSnap.exists()) {
            globalTracking = globalTrackingSnap.data();
          }
        } catch { }

        const activeTracking = liveConfig?.trackingConfig || liveConfig?.tracking ||
          localPreviewConfig?.trackingConfig ||
          data?.arExperience?.config?.trackingConfig || data?.ar_config?.trackingConfig ||
          data?.trackingConfig || {};

        const mergedTracking = {
          filterMinCF: 0.0005,
          filterBeta: 0.01,
          missTolerance: 6,
          warmupTolerance: 2,
          maxTrack: 1,
          targetIndex: 0,
          showStats: false,
          uiLoading: 'no',
          uiScanning: 'no',
          uiError: 'yes',
          ...(globalTracking || {}),
          ...activeTracking
        };

        const getNonEmptyArray = (...candidates) => {
          for (const cand of candidates) {
            if (Array.isArray(cand) && cand.length > 0) return cand;
          }
          for (const cand of candidates) {
            if (Array.isArray(cand)) return cand;
          }
          return [];
        };

        const resolvedGeometries = getNonEmptyArray(
          localPreviewConfig?.additionalGeometries,
          batchDocData?.additionalGeometries,
          batchDocData?.ar_config?.additionalGeometries,
          assetDocData?.additionalGeometries,
          assetDocData?.ar_config?.additionalGeometries,
          data?.additionalGeometries,
          data?.ar_config?.additionalGeometries
        );

        const resolved3DTexts = getNonEmptyArray(
          localPreviewConfig?.custom3DTexts,
          localPreviewConfig?.ar_config?.custom3DTexts,
          batchDocData?.custom3DTexts,
          batchDocData?.ar_config?.custom3DTexts,
          assetDocData?.custom3DTexts,
          assetDocData?.ar_config?.custom3DTexts,
          data?.custom3DTexts,
          data?.ar_config?.custom3DTexts
        );

        const resolvedLights = getNonEmptyArray(
          localPreviewConfig?.customLights,
          localPreviewConfig?.lighting?.customLights,
          localPreviewConfig?.ar_config?.customLights,
          localPreviewConfig?.ar_config?.lighting?.customLights,
          batchDocData?.customLights,
          batchDocData?.lighting?.customLights,
          batchDocData?.ar_config?.customLights,
          batchDocData?.ar_config?.lighting?.customLights,
          assetDocData?.customLights,
          assetDocData?.lighting?.customLights,
          assetDocData?.ar_config?.customLights,
          assetDocData?.ar_config?.lighting?.customLights,
          data?.customLights,
          data?.lighting?.customLights,
          data?.ar_config?.customLights,
          data?.ar_config?.lighting?.customLights
        );

        const resolvedCustomModels = getNonEmptyArray(
          localPreviewConfig?.customModels,
          localPreviewConfig?.ar_config?.customModels,
          batchDocData?.customModels,
          batchDocData?.ar_config?.customModels,
          assetDocData?.customModels,
          assetDocData?.ar_config?.customModels,
          data?.customModels,
          data?.ar_config?.customModels
        );

        const resolvedScatterLayers = getNonEmptyArray(
          localPreviewConfig?.scatterLayers,
          localPreviewConfig?.ar_config?.scatterLayers,
          batchDocData?.scatterLayers,
          batchDocData?.ar_config?.scatterLayers,
          assetDocData?.scatterLayers,
          assetDocData?.ar_config?.scatterLayers,
          data?.scatterLayers,
          data?.ar_config?.scatterLayers
        );

        const resolvedBatchParticles =
          batchDocData?.particleConfig ||
          batchDocData?.ar_config?.particleConfig ||
          batchDocData?.particle_config ||
          batchDocData?.ar_config?.particle_config ||
          batchCfg?.particleConfig ||
          localPreviewConfig?.particleConfig ||
          localPreviewConfig?.ar_config?.particleConfig ||
          data?.particleConfig ||
          data?.ar_config?.particleConfig ||
          data?.arExperience?.config?.particleConfig ||
          assetDocData?.particleConfig ||
          assetDocData?.ar_config?.particleConfig ||
          assetCfg?.particleConfig ||
          null;

        const resolvedBatchPortal =
          localPreviewConfig?.portalConfig ||
          localPreviewConfig?.ar_config?.portalConfig ||
          batchDocData?.portalConfig ||
          batchDocData?.ar_config?.portalConfig ||
          batchCfg?.portalConfig ||
          data?.portalConfig ||
          data?.ar_config?.portalConfig ||
          assetDocData?.portalConfig ||
          assetDocData?.ar_config?.portalConfig ||
          assetCfg?.portalConfig ||
          null;

        // Pick the first animationConfig that actually contains animated targets so an empty
        // stale localStorage `{ targets: {} }` never shadows saved Firestore batch animations!
        const hasAnimTargets = (c) =>
          Boolean(c && typeof c === 'object' && c.targets && Object.keys(c.targets).length > 0);
        const animCandidates = [
          batchDocData?.animationConfig,
          batchDocData?.ar_config?.animationConfig,
          batchCfg?.animationConfig,
          localPreviewConfig?.animationConfig,
          localPreviewConfig?.ar_config?.animationConfig,
          assetDocData?.animationConfig,
          assetDocData?.ar_config?.animationConfig,
          assetCfg?.animationConfig,
          data?.animationConfig,
          data?.ar_config?.animationConfig,
          data?.arExperience?.config?.animationConfig
        ];
        const resolvedAnimationConfig =
          animCandidates.find(hasAnimTargets) ||
          animCandidates.find((c) => c && typeof c === 'object') ||
          null;

        const resolvedSceneGroups = getNonEmptyArray(
          batchDocData?.sceneGroups,
          batchDocData?.ar_config?.sceneGroups,
          localPreviewConfig?.sceneGroups,
          localPreviewConfig?.ar_config?.sceneGroups,
          assetDocData?.sceneGroups,
          assetDocData?.ar_config?.sceneGroups,
          data?.sceneGroups,
          data?.ar_config?.sceneGroups
        );

        const rigCandidates = [
          batchDocData?.riggingConfig,
          batchDocData?.ar_config?.riggingConfig,
          batchCfg?.riggingConfig,
          localPreviewConfig?.riggingConfig,
          localPreviewConfig?.ar_config?.riggingConfig,
          assetDocData?.riggingConfig,
          assetDocData?.ar_config?.riggingConfig,
          assetCfg?.riggingConfig,
          data?.riggingConfig,
          data?.ar_config?.riggingConfig
        ];
        const resolvedRiggingConfig =
          rigCandidates.find((r) => r && Array.isArray(r.armatures) && r.armatures.length > 0) ||
          null;

        const mergedConfig = {
          ...(data.arExperience?.config || {}),
          ...(data.ar_config || {}),
          ...assetCfg,
          ...batchCfg,
          ...(assetDocData?.ar_config?.portalConfig ? { portalConfig: assetDocData.ar_config.portalConfig } : {}),
          ...(assetDocData?.portalConfig ? { portalConfig: assetDocData.portalConfig } : {}),
          ...(assetDocData?.ar_config?.particleConfig ? { particleConfig: assetDocData.ar_config.particleConfig } : {}),
          ...(assetDocData?.particleConfig ? { particleConfig: assetDocData.particleConfig } : {}),
          ...(batchDocData?.ar_config?.portalConfig ? { portalConfig: batchDocData.ar_config.portalConfig } : {}),
          ...(batchDocData?.portalConfig ? { portalConfig: batchDocData.portalConfig } : {}),
          ...(batchDocData?.ar_config?.particleConfig ? { particleConfig: batchDocData.ar_config.particleConfig } : {}),
          ...(batchDocData?.particleConfig ? { particleConfig: batchDocData.particleConfig } : {}),
          ...(liveConfig || {}),
          ...(localPreviewConfig || {}),
          ...(resolvedBatchPortal ? { portalConfig: resolvedBatchPortal } : {}),
          ...(resolvedBatchParticles ? { particleConfig: resolvedBatchParticles } : {}),
          ...(resolvedAnimationConfig ? { animationConfig: resolvedAnimationConfig } : {}),
          ...(resolvedRiggingConfig ? { riggingConfig: resolvedRiggingConfig } : {}),
          additionalGeometries: resolvedGeometries,
          customModels: resolvedCustomModels,
          custom3DTexts: resolved3DTexts,
          customLights: resolvedLights,
          scatterLayers: resolvedScatterLayers,
          sceneGroups: resolvedSceneGroups,
          ...(urlPortalOverride ? { portalConfig: { ...(liveConfig?.portalConfig || {}), ...(localPreviewConfig?.portalConfig || {}), ...urlPortalOverride } } : {}),
          ...(urlParticlesOverride ? { particleConfig: { ...(liveConfig?.particleConfig || {}), ...(localPreviewConfig?.particleConfig || {}), ...urlParticlesOverride } } : {}),
          videoFlipX: isFlipX,
          trackingConfig: mergedTracking
        };

        if (resolvedBatchPortal && typeof resolvedBatchPortal === 'object') {
          setLivePortalConfig(resolvedBatchPortal);
        }
        if (resolvedBatchParticles && typeof resolvedBatchParticles === 'object') {
          setLiveParticleConfig(resolvedBatchParticles);
        }
        if (resolvedAnimationConfig && typeof resolvedAnimationConfig === 'object') {
          setLiveAnimationConfig(resolvedAnimationConfig);
        }
        if (Array.isArray(resolvedSceneGroups) && resolvedSceneGroups.length > 0) {
          setLiveSceneGroups(resolvedSceneGroups);
          if (typeof window !== 'undefined') window.__starwearSceneGroups = resolvedSceneGroups;
        }
        if (resolvedRiggingConfig) {
          setLiveRiggingConfig(resolvedRiggingConfig);
        }
        const mindUrl = data.trackingConfig?.mindUrl || '';
        const gltfUrl = data.arExperience?.modelUrl || '';

        if (!isMounted) return;

        let videoUrl = mergedConfig.videoUrl || mergedConfig.video_url || data.arExperience?.videoUrl || data.arExperience?.video || data.videoUrl || data.video_url || '';
        let videoFilePath = mergedConfig.video_file_path || data.video_file_path || '';

        if (!videoUrl) {
          try {
            const assetSnap = await getDoc(doc(db, 'assets', batchId));
            if (assetSnap.exists()) {
              const aData = assetSnap.data();
              videoUrl = aData.ar_config?.videoUrl || aData.ar_config?.video_url || aData.video_url || aData.videoUrl || '';
              if (!videoFilePath) {
                videoFilePath = aData.ar_config?.video_file_path || aData.video_file_path || '';
              }
            }
          } catch { }
        }

        // If we have a storage path but no direct http URL, resolve download URL from Firebase Storage
        if ((!videoUrl || !videoUrl.startsWith('http')) && videoFilePath) {
          try {
            const storageRef = ref(storage, videoFilePath);
            videoUrl = await getDownloadURL(storageRef);
          } catch (err) {
            logToScreen('STORAGE_VIDEO_WARN', `Could not resolve video from storage path ${videoFilePath}: ${err.message}`);
          }
        }

        const resolvedCustomLights = mergedConfig.customLights || [];
        setCustomLights(Array.isArray(resolvedCustomLights) ? resolvedCustomLights : []);
        setArData({
          gltfPath: gltfUrl,
          mindPath: mindUrl,
          config: mergedConfig,
          videoUrl: videoUrl,
          customLights: resolvedCustomLights
        });

        if (mergedConfig.mediaPlaying !== undefined) {
          setMediaPlaying(mergedConfig.mediaPlaying);
        }

        logToScreen('CONFIG_READY', { gltfUrl, mindUrl, videoUrl, config: mergedConfig });

        // Pre-validate target file size in the background
        if (mindUrl) {
          fetch(mindUrl)
            .then((res) => res.arrayBuffer())
            .then((buf) => {
              if (isMounted) {
                logToScreen('MIND_FILE', `Target file size: ${(buf.byteLength / 1024).toFixed(1)} KB`);
                if (buf.byteLength < 500) {
                  logToScreen('MIND_FILE_WARN', 'Warning: .mind file is unusually small (< 500 B). Marker features may be low.');
                }
              }
            })
            .catch((e) => logToScreen('MIND_FILE_ERR', e.message));
        }
      } catch (err) {
        if (isMounted) {
          logToScreen('FATAL_ERROR', err.message);
          setError(err.message);
        }
      }
    };

    fetchPayload();

    return () => {
      isMounted = false;
      document.documentElement.style.backgroundColor = '';
      document.body.style.backgroundColor = '';
      const root = document.getElementById('root');
      if (root) root.style.backgroundColor = '';
    };
  }, [batchId]);

  // 2. Manage Viewport Background, Camera Feed Video & OrbitControls
  useEffect(() => {
    const sceneEl = sceneRef.current;

    if (cameraEnabled) {
      if (trackingStatus !== 'INITIALIZING' && trackingStatus !== 'ERROR') {
        document.body.style.backgroundColor = 'transparent';
        const root = document.getElementById('root');
        if (root) root.style.backgroundColor = 'transparent';
        if (sceneEl) sceneEl.style.backgroundColor = 'transparent';
      } else {
        document.body.style.backgroundColor = '#0b0f19';
        const root = document.getElementById('root');
        if (root) root.style.backgroundColor = '#0b0f19';
        if (sceneEl) sceneEl.style.backgroundColor = 'transparent';
      }

      // 1. Unhide camera feed video and re-enable video stream tracks
      const videos = document.querySelectorAll('video');
      videos.forEach((v) => {
        if (v.srcObject && typeof v.srcObject.getTracks === 'function') {
          v.style.display = 'block';
          v.srcObject.getTracks().forEach((track) => {
            track.enabled = true;
          });
          v.play().catch(() => { });
        }
      });

      // 2. Resume MindAR tracking loop
      if (sceneEl?.systems && sceneEl.systems['mindar-image-system']) {
        const mindarSystem = sceneEl.systems['mindar-image-system'];
        if (mindarSystem.video && mindarSystem.controller) {
          mindarSystem.unpause();
        } else if (typeof mindarSystem.start === 'function') {
          mindarSystem.start();
        }
      }

      // 3. Disable OrbitControls and reset camera to origin looking forward
      const controls = getOrbitControls();
      if (controls) {
        controls.enabled = false;
      }
      const camera = getThreeCamera();
      if (camera) {
        camera.position.set(0, 0, 0);
        camera.rotation.set(0, 0, 0);
        if (forceShowModel) {
          // Force Render places #force-preview-anchor at z = -2; MindAR sets camera.near = 10,
          // which would clip everything at z = -2 (including the portal mask and frame).
          camera.near = 0.05;
          camera.far = Math.max(camera.far || 100000, 100000);
          camera.updateProjectionMatrix();
        } else if (sceneEl?.systems?.['mindar-image-system']?.controller && typeof sceneEl.systems['mindar-image-system']._resize === 'function') {
          try { sceneEl.systems['mindar-image-system']._resize(); } catch { /* ignore */ }
        }
        camera.updateMatrixWorld();
      }
    } else {
      document.body.style.backgroundColor = '#0b0f19';
      const root = document.getElementById('root');
      if (root) root.style.backgroundColor = '#0b0f19';
      if (sceneEl) sceneEl.style.backgroundColor = '#0b0f19';

      // 1. Hide camera feed video and disable media tracks without stopping/destroying them
      const videos = document.querySelectorAll('video');
      videos.forEach((v) => {
        if (v.srcObject && typeof v.srcObject.getTracks === 'function') {
          v.style.display = 'none';
          v.srcObject.getTracks().forEach((track) => {
            track.enabled = false;
          });
          v.pause();
        }
      });

      // 2. Pause MindAR tracking loop
      if (sceneEl?.systems && sceneEl.systems['mindar-image-system']) {
        const mindarSystem = sceneEl.systems['mindar-image-system'];
        if (mindarSystem.video && mindarSystem.controller) {
          mindarSystem.pause(false);
        }
      }

      // 3. Enable OrbitControls, restore 3D Preview camera projection (MindAR sets near = 10!),
      //    and frame camera to Studio4D4 perspective
      const controls = getOrbitControls();
      const camera = getThreeCamera();
      if (controls) {
        controls.enabled = true;
        controls.target.set(0, 0, 0);
      }
      if (camera) {
        camera.fov = 45;
        camera.near = 0.01;
        camera.far = 1000;
        const container = sceneEl?.parentElement || sceneEl;
        if (container && container.clientWidth > 0 && container.clientHeight > 0) {
          camera.aspect = container.clientWidth / container.clientHeight;
        }
        camera.updateProjectionMatrix();
        camera.position.copy(defaultCamPosRef.current);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
      }
      if (controls) {
        controls.update();
      }
    }

    // MindAR registers a window resize handler that re-applies near = 10 even while paused;
    // re-enforce our safe near/far clipping planes on resize in 3D Preview & Force Render modes.
    const enforcePreviewProjection = () => {
      const cam = getThreeCamera();
      if (!cam) return;
      if (!cameraEnabled) {
        cam.fov = 45;
        cam.near = 0.01;
        cam.far = 1000;
        const container = sceneEl?.parentElement || sceneEl;
        if (container && container.clientWidth > 0 && container.clientHeight > 0) {
          cam.aspect = container.clientWidth / container.clientHeight;
        }
        cam.updateProjectionMatrix();
      } else if (forceShowModel) {
        cam.near = 0.05;
        cam.far = Math.max(cam.far || 100000, 100000);
        cam.updateProjectionMatrix();
      }
    };
    const handleResize = () => {
      requestAnimationFrame(enforcePreviewProjection);
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [cameraEnabled, forceShowModel, trackingStatus, getOrbitControls, getThreeCamera]);

  // Clean up media streams and animations only on total component unmount
  useEffect(() => {
    return () => {
      const videos = document.querySelectorAll('video');
      videos.forEach((v) => {
        if (v.srcObject && typeof v.srcObject.getTracks === 'function') {
          v.srcObject.getTracks().forEach((track) => track.stop());
          v.srcObject = null;
          v.remove();
        }
      });
      if (cameraTransitionIdRef.current) {
        cancelAnimationFrame(cameraTransitionIdRef.current);
      }
    };
  }, []);

  // Live Mirror Video Layer / Mesh Texture Inversion (Flip X) for WebAR across all Scene Objects
  const applyFlipXToMesh = (model3D, isFlipped, targetParam = 'auto') => {
    const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME?.THREE) ? window.AFRAME.THREE : THREE;
    const sceneEl = sceneRef.current || document.querySelector('a-scene');
    const scopeEl = document.getElementById(cameraEnabled ? 'target-entity' : 'preview-anchor') || sceneEl;

    const { finalTargetMeshes = [] } = resolveSceneVideoTargets(targetParam, {
      rootModelObj: model3D || null,
      scopeEl
    });

    finalTargetMeshes.forEach((node) => {
      if (!node || !node.material) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      const targetSlots = getVideoTargetMaterialSlots(node, materials);

      materials.forEach((mat, idx) => {
        if (!mat || !targetSlots.includes(idx)) return;

        ['map', 'emissiveMap'].forEach((mapName) => {
          if (mat[mapName]) {
            const tex = mat[mapName];
            if (isFlipped) {
              tex.wrapS = THREE_LIB.RepeatWrapping;
              tex.repeat.set(-1, 1);
              tex.offset.set(1, 0);
            } else {
              tex.wrapS = THREE_LIB.ClampToEdgeWrapping;
              tex.repeat.set(1, 1);
              tex.offset.set(0, 0);
            }
            tex.matrixAutoUpdate = true;
            if (tex.updateMatrix) tex.updateMatrix();
            tex.needsUpdate = true;
          }
        });
        mat.needsUpdate = true;
      });
    });
  };

  // WebGL Context Preservation & Clean Resource Teardown
  useEffect(() => {
    const sceneEl = sceneRef.current || document.querySelector('a-scene');
    if (!sceneEl) return;

    let canvas = sceneEl.canvas;
    let handleContextLost = null;
    let handleContextRestored = null;

    const setupCanvasListeners = (cvs) => {
      if (!cvs || cvs.__webgl_handlers_attached) return;
      cvs.__webgl_handlers_attached = true;

      handleContextLost = (event) => {
        // Critical: preventDefault informs browser that the app will handle context recovery
        event.preventDefault();
        console.warn('[ARExperience] WebGL context lost on canvas. Waiting for GPU restoration...');
      };

      handleContextRestored = () => {
        console.info('[ARExperience] WebGL context successfully restored by browser.');
        if (sceneEl.renderer && sceneEl.object3D && sceneEl.camera) {
          try {
            sceneEl.renderer.render(sceneEl.object3D, sceneEl.camera);
          } catch (e) {
            console.warn('[ARExperience] Render post-context restore warning:', e);
          }
        }
      };

      cvs.addEventListener('webglcontextlost', handleContextLost, false);
      cvs.addEventListener('webglcontextrestored', handleContextRestored, false);
    };

    if (canvas) {
      setupCanvasListeners(canvas);
    } else {
      const onRenderStart = () => {
        if (sceneEl.canvas) {
          setupCanvasListeners(sceneEl.canvas);
        }
      };
      sceneEl.addEventListener('renderstart', onRenderStart, { once: true });
    }

    return () => {
      try {
        // Cleanly remove canvas WebGL event listeners
        if (canvas) {
          if (handleContextLost) canvas.removeEventListener('webglcontextlost', handleContextLost);
          if (handleContextRestored) canvas.removeEventListener('webglcontextrestored', handleContextRestored);
          canvas.__webgl_handlers_attached = false;
        }
      } catch (teardownErr) {
        console.warn('[ARExperience] Cleanup warning during scene unmount:', teardownErr);
      }
    };
  }, []);

  // 3. Attach MindAR & Model Event Listeners
  useEffect(() => {
    const sceneEl = sceneRef.current;
    if (!sceneEl) return;

    const onArReady = () => {
      logToScreen('MINDAR_READY', 'MindAR computer vision tracker started.');
      setTrackingStatus('SCANNING');
      if (!cameraEnabled) {
        const videos = document.querySelectorAll('video');
        videos.forEach((v) => {
          if (v.srcObject && typeof v.srcObject.getTracks === 'function') {
            v.style.display = 'none';
            v.srcObject.getTracks().forEach((track) => {
              track.enabled = false;
            });
            v.pause();
          }
        });
        if (sceneEl?.systems && sceneEl.systems['mindar-image-system']) {
          const mindarSystem = sceneEl.systems['mindar-image-system'];
          if (mindarSystem.video && mindarSystem.controller) {
            mindarSystem.pause(false);
          }
        }
        // MindAR _startAR() calls _resize() which sets camera.near = 10 right before emitting arReady.
        // Restore standard 3D Preview projection immediately so portals & models at z=0 are not clipped.
        const cam = getThreeCamera();
        if (cam) {
          cam.fov = 45;
          cam.near = 0.01;
          cam.far = 1000;
          cam.updateProjectionMatrix();
        }
      } else if (forceShowModel) {
        const cam = getThreeCamera();
        if (cam) {
          cam.near = 0.05;
          cam.far = Math.max(cam.far || 100000, 100000);
          cam.updateProjectionMatrix();
        }
      }
    };

    const onArError = (e) => {
      logToScreen('MINDAR_ERROR', e.detail || 'Camera tracking error.');
      setTrackingStatus('ERROR');
    };

    const onTargetFound = (e) => {
      logToScreen('TARGET_FOUND', `Marker locked! Target index: ${e.detail?.targetIndex ?? 0}`);
      setTrackingStatus('DETECTED');
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(50);
        } catch {
          // Ignore vibration failures if unsupported by device permissions
        }
      }
      // Ensure all 3D video layers start playing immediately upon target acquisition
      document.querySelectorAll('video').forEach((v) => {
        if (v && v.paused && !v.srcObject) {
          v.play().catch(() => { });
        }
      });

      // Ensure all particle systems refresh matrix & visibility on marker lock
      document.querySelectorAll('[ar-particle-system]').forEach((el) => {
        if (el && el.object3D) {
          el.object3D.visible = true;
        }
        if (el && el.components && el.components['ar-particle-system']) {
          const comp = el.components['ar-particle-system'];
          if (comp.particleGroup) {
            comp.particleGroup.visible = true;
            comp.particleGroup.updateMatrixWorld(true);
          }
          if (comp.particlesObj) {
            comp.particlesObj.visible = true;
          }
          if (typeof comp.buildParticles === 'function' && (!comp.particlesObj || !comp.particlesObj.geometry)) {
            comp.buildParticles();
          }
        }
      });

      // Ensure all additional 3D geometries refresh matrix & visibility on marker lock
      document.querySelectorAll('[ar-additional-geometries]').forEach((el) => {
        if (el && el.object3D) {
          el.object3D.visible = true;
        }
        if (el && el.components && el.components['ar-additional-geometries']) {
          const comp = el.components['ar-additional-geometries'];
          if (comp.rootGroup) {
            comp.rootGroup.visible = true;
            comp.rootGroup.children.forEach((c) => {
              c.visible = c.userData?.visible !== false;
            });
            comp.rootGroup.updateMatrixWorld(true);
          }
          if (typeof comp.onTargetFound === 'function') {
            comp.onTargetFound();
          }
        }
      });

      // Ensure all portal systems refresh matrix & visibility on marker lock
      document.querySelectorAll('[ar-portal]').forEach((el) => {
        if (el && el.object3D) {
          el.object3D.visible = true;
        }
        if (el && el.components && el.components['ar-portal']) {
          const comp = el.components['ar-portal'];
          if (comp.rootGroup) {
            comp.rootGroup.visible = true;
            if (comp.portalFrameGroup) comp.portalFrameGroup.visible = true;
            if (comp.interiorGroup) comp.interiorGroup.visible = true;
            if (typeof comp.buildPortal === 'function' && (!comp.portalFrameGroup || comp.portalFrameGroup.children.length === 0)) {
              comp.buildPortal();
            }
            comp.rootGroup.updateMatrixWorld(true);
          }
          if (typeof comp.onTargetFound === 'function') {
            comp.onTargetFound();
          }
        }
      });

      // Ensure all studio lighting rigs refresh matrix & lights on marker lock
      document.querySelectorAll('[ar-studio-lighting]').forEach((el) => {
        if (el && el.components && el.components['ar-studio-lighting']) {
          const comp = el.components['ar-studio-lighting'];
          if (comp.lightingGroup) {
            comp.lightingGroup.visible = true;
            comp.lightingGroup.updateMatrixWorld(true);
          }
          if (typeof comp.updateLights === 'function') {
            comp.updateLights();
          }
        }
      });

      // MindAR emits targetFound BEFORE assigning targetEntity.object3D.matrix = t.
      // Mark matrixWorldNeedsUpdate = true now, and defer updateMatrixWorld(true) to the
      // microtask/animation frame AFTER MindAR finishes writing the tracked matrix.
      const targetEntity = document.getElementById('target-entity');
      if (targetEntity && targetEntity.object3D) {
        targetEntity.object3D.visible = true;
        targetEntity.object3D.matrixWorldNeedsUpdate = true;
      }

      const syncLightsOnLock = () => {
        if (targetEntity && targetEntity.object3D) {
          targetEntity.object3D.visible = true;
          targetEntity.object3D.matrixWorldNeedsUpdate = true;
          targetEntity.object3D.updateMatrixWorld(true);
        }

        // Ensure all custom lights refresh matrix, world-scale attenuation & visibility on marker lock
        document.querySelectorAll('[ar-custom-lights]').forEach((el) => {
          if (el && el.object3D) {
            el.object3D.visible = true;
            el.object3D.matrixWorldNeedsUpdate = true;
            el.object3D.updateMatrixWorld(true);
          }
          if (el && el.components && el.components['ar-custom-lights']) {
            const comp = el.components['ar-custom-lights'];
            if (typeof comp.onTargetFound === 'function') {
              comp.onTargetFound();
            }
          }
        });

        // Immediately sync & start saved batch animations on marker lock
        const animComp = document.getElementById('ar-animation-system-experience')?.components?.['ar-animation-system'];
        if (animComp && typeof animComp.onTargetFound === 'function') {
          animComp.onTargetFound();
        }
        // Fade in Studio 44 spatial audio on marker lock
        if (arAudioRuntimeRef.current) {
          arAudioRuntimeRef.current.onTargetFound();
        }
      };
      Promise.resolve().then(syncLightsOnLock);
      requestAnimationFrame(syncLightsOnLock);

      const isFlipX = !!(arData?.config?.videoFlipX);
      const targetMesh = arData?.config?.videoTargetMesh || 'auto';

      const refreshAllMaterials = () => {
        if (sceneEl?.renderer?.renderLists?.dispose) {
          try { sceneEl.renderer.renderLists.dispose(); } catch (e) { }
        }

        if (targetEntity && targetEntity.object3D) {
          targetEntity.object3D.matrixWorldNeedsUpdate = true;
          targetEntity.object3D.updateMatrixWorld(true);
        }

        ['ar-model', 'preview-model', 'ar-model-forced'].forEach((id) => {
          const modelEl = document.getElementById(id);
          if (modelEl) {
            const mesh = modelEl.getObject3D('mesh');
            if (mesh) {
              applyFlipXToMesh(mesh, isFlipX, targetMesh);
            }
          }
        });

        // Recompile ALL meshes in the scene graph (GLTF models, 3D texts, geometries)
        // so Three.js includes newly active point/spot lights in shaders
        if (sceneEl && sceneEl.object3D) {
          sceneEl.object3D.traverse((node) => {
            if (node.isMesh && node.material) {
              const mats = Array.isArray(node.material) ? node.material : [node.material];
              mats.forEach((m) => {
                m.needsUpdate = true;
              });
            }
          });
        }
      };

      refreshAllMaterials();
      requestAnimationFrame(refreshAllMaterials);
      setTimeout(refreshAllMaterials, 80);
      setTimeout(refreshAllMaterials, 250);
      setTimeout(refreshAllMaterials, 600);
      setTimeout(refreshAllMaterials, 1200);
    };

    const onTargetLost = (e) => {
      logToScreen('TARGET_LOST', `Marker lost. Searching...`);
      setTrackingStatus('SCANNING');
      document.querySelectorAll('[ar-portal]').forEach((el) => {
        if (el && el.components && el.components['ar-portal']) {
          const comp = el.components['ar-portal'];
          if (typeof comp.onTargetLost === 'function') {
            comp.onTargetLost();
          }
        }
      });
      if (arAudioRuntimeRef.current) {
        arAudioRuntimeRef.current.onTargetLost();
      }
    };

    const onModelLoad = () => {
      logToScreen('GLTF_LOAD', '3D model loaded and materials initialized.');
      // Auto-play all video textures embedded in the 3D model
      document.querySelectorAll('video').forEach((v) => {
        if (v && v.paused && !v.srcObject) {
          v.play().catch(() => { });
        }
      });

      const isFlipX = !!(arData?.config?.videoFlipX);
      const targetMesh = arData?.config?.videoTargetMesh || 'auto';
      ['ar-model', 'preview-model', 'ar-model-forced'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
          const mesh = el.getObject3D('mesh');
          if (mesh) applyFlipXToMesh(mesh, isFlipX, targetMesh);
        }
      });

      ['ar-model', 'preview-model', 'ar-model-forced'].forEach((id) => {
        const modelEl = document.getElementById(id);
        if (modelEl) {
          const mesh = modelEl.getObject3D('mesh');
          if (mesh) {
            const overrides = arData?.config?.meshOverrides || arData?.ar_config?.meshOverrides || arData?.meshOverrides;
            const nodesToDelete = [];
            mesh.traverse((node) => {
              if (node.isMesh) {
                if (overrides) {
                  const ovr = overrides[node.name] || overrides[node.uuid];
                  if (ovr) {
                    if (ovr.deleted || ovr.visible === false) {
                      node.visible = false;
                      if (ovr.deleted && node.parent) {
                        nodesToDelete.push(node);
                      }
                      return;
                    }
                    if (ovr.position) {
                      node.position.set(
                        Number(ovr.position.x ?? node.position.x),
                        Number(ovr.position.y ?? node.position.y),
                        Number(ovr.position.z ?? node.position.z)
                      );
                    }
                    if (ovr.rotation) {
                      node.rotation.order = 'YXZ';
                      node.rotation.set(
                        ((ovr.rotation.x || 0) * Math.PI) / 180,
                        ((ovr.rotation.y || 0) * Math.PI) / 180,
                        ((ovr.rotation.z || 0) * Math.PI) / 180,
                        'YXZ'
                      );
                    }
                    if (ovr.scale) {
                      const sx = typeof ovr.scale === 'number' ? ovr.scale : (ovr.scale.x ?? 1);
                      const sy = typeof ovr.scale === 'number' ? ovr.scale : (ovr.scale.y ?? sx);
                      const sz = typeof ovr.scale === 'number' ? ovr.scale : (ovr.scale.z ?? sx);
                      node.scale.set(sx, sy, sz);
                    }
                    if (ovr.visible !== undefined) node.visible = !!ovr.visible;
                    if (ovr.material && node.material) {
                      const THREE_LIB = (typeof AFRAME !== 'undefined' && AFRAME.THREE) ? AFRAME.THREE : THREE;
                      const isMulti = Array.isArray(node.material);
                      const mats = isMulti ? node.material : [node.material];
                      const needsPhysical = (
                        (ovr.material.transmission !== undefined && Number(ovr.material.transmission) > 0) ||
                        (ovr.material.clearcoat !== undefined && Number(ovr.material.clearcoat) > 0) ||
                        (ovr.material.sheen !== undefined && Number(ovr.material.sheen) > 0)
                      );

                      mats.forEach((m, idx) => {
                        let curM = m;
                        if (needsPhysical && !curM.isMeshPhysicalMaterial) {
                          const phys = new THREE_LIB.MeshPhysicalMaterial().copy(curM);
                          curM = phys;
                          if (isMulti) node.material[idx] = curM;
                          else node.material = curM;
                        }
                        if (ovr.material.color && curM.color) curM.color.set(ovr.material.color);
                        if (ovr.material.metalness !== undefined && curM.metalness !== undefined) curM.metalness = ovr.material.metalness;
                        if (ovr.material.roughness !== undefined && curM.roughness !== undefined) curM.roughness = ovr.material.roughness;
                        if (ovr.material.emissive && curM.emissive) curM.emissive.set(ovr.material.emissive);
                        if (ovr.material.emissiveIntensity !== undefined && curM.emissiveIntensity !== undefined) curM.emissiveIntensity = ovr.material.emissiveIntensity;
                        if (ovr.material.opacity !== undefined) {
                          curM.opacity = ovr.material.opacity;
                        }
                        if (ovr.material.wireframe !== undefined) curM.wireframe = !!ovr.material.wireframe;
                        if (ovr.material.transmission !== undefined && curM.transmission !== undefined) curM.transmission = Number(ovr.material.transmission);
                        if (ovr.material.ior !== undefined && curM.ior !== undefined) curM.ior = Number(ovr.material.ior);
                        if (ovr.material.thickness !== undefined && curM.thickness !== undefined) curM.thickness = Number(ovr.material.thickness);
                        if (ovr.material.clearcoat !== undefined && curM.clearcoat !== undefined) curM.clearcoat = Number(ovr.material.clearcoat);
                        if (ovr.material.clearcoatRoughness !== undefined && curM.clearcoatRoughness !== undefined) curM.clearcoatRoughness = Number(ovr.material.clearcoatRoughness);
                        if (ovr.material.sheen !== undefined && curM.sheen !== undefined) curM.sheen = Number(ovr.material.sheen);
                        if (ovr.material.sheenRoughness !== undefined && curM.sheenRoughness !== undefined) curM.sheenRoughness = Number(ovr.material.sheenRoughness);
                        if (ovr.material.sheenColor && curM.sheenColor) curM.sheenColor.set(ovr.material.sheenColor);
                        if (ovr.material.normalScale !== undefined && curM.normalScale) curM.normalScale.set(Number(ovr.material.normalScale), Number(ovr.material.normalScale));
                        if (ovr.material.displacementScale !== undefined && curM.displacementScale !== undefined) curM.displacementScale = Number(ovr.material.displacementScale);
                        if (ovr.material.displacementBias !== undefined && curM.displacementBias !== undefined) curM.displacementBias = Number(ovr.material.displacementBias);
                        if (ovr.material.envMapIntensity !== undefined && curM.envMapIntensity !== undefined) {
                          curM.envMapIntensity = Number(ovr.material.envMapIntensity);
                          if (!curM.userData) curM.userData = {};
                          curM.userData.envMapIntensity = Number(ovr.material.envMapIntensity);
                        }
                        if (Number(curM.opacity ?? 1.0) < 1.0 || Number(curM.transmission ?? 0) > 0) curM.transparent = true;
                        curM.needsUpdate = true;
                      });

                      const updatedMats = Array.isArray(node.material) ? node.material : [node.material];

                      const applyTexTransform = (tex) => {
                        if (!tex) return;
                        tex.wrapS = THREE_LIB.RepeatWrapping;
                        tex.wrapT = THREE_LIB.RepeatWrapping;
                        if (tex.center) tex.center.set(0.5, 0.5);
                        const repX = ovr.material.textureRepeatX !== undefined && ovr.material.textureRepeatX !== null ? Number(ovr.material.textureRepeatX) : 1.0;
                        const repY = ovr.material.textureRepeatY !== undefined && ovr.material.textureRepeatY !== null ? Number(ovr.material.textureRepeatY) : 1.0;
                        const flipX = Boolean(ovr.material.textureFlipX);
                        const flipY = Boolean(ovr.material.textureFlipY);
                        const offX = ovr.material.textureOffsetX !== undefined && ovr.material.textureOffsetX !== null ? Number(ovr.material.textureOffsetX) : 0.0;
                        const offY = ovr.material.textureOffsetY !== undefined && ovr.material.textureOffsetY !== null ? Number(ovr.material.textureOffsetY) : 0.0;
                        const rotDeg = ovr.material.textureRotation !== undefined && ovr.material.textureRotation !== null ? Number(ovr.material.textureRotation) : 0.0;

                        if (tex.repeat) tex.repeat.set(flipX ? -repX : repX, flipY ? -repY : repY);
                        if (tex.offset) tex.offset.set(offX, offY);
                        tex.rotation = (rotDeg * Math.PI) / 180;
                        tex.matrixAutoUpdate = true;
                        if (typeof tex.updateMatrix === 'function') tex.updateMatrix();
                        tex.needsUpdate = true;
                      };

                      // Load normalMap if configured in override
                      if (ovr.material.normalMapUrl && typeof ovr.material.normalMapUrl === 'string' && !ovr.material.normalMapUrl.startsWith('blob:')) {
                        const nLoader = new THREE_LIB.TextureLoader();
                        nLoader.load(ovr.material.normalMapUrl, (tex) => {
                          tex.wrapS = THREE_LIB.RepeatWrapping;
                          tex.wrapT = THREE_LIB.RepeatWrapping;
                          tex.flipY = false;
                          applyTexTransform(tex);
                          updatedMats.forEach((m) => {
                            m.normalMap = tex;
                            m.needsUpdate = true;
                          });
                        });
                      }

                      // Load displacementMap if configured in override
                      if (ovr.material.displacementMapUrl && typeof ovr.material.displacementMapUrl === 'string' && !ovr.material.displacementMapUrl.startsWith('blob:')) {
                        const dLoader = new THREE_LIB.TextureLoader();
                        dLoader.load(ovr.material.displacementMapUrl, (tex) => {
                          tex.wrapS = THREE_LIB.RepeatWrapping;
                          tex.wrapT = THREE_LIB.RepeatWrapping;
                          tex.flipY = false;
                          applyTexTransform(tex);
                          updatedMats.forEach((m) => {
                            m.displacementMap = tex;
                            m.needsUpdate = true;
                          });
                        });
                      }

                      // Load emissiveMap if configured in override
                      if (ovr.material.emissiveMapUrl && typeof ovr.material.emissiveMapUrl === 'string' && !ovr.material.emissiveMapUrl.startsWith('blob:')) {
                        const eLoader = new THREE_LIB.TextureLoader();
                        eLoader.load(ovr.material.emissiveMapUrl, (tex) => {
                          if (THREE_LIB.SRGBColorSpace !== undefined) tex.colorSpace = THREE_LIB.SRGBColorSpace;
                          tex.wrapS = THREE_LIB.RepeatWrapping;
                          tex.wrapT = THREE_LIB.RepeatWrapping;
                          tex.flipY = false;
                          applyTexTransform(tex);
                          updatedMats.forEach((m) => {
                            m.emissiveMap = tex;
                            m.needsUpdate = true;
                          });
                        });
                      }

                      if (ovr.material.textureUrl && typeof ovr.material.textureUrl === 'string' && !ovr.material.textureUrl.startsWith('blob:')) {
                        const loader = new THREE_LIB.TextureLoader();
                        loader.load(ovr.material.textureUrl, (tex) => {
                          if (THREE_LIB.SRGBColorSpace !== undefined) {
                            tex.colorSpace = THREE_LIB.SRGBColorSpace;
                          }
                          tex.flipY = false;
                          applyTexTransform(tex);
                          updatedMats.forEach((m) => {
                            m.map = tex;
                            m.needsUpdate = true;
                          });
                        });
                      } else {
                        updatedMats.forEach((m) => {
                          ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'displacementMap'].forEach((slot) => {
                            if (m[slot]) applyTexTransform(m[slot]);
                          });
                          m.needsUpdate = true;
                        });
                      }
                    }
                  }
                }
                if (node.material) {
                  const mats = Array.isArray(node.material) ? node.material : [node.material];
                  mats.forEach((m) => {
                    m.needsUpdate = true;
                  });
                  const mat = node.material;
                  const hasMap = mat.map ? 'YES' : 'NO';
                  const matType = mat.type || 'Standard';
                  logToScreen(`MESH_AUDIT [${node.name || 'mesh'}]`, `Material: ${matType} | Texture: ${hasMap} | Roughness: ${mat.roughness ?? 'N/A'} | Metalness: ${mat.metalness ?? 'N/A'}`);
                }
              }
            });
            nodesToDelete.forEach((node) => {
              if (node.parent) {
                node.parent.remove(node);
              }
            });
          }
        }
      });

      // Compute bounding box and auto-frame camera distance (matching Studio4D4 studio angle)
      ['preview-model', 'ar-model'].forEach((id) => {
        const el = document.getElementById(id);
        const model3D = el?.getObject3D('mesh');
        if (model3D && defaultCamPosRef.current.length() <= 2.6) {
          const box = new THREE.Box3().setFromObject(model3D);
          if (!box.isEmpty()) {
            const size = box.getSize(new THREE.Vector3());
            const maxDim = Math.max(size.x, size.y, size.z) || 1;
            const fov = 45 * (Math.PI / 180);
            let cameraDistance = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.5;
            cameraDistance = Math.max(cameraDistance, 1.5);

            // Studio4D4 camera perspective: elevated at ~18-20° above horizon
            const initialCamPos = new THREE.Vector3(0, maxDim * 0.35, cameraDistance);
            defaultCamPosRef.current.copy(initialCamPos);
            defaultTargetRef.current.set(0, 0, 0);

            if (!cameraEnabled) {
              const controls = getOrbitControls();
              const camera = getThreeCamera();
              if (camera) {
                camera.position.copy(initialCamPos);
                camera.lookAt(0, 0, 0);
                camera.updateMatrixWorld();
              }
              if (controls) {
                controls.target.set(0, 0, 0);
                controls.update();
              }
            }
          }
        }
      });
    };

    const onModelError = (e) => {
      logToScreen('GLTF_ERROR', e.detail || 'Error loading 3D asset.');
    };

    sceneEl.addEventListener('arReady', onArReady);
    sceneEl.addEventListener('arError', onArError);
    sceneEl.addEventListener('targetFound', onTargetFound);
    sceneEl.addEventListener('targetLost', onTargetLost);

    // If MindAR is already initialized, trigger ready handler immediately
    if (sceneEl.systems && sceneEl.systems['mindar-image-system']?.controller) {
      onArReady();
    }

    const modelIds = ['ar-model', 'preview-model', 'ar-model-forced'];
    modelIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('model-loaded', onModelLoad);
        el.addEventListener('model-error', onModelError);
        if (el.getObject3D('mesh')) {
          onModelLoad();
        }
      }
    });

    const onTargetUpdate = () => {
      // MindAR dispatches targetUpdate right BEFORE assigning targetEl.object3D.matrix = t.
      // Only flag matrixWorldNeedsUpdate = true here (do NOT call updateMatrixWorld synchronously,
      // which would clear matrixWorldNeedsUpdate using the previous frame's matrix);
      // mindar-target-sync's tick() and WebGLRenderer then propagate the fresh matrix t.
      if (targetEl && targetEl.object3D) {
        targetEl.object3D.matrixWorldNeedsUpdate = true;
      }
    };

    const targetEl = document.getElementById('target-entity');
    if (targetEl) {
      targetEl.addEventListener('targetFound', onTargetFound);
      targetEl.addEventListener('targetLost', onTargetLost);
      targetEl.addEventListener('targetUpdate', onTargetUpdate);
    }

    return () => {
      if (sceneEl) {
        sceneEl.removeEventListener('arReady', onArReady);
        sceneEl.removeEventListener('arError', onArError);
        sceneEl.removeEventListener('targetFound', onTargetFound);
        sceneEl.removeEventListener('targetLost', onTargetLost);
      }
      modelIds.forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
          el.removeEventListener('model-loaded', onModelLoad);
          el.removeEventListener('model-error', onModelError);
        }
      });
      if (targetEl) {
        targetEl.removeEventListener('targetFound', onTargetFound);
        targetEl.removeEventListener('targetLost', onTargetLost);
        targetEl.removeEventListener('targetUpdate', onTargetUpdate);
      }
    };
  }, [arData, cameraEnabled, forceShowModel, getOrbitControls, getThreeCamera]);

  // Recompile scene shaders and maintain 1:1 renderer parity with ProductViewer
  // (ACESFilmicToneMapping, exposure, sRGB color space) whenever viewing mode or lighting changes.
  useEffect(() => {
    const sceneEl = sceneRef.current || document.querySelector('a-scene');
    if (!sceneEl) return;

    const setupRendererAndShaders = () => {
      const renderer = sceneEl.renderer;
      const THREE_LIB = (typeof AFRAME !== 'undefined' && AFRAME.THREE) ? AFRAME.THREE : THREE;
      if (renderer) {
        if (THREE_LIB.ACESFilmicToneMapping !== undefined) {
          renderer.toneMapping = THREE_LIB.ACESFilmicToneMapping;
        }
        const activeExposure = Number(liveStudioLighting?.exposure ?? arData?.config?.exposure ?? 1.15);
        renderer.toneMappingExposure = activeExposure;
        if (renderer.outputColorSpace !== undefined && THREE_LIB.SRGBColorSpace !== undefined) {
          renderer.outputColorSpace = THREE_LIB.SRGBColorSpace;
        }
      }

      if (sceneEl.renderer?.renderLists?.dispose) {
        try { sceneEl.renderer.renderLists.dispose(); } catch { /* ignore */ }
      }
      const sObj = sceneEl.object3D;
      if (!sObj) return;

      const activeFogDensity = Number(liveStudioLighting?.fogDensity ?? arData?.config?.fogDensity ?? 0);
      const activeFogColor = liveStudioLighting?.fogColor || arData?.config?.fogColor || '#000000';

      if (activeFogDensity > 0) {
        sObj.fog = new THREE_LIB.FogExp2(activeFogColor, activeFogDensity);
        if (!cameraEnabled) {
          sObj.background = new THREE_LIB.Color(activeFogColor);
        }
      } else {
        sObj.fog = null;
        if (!cameraEnabled) {
          sObj.background = null;
        }
        if (sceneEl.hasAttribute('fog')) sceneEl.removeAttribute('fog');
      }

      const envTex = sObj.environment;
      const activeEnvIntensity = Number(liveStudioLighting?.envIntensity ?? arData?.config?.envIntensity ?? 1.2);

      sObj.updateMatrixWorld(true);
      sObj.traverse((node) => {
        if (node.isMesh && node.material) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          mats.forEach((m) => {
            if (m) {
              m.fog = activeFogDensity > 0;
              if (envTex && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) {
                m.envMap = envTex;
                m.envMapIntensity = activeEnvIntensity;
              }
              m.needsUpdate = true;
            }
          });
        }
      });
    };

    if (sceneEl.hasLoaded) {
      setupRendererAndShaders();
    } else {
      sceneEl.addEventListener('loaded', setupRendererAndShaders);
      sceneEl.addEventListener('render-target-loaded', setupRendererAndShaders);
    }

    const rafId = requestAnimationFrame(setupRendererAndShaders);
    const t1 = setTimeout(setupRendererAndShaders, 120);
    const t2 = setTimeout(setupRendererAndShaders, 350);
    return () => {
      sceneEl.removeEventListener('loaded', setupRendererAndShaders);
      sceneEl.removeEventListener('render-target-loaded', setupRendererAndShaders);
      cancelAnimationFrame(rafId);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [cameraEnabled, forceShowModel, arData, liveStudioLighting]);

  // Reactive Effect to ensure flipX is applied if arData config loads after model is in memory
  useEffect(() => {
    if (!arData?.config) return;
    const isFlipX = !!(arData.config.videoFlipX);
    const targetMesh = arData.config.videoTargetMesh || 'auto';
    ['ar-model', 'preview-model', 'ar-model-forced'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        const mesh = el.getObject3D('mesh');
        if (mesh) applyFlipXToMesh(mesh, isFlipX, targetMesh);
      }
    });
  }, [arData]);

  // Media Toggle Helper
  const toggleMedia = () => {
    const nextState = !mediaPlaying;
    setMediaPlaying(nextState);
    if (arAnimManagerRef.current) {
      const animComp = document.getElementById('ar-animation-system-experience')?.components?.['ar-animation-system'];
      if (animComp) animComp._userPausedInAR = !nextState;
      if (nextState) arAnimManagerRef.current.play();
      else arAnimManagerRef.current.pause();
    }
    logToScreen('MEDIA_TOGGLE', `Playback state changed: ${nextState ? 'PLAY' : 'PAUSE'}`);
  };

  const toggleMediaMute = () => {
    const nextMuted = !mediaMuted;
    setMediaMuted(nextMuted);
    const scene = document.querySelector('a-scene');
    if (scene) {
      scene.dispatchEvent(new CustomEvent('set-video-mute', { detail: { muted: nextMuted } }));
    }
    window.dispatchEvent(new CustomEvent('starwear-set-video-mute', { detail: { muted: nextMuted } }));
    if (arAudioRuntimeRef.current) {
      arAudioRuntimeRef.current.setMuted(nextMuted);
    }
    document.querySelectorAll('iframe').forEach((ifr) => {
      try {
        ifr.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: nextMuted ? 'mute' : 'unMute', args: [] }),
          '*'
        );
        if (!nextMuted) {
          ifr.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }),
            '*'
          );
        }
      } catch (e) { }
    });
    logToScreen('MEDIA_MUTE_TOGGLE', `Audio state changed: ${nextMuted ? 'MUTED' : 'UNMUTED'}`);
  };

  // PayPal Checkout Handler
  const handleCheckout = async () => {
    setCheckoutLoading(true);
    try {
      const { analytics } = await import('../firebase');
      const { logEvent } = await import('firebase/analytics');
      const { startDirectPayPalCheckout } = await import('../services/paypalService');

      try {
        logEvent(analytics, 'checkout_started', {
          items: [{ item_name: 'AR Garment', price: 99.0 }],
          batch_id: batchId
        });
      } catch {
        // Analytics failure non-fatal
      }

      const itemPrice = arData?.price !== undefined ? Number(arData.price) : 99.00;

      await startDirectPayPalCheckout({
        items: [{
          id: batchId || '',
          name: arData?.name || `AR Garment (${batchId || 'Exclusive'})`,
          price: itemPrice,
          quantity: 1,
          image: arData?.gltfPath || ''
        }],
        total: itemPrice,
        metadata: {
          batchId: batchId || '',
          source: 'ar_experience'
        }
      });
    } catch (err) {
      console.error('PayPal Checkout error:', err);
      alert(`Checkout failed: ${err.message}`);
      setCheckoutLoading(false);
    }
  };

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[100dvh] bg-slate-950 text-white px-6 text-center">
        <div className="max-w-md w-full p-8 border border-red-500/30 rounded-2xl bg-red-950/20 backdrop-blur-md shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-400 flex items-center justify-center mx-auto mb-4 border border-red-500/20">
            <span className="material-symbols-outlined text-2xl">warning</span>
          </div>
          <h2 className="text-xl font-bold text-red-400 mb-2">Experience Error</h2>
          <p className="text-sm text-neutral-300 mb-6">{error}</p>
          {onBack && (
            <button
              onClick={onBack}
              className="px-6 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-all"
            >
              Go Back
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!arData) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[100dvh] bg-slate-950 text-white space-y-4">
        <div className="w-10 h-10 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs tracking-widest uppercase font-mono text-indigo-300">Initializing AR Pipeline...</p>
      </div>
    );
  }

  // Extract Scene & Lighting Properties
  const cfg = arData.config || {};

  const effectiveCustomLights = Array.isArray(customLights) && customLights.length > 0
    ? customLights
    : (Array.isArray(cfg?.customLights) && cfg.customLights.length > 0)
      ? cfg.customLights
      : (Array.isArray(arData?.customLights) ? arData.customLights : []);
  const hasCustomLights = Array.isArray(effectiveCustomLights) && effectiveCustomLights.some((l) => l && l.visible !== false);
  const customLightsAttr = `lights: ${encodeURIComponent(JSON.stringify(effectiveCustomLights))}; showHelpers: ${showDiagnostics}; showBulbs: ${showDiagnostics};`;

  const ambientColor = liveStudioLighting?.ambientColor || cfg.ambientColor || '#ffffff';
  // Raise default ambient illumination to 2.2 for bright, rich, true-to-life lighting
  const ambientIntensity = liveStudioLighting?.ambientIntensity !== undefined
    ? Number(liveStudioLighting.ambientIntensity)
    : (cfg.ambientIntensity !== undefined ? Number(cfg.ambientIntensity) : 2.2);

  const dir1Color = liveStudioLighting?.dir1Color || cfg.dir1Color || '#ffffff';
  const dir1Intensity = liveStudioLighting?.dir1Intensity !== undefined
    ? Number(liveStudioLighting.dir1Intensity)
    : (cfg.dir1Intensity !== undefined ? Number(cfg.dir1Intensity) : 2.5);
  const dir1Position = liveStudioLighting?.dir1Position || cfg.dir1Position || '2 4 3';

  const dir2Color = liveStudioLighting?.dir2Color || cfg.dir2Color || '#ffffff';
  const dir2Intensity = liveStudioLighting?.dir2Intensity !== undefined
    ? Number(liveStudioLighting.dir2Intensity)
    : (cfg.dir2Intensity !== undefined ? Number(cfg.dir2Intensity) : 1.2);
  const dir2Position = liveStudioLighting?.dir2Position || cfg.dir2Position || '-2 -1 -2';

  const rimColor = liveStudioLighting?.rimColor || cfg.rimColor || '#818cf8';
  const rimIntensity = liveStudioLighting?.rimIntensity !== undefined
    ? Number(liveStudioLighting.rimIntensity)
    : (cfg.rimIntensity !== undefined ? Number(cfg.rimIntensity) : 1.0);
  const rimPosition = liveStudioLighting?.rimPosition || cfg.rimPosition || '0 3 -3';

  // Single Unified Studio Lighting Rig (1:1 Parity with ARTest & ProductViewer - Ambient, Key, Fill, Rim)
  const studioLightingAttr = `enabled: true; includeAmbient: true; ambientColor: ${ambientColor}; ambientIntensity: ${ambientIntensity}; dir1Color: ${dir1Color}; dir1Intensity: ${dir1Intensity}; dir1Position: ${dir1Position}; dir2Color: ${dir2Color}; dir2Intensity: ${dir2Intensity}; dir2Position: ${dir2Position}; rimColor: ${rimColor}; rimIntensity: ${rimIntensity}; rimPosition: ${rimPosition};`;

  const exposure = liveStudioLighting?.exposure !== undefined
    ? Number(liveStudioLighting.exposure)
    : (cfg.exposure !== undefined ? Number(cfg.exposure) : 1.15);

  // Enable environment reflection (custom image or studio-chrome) so PBR materials never look dark
  const envImage = liveStudioLighting?.envImage || cfg.envImage || cfg.envImageUrl || cfg.hdrUrl || '';
  const rawEnvPreset = liveStudioLighting?.envPreset ?? cfg.envPreset;
  const envPreset = (rawEnvPreset && rawEnvPreset !== 'none') ? rawEnvPreset : 'studio-chrome';
  const envIntensity = liveStudioLighting?.envIntensity !== undefined
    ? Number(liveStudioLighting.envIntensity)
    : (cfg.envIntensity !== undefined && Number(cfg.envIntensity) > 0
      ? Number(cfg.envIntensity)
      : (cfg.hdrIntensity !== undefined && Number(cfg.hdrIntensity) > 0 ? Number(cfg.hdrIntensity) : 1.2));
  const envRotation = liveStudioLighting?.envRotation !== undefined
    ? Number(liveStudioLighting.envRotation)
    : (cfg.envRotation !== undefined ? Number(cfg.envRotation) : 0);
  const envShowBackground = liveStudioLighting?.envShowBackground !== undefined
    ? Boolean(liveStudioLighting.envShowBackground)
    : Boolean(cfg.envShowBackground);
  const envBackgroundBlur = liveStudioLighting?.envBackgroundBlur !== undefined
    ? Number(liveStudioLighting.envBackgroundBlur)
    : (cfg.envBackgroundBlur !== undefined ? Number(cfg.envBackgroundBlur) : 0);
  const matEnvMapIntensity = cfg.matEnvMapIntensity !== undefined ? Number(cfg.matEnvMapIntensity) : -1;
  const envEnabled = Boolean((envImage && envImage.trim() !== '') || (envPreset && envPreset !== 'none' && envIntensity > 0));
  const fogColor = liveStudioLighting?.fogColor || cfg.fogColor || '#000000';
  const fogDensity = liveStudioLighting?.fogDensity !== undefined
    ? Number(liveStudioLighting.fogDensity)
    : (cfg.fogDensity !== undefined ? Number(cfg.fogDensity) : 0);

  const modelScale = cfg.modelScale ?? 0.4;
  const modelRotSpeed = cfg.modelRotSpeed ?? 0;
  const modelRotX = cfg.modelRotX !== undefined ? cfg.modelRotX : (cfg.modelRotation ? Number(cfg.modelRotation.split(' ')[0]) || 0 : 90);
  const modelRotY = cfg.modelRotY !== undefined ? cfg.modelRotY : (cfg.modelRotation ? Number(cfg.modelRotation.split(' ')[1]) || 0 : 0);
  const modelRotZ = cfg.modelRotZ !== undefined ? cfg.modelRotZ : (cfg.modelRotation ? Number(cfg.modelRotation.split(' ')[2]) || 0 : 0);
  const modelPosX = cfg.modelPosX !== undefined ? cfg.modelPosX : (cfg.modelPosition ? Number(cfg.modelPosition.split(' ')[0]) || 0 : 0);
  const modelPosY = cfg.modelPosY !== undefined ? cfg.modelPosY : (cfg.modelPosition ? Number(cfg.modelPosition.split(' ')[1]) || 0 : 0);
  const modelPosZ = cfg.modelPosZ !== undefined ? cfg.modelPosZ : (cfg.modelPosition ? Number(cfg.modelPosition.split(' ')[2]) || 0 : 0);

  // Material Configs (-1 means preserve embedded PBR textures from GLTF)
  const matMetalness = cfg.matMetalness !== undefined ? cfg.matMetalness : -1;
  const matRoughness = cfg.matRoughness !== undefined ? cfg.matRoughness : -1;
  const matEmissive = cfg.matEmissive || '';
  const matEmissiveIntensity = cfg.matEmissiveIntensity !== undefined ? cfg.matEmissiveIntensity : -1;
  const matWireframe = !!cfg.matWireframe;
  const matOpacity = cfg.matOpacity ?? 1.0;
  const matTransmission = Number(cfg.matTransmission ?? 0);
  const matIor = Number(cfg.matIor ?? 1.5);
  const matThickness = Number(cfg.matThickness ?? 0.5);
  const matClearcoat = Number(cfg.matClearcoat ?? 0);
  const matClearcoatRoughness = Number(cfg.matClearcoatRoughness ?? 0.1);
  const matSheen = Number(cfg.matSheen ?? 0);
  const matSheenRoughness = Number(cfg.matSheenRoughness ?? 0.5);
  const matSheenColor = cfg.matSheenColor || '#ffffff';
  const matNormalScale = Number(cfg.matNormalScale ?? 1.0);
  const matNormalMapUrl = cfg.matNormalMapUrl || '';
  const matDisplacementScale = Number(cfg.matDisplacementScale ?? 0);
  const matDisplacementBias = Number(cfg.matDisplacementBias ?? 0);
  const matDisplacementMapUrl = cfg.matDisplacementMapUrl || '';
  const matEmissiveMapUrl = cfg.matEmissiveMapUrl || '';

  const showBuyButton = cfg.showBuyButton !== undefined ? cfg.showBuyButton : true;
  const buyButtonColor = cfg.buyButtonColor || '#e11d48';

  // Camera Tracking & Stability Config
  const trackingCfg = cfg.trackingConfig || {};
  const filterMinCF = trackingCfg.filterMinCF ?? 0.0005;
  const filterBeta = trackingCfg.filterBeta ?? 0.01;
  const missTolerance = trackingCfg.missTolerance ?? 6;
  const warmupTolerance = trackingCfg.warmupTolerance ?? 2;
  const maxTrack = trackingCfg.maxTrack ?? 1;
  const targetIndex = trackingCfg.targetIndex ?? 0;
  const showStats = trackingCfg.showStats ? 'true' : 'false';
  const uiLoading = trackingCfg.uiLoading || 'no';
  const uiScanning = trackingCfg.uiScanning || 'no';
  const uiError = trackingCfg.uiError || 'yes';

  const videoCfg = arData?.config || {};
  const videoAspect = videoCfg.aspectRatio || videoCfg.videoAspectRatio || (isYouTubeShortUrl(videoCfg.videoUrl || arData?.videoUrl) ? '9:16' : '16:9');
  const playGltfVideoAttr = `src: ${videoCfg.videoUrl || arData?.videoUrl || ''}; playing: ${mediaPlaying}; muted: ${mediaMuted}; targetMesh: ${videoCfg.videoTargetMesh || 'auto'}; flipX: ${videoCfg.videoFlipX || false}; videoScale: ${videoCfg.videoScale ?? 1.0}; videoOffsetX: ${videoCfg.videoOffsetX ?? 0.0}; videoOffsetY: ${videoCfg.videoOffsetY ?? 0.0}; videoOffsetZ: ${videoCfg.videoOffsetZ ?? 0.0}; videoRotation: ${videoCfg.videoRotation ?? 0.0}; videoTextureRepeatX: ${videoCfg.videoTextureRepeatX ?? 1.0}; videoTextureRepeatY: ${videoCfg.videoTextureRepeatY ?? 1.0}; videoTextureOffsetX: ${videoCfg.videoTextureOffsetX ?? 0.0}; videoTextureOffsetY: ${videoCfg.videoTextureOffsetY ?? 0.0}; aspectRatio: ${videoAspect}`;

  const portalCfg =
    livePortalConfig ||
    arData?.config?.portalConfig ||
    arData?.config?.portal ||
    arData?.portalConfig ||
    arData?.portal ||
    arData?.arExperience?.config?.portalConfig ||
    arData?.arExperience?.config?.portal ||
    null;
  let urlPortalFlag = null;
  if (typeof window !== 'undefined') {
    const sp = new URLSearchParams(window.location.search);
    const pVal = sp.get('portal');
    if (pVal === '1' || pVal === 'true') urlPortalFlag = true;
    else if (pVal === '0' || pVal === 'false') urlPortalFlag = false;
  }
  const portalEnabled = urlPortalFlag !== null
    ? urlPortalFlag
    : !!(
      portalCfg &&
      (portalCfg.enabled === true ||
        portalCfg.enabled === 'true' ||
        portalCfg.enabled === 1 ||
        portalCfg.enabled === '1' ||
        (portalCfg.enabled !== false &&
          portalCfg.enabled !== 'false' &&
          portalCfg.enabled !== 0 &&
          (Boolean(portalCfg.shape) || Boolean(portalCfg.interiorType) || Boolean(portalCfg.preset))))
    );
  const safePortalCfg = portalCfg || {};
  const encPortalStr = (val) => (val !== undefined && val !== null && String(val) !== '' ? encodeURIComponent(String(val)) : '');
  const portalHideOutsideModel = portalEnabled && !!safePortalCfg.hideOutsideModel;
  const portalAttr = portalEnabled
    ? `enabled: true; shape: ${safePortalCfg.shape || 'arch'}; width: ${safePortalCfg.width ?? 1.1}; height: ${safePortalCfg.height ?? 1.8}; radius: ${safePortalCfg.radius ?? 0.7}; depth: ${safePortalCfg.depth ?? 3.5}; frameStyle: ${safePortalCfg.frameStyle || 'solid'}; frameColor: ${safePortalCfg.frameColor || '#38bdf8'}; frameWidth: ${safePortalCfg.frameWidth ?? 0.08}; frameDepth: ${safePortalCfg.frameDepth ?? 0.08}; frameMetalness: ${safePortalCfg.frameMetalness ?? 0.85}; frameRoughness: ${safePortalCfg.frameRoughness ?? 0.22}; frameEmissive: ${safePortalCfg.frameEmissive || '#0284c7'}; frameEmissiveIntensity: ${safePortalCfg.frameEmissiveIntensity ?? 1.5}; framePulseSpeed: ${safePortalCfg.framePulseSpeed ?? 0}; frameGlow: ${safePortalCfg.frameGlow ?? true}; glassTint: ${safePortalCfg.glassTint || '#38bdf8'}; glassOpacity: ${safePortalCfg.glassOpacity ?? 0.05}; vortexEnabled: ${safePortalCfg.vortexEnabled ?? false}; vortexColor: ${safePortalCfg.vortexColor || safePortalCfg.frameEmissive || '#38bdf8'}; vortexSpeed: ${safePortalCfg.vortexSpeed ?? 1.0}; vortexIntensity: ${safePortalCfg.vortexIntensity ?? 0.45}; interiorType: ${safePortalCfg.interiorType || 'nebula'}; skyboxUrl: ${encPortalStr(safePortalCfg.skyboxUrl || '')}; skyboxScale: ${safePortalCfg.skyboxScale ?? 1.0}; skyboxPosX: ${safePortalCfg.skyboxPosX ?? 0}; skyboxPosY: ${safePortalCfg.skyboxPosY ?? 0}; skyboxPosZ: ${safePortalCfg.skyboxPosZ ?? 0}; skyboxRotX: ${safePortalCfg.skyboxRotX ?? 0}; skyboxRotY: ${safePortalCfg.skyboxRotY ?? 0}; skyboxRotZ: ${safePortalCfg.skyboxRotZ ?? 0}; skyboxBlur: ${safePortalCfg.skyboxBlur ?? 0}; interiorColor: ${safePortalCfg.interiorColor || '#050714'}; wallColor: ${safePortalCfg.wallColor || '#0f172a'}; floorColor: ${safePortalCfg.floorColor || '#020617'}; gridColor: ${safePortalCfg.gridColor || '#38bdf8'}; interiorLightColor: ${safePortalCfg.interiorLightColor || '#e0f2fe'}; interiorLightIntensity: ${safePortalCfg.interiorLightIntensity ?? 2.0}; interiorModelType: ${safePortalCfg.interiorModelType || 'artifact'}; artifactType: ${safePortalCfg.artifactType || 'crystal'}; customModelUrl: ${encPortalStr(safePortalCfg.customModelUrl || '')}; currentModelUrl: ${encPortalStr(arData?.gltfPath || '')}; modelScale: ${safePortalCfg.modelScale ?? 0.4}; modelPosX: ${safePortalCfg.modelPosX ?? 0}; modelPosY: ${safePortalCfg.modelPosY ?? 0}; modelPosZ: ${safePortalCfg.modelPosZ ?? -1.3}; modelRotSpeed: ${safePortalCfg.modelRotSpeed ?? 0}; modelRotX: ${safePortalCfg.modelRotX ?? 0}; modelRotY: ${safePortalCfg.modelRotY ?? 0}; modelRotZ: ${safePortalCfg.modelRotZ ?? 0}; showVideo: ${safePortalCfg.showVideo ?? false}; videoUrl: ${encPortalStr(safePortalCfg.videoUrl || arData?.videoUrl || '')}; videoScale: ${safePortalCfg.videoScale ?? 1.0}; videoPosY: ${safePortalCfg.videoPosY ?? 0}; videoPosZ: ${safePortalCfg.videoPosZ ?? -1.8}; particles: ${safePortalCfg.particles || 'stars'}; particleCount: ${safePortalCfg.particleCount ?? 180}; particleColor: ${safePortalCfg.particleColor || '#38bdf8'}; particleSpeed: ${safePortalCfg.particleSpeed ?? 1.0}; floatingText: ${encPortalStr(safePortalCfg.floatingText !== undefined ? safePortalCfg.floatingText : 'STAR weAR')}; textColor: ${safePortalCfg.textColor || '#38bdf8'}; textScale: ${safePortalCfg.textScale ?? 1.0}; textPosY: ${safePortalCfg.textPosY ?? 0.65}; textPosZ: ${safePortalCfg.textPosZ ?? -1.2}; posX: ${safePortalCfg.posX ?? 0}; posY: ${safePortalCfg.posY ?? 0}; posZ: ${safePortalCfg.posZ ?? 0}; rotX: ${safePortalCfg.rotX ?? 0}; rotY: ${safePortalCfg.rotY ?? 0}; rotZ: ${safePortalCfg.rotZ ?? 0};`
    : '';

  const getValidParticleObj = (val) => (val && typeof val === 'object' && !Array.isArray(val) ? val : null);

  const particleCfg =
    liveParticleConfig ||
    getValidParticleObj(arData?.config?.particleConfig) ||
    getValidParticleObj(arData?.config?.particle_config) ||
    getValidParticleObj(arData?.config?.ar_config?.particleConfig) ||
    getValidParticleObj(arData?.config?.ar_config?.particle_config) ||
    getValidParticleObj(arData?.config?.particlesConfig) ||
    getValidParticleObj(arData?.particleConfig) ||
    getValidParticleObj(arData?.particle_config) ||
    getValidParticleObj(arData?.arExperience?.config?.particleConfig) ||
    getValidParticleObj(arData?.arExperience?.config?.particle_config) ||
    getValidParticleObj(arData?.arExperience?.particleConfig) ||
    getValidParticleObj(arData?.config?.particles) ||
    getValidParticleObj(arData?.particles) ||
    null;

  let urlParticlesFlag = null;
  if (typeof window !== 'undefined') {
    const sp = new URLSearchParams(window.location.search);
    const pVal = sp.get('particles') || sp.get('particle');
    if (pVal === '1' || pVal === 'true') urlParticlesFlag = true;
    else if (pVal === '0' || pVal === 'false') urlParticlesFlag = false;
  }

  const particleEnabled = urlParticlesFlag !== null
    ? urlParticlesFlag
    : Boolean(
      particleCfg &&
      (particleCfg.enabled === true ||
        particleCfg.enabled === 'true' ||
        particleCfg.enabled === 1 ||
        particleCfg.enabled === '1' ||
        (particleCfg.enabled !== false &&
          particleCfg.enabled !== 'false' &&
          particleCfg.enabled !== 0 &&
          (Boolean(particleCfg.preset) || (Number(particleCfg.count) > 0))))
    );

  const particleRotX = particleCfg?.rotX !== undefined ? Number(particleCfg.rotX) : 0;
  const particleRotY = particleCfg?.rotY !== undefined ? Number(particleCfg.rotY) : 0;
  const particleRotZ = particleCfg?.rotZ !== undefined ? Number(particleCfg.rotZ) : 0;
  const particleAttr = particleEnabled
    ? `enabled: true; preset: ${particleCfg?.preset || 'cosmic-stardust'}; count: ${particleCfg?.count ?? 300}; size: ${particleCfg?.size ?? 0.08}; color: ${particleCfg?.color || particleCfg?.colorA || '#38bdf8'}; colorSecondary: ${particleCfg?.colorSecondary || particleCfg?.colorB || '#c084fc'}; opacity: ${particleCfg?.opacity ?? 0.85}; shape: ${particleCfg?.shape || 'sparkle'}; blending: ${particleCfg?.blending || 'additive'}; direction: ${particleCfg?.direction || particleCfg?.motionType || 'float'}; speed: ${particleCfg?.speed ?? 1.0}; rotationSpeed: ${particleCfg?.rotationSpeed ?? 0.2}; spreadX: ${particleCfg?.spreadX ?? 3.0}; spreadY: ${particleCfg?.spreadY ?? 3.0}; spreadZ: ${particleCfg?.spreadZ ?? 3.0}; posX: ${particleCfg?.posX ?? 0}; posY: ${particleCfg?.posY ?? 0}; posZ: ${particleCfg?.posZ ?? 0}; rotX: ${particleRotX}; rotY: ${particleRotY}; rotZ: ${particleRotZ}; twinkle: ${particleCfg?.twinkle ?? true};`
    : '';

  const additionalGeometries = Array.isArray(cfg?.additionalGeometries)
    ? cfg.additionalGeometries
    : Array.isArray(arData?.additionalGeometries)
      ? arData.additionalGeometries
      : [];
  const additionalGeometriesAttr = additionalGeometries && additionalGeometries.length > 0
    ? `geometries: ${encodeURIComponent(JSON.stringify(additionalGeometries))};`
    : '';

  const customModels = (Array.isArray(cfg?.customModels) && cfg.customModels.length > 0)
    ? cfg.customModels
    : (Array.isArray(cfg?.ar_config?.customModels) && cfg.ar_config.customModels.length > 0)
      ? cfg.ar_config.customModels
      : (Array.isArray(arData?.customModels) && arData.customModels.length > 0)
        ? arData.customModels
        : (Array.isArray(arData?.config?.customModels) && arData.config.customModels.length > 0)
          ? arData.config.customModels
          : (Array.isArray(arData?.ar_config?.customModels) && arData.ar_config.customModels.length > 0)
            ? arData.ar_config.customModels
            : (Array.isArray(cfg?.customModels) ? cfg.customModels : []);
  const customModelsAttr = customModels && customModels.length > 0
    ? `models: ${encodeURIComponent(JSON.stringify(customModels))};`
    : '';

  const custom3DTexts = (Array.isArray(cfg?.custom3DTexts) && cfg.custom3DTexts.length > 0)
    ? cfg.custom3DTexts
    : (Array.isArray(cfg?.ar_config?.custom3DTexts) && cfg.ar_config.custom3DTexts.length > 0)
      ? cfg.ar_config.custom3DTexts
      : (Array.isArray(arData?.custom3DTexts) && arData.custom3DTexts.length > 0)
        ? arData.custom3DTexts
        : (Array.isArray(arData?.config?.custom3DTexts) && arData.config.custom3DTexts.length > 0)
          ? arData.config.custom3DTexts
          : (Array.isArray(arData?.ar_config?.custom3DTexts) && arData.ar_config.custom3DTexts.length > 0)
            ? arData.ar_config.custom3DTexts
            : (Array.isArray(cfg?.custom3DTexts) ? cfg.custom3DTexts : []);
  const custom3DTextsAttr = custom3DTexts && custom3DTexts.length > 0
    ? `texts: ${encodeURIComponent(JSON.stringify(custom3DTexts))};`
    : '';

  const scatterLayers = (Array.isArray(cfg?.scatterLayers) && cfg.scatterLayers.length > 0)
    ? cfg.scatterLayers
    : (Array.isArray(cfg?.ar_config?.scatterLayers) && cfg.ar_config.scatterLayers.length > 0)
      ? cfg.ar_config.scatterLayers
      : (Array.isArray(arData?.scatterLayers) && arData.scatterLayers.length > 0)
        ? arData.scatterLayers
        : (Array.isArray(arData?.ar_config?.scatterLayers) && arData.ar_config.scatterLayers.length > 0)
          ? arData.ar_config.scatterLayers
          : [];

  const webCfg = cfg?.websiteLayer || cfg?.webLayer || arData?.websiteLayer || null;
  const websiteLayerEnabled = Boolean(webCfg && (webCfg.enabled !== false) && webCfg.url);
  const websiteLayerAttr = websiteLayerEnabled
    ? `enabled: true; url: ${encodeURIComponent(webCfg.url)}; width: ${webCfg.width ?? 1.2}; height: ${webCfg.height ?? 0.675}; aspectRatio: ${webCfg.aspectRatio || '16:9'}; resolution: ${webCfg.resolution || '1280x720'}; interactive: ${webCfg.interactive !== false}; opacity: ${webCfg.opacity ?? 1.0}; frameStyle: ${webCfg.frameStyle || 'cyber_bezel'}; frameColor: ${webCfg.frameColor || '#6366f1'}; frameGlow: ${webCfg.frameGlow !== false}; curved: ${webCfg.curved || false}; curveRadius: ${webCfg.curveRadius ?? 3.0}; billboard: ${webCfg.billboard || false}; posX: ${webCfg.posX ?? 0}; posY: ${webCfg.posY ?? 0.8}; posZ: ${webCfg.posZ ?? 0.05}; rotX: ${webCfg.rotX ?? 0}; rotY: ${webCfg.rotY ?? 0}; rotZ: ${webCfg.rotZ ?? 0}; scale: ${webCfg.scale ?? 1.0}; showAddressBar: ${webCfg.showAddressBar !== false};`
    : '';

  const hasEffectiveAnimTargets = (c) =>
    Boolean(c && typeof c === 'object' && c.targets && Object.keys(c.targets).length > 0);
  const effectiveAnimationConfig =
    (hasEffectiveAnimTargets(liveAnimationConfig) ? liveAnimationConfig : null) ||
    (hasEffectiveAnimTargets(cfg?.animationConfig) ? cfg.animationConfig : null) ||
    (hasEffectiveAnimTargets(arData?.animationConfig) ? arData.animationConfig : null) ||
    liveAnimationConfig ||
    cfg?.animationConfig ||
    arData?.animationConfig ||
    null;
  const hasPrimaryModelAnimation = Boolean(
    effectiveAnimationConfig?.targets?.model?.clips?.some((c) => c.enabled !== false)
  );
  const animationConfigAttr = effectiveAnimationConfig
    ? encodeURIComponent(JSON.stringify(effectiveAnimationConfig))
    : '';
  const activeAnimScopeId = forceShowModel && cameraEnabled
    ? 'force-preview-anchor'
    : (cameraEnabled ? 'target-entity' : 'preview-anchor');
  const activeInteractionsGraph =
    liveInteractionsGraph ||
    cfg?.interactionsGraph ||
    arData?.interactionsGraph ||
    arData?.ar_config?.interactionsGraph ||
    null;
  const arInteractionPolicy = analyzeInteractionTimelinePolicy(activeInteractionsGraph);
  const isPrimaryModelGoverned = Boolean(
    hasPrimaryModelAnimation ||
    arInteractionPolicy.interactiveTargetKeys.has('model') ||
    arInteractionPolicy.hasTimelineControlTrigger
  );
  const shouldLegacyPlayPrimaryGltf = Boolean(mediaPlaying && !isPrimaryModelGoverned);
  const shouldAutoPlayArAnims =
    effectiveAnimationConfig?.autoPlayOnMarker !== false &&
    arInteractionPolicy.shouldAutoPlayMasterTimeline;
  const showCameraAnimationHUD = Boolean(
    arAnimSnapshot?.hasAnyAnimation &&
    arAnimSnapshot?.showArControls !== false &&
    (!cameraEnabled || trackingStatus === 'DETECTED' || forceShowModel)
  );

  return (
    <div
      className={`fixed inset-0 w-full h-[100dvh] overflow-hidden select-none transition-colors duration-300 ${cameraEnabled && trackingStatus !== 'INITIALIZING' && trackingStatus !== 'ERROR'
          ? 'bg-transparent'
          : 'bg-slate-950'
        }`}
    >
      {/* Top Floating Control Bar */}
      <div className="absolute top-4 left-4 right-4 z-40 flex items-center justify-between pointer-events-none">
        {/* Left: Exit Test Button */}
        {onBack ? (
          <button
            onClick={onBack}
            className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-2 bg-black/60 hover:bg-black/80 backdrop-blur-md text-white text-xs font-semibold rounded-full border border-white/10 shadow-lg active:scale-95 transition-all"
          >
            <span className="material-symbols-outlined text-sm">arrow_back</span>
            <span>Exit</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-black/40 backdrop-blur-md rounded-full border border-white/10 text-white text-xs font-bold tracking-wider">
            <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse"></span>
            STAR WEAR
          </div>
        )}

        {/* Center: Live Tracking Status Pill */}
        {cameraEnabled && (
          <div className="pointer-events-none">
            {trackingStatus === 'DETECTED' ? (
              <div className="flex items-center gap-2 px-3.5 py-1.5 bg-emerald-600 text-white text-xs font-black uppercase tracking-wider rounded-full shadow-xl backdrop-blur-md border border-emerald-300 animate-fade-in">
                <span className="w-2 h-2 bg-white rounded-full animate-ping"></span>
                Marker Locked
              </div>
            ) : trackingStatus === 'ERROR' ? (
              <div className="flex items-center gap-2 px-3.5 py-1.5 bg-red-600 text-white text-xs font-black uppercase tracking-wider rounded-full shadow-xl backdrop-blur-md border border-red-300 animate-fade-in">
                <span className="w-2 h-2 bg-white rounded-full"></span>
                Camera Error
              </div>
            ) : trackingStatus === 'INITIALIZING' ? (
              <div className="flex items-center gap-2 px-3.5 py-1.5 bg-slate-900/90 text-indigo-300 text-xs font-black uppercase tracking-wider rounded-full shadow-xl backdrop-blur-md border border-indigo-500/40">
                <span className="w-2 h-2 bg-indigo-400 rounded-full animate-ping"></span>
                Starting Camera...
              </div>
            ) : (
              <div className="flex items-center gap-2 px-3.5 py-1.5 bg-black text-amber-300 text-xs font-black uppercase tracking-wider rounded-full shadow-xl backdrop-blur-md border-2 border-amber-400 animate-pulse">
                <span className="w-2 h-2 bg-amber-400 rounded-full"></span>
                Scanning Marker...
              </div>
            )}
          </div>
        )}

        {/* Right: Quick Action Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
          {/* Camera / 3D Preview Toggle */}
          <button
            onClick={() => setCameraEnabled(!cameraEnabled)}
            className={`w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-full border shadow-lg backdrop-blur-md active:scale-95 transition-all ${cameraEnabled
                ? 'bg-black/60 text-white border-white/10 hover:bg-black/80'
                : 'bg-indigo-600 text-white border-indigo-400/40 hover:bg-indigo-500'
              }`}
            title={cameraEnabled ? 'Switch to 3D Preview Mode' : 'Switch to AR Camera Mode'}
          >
            <span className="material-symbols-outlined text-base sm:text-lg">
              {cameraEnabled ? 'videocam' : '3d_rotation'}
            </span>
          </button>

          {/* Media Play/Pause Button */}
          <button
            onClick={toggleMedia}
            className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center bg-black/60 hover:bg-black/80 text-white rounded-full border border-white/10 shadow-lg backdrop-blur-md active:scale-95 transition-all"
            title={mediaPlaying ? 'Pause Video/Animations' : 'Play Video/Animations'}
          >
            <span className="material-symbols-outlined text-base sm:text-lg">
              {mediaPlaying ? 'pause' : 'play_arrow'}
            </span>
          </button>

          {/* Media Audio Mute/Unmute Button */}
          <button
            onClick={toggleMediaMute}
            className={`w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center text-white rounded-full border shadow-lg backdrop-blur-md active:scale-95 transition-all ${mediaMuted
                ? 'bg-rose-600/80 hover:bg-rose-600 border-rose-400/30'
                : 'bg-emerald-600/80 hover:bg-emerald-600 border-emerald-400/30'
              }`}
            title={mediaMuted ? 'Unmute Video Audio (Sound Off)' : 'Mute Video Audio (Sound On)'}
          >
            <span className="material-symbols-outlined text-base sm:text-lg">
              {mediaMuted ? 'volume_off' : 'volume_up'}
            </span>
          </button>

          {/* Diagnostics Button (Only for Authenticated Superusers) */}
          {isSuperUserAuthenticated && (
            <button
              onClick={() => setShowDiagnostics(!showDiagnostics)}
              className={`w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-full border shadow-lg backdrop-blur-md active:scale-95 transition-all ${showDiagnostics
                  ? 'bg-amber-500 text-black border-amber-300'
                  : 'bg-black/60 text-white border-white/10 hover:bg-black/80'
                }`}
              title="AR Light Diagnostics & DevTools Drawer"
            >
              <span className="material-symbols-outlined text-base sm:text-lg">tune</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary Rendering Engine (Single Unified Persistent Scene) */}
      <a-scene
        ref={sceneRef}
        mindar-image={`imageTargetSrc: ${arData.mindPath}; autoStart: true; uiLoading: ${uiLoading}; uiScanning: ${uiScanning}; uiError: ${uiError}; filterMinCF: ${filterMinCF}; filterBeta: ${filterBeta}; missTolerance: ${missTolerance}; warmupTolerance: ${warmupTolerance}; maxTrack: ${maxTrack}; showStats: ${showStats};`}
        color-space="sRGB"
        renderer="colorManagement: true; alpha: true; antialias: true; stencil: true;"
        light="defaultLightsEnabled: false"
        vr-mode-ui="enabled: false"
        device-orientation-permission-ui="enabled: false"
        loading-screen="enabled: false"
        scene-environment={`exposure: ${exposure}; hdrIntensity: ${envIntensity}; enabled: ${envEnabled}; preset: ${envPreset}; envImage: ${envImage}; rotation: ${envRotation}; showBackground: ${envShowBackground}; backgroundBlur: ${envBackgroundBlur}`}
        fog={fogDensity > 0 ? `type: exponential; color: ${fogColor}; density: ${fogDensity}` : undefined}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          backgroundColor: cameraEnabled ? 'transparent' : '#0b0f19'
        }}
      >
        <a-assets timeout="10000">
          <a-asset-item id="metaModel" src={arData.gltfPath} crossOrigin="anonymous"></a-asset-item>
        </a-assets>

        {/* Camera with Studio4D4 OrbitControls in 3D Mode & MindAR Forward Anchor in AR Mode */}
        <a-camera
          id="experience-camera"
          position="0 0 0"
          look-controls="enabled: false"
          wasd-controls="enabled: false"
          orbit-camera-controls={`enabled: ${!cameraEnabled}; enableDamping: true; dampingFactor: 0.08; screenSpacePanning: true; autoRotate: ${cameraAutoRotate && !cameraEnabled}; autoRotateSpeed: 1.2; minDistance: 0.2; maxDistance: 100; enableRotate: ${!cameraEnabled}; enablePan: ${!cameraEnabled}; enableZoom: ${!cameraEnabled}; rotateSpeed: 1.0; zoomSpeed: 1.0; panSpeed: 1.0`}
        >
        </a-camera>

        {/* Single Unified Studio Lighting Rig (Direct Child of <a-scene>, 1:1 Parity with ARTest & ProductViewer) */}
        <a-entity
          id="main-studio-lighting"
          ar-studio-lighting={studioLightingAttr}
        ></a-entity>

        {/* MindAR Target Anchor: Active in Live AR Camera Mode */}
        <a-entity
          id="target-entity"
          mindar-image-target={`targetIndex: ${targetIndex}`}
          mindar-target-sync=""
        >
          {cameraEnabled && !portalHideOutsideModel && arData.gltfPath ? (
            <a-gltf-model
              id="ar-model"
              src={arData.gltfPath}
              position={`${modelPosX} ${modelPosY} ${modelPosZ}`}
              scale={`${modelScale} ${modelScale} ${modelScale}`}
              rotation={`${modelRotX} ${modelRotY} ${modelRotZ}`}
              {...(modelRotSpeed > 0 && !isPrimaryModelGoverned
                ? {
                  animation: `property: rotation; from: ${modelRotX} ${modelRotY} ${modelRotZ}; to: ${modelRotX} ${modelRotY + 360
                    } ${modelRotZ}; loop: true; dur: ${modelRotSpeed}; easing: linear;`
                }
                : {})}
              model-auto-center="enabled: true"
              dynamic-materials={`metalness: ${matMetalness}; roughness: ${matRoughness}; emissive: ${matEmissive}; emissiveIntensity: ${matEmissiveIntensity}; wireframe: ${matWireframe}; opacity: ${matOpacity}; normalScale: ${matNormalScale}; normalMap: ${matNormalMapUrl ? encodeURIComponent(matNormalMapUrl) : ''}; displacementScale: ${matDisplacementScale}; displacementBias: ${matDisplacementBias}; displacementMap: ${matDisplacementMapUrl ? encodeURIComponent(matDisplacementMapUrl) : ''}; emissiveMap: ${matEmissiveMapUrl ? encodeURIComponent(matEmissiveMapUrl) : ''}; transmission: ${matTransmission}; ior: ${matIor}; thickness: ${matThickness}; clearcoat: ${matClearcoat}; clearcoatRoughness: ${matClearcoatRoughness}; sheen: ${matSheen}; sheenRoughness: ${matSheenRoughness}; sheenColor: ${matSheenColor}; envMapIntensity: ${matEnvMapIntensity}`}
              play-gltf-video={playGltfVideoAttr}
              play-gltf-animation={`playing: ${shouldLegacyPlayPrimaryGltf}`}
            ></a-gltf-model>
          ) : cameraEnabled ? (
            <a-entity
              id="ar-video-layer-controller"
              position="0 0 0"
              play-gltf-video={playGltfVideoAttr}
            ></a-entity>
          ) : null}

          {cameraEnabled && portalEnabled && (
            <a-entity
              id="ar-portal-anchor"
              ar-portal={portalAttr}
            ></a-entity>
          )}

          {cameraEnabled && particleEnabled && (
            <a-entity
              id="ar-particle-system-anchor"
              position="0 0 0"
              ar-particle-system={particleAttr}
            ></a-entity>
          )}

          {cameraEnabled && additionalGeometries && additionalGeometries.length > 0 && (
            <a-entity
              id="ar-additional-geometries-anchor"
              ar-additional-geometries={additionalGeometriesAttr}
            ></a-entity>
          )}

          {cameraEnabled && customModels && customModels.length > 0 && (
            <a-entity
              id="ar-custom-models-anchor"
              ar-custom-models={customModelsAttr}
            ></a-entity>
          )}

          {cameraEnabled && custom3DTexts && custom3DTexts.length > 0 && (
            <a-entity
              id="ar-3d-texts-anchor"
              ar-3d-texts={custom3DTextsAttr}
            ></a-entity>
          )}

          {cameraEnabled && (
            <a-entity
              id="ar-custom-lights-target"
              ar-custom-lights={customLightsAttr}
            ></a-entity>
          )}

          {cameraEnabled && websiteLayerEnabled && (
            <a-entity
              id="ar-website-layer-anchor"
              ar-website-layer={websiteLayerAttr}
            ></a-entity>
          )}

          {/* Surface Scattering & Foliage Layers in Live AR Tracking */}
          {cameraEnabled && scatterLayers.length > 0 && scatterLayers.map((layer) => {
            if (!layer || layer.enabled === false || layer.visible === false) return null;
            const posX = layer.posX ?? 0;
            const posY = layer.posY ?? 0;
            const posZ = layer.posZ ?? 0;
            const rotX = layer.rotX ?? 0;
            const rotY = layer.rotY ?? 0;
            const rotZ = layer.rotZ ?? 0;
            const scaleX = layer.scaleX ?? layer.scale ?? 1;
            const scaleY = layer.scaleY ?? layer.scale ?? 1;
            const scaleZ = layer.scaleZ ?? layer.scale ?? 1;

            return (
              <a-entity
                key={layer.id}
                id={`ar-scatter-layer-${layer.id}`}
                data-layer-id={layer.id}
                position={`${posX} ${posY} ${posZ}`}
                rotation={`${rotX} ${rotY} ${rotZ}`}
                scale={`${scaleX} ${scaleY} ${scaleZ}`}
                surface-scatter={`enabled: true; target: ${/[;:]/.test(layer.target || '#ar-model') ? encodeURIComponent(layer.target || '#ar-model') : (layer.target || '#ar-model')}; prototype: ${layer.prototype || 'leaf'}; distribution: ${layer.distribution || 'random'}; count: ${layer.count || 200}; minScale: ${layer.minScale ?? 0.8}; maxScale: ${layer.maxScale ?? 1.2}; randomRotation: ${layer.randomRotation ?? 45}; normalAlign: ${layer.normalAlign !== false}; normalOffset: ${layer.normalOffset ?? 0.005}; color: ${layer.color || '#4ade80'}; secondaryColor: ${layer.secondaryColor || ''}; secondaryColorMix: ${layer.secondaryColorMix ?? 0}; colorVariation: ${layer.colorVariation ?? 0.2}; roughness: ${layer.roughness ?? 0.7}; metalness: ${layer.metalness ?? 0.1}; emissive: ${layer.emissive || '#000000'}; emissiveIntensity: ${layer.emissiveIntensity ?? 0}; shimmerEnabled: ${Boolean(layer.shimmerEnabled)}; shimmerIntensity: ${layer.shimmerIntensity ?? 1.0}; shimmerSpeed: ${layer.shimmerSpeed ?? 1.2}; flatShading: ${layer.flatShading === true ? 'true' : (layer.flatShading === false ? 'false' : 'auto')}; seed: ${layer.seed || 1}; layerId: ${layer.id};`}
              ></a-entity>
            );
          })}
        </a-entity>

        {/* Center 3D Model Anchor: Active in 3D Preview Mode (Studio4D4 OrbitControls) */}
        {!cameraEnabled && (
          <a-entity
            id="preview-anchor"
            position="0 0 0"
          >
            {!portalHideOutsideModel && arData.gltfPath ? (
              <a-gltf-model
                id="preview-model"
                src={arData.gltfPath}
                position={`${modelPosX} ${modelPosY} ${modelPosZ}`}
                scale={`${modelScale} ${modelScale} ${modelScale}`}
                rotation={`${modelRotX} ${modelRotY} ${modelRotZ}`}
                {...(modelRotSpeed > 0 && !isPrimaryModelGoverned
                  ? {
                    animation: `property: rotation; from: ${modelRotX} ${modelRotY} ${modelRotZ}; to: ${modelRotX} ${modelRotY + 360
                      } ${modelRotZ}; loop: true; dur: ${modelRotSpeed}; easing: linear;`
                  }
                  : {})}
                model-auto-center="enabled: true"
                dynamic-materials={`metalness: ${matMetalness}; roughness: ${matRoughness}; emissive: ${matEmissive}; emissiveIntensity: ${matEmissiveIntensity}; wireframe: ${matWireframe}; opacity: ${matOpacity}; normalScale: ${matNormalScale}; normalMap: ${matNormalMapUrl ? encodeURIComponent(matNormalMapUrl) : ''}; displacementScale: ${matDisplacementScale}; displacementBias: ${matDisplacementBias}; displacementMap: ${matDisplacementMapUrl ? encodeURIComponent(matDisplacementMapUrl) : ''}; emissiveMap: ${matEmissiveMapUrl ? encodeURIComponent(matEmissiveMapUrl) : ''}; transmission: ${matTransmission}; ior: ${matIor}; thickness: ${matThickness}; clearcoat: ${matClearcoat}; clearcoatRoughness: ${matClearcoatRoughness}; sheen: ${matSheen}; sheenRoughness: ${matSheenRoughness}; sheenColor: ${matSheenColor}; envMapIntensity: ${matEnvMapIntensity}`}
                play-gltf-video={playGltfVideoAttr}
                play-gltf-animation={`playing: ${shouldLegacyPlayPrimaryGltf}`}
              ></a-gltf-model>
            ) : (
              <a-entity
                id="ar-video-layer-controller"
                position="0 0 0"
                play-gltf-video={playGltfVideoAttr}
              ></a-entity>
            )}

            {portalEnabled && (
              <a-entity
                id="ar-portal-anchor-preview"
                ar-portal={portalAttr}
              ></a-entity>
            )}

            {particleEnabled && (
              <a-entity
                id="ar-particle-system-anchor-preview"
                ar-particle-system={particleAttr}
              ></a-entity>
            )}

            {additionalGeometries && additionalGeometries.length > 0 && (
              <a-entity
                id="ar-additional-geometries-anchor-preview"
                ar-additional-geometries={additionalGeometriesAttr}
              ></a-entity>
            )}

            {customModels && customModels.length > 0 && (
              <a-entity
                id="ar-custom-models-anchor-preview"
                ar-custom-models={customModelsAttr}
              ></a-entity>
            )}

            {custom3DTexts && custom3DTexts.length > 0 && (
              <a-entity
                id="ar-3d-texts-anchor-preview"
                ar-3d-texts={custom3DTextsAttr}
              ></a-entity>
            )}

            <a-entity
              id="ar-custom-lights-preview"
              ar-custom-lights={customLightsAttr}
            ></a-entity>

            {websiteLayerEnabled && (
              <a-entity
                id="ar-website-layer-anchor-preview"
                ar-website-layer={websiteLayerAttr}
              ></a-entity>
            )}

            {/* Surface Scattering & Foliage Layers in 3D Preview Mode */}
            {scatterLayers.length > 0 && scatterLayers.map((layer) => {
              if (!layer || layer.enabled === false || layer.visible === false) return null;
              const posX = layer.posX ?? 0;
              const posY = layer.posY ?? 0;
              const posZ = layer.posZ ?? 0;
              const rotX = layer.rotX ?? 0;
              const rotY = layer.rotY ?? 0;
              const rotZ = layer.rotZ ?? 0;
              const scaleX = layer.scaleX ?? layer.scale ?? 1;
              const scaleY = layer.scaleY ?? layer.scale ?? 1;
              const scaleZ = layer.scaleZ ?? layer.scale ?? 1;

              return (
                <a-entity
                  key={`preview-${layer.id}`}
                  id={`ar-scatter-layer-preview-${layer.id}`}
                  data-layer-id={layer.id}
                  position={`${posX} ${posY} ${posZ}`}
                  rotation={`${rotX} ${rotY} ${rotZ}`}
                  scale={`${scaleX} ${scaleY} ${scaleZ}`}
                  surface-scatter={`enabled: true; target: ${/[;:]/.test(layer.target || '#preview-model') ? encodeURIComponent(layer.target || '#preview-model') : (layer.target || '#preview-model')}; prototype: ${layer.prototype || 'leaf'}; distribution: ${layer.distribution || 'random'}; count: ${layer.count || 200}; minScale: ${layer.minScale ?? 0.8}; maxScale: ${layer.maxScale ?? 1.2}; randomRotation: ${layer.randomRotation ?? 45}; normalAlign: ${layer.normalAlign !== false}; normalOffset: ${layer.normalOffset ?? 0.005}; color: ${layer.color || '#4ade80'}; secondaryColor: ${layer.secondaryColor || ''}; secondaryColorMix: ${layer.secondaryColorMix ?? 0}; colorVariation: ${layer.colorVariation ?? 0.2}; roughness: ${layer.roughness ?? 0.7}; metalness: ${layer.metalness ?? 0.1}; emissive: ${layer.emissive || '#000000'}; emissiveIntensity: ${layer.emissiveIntensity ?? 0}; shimmerEnabled: ${Boolean(layer.shimmerEnabled)}; shimmerIntensity: ${layer.shimmerIntensity ?? 1.0}; shimmerSpeed: ${layer.shimmerSpeed ?? 1.2}; flatShading: ${layer.flatShading === true ? 'true' : (layer.flatShading === false ? 'false' : 'auto')}; seed: ${layer.seed || 1}; layerId: ${layer.id};`}
                ></a-entity>
              );
            })}
          </a-entity>
        )}

        {/* Force Test Render Anchor (Bypasses marker requirement for testing) */}
        {forceShowModel && cameraEnabled && (
          <a-entity
            id="force-preview-anchor"
            position="0 0 -2"
          >
            {!portalHideOutsideModel && (
              <a-gltf-model
                id="ar-model-forced"
                src={arData.gltfPath}
                position={`${modelPosX} ${modelPosY} ${modelPosZ}`}
                scale={`${modelScale} ${modelScale} ${modelScale}`}
                rotation={`${modelRotX} ${modelRotY} ${modelRotZ}`}
                {...(modelRotSpeed > 0 && !isPrimaryModelGoverned
                  ? {
                    animation: `property: rotation; from: ${modelRotX} ${modelRotY} ${modelRotZ}; to: ${modelRotX} ${modelRotY + 360
                      } ${modelRotZ}; loop: true; dur: ${modelRotSpeed}; easing: linear;`
                  }
                  : {})}
                model-auto-center="enabled: true"
                dynamic-materials={`metalness: ${matMetalness}; roughness: ${matRoughness}; emissive: ${matEmissive}; emissiveIntensity: ${matEmissiveIntensity}; wireframe: ${matWireframe}; opacity: ${matOpacity}; normalScale: ${matNormalScale}; normalMap: ${matNormalMapUrl ? encodeURIComponent(matNormalMapUrl) : ''}; displacementScale: ${matDisplacementScale}; displacementBias: ${matDisplacementBias}; displacementMap: ${matDisplacementMapUrl ? encodeURIComponent(matDisplacementMapUrl) : ''}; emissiveMap: ${matEmissiveMapUrl ? encodeURIComponent(matEmissiveMapUrl) : ''}; transmission: ${matTransmission}; ior: ${matIor}; thickness: ${matThickness}; clearcoat: ${matClearcoat}; clearcoatRoughness: ${matClearcoatRoughness}; sheen: ${matSheen}; sheenRoughness: ${matSheenRoughness}; sheenColor: ${matSheenColor}; envMapIntensity: ${matEnvMapIntensity}`}
                play-gltf-video={playGltfVideoAttr}
                play-gltf-animation={`playing: ${shouldLegacyPlayPrimaryGltf}`}
              ></a-gltf-model>
            )}

            {portalEnabled && (
              <a-entity
                id="ar-portal-anchor-forced"
                ar-portal={portalAttr}
              ></a-entity>
            )}

            {particleEnabled && (
              <a-entity
                id="ar-particle-system-anchor-forced"
                ar-particle-system={particleAttr}
              ></a-entity>
            )}

            {additionalGeometries && additionalGeometries.length > 0 && (
              <a-entity
                id="ar-additional-geometries-anchor-forced"
                ar-additional-geometries={additionalGeometriesAttr}
              ></a-entity>
            )}

            {customModels && customModels.length > 0 && (
              <a-entity
                id="ar-custom-models-anchor-forced"
                ar-custom-models={customModelsAttr}
              ></a-entity>
            )}

            {custom3DTexts && custom3DTexts.length > 0 && (
              <a-entity
                id="ar-3d-texts-anchor-forced"
                ar-3d-texts={custom3DTextsAttr}
              ></a-entity>
            )}

            {trackingStatus !== 'DETECTED' && (
              <a-entity
                id="ar-custom-lights-forced"
                ar-custom-lights={customLightsAttr}
              ></a-entity>
            )}

            {/* Surface Scattering & Foliage Layers in Forced Test Mode */}
            {scatterLayers.length > 0 && scatterLayers.map((layer) => {
              if (!layer || layer.enabled === false || layer.visible === false) return null;
              const posX = layer.posX ?? 0;
              const posY = layer.posY ?? 0;
              const posZ = layer.posZ ?? 0;
              const rotX = layer.rotX ?? 0;
              const rotY = layer.rotY ?? 0;
              const rotZ = layer.rotZ ?? 0;
              const scaleX = layer.scaleX ?? layer.scale ?? 1;
              const scaleY = layer.scaleY ?? layer.scale ?? 1;
              const scaleZ = layer.scaleZ ?? layer.scale ?? 1;

              return (
                <a-entity
                  key={`forced-${layer.id}`}
                  id={`ar-scatter-layer-forced-${layer.id}`}
                  data-layer-id={layer.id}
                  position={`${posX} ${posY} ${posZ}`}
                  rotation={`${rotX} ${rotY} ${rotZ}`}
                  scale={`${scaleX} ${scaleY} ${scaleZ}`}
                  surface-scatter={`enabled: true; target: ${/[;:]/.test(layer.target || '#ar-model-forced') ? encodeURIComponent(layer.target || '#ar-model-forced') : (layer.target || '#ar-model-forced')}; prototype: ${layer.prototype || 'leaf'}; distribution: ${layer.distribution || 'random'}; count: ${layer.count || 200}; minScale: ${layer.minScale ?? 0.8}; maxScale: ${layer.maxScale ?? 1.2}; randomRotation: ${layer.randomRotation ?? 45}; normalAlign: ${layer.normalAlign !== false}; normalOffset: ${layer.normalOffset ?? 0.005}; color: ${layer.color || '#4ade80'}; secondaryColor: ${layer.secondaryColor || ''}; secondaryColorMix: ${layer.secondaryColorMix ?? 0}; colorVariation: ${layer.colorVariation ?? 0.2}; roughness: ${layer.roughness ?? 0.7}; metalness: ${layer.metalness ?? 0.1}; emissive: ${layer.emissive || '#000000'}; emissiveIntensity: ${layer.emissiveIntensity ?? 0}; shimmerEnabled: ${Boolean(layer.shimmerEnabled)}; shimmerIntensity: ${layer.shimmerIntensity ?? 1.0}; shimmerSpeed: ${layer.shimmerSpeed ?? 1.2}; flatShading: ${layer.flatShading === true ? 'true' : (layer.flatShading === false ? 'false' : 'auto')}; seed: ${layer.seed || 1}; layerId: ${layer.id};`}
                ></a-entity>
              );
            })}

            {websiteLayerEnabled && (
              <a-entity
                id="ar-website-layer-anchor-forced"
                ar-website-layer={websiteLayerAttr}
              ></a-entity>
            )}
          </a-entity>
        )}
        {/* Unified Native Three.js Animation Engine for Scanned Marker & 3D Preview */}
        <a-entity
          id="ar-animation-system-experience"
          ar-animation-system={`config: ${animationConfigAttr}; scopeId: ${activeAnimScopeId}; autoPlay: ${shouldAutoPlayArAnims}; instanceId: arexperience;`}
        ></a-entity>
      </a-scene>

      {/* Interactive Camera View Angle Presets Toolbar (Studio4D4 Style - Active in 3D Mode) */}
      {!cameraEnabled && (
        <div className="absolute top-20 sm:top-5 left-1/2 -translate-x-1/2 z-40 bg-slate-900/90 backdrop-blur-md border border-slate-800 rounded-xl p-1 flex items-center gap-1 shadow-2xl max-w-[95vw] overflow-x-auto">
          <span className="text-[10px] uppercase font-bold text-slate-400 px-2 flex items-center gap-1 font-mono shrink-0">
            <span className="material-symbols-outlined text-sm text-indigo-400">videocam</span> Views
          </span>
          <button
            type="button"
            onClick={() => setCameraView('perspective')}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition-all shadow-sm shrink-0"
            title="Studio 3/4 Perspective View"
          >
            Perspective
          </button>
          <button
            type="button"
            onClick={() => setCameraView('front')}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition-all shadow-sm shrink-0"
            title="Direct Front-Facing View"
          >
            Front
          </button>
          <button
            type="button"
            onClick={() => setCameraView('back')}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition-all shadow-sm shrink-0"
            title="Back View"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => setCameraView('left')}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition-all shadow-sm shrink-0"
            title="Left View"
          >
            Left
          </button>
          <button
            type="button"
            onClick={() => setCameraView('right')}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition-all shadow-sm shrink-0"
            title="Right View"
          >
            Right
          </button>
          <button
            type="button"
            onClick={() => setCameraView('top')}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition-all shadow-sm shrink-0"
            title="Top-Down View"
          >
            Top
          </button>
          <button
            type="button"
            onClick={() => setCameraView('bottom')}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white transition-all shadow-sm shrink-0"
            title="Bottom-Up View"
          >
            Bottom
          </button>
          <div className="w-[1px] h-4 bg-slate-700 mx-0.5 shrink-0"></div>
          <button
            type="button"
            onClick={() => setCameraView('reset')}
            className="px-2 py-1 text-xs font-semibold rounded-lg bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-500/40 text-indigo-200 hover:text-white transition-all flex items-center gap-1 shrink-0"
            title="Reset View to Studio Perspective (F)"
          >
            <span className="material-symbols-outlined text-xs">restart_alt</span>
          </button>
        </div>
      )}

      {/* Target Marker Viewfinder HUD (Active when camera is scanning) */}
      {cameraEnabled && trackingStatus === 'SCANNING' && (
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center z-20">
          <div className="relative w-64 h-64 border border-emerald-400/20 rounded-3xl backdrop-blur-[1px] shadow-[0_0_60px_rgba(16,185,129,0.12)] flex items-center justify-center overflow-hidden">
            {/* Corner Alignment Brackets */}
            <div className="absolute top-2 left-2 w-7 h-7 border-t-3 border-l-3 border-emerald-400 rounded-tl-xl"></div>
            <div className="absolute top-2 right-2 w-7 h-7 border-t-3 border-r-3 border-emerald-400 rounded-tr-xl"></div>
            <div className="absolute bottom-2 left-2 w-7 h-7 border-b-3 border-l-3 border-emerald-400 rounded-bl-xl"></div>
            <div className="absolute bottom-2 right-2 w-7 h-7 border-b-3 border-r-3 border-emerald-400 rounded-br-xl"></div>

            {/* Scanning Laser Beam */}
            <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_#10b981] animate-pulse"></div>

            {/* Center Target Indicator */}
            <div className="w-6 h-6 border border-emerald-400/60 rounded-full animate-ping"></div>
          </div>
          <p className="mt-5 text-emerald-300 text-xs font-mono font-black tracking-widest uppercase bg-black/95 px-4 py-2 rounded-full border-2 border-emerald-400 backdrop-blur-md shadow-2xl">
            Point Camera at Marker
          </p>
        </div>
      )}

      {/* AR Camera Initializing HUD (Active before camera feed streams) */}
      {cameraEnabled && trackingStatus === 'INITIALIZING' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/95 backdrop-blur-md text-white px-6 text-center select-none animate-fade-in pointer-events-auto">
          {/* Animated Aperture / Radar Ring */}
          <div className="relative w-24 h-24 mb-6 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border-2 border-indigo-500/30 animate-ping opacity-30"></div>
            <div
              className="absolute inset-2 rounded-full border border-dashed border-indigo-400/60 animate-spin"
              style={{ animationDuration: '8s' }}
            ></div>
            <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-indigo-900/80 to-purple-900/60 border border-indigo-400/50 flex items-center justify-center shadow-[0_0_30px_rgba(99,102,241,0.3)]">
              <span className="material-symbols-outlined text-3xl text-indigo-300 animate-pulse">
                photo_camera
              </span>
            </div>
          </div>

          <h2 className="text-lg font-bold tracking-tight text-white mb-2">
            Starting AR Camera Feed...
          </h2>
          <p className="text-xs text-neutral-400 max-w-xs mb-6 leading-relaxed">
            Initializing computer vision tracking. Please allow camera permissions when prompted.
          </p>

          <button
            type="button"
            onClick={() => setCameraEnabled(false)}
            className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700/80 rounded-full text-xs font-semibold text-neutral-300 hover:text-white shadow-lg active:scale-95 transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-base text-indigo-400">3d_rotation</span>
            <span>Or switch to 3D Preview Mode</span>
          </button>
        </div>
      )}

      {/* AR Camera Error Fallback (Active if camera permissions denied or device error) */}
      {cameraEnabled && trackingStatus === 'ERROR' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/95 backdrop-blur-md text-white px-6 text-center select-none animate-fade-in pointer-events-auto">
          <div className="w-16 h-16 rounded-2xl bg-rose-950/50 border border-rose-500/40 text-rose-400 flex items-center justify-center mb-4 shadow-[0_0_30px_rgba(244,63,94,0.2)]">
            <span className="material-symbols-outlined text-3xl">no_photography</span>
          </div>
          <h2 className="text-lg font-bold text-white mb-2">Camera Access Required</h2>
          <p className="text-xs text-neutral-400 max-w-xs mb-6 leading-relaxed">
            Unable to access the camera feed. Please check camera permissions in your browser settings, or explore the model in 3D Preview Mode.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-full text-xs font-bold shadow-lg active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">refresh</span>
              <span>Try Again</span>
            </button>
            <button
              type="button"
              onClick={() => setCameraEnabled(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-neutral-200 rounded-full text-xs font-bold shadow-lg active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm text-indigo-400">3d_rotation</span>
              <span>3D Mode</span>
            </button>
          </div>
        </div>
      )}

      {/* 3D Preview Mode Quick Action Pill (Studio4D4 Style: Auto-Rotate & Reset Framing) */}
      {!cameraEnabled && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
          <div className="px-3 py-1.5 bg-slate-900/90 backdrop-blur-md rounded-full border border-slate-700/80 shadow-2xl flex items-center gap-2">
            <button
              type="button"
              onClick={toggleCameraAutoRotate}
              className={`px-2.5 py-1 rounded-full text-xs font-mono flex items-center gap-1.5 transition-all cursor-pointer ${cameraAutoRotate
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-neutral-300 hover:text-white hover:bg-white/10'
                }`}
              title="Toggle 360 Auto-Rotation"
            >
              <span className={`material-symbols-outlined text-sm ${cameraAutoRotate ? 'animate-spin' : ''}`} style={{ animationDuration: '6s' }}>
                sync
              </span>
              <span>{cameraAutoRotate ? 'Rotating' : 'Auto Rotate'}</span>
            </button>

            <div className="w-px h-4 bg-white/20"></div>

            <button
              type="button"
              onClick={() => setCameraView('reset')}
              className="px-2.5 py-1 rounded-full text-xs font-mono text-neutral-300 hover:text-white hover:bg-white/10 flex items-center gap-1.5 transition-all cursor-pointer"
              title="Reset to Studio Perspective (F)"
            >
              <span className="material-symbols-outlined text-sm">center_focus_strong</span>
              <span>Reset (F)</span>
            </button>
          </div>
        </div>
      )}

      {/* Live Camera Feed Animation Controls (Play, Pause, Reset, Scrub, Speed, Loop, Clips) */}
      <ARAnimationCameraHUD
        manager={arAnimManager}
        snapshot={arAnimSnapshot}
        visible={showCameraAnimationHUD}
        hasBuyButton={Boolean(showBuyButton)}
        isPreviewMode={!cameraEnabled}
        onUserPauseChange={(isPaused) => {
          const animComp = document.getElementById('ar-animation-system-experience')?.components?.['ar-animation-system'];
          if (animComp) animComp._userPausedInAR = isPaused;
        }}
      />

      {/* Buy Button Overlay */}
      {showBuyButton && (
        <BuyNowButton
          color={buyButtonColor}
          onClick={handleCheckout}
          disabled={checkoutLoading}
          price={arData?.price !== undefined ? Number(arData.price) : 99.00}
        />
      )}

      {/* Floating Quick Diagnostics & DevTools Toggle (Only for Authenticated Superusers) */}
      {isSuperUserAuthenticated && (
        <button
          type="button"
          onClick={() => setShowDiagnostics((prev) => !prev)}
          className="fixed bottom-24 right-3 sm:right-6 z-40 px-3.5 py-2.5 bg-slate-950/90 hover:bg-slate-900 border border-amber-500/60 hover:border-amber-400 rounded-full shadow-2xl backdrop-blur-md flex items-center gap-2 font-mono text-xs font-bold text-amber-300 active:scale-95 transition-all cursor-pointer pointer-events-auto"
          title="Open AR Light Diagnostics & DevTools Drawer"
        >
          <span className={`w-2.5 h-2.5 rounded-full ${trackingStatus === 'DETECTED' ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400 animate-pulse'}`} />
          <span>LIGHTS DEV</span>
        </button>
      )}

      {/* Real-Time AR Light Diagnostics & DevTools Drawer (Only for Authenticated Superusers) */}
      {isSuperUserAuthenticated && (
        <ARLightDiagnosticsDrawer
          isOpen={showDiagnostics}
          onClose={() => setShowDiagnostics(false)}
          sceneRef={sceneRef}
          diagnosticLogs={diagnosticLogs}
          trackingStatus={trackingStatus}
          cameraEnabled={cameraEnabled}
          onForceRender={() => setForceShowModel(!forceShowModel)}
          forceShowModel={forceShowModel}
          requireSuperUser={true}
          batchId={batchId}
          customLights={effectiveCustomLights}
          onUpdateCustomLights={(updatedLights) => {
            setCustomLights(updatedLights);
          }}
          studioLighting={{
            ambientIntensity,
            dir1Intensity,
            exposure,
            envPreset,
            envIntensity,
            envImage,
            fogColor,
            fogDensity
          }}
          onUpdateStudioLighting={(updatedStudio) => {
            setLiveStudioLighting((prev) => ({
              ...(prev || {}),
              ...updatedStudio
            }));
          }}
          particleConfig={particleCfg}
          onUpdateParticleConfig={(updatedParticles) => {
            setLiveParticleConfig((prev) => ({
              ...(prev || {}),
              ...updatedParticles
            }));
          }}
          getThreeCamera={getThreeCamera}
        />
      )}
    </div>
  );
};

export default ARExperience;
