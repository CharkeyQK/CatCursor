/* Offline-bake the CatCursor procedural rig (and 3D Blender Meng Lan renders when present)
   into cropped PNG frames (frames.bin + clips.h).
   Usage: node tools/bake.cjs <resourcesDir> <outDir> */
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const fs = require('node:fs');
const path = require('node:path');

const resDir = path.resolve(process.argv[2] || '../resources');
const outDir = path.resolve(process.argv[3] || './build');
fs.mkdirSync(outDir, { recursive: true });

require(path.join(resDir, 'cat.js'));
require(path.join(resDir, 'panda_rig.js'));
const yarn = Function(fs.readFileSync(path.join(resDir, 'yarn.js'), 'utf8') + ';return createYarn()')();
const bambooBall = createBambooBall();

const panda3dDir = process.env.MENGLAN_3D_DIR || path.resolve(resDir, '../../萌兰/3d_ref/renders');
const pandaManifestPath = path.join(panda3dDir, 'manifest.json');
const hasPanda3D = fs.existsSync(pandaManifestPath);

const table = [], frames = [], header = [];
const scale = 2, origin = 300, tau = 2 * Math.PI;
const canvas = createCanvas(600, 600), ctx = canvas.getContext('2d');
const small = createCanvas(1, 1);

const UNIFORM_BBOX_CLIPS = new Set(['sit', 'sleep', 'lieDown', 'wake', 'idle']);
let uniformBatch = null;

function finalizeCanvasCapture(targetCanvas) {
    const pixels = targetCanvas.data();
    let x0 = 600, y0 = 600, x1 = 0, y1 = 0;
    for (let i = 3; i < pixels.length; i += 4) {
        if (!pixels[i]) continue;
        const x = (i >> 2) % 600, y = Math.floor(i / 2400);
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
    }
    if (x0 <= 0 || y0 <= 0 || x1 >= 599 || y1 >= 599 || x0 > x1) {
        throw Error(`clipped or blank frame (x0=${x0}, y0=${y0}, x1=${x1}, y1=${y1})`);
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (uniformBatch !== null) {
        const tmp = createCanvas(w, h);
        tmp.getContext('2d').drawImage(targetCanvas, x0, y0, w, h, 0, 0, w, h);
        uniformBatch.push({ x0, y0, x1, y1, tmp });
        return;
    }
    small.width = w;
    small.height = h;
    small.getContext('2d').drawImage(targetCanvas, x0, y0, w, h, 0, 0, w, h);
    const png = small.toBuffer('image/png');
    table.push([x0 - origin, y0 - origin, w, h, 0, png.length]);
    frames.push(png);
}

function capture(draw) {
    ctx.resetTransform();
    ctx.clearRect(0, 0, 600, 600);
    ctx.save();
    ctx.translate(origin, origin);
    ctx.scale(scale, scale);
    draw(ctx);
    ctx.restore();
    finalizeCanvasCapture(canvas);
}

function clip(name, dirs, count, draw) {
    header.push('constexpr Clip ' + name + '{' + [frames.length, dirs, count].join(',') + '};');
    const suffix = name.includes('_') ? name.slice(name.indexOf('_') + 1) : name;
    if (UNIFORM_BBOX_CLIPS.has(suffix)) {
        for (let d = 0; d < dirs; d++) {
            uniformBatch = [];
            for (let f = 0; f < count; f++) draw(tau * d / dirs, f, count, d);
            let ux0 = 600, uy0 = 600, ux1 = 0, uy1 = 0;
            for (const item of uniformBatch) {
                if (item.x0 < ux0) ux0 = item.x0;
                if (item.y0 < uy0) uy0 = item.y0;
                if (item.x1 > ux1) ux1 = item.x1;
                if (item.y1 > uy1) uy1 = item.y1;
            }
            const uw = ux1 - ux0 + 1, uh = uy1 - uy0 + 1;
            const sg = small.getContext('2d');
            for (const item of uniformBatch) {
                small.width = uw;
                small.height = uh;
                sg.clearRect(0, 0, uw, uh);
                sg.drawImage(item.tmp, item.x0 - ux0, item.y0 - uy0);
                const png = small.toBuffer('image/png');
                table.push([ux0 - origin, uy0 - origin, uw, uh, 0, png.length]);
                frames.push(png);
            }
            uniformBatch = null;
        }
        return;
    }
    for (let d = 0; d < dirs; d++) for (let f = 0; f < count; f++) draw(tau * d / dirs, f, count, d);
}

function makePushWalkPose(t) {
    const pose = CatClips.clips.walk.pose(t);
    const sq = CatClips.stretchAt(t, 24.65);
    for (const [part, w] of [['pelvis', 0.85], ['chest', 0.9], ['head', 0.9], ['earL', 1], ['earR', 1], ['tail', 0.9]]) {
        for (const k in pose[part]) {
            pose[part][k] = pose[part][k] + (sq[part][k] - pose[part][k]) * w;
        }
    }
    pose.pelvis.z -= 2;
    pose.chest.z += 3.5;
    pose.legFL = { x: 5.8, y: 23.5, z: 54, curl: 0 };
    pose.legFR = { x: -5.8, y: 23.5, z: 54, curl: 0 };
    pose.legBL.z = pose.legBL.z * 1.15 - 6;
    pose.legBR.z = pose.legBR.z * 1.15 - 6;
    return pose;
}

function makeStretchPose(t) {
    const pose = CatClips.stretchAt(t, 24.65);
    pose.pelvis.z -= 2;
    pose.chest.z += 3.5;
    pose.legFL = { x: 5.8, y: 23.5, z: 54, curl: 0 };
    pose.legFR = { x: -5.8, y: 23.5, z: 54, curl: 0 };
    pose.legBL.z -= 4;
    pose.legBR.z -= 4;
    return pose;
}

// ---- 3D Meng Lan Sticker Outline, Shadow & Soft-Sticker FX Helpers ----
const STICKER_RADIUS = 6.2; // Exact match to CatRig 3.1px @ 1x = 6.2px @ 2x
const STICKER_RGB = [246, 246, 243];
const rCeil = Math.ceil(STICKER_RADIUS) + 1;
const aa2 = (STICKER_RADIUS + 1.0) * (STICKER_RADIUS + 1.0);
const STICKER_OFFSETS = [];
for (let dy = -rCeil; dy <= rCeil; dy++) {
    for (let dx = -rCeil; dx <= rCeil; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= aa2) STICKER_OFFSETS.push([dx, dy, Math.sqrt(d2)]);
    }
}

