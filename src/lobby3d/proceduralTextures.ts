import * as THREE from 'three';

export interface WebGLCapability {
  supported: boolean;
  isSoftwareGl: boolean;
}

let cachedCapability: WebGLCapability | null = null;

/**
 * Probes WebGL2/WebGL support once and detects software rasterizers (SwiftShader, llvmpipe, WARP)
 * strictly from the GPU renderer string (never User-Agent), releasing the probe context immediately.
 */
export function detectWebGLSupport(): WebGLCapability {
  if (cachedCapability) return cachedCapability;
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true };
  }

  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);

    if (!gl) {
      cachedCapability = { supported: false, isSoftwareGl: true };
      return cachedCapability;
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);

    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedCapability = { supported: true, isSoftwareGl };
    return cachedCapability;
  } catch {
    cachedCapability = { supported: false, isSoftwareGl: true };
    return cachedCapability;
  }
}

export interface ProceduralTextureBundle {
  woodMap: THREE.CanvasTexture;
  woodBumpMap: THREE.CanvasTexture;
  floorMap: THREE.CanvasTexture;
  floorBumpMap: THREE.CanvasTexture;
  cityMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  lightConeMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates all procedural noir textures on HTML5 2D canvases (zero external asset 404s)
 * with proper sRGB/Linear color spaces and anisotropic filtering for shallow tabletop angles.
 */
export function createParlorTextures(maxAnisotropy: number): ProceduralTextureBundle {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy || 1));

  // 1. Rich Circular Walnut Tabletop + Gold Inlay Ring
  const woodSize = 512;
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = woodSize;
  woodCanvas.height = woodSize;
  const wCtx = woodCanvas.getContext('2d')!;

  const cx = woodSize / 2;
  const cy = woodSize / 2;
  const grad = wCtx.createRadialGradient(cx, cy, 18, cx, cy, woodSize * 0.52);
  grad.addColorStop(0, '#3D2215');
  grad.addColorStop(0.55, '#2A170E');
  grad.addColorStop(0.88, '#1D0F09');
  grad.addColorStop(1, '#140A06');
  wCtx.fillStyle = grad;
  wCtx.fillRect(0, 0, woodSize, woodSize);

  // Subtle walnut grain streaks
  for (let i = 0; i < 160; i++) {
    const y = (i / 160) * woodSize;
    wCtx.strokeStyle = i % 3 === 0 ? 'rgba(84, 48, 28, 0.16)' : 'rgba(14, 6, 3, 0.22)';
    wCtx.lineWidth = 1.5 + (i % 4) * 0.6;
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    for (let x = 0; x <= woodSize; x += 32) {
      const wave = Math.sin(x * 0.018 + i * 0.35) * 3.5;
      wCtx.lineTo(x, y + wave);
    }
    wCtx.stroke();
  }

  // Champagne-gold syndicate inlay ring & subtle compass hairlines
  wCtx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
  wCtx.lineWidth = 3;
  wCtx.beginPath();
  wCtx.arc(cx, cy, woodSize * 0.425, 0, Math.PI * 2);
  wCtx.stroke();

  wCtx.strokeStyle = 'rgba(212, 175, 55, 0.24)';
  wCtx.lineWidth = 1.5;
  wCtx.beginPath();
  wCtx.arc(cx, cy, woodSize * 0.405, 0, Math.PI * 2);
  wCtx.stroke();

  wCtx.beginPath();
  wCtx.arc(cx, cy, woodSize * 0.15, 0, Math.PI * 2);
  wCtx.stroke();

  const woodMap = new THREE.CanvasTexture(woodCanvas);
  woodMap.colorSpace = THREE.SRGBColorSpace;
  woodMap.anisotropy = aniso;

  // Grayscale bump map for walnut grain relief (Linear / NoColorSpace)
  const woodBumpCanvas = document.createElement('canvas');
  woodBumpCanvas.width = 256;
  woodBumpCanvas.height = 256;
  const wbCtx = woodBumpCanvas.getContext('2d')!;
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const y = (i / 90) * 256;
    wbCtx.strokeStyle = i % 2 === 0 ? 'rgba(205,205,205,0.22)' : 'rgba(45,45,45,0.24)';
    wbCtx.lineWidth = 1.2;
    wbCtx.beginPath();
    wbCtx.moveTo(0, y);
    wbCtx.lineTo(256, y + Math.sin(i * 0.7) * 2.5);
    wbCtx.stroke();
  }
  const woodBumpMap = new THREE.CanvasTexture(woodBumpCanvas);
  woodBumpMap.anisotropy = aniso;

  // 2. Dark Noir Parquet Floor Planks
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d')!;
  fCtx.fillStyle = '#0D0B0C';
  fCtx.fillRect(0, 0, 512, 512);

  const plankH = 32;
  const plankW = 128;
  for (let row = 0; row < 512 / plankH; row++) {
    const offset = (row % 2) * (plankW / 2);
    for (let col = -1; col <= 512 / plankW; col++) {
      const x = col * plankW + offset;
      const y = row * plankH;
      const shade = 12 + ((row * 7 + col * 13) & 6);
      fCtx.fillStyle = `rgb(${shade + 4}, ${shade}, ${shade})`;
      fCtx.fillRect(x + 1, y + 1, plankW - 2, plankH - 2);
      fCtx.strokeStyle = 'rgba(0,0,0,0.65)';
      fCtx.lineWidth = 1;
      fCtx.strokeRect(x + 0.5, y + 0.5, plankW - 1, plankH - 1);
    }
  }

  const floorMap = new THREE.CanvasTexture(floorCanvas);
  floorMap.colorSpace = THREE.SRGBColorSpace;
  floorMap.wrapS = THREE.RepeatWrapping;
  floorMap.wrapT = THREE.RepeatWrapping;
  floorMap.repeat.set(5, 5);
  floorMap.anisotropy = aniso;

  const floorBumpCanvas = document.createElement('canvas');
  floorBumpCanvas.width = 256;
  floorBumpCanvas.height = 256;
  const fbCtx = floorBumpCanvas.getContext('2d')!;
  fbCtx.fillStyle = '#868686';
  fbCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    fbCtx.fillStyle = '#303030';
    fbCtx.fillRect(0, row * 16, 256, 1.5);
  }
  const floorBumpMap = new THREE.CanvasTexture(floorBumpCanvas);
  floorBumpMap.wrapS = THREE.RepeatWrapping;
  floorBumpMap.wrapT = THREE.RepeatWrapping;
  floorBumpMap.repeat.set(5, 5);

  // 3. Midnight Noir City Skyline Backdrop (visible through tall parlor windows)
  const cityCanvas = document.createElement('canvas');
  cityCanvas.width = 512;
  cityCanvas.height = 256;
  const cCtx = cityCanvas.getContext('2d')!;

  const skyGrad = cCtx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0, '#050711');
  skyGrad.addColorStop(0.55, '#0D1428');
  skyGrad.addColorStop(0.86, '#181C2E');
  skyGrad.addColorStop(1, '#20181D');
  cCtx.fillStyle = skyGrad;
  cCtx.fillRect(0, 0, 512, 256);

  // Distant moonlit haze glow
  const haze = cCtx.createRadialGradient(256, 190, 20, 256, 190, 240);
  haze.addColorStop(0, 'rgba(218, 166, 86, 0.24)');
  haze.addColorStop(0.5, 'rgba(92, 124, 178, 0.16)');
  haze.addColorStop(1, 'rgba(7, 10, 22, 0)');
  cCtx.fillStyle = haze;
  cCtx.fillRect(0, 0, 512, 256);

  // Deterministic noir skyscraper silhouettes & glowing window lights
  let seed = 42;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  let bx = 0;
  while (bx < 512) {
    const bw = 20 + Math.floor(nextRand() * 34);
    const bh = 68 + Math.floor(nextRand() * 125);
    const by = 256 - bh;
    cCtx.fillStyle = nextRand() > 0.45 ? '#090C15' : '#0E1220';
    cCtx.fillRect(bx, by, bw - 2, bh);

    // Art-deco spire on select towers
    if (bh > 150 && nextRand() > 0.5) {
      cCtx.fillRect(bx + Math.floor(bw * 0.42), by - 16, 3, 16);
    }

    // Warm amber & cool slate apartment window grids
    for (let wy = by + 8; wy < 246; wy += 9) {
      for (let wx = bx + 4; wx < bx + bw - 6; wx += 7) {
        const r = nextRand();
        if (r > 0.72) {
          cCtx.fillStyle =
            r > 0.88
              ? 'rgba(255, 210, 128, 0.92)'
              : r > 0.8
              ? 'rgba(232, 160, 82, 0.68)'
              : 'rgba(150, 186, 232, 0.52)';
          cCtx.fillRect(wx, wy, 3, 4);
        }
      }
    }
    bx += bw;
  }

  const cityMap = new THREE.CanvasTexture(cityCanvas);
  cityMap.colorSpace = THREE.SRGBColorSpace;

  // 4. Soft Radial Contact Shadow Texture (grounding tables & chairs cleanly)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext('2d')!;
  const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  sGrad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  sGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(shadowCanvas);

  // 5. Soft Volumetric Light Cone Gradient (eliminates hard geometric beam edges)
  const coneCanvas = document.createElement('canvas');
  coneCanvas.width = 64;
  coneCanvas.height = 256;
  const lcCtx = coneCanvas.getContext('2d')!;
  const lcGrad = lcCtx.createLinearGradient(0, 0, 0, 256);
  lcGrad.addColorStop(0, 'rgba(255, 206, 125, 0.55)');
  lcGrad.addColorStop(0.28, 'rgba(255, 196, 112, 0.22)');
  lcGrad.addColorStop(0.68, 'rgba(255, 184, 96, 0.06)');
  lcGrad.addColorStop(1, 'rgba(255, 184, 96, 0)');
  lcCtx.fillStyle = lcGrad;
  lcCtx.fillRect(0, 0, 64, 256);
  const lightConeMap = new THREE.CanvasTexture(coneCanvas);
  lightConeMap.colorSpace = THREE.SRGBColorSpace;

  return {
    woodMap,
    woodBumpMap,
    floorMap,
    floorBumpMap,
    cityMap,
    contactShadowMap,
    lightConeMap,
    dispose: () => {
      woodMap.dispose();
      woodBumpMap.dispose();
      floorMap.dispose();
      floorBumpMap.dispose();
      cityMap.dispose();
      contactShadowMap.dispose();
      lightConeMap.dispose();
    },
  };
}
