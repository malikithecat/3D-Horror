import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const VHSShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uDistortion: { value: 0.0025 },
    uNoise: { value: 0.065 },
    uScanline: { value: 0.12 },
    uTrackingPhase: { value: 0.0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uDistortion;
    uniform float uNoise;
    uniform float uScanline;
    uniform float uTrackingPhase;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;

      // Subtle CRT barrel warp
      vec2 centered = uv * 2.0 - 1.0;
      uv += centered * dot(centered, centered) * 0.018;

      // Intermittent horizontal VHS tracking bar
      float barPos = fract(uTrackingPhase);
      float barDist = abs(uv.y - barPos);
      float trackingMask = smoothstep(0.035, 0.0, barDist);
      uv.x += sin(uv.y * 120.0 + uTime * 35.0) * 0.008 * trackingMask;

      // Subtle micro-jitter
      uv.x += (rand(vec2(uTime * 0.1, floor(uv.y * 240.0))) - 0.5) * 0.0008;

      // Chromatic aberration stronger near screen edges
      float edgeDist = length(centered);
      float shift = uDistortion * (0.5 + edgeDist) + trackingMask * 0.006;

      float r = texture2D(tDiffuse, uv + vec2(shift, 0.0)).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - vec2(shift, 0.0)).b;
      vec3 col = vec3(r, g, b);

      // Static snow inside tracking bar
      float trackingStatic = rand(uv * vec2(320.0, 240.0) + uTime) * trackingMask * 0.25;
      col += trackingStatic;

      // Fine tape grain
      float grain = (rand(uv + fract(uTime)) - 0.5) * uNoise;
      col += grain;

      // Horizontal scanlines
      float scan = sin(uv.y * 480.0 * 3.14159) * uScanline;
      col -= scan * 0.5;

      // Soft camcorder vignette
      float vig = smoothstep(1.35, 0.45, edgeDist);
      col *= mix(0.65, 1.0, vig);

      // Out-of-bounds black border from barrel warp
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        col = vec3(0.0);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export function createVHSPass() {
  const pass = new ShaderPass(VHSShader);
  return {
    pass,
    update(elapsed) {
      pass.uniforms.uTime.value = elapsed;
      pass.uniforms.uTrackingPhase.value = elapsed * 0.07;
    }
  };
}