function applyStickerInPlace(cvs) {
    const W = cvs.width, H = cvs.height;
    const g = cvs.getContext('2d');
    const src = g.getImageData(0, 0, W, H);
    const sd = src.data;
    const out = g.createImageData(W, H);
    const od = out.data;

    // Tight scan bbox to avoid wasting work on empty pixels
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    const solid = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        const row = y * W;
        for (let x = 0; x < W; x++) {
            const a = sd[(row + x) * 4 + 3] / 255;
            solid[row + x] = a;
            if (a > 0.02) {
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
            }
        }
    }
    if (x0 > x1) return;
    x0 = Math.max(0, x0 - rCeil);
    y0 = Math.max(0, y0 - rCeil);
    x1 = Math.min(W - 1, x1 + rCeil);
    y1 = Math.min(H - 1, y1 + rCeil);

    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            const idx = y * W + x;
            const sa = solid[idx];
            let bgA = 0;
            if (sa < 0.999) {
                let minDist = rCeil + 2;
                for (let k = 0; k < STICKER_OFFSETS.length; k++) {
                    const nx = x + STICKER_OFFSETS[k][0];
                    const ny = y + STICKER_OFFSETS[k][1];
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    if (solid[ny * W + nx] > 0.4) {
                        const d = STICKER_OFFSETS[k][2];
                        if (d < minDist) minDist = d;
                    }
                }
                if (minDist <= STICKER_RADIUS) bgA = 1;
                else if (minDist < STICKER_RADIUS + 1.0) bgA = STICKER_RADIUS + 1.0 - minDist;
            } else {
                bgA = 1;
            }
            if (sa <= 0 && bgA <= 0) continue;
            const p = idx * 4;
            const outA = sa + bgA * (1 - sa);
            od[p]     = Math.round((sd[p]     * sa + STICKER_RGB[0] * bgA * (1 - sa)) / outA);
            od[p + 1] = Math.round((sd[p + 1] * sa + STICKER_RGB[1] * bgA * (1 - sa)) / outA);
            od[p + 2] = Math.round((sd[p + 2] * sa + STICKER_RGB[2] * bgA * (1 - sa)) / outA);
            od[p + 3] = Math.round(outA * 255);
        }
    }
    g.putImageData(out, 0, 0);
}

