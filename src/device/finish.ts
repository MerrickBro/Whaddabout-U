import * as THREE from 'three';

// --== VARIABLES ==--
interface Look {
  color: string;
  roughness: number;
  metalness?: number;
  coat?: number;
  shine?: number;
}

const LOOKS = {
  shell: { color: '#08090a', roughness: 0.06, metalness: 0.2, coat: 1, shine: 5 },
  panel: { color: '#101214', roughness: 0.12, metalness: 0.3, coat: 1, shine: 5 },
  well: { color: '#08090a', roughness: 0.2, coat: 0.6, shine: 2 },
  knob: { color: '#33373c', roughness: 0.12, metalness: 0.8, coat: 1, shine: 3.6 },
  track: { color: '#030303', roughness: 0.85 },
} satisfies Record<string, Look>;

// -= Gloss =-
export function gloss(part: keyof typeof LOOKS): THREE.MeshPhysicalMaterial {
  const look: Look = LOOKS[part];
  return new THREE.MeshPhysicalMaterial({
    color: look.color,
    roughness: look.roughness,
    metalness: look.metalness ?? 0,
    clearcoat: look.coat ?? 0,
    clearcoatRoughness: 0.12,
    envMapIntensity: look.shine ?? 1,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}
