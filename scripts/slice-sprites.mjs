import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Flood-fills exterior background from quadrant borders, applies color-decontaminated
 * anti-aliased alpha feathering, tightly auto-centers the object, and exports a crisp RGBA PNG.
 */
async function sliceQuadrantSheet({
  inputPath,
  outputDir,
  names,
  outputSize = 256,
  bgThreshold = 26,
  featherSpan = 34,
  padRatio = 0.03,
  sharedAlphaFromFirst = false
}) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);

  const quadrants = [
    { qx: 0, qy: 0, name: names[0] },
    { qx: halfW, qy: 0, name: names[1] },
    { qx: 0, qy: halfH, name: names[2] },
    { qx: halfW, qy: halfH, name: names[3] }
  ];

  await fs.mkdir(outputDir, { recursive: true });
  let referenceMask = null;

  for (let qi = 0; qi < quadrants.length; qi++) {
    const { qx, qy, name } = quadrants[qi];
    const qw = halfW;
    const qh = halfH;
    const rgba = new Uint8Array(qw * qh * 4);

    for (let y = 0; y < qh; y++) {
      for (let x = 0; x < qw; x++) {
        const srcIdx = ((qy + y) * width + (qx + x)) * channels;
        const dstIdx = (y * qw + x) * 4;
        rgba[dstIdx] = data[srcIdx];
        rgba[dstIdx + 1] = data[srcIdx + 1];
        rgba[dstIdx + 2] = data[srcIdx + 2];
        rgba[dstIdx + 3] = 255;
      }
    }

    // Average the 4 outer corners of this quadrant to get the exact local background color
    const bg = sampleCornerBg(rgba, qw, qh);

    // BFS flood-fill from all 4 outer edges to remove exterior background without touching inner highlights
    const visited = new Uint8Array(qw * qh);
    const isBg = new Uint8Array(qw * qh);
    const queue = new Int32Array(qw * qh);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (x, y) => {
      const idx = y * qw + x;
      if (visited[idx]) return;
      const p = idx * 4;
      const dist = colorDist(rgba[p], rgba[p + 1], rgba[p + 2], bg.r, bg.g, bg.b);
      if (dist <= bgThreshold) {
        visited[idx] = 1;
        isBg[idx] = 1;
        rgba[p + 3] = 0;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < qw; x++) {
      tryEnqueue(x, 0);
      tryEnqueue(x, qh - 1);
    }
    for (let y = 0; y < qh; y++) {
      tryEnqueue(0, y);
      tryEnqueue(qw - 1, y);
    }

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % qw;
      const cy = (cur - cx) / qw;
      if (cx > 0) tryEnqueue(cx - 1, cy);
      if (cx + 1 < qw) tryEnqueue(cx + 1, cy);
      if (cy > 0) tryEnqueue(cx, cy - 1);
      if (cy + 1 < qh) tryEnqueue(cx, cy + 1);
    }

    // 2-pass anti-aliased edge feathering + color decontamination on pixels bordering exterior background
    for (let pass = 0; pass < 2; pass++) {
      const featherDist = bgThreshold + featherSpan * (pass === 0 ? 1 : 0.55);
      for (let y = 1; y < qh - 1; y++) {
        for (let x = 1; x < qw - 1; x++) {
          const idx = y * qw + x;
          if (isBg[idx]) continue;

          const touchesBg =
            isBg[idx - 1] ||
            isBg[idx + 1] ||
            isBg[idx - qw] ||
            isBg[idx + qw] ||
            rgba[(idx - 1) * 4 + 3] < 220 ||
            rgba[(idx + 1) * 4 + 3] < 220 ||
            rgba[(idx - qw) * 4 + 3] < 220 ||
            rgba[(idx + qw) * 4 + 3] < 220;
          if (!touchesBg) continue;

          const p = idx * 4;
          const dist = colorDist(rgba[p], rgba[p + 1], rgba[p + 2], bg.r, bg.g, bg.b);
          if (dist < featherDist) {
            const t = Math.max(0, Math.min(1, (dist - bgThreshold * 0.7) / (featherDist - bgThreshold * 0.7)));
            const newAlpha = Math.round(t * 255);
            if (newAlpha < rgba[p + 3]) {
              rgba[p + 3] = newAlpha;
              if (t > 0.18) {
                rgba[p] = clampByte((rgba[p] - bg.r * (1 - t)) / t);
                rgba[p + 1] = clampByte((rgba[p + 1] - bg.g * (1 - t)) / t);
                rgba[p + 2] = clampByte((rgba[p + 2] - bg.b * (1 - t)) / t);
              }
            }
          }
        }
      }
    }

    // Compute tight non-transparent bounding box for pixel-perfect centering
    let minX = qw;
    let minY = qh;
    let maxX = 0;
    let maxY = 0;
    for (let y = 0; y < qh; y++) {
      for (let x = 0; x < qw; x++) {
        if (rgba[(y * qw + x) * 4 + 3] > 24) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    let cropW = Math.max(1, maxX - minX + 1);
    let cropH = Math.max(1, maxY - minY + 1);

    // For identical-shape sheets with a low-contrast dark variant (e.g. slate keycap on charcoal),
    // reuse the crisp alpha silhouette from quadrant 0 anchored to this quadrant's top-left edge.
    if (sharedAlphaFromFirst) {
      if (qi === 0) {
        const mask = new Uint8Array(cropW * cropH);
        for (let y = 0; y < cropH; y++) {
          for (let x = 0; x < cropW; x++) {
            mask[y * cropW + x] = rgba[((minY + y) * qw + (minX + x)) * 4 + 3];
          }
        }
        referenceMask = { w: cropW, h: cropH, mask };
      } else if (referenceMask) {
        cropW = Math.min(referenceMask.w, qw - minX);
        cropH = Math.min(referenceMask.h, qh - minY);
        // Restore raw source RGB inside the shared silhouette so shaded corners stay intact
        for (let y = 0; y < cropH; y++) {
          for (let x = 0; x < cropW; x++) {
            const srcIdx = ((qy + minY + y) * width + (qx + minX + x)) * channels;
            const dstIdx = ((minY + y) * qw + (minX + x)) * 4;
            rgba[dstIdx] = data[srcIdx];
            rgba[dstIdx + 1] = data[srcIdx + 1];
            rgba[dstIdx + 2] = data[srcIdx + 2];
            rgba[dstIdx + 3] = referenceMask.mask[y * referenceMask.w + x];
          }
        }
      }
    }
    const padPx = Math.round(outputSize * padRatio);
    const fitSize = outputSize - padPx * 2;

    const croppedPng = await sharp(rgba, { raw: { width: qw, height: qh, channels: 4 } })
      .extract({ left: minX, top: minY, width: cropW, height: cropH })
      .resize(fitSize, fitSize, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
        kernel: sharp.kernel.lanczos3
      })
      .extend({
        top: padPx,
        bottom: padPx,
        left: padPx,
        right: padPx,
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      })
      .png({ compressionLevel: 9, effort: 8 })
      .toBuffer();

    const outPath = path.join(outputDir, `${name}.png`);
    await fs.writeFile(outPath, croppedPng);
    console.log(`Exported ${outPath} (${Math.round(croppedPng.length / 1024)} KB, bbox ${cropW}x${cropH})`);
  }
}