function drawSmoothShadow(g, cx, cy, rx, ry, alpha = 0.14) {
    g.save();
    g.translate(cx, cy);
    g.scale(1, ry / rx);
    const sg = g.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
    sg.addColorStop(0, `rgba(0,0,0,${alpha.toFixed(4)})`);
    sg.addColorStop(0.5, `rgba(0,0,0,${(alpha * 0.45).toFixed(4)})`);
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sg;
    g.beginPath();
    g.arc(0, 0, rx, 0, tau);
    g.fill();
    g.restore();
}

function drawLittleBird(g, x, y, phase) {
    // Slate-teal songbird modeled after Meng Lan's little bird friend (371de21e...jpg)
    const hop = Math.pow(Math.max(0, Math.sin(phase * tau)), 3) * 1.6;
    const tilt = Math.sin(phase * tau) * 0.04;
    const chirp = Math.pow(Math.max(0, Math.sin(phase * tau * 2)), 3) * 0.9;
    const flutter = Math.max(0, Math.sin(phase * tau * 2)) * 0.07;
    const tailFlick = Math.sin(phase * tau) * 0.6;

    drawSmoothShadow(g, x + 2, y + 30, 26, 7, 0.12);

    const birdCvs = createCanvas(160, 160);
    const bg = birdCvs.getContext('2d');
    bg.save();
    bg.translate(80, 82 - hop);
    bg.rotate(tilt);
    bg.scale(2.15, 2.15);
    bg.lineCap = 'round';
    bg.lineJoin = 'round';

    const footY = 14.3 + hop * 0.12;

    // Feathered thighs & slender angled bird legs (drawn behind lower belly contour)
    bg.fillStyle = '#25343A';
    bg.beginPath();
    bg.moveTo(-2.6, 5.2);
    bg.quadraticCurveTo(-3.4, 8.2, -1.8, 9.6);
    bg.quadraticCurveTo(-0.4, 8.8, 0.2, 5.8);
    bg.closePath();
    bg.fill();
    bg.beginPath();
    bg.moveTo(1.6, 5.4);
    bg.quadraticCurveTo(1.0, 8.4, 2.6, 9.7);
    bg.quadraticCurveTo(4.0, 8.8, 4.4, 5.6);
    bg.closePath();
    bg.fill();

    bg.strokeStyle = '#182226';
    bg.lineWidth = 1.15;
    bg.beginPath();
    // Back leg
    bg.moveTo(-1.8, 9.2);
    bg.lineTo(-3.2, 12.1);
    bg.lineTo(-0.6, footY);
    bg.moveTo(-3.2, 12.1);
    bg.lineTo(-5.0, footY - 0.1);
    bg.moveTo(-0.6, footY);
    bg.lineTo(1.6, footY + 0.1);
    // Front leg
    bg.moveTo(2.6, 9.3);
    bg.lineTo(2.2, 12.2);
    bg.lineTo(5.6, footY);
    bg.moveTo(2.2, 12.2);
    bg.lineTo(0.8, footY - 0.1);
    bg.moveTo(5.6, footY);
    bg.lineTo(7.4, footY + 0.1);
    bg.stroke();

    // Delicate tiny dark chirping beak (behind head contour edge)
    bg.fillStyle = '#253035';
    bg.strokeStyle = '#141B1E';
    bg.lineWidth = 0.85;
    // Upper mandible
    bg.beginPath();
    bg.moveTo(12.2, -8.3);
    bg.lineTo(16.4, -6.8 - chirp * 0.35);
    bg.lineTo(12.5, -6.4);
    bg.closePath();
    bg.fill();
    bg.stroke();
    // Lower mandible
    bg.beginPath();
    bg.moveTo(12.3, -6.5);
    bg.lineTo(15.5, -5.8 + chirp * 0.55);
    bg.lineTo(11.9, -5.4);
    bg.closePath();
    bg.fill();
    bg.stroke();

    // Unified S-curve body + neck + neat round head + slender pointed tail
    const bodyGrad = bg.createLinearGradient(-4, -11, 6, 9);
    bodyGrad.addColorStop(0, '#48626B');
    bodyGrad.addColorStop(0.5, '#32474F');
    bodyGrad.addColorStop(1, '#213036');
    bg.fillStyle = bodyGrad;
    bg.strokeStyle = '#172125';
    bg.lineWidth = 1.15;
    bg.beginPath();
    bg.moveTo(-19.0, 7.6 - tailFlick);
    bg.quadraticCurveTo(-12.2, 3.0 - tailFlick * 0.4, -3.5, -2.5);
    bg.bezierCurveTo(1.2, -5.2, 3.4, -9.8, 7.2, -10.4);
    bg.bezierCurveTo(9.4, -10.8, 11.6, -9.8, 12.6, -8.0);
    bg.quadraticCurveTo(13.4, -6.8, 12.5, -5.2);
    bg.bezierCurveTo(11.6, -2.8, 11.5, -0.4, 9.8, 1.8);
    bg.bezierCurveTo(8.2, 4.4, 6.8, 6.4, 4.5, 6.8);
    bg.bezierCurveTo(0.8, 7.4, -2.2, 7.5, -4.5, 7.2);
    bg.quadraticCurveTo(-10.8, 6.6 - tailFlick * 0.25, -19.0, 7.6 - tailFlick);
    bg.closePath();
    bg.fill();
    bg.stroke();

    // Subtle soft chest highlight
    bg.strokeStyle = 'rgba(164, 194, 204, 0.22)';
    bg.lineWidth = 0.8;
    bg.beginPath();
    bg.moveTo(11.2, -2.2);
    bg.bezierCurveTo(10.6, 0.6, 9.0, 3.2, 6.8, 4.8);
    bg.stroke();

    // Folded tapered wing pivoted near shoulder
    bg.save();
    bg.translate(3.8, -2.8);
    bg.rotate(-flutter);
    const wingGrad = bg.createLinearGradient(-12, 0, 2, 7);
    wingGrad.addColorStop(0, '#3E5660');
    wingGrad.addColorStop(0.6, '#2F434B');
    wingGrad.addColorStop(1, '#24343A');
    bg.fillStyle = wingGrad;
    bg.strokeStyle = '#172125';
    bg.lineWidth = 1.05;
    bg.beginPath();
    bg.moveTo(0.6, -0.8);
    bg.bezierCurveTo(-4.8, -1.6, -11.4, 2.2, -16.4, 6.7);
    bg.quadraticCurveTo(-11.2, 6.4, -6.4, 5.2);
    bg.bezierCurveTo(-2.2, 4.2, 1.4, 2.6, 2.2, 0.8);
    bg.quadraticCurveTo(2.4, -0.4, 0.6, -0.8);
    bg.closePath();
    bg.fill();
    bg.stroke();

    // Two delicate dark feather contour lines inside folded wing
    bg.strokeStyle = '#162024';
    bg.lineWidth = 0.72;
    bg.beginPath();
    bg.moveTo(-2.2, 0.9);
    bg.quadraticCurveTo(-7.2, 2.2, -12.4, 4.8);
    bg.moveTo(-0.8, 2.6);
    bg.quadraticCurveTo(-5.0, 3.6, -9.2, 5.1);
    bg.stroke();

    // Soft upper wing sheen
    bg.strokeStyle = 'rgba(154, 184, 194, 0.28)';
    bg.lineWidth = 0.75;
    bg.beginPath();
    bg.moveTo(0.0, -0.2);
    bg.quadraticCurveTo(-5.6, -0.4, -10.8, 2.6);
    bg.stroke();
    bg.restore();

    // Tiny cute dark beady eye with pinpoint catchlight
    bg.fillStyle = '#101518';
    bg.beginPath();
    bg.arc(9.8, -7.5, 1.05, 0, tau);
    bg.fill();
    bg.fillStyle = '#FFFFFF';
    bg.beginPath();
    bg.arc(10.15, -7.85, 0.38, 0, tau);
    bg.fill();

    bg.restore();
    applyStickerInPlace(birdCvs);
    g.drawImage(birdCvs, x - 80, y - 82);
}

