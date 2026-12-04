<script>
  import { onMount, onDestroy } from 'svelte';
  import * as THREE from 'three';
  import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
  import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
  import { createVHSPass } from './lib/engine/VHSPass.js';
  import { PlayerController } from './lib/engine/PlayerController.js';
  import { AudioEngine } from './lib/engine/AudioEngine.js';
  import { buildYellowroomsMaze } from './lib/levels/YellowroomsMaze.js';

  let canvasEl;
  let isLocked = $state(false);
  let hasEntered = $state(false);
  let isZoomed = $state(false);
  let hoverPrompt = $state('');
  let zoneTitle = $state('YELLOWROOMS // ENDLESS MAZE');
  let tapeClock = $state('00:00:00');
  let toastMessage = $state('');
  let fatalError = $state('');
  let knockStatic = $state(false);
  let darkWarning = $state('');
  let lightHud = $state('');

  let toastTimer = null;
  let wakeTimer = null;
  let audioEngine = new AudioEngine();
  let controller = null;
  let currentLevel = null;
  let animFrameId = null;

  function showToast(msg) {
    toastMessage = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMessage = '';
    }, 4200);
  }

  function triggerKnockStatic(durationMs = 2400) {
    knockStatic = true;
    clearTimeout(wakeTimer);
    wakeTimer = setTimeout(() => {
      knockStatic = false;
    }, durationMs);
  }

  function formatTapeTime(seconds) {
    const hrs = String(Math.floor(seconds / 3600)).padStart(2, '0');
    const mins = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
    const secs = String(Math.floor(seconds % 60)).padStart(2, '0');
    return `${hrs}:${mins}:${secs}`;
  }

  function handleStartOrResume() {
    hasEntered = true;
    try {
      audioEngine.init();
    } catch (err) {
      console.error(err);
    }
    try {
      if (controller && typeof controller.lock === 'function') {
        const res = controller.lock();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } else if (canvasEl && canvasEl.requestPointerLock) {
        const res = canvasEl.requestPointerLock();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch (err) {
      console.warn('Pointer lock fallback active:', err);
    }
  }

  onMount(() => {
    let renderer = null;
    let onLockChange = null;
    let onPointerLockError = null;
    let onKeyDown = null;

    try {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(72, 4 / 3, 0.1, 120);
      scene.add(camera);

      renderer = new THREE.WebGLRenderer({
        canvas: canvasEl,
        antialias: false,
        powerPreference: 'high-performance'
      });
      renderer.setSize(640, 480, false);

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

      onLockChange = () => {
        const locked = document.pointerLockElement === canvasEl;
        isLocked = locked;
        if (locked) {
          hasEntered = true;
        }
      };
      onPointerLockError = () => {
        hasEntered = true;
        showToast('POINTER LOCK UNAVAILABLE — CLICK CANVAS OR USE KEYS');
      };
      document.addEventListener('pointerlockchange', onLockChange);
      document.addEventListener('pointerlockerror', onPointerLockError);

      onKeyDown = (e) => {
        if (e.code === 'KeyF') {
          currentLevel?.toggleFlashlight?.();
        }
      };
      window.addEventListener('keydown', onKeyDown);

      currentLevel = buildYellowroomsMaze(scene, camera, audioEngine, {
        onToast: showToast,
        onFaintRespawn: (spawnPos) => {
          triggerKnockStatic(2600);
          controller.setWorldData({
            spawn: { x: spawnPos.x, z: spawnPos.z, yaw: spawnPos.yaw },
            colliders: currentLevel.colliders,
            interactables: currentLevel.interactables
          });
          camera.position.y = 0.45;
        },
        onExitFound: () => {
          triggerKnockStatic(1500);
        },
        onHudStatus: (st) => {
          if (!st.hasFlashlight) {
            lightHud = 'LIGHT: NONE (SEARCH MAZE)';
          } else if (st.flashlightOn) {
            lightHud = `FLASHLIGHT ON [${Math.ceil(st.flashlightLeft)}s]`;
          } else if (st.flashlightCooldown > 0) {
            lightHud = `COOLING [${Math.ceil(st.flashlightCooldown)}s]`;
          } else {
            lightHud = 'FLASHLIGHT READY [F]';
          }

          if (st.inDark && st.darkTimerLeft !== null) {
            darkWarning = `DARKNESS // SEEK LIGHT (${st.darkTimerLeft.toFixed(1)}s)`;
          } else {
            darkWarning = '';
          }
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
        currentLevel?.update?.(elapsed, dt);

        if (camera.position.y < 1.6) {
          camera.position.y = Math.min(1.65, camera.position.y + dt * 0.9);
        }

        vhs.update(elapsed);
        composer.render();
      };
      animate();
    } catch (err) {
      console.error('Game init error:', err);
      fatalError = err?.message || String(err);
    }

    return () => {
      if (onLockChange) document.removeEventListener('pointerlockchange', onLockChange);
      if (onPointerLockError) document.removeEventListener('pointerlockerror', onPointerLockError);
      if (onKeyDown) window.removeEventListener('keydown', onKeyDown);
      if (animFrameId) cancelAnimationFrame(animFrameId);
      currentLevel?.dispose?.();
      renderer?.dispose();
    };
  });

  onDestroy(() => {
    clearTimeout(toastTimer);
    clearTimeout(wakeTimer);
  });
</script>

<main class="viewport">
  <div class="crt-frame" class:knock-glitch={knockStatic}>
    <canvas bind:this={canvasEl}></canvas>

    {#if knockStatic}
      <div class="vhs-knock-overlay"></div>
    {/if}

    <div class="vhs-osd">
      <div class="osd-top">
        <div class="rec-badge">
          <span class="rec-dot"></span>
          <span>PLAY / REC</span>
        </div>
        <div class="light-status">{lightHud}</div>
      </div>

      <div class="osd-center">
        {#if fatalError}
          <div class="danger-banner">INIT ERROR: {fatalError}</div>
        {/if}

        {#if hasEntered || isLocked}
          <div class="reticle" class:active={!!hoverPrompt}></div>
          {#if hoverPrompt}
            <div class="interact-label">{hoverPrompt}</div>
          {/if}
        {/if}

        {#if darkWarning}
          <div class="danger-banner">{darkWarning}</div>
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

    {#if !hasEntered && !isLocked}
      <div class="overlay">
        <div class="panel">
          <h1>TAPE_01 // YELLOWROOMS</h1>
          <p>
            WASD Walk &nbsp;•&nbsp; Mouse Look &nbsp;•&nbsp; F Flashlight (45s On / 30s Cool)<br />
            E / Click Interact &nbsp;•&nbsp; One Shifting Exit &nbsp;•&nbsp; Find Light in Darkness
          </p>
          <button onclick={handleStartOrResume}>
            ▶ INSERT TAPE
          </button>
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

  .crt-frame.knock-glitch {
    animation: vhs-knock 0.14s infinite;
    filter: contrast(1.45) saturate(1.3);
  }

  @keyframes vhs-knock {
    0% { transform: translate(-6px, 3px) skewX(-2deg); }
    25% { transform: translate(7px, -4px) skewX(3deg); }
    50% { transform: translate(-4px, -2px) skewX(-1deg); }
    75% { transform: translate(5px, 4px) skewX(2deg); }
    100% { transform: translate(0, 0) skewX(0deg); }
  }

  .vhs-knock-overlay {
    position: absolute;
    inset: 0;
    z-index: 6;
    pointer-events: none;
    background:
      repeating-linear-gradient(
        0deg,
        rgba(255, 255, 255, 0.18) 0px,
        rgba(255, 255, 255, 0.18) 2px,
        rgba(0, 0, 0, 0.55) 2px,
        rgba(0, 0, 0, 0.55) 5px
      );
    mix-blend-mode: screen;
    animation: static-roll 0.18s steps(2) infinite;
  }

  @keyframes static-roll {
    0% { background-position: 0 0; }
    100% { background-position: 0 28px; }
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
    z-index: 7;
    padding: 24px 30px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    pointer-events: none;
    color: rgba(245, 245, 240, 0.88);
    text-shadow: 2px 2px 0 rgba(0, 0, 0, 0.85);
    letter-spacing: 0.08em;
    font-size: 14px;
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
  }

  .reticle.active {
    transform: scale(2.1);
    border-color: #ffe89e;
    background: rgba(255, 232, 158, 0.25);
  }

  .interact-label {
    background: rgba(0, 0, 0, 0.72);
    padding: 4px 10px;
    font-size: 13px;
    border: 1px solid rgba(255, 255, 255, 0.25);
  }

  .danger-banner {
    position: absolute;
    top: -90px;
    background: rgba(90, 10, 10, 0.85);
    border: 1px solid #ff6b6b;
    padding: 6px 14px;
    font-size: 13px;
    color: #ffd6d6;
  }

  .toast-banner {
    position: absolute;
    top: 70px;
    background: rgba(10, 10, 12, 0.82);
    border-left: 3px solid #ffe89e;
    padding: 8px 14px;
    font-size: 13px;
    max-width: 82%;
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

  .panel {
    background: rgba(14, 14, 18, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.25);
    padding: 28px 34px;
    max-width: 480px;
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
    line-height: 1.65;
    color: #b8b6ad;
    margin-bottom: 22px;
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
