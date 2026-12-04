import * as THREE from 'three';

export function buildSkateboardIntro(scene, camera, audioEngine, callbacks = {}) {
  const group = new THREE.Group();
  scene.add(group);

  scene.background = new THREE.Color(0x9cb4c9);
  scene.fog = new THREE.FogExp2(0x9cb4c9, 0.011);

  const hemi = new THREE.HemisphereLight(0xfff6e5, 0x4f5d4e, 1.25);
  group.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe7c2, 1.35);
  sun.position.set(22, 36, 18);
  group.add(sun);

  // Clean residential asphalt street & concrete sidewalk (lightweight single planes/boxes)
  const streetMat = new THREE.MeshStandardMaterial({ color: 0x32353b, roughness: 0.9 });
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc2c0b8, roughness: 0.85 });
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x567349, roughness: 0.95 });

  const road = new THREE.Mesh(new THREE.PlaneGeometry(16, 180), streetMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(4, 0, -60);
  group.add(road);

  // Raised sidewalk along x = -4 (curb edge at x = -1.2)
  const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.22, 180), sidewalkMat);
  sidewalk.position.set(-4.0, 0.11, -60);
  group.add(sidewalk);

  // Residential front lawns on both sides
  const leftLawn = new THREE.Mesh(new THREE.PlaneGeometry(36, 180), lawnMat);
  leftLawn.rotation.x = -Math.PI / 2;
  leftLawn.position.set(-24.8, 0.12, -60);
  group.add(leftLawn);

  const rightLawn = new THREE.Mesh(new THREE.PlaneGeometry(36, 180), lawnMat);
  rightLawn.rotation.x = -Math.PI / 2;
  rightLawn.position.set(30, 0.02, -60);
  group.add(rightLawn);

  // Instanced simple residential houses (low draw calls for high FPS)
  const houseBodyGeo = new THREE.BoxGeometry(8.5, 5.2, 9.5);
  const houseBodyMat = new THREE.MeshStandardMaterial({ color: 0xd8d1c5, roughness: 0.8 });
  const roofGeo = new THREE.ConeGeometry(6.8, 2.8, 4);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4d3c34, roughness: 0.85 });

  const houseCount = 12;
  const houses = new THREE.InstancedMesh(houseBodyGeo, houseBodyMat, houseCount);
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, houseCount);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < houseCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const hx = side === -1 ? -14.5 : 19.5;
    const hz = 10 - Math.floor(i / 2) * 24;

    dummy.position.set(hx, 2.6, hz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    houses.setMatrixAt(i, dummy.matrix);

    dummy.position.set(hx, 6.6, hz);
    dummy.rotation.set(0, Math.PI / 4, 0);
    dummy.updateMatrix();
    roofs.setMatrixAt(i, dummy.matrix);
  }
  houses.instanceMatrix.needsUpdate = true;
  roofs.instanceMatrix.needsUpdate = true;
  group.add(houses);
  group.add(roofs);

  // Distant city skyline silhouettes on the horizon (only 8 simple boxes)
  const cityMat = new THREE.MeshBasicMaterial({ color: 0x6f8599 });
  for (let b = 0; b < 8; b++) {
    const bw = 6 + (b % 3) * 3;
    const bh = 16 + ((b * 7) % 18);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 6), cityMat);
    tower.position.set(-28 + b * 9, bh / 2 - 1, -135 - (b % 2) * 8);
    group.add(tower);
  }

  // Skateboard deck nose attached lightly in view during ride
  const boardDeck = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.04, 0.95),
    new THREE.MeshStandardMaterial({ color: 0x242220, roughness: 0.7 })
  );
  boardDeck.position.set(0, -1.15, -0.75);
  camera.add(boardDeck);

  // Start riding down the sidewalk
  camera.rotation.order = 'YXZ';
  camera.position.set(-2.4, 1.72, 16);
  camera.rotation.set(-0.08, 0, 0);

  let elapsedIntro = 0;
  let jumped = false;
  let fell = false;
  let clipped = false;
  let nextCarSound = 1.1;
  let nextSmackSound = 0;
  let completed = false;

  audioEngine?.setCityAmbience?.(1.0);
  audioEngine?.setSkateRoll?.(true, 1.0);

  return {
    update(dt) {
      if (completed) return;
      elapsedIntro += dt;

      // Distant passing car sounds
      nextCarSound -= dt;
      if (nextCarSound <= 0) {
        audioEngine?.playDistantCarPass?.();
        nextCarSound = 3.2 + Math.random() * 2.5;
      }

      // Phase 1: Riding down residential sidewalk toward curb (0.0s - 3.6s)
      if (elapsedIntro < 3.6) {
        const speed = 7.4;
        camera.position.z -= speed * dt;
        // Angle slightly toward the curb edge (x = -1.2)
        camera.position.x = -2.4 + (elapsedIntro / 3.6) * 0.95;
        camera.position.y = 1.72 + Math.sin(elapsedIntro * 14) * 0.015;
        camera.rotation.z = Math.sin(elapsedIntro * 2.6) * 0.035;
        camera.rotation.y = -0.14;
        camera.rotation.x = -0.1;
        boardDeck.rotation.z = camera.rotation.z * 1.4;
        return;
      }

      // Phase 2: Jump / ollie off the curb into the street (3.6s - 4.65s)
      if (elapsedIntro < 4.65) {
        if (!jumped) {
          jumped = true;
          audioEngine?.setSkateRoll?.(false);
          audioEngine?.playSkateJump?.();
        }
        const t = (elapsedIntro - 3.6) / 1.05; // 0 -> 1
        camera.position.z -= 7.2 * dt;
        camera.position.x = -1.45 + t * 2.3;
        // Parabolic jump arc off the 0.22m curb
        camera.position.y = 1.72 + Math.sin(t * Math.PI) * 0.65 - t * 0.22;
        camera.rotation.x = -0.05 + Math.sin(t * Math.PI) * 0.14;
        camera.rotation.z = -0.08 * Math.sin(t * Math.PI);
        boardDeck.position.y = -1.05 + Math.sin(t * Math.PI) * 0.12;
        boardDeck.rotation.x = 0.22 * Math.sin(t * Math.PI);
        return;
      }

      // Phase 3: Wipeout fall onto asphalt (4.65s - 6.0s)
      if (elapsedIntro < 6.0) {
        if (!fell) {
          fell = true;
          boardDeck.visible = false;
          audioEngine?.playCameraSmack?.(1.0);
          callbacks?.onKnockStatic?.(true);
          nextSmackSound = 0.28;
        }
        const t = (elapsedIntro - 4.65) / 1.35;
        camera.position.z -= (4.5 * (1 - t)) * dt;
        camera.position.x += 1.4 * (1 - t) * dt;
        camera.position.y = Math.max(0.22, 1.5 * (1 - t * t));
        camera.rotation.x = -0.25 - t * 0.65;
        camera.rotation.z = t * 1.15;
        camera.rotation.y = -0.14 + t * 0.55;

        nextSmackSound -= dt;
        if (nextSmackSound <= 0) {
          audioEngine?.playCameraSmack?.(0.75);
          nextSmackSound = 0.34;
        }
        return;
      }

      // Phase 4: Clip through the street floor into darkness while camcorder smacks around (6.0s - 8.4s)
      if (elapsedIntro < 8.4) {
        if (!clipped) {
          clipped = true;
          scene.background = new THREE.Color(0x050506);
          scene.fog = new THREE.FogExp2(0x050506, 0.18);
          audioEngine?.setCityAmbience?.(0.15);
          audioEngine?.playCameraSmack?.(1.1);
          nextSmackSound = 0.22;
        }
        // Drop right through y = 0 asphalt floor
        camera.position.y -= 5.8 * dt;
        camera.rotation.x += (Math.random() - 0.5) * 0.55;
        camera.rotation.y += (Math.random() - 0.5) * 0.65;
        camera.rotation.z += (Math.random() - 0.5) * 0.75;

        nextSmackSound -= dt;
        if (nextSmackSound <= 0) {
          audioEngine?.playCameraSmack?.(0.95);
          nextSmackSound = 0.2 + Math.random() * 0.18;
        }
        return;
      }

      // Finish intro and hand off to Yellowrooms maze (camera lifted off the carpet)
      completed = true;
      audioEngine?.setCityAmbience?.(0);
      audioEngine?.setSkateRoll?.(false);
      callbacks?.onIntroComplete?.();
    },
    dispose() {
      audioEngine?.setCityAmbience?.(0);
      audioEngine?.setSkateRoll?.(false);
      camera.remove(boardDeck);
      group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      scene.remove(group);
    }
  };
}