function drawZzz(g, cx, cy, t) {
    g.save();
    g.font = 'bold 22px sans-serif';
    g.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
        const u = (t + i / 3) % 1;
        const sm = (a, b, x) => { const v = Math.max(0, Math.min(1, (x - a) / (b - a))); return v * v * (3 - 2 * v); };
        const a = sm(0, 0.15, u) * (1 - sm(0.7, 1, u));
        const zx = cx + u * 34 + Math.sin(u * tau + i) * 6;
        const zy = cy - u * 52;
        const s = 0.7 + u * 0.52;
        g.save();
        g.globalAlpha = a;
        g.translate(zx, zy);
        g.scale(s, s);
        g.lineWidth = 6.2;
        g.strokeStyle = '#F6F6F3';
        g.strokeText('z', 0, 0);
        g.fillStyle = '#7D95B8';
        g.fillText('z', 0, 0);
        g.restore();
    }
    g.restore();
}

function drawHearts(g, cx, cy, t, alpha) {
    if (alpha < 0.05) return;
    g.save();
    for (let i = 0; i < 3; i++) {
        const u = (t * 1.15 + i / 3) % 1;
        const sm = (a, b, x) => { const v = Math.max(0, Math.min(1, (x - a) / (b - a))); return v * v * (3 - 2 * v); };
        const a = sm(0, 0.18, u) * (1 - sm(0.68, 1, u)) * alpha;
        const hx = cx + (i - 1) * 28 + Math.sin(u * tau + i) * 7;
        const hy = cy - u * 48;
        const s = 1.4 + Math.sin(u * Math.PI) * 0.65;
        g.save();
        g.globalAlpha = a;
        g.translate(hx, hy);
        g.scale(s, s);
        g.fillStyle = '#F6F6F3';
        g.beginPath();
        g.moveTo(0, 4); g.bezierCurveTo(-9, -2, -9, -10, 0, -4); g.bezierCurveTo(9, -10, 9, -2, 0, 4);
        g.fill();
        g.fillStyle = '#F26B8A';
        g.beginPath();
        g.moveTo(0, 2.5); g.bezierCurveTo(-6.5, -1.5, -6.5, -7.5, 0, -3); g.bezierCurveTo(6.5, -7.5, 6.5, -1.5, 0, 2.5);
        g.fill();
        g.restore();
    }
    g.restore();
}

