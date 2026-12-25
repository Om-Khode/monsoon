// Textures made from the numbers in bake.js.
import * as THREE from 'three';
import { HN } from './world.js';
import { CLOUD, JOBS } from './bake.js';

// Works on another core where the browser allows it, and here otherwise.
function bake(job, given) {
  return new Promise((done) => {
    const here = () => done(JOBS[job](given));
    try {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        done(e.data);
        w.terminate();
      };
      w.onerror = here;
      w.postMessage({ job, given });
    } catch {
      here();
    }
  });
}

export async function makeTextures(field, sun) {
  const [noise, cloud, land] = await Promise.all([bake('noise'), bake('cloud'), bake('land', { h: field.h, cell: field.cell, sun: { x: sun.x, y: sun.y, z: sun.z } })]);

  const uNoise = new THREE.DataTexture(noise, 512, 512);
  uNoise.wrapS = uNoise.wrapT = THREE.RepeatWrapping;
  uNoise.minFilter = THREE.LinearMipmapLinearFilter;
  uNoise.magFilter = THREE.LinearFilter;
  uNoise.generateMipmaps = true;

  const uVol = new THREE.Data3DTexture(cloud, CLOUD, CLOUD, CLOUD);
  uVol.format = THREE.RGFormat;
  uVol.wrapS = uVol.wrapT = uVol.wrapR = THREE.RepeatWrapping;
  uVol.minFilter = uVol.magFilter = THREE.LinearFilter;
  uVol.unpackAlignment = 1;

  const uLand = new THREE.DataTexture(land, HN, HN, THREE.RGBAFormat, THREE.HalfFloatType);
  uLand.minFilter = uLand.magFilter = THREE.LinearFilter;

  for (const t of [uNoise, uVol, uLand]) t.needsUpdate = true;
  return { uNoise, uVol, uLand };
}
