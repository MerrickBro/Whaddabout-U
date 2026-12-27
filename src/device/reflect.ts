import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// --== TYPES ==--
export interface Reflection {
  applyTo(...materials: THREE.MeshPhysicalMaterial[]): void;
  show(frame: ArrayBuffer): void;
  clear(): void;
}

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
const MIRROR = /* glsl */ `
  if (monitorSize.x > 0.0) {
    vec3 point = cameraPosition + geometryPosition * mat3(viewMatrix);
    vec3 facing = normal * mat3(viewMatrix);
    vec3 ray = reflect(vec3(0.0, 0.0, -1.0), facing);
    float turned = 0.86 - ray.z;
    if (turned > 0.0) {
      vec2 hit = point.xy + ray.xy * (point.z + 1.6) / (turned + 0.5);
      vec2 screenUV = vec2(0.5, 0.5) + vec2(hit.x, -hit.y) / monitorSize;
      vec3 light = textureLod(monitorMap, screenUV, 5.0 * (1.0 - smoothstep(0.1, 0.8, turned))).rgb;
      float luminance = dot(light, vec3(0.2126, 0.7152, 0.0722));
      float grazing = pow(1.0 - saturate(facing.z), 2.0);
      float strength = mix(0.4, 0.62, grazing) * material.clearcoat / (1.0 + 1.6 * luminance);
      float amount = smoothstep(0.0, 0.4, turned);
      outgoingLight = mix(outgoingLight, outgoingLight * 0.35 + light * strength, amount);
    }
  }
`;

// -= Create =-
export function createReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Reflection {
  scene.environment = studio(renderer);
  const monitorMap = { value: null as THREE.DataTexture | null };
  const monitorSize = { value: new THREE.Vector2() };

  return {
    applyTo(...materials) {
      for (const material of materials) {
        material.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, { monitorMap, monitorSize });
          shader.fragmentShader = 'uniform sampler2D monitorMap;\nuniform vec2 monitorSize;\n' +
            shader.fragmentShader.replace('#include <opaque_fragment>', MIRROR + '\n#include <opaque_fragment>');
        };
      }
    },

    show(frame) {
      if (frame.byteLength < 4) return;
      const header = new DataView(frame);
      const w = header.getUint16(0, true);
      const h = header.getUint16(2, true);
      if (!w || !h || frame.byteLength !== 4 + w * h * 4) return;
      const pixels = new Uint8Array(frame, 4);
      let texture = monitorMap.value;
      if (!texture || texture.image.width !== w || texture.image.height !== h) {
        texture?.dispose();
        texture = new THREE.DataTexture(pixels, w, h);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        monitorMap.value = texture;
        monitorSize.value.set((6.2 * w) / h, 6.2);
      } else {
        texture.image.data = pixels;
      }
      texture.needsUpdate = true;
    },

    clear() {
      monitorSize.value.set(0, 0);
      monitorMap.value?.dispose();
      monitorMap.value = null;
    },
  };
}