function drawStars(g, cx, cy, t, alpha) {
    if (alpha < 0.05) return;
    g.save();
    for (let i = 0; i < 3; i++) {
        const a = t * tau * 1.4 + (i * tau) / 3;
        const sx = cx + Math.cos(a) * 42;
        const sy = cy + Math.sin(a) * 10;
        g.save();
        g.globalAlpha = alpha;
        g.translate(sx, sy);
        g.fillStyle = '#F5C542';
        g.strokeStyle = '#F6F6F3';
        g.lineWidth = 4.0;
        g.beginPath();
        for (let k = 0; k < 10; k++) {
            const r = k % 2 === 0 ? 10.5 : 4.6;
            const ka = (k / 10) * tau - Math.PI / 2;
            if (k === 0) g.moveTo(Math.cos(ka) * r, Math.sin(ka) * r);
            else g.lineTo(Math.cos(ka) * r, Math.sin(ka) * r);
        }
        g.closePath();
        g.stroke();
        g.fill();
        g.restore();
    }
    g.restore();
}

function measureBottomY(img) {
    const c = createCanvas(img.width, img.height);
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let bot = 0;
    for (let y = img.height - 1; y >= 0; y--) {
        const row = y * img.width;
        for (let x = 0; x < img.width; x++) {
            if (d[(row + x) * 4 + 3] > 20) {
                bot = y;
                return bot;
            }
        }
    }
    return Math.round(img.height * 0.8);
}

