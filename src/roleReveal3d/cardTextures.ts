import * as THREE from 'three';
import type { RoleRevealTheme } from './roleRevealThemes';

export interface RoleCardTextureBundle {
  backMap: THREE.CanvasTexture;
  backBumpMap: THREE.CanvasTexture;
  frontMap: THREE.CanvasTexture;
  frontBumpMap: THREE.CanvasTexture;
  haloMap: THREE.CanvasTexture;
  dispose: () => void;
}

function drawArtDecoCorners(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  inset: number,
  size: number,
  strokeStyle: string,
  lineWidth: number
): void {
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;

  const corners: Array<[number, number, number, number]> = [
    [inset, inset, 1, 1],
    [w - inset, inset, -1, 1],
    [inset, h - inset, 1, -1],
    [w - inset, h - inset, -1, -1],
  ];

  for (const [x, y, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x, y + sy * size);
    ctx.lineTo(x, y);
    ctx.lineTo(x + sx * size, y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + sx * 12, y + sy * (size * 0.65));
    ctx.lineTo(x + sx * 12, y + sy * 12);
    ctx.lineTo(x + sx * (size * 0.65), y + sy * 12);
    ctx.stroke();
  }
}

function drawGuillocheRosette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  petals: number,
  strokeStyle: string,
  lineWidth: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  for (let i = 0; i < petals; i++) {
    ctx.save();
    ctx.rotate((i / petals) * Math.PI * 2);
    ctx.beginPath();
    ctx.ellipse(0, radius * 0.34, radius * 0.22, radius * 0.56, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Generates high-DPI procedural sRGB albedo and linear emboss bump textures for
 * the sealed back and role-specific embossed front face of the 3D Role Card.
 */
export function createRoleCardTextures(
  theme: RoleRevealTheme,
  maxAnisotropy: number
): RoleCardTextureBundle {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy || 1));
  const W = 512;
  const H = 768;
  const cx = W / 2;
  const cy = H / 2;

  // -------------------------------------------------------------------------
  // 1. SEALED BACK ALBEDO (Obsidian Linen + Champagne Gold Syndicate Filigree)
  // -------------------------------------------------------------------------
  const backCanvas = document.createElement('canvas');
  backCanvas.width = W;
  backCanvas.height = H;
  const bCtx = backCanvas.getContext('2d')!;

  const backGrad = bCtx.createRadialGradient(cx, cy, 40, cx, cy, H * 0.6);
  backGrad.addColorStop(0, '#1B1A22');
  backGrad.addColorStop(0.55, '#111117');
  backGrad.addColorStop(1, '#09090D');
  bCtx.fillStyle = backGrad;
  bCtx.fillRect(0, 0, W, H);

  // Subtle crosshatch linen grain
  bCtx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  bCtx.lineWidth = 1;
  for (let y = 0; y < H; y += 6) {
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(W, y);
    bCtx.stroke();
  }
  for (let x = 0; x < W; x += 6) {
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, H);
    bCtx.stroke();
  }

  // Geometric syndicate diamond lattice
  bCtx.strokeStyle = 'rgba(212, 175, 55, 0.12)';
  bCtx.lineWidth = 1.25;
  for (let y = 64; y <= H - 64; y += 48) {
    for (let x = 64; x <= W - 64; x += 48) {
      bCtx.beginPath();
      bCtx.moveTo(x, y - 14);
      bCtx.lineTo(x + 14, y);
      bCtx.lineTo(x, y + 14);
      bCtx.lineTo(x - 14, y);
      bCtx.closePath();
      bCtx.stroke();
    }
  }

  // Double gold borders & art-deco corners
  bCtx.strokeStyle = 'rgba(212, 175, 55, 0.78)';
  bCtx.lineWidth = 4;
  bCtx.strokeRect(26, 26, W - 52, H - 52);

  bCtx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
  bCtx.lineWidth = 1.5;
  bCtx.strokeRect(40, 40, W - 80, H - 80);

  drawArtDecoCorners(bCtx, W, H, 52, 46, 'rgba(241, 217, 140, 0.72)', 2.5);
  drawGuillocheRosette(bCtx, cx, cy, 138, 12, 'rgba(212, 175, 55, 0.28)', 1.5);

  // Medallion ring framing the 3D wax seal
  bCtx.strokeStyle = 'rgba(212, 175, 55, 0.85)';
  bCtx.lineWidth = 3;
  bCtx.beginPath();
  bCtx.arc(cx, cy, 98, 0, Math.PI * 2);
  bCtx.stroke();

  bCtx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
  bCtx.lineWidth = 1.5;
  bCtx.beginPath();
  bCtx.arc(cx, cy, 114, 0, Math.PI * 2);
  bCtx.stroke();

  // Top & bottom subtle engraved filigree bars
  bCtx.fillStyle = 'rgba(212, 175, 55, 0.55)';
  bCtx.fillRect(cx - 88, 92, 176, 2);
  bCtx.fillRect(cx - 88, H - 94, 176, 2);

  const backMap = new THREE.CanvasTexture(backCanvas);
  backMap.colorSpace = THREE.SRGBColorSpace;
  backMap.anisotropy = aniso;

  // -------------------------------------------------------------------------
  // 2. SEALED BACK EMBOSS BUMP MAP (Linear)
  // -------------------------------------------------------------------------
  const backBumpCanvas = document.createElement('canvas');
  backBumpCanvas.width = W;
  backBumpCanvas.height = H;
  const bbCtx = backBumpCanvas.getContext('2d')!;
  bbCtx.fillStyle = '#707070';
  bbCtx.fillRect(0, 0, W, H);

  bbCtx.strokeStyle = '#FFFFFF';
  bbCtx.lineWidth = 5;
  bbCtx.strokeRect(26, 26, W - 52, H - 52);
  drawArtDecoCorners(bbCtx, W, H, 52, 46, '#E8E8E8', 3);
  drawGuillocheRosette(bbCtx, cx, cy, 138, 12, '#B5B5B5', 2);
  bbCtx.strokeStyle = '#FFFFFF';
  bbCtx.lineWidth = 4;
  bbCtx.beginPath();
  bbCtx.arc(cx, cy, 98, 0, Math.PI * 2);
  bbCtx.stroke();

  const backBumpMap = new THREE.CanvasTexture(backBumpCanvas);
  backBumpMap.anisotropy = aniso;

  // -------------------------------------------------------------------------
  // 3. EMBOSSED FRONT FACE ALBEDO (Role-Themed Enamel + Filigree + Pedestal Halo)
  // -------------------------------------------------------------------------
  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = W;
  frontCanvas.height = H;
  const fCtx = frontCanvas.getContext('2d')!;

  const faceGrad = fCtx.createRadialGradient(cx, cy - 16, 22, cx, cy, H * 0.62);
  faceGrad.addColorStop(0, theme.faceCenterColor);
  faceGrad.addColorStop(0.6, '#0E0E14');
  faceGrad.addColorStop(1, '#07070B');
  fCtx.fillStyle = faceGrad;
  fCtx.fillRect(0, 0, W, H);

  // Subtle luminous aura behind where the floating 3D emblem hovers
  const emblemGlow = fCtx.createRadialGradient(cx, cy - 12, 16, cx, cy - 12, 195);
  emblemGlow.addColorStop(0, `${theme.accentColor}4A`);
  emblemGlow.addColorStop(0.55, `${theme.frameColor}1C`);
  emblemGlow.addColorStop(1, 'rgba(0,0,0,0)');
  fCtx.fillStyle = emblemGlow;
  fCtx.fillRect(0, 0, W, H);

  // Fine sunburst engraving rays radiating behind emblem
  fCtx.save();
  fCtx.translate(cx, cy - 12);
  fCtx.strokeStyle = `${theme.frameColor}26`;
  fCtx.lineWidth = 1.4;
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    fCtx.beginPath();
    fCtx.moveTo(Math.cos(angle) * 58, Math.sin(angle) * 58);
    fCtx.lineTo(Math.cos(angle) * 188, Math.sin(angle) * 188);
    fCtx.stroke();
  }
  fCtx.restore();

  // Concentric engraved crest rings framing the floating 3D emblem
  fCtx.strokeStyle = `${theme.frameColor}B0`;
  fCtx.lineWidth = 3;
  fCtx.beginPath();
  fCtx.arc(cx, cy - 12, 146, 0, Math.PI * 2);
  fCtx.stroke();

  fCtx.strokeStyle = `${theme.accentColor}55`;
  fCtx.lineWidth = 1.5;
  fCtx.setLineDash([8, 8]);
  fCtx.beginPath();
  fCtx.arc(cx, cy - 12, 162, 0, Math.PI * 2);
  fCtx.stroke();
  fCtx.setLineDash([]);

  // Art-deco double metallic border & corner filigree
  fCtx.strokeStyle = theme.frameColor;
  fCtx.lineWidth = 5;
  fCtx.strokeRect(24, 24, W - 48, H - 48);

  fCtx.strokeStyle = `${theme.frameColor}66`;
  fCtx.lineWidth = 1.75;
  fCtx.strokeRect(38, 38, W - 76, H - 76);

  drawArtDecoCorners(fCtx, W, H, 50, 50, theme.frameColor, 2.8);

  // Decorative top & bottom chevron finials
  const drawChevronOrnament = (oy: number) => {
    fCtx.strokeStyle = `${theme.frameColor}C0`;
    fCtx.lineWidth = 2.2;
    fCtx.beginPath();
    fCtx.moveTo(cx - 110, oy);
    fCtx.lineTo(cx - 20, oy);
    fCtx.lineTo(cx, oy - 10);
    fCtx.lineTo(cx + 20, oy);
    fCtx.lineTo(cx + 110, oy);
    fCtx.stroke();

    fCtx.fillStyle = theme.accentColor;
    fCtx.beginPath();
    fCtx.arc(cx, oy + 2, 4.5, 0, Math.PI * 2);
    fCtx.fill();
  };
  drawChevronOrnament(102);
  drawChevronOrnament(H - 102);

  // Godfather royal double accent pinstripe
  if (theme.id === 'godfather') {
    fCtx.strokeStyle = 'rgba(200, 16, 46, 0.72)';
    fCtx.lineWidth = 2.2;
    fCtx.strokeRect(31, 31, W - 62, H - 62);
  }

  const frontMap = new THREE.CanvasTexture(frontCanvas);
  frontMap.colorSpace = THREE.SRGBColorSpace;
  frontMap.anisotropy = aniso;

  // -------------------------------------------------------------------------
  // 4. EMBOSSED FRONT BUMP MAP (Linear Relief)
  // -------------------------------------------------------------------------
  const frontBumpCanvas = document.createElement('canvas');
  frontBumpCanvas.width = W;
  frontBumpCanvas.height = H;
  const fbCtx = frontBumpCanvas.getContext('2d')!;
  fbCtx.fillStyle = '#686868';
  fbCtx.fillRect(0, 0, W, H);

  fbCtx.strokeStyle = '#FFFFFF';
  fbCtx.lineWidth = 6;
  fbCtx.strokeRect(24, 24, W - 48, H - 48);
  drawArtDecoCorners(fbCtx, W, H, 50, 50, '#F0F0F0', 3.5);

  fbCtx.strokeStyle = '#DCDCDC';
  fbCtx.lineWidth = 3.5;
  fbCtx.beginPath();
  fbCtx.arc(cx, cy - 12, 146, 0, Math.PI * 2);
  fbCtx.stroke();

  fbCtx.strokeStyle = '#9C9C9C';
  fbCtx.lineWidth = 1.5;
  fbCtx.save();
  fbCtx.translate(cx, cy - 12);
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    fbCtx.beginPath();
    fbCtx.moveTo(Math.cos(angle) * 58, Math.sin(angle) * 58);
    fbCtx.lineTo(Math.cos(angle) * 188, Math.sin(angle) * 188);
    fbCtx.stroke();
  }
  fbCtx.restore();

  const frontBumpMap = new THREE.CanvasTexture(frontBumpCanvas);
  frontBumpMap.anisotropy = aniso;

  // -------------------------------------------------------------------------
  // 5. SOFT RADIAL HALO TEXTURE (Additive Backlight Aura Behind Card)
  // -------------------------------------------------------------------------
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 256;
  haloCanvas.height = 256;
  const hCtx = haloCanvas.getContext('2d')!;
  const hGrad = hCtx.createRadialGradient(128, 128, 6, 128, 128, 126);
  hGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  hGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.42)');
  hGrad.addColorStop(0.7, 'rgba(255, 255, 255, 0.09)');
  hGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  hCtx.fillStyle = hGrad;
  hCtx.fillRect(0, 0, 256, 256);

  const haloMap = new THREE.CanvasTexture(haloCanvas);
  haloMap.colorSpace = THREE.SRGBColorSpace;

  return {
    backMap,
    backBumpMap,
    frontMap,
    frontBumpMap,
    haloMap,
    dispose: () => {
      backMap.dispose();
      backBumpMap.dispose();
      frontMap.dispose();
      frontBumpMap.dispose();
      haloMap.dispose();
    },
  };
}
