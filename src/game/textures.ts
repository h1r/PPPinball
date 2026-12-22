import * as THREE from 'three';
import type { BallSkinId } from './types';

function drawPawPrint(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  color: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;

  // Main pad
  ctx.beginPath();
  ctx.ellipse(0, 22, 34, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  // Four cute toes
  const toes = [
    { x: -38, y: -14, r: -0.32, rx: 14, ry: 18 },
    { x: -13, y: -32, r: -0.1, rx: 13, ry: 18 },
    { x: 13, y: -32, r: 0.1, rx: 13, ry: 18 },
    { x: 38, y: -14, r: 0.32, rx: 14, ry: 18 },
  ];
  for (const t of toes) {
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate(t.r);
    ctx.beginPath();
    ctx.ellipse(0, 0, t.rx, t.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function createPlayfieldTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;

  // 1. Vibrant Adventure Bay coastal backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, 2048);
  bg.addColorStop(0, '#0ea5e9');
  bg.addColorStop(0.28, '#38bdf8');
  bg.addColorStop(0.55, '#22c55e');
  bg.addColorStop(0.82, '#16a34a');
  bg.addColorStop(1, '#0d9488');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 2048);

  // 2. Adventure Bay turquoise coastline waves along top & right
  ctx.save();
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(1024, 0);
  ctx.lineTo(1024, 720);
  ctx.quadraticCurveTo(700, 620, 460, 760);
  ctx.quadraticCurveTo(220, 880, 0, 650);
  ctx.closePath();
  ctx.fill();

  // Golden sandy beach strip
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 42;
  ctx.beginPath();
  ctx.moveTo(-20, 650);
  ctx.quadraticCurveTo(220, 880, 460, 760);
  ctx.quadraticCurveTo(700, 620, 1040, 720);
  ctx.stroke();

  // Sparkling water ripples
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 6;
  for (let i = 0; i < 16; i++) {
    const wx = 120 + ((i * 193) % 780);
    const wy = 90 + ((i * 117) % 520);
    ctx.beginPath();
    ctx.arc(wx, wy, 28, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Adventure Bay winding sunny rescue road
  ctx.save();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 96;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(470, 520);
  ctx.bezierCurveTo(180, 780, 780, 1180, 470, 1680);
  ctx.stroke();

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 8;
  ctx.setLineDash([28, 24]);
  ctx.beginPath();
  ctx.moveTo(470, 520);
  ctx.bezierCurveTo(180, 780, 780, 1180, 470, 1680);
  ctx.stroke();
  ctx.restore();

  // 4. Center Heroic Paw Patrol Shield Medallion
  const cx = 470;
  const cy = 1210;
  ctx.save();
  ctx.translate(cx, cy);

  // Soft sunburst rays behind medallion
  for (let i = 0; i < 12; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 6);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(250,204,21,0.12)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-42, -260);
    ctx.lineTo(42, -260);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Shield outer gold
  const drawShield = (s: number) => {
    ctx.beginPath();
    ctx.moveTo(0, -170 * s);
    ctx.lineTo(145 * s, -120 * s);
    ctx.lineTo(145 * s, 10 * s);
    ctx.quadraticCurveTo(145 * s, 120 * s, 0, 185 * s);
    ctx.quadraticCurveTo(-145 * s, 120 * s, -145 * s, 10 * s);
    ctx.lineTo(-145 * s, -120 * s);
    ctx.closePath();
  };

  drawShield(1.06);
  ctx.fillStyle = '#fbbf24';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  drawShield(0.92);
  const shGrad = ctx.createLinearGradient(0, -150, 0, 160);
  shGrad.addColorStop(0, '#ff4d5a');
  shGrad.addColorStop(1, '#c81e32');
  ctx.fillStyle = shGrad;
  ctx.fill();

  drawPawPrint(ctx, 0, 8, 1.85, '#ffffff');
  ctx.restore();

  // 5. Pup Color Zone Rings around the 3 Bumpers
  const zones = [
    { x: 330, y: 710, r: 95, c: 'rgba(29,107,255,0.42)' },
    { x: 610, y: 710, r: 95, c: 'rgba(255,56,76,0.42)' },
    { x: 470, y: 920, r: 102, c: 'rgba(255,94,184,0.42)' },
  ];
  for (const z of zones) {
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fillStyle = z.c;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.stroke();
  }

  // 6. Decorative lane chevrons & shooter lane paw prints
  for (let i = 0; i < 6; i++) {
    drawPawPrint(ctx, 948, 1180 + i * 115, 0.36, 'rgba(255,255,255,0.45)');
  }

  // Subtle decorative stars on lower apron
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.arc(140 + i * 115, 1940, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createBumperCapTexture(bgColor: string, ringColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 256);

  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.lineWidth = 18;
  ctx.strokeStyle = ringColor;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  drawPawPrint(ctx, 128, 128, 1.15, '#ffffff');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBallSkinMaterial(skin: BallSkinId): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  if (skin === 'chrome') {
    return new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.92,
      roughness: 0.12,
      emissive: 0x1e293b,
      emissiveIntensity: 0.18,
    });
  }

  if (skin === 'gold') {
    const g = ctx.createLinearGradient(0, 0, 256, 128);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.5, '#f59e0b');
    g.addColorStop(1, '#fde047');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    drawPawPrint(ctx, 64, 64, 0.52, '#ffffff');
    drawPawPrint(ctx, 192, 64, 0.52, '#ffffff');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({
      map: tex,
      metalness: 0.82,
      roughness: 0.18,
      emissive: 0xb45309,
      emissiveIntensity: 0.25,
    });
  }

  if (skin === 'fire') {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.45, '#f97316');
    g.addColorStop(1, '#dc2626');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({
      map: tex,
      metalness: 0.35,
      roughness: 0.2,
      emissive: 0xff4500,
      emissiveIntensity: 0.65,
    });
  }

  if (skin === 'star') {
    ctx.fillStyle = '#ff5eb8';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#fff59d';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(24 + i * 42, 42 + (i % 2) * 44, 13, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({
      map: tex,
      metalness: 0.45,
      roughness: 0.18,
      emissive: 0xec4899,
      emissiveIntensity: 0.45,
    });
  }

  if (skin === 'siren') {
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(128, 0, 128, 128);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(120, 0, 16, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({
      map: tex,
      metalness: 0.6,
      roughness: 0.15,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.5,
    });
  }

  // rainbow
  const g = ctx.createLinearGradient(0, 0, 256, 128);
  g.addColorStop(0, '#ff384c');
  g.addColorStop(0.2, '#ffb800');
  g.addColorStop(0.4, '#22c55e');
  g.addColorStop(0.6, '#38bdf8');
  g.addColorStop(0.8, '#8b5cf6');
  g.addColorStop(1, '#ff5eb8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  drawPawPrint(ctx, 128, 64, 0.55, '#ffffff');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex,
    metalness: 0.55,
    roughness: 0.16,
    emissive: 0x7c3aed,
    emissiveIntensity: 0.4,
  });
}

export function createWhirlpoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
  grad.addColorStop(0, '#fef08a');
  grad.addColorStop(0.28, '#38bdf8');
  grad.addColorStop(0.75, '#0284c7');
  grad.addColorStop(1, '#0369a1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Swirling wave arms so rotation is immediately eye-catching!
  ctx.save();
  ctx.translate(128, 128);
  for (let arm = 0; arm < 5; arm++) {
    ctx.save();
    ctx.rotate((arm * Math.PI * 2) / 5);
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(255,255,255,0.88)' : 'rgba(254,240,138,0.85)';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let t = 0; t <= 1; t += 0.05) {
      const r = 18 + t * 94;
      const a = t * 1.45;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  drawPawPrint(ctx, 128, 128, 0.42, '#ffffff');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