async function bakePanda3D() {
    const manifest = JSON.parse(fs.readFileSync(pandaManifestPath, 'utf8'));
    const refOrtho = manifest.refOrtho || 1.48;
    const basePxScale = 0.80; // Matches Black Cat walk ~190x183 @ 600x600
    const floorPy = 308;      // Exact floor baseline matching Black/Orange Cat
    console.log('Baking 3D Meng Lan from', panda3dDir);

    const stickerCanvas = createCanvas(600, 600);
    const sc = stickerCanvas.getContext('2d');

    const loadClipImages = async (name) => {
        const spec = manifest.clips[name];
        const out = [];
        let maxBot = 0;
        for (let d = 0; d < spec.dirs; d++) {
            const arr = [];
            for (let f = 0; f < spec.count; f++) {
                const img = await loadImage(path.join(panda3dDir, name, `d${d}_f${String(f).padStart(2, '0')}.png`));
                arr.push(img);
            }
            const b = measureBottomY(arr[0]);
            if (b > maxBot) maxBot = b;
            out.push(arr);
        }
        return { spec, imgs: out, maxBot };
    };

    const previewShots = [];
    const savePreviewShot = (label, srcCanvas) => {
        const p = createCanvas(220, 220);
        p.getContext('2d').drawImage(srcCanvas, 130, 80, 340, 340, 0, 0, 220, 220);
        previewShots.push([label, p]);
    };

    const renderToCanvas = (img, ortho, maxBot, opts = {}) => {
        const pxScale = basePxScale * (ortho / refOrtho);
        const dw = img.width * pxScale;
        const dh = img.height * pxScale;
        const dx = 300 - dw * 0.5 + (opts.offsetX || 0);
        const dy = floorPy - maxBot * pxScale + (opts.offsetY || 0);

        stickerCanvas.width = 600;
        stickerCanvas.height = 600;
        sc.resetTransform();
        sc.clearRect(0, 0, 600, 600);
        sc.save();
        if (opts.flipX) {
            sc.translate(600, 0);
            sc.scale(-1, 1);
        }
        if (opts.scaleY && opts.scaleY !== 1) {
            sc.translate(300, floorPy);
            sc.scale(1, opts.scaleY);
            sc.translate(-300, -floorPy);
        }
        sc.drawImage(img, dx, dy, dw, dh);
        sc.restore();
        applyStickerInPlace(stickerCanvas);

        ctx.resetTransform();
        ctx.clearRect(0, 0, 600, 600);
        drawSmoothShadow(ctx, 304, floorPy + 2, opts.shadowRx || 64, 18, 0.14);
        ctx.drawImage(stickerCanvas, 0, 0);
        if (opts.fx) opts.fx(ctx);
        finalizeCanvasCapture(canvas);
    };

    const loaded = {};
    for (const name of ['walk', 'run', 'idle', 'pushWalk', 'pawLeft', 'pawBoth', 'sit', 'lieDown', 'sleep', 'purr360', 'roll', 'spinFall']) {
        loaded[name] = await loadClipImages(name);
    }

    const emitStandard = (name, optsFn) => {
        const { spec, imgs, maxBot } = loaded[name];
        clip('panda_' + name, spec.dirs, spec.count, (_, f, n, d) => {
            const t = f / (spec.loop ? n : Math.max(1, n - 1));
            const opts = optsFn ? optsFn(d, f, n, t) : {};
            renderToCanvas(imgs[d][f], spec.ortho, maxBot, opts);
            if ((name === 'walk' && f === 3 && (d === 0 || d === 2 || d === 4 || d === 6)) ||
                (name === 'run' && d === 2 && f === 2) ||
                (name === 'pushWalk' && d === 2 && f === 2) ||
                (name === 'pawLeft' && d === 7 && f === 3) ||
                (name === 'pawBoth' && d === 0 && f === 3) ||
                (name === 'sit' && f === 4) ||
                (name === 'sleep' && f === 4) ||
                (name === 'purr360' && f === 12) ||
                (name === 'roll' && f === 5) ||
                (name === 'spinFall' && f === 10)) {
                savePreviewShot(name + (spec.dirs > 1 ? ` d${d}` : ''), canvas);
            }
        });
    };

    emitStandard('walk');
    emitStandard('run');
    emitStandard('idle');

    // Derived zero-render clip: stretch (8 dirs x 4 gentle breathing frames from pushWalk[d, 0])
    {
        const pw = loaded['pushWalk'];
        clip('panda_stretch', pw.spec.dirs, 4, (_, f, n, d) => {
            const breathe = 1.0 + 0.016 * Math.sin(tau * f / n);
            renderToCanvas(pw.imgs[d][0], pw.spec.ortho, pw.maxBot, { scaleY: breathe });
        });
    }

    emitStandard('pushWalk');
    emitStandard('pawLeft');

    // Derived zero-render clip: pawRight (exact horizontal mirror of pawLeft[(8 - d) % 8])
    {
        const pl = loaded['pawLeft'];
        clip('panda_pawRight', pl.spec.dirs, pl.spec.count, (_, f, n, d) => {
            const srcD = (pl.spec.dirs - d) % pl.spec.dirs;
            renderToCanvas(pl.imgs[srcD][f], pl.spec.ortho, pl.maxBot, { flipX: true });
            if (d === 1 && f === 3) savePreviewShot('pawRight d1', canvas);
        });
    }

    emitStandard('pawBoth');

    // sit: shift slightly right to leave room for the hopping little dark bird on the left!
    emitStandard('sit', (d, f, n, t) => ({
        offsetX: 28,
        shadowRx: 54,
        fx: (g) => drawLittleBird(g, 200, 276, t)
    }));

    emitStandard('lieDown', () => ({ shadowRx: 56 }));

    // sleep: floating Zzz above & right of right ear (clear of face/eyes)
    emitStandard('sleep', (d, f, n, t) => ({
        shadowRx: 56,
        fx: (g) => drawZzz(g, 352, 160, t)
    }));

    // Derived zero-render clip: wake (10 frames sampled in reverse from lieDown)
    {
        const ld = loaded['lieDown'];
        clip('panda_wake', 1, 10, (_, f, n) => {
            const srcF = Math.round((1 - f / (n - 1)) * (ld.spec.count - 1));
            renderToCanvas(ld.imgs[0][srcF], ld.spec.ortho, ld.maxBot, { shadowRx: 56 });
        });
    }

    emitStandard('roll', () => ({ shadowRx: 56 }));

    // spinFall: orbiting dizzy stars raised cleanly above ears
    emitStandard('spinFall', (d, f, n, t) => {
        const alpha = (t >= 0.12 && t <= 0.86) ? 1.0 : 0.0;
        return {
            shadowRx: 68,
            fx: (g) => drawStars(g, 300, 122, t, alpha)
        };
    });

    // purr360: joyful standing wiggle + floating pink hearts cleanly above ears
    emitStandard('purr360', (d, f, n, t) => {
        const alpha = (t >= 0.14 && t <= 0.86) ? 1.0 : 0.0;
        return {
            shadowRx: 60,
            fx: (g) => drawHearts(g, 300, 152, t, alpha)
        };
    });

    // Save final baked showcase preview grid
    const cols = 5, rows = Math.ceil(previewShots.length / cols);
    const pCvs = createCanvas(cols * 220, rows * 220);
    const pg = pCvs.getContext('2d');
    pg.fillStyle = '#EFEFEF';
    pg.fillRect(0, 0, pCvs.width, pCvs.height);
    previewShots.forEach(([lbl, shot], i) => {
        const x = (i % cols) * 220;
        const y = Math.floor(i / cols) * 220;
        pg.drawImage(shot, x, y);
        pg.fillStyle = '#222';
        pg.font = 'bold 13px sans-serif';
        pg.fillText(lbl, x + 8, y + 18);
        pg.strokeStyle = 'rgba(0,0,0,0.08)';
        pg.strokeRect(x, y, 220, 220);
    });
    const outPreview = path.resolve(panda3dDir, '..', 'menglan_final_baked_preview.png');
    fs.writeFileSync(outPreview, pCvs.toBuffer('image/png'));
    console.log('Saved final baked Meng Lan preview:', outPreview);
}

