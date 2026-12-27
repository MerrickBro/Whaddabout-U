import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// --== TYPES ==--
export interface Reflection {
  readonly on: boolean;
  setStrength(strength: number): void;
  applyTo(device: THREE.Object3D, ...materials: THREE.MeshPhysicalMaterial[]): void;
  aim(camera: THREE.PerspectiveCamera): void;
  show(frame: ArrayBuffer): void;
  clear(): void;
}

// --== VARIABLES ==--
const HEADER = 20;
const SCREEN_GAP = 0.05;
const HULL = { x: 1.32, y: 1.95, z: 0.62 };
const MARGIN = 0.006;
const PAST_EDGE = 0.45;
const CAPTURE_LAG_MS = 450;

// -= Studio =-
function studio(renderer: THREE.WebGLRenderer): THREE.Texture {
  const w = 64;
  const h = 36;
  const pixels = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = y / (h - 1);
      const across = x / (w - 1) + v * 0.35 - 0.86;
      const band = (at: number, width: number) => Math.exp(-(((across - at) / width) ** 2));
      const level = 40 + 190 * band(0, 0.07) + 110 * band(0.17, 0.025) + 40 * (1 - v);
      const i = ((h - 1 - y) * w + x) * 4;
      pixels.fill(24 + (level / 255) * 201, i, i + 3);
    }
  }
  const texture = new THREE.DataTexture(pixels, w, h);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.repeat.set(30 / 2.5, 16 / 2.5);
  texture.offset.set(0.5 - (15 - 2.75) / 2.5, 0.5 - (8 + 2.7) / 2.5);
  texture.needsUpdate = true;

  const room = new RoomEnvironment();
  const light = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 16),
    new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color().setScalar(6), side: THREE.DoubleSide, toneMapped: false }),
  );
  light.position.z = 2.1;
  room.add(light);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0);
  pmrem.dispose();
  room.dispose();
  texture.dispose();
  return target.texture;
}

// -= Mirror =-
const UNIFORMS = /* glsl */ `
  uniform sampler2D monitorMap;
  uniform mat4 monitorMatrix;
  uniform vec4 monitorHole;
  uniform float monitorOn;
  uniform float mirrorAmount;
  uniform float monitorZ;

  vec4 beside(vec2 uv, float gap, float lod) {
    vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
    float weight = inside.x * inside.y / (gap * gap + 1e-6);
    return vec4(textureLod(monitorMap, uv, lod).rgb, 1.0) * weight;
  }

  vec3 behindDevice(vec2 uv) {
    vec4 gap = vec4(uv - monitorHole.xy, monitorHole.zw - uv);
    float lod = 1.0 + 24.0 * min(min(gap.x, gap.z), min(gap.y, gap.w));
    vec4 sum = beside(vec2(uv.x - 2.0 * gap.x, uv.y), gap.x, lod) + beside(vec2(uv.x + 2.0 * gap.z, uv.y), gap.z, lod)
      + beside(vec2(uv.x, uv.y - 2.0 * gap.y), gap.y, lod) + beside(vec2(uv.x, uv.y + 2.0 * gap.w), gap.w, lod);
    return sum.rgb / max(sum.a, 1e-4);
  }
`;

const MIRROR = /* glsl */ `
  {
    vec3 point = cameraPosition + geometryPosition * mat3(viewMatrix);
    vec3 ray = reflect(-geometryViewDir, normal) * mat3(viewMatrix);
    float reach = max(point.z - monitorZ, 0.0) / max(-ray.z, 1e-3);
    vec4 seen = monitorMatrix * vec4(point + ray * reach, 1.0);
    vec2 uv = seen.xy / seen.w;
    vec2 across = dFdx(uv) * 0.7;
    vec2 down = dFdy(uv) * 0.7;
    float past = length(max(max(-uv, uv - 1.0), 0.0));
    uv = 1.0 - abs(1.0 - mod(uv, 2.0));
    float amount = monitorOn * mirrorAmount * smoothstep(0.0, 0.02, -ray.z) * (1.0 - smoothstep(0.0, ${PAST_EDGE.toFixed(2)}, past));
    if (amount > 0.0) {
      bool covered = all(greaterThan(uv, monitorHole.xy)) && all(lessThan(uv, monitorHole.zw));
      vec3 light = covered ? behindDevice(uv) : textureGrad(monitorMap, uv, across, down).rgb;
      light *= 0.92 / (1.0 + 0.95 * dot(light, vec3(0.2126, 0.7152, 0.0722)));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.25 + light, amount);
    }
  }
`;