function sampleCornerBg(rgba, w, h) {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  const patches = [
    [2, 2],
    [w - 8, 2],
    [2, h - 8],
    [w - 8, h - 8]
  ];
  for (const [sx, sy] of patches) {
    for (let dy = 0; dy < 5; dy++) {
      for (let dx = 0; dx < 5; dx++) {
        const p = ((sy + dy) * w + (sx + dx)) * 4;
        r += rgba[p];
        g += rgba[p + 1];
        b += rgba[p + 2];
        count++;
      }
    }
  }
  return { r: r / count, g: g / count, b: b / count };
}

function colorDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

async function exportAppIcons(iconInputPath, publicDir) {
  const sizes = [
    { file: 'assets/app-icon-1024.png', size: 1024 },
    { file: 'icon-512.png', size: 512 },
    { file: 'icon-192.png', size: 192 },
    { file: 'apple-touch-icon.png', size: 180 }
  ];

  await fs.mkdir(path.join(publicDir, 'assets'), { recursive: true });
  for (const { file, size } of sizes) {
    const outPath = path.join(publicDir, file);
    const buf = await sharp(iconInputPath)
      .resize(size, size, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
      .png({ compressionLevel: 9, effort: 8 })
      .toBuffer();
    await fs.writeFile(outPath, buf);
    console.log(`Exported ${outPath} (${Math.round(buf.length / 1024)} KB)`);
  }
}

async function main() {
  const configPath = process.argv[2];
  if (!configPath) {
    throw new Error('Usage: node scripts/slice-sprites.mjs <manifest.json>');
  }
  const manifest = JSON.parse(await fs.readFile(configPath, 'utf8'));

  if (manifest.appIcon) {
    await exportAppIcons(manifest.appIcon, manifest.publicDir);
  }

  for (const sheet of manifest.sheets) {
    await sliceQuadrantSheet({
      ...sheet,
      outputDir: path.join(manifest.publicDir, 'assets/sprites')
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
