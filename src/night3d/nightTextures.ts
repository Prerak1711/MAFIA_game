import * as THREE from 'three';

export interface NightSceneTextures {
  cobbleColorMap: THREE.CanvasTexture;
  cobbleRoughnessMap: THREE.CanvasTexture;
  cobbleBumpMap: THREE.CanvasTexture;
  facadeWindowMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  moonHaloMap: THREE.CanvasTexture;
  dispose: () => void;
}

function createCobblestoneTextures(maxAnisotropy: number): {
  color: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Dark mortar base
  cCtx.fillStyle = '#090C12';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#B8B8B8'; // moderately rough mortar
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 12;
  const rowH = size / rows;
  const colW = size / cols;

  // Deterministic pseudo-random helper so cobblestone pattern is identical across frames
  let seed = 4271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * (colW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * colW + offset + 2;
      const y = row * rowH + 2;
      const w = colW - 4;
      const h = rowH - 4;

      const shade = 20 + Math.floor(rand() * 20);
      const blueTint = 6 + Math.floor(rand() * 10);
      cCtx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + blueTint + 8})`;
      cCtx.beginPath();
      cCtx.roundRect(x, y, w, h, 4);
      cCtx.fill();

      // Roughness per stone: wet stones lower roughness (~90..150)
      const rVal = 85 + Math.floor(rand() * 75);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.beginPath();
      rCtx.roundRect(x, y, w, h, 4);
      rCtx.fill();

      // Bump height
      const bVal = 155 + Math.floor(rand() * 75);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.beginPath();
      bCtx.roundRect(x + 1, y + 1, w - 2, h - 2, 4);
      bCtx.fill();
    }
  }

  // Paint rain-slicked reflective puddles into roughnessMap (dark = glossy wet mirror)
  for (let i = 0; i < 6; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 55 + rand() * 80;
    const grad = rCtx.createRadialGradient(px, py, pr * 0.15, px, py, pr);
    grad.addColorStop(0, 'rgba(22, 22, 22, 0.92)');
    grad.addColorStop(0.65, 'rgba(42, 42, 42, 0.55)');
    grad.addColorStop(1, 'rgba(120, 120, 120, 0)');
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.arc(px, py, pr, 0, Math.PI * 2);
    rCtx.fill();
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 9);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    color: configure(colorCanvas, true),
    roughness: configure(roughCanvas, false),
    bump: configure(bumpCanvas, false),
  };
}

function createFacadeWindowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 256;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Deep slate noir limestone facade
  ctx.fillStyle = '#0A0D16';
  ctx.fillRect(0, 0, width, height);

  // Subtle vertical art-deco pilasters
  ctx.fillStyle = '#111624';
  for (let x = 0; x < width; x += 32) {
    ctx.fillRect(x, 0, 5, height);
  }

  let seed = 9183;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const cols = 8;
  const rows = 20;
  const cellW = width / cols;
  const cellH = height / rows;

  for (let r = 1; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const litRoll = rand();
      const wx = c * cellW + 8;
      const wy = r * cellH + 6;
      const ww = cellW - 14;
      const wh = cellH - 12;

      if (litRoll < 0.22) {
        // Warm noir apartment glow
        const warm = litRoll < 0.16;
        ctx.fillStyle = warm ? '#D9A75A' : '#6F92B8';
        ctx.fillRect(wx, wy, ww, wh);
      } else {
        // Unlit dark window pane
        ctx.fillStyle = '#060810';
        ctx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.38)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createMoonHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(226, 238, 255, 0.92)');
  grad.addColorStop(0.22, 'rgba(186, 214, 248, 0.42)');
  grad.addColorStop(0.58, 'rgba(84, 118, 168, 0.14)');
  grad.addColorStop(1, 'rgba(16, 24, 44, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp billboard nameplate texture for a 3D plaza suspect silhouette.
 */
export function createSuspectNameplateTexture(params: {
  username: string;
  tag: string | null;
  accentHex: string;
  highlighted: boolean;
  locked: boolean;
  dimmed: boolean;
}): THREE.CanvasTexture {
  const width = 320;
  const height = 84;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  const bgAlpha = params.locked ? 0.94 : params.highlighted ? 0.9 : params.dimmed ? 0.52 : 0.74;
  ctx.fillStyle = `rgba(11, 14, 22, ${bgAlpha})`;
  ctx.beginPath();
  ctx.roundRect(10, 12, width - 20, height - 24, 14);
  ctx.fill();

  ctx.lineWidth = params.locked || params.highlighted ? 3 : 1.5;
  ctx.strokeStyle =
    params.locked || params.highlighted
      ? params.accentHex
      : params.dimmed
        ? 'rgba(148, 163, 184, 0.25)'
        : 'rgba(212, 175, 55, 0.35)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const trimmed =
    params.username.length > 15 ? `${params.username.slice(0, 14)}…` : params.username;

  ctx.fillStyle = params.dimmed ? '#94A3B8' : '#F3F4F6';
  ctx.font = '600 24px Inter, system-ui, sans-serif';
  ctx.fillText(trimmed, width / 2, params.tag ? 33 : height / 2);

  if (params.tag) {
    ctx.fillStyle = params.locked ? params.accentHex : '#E5C675';
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    ctx.fillText(params.tag.toUpperCase(), width / 2, 57);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createNightSceneTextures(maxAnisotropy: number): NightSceneTextures {
  const cobble = createCobblestoneTextures(maxAnisotropy);
  const facadeWindowMap = createFacadeWindowTexture(maxAnisotropy);
  const contactShadowMap = createContactShadowTexture();
  const moonHaloMap = createMoonHaloTexture();

  return {
    cobbleColorMap: cobble.color,
    cobbleRoughnessMap: cobble.roughness,
    cobbleBumpMap: cobble.bump,
    facadeWindowMap,
    contactShadowMap,
    moonHaloMap,
    dispose: () => {
      cobble.color.dispose();
      cobble.roughness.dispose();
      cobble.bump.dispose();
      facadeWindowMap.dispose();
      contactShadowMap.dispose();
      moonHaloMap.dispose();
    },
  };
}
