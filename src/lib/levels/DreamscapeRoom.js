import * as THREE from 'three';

function createTileTexture(baseHex, groutHex, repeat = 12) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = groutHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = baseHex;
  ctx.fillRect(6, 6, 118, 118);
  ctx.fillRect(132, 6, 118, 118);
  ctx.fillRect(6, 132, 118, 118);
  ctx.fillRect(132, 132, 118, 118);

  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(6, 6, 118, 55);
  ctx.fillRect(132, 132, 118, 55);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildDreamscapeRoom(scene, audioEngine, callbacks) {
  const group = new THREE.Group();
  scene.add(group);

  scene.background = new THREE.Color(0xdccbb8);
  scene.fog = new THREE.FogExp2(0xdccbb8, 0.032);

  const hemiLight = new THREE.HemisphereLight(0xfff5e4, 0x9ab3b8, 1.15);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe1b0, 1.85);
  sunLight.position.set(10, 18, 8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  group.add(sunLight);

  const poolGlow = new THREE.PointLight(0x7be3ea, 2.2, 14);
  poolGlow.position.set(0, 0.6, 0);
  group.add(poolGlow);

  const floorTex = createTileTexture('#efe6d8', '#c8bba8', 14);
  const wallTex = createTileTexture('#f5efe6', '#d6cbbd', 8);

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35, metalness: 0.05 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.55 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x70d6df,
    emissive: 0x1b6b75,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88
  });

  const colliders = [];
  const interactables = [];

  const addStaticBox = (w, h, d, x, y, z, mat = wallMat, solid = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
    if (solid) {
      colliders.push(new THREE.Box3().setFromObject(mesh));
    }
    return mesh;
  };

  addStaticBox(22, 0.4, 22, 0, -0.2, 0, floorMat, false);
  addStaticBox(22, 7, 0.6, 0, 3.5, -11);
  addStaticBox(22, 7, 0.6, 0, 3.5, 11);
  addStaticBox(0.6, 7, 22, -11, 3.5, 0);
  addStaticBox(0.6, 7, 22, 11, 3.5, 0);

  for (let i = -8; i <= 8; i += 4) {
    addStaticBox(22, 0.35, 0.45, 0, 7.0, i, wallMat, false);
  }

  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, 0.06, 0);
  group.add(waterMesh);

  const pillarPositions = [
    [-4.2, -4.2],
    [4.2, -4.2],
    [-4.2, 4.2],
    [4.2, 4.2]
  ];
  pillarPositions.forEach(([px, pz]) => {
    addStaticBox(0.85, 6.8, 0.85, px, 3.4, pz, wallMat, true);
  });

  addStaticBox(1.8, 0.55, 0.7, -3.5, 0.275, 6.5, wallMat, true);
  const noteMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.04, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0x332b18, emissiveIntensity: 0.3 })
  );
  noteMesh.position.set(-3.5, 0.58, 6.5);
  noteMesh.rotation.y = 0.25;
  noteMesh.userData.interact = {
    prompt: '[E / CLICK] Read Faded Note',
    onTrigger: () => {
      audioEngine?.playClick(540);
      callbacks?.onShowNote?.({
        title: 'HANDWRITTEN NOTE — TAPE 01',
        body: 'The water here never gets cold, and the afternoon light never moves. Align all three brass resonators toward the north doorway to wake the corridor beyond.'
      });
    }
  };
  group.add(noteMesh);
  interactables.push(noteMesh);

  const pedestals = [];
  const pedestalCoords = [
    { x: -7.2, z: -2.0, label: 'West Resonator' },
    { x: 0.0, z: -6.8, label: 'North Resonator' },
    { x: 7.2, z: -2.0, label: 'East Resonator' }
  ];

  let puzzleSolved = false;

  const doorFrame = addStaticBox(2.4, 3.4, 0.3, 0, 1.7, -10.65, wallMat, false);
  doorFrame.material = new THREE.MeshStandardMaterial({ color: 0x5c4d3c, roughness: 0.7 });

  const doorPanel = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 3.1, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0x8b7355,
      emissive: 0x000000,
      roughness: 0.5
    })
  );
  doorPanel.position.set(0, 1.55, -10.55);
  doorPanel.userData.interact = {
    prompt: '[E / CLICK] Sealed Door (0/3 Resonators)',
    onTrigger: () => {
      if (!puzzleSolved) {
        audioEngine?.playClick(240);
        callbacks?.onToast?.('The door latch is warm, but sealed. Three resonators remain untuned.');
      } else {
        audioEngine?.playChime();
        callbacks?.onLevelComplete?.('liminal_hall');
      }
    }
  };
  group.add(doorPanel);
  interactables.push(doorPanel);

  const checkPuzzleState = () => {
    const activeCount = pedestals.filter((p) => p.active).length;
    if (activeCount < 3) {
      doorPanel.userData.interact.prompt = `[E / CLICK] Sealed Door (${activeCount}/3 Resonators)`;
    } else if (!puzzleSolved) {
      puzzleSolved = true;
      doorPanel.userData.interact.prompt = '[E / CLICK] Enter Corridor (Zone 02)';
      doorPanel.material.emissive.setHex(0xffe4a0);
      doorPanel.material.emissiveIntensity = 0.35;
      audioEngine?.playChime();
      callbacks?.onToast?.('A distant chime echoes across the water. The north door is unsealed.');
    }
  };

  pedestalCoords.forEach((cfg) => {
    addStaticBox(0.9, 1.05, 0.9, cfg.x, 0.525, cfg.z, wallMat, true);

    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xc2b280,
      emissive: 0x332200,
      emissiveIntensity: 0.25,
      roughness: 0.25,
      metalness: 0.6
    });

    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), orbMat);
    orb.position.set(cfg.x, 1.48, cfg.z);

    const state = { active: false, mesh: orb };
    orb.userData.interact = {
      prompt: `[E / CLICK] Tune ${cfg.label}`, onTrigger: () => { state.active = !state.active; audioEngine?.playClick(state.active ? 760 : 420); orbMat.color.setHex(state.active ? 0x7be3ea : 0xc2b280); orbMat.emissive.setHex(state.active ? 0x39c5d6 : 0x332200); orbMat.emissiveIntensity = state.active ? 0.95 : 0.25; orb.userData.interact.prompt = state.active ? `[E / CLICK] ${cfg.label} (Tuned)`
          : `[E / CLICK] Tune ${cfg.label}`; checkPuzzleState(); } };  group.add(orb); interactables.push(orb); pedestals.push(state); });  return { spawn: { x: 0, z: 7.5, yaw: 0 }, colliders, interactables, update(elapsed) { waterMesh.position.y = 0.06 + Math.sin(elapsed * 1.4) * 0.012; pedestals.forEach((p, idx) => { p.mesh.rotation.y = elapsed * (p.active ? 1.8 : 0.45) + idx; p.mesh.position.y = 1.48 + Math.sin(elapsed * 2.1 + idx) * 0.06; }); }, dispose() { scene.remove(group); } }; } ```  #### `src/App.svelte` ```svelte <script> import { onMount, onDestroy } from 'svelte'; import * as THREE from 'three'; import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'; import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'; import { createVHSPass } from './lib/engine/VHSPass.js'; import { PlayerController } from './lib/engine/PlayerController.js'; import { AudioEngine } from './lib/engine/AudioEngine.js'; import { buildDreamscapeRoom } from './lib/levels/DreamscapeRoom.js';  let canvasEl; let isLocked = $state(false); let isZoomed = $state(false); let hoverPrompt = $state(''); let zoneTitle = $state('ZONE 01 // DREAMSCAPE ATRIUM'); let tapeClock = $state('00:00:00'); let activeNote = $state(null); let toastMessage = $state('');  let toastTimer = null; let audioEngine = new AudioEngine(); let controller = null; let currentLevel = null; let animFrameId = null;  function showToast(msg) { toastMessage = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastMessage = ''; }, 4200); }  function formatTapeTime(seconds) { const hrs = String(Math.floor(seconds / 3600)).padStart(2, '0'); const mins = String(Math.floor((seconds \% 3600) / 60)).padStart(2, '0'); const secs = String(Math.floor(seconds \% 60)).padStart(2, '0'); return `${hrs}:${mins}:${secs}`;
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

    currentLevel = buildDreamscapeRoom(scene, audioEngine, {
      onShowNote: (note) => {
        document.exitPointerLock();
        activeNote = note;
      },
      onToast: showToast,
      onLevelComplete: (nextZone) => {
        showToast(`TRANSITIONING TO ${nextZone.toUpperCase()}... (Zone 02 module ready to wire!)`);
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
      vhs.update(elapsed);

      composer.render();
    };
    animate();

    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      cancelAnimationFrame(animFrameId);
      currentLevel?.dispose?.();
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
