/* Offline-bake the CatCursor procedural rig into cropped PNG frames (frames.bin + clips.h).
   Usage: node tools/bake.cjs <resourcesDir> <outDir> */
const { createCanvas } = require('@napi-rs/canvas');
const fs = require('node:fs');
const path = require('node:path');

const resDir = path.resolve(process.argv[2] || '../resources');
const outDir = path.resolve(process.argv[3] || './build');
fs.mkdirSync(outDir, { recursive: true });

require(path.join(resDir, 'cat.js'));
require(path.join(resDir, 'panda.js'));
const yarn = Function(fs.readFileSync(path.join(resDir, 'yarn.js'), 'utf8') + ';return createYarn()')();
const bambooBall = createBambooBall();

const table = [], frames = [], header = [];
const scale = 2, origin = 300, tau = 2 * Math.PI;
const canvas = createCanvas(600, 600), ctx = canvas.getContext('2d');
const small = createCanvas(1, 1);

function capture(draw) {
    ctx.resetTransform();
    ctx.clearRect(0, 0, 600, 600);
    ctx.save();
    ctx.translate(origin, origin);
    ctx.scale(scale, scale);
    draw(ctx);
    ctx.restore();
    const pixels = canvas.data();
    let x0 = 600, y0 = 600, x1 = 0, y1 = 0;
    for (let i = 3; i < pixels.length; i += 4) {
        if (!pixels[i]) continue;
        const x = (i >> 2) % 600, y = Math.floor(i / 2400);
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
    }
    if (x0 <= 0 || y0 <= 0 || x1 >= 599 || y1 >= 599 || x0 > x1) throw Error('clipped or blank frame');
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    small.width = w;
    small.height = h;
    small.getContext('2d').drawImage(canvas, x0, y0, w, h, 0, 0, w, h);
    const png = small.toBuffer('image/png');
    table.push([x0 - origin, y0 - origin, w, h, 0, png.length]);
    frames.push(png);
}

function clip(name, dirs, count, draw) {
    header.push('constexpr Clip ' + name + '{' + [frames.length, dirs, count].join(',') + '};');
    for (let d = 0; d < dirs; d++) for (let f = 0; f < count; f++) draw(tau * d / dirs, f, count);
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

for (const coat of ['black', 'orange', 'panda']) {
    if (coat === 'orange') header.push('constexpr int coatOffset = ' + frames.length + ';');
    const isPanda = (coat === 'panda');
    for (const [key, dirs, count] of [
        ['walk', 16, 24], ['run', 16, 20], ['idle', 16, 6], ['stretch', 16, 8], ['pushWalk', 16, 16],
        ['pawLeft', 8, 15], ['pawRight', 8, 15], ['pawBoth', 8, 18],
        ['sit', 1, isPanda ? 32 : 18], ['lieDown', 1, 40], ['sleep', 1, 36], ['wake', 1, 26],
        ['roll', 1, 26], ['spinFall', 1, 74], ['purr360', 1, 56]
    ]) {
        const pandaClip = isPanda && PandaClips[key] ? PandaClips[key] : null;
        const c = pandaClip ? pandaClip : (key === 'pushWalk' ? { loop: true } : CatClips.clips[key]);
        clip(coat + '_' + key, dirs, count, (angle, f, n) => {
            const yaw = dirs === 1 ? -Math.PI / 4 : angle;
            const t = f / (c.loop ? n : n - 1);
            const pose = pandaClip
                ? pandaClip.pose(t)
                : (key === 'pushWalk'
                    ? makePushWalkPose(t)
                    : (key === 'stretch' ? makeStretchPose(t) : c.pose(t, yaw)));
            pose.root.yaw += yaw;
            if (key === 'sleep') pose.fx.phase = t;
            capture(g => CatRig.draw(g, pose, { coat }));
        });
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