// -= Create =-
export function createReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Reflection {
  scene.environment = studio(renderer);
  const canvas = renderer.domElement;
  const uniforms = {
    monitorMap: { value: null as THREE.DataTexture | null },
    monitorMatrix: { value: new THREE.Matrix4() },
    monitorHole: { value: new THREE.Vector4() },
    monitorOn: { value: 0 },
    monitorZ: { value: 0 },
  };
  const page = { x: 0, y: 0, w: 1, h: 1 };
  const toScreen = new THREE.Matrix4();
  const corner = new THREE.Vector4();
  let root: THREE.Object3D | null = null;
  let strength = 1;
  let boxes: { at: number; box: [number, number, number, number] }[] = [];

  // -= Device Outline =-
  function outline(at: number): void {
    const box: [number, number, number, number] = [1, 1, 0, 0];
    let back = 0;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? HULL.x : -HULL.x, i & 2 ? HULL.y : -HULL.y, i & 4 ? HULL.z : -HULL.z, 1);
      corner.applyMatrix4(root!.matrixWorld);
      back = Math.min(back, corner.z);
      corner.applyMatrix4(uniforms.monitorMatrix.value);
      const x = corner.x / corner.w;
      const y = corner.y / corner.w;
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
    uniforms.monitorZ.value = back - SCREEN_GAP;
    boxes = boxes.filter((b) => at - b.at < CAPTURE_LAG_MS);
    boxes.push({ at, box });
  }

  return {
    get on() {
      return uniforms.monitorOn.value > 0;
    },

    setStrength(next) {
      strength = next;
      if (uniforms.monitorOn.value) uniforms.monitorOn.value = strength;
    },

    applyTo(device, ...materials) {
      root = device;
      for (const material of materials) {
        material.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, uniforms, { mirrorAmount: material.userData.mirror });
          shader.fragmentShader =
            UNIFORMS + shader.fragmentShader.replace('#include <tonemapping_fragment>', '#include <tonemapping_fragment>\n' + MIRROR);
        };
      }
    },

    aim(camera) {
      if (!root || !uniforms.monitorOn.value) return;
      const rect = canvas.getBoundingClientRect();
      const kx = page.w / window.innerWidth;
      const ky = page.h / window.innerHeight;
      const halfW = (rect.width / 2) * kx;
      const halfH = (rect.height / 2) * ky;
      toScreen.set(
        halfW, 0, 0, page.x + rect.left * kx + halfW,
        0, -halfH, 0, page.y + rect.top * ky + halfH,
        0, 0, 1, 0,
        0, 0, 0, 1,
      );
      camera.updateMatrixWorld();
      root.updateMatrixWorld();
      uniforms.monitorMatrix.value.copy(toScreen).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      outline(performance.now());
    },

    show(frame) {
      if (frame.byteLength < HEADER) return;
      const header = new DataView(frame);
      const w = header.getUint16(0, true);
      const h = header.getUint16(2, true);
      if (!w || !h || frame.byteLength !== HEADER + w * h * 4) return;
      [page.x, page.y, page.w, page.h] = [4, 8, 12, 16].map((at) => header.getFloat32(at, true));
      const pixels = new Uint8Array(frame, HEADER);
      let texture = uniforms.monitorMap.value;
      if (!texture || texture.image.width !== w || texture.image.height !== h) {
        texture?.dispose();
        texture = new THREE.DataTexture(pixels, w, h);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.anisotropy = 8;
        uniforms.monitorMap.value = texture;
      } else {
        texture.image.data = pixels;
      }
      texture.needsUpdate = true;
      uniforms.monitorOn.value = strength;
      if (boxes.length)
        uniforms.monitorHole.value.set(
          Math.min(...boxes.map((b) => b.box[0])) - MARGIN,
          Math.min(...boxes.map((b) => b.box[1])) - MARGIN,
          Math.max(...boxes.map((b) => b.box[2])) + MARGIN,
          Math.max(...boxes.map((b) => b.box[3])) + MARGIN,
        );
    },

    clear() {
      uniforms.monitorOn.value = 0;
      uniforms.monitorMap.value?.dispose();
      uniforms.monitorMap.value = null;
      boxes = [];
    },
  };
}
