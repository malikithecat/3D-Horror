<script>
  import { onMount, onDestroy } from 'svelte';
  import * as THREE from 'three';
  import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
  import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
  import { createVHSPass } from './lib/engine/VHSPass.js';
  import { PlayerController } from './lib/engine/PlayerController.js';
  import { AudioEngine } from './lib/engine/AudioEngine.js';
  import { WorldStreamer } from './lib/engine/WorldStreamer.js';
  import { buildDreamscapeRoom } from './lib/levels/DreamscapeRoom.js';
  import { buildActChunk } from './lib/levels/LiminalHall.js';

  let canvasEl;
  let isLocked = $state(false);
  let isZoomed = $state(false);
  let hoverPrompt = $state('');
  let zoneTitle = $state('ACT I // DREAMSCAPE ATRIUM');
  let tapeClock = $state('00:00:00');
  let activeNote = $state(null);
  let toastMessage = $state('');

  let toastTimer = null;
  let audioEngine = new AudioEngine();
  let controller = null;
  let currentLevel = null;
  let streamer = null;
  let animFrameId = null;

  function showToast(msg) {
    toastMessage = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMessage = '';
    }, 4200);
  }

  function formatTapeTime(seconds) {
    const hrs = String(Math.floor(seconds / 3600)).padStart(2, '0');
    const mins = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
    const secs = String(Math.floor(seconds % 60)).padStart(2, '0');
    return `${hrs}:${mins}:${secs}`;
  }

  function handleStartOrResume() {
    if (activeNote) {
      activeNote = null;
    }
    audioEngine.init();
    controller?.lock();
  }

  function closeNote() {
    activeNote = null;
    controller?.lock();
  }

  onMount(() => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(72, 4 / 3, 0.1, 100);

    const renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: false,
      powerPreference: 'high-performance'
    });
    renderer.setSize(640, 480, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.BasicShadowMap;

    const composer = new EffectComposer(renderer);
    composer.setSize(640, 480);
    composer.addPass(new RenderPass(scene, camera));

    const vhs = createVHSPass();
    composer.addPass(vhs.pass);

    controller = new PlayerController(camera, canvasEl, audioEngine);
    controller.onHoverChange = (interactData) => {
      hoverPrompt = interactData ? interactData.prompt : '';
    };
    controller.onZoomChange = (zoomState) => {
      isZoomed = zoomState;
    };
    controller.onInteract = (obj) => {
      obj.userData?.interact?.onTrigger?.();
    };

    const onLockChange = () => {
      isLocked = document.pointerLockElement === canvasEl;
    };
    document.addEventListener('pointerlockchange', onLockChange);

    const chunkCallbacks = {
      onShowNote: (note) => {
        document.exitPointerLock();
        activeNote = note;
      },
      onToast: showToast,
      onAdvanceChunk: (nextIdx, yawTwist = 0) => {
        loadChunkAt(nextIdx, yawTwist);
      }
    };

    function applyYawTwist(yawTwist) {
      if (!yawTwist) return;
      if (typeof controller.yaw === 'number') {
        controller.yaw += yawTwist;
      } else {
        camera.rotation.y += yawTwist;
      }
    }

    function loadChunkAt(targetIdx, yawTwist = 0) {
      if (!streamer) return;
      if (targetIdx > 0 && targetIdx % 30 === 0 && streamer.actIndex < 3) {
        streamer.actIndex += 1;
        showToast(`ENTERING ${streamer.getActTitle()}`);
      }
      const nextState = streamer.setWindow(targetIdx, (idx, act, seed) =>
        buildActChunk(scene, audioEngine, streamer, idx, act, seed, chunkCallbacks)
      );
      zoneTitle = nextState.zoneTitle;
      controller.setWorldData(nextState);
      applyYawTwist(yawTwist);
    }

    currentLevel = buildDreamscapeRoom(scene, audioEngine, {
      onShowNote: (note) => {
        document.exitPointerLock();
        activeNote = note;
      },
      onToast: showToast,
      onLevelComplete: (nextZone) => {
        if (!streamer) {
          streamer = new WorldStreamer(scene, camera, audioEngine, chunkCallbacks);
        }
        currentLevel?.dispose?.();
        currentLevel = null;
        loadChunkAt(0, 0);
        showToast(`UNSEALED // ${nextZone.toUpperCase()}`);
      }
    });

    controller.setWorldData({
      spawn: currentLevel.spawn,
      colliders: currentLevel.colliders,
      interactables: currentLevel.interactables
    });

    const clock = new THREE.Clock();
    const animate = () => {
      animFrameId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      tapeClock = formatTapeTime(elapsed);
      controller.update(dt, elapsed);
      currentLevel?.update?.(elapsed);
      streamer?.update?.(elapsed);
      vhs.update(elapsed);

      composer.render();
    };
    animate();

    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      cancelAnimationFrame(animFrameId);
      currentLevel?.dispose?.();
      streamer?.dispose?.();
      renderer.dispose();
    };
  });

  onDestroy(() => {
    clearTimeout(toastTimer);
  });
</script>

