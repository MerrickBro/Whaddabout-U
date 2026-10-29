import './style.css';
import { attachControls } from './device/controls';
import { buildDevice } from './device/model';
import { createStage } from './device/scene';
import { loadState } from './device/state';
import { createDrawer, DEVICE_FILL } from './drawer';

// --== VARIABLES ==--
const app = document.getElementById('app')!;
const tab = document.getElementById('tab') as HTMLButtonElement;
const canvas = document.getElementById('scene') as HTMLCanvasElement;

// -= Main =-
async function main(): Promise<void> {
  loadState();
  const stage = createStage(canvas, DEVICE_FILL);
  const device = buildDevice();
  stage.scene.add(device.root);

  const drawer = await createDrawer(app, tab);
  const controls = attachControls(canvas, stage.camera, device, () => drawer.open);

  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (drawer.visible) {
      controls.update(dt);
      device.update(dt);
      stage.render();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void main();