async function main() {
    for (const coat of ['black', 'orange', 'panda']) {
        if (coat === 'orange') header.push('constexpr int coatOffset = ' + frames.length + ';');
        if (coat === 'panda' && hasPanda3D) {
            await bakePanda3D();
            continue;
        }
        const isPanda = (coat === 'panda');
        const clipSpec = isPanda
            ? [
                ['walk', 16, 24], ['run', 16, 20], ['idle', 16, 8], ['stretch', 16, 8], ['pushWalk', 16, 16],
                ['pawLeft', 8, 15], ['pawRight', 8, 15], ['pawBoth', 8, 18],
                ['sit', 1, 36], ['lieDown', 1, 36], ['sleep', 1, 36], ['wake', 1, 24],
                ['roll', 1, 28], ['spinFall', 1, 64], ['purr360', 1, 56]
            ]
            : [
                ['walk', 16, 24], ['run', 16, 20], ['idle', 16, 6], ['stretch', 16, 8], ['pushWalk', 16, 16],
                ['pawLeft', 8, 15], ['pawRight', 8, 15], ['pawBoth', 8, 18],
                ['sit', 1, 18], ['lieDown', 1, 40], ['sleep', 1, 36], ['wake', 1, 26],
                ['roll', 1, 26], ['spinFall', 1, 74], ['purr360', 1, 56]
            ];
        for (const [key, dirs, count] of clipSpec) {
            if (isPanda) {
                const pc = PandaClips[key];
                clip(coat + '_' + key, dirs, count, (angle, f, n) => {
                    let yaw = angle;
                    if (dirs === 1) {
                        if (key === 'sit') yaw = -0.25;
                        else if (key === 'purr360') yaw = -0.15;
                        else if (key === 'sleep' || key === 'lieDown' || key === 'wake') yaw = 0.0;
                        else if (key === 'roll') yaw = Math.PI / 3;
                        else if (key === 'spinFall') yaw = -0.35;
                        else yaw = -Math.PI / 4;
                    }
                    const t = f / (pc.loop ? n : n - 1);
                    const pose = pc.pose(t);
                    pose.root.yaw += yaw;
                    capture(g => PandaRig.draw(g, pose));
                });
            } else {
                const c = key === 'pushWalk' ? { loop: true } : CatClips.clips[key];
                clip(coat + '_' + key, dirs, count, (angle, f, n) => {
                    const yaw = dirs === 1 ? -Math.PI / 4 : angle;
                    const t = f / (c.loop ? n : n - 1);
                    const pose = key === 'pushWalk'
                        ? makePushWalkPose(t)
                        : (key === 'stretch' ? makeStretchPose(t) : c.pose(t, yaw));
                    pose.root.yaw += yaw;
                    if (key === 'sleep') pose.fx.phase = t;
                    capture(g => CatRig.draw(g, pose, { coat }));
                });
            }
        }
    }

    yarn.bounds(-500, 1000, -500, 500, 1, true);
    const b = yarn.b;
    b.x = b.z = 0;
    clip('ball', 1, 32, (_, f, n) => {
        yarn.carry(b.x + tau * b.r / n, 0, 1 / 60);
        b.x = 0;
        b.tail.forEach((p, i) => { p.x = i * 3.4; p.z = 7 * Math.sin(i * 0.62 + tau * f / n); });
        capture(g => yarn.draw(g));
    });

    yarn.bounds(-500, 1000, -500, 500, 1, true);
    b.x = b.z = 0;
    clip('ballLeft', 1, 32, (_, f, n) => {
        yarn.carry(b.x + tau * b.r / n, 0, 1 / 60);
        b.x = 0;
        b.tail.forEach((p, i) => { p.x = -i * 3.4; p.z = 7 * Math.sin(i * 0.62 + tau * f / n); });
        capture(g => yarn.draw(g));
    });

    bambooBall.bounds(-500, 1000, -500, 500, 1, true);
    const bb = bambooBall.b;
    bb.x = bb.z = 0;
    clip('bambooBall', 1, 32, (_, f, n) => {
        bambooBall.carry(bb.x + tau * bb.r / n, 0);
        bb.x = 0;
        bb.tail.forEach((p, i) => { p.x = i * 4.5; p.z = 7 * Math.sin(i * 0.62 + tau * f / n); });
        capture(g => bambooBall.draw(g, 1));
    });

    bambooBall.bounds(-500, 1000, -500, 500, 1, true);
    bb.x = bb.z = 0;
    clip('bambooBallLeft', 1, 32, (_, f, n) => {
        bambooBall.carry(bb.x + tau * bb.r / n, 0);
        bb.x = 0;
        bb.tail.forEach((p, i) => { p.x = -i * 4.5; p.z = 7 * Math.sin(i * 0.62 + tau * f / n); });
        capture(g => bambooBall.draw(g, -1));
    });

    let offset = table.length * 24;
    const bytes = Buffer.alloc(offset);
    table.forEach((row, i) => {
        row[4] = offset;
        offset += row[5];
        row.forEach((v, j) => bytes.writeInt32LE(v, i * 24 + j * 4));
    });

    fs.writeFileSync(path.join(outDir, 'frames.bin'), Buffer.concat([bytes, ...frames]));
    fs.writeFileSync(path.join(outDir, 'clips.h'), header.join('\n') + '\n');
    console.log(frames.length, 'frames,', offset, 'bytes');
}

main().catch(err => { console.error(err); process.exit(1); });