<main class="viewport">
  <div class="crt-frame">
    <canvas bind:this={canvasEl}></canvas>

    <div class="vhs-osd">
      <div class="osd-top">
        <div class="rec-badge">
          <span class="rec-dot"></span>
          <span>PLAY / REC</span>
        </div>
        <div class="battery">BAT [■■■□]</div>
      </div>

      <div class="osd-center">
        {#if isLocked && !activeNote}
          <div class="reticle" class:active={!!hoverPrompt}></div>
          {#if hoverPrompt}
            <div class="interact-label">{hoverPrompt}</div>
          {/if}
        {/if}

        {#if toastMessage}
          <div class="toast-banner">{toastMessage}</div>
        {/if}
      </div>

      <div class="osd-bottom">
        <div class="zone-tag">{zoneTitle} {isZoomed ? '// ZOOM 2.0X' : ''}</div>
        <div class="timecode">SLP &nbsp; {tapeClock}</div>
      </div>
    </div>

    {#if !isLocked && !activeNote}
      <div class="overlay">
        <div class="panel">
          <h1>TAPE_01 // LIMINAL ARCHIVE</h1>
          <p>WASD to Walk &nbsp;•&nbsp; Mouse to Look &nbsp;•&nbsp; Right-Click to Zoom &nbsp;•&nbsp; E / Click to Interact</p>
          <button onclick={handleStartOrResume}>
            {tapeClock === '00:00:00' ? '▶ INSERT TAPE' : '▶ RESUME RECORDING'}
          </button>
        </div>
      </div>
    {/if}

    {#if activeNote}
      <div class="overlay">
        <div class="note-card">
          <div class="note-header">{activeNote.title}</div>
          <p class="note-body">{activeNote.body}</p>
          <button onclick={closeNote}>[ PUT DOWN ]</button>
        </div>
      </div>
    {/if}
  </div>
</main>

<style>
  :global(*) {
    box-sizing: border-box;
    user-select: none;
  }

  .viewport {
    width: 100vw;
    height: 100vh;
    background: #070708;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: 'Courier New', Courier, monospace;
  }

  .crt-frame {
    position: relative;
    height: 100vh;
    aspect-ratio: 4 / 3;
    max-width: 100vw;
    background: #000;
    box-shadow: 0 0 60px rgba(0, 0, 0, 0.95);
    overflow: hidden;
  }

  canvas {
    width: 100%;
    height: 100%;
    display: block;
    image-rendering: pixelated;
  }

  .vhs-osd {
    position: absolute;
    inset: 0;
    padding: 24px 30px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    pointer-events: none;
    color: rgba(245, 245, 240, 0.88);
    text-shadow: 2px 2px 0 rgba(0, 0, 0, 0.85);
    letter-spacing: 0.08em;
    font-size: 15px;
  }

  .osd-top,
  .osd-bottom {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .rec-badge {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: bold;
  }

  .rec-dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #e62e2e;
    box-shadow: 0 0 8px #e62e2e;
    animation: blink 1.2s infinite;
  }

  @keyframes blink {
    0%, 49% { opacity: 1; }
    50%, 100% { opacity: 0.15; }
  }

  .osd-center {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
  }

  .reticle {
    width: 6px;
    height: 6px;
    border: 1px solid rgba(255, 255, 255, 0.45);
    border-radius: 50%;
    transition: transform 0.12s ease, border-color 0.12s ease;
  }

  .reticle.active {
    transform: scale(2.1);
    border-color: #ffe89e;
    background: rgba(255, 232, 158, 0.25);
  }

  .interact-label {
    background: rgba(0, 0, 0, 0.65);
    padding: 4px 10px;
    font-size: 13px;
    border: 1px solid rgba(255, 255, 255, 0.25);
  }

  .toast-banner {
    position: absolute;
    top: 70px;
    background: rgba(10, 10, 12, 0.78);
    border-left: 3px solid #ffe89e;
    padding: 8px 14px;
    font-size: 13px;
    max-width: 80%;
    text-align: center;
  }

  .overlay {
    position: absolute;
    inset: 0;
    background: rgba(5, 5, 7, 0.72);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10;
  }

  .panel,
  .note-card {
    background: rgba(14, 14, 18, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.25);
    padding: 28px 34px;
    max-width: 460px;
    text-align: center;
    color: #f0efe9;
  }

  .panel h1 {
    margin: 0 0 12px;
    font-size: 20px;
    letter-spacing: 0.12em;
  }

  .panel p {
    font-size: 13px;
    line-height: 1.6;
    color: #b8b6ad;
    margin-bottom: 22px;
  }

  .note-card {
    text-align: left;
    background: #ebe3d0;
    color: #24201a;
    border: 2px solid #8c7d65;
  }

  .note-header {
    font-weight: bold;
    border-bottom: 1px solid #8c7d65;
    padding-bottom: 8px;
    margin-bottom: 14px;
    font-size: 14px;
  }

  .note-body {
    font-size: 14px;
    line-height: 1.65;
    margin-bottom: 20px;
  }

  button {
    background: transparent;
    color: inherit;
    border: 1px solid currentColor;
    padding: 10px 20px;
    font-family: inherit;
    font-size: 14px;
    letter-spacing: 0.1em;
    cursor: pointer;
  }

  button:hover {
    background: rgba(255, 255, 255, 0.12);
  }
</style>
