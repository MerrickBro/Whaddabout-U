import * as THREE from 'three';
import { SIZE } from './model';
import { createReflection, type Reflection } from './reflect';

// --== VARIABLES ==--
const FOV = 26;
const FIT_WIDTH = 2.55;

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  reflection: Reflection;
  render(): void;
}

// -= Create =-
export function createStage(canvas: HTMLCanvasElement, deviceFill: number): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const reflection = createReflection(renderer, scene);
  scene.environmentIntensity = 0.3;

  const key = new THREE.DirectionalLight('#ffffff', 1.1);
  key.position.set(3, 5, 6);
  scene.add(key, new THREE.AmbientLight('#ffffff', 0.15));

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  const spread = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2));

  // -= Resize =-
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const distance = Math.max(SIZE.h / deviceFill, FIT_WIDTH / deviceFill / camera.aspect) / spread;
    camera.position.set(0, 0, distance + SIZE.d / 2);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  // -= Render =-
  const render = () => {
    reflection.aim(camera);
    renderer.render(scene, camera);
  };

  return { scene, camera, reflection, render };
}
