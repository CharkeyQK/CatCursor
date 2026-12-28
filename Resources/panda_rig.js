// Standalone 3D procedural Giant Panda "萌兰" (西直门三太子) rig & spline animation engine.
// Completely independent of CatRig's cat skeleton, IK, and SDF blob-melting.
// Styled as a soft 3D-shaded sticker mascot harmonized with CatRig's official sticker family
// (crisp #F6F6F3 border, volumetric fur lighting, soulful glossy eyes, little dark bird,
// 180° splits, belly-up sleep).
(function (global) {
    'use strict';

    const TAU = Math.PI * 2;
    const DEG = Math.PI / 180;
    const ELEV = 22 * DEG;
    const SIN_E = Math.sin(ELEV);
    const COS_E = Math.cos(ELEV);
    const OUTLINE = 3.1; // Match CatRig's exact desktop sticker outline width

    // Soft official-sticker Meng Lan palette (no harsh comic black outlines)
    const COL = {
        furHi: '#FFFDF8',
        fur: '#F3EFE5',
        furMid: '#E6DFD0',
        furShade: '#D5CBB8',
        furRim: '#C7BEB0',
        inkHi: '#343642',
        inkFur: '#1B1C21',
        inkDeep: '#111216',
        inkRim: '#4C4F5C',
        inkPad: '#545866',
        mouthLine: '#3B3634',
        nose: '#211F21',
        sticker: '#F6F6F3',
        blush: 'rgba(244, 150, 166, 0.40)',
        mouth: '#E37C8C',
        bambooHi: '#76D96C',
        bamboo: '#4AB44E',
        bambooLight: '#A9E88D',
        bambooDark: '#2F7E36',
        bambooDeep: '#225E28',
        birdHi: '#464D5E',
        birdBody: '#2B303C',
        birdDeep: '#1D212A',
        birdWing: '#586073',
        birdWingHi: '#747E96',
        birdBeakHi: '#F4CE7C',
        birdBeak: '#D9A24B',
        birdLeg: '#3E424D',
        heart: '#F26B8A',
        zzz: '#7D95B8',
        star: '#F5C542'
    };

    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const mix = (a, b, t) => a + (b - a) * t;
    const smooth = (a, b, t) => {
        const u = clamp((t - a) / (b - a), 0, 1);
        return u * u * (3 - 2 * u);
    };
    const frac = (x) => x - Math.floor(x);
    const bump = (t, c, w) => {
        const d = Math.abs(t - c) / w;
        return d >= 1 ? 0 : (1 + Math.cos(d * Math.PI)) * 0.5;
    };

    const v3 = (x, y, z) => ({ x, y, z });
    const vadd = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
    const vsub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
    const vmul = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
    const vlerp = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) });
    const vdot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
    const vcross = (a, b) => ({
        x: a.y * b.z - a.z * b.y,
        y: a.z * b.x - a.x * b.z,
        z: a.x * b.y - a.y * b.x
    });
    const vlen = (a) => Math.hypot(a.x, a.y, a.z);
    const vnrm = (a, fb = v3(0, 1, 0)) => {
        const l = vlen(a);
        return l < 1e-6 ? fb : { x: a.x / l, y: a.y / l, z: a.z / l };
    };

    // Match CatRig's 22° elevation orthographic projection
    function project(p) {
        return {
            x: p.x,
            y: p.z * SIN_E - p.y * COS_E,
            depth: p.z * COS_E + p.y * SIN_E
        };
    }

    function rotYPR(yaw, pitch, roll) {
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        const cr = Math.cos(roll), sr = Math.sin(roll);
        return (x, y, z) => {
            const x1 = x * cr - y * sr;
            const y1 = x * sr + y * cr;
            const y2 = y1 * cp - z * sp;
            const z2 = y1 * sp + z * cp;
            return v3(x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy);
        };
    }

    function makePose(overrides) {
        const p = {
            root: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, pivotY: 0 },
            pelvis: { x: 0, y: 22.0, z: -15.5, roll: 0 },
            chest: { x: 0, y: 23.5, z: 12.5, roll: 0 },
            head: { x: 0, y: 32.0, z: 22.5, yaw: 0, pitch: 0, roll: 0 },
            earL: { pitch: 0, splay: 0 },
            earR: { pitch: 0, splay: 0 },
            legFL: { x: 9.5, y: 0, z: 15.5, pad: 0 },
            legFR: { x: -9.5, y: 0, z: 15.5, pad: 0 },
            legBL: { x: 10.5, y: 0, z: -15.5, pad: 0 },
            legBR: { x: -10.5, y: 0, z: -15.5, pad: 0 },
            eyes: { open: 1, happy: 0, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
            mouth: { open: 0, smile: 0.7 },
            shadow: { alpha: 1, scale: 1 },
            fx: { bird: 0, birdPhase: 0, hearts: 0, zzz: 0, stars: 0, phase: 0, chinRest: 0 }
        };
        if (overrides) {
            for (const k in overrides) {
                if (p[k]) Object.assign(p[k], overrides[k]);
            }
        }
        return p;
    }

    function clonePose(p) {
        const out = {};
        for (const k in p) out[k] = Object.assign({}, p[k]);
        return out;
    }

    // Fritsch-Carlson monotone cubic Hermite keyframe sequence with optional per-part phase lag
    function keySeq(keyframes, partLag = {}) {
        const n = keyframes.length;
        const ts = keyframes.map((k) => k[0]);
        const keys = Object.keys(keyframes[0][1]);
        const curves = {};
        for (const part of keys) {
            curves[part] = {};
            for (const prop in keyframes[0][1][part]) {
                const vs = keyframes.map((k) => k[1][part][prop]);
                if (typeof vs[0] !== 'number') {
                    curves[part][prop] = { raw: vs };
                    continue;
                }
                const slopes = [];
                for (let i = 0; i < n - 1; i++) {
                    slopes.push((vs[i + 1] - vs[i]) / Math.max(1e-5, ts[i + 1] - ts[i]));
                }
                const m = new Array(n).fill(0);
                for (let i = 1; i < n - 1; i++) {
                    if (slopes[i - 1] * slopes[i] > 0) {
                        const h0 = ts[i] - ts[i - 1];
                        const h1 = ts[i + 1] - ts[i];
                        const w1 = 2 * h1 + h0;
                        const w2 = h1 + 2 * h0;
                        m[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
                    }
                }
                curves[part][prop] = { vs, m };
            }
        }

        function sample(c, u) {
            if (c.raw) {
                let idx = 0;
                while (idx < n - 1 && u >= ts[idx + 1]) idx++;
                return c.raw[idx];
            }
            let i = 0;
            while (i < n - 2 && u >= ts[i + 1]) i++;
            const h = Math.max(1e-5, ts[i + 1] - ts[i]);
            const s = clamp((u - ts[i]) / h, 0, 1);
            const s2 = s * s;
            const s3 = s2 * s;
            return (
                (2 * s3 - 3 * s2 + 1) * c.vs[i] +
                (s3 - 2 * s2 + s) * h * c.m[i] +
                (-2 * s3 + 3 * s2) * c.vs[i + 1] +
                (s3 - s2) * h * c.m[i + 1]
            );
        }

        return (t) => {
            const out = {};
            for (const part of keys) {
                const lag = partLag[part] || 0;
                const u = lag ? clamp(t - lag * smooth(0, 3 * lag, t) * (1 - smooth(1 - 3 * lag, 1, t)), 0, 1) : clamp(t, 0, 1);
                out[part] = {};
                for (const prop in curves[part]) {
                    out[part][prop] = sample(curves[part][prop], u);
                }
            }
            return out;
        };
    }

    // Two-bone 3D IK with bear-like knee/elbow bending
    function solve2Bone(root, target, l1, l2, pole) {
        const dVec = vsub(target, root);
        const rawDist = vlen(dVec);
        const maxD = (l1 + l2) * 0.992;
        const minD = Math.abs(l1 - l2) + 0.5;
        const dist = clamp(rawDist, minD, maxD);
        const dir = vnrm(dVec, v3(0, -1, 0));
        const end = vadd(root, vmul(dir, dist));
        const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
        const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
        let perp = vsub(pole, vmul(dir, vdot(pole, dir)));
        perp = vnrm(perp, v3(0, 0, 1));
        const mid = vadd(root, vadd(vmul(dir, l1 * cosA), vmul(perp, l1 * sinA)));
        return { root, mid, end };
    }

    function solveRig(pose) {
        const r = pose.root;
        const rotR = rotYPR(r.yaw, r.pitch, r.roll);
        const pv = r.pivotY || 0;
        const toWorld = (p) => {
            const q = rotR(p.x, p.y - pv, p.z);
            return v3(q.x + r.x, q.y + pv + r.y, q.z + r.z);
        };
        const dirWorld = (d) => vnrm(rotR(d.x, d.y, d.z));

        const pelvLocal = v3(pose.pelvis.x, pose.pelvis.y, pose.pelvis.z);
        const chstLocal = v3(pose.chest.x, pose.chest.y, pose.chest.z);
        const spineDir = vnrm(vsub(chstLocal, pelvLocal), v3(0, 0, 1));
        const fwdHoriz = vnrm(v3(spineDir.x, 0, spineDir.z), v3(0, 0, 1));
        const sideAxis = v3(fwdHoriz.z, 0, -fwdHoriz.x);

        const pelvis = toWorld(pelvLocal);
        const chest = toWorld(chstLocal);
        // Slightly arched panda back in local space so rotations (roll/spinFall) carry the curve
        const midLocal = vadd(vlerp(pelvLocal, chstLocal, 0.48), v3(0, 1.8, 0));
        const mid = toWorld(midLocal);

        // Head orientation relative to root
        const rotH = rotYPR(r.yaw + pose.head.yaw, r.pitch + pose.head.pitch, r.roll + pose.head.roll);
        const hx = rotH(1, 0, 0);
        const hy = rotH(0, 1, 0);
        const hz = rotH(0, 0, 1);
        const head = toWorld(v3(pose.head.x, pose.head.y, pose.head.z));
        const hp = (x, y, z) => v3(
            head.x + hx.x * x + hy.x * y + hz.x * z,
            head.y + hx.y * x + hy.y * y + hz.y * z,
            head.z + hx.z * x + hy.z * y + hz.z * z
        );

        const buildLeg = (key, isFront, sideSign) => {
            const lp = pose[key];
            const base = isFront ? chstLocal : pelvLocal;
            const roll = isFront ? (pose.chest.roll || 0) : (pose.pelvis.roll || 0);
            const cr = Math.cos(roll), sr = Math.sin(roll);
            const sx = sideSign * (isFront ? 9.6 : 10.6);
            const sy = isFront ? -2.8 : -2.6;
            const ox = sx * cr - sy * sr;
            const oy = sx * sr + sy * cr;
            const hipLocal = vadd(vadd(base, vmul(sideAxis, ox)), v3(0, oy, 0));
            const pawLocal = v3(lp.x, lp.y + 4.8, lp.z);
            // Adaptive soft IK leg compression: full expressive reach when extended (>=18),
            // gently tucked when paws lift close to body so elbows/knees never spike out.
            const baseL1 = isFront ? 10.2 : 10.6;
            const baseL2 = isFront ? 9.8 : 10.2;
            const rawDist = vlen(vsub(pawLocal, hipLocal));
            const eff = mix(0.76, 1.0, smooth(8, 18, rawDist));
            // Softer plantigrade bear pole: tracks smoothly under the chubby body
            const poleLocal = isFront
                ? vadd(vmul(fwdHoriz, -0.45), vadd(vmul(sideAxis, sideSign * 0.65), v3(0, 0.18, 0)))
                : vadd(vmul(fwdHoriz, 0.55), vadd(vmul(sideAxis, sideSign * 0.70), v3(0, 0.18, 0)));
            const ik = solve2Bone(hipLocal, pawLocal, baseL1 * eff, baseL2 * eff, vnrm(poleLocal));
            return {
                hip: toWorld(ik.root),
                knee: toWorld(ik.mid),
                paw: toWorld(ik.end),
                pad: lp.pad || 0,
                isFront
            };
        };

        const earPos = (side, ep) => {
            const p = (ep && ep.pitch) || 0;
            const s = (ep && ep.splay) || 0;
            return hp(side * (14.4 + s * 1.6), 16.4 - p * 1.6, -2.6 - p * 1.4);
        };

        const tail = toWorld(vadd(pelvLocal, vadd(vmul(fwdHoriz, -14.8), v3(0, 1.5, 0))));
        const neck = vlerp(chest, head, 0.42);
        const bellyFront = vlerp(pelvis, chest, 0.68);

        return {
            pelvis, mid, bellyFront, chest, neck, head,
            hx, hy, hz, hp, toWorld, dirWorld,
            tail,
            earL: earPos(1, pose.earL),
            earR: earPos(-1, pose.earR),
            legFL: buildLeg('legFL', true, 1),
            legFR: buildLeg('legFR', true, -1),
            legBL: buildLeg('legBL', false, 1),
            legBR: buildLeg('legBR', false, -1)
        };
    }

    // Helper: compute screen-space capsule path
    function pathCapsule(ctx, p0, p1, r0, r1) {
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const len = Math.hypot(dx, dy);
        ctx.beginPath();
        if (len < 0.05) {
            ctx.arc(p0.x, p0.y, Math.max(r0, r1), 0, TAU);
            return;
        }
        const a0 = Math.atan2(dy, dx);
        const sinT = clamp((r0 - r1) / len, -0.95, 0.95);
        const spread = Math.acos(sinT);
        ctx.arc(p0.x, p0.y, r0, a0 + spread, a0 - spread, false);
        ctx.arc(p1.x, p1.y, r1, a0 - spread, a0 + spread, false);
        ctx.closePath();
    }

    // ---- Smooth-Union 2D SDF + Marching Squares + Chaikin Smoothing Engine ----
    const smin = (a, b, k) => {
        const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
        return mix(b, a, h) - k * h * (1 - h);
    };

    const sdfCircle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;

    const sdfCapsule = (x, y, ax, ay, bx, by, ra, rb) => {
        const pax = x - ax, pay = y - ay;
        const bax = bx - ax, bay = by - ay;
        const ba2 = bax * bax + bay * bay;
        const h = ba2 < 1e-6 ? 0 : clamp((pax * bax + pay * bay) / ba2, 0, 1);
        const dx = pax - bax * h, dy = pay - bay * h;
        return Math.hypot(dx, dy) - (ra + (rb - ra) * h);
    };

    // Exact 2D screen-space projected ellipse parameters via 2x2 covariance eigendecomposition
    function projectEllipsoid2D(center, axX, axY, axZ, rx, ry, rz) {
        const c = project(center);
        const v0 = project(axX);
        const v1 = project(axY);
        const v2 = project(axZ);
        const x0 = v0.x * rx, y0 = v0.y * rx;
        const x1 = v1.x * ry, y1 = v1.y * ry;
        const x2 = v2.x * rz, y2 = v2.y * rz;
        const A = x0 * x0 + x1 * x1 + x2 * x2;
        const B = x0 * y0 + x1 * y1 + x2 * y2;
        const C = y0 * y0 + y1 * y1 + y2 * y2;
        const tr = A + C;
        const diff = A - C;
        const disc = Math.sqrt(diff * diff + 4 * B * B);
        const a = Math.sqrt(Math.max(1e-4, 0.5 * (tr + disc)));
        const b = Math.sqrt(Math.max(1e-4, 0.5 * (tr - disc)));
        const theta = 0.5 * Math.atan2(2 * B, diff);
        const cs = Math.cos(theta), sn = Math.sin(theta);
        const invA = 1 / a, invB = 1 / b;
        return {
            cx: c.x, cy: c.y, a, b, cs, sn,
            invA, invB, invA2: invA * invA, invB2: invB * invB,
            maxR: Math.max(a, b)
        };
    }

    // Fast exact-like ellipse SDF (Inigo Quilez)
    function sdfEllipse2D(x, y, e) {
        const dx = x - e.cx, dy = y - e.cy;
        const px = dx * e.cs + dy * e.sn;
        const py = -dx * e.sn + dy * e.cs;
        const k0 = Math.hypot(px * e.invA, py * e.invB);
        if (k0 < 1e-5) return -Math.min(e.a, e.b);
        const k1 = Math.hypot(px * e.invA2, py * e.invB2);
        return (k0 * (k0 - 1)) / Math.max(1e-5, k1);
    }

    // Marching Squares contour extraction with consistent winding (inside < 0 on RIGHT) + Chaikin smoothing
    function traceSDFLoops(fn, x0, y0, x1, y1, step, iso) {
        const pad = step * 2.5;
        const gx0 = Math.floor((x0 - pad) / step) * step;
        const gy0 = Math.floor((y0 - pad) / step) * step;
        const cols = Math.max(2, Math.ceil((x1 + pad - gx0) / step));
        const rows = Math.max(2, Math.ceil((y1 + pad - gy0) / step));
        const stride = cols + 1;
        const vals = new Float32Array((rows + 1) * stride);
        for (let iy = 0; iy <= rows; iy++) {
            const y = gy0 + iy * step;
            const rowOff = iy * stride;
            for (let ix = 0; ix <= cols; ix++) {
                const onBorder = (ix === 0 || iy === 0 || ix === cols || iy === rows);
                const v = fn(gx0 + ix * step, y) - iso;
                vals[rowOff + ix] = onBorder ? Math.max(v, 0.5) : v;
            }
        }
        const nextMap = new Map();
        const edgePos = (key) => {
            const isV = key & 1;
            const cell = key >> 1;
            const ix = cell % stride;
            const iy = (cell - ix) / stride;
            if (isV) {
                const v0 = vals[iy * stride + ix];
                const v1 = vals[(iy + 1) * stride + ix];
                const t = clamp(v0 / ((v0 - v1) || 1e-6), 0, 1);
                return [gx0 + ix * step, gy0 + (iy + t) * step];
            }
            const v0 = vals[iy * stride + ix];
            const v1 = vals[iy * stride + ix + 1];
            const t = clamp(v0 / ((v0 - v1) || 1e-6), 0, 1);
            return [gx0 + (ix + t) * step, gy0 + iy * step];
        };
        const addSeg = (a, b) => { nextMap.set(a, b); };
        for (let iy = 0; iy < rows; iy++) {
            const r0 = iy * stride;
            const r1 = r0 + stride;
            for (let ix = 0; ix < cols; ix++) {
                const v0 = vals[r0 + ix];
                const v1 = vals[r0 + ix + 1];
                const v2 = vals[r1 + ix + 1];
                const v3 = vals[r1 + ix];
                const mask = (v0 < 0 ? 1 : 0) | (v1 < 0 ? 2 : 0) | (v2 < 0 ? 4 : 0) | (v3 < 0 ? 8 : 0);
                if (mask === 0 || mask === 15) continue;
                const e0 = (r0 + ix) * 2;
                const e1 = (r0 + ix + 1) * 2 + 1;
                const e2 = (r1 + ix) * 2;
                const e3 = (r0 + ix) * 2 + 1;
                switch (mask) {
                    case 1: addSeg(e0, e3); break;
                    case 2: addSeg(e1, e0); break;
                    case 3: addSeg(e1, e3); break;
                    case 4: addSeg(e2, e1); break;
                    case 5:
                        if (v0 + v1 + v2 + v3 < 0) { addSeg(e0, e1); addSeg(e2, e3); }
                        else { addSeg(e0, e3); addSeg(e2, e1); }
                        break;
                    case 6: addSeg(e2, e0); break;
                    case 7: addSeg(e2, e3); break;
                    case 8: addSeg(e3, e2); break;
                    case 9: addSeg(e0, e2); break;
                    case 10:
                        if (v0 + v1 + v2 + v3 < 0) { addSeg(e1, e2); addSeg(e3, e0); }
                        else { addSeg(e1, e0); addSeg(e3, e2); }
                        break;
                    case 11: addSeg(e1, e2); break;
                    case 12: addSeg(e3, e1); break;
                    case 13: addSeg(e0, e1); break;
                    case 14: addSeg(e3, e0); break;
                }
            }
        }
        const loops = [];
        const visited = new Set();
        for (const startKey of nextMap.keys()) {
            if (visited.has(startKey)) continue;
            const raw = [];
            let cur = startKey;
            let guard = 0;
            while (cur !== undefined && !visited.has(cur) && guard++ < 4000) {
                visited.add(cur);
                raw.push(edgePos(cur));
                cur = nextMap.get(cur);
            }
            if (raw.length < 3) continue;
            if (raw.length >= 4) {
                const sm = new Array(raw.length * 2);
                for (let i = 0; i < raw.length; i++) {
                    const p0 = raw[i];
                    const p1 = raw[(i + 1) % raw.length];
                    sm[i * 2] = [p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25];
                    sm[i * 2 + 1] = [p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75];
                }
                loops.push(sm);
            } else {
                loops.push(raw);
            }
        }
        return loops;
    }

    function pathLoops(ctx, loops) {
        ctx.beginPath();
        for (let l = 0; l < loops.length; l++) {
            const pts = loops[l];
            if (pts.length < 3) continue;
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.closePath();
        }
    }

    // Helper: project a 3D ellipsoid silhouette outline
    function pathEllipsoid(ctx, center, axX, axY, axZ, rx, ry, rz, pad = 0) {
        const cx = project(center);
        const ex = project(axX);
        const ey = project(axY);
        const ez = project(axZ);
        const cols = [ex, ey, ez];
        const rs = [rx + pad, ry + pad, rz + pad];
        ctx.beginPath();
        const steps = 32;
        for (let i = 0; i <= steps; i++) {
            const a = (i / steps) * TAU;
            const ca = Math.cos(a), sa = Math.sin(a);
            let q = 0;
            const w = cols.map((c, j) => {
                const v = (c.x * ca + c.y * sa) * rs[j];
                q += v * v;
                return v;
            });
            const inv = 1 / Math.sqrt(Math.max(1e-6, q));
            let px = 0, py = 0;
            for (let j = 0; j < 3; j++) {
                px += cols[j].x * rs[j] * w[j] * inv;
                py += cols[j].y * rs[j] * w[j] * inv;
            }
            if (i === 0) ctx.moveTo(cx.x + px, cx.y + py);
            else ctx.lineTo(cx.x + px, cx.y + py);
        }
        ctx.closePath();
    }

    // Project a point on the 3D head ellipsoid surface with visibility fade
    function headDecal(rig, az, el) {
        const rx = 23.0, ry = 19.6, rz = 20.2;
        const dx = Math.sin(az) * Math.cos(el);
        const dy = Math.sin(el);
        const dz = Math.cos(az) * Math.cos(el);
        const sc = 1 / Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2 + (dz / rz) ** 2);
        const bx = dx * sc, by = dy * sc, bz = dz * sc;
        const nLocal = vnrm(v3(bx / (rx * rx), by / (ry * ry), bz / (rz * rz)));
        const tU = vnrm(v3(nLocal.z, 0, -nLocal.x), v3(1, 0, 0));
        const tV = vcross(nLocal, tU);
        return (u, v) => {
            let qx = bx + tU.x * u + tV.x * v;
            let qy = by + tU.y * u + tV.y * v;
            let qz = bz + tU.z * u + tV.z * v;
            const s = 1 / Math.sqrt((qx / rx) ** 2 + (qy / ry) ** 2 + (qz / rz) ** 2);
            qx *= s; qy *= s; qz *= s;
            const n = vnrm(v3(qx / (rx * rx), qy / (ry * ry), qz / (rz * rz)));
            const nw = v3(
                rig.hx.x * n.x + rig.hy.x * n.y + rig.hz.x * n.z,
                rig.hx.y * n.x + rig.hy.y * n.y + rig.hz.y * n.z,
                rig.hx.z * n.x + rig.hy.z * n.y + rig.hz.z * n.z
            );
            const f = nw.z * COS_E + nw.y * SIN_E;
            const wp = rig.hp(qx, qy, qz);
            const sp = project(wp);
            return { x: sp.x, y: sp.y, f, ok: f > -0.15 };
        };
    }

    function drawDecalOval(ctx, dec, rx, ry, rot, fill) {
        const cr = Math.cos(rot), sr = Math.sin(rot);
        ctx.fillStyle = fill;
        ctx.beginPath();
        let on = false;
        const steps = 24;
        for (let i = 0; i <= steps; i++) {
            const a = (i / steps) * TAU;
            const ex = Math.cos(a) * rx;
            const ey = Math.sin(a) * ry;
            const pt = dec(ex * cr - ey * sr, ex * sr + ey * cr);
            if (!pt.ok) continue;
            if (!on) { ctx.moveTo(pt.x, pt.y); on = true; }
            else ctx.lineTo(pt.x, pt.y);
        }
        if (on) { ctx.closePath(); ctx.fill(); }
    }

    function drawShadow(ctx, rig, pose) {
        const alpha = clamp((pose.shadow && pose.shadow.alpha != null ? pose.shadow.alpha : 1), 0, 1) * 0.16;
        if (alpha < 0.005) return;
        const pMid = project(v3(rig.mid.x, 0, rig.mid.z));
        const pH = project(v3(rig.head.x, 0, rig.head.z));
        const cx = pMid.x * 0.65 + pH.x * 0.35 + 2.5;
        const cy = pMid.y * 0.65 + pH.y * 0.35 + 3.0;
        const rx = 36 * (pose.shadow.scale || 1);
        const ry = rx * SIN_E * 1.15;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / rx);
        const sg = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
        sg.addColorStop(0, 'rgba(0,0,0,' + alpha.toFixed(4) + ')');
        sg.addColorStop(0.5, 'rgba(0,0,0,' + (alpha * 0.45).toFixed(4) + ')');
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, TAU);
        ctx.fill();
        ctx.restore();

        // Smooth radial contact shadow beneath the little dark bird when resting
        const fx = pose.fx || {};
        if ((fx.bird || 0) > 0.02) {
            const pHead = project(rig.head);
            const bx = pHead.x - 35.0;
            const by = pHead.y + 26.2;
            const ba = clamp(fx.bird, 0, 1) * alpha * 0.85;
            ctx.save();
            ctx.translate(bx, by);
            ctx.scale(1, 0.32);
            const bg = ctx.createRadialGradient(0, 0, 1.0, 0, 0, 11.5);
            bg.addColorStop(0, 'rgba(0,0,0,' + ba.toFixed(4) + ')');
            bg.addColorStop(0.55, 'rgba(0,0,0,' + (ba * 0.4).toFixed(4) + ')');
            bg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = bg;
            ctx.beginPath();
            ctx.arc(0, 0, 11.5, 0, TAU);
            ctx.fill();
            ctx.restore();
        }
    }

    // Little dark bird companion (Beijing Zoo "鸟类饲养员" resting scene) — soft sticker harmony
    function drawBird(ctx, x, y, phase, stickerMode, alpha) {
        const hop = Math.abs(Math.sin(phase * TAU * 2)) * 2.6;
        const tilt = Math.sin(phase * TAU) * 0.14;
        const flutter = Math.max(0, Math.sin(phase * TAU * 4)) * 0.25;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(x, y - hop);
        ctx.rotate(tilt);

        if (stickerMode) {
            ctx.fillStyle = COL.sticker;
            ctx.strokeStyle = COL.sticker;
            ctx.lineWidth = OUTLINE * 2;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';

            // Tail sticker silhouette
            ctx.beginPath();
            ctx.moveTo(-6, 1);
            ctx.lineTo(-14.5, -2.5);
            ctx.lineTo(-12.5, 3.8);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Beak sticker silhouette
            ctx.beginPath();
            ctx.moveTo(7.5, -2.2);
            ctx.lineTo(13.2, -0.6);
            ctx.lineTo(7.5, 1.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Body sticker silhouette
            ctx.beginPath();
            ctx.ellipse(0, 0, 8.8 + OUTLINE, 7.2 + OUTLINE, -0.1, 0, TAU);
            ctx.fill();

            // Slight leg backing cushion
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(-2.5, 5.5); ctx.lineTo(-3.2, 9.5 + hop * 0.3); ctx.lineTo(-0.8, 9.5 + hop * 0.3);
            ctx.moveTo(2.0, 5.5); ctx.lineTo(1.8, 9.5 + hop * 0.3); ctx.lineTo(4.2, 9.5 + hop * 0.3);
            ctx.stroke();
            ctx.restore();
            return;
        }

        // Delicate legs
        ctx.strokeStyle = COL.birdLeg;
        ctx.lineWidth = 1.25;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-2.5, 5.5); ctx.lineTo(-3.2, 9.5 + hop * 0.3); ctx.lineTo(-0.8, 9.5 + hop * 0.3);
        ctx.moveTo(2.0, 5.5); ctx.lineTo(1.8, 9.5 + hop * 0.3); ctx.lineTo(4.2, 9.5 + hop * 0.3);
        ctx.stroke();

        // Tail feathers pointing left (soft volumetric gradient)
        const tailGrad = ctx.createLinearGradient(-14.5, -2.5, -6, 3.8);
        tailGrad.addColorStop(0, COL.birdHi);
        tailGrad.addColorStop(0.55, COL.birdBody);
        tailGrad.addColorStop(1, COL.birdDeep);
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.moveTo(-5.8, 0.8);
        ctx.lineTo(-14.5, -2.5);
        ctx.lineTo(-12.5, 3.8);
        ctx.closePath();
        ctx.fill();

        // Golden beak pointing right (toward Meng Lan)
        const beakGrad = ctx.createLinearGradient(7.5, -2.2, 13.2, 1.5);
        beakGrad.addColorStop(0, COL.birdBeakHi);
        beakGrad.addColorStop(1, COL.birdBeak);
        ctx.fillStyle = beakGrad;
        ctx.beginPath();
        ctx.moveTo(7.4, -2.2);
        ctx.lineTo(13.2, -0.6);
        ctx.lineTo(7.4, 1.5);
        ctx.closePath();
        ctx.fill();

        // Plump round little bird body (3D radial shading)
        const bodyGrad = ctx.createRadialGradient(-2.4, -3.2, 1.0, 0, 0.4, 10.2);
        bodyGrad.addColorStop(0, COL.birdHi);
        bodyGrad.addColorStop(0.55, COL.birdBody);
        bodyGrad.addColorStop(1, COL.birdDeep);
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, 8.9, 7.3, -0.1, 0, TAU);
        ctx.fill();

        // Soft wing with delicate upper rim highlight
        ctx.save();
        ctx.translate(-2.0, 1.0);
        ctx.rotate(-0.2 - flutter);
        const wingGrad = ctx.createRadialGradient(-0.8, -1.6, 0.5, 0, 0.4, 5.8);
        wingGrad.addColorStop(0, COL.birdWingHi);
        wingGrad.addColorStop(0.45, COL.birdWing);
        wingGrad.addColorStop(1, COL.birdBody);
        ctx.fillStyle = wingGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.3, 3.5, 0, 0, TAU);
        ctx.fill();
        // Delicate top rim highlight
        ctx.strokeStyle = 'rgba(202, 212, 232, 0.36)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.9, 3.1, 0, -Math.PI * 0.9, -Math.PI * 0.15);
        ctx.stroke();
        ctx.restore();

        // Bright glossy curious eye
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(4.0, -2.2, 1.85, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#111216';
        ctx.beginPath();
        ctx.arc(4.25, -2.15, 1.15, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(4.65, -2.6, 0.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath();
        ctx.arc(3.85, -1.75, 0.25, 0, TAU);
        ctx.fill();

        ctx.restore();
    }

    function drawFx(ctx, rig, pose) {
        const fx = pose.fx || {};
        const pHead = project(rig.head);
        const ph = fx.phase || 0;

        if (fx.hearts > 0.05) {
            ctx.save();
            const count = 3;
            for (let i = 0; i < count; i++) {
                const u = frac(ph * 1.1 + i / count);
                const a = smooth(0, 0.18, u) * (1 - smooth(0.68, 1, u)) * fx.hearts;
                const hx = pHead.x + (i - 1) * 14 + Math.sin(u * TAU + i) * 4;
                const hy = pHead.y - 26 - u * 26;
                const s = 0.72 + Math.sin(u * Math.PI) * 0.35;
                ctx.save();
                ctx.globalAlpha = a;
                ctx.translate(hx, hy);
                ctx.scale(s, s);
                ctx.fillStyle = COL.sticker;
                ctx.beginPath();
                ctx.moveTo(0, 4);
                ctx.bezierCurveTo(-9, -2, -9, -10, 0, -4);
                ctx.bezierCurveTo(9, -10, 9, -2, 0, 4);
                ctx.fill();
                ctx.fillStyle = COL.heart;
                ctx.beginPath();
                ctx.moveTo(0, 2.5);
                ctx.bezierCurveTo(-6.5, -1.5, -6.5, -7.5, 0, -3);
                ctx.bezierCurveTo(6.5, -7.5, 6.5, -1.5, 0, 2.5);
                ctx.fill();
                ctx.restore();
            }
            ctx.restore();
        }

        if (fx.zzz > 0.05) {
            ctx.save();
            ctx.font = 'bold 11px sans-serif';
            ctx.textAlign = 'center';
            for (let i = 0; i < 3; i++) {
                const u = frac(ph + i / 3);
                const a = smooth(0, 0.15, u) * (1 - smooth(0.7, 1, u)) * fx.zzz;
                const zx = pHead.x + 16 + u * 18 + Math.sin(u * TAU + i) * 3;
                const zy = pHead.y - 18 - u * 28;
                const s = 0.7 + u * 0.55;
                ctx.save();
                ctx.globalAlpha = a;
                ctx.translate(zx, zy);
                ctx.scale(s, s);
                ctx.lineWidth = 3.2;
                ctx.strokeStyle = COL.sticker;
                ctx.strokeText('z', 0, 0);
                ctx.fillStyle = COL.zzz;
                ctx.fillText('z', 0, 0);
                ctx.restore();
            }
            ctx.restore();
        }

        if (fx.stars > 0.05) {
            ctx.save();
            for (let i = 0; i < 3; i++) {
                const a = ph * TAU * 1.4 + (i * TAU) / 3;
                const sx = pHead.x + Math.cos(a) * 20;
                const sy = pHead.y - 26 + Math.sin(a) * 5;
                ctx.save();
                ctx.globalAlpha = fx.stars;
                ctx.translate(sx, sy);
                ctx.fillStyle = COL.star;
                ctx.strokeStyle = COL.sticker;
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                for (let k = 0; k < 10; k++) {
                    const r = k % 2 === 0 ? 5.2 : 2.3;
                    const ka = (k / 10) * TAU - Math.PI / 2;
                    if (k === 0) ctx.moveTo(Math.cos(ka) * r, Math.sin(ka) * r);
                    else ctx.lineTo(Math.cos(ka) * r, Math.sin(ka) * r);
                }
                ctx.closePath();
                ctx.stroke();
                ctx.fill();
                ctx.restore();
            }
            ctx.restore();
        }
    }

    function drawFace(ctx, rig, pose) {
        const eyes = pose.eyes || {};
        const open = clamp(eyes.open == null ? 1 : eyes.open, 0, 1.2);
        const happy = clamp(eyes.happy || 0, 0, 1);
        const dizzy = clamp(eyes.dizzy || 0, 0, 1);
        const lookX = clamp(eyes.lookX || 0, -1, 1) * 0.08;
        const lookY = clamp(eyes.lookY || 0, -1, 1) * 0.08;

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Soft plush tilted charcoal eye patches + feathered edge halo + radial peach blush
        for (const side of [1, -1]) {
            const decPatch = headDecal(rig, side * 0.48, 0.14);
            const vis = smooth(0.0, 0.20, decPatch(0, 0).f);
            if (vis > 0.01) {
                ctx.save();
                ctx.globalAlpha = vis;
                // Soft fur-edge halo so dark patch blends gently into warm cream fur
                drawDecalOval(ctx, decPatch, 7.9, 6.3, side * 0.30, 'rgba(27, 28, 33, 0.16)');
                drawDecalOval(ctx, decPatch, 7.2, 5.6, side * 0.30, '#1B1C20');
                ctx.restore();
            }
            const decBlush = headDecal(rig, side * 0.62, -0.14);
            const bCenter = decBlush(0, 0);
            const bVis = smooth(0.06, 0.26, bCenter.f);
            if (bVis > 0.01) {
                ctx.save();
                ctx.globalAlpha = bVis;
                const bRight = decBlush(4.6, 0);
                const bDown = decBlush(0, 2.8);
                const bRx = Math.max(2.0, Math.hypot(bRight.x - bCenter.x, bRight.y - bCenter.y));
                const bRy = Math.max(1.4, Math.hypot(bDown.x - bCenter.x, bDown.y - bCenter.y));
                const bAng = Math.atan2(bRight.y - bCenter.y, bRight.x - bCenter.x);
                ctx.translate(bCenter.x, bCenter.y);
                ctx.rotate(bAng);
                ctx.scale(1, bRy / bRx);
                const blushGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, bRx);
                blushGrad.addColorStop(0, 'rgba(244, 150, 166, 0.38)');
                blushGrad.addColorStop(0.6, 'rgba(244, 150, 166, 0.16)');
                blushGrad.addColorStop(1, 'rgba(244, 150, 166, 0)');
                ctx.fillStyle = blushGrad;
                ctx.beginPath();
                ctx.arc(0, 0, bRx, 0, TAU);
                ctx.fill();
                ctx.restore();
            }
        }

        // Soulful glossy Meng Lan eyes (specular shader look)
        for (const side of [1, -1]) {
            const dec = headDecal(rig, side * 0.46 + lookX, 0.16 + lookY);
            const c = dec(0, 0);
            const vis = smooth(0.04, 0.22, c.f);
            if (vis <= 0.01) continue;
            ctx.save();
            ctx.globalAlpha = vis;
            if (dizzy > 0.5) {
                ctx.strokeStyle = '#FFFFFF';
                ctx.lineWidth = 1.45;
                ctx.beginPath();
                const ph = (eyes.phase || 0) * side;
                for (let i = 0; i <= 24; i++) {
                    const u = i / 24;
                    const a = u * TAU * 2.0 + ph;
                    const r = 3.8 * (0.08 + 0.92 * u);
                    const pt = dec(Math.cos(a) * r * side, Math.sin(a) * r);
                    if (i === 0) ctx.moveTo(pt.x, pt.y);
                    else ctx.lineTo(pt.x, pt.y);
                }
                ctx.stroke();
            } else if (happy > 0.45) {
                ctx.strokeStyle = '#FFFFFF';
                ctx.lineWidth = 1.7;
                ctx.beginPath();
                for (let i = 0; i <= 12; i++) {
                    const t = (i / 12) * 2 - 1;
                    const pt = dec(t * 3.1, (1 - t * t) * 2.3 - 0.7);
                    if (i === 0) ctx.moveTo(pt.x, pt.y);
                    else ctx.lineTo(pt.x, pt.y);
                }
                ctx.stroke();
            } else if (open < 0.35) {
                ctx.strokeStyle = '#FFFFFF';
                ctx.lineWidth = 1.65;
                ctx.beginPath();
                for (let i = 0; i <= 12; i++) {
                    const t = (i / 12) * 2 - 1;
                    const pt = dec(t * 3.1, -(1 - t * t) * 2.0 + 0.5);
                    if (i === 0) ctx.moveTo(pt.x, pt.y);
                    else ctx.lineTo(pt.x, pt.y);
                }
                ctx.stroke();
            } else {
                // Crisp white outer catchlight rim + deep glossy iris + warm lower iris glow
                drawDecalOval(ctx, dec, 2.75, 2.85, 0, '#FFFFFF');
                drawDecalOval(ctx, dec, 2.15, 2.25, 0, '#101114');
                const glowPt = dec(0, -0.85);
                if (glowPt.ok) {
                    const irisGlow = ctx.createRadialGradient(glowPt.x, glowPt.y, 0.1, glowPt.x, glowPt.y, 1.85);
                    irisGlow.addColorStop(0, 'rgba(120, 88, 56, 0.36)');
                    irisGlow.addColorStop(1, 'rgba(120, 88, 56, 0)');
                    ctx.fillStyle = irisGlow;
                    ctx.beginPath();
                    ctx.arc(glowPt.x, glowPt.y, 1.85, 0, TAU);
                    ctx.fill();
                }
                // Primary upper-left white specular glint
                const g1 = dec(-0.82 * side, 0.92);
                if (g1.ok) {
                    ctx.fillStyle = '#FFFFFF';
                    ctx.beginPath();
                    ctx.arc(g1.x, g1.y, 1.05, 0, TAU);
                    ctx.fill();
                }
                // Tiny secondary lower-right glint
                const g2 = dec(0.76 * side, -0.78);
                if (g2.ok) {
                    ctx.fillStyle = 'rgba(255,255,255,0.86)';
                    ctx.beginPath();
                    ctx.arc(g2.x, g2.y, 0.45, 0, TAU);
                    ctx.fill();
                }
            }
            ctx.restore();
        }

        // Glossy 3D button nose + soft smile line / happy open tongue
        const noseCheck = headDecal(rig, 0, -0.14)(0, 0).f;
        if (noseCheck > -0.35) {
            const vis = smooth(-0.35, -0.05, noseCheck);
            const pNose = project(rig.hp(0, -3.2, 23.0));
            const pMouthC = project(rig.hp(0, -5.8, 22.6));
            const pMouthL = project(rig.hp(3.6, -6.1, 21.2));
            const pMouthR = project(rig.hp(-3.6, -6.1, 21.2));

            ctx.save();
            ctx.globalAlpha = vis;

            // Glossy 3D button nose
            const noseGrad = ctx.createRadialGradient(pNose.x - 1.0, pNose.y - 0.9, 0.3, pNose.x, pNose.y, 3.6);
            noseGrad.addColorStop(0, '#444148');
            noseGrad.addColorStop(0.5, COL.nose);
            noseGrad.addColorStop(1, '#121114');
            ctx.fillStyle = noseGrad;
            ctx.beginPath();
            ctx.ellipse(pNose.x, pNose.y, 3.45, 2.35, 0, 0, TAU);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.72)';
            ctx.beginPath();
            ctx.ellipse(pNose.x - 1.05, pNose.y - 0.72, 1.0, 0.5, -0.3, 0, TAU);
            ctx.fill();

            const mouthOpen = clamp((pose.mouth && pose.mouth.open) || 0, 0, 1);
            if (mouthOpen > 0.14) {
                ctx.fillStyle = '#2B1F22';
                ctx.beginPath();
                ctx.ellipse(pMouthC.x, pMouthC.y + 1.5, 3.0, 1.6 + mouthOpen * 2.1, 0, 0, TAU);
                ctx.fill();
                ctx.fillStyle = COL.mouth;
                ctx.beginPath();
                ctx.ellipse(pMouthC.x, pMouthC.y + 2.0, 2.1, 0.9 + mouthOpen * 1.45, 0, 0, TAU);
                ctx.fill();
            }

            ctx.strokeStyle = COL.mouthLine;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(pNose.x, pNose.y + 1.7);
            ctx.lineTo(pMouthC.x, pMouthC.y);
            ctx.quadraticCurveTo((pMouthC.x + pMouthL.x) * 0.5, pMouthC.y + 2.0, pMouthL.x, pMouthL.y);
            ctx.moveTo(pMouthC.x, pMouthC.y);
            ctx.quadraticCurveTo((pMouthC.x + pMouthR.x) * 0.5, pMouthC.y + 2.0, pMouthR.x, pMouthR.y);
            ctx.stroke();

            ctx.restore();
        }

        ctx.restore();
    }

    // Color-coded skeletal overlay matching cat-cursor-xi.vercel.app/#sheet
    function drawBones(ctx, rig) {
        const seg = (a, b, col) => {
            const pa = project(a);
            const pb = project(b);
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.stroke();
        };
        const dot = (p, col) => {
            const pp = project(p);
            ctx.fillStyle = col;
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.arc(pp.x, pp.y, 2.4, 0, TAU);
            ctx.fill();
            ctx.stroke();
        };
        const snoutTip = rig.hp(0, -3.2, 22);

        ctx.save();
        // Purple: tail
        seg(rig.pelvis, rig.tail, '#9B59B6');
        // Yellow: spine chain
        seg(rig.pelvis, rig.mid, '#F1C40F');
        seg(rig.mid, rig.chest, '#F1C40F');
        seg(rig.chest, rig.neck, '#F1C40F');
        seg(rig.neck, rig.head, '#F1C40F');
        // Green: head-to-ears + forward snout marker
        seg(rig.head, rig.earL, '#2ECC71');
        seg(rig.head, rig.earR, '#2ECC71');
        seg(rig.head, snoutTip, '#2ECC71');
        // Red: front legs
        for (const leg of [rig.legFL, rig.legFR]) {
            seg(leg.hip, leg.knee, '#E74C3C');
            seg(leg.knee, leg.paw, '#E74C3C');
        }
        // Blue: back legs
        for (const leg of [rig.legBL, rig.legBR]) {
            seg(leg.hip, leg.knee, '#3498DB');
            seg(leg.knee, leg.paw, '#3498DB');
        }

        // Joint dots on top
        dot(rig.tail, '#9B59B6');
        for (const p of [rig.pelvis, rig.mid, rig.chest, rig.neck, rig.head]) dot(p, '#F1C40F');
        for (const p of [rig.earL, rig.earR, snoutTip]) dot(p, '#2ECC71');
        for (const leg of [rig.legFL, rig.legFR]) {
            dot(leg.hip, '#E74C3C'); dot(leg.knee, '#E74C3C'); dot(leg.paw, '#E74C3C');
        }
        for (const leg of [rig.legBL, rig.legBR]) {
            dot(leg.hip, '#3498DB'); dot(leg.knee, '#3498DB'); dot(leg.paw, '#3498DB');
        }
        ctx.restore();
    }

    function drawPanda(ctx, pose, opts) {
        const rig = solveRig(pose);
        const fx = pose.fx || {};
        const showBird = (fx.bird || 0) > 0.02;
        const pHead = project(rig.head);
        const pPelvis = project(rig.pelvis);
        const pMid = project(rig.mid);
        const pBellyF = project(rig.bellyFront);
        const pChest = project(rig.chest);
        const pNeck = project(rig.neck);
        const pTail = project(rig.tail);
        const pEarL = project(rig.earL);
        const pEarR = project(rig.earR);
        const pFLH = project(rig.legFL.hip);
        const pFRH = project(rig.legFR.hip);
        const pSnout = project(rig.hp(0, -4.2, 14.8));

        // Exact 2D projected ellipses for Head & Snout
        const eHead = projectEllipsoid2D(rig.head, rig.hx, rig.hy, rig.hz, 23.0, 19.6, 20.2);
        const eSnout = projectEllipsoid2D(rig.hp(0, -4.2, 14.8), rig.hx, rig.hy, rig.hz, 10.2, 8.0, 9.0);

        const makeInkGrad = (g, cx, cy, r, hi, mid, deep) => {
            const grad = g.createRadialGradient(cx - r * 0.36, cy - r * 0.42, r * 0.08, cx, cy, r * 1.18);
            grad.addColorStop(0, hi || COL.inkHi);
            grad.addColorStop(0.52, mid || COL.inkFur);
            grad.addColorStop(1, deep || COL.inkDeep);
            return grad;
        };

        // Precompute Smooth-Union SDF evaluators for every organic part
        const dTorso = (x, y) => {
            const dPel = sdfCircle(x, y, pPelvis.x, pPelvis.y, 16.8);
            const dBel = sdfCircle(x, y, pMid.x, pMid.y + 1.5, 17.8);
            const dChs = sdfCircle(x, y, pChest.x, pChest.y, 14.4);
            const dNck = sdfCircle(x, y, pNeck.x, pNeck.y, 11.5);
            const dBody = smin(smin(dPel, dBel, 5.2), smin(dChs, dNck, 5.2), 5.2);
            const dTl = sdfCircle(x, y, pTail.x, pTail.y, 5.4);
            return smin(dBody, dTl, 2.6);
        };

        const dSaddle = (x, y) => {
            const dMain = sdfCapsule(x, y, pBellyF.x, pBellyF.y, pChest.x, pChest.y, 12.6, 13.8);
            const dSh = sdfCapsule(x, y, pFLH.x, pFLH.y, pFRH.x, pFRH.y, 8.6, 8.6);
            const dNk = sdfCapsule(x, y, pChest.x, pChest.y, pNeck.x, pNeck.y, 11.0, 10.2);
            return smin(smin(dMain, dSh, 4.2), dNk, 3.8);
        };

        const dHead = (x, y) => smin(sdfEllipse2D(x, y, eHead), sdfEllipse2D(x, y, eSnout), 4.8);

        const limbSpecs = [
            { leg: rig.legFL, rHip: 7.8, rKnee: 7.0, rPaw: 6.5, bias: 0.9 },
            { leg: rig.legFR, rHip: 7.8, rKnee: 7.0, rPaw: 6.5, bias: 0.9 },
            { leg: rig.legBL, rHip: 8.2, rKnee: 7.0, rPaw: 6.4, bias: 0.6 },
            { leg: rig.legBR, rHip: 8.2, rKnee: 7.0, rPaw: 6.4, bias: 0.6 }
        ];

        const limbInfos = limbSpecs.map((spec) => {
            const a = project(spec.leg.hip);
            const b = project(spec.leg.knee);
            const c = project(spec.leg.paw);
            const dFn = (x, y) => smin(
                sdfCapsule(x, y, a.x, a.y, b.x, b.y, spec.rHip, spec.rKnee),
                sdfCapsule(x, y, b.x, b.y, c.x, c.y, spec.rKnee, spec.rPaw),
                4.6
            );
            const padR = Math.max(spec.rHip, spec.rKnee, spec.rPaw) + 4.0;
            const x0 = Math.min(a.x, b.x, c.x) - padR;
            const y0 = Math.min(a.y, b.y, c.y) - padR;
            const x1 = Math.max(a.x, b.x, c.x) + padR;
            const y1 = Math.max(a.y, b.y, c.y) + padR;
            const depth = (a.depth + b.depth * 1.25 + c.depth * 1.55) / 3.8 + spec.bias;
            return { spec, a, b, c, dFn, x0, y0, x1, y1, depth };
        });

        // Sort limbs by depth so near vs far limbs get subtle tone separation
        const limbDepthOrder = limbInfos.slice().sort((u, v) => u.depth - v.depth);
        const farSet = new Set([limbDepthOrder[0], limbDepthOrder[1]]);

        // Combined sticker bounds
        let sx0 = Math.min(pPelvis.x - 19, pMid.x - 20, pChest.x - 17, pTail.x - 8, eHead.cx - eHead.maxR - 2, eSnout.cx - eSnout.maxR - 2, pEarL.x - 10, pEarR.x - 10);
        let sy0 = Math.min(pPelvis.y - 19, pMid.y - 18, pChest.y - 17, pTail.y - 8, eHead.cy - eHead.maxR - 2, eSnout.cy - eSnout.maxR - 2, pEarL.y - 10, pEarR.y - 10);
        let sx1 = Math.max(pPelvis.x + 19, pMid.x + 20, pChest.x + 17, pTail.x + 8, eHead.cx + eHead.maxR + 2, eSnout.cx + eSnout.maxR + 2, pEarL.x + 10, pEarR.x + 10);
        let sy1 = Math.max(pPelvis.y + 19, pMid.y + 21, pChest.y + 17, pTail.y + 8, eHead.cy + eHead.maxR + 2, eSnout.cy + eSnout.maxR + 2, pEarL.y + 10, pEarR.y + 10);
        for (const li of limbInfos) {
            if (li.x0 < sx0) sx0 = li.x0;
            if (li.y0 < sy0) sy0 = li.y0;
            if (li.x1 > sx1) sx1 = li.x1;
            if (li.y1 > sy1) sy1 = li.y1;
        }

        // Precompute unified organic sticker silhouette (Pass 1)
        const dSticker = (x, y) => {
            let d = smin(dTorso(x, y), dHead(x, y), 2.0);
            d = smin(d, sdfCircle(x, y, pEarL.x, pEarL.y, 7.6), 2.0);
            d = smin(d, sdfCircle(x, y, pEarR.x, pEarR.y, 7.6), 2.0);
            for (let i = 0; i < limbInfos.length; i++) {
                d = smin(d, limbInfos[i].dFn(x, y), 2.0);
            }
            return d;
        };
        const stickerLoops = traceSDFLoops(dSticker, sx0 - OUTLINE, sy0 - OUTLINE, sx1 + OUTLINE, sy1 + OUTLINE, 2.2, OUTLINE);

        const parts = [];

        // Ears ALWAYS tucked cleanly behind the white skull/crown in all 16 views
        for (const [pe, side] of [[pEarL, 1], [pEarR, -1]]) {
            parts.push({
                depth: pHead.depth - 0.6,
                draw(g) {
                    const grad = makeInkGrad(g, pe.x, pe.y, 8.2);
                    g.fillStyle = grad;
                    g.beginPath();
                    g.arc(pe.x, pe.y, 7.6, 0, TAU);
                    g.fill();
                    // Soft inner ear hollow
                    g.fillStyle = '#2D2F39';
                    g.beginPath();
                    g.arc(pe.x - side * 0.9, pe.y + 0.5, 3.0, 0, TAU);
                    g.fill();
                    // Subtle upper-left velvet sheen
                    g.fillStyle = 'rgba(255,255,255,0.08)';
                    g.beginPath();
                    g.arc(pe.x - side * 1.4, pe.y - 2.1, 2.2, 0, TAU);
                    g.fill();
                }
            });
        }

        // Unified plump cream Torso + Fluffy White Tail + Clipped Smooth Black Shoulder Saddle
        parts.push({
            depth: (pPelvis.depth + pMid.depth) * 0.5,
            draw(g) {
                const tx0 = Math.min(pPelvis.x - 19, pMid.x - 20, pChest.x - 17, pNeck.x - 14, pTail.x - 8);
                const ty0 = Math.min(pPelvis.y - 19, pMid.y - 18, pChest.y - 17, pNeck.y - 14, pTail.y - 8);
                const tx1 = Math.max(pPelvis.x + 19, pMid.x + 20, pChest.x + 17, pNeck.x + 14, pTail.x + 8);
                const ty1 = Math.max(pPelvis.y + 19, pMid.y + 21, pChest.y + 17, pNeck.y + 14, pTail.y + 8);
                const torsoLoops = traceSDFLoops(dTorso, tx0, ty0, tx1, ty1, 2.0, 0);

                const bx = (pPelvis.x + pMid.x) * 0.5;
                const by = (pPelvis.y + pMid.y) * 0.5;
                const span = Math.max(24, Math.hypot(pChest.x - pPelvis.x, pChest.y - pPelvis.y) * 0.65 + 16);

                // Warm cream 3D volumetric fill
                pathLoops(g, torsoLoops);
                const bellyGrad = g.createRadialGradient(bx - 6.0, by - 8.0, 2.0, bx + 1.5, by + 2.0, span);
                bellyGrad.addColorStop(0, COL.furHi);
                bellyGrad.addColorStop(0.45, COL.fur);
                bellyGrad.addColorStop(0.78, COL.furMid);
                bellyGrad.addColorStop(1, COL.furShade);
                g.fillStyle = bellyGrad;
                g.fill();

                // Clipped underside core shadow, AO, and smooth-union black shoulder saddle
                g.save();
                pathLoops(g, torsoLoops);
                g.clip();

                // Soft underside core shadow
                const aoY = pPelvis.y * 0.45 + pMid.y * 0.55 + 12.0;
                const underGrad = g.createRadialGradient(bx + 1.5, aoY + 3.0, 2.0, bx + 1.5, aoY, 26.0);
                underGrad.addColorStop(0, 'rgba(165, 152, 132, 0.28)');
                underGrad.addColorStop(0.6, 'rgba(165, 152, 132, 0.12)');
                underGrad.addColorStop(1, 'rgba(165, 152, 132, 0)');
                g.fillStyle = underGrad;
                g.beginPath();
                g.ellipse(bx + 1.5, aoY, 27, 13.0, 0, 0, TAU);
                g.fill();

                // Soft warm ambient occlusion falloff along the black-to-white shoulder seam
                const saddleAo = g.createRadialGradient(pBellyF.x, pBellyF.y, 6.0, pBellyF.x, pBellyF.y, 22.0);
                saddleAo.addColorStop(0, 'rgba(120, 112, 102, 0.20)');
                saddleAo.addColorStop(1, 'rgba(120, 112, 102, 0)');
                g.fillStyle = saddleAo;
                g.beginPath();
                g.arc(pBellyF.x, pBellyF.y, 22.0, 0, TAU);
                g.fill();

                // Smooth-union black shoulder saddle ("小背带") clipped cleanly inside torso contour
                const sxMin = Math.min(pBellyF.x, pChest.x, pNeck.x, pFLH.x, pFRH.x) - 16;
                const syMin = Math.min(pBellyF.y, pChest.y, pNeck.y, pFLH.y, pFRH.y) - 16;
                const sxMax = Math.max(pBellyF.x, pChest.x, pNeck.x, pFLH.x, pFRH.x) + 16;
                const syMax = Math.max(pBellyF.y, pChest.y, pNeck.y, pFLH.y, pFRH.y) + 16;
                const saddleLoops = traceSDFLoops(dSaddle, sxMin, syMin, sxMax, syMax, 2.0, 0);
                const scx = (pBellyF.x + pChest.x + pNeck.x) / 3;
                const scy = (pBellyF.y + pChest.y + pNeck.y) / 3;
                pathLoops(g, saddleLoops);
                g.fillStyle = makeInkGrad(g, scx, scy, 24, '#32343E', '#17181D', '#101115');
                g.fill();

                g.restore();

                // Delicate warm-stone hairline ONLY around the torso contour (never cuts black limbs!)
                // Stroke *outside* black saddle pixels isn't visible where dark saddle meets dark limb,
                // and keeps white belly/tail cleanly separated from pure white backgrounds.
                g.save();
                pathLoops(g, torsoLoops);
                g.strokeStyle = 'rgba(186, 177, 162, 0.72)';
                g.lineWidth = 0.85;
                g.lineJoin = 'round';
                g.stroke();
                g.restore();

                // Subtle tail dimple highlight on the white pom-pom
                g.save();
                const tg = g.createRadialGradient(pTail.x - 1.6, pTail.y - 1.8, 0.4, pTail.x, pTail.y, 5.8);
                tg.addColorStop(0, 'rgba(255, 253, 248, 0.62)');
                tg.addColorStop(0.65, 'rgba(255, 253, 248, 0.10)');
                tg.addColorStop(1, 'rgba(213, 203, 184, 0)');
                g.fillStyle = tg;
                g.beginPath();
                g.arc(pTail.x, pTail.y, 5.8, 0, TAU);
                g.fill();
                g.restore();
            }
        });

        // Unified seamless 3D Head + Short Rounded Bear Snout (ZERO cheek seam!)
        parts.push({
            depth: pHead.depth + 0.5,
            draw(g) {
                const hx0 = Math.min(eHead.cx - eHead.maxR, eSnout.cx - eSnout.maxR) - 2;
                const hy0 = Math.min(eHead.cy - eHead.maxR, eSnout.cy - eSnout.maxR) - 2;
                const hx1 = Math.max(eHead.cx + eHead.maxR, eSnout.cx + eSnout.maxR) + 2;
                const hy1 = Math.max(eHead.cy + eHead.maxR, eSnout.cy + eSnout.maxR) + 2;
                const headLoops = traceSDFLoops(dHead, hx0, hy0, hx1, hy1, 1.8, 0);

                // Unified 3D radial volume gradient (upper-left-front key light)
                const headGrad = g.createRadialGradient(
                    pHead.x - 7, pHead.y - 8, 2,
                    pHead.x + 1, pHead.y + 2, 27
                );
                headGrad.addColorStop(0, COL.furHi);
                headGrad.addColorStop(0.45, COL.fur);
                headGrad.addColorStop(0.78, COL.furMid);
                headGrad.addColorStop(1, COL.furShade);

                pathLoops(g, headLoops);
                g.fillStyle = headGrad;
                g.fill();

                // Clipped soft under-chin AO + sunlit snout-dome highlight (seamless inside one contour!)
                g.save();
                pathLoops(g, headLoops);
                g.clip();
                const chinAo = g.createRadialGradient(pHead.x + 1.5, pHead.y + 18.0, 2, pHead.x + 1.0, pHead.y + 16.0, 21.5);
                chinAo.addColorStop(0, 'rgba(165, 152, 132, 0.24)');
                chinAo.addColorStop(0.65, 'rgba(165, 152, 132, 0.10)');
                chinAo.addColorStop(1, 'rgba(165, 152, 132, 0)');
                g.fillStyle = chinAo;
                g.beginPath();
                g.ellipse(pHead.x + 1.0, pHead.y + 16.0, 22, 10.5, 0, 0, TAU);
                g.fill();

                const snoutHi = g.createRadialGradient(pSnout.x - 1.5, pSnout.y - 2.2, 0.5, pSnout.x - 0.5, pSnout.y - 1.2, 10.0);
                snoutHi.addColorStop(0, 'rgba(255, 253, 248, 0.45)');
                snoutHi.addColorStop(1, 'rgba(255, 253, 248, 0)');
                g.fillStyle = snoutHi;
                g.beginPath();
                g.arc(pSnout.x - 0.5, pSnout.y - 1.2, 10.0, 0, TAU);
                g.fill();
                g.restore();

                // Ultra-delicate warm-stone hairline separating cream head from white sticker
                g.save();
                pathLoops(g, headLoops);
                g.strokeStyle = COL.furRim;
                g.lineWidth = 0.85;
                g.lineJoin = 'round';
                g.stroke();
                g.restore();

                // Draw facial markings & soulful glossy eyes cleanly over the white skull
                drawFace(g, rig, pose);
            }
        });

        // Four seamless plantigrade bear limbs (Smooth-Union SDF, ZERO elbow/knee cut-line!)
        for (const li of limbInfos) {
            const isFar = farSet.has(li);
            const hi = isFar ? '#262831' : '#3C3F4D';
            const mid = isFar ? '#131418' : '#202228';
            const deep = isFar ? '#0C0D10' : '#131418';
            parts.push({
                depth: li.depth,
                draw(g) {
                    const { a, b, c, dFn, x0, y0, x1, y1, spec } = li;
                    const limbLoops = traceSDFLoops(dFn, x0, y0, x1, y1, 1.8, 0);
                    const cx = (a.x + b.x + c.x) / 3;
                    const cy = (a.y + b.y + c.y) / 3;
                    const span = Math.max(14, Math.hypot(x1 - x0, y1 - y0) * 0.56);

                    pathLoops(g, limbLoops);
                    g.fillStyle = makeInkGrad(g, cx, cy, span, hi, mid, deep);
                    g.fill();

                    // Soft forearm/paw volume sheen clipped inside limb (no socket/joint outline!)
                    g.save();
                    pathLoops(g, limbLoops);
                    g.clip();

                    // Subtle volumetric glow on the knee/paw area facing upper-left key light
                    const pawGlow = g.createRadialGradient(
                        c.x - 1.5, c.y - 2.2, 0.6,
                        (b.x + c.x) * 0.5, (b.y + c.y) * 0.5, Math.max(10, spec.rPaw * 1.9)
                    );
                    pawGlow.addColorStop(0, isFar ? 'rgba(130, 136, 152, 0.10)' : 'rgba(155, 162, 182, 0.18)');
                    pawGlow.addColorStop(0.55, isFar ? 'rgba(100, 105, 120, 0.04)' : 'rgba(120, 126, 145, 0.07)');
                    pawGlow.addColorStop(1, 'rgba(120, 126, 145, 0)');
                    g.fillStyle = pawGlow;
                    g.beginPath();
                    g.arc((b.x + c.x) * 0.5, (b.y + c.y) * 0.5, Math.max(12, spec.rPaw * 2.1), 0, TAU);
                    g.fill();

                    // Soft outer forearm/paw crescent highlight (fades smoothly, zero hip-socket line)
                    const limbAng = Math.atan2(c.y - b.y, c.x - b.x);
                    const nx = Math.cos(limbAng - Math.PI * 0.5);
                    const ny = Math.sin(limbAng - Math.PI * 0.5);
                    const rimX = b.x * 0.35 + c.x * 0.65 + nx * (spec.rPaw * 0.62);
                    const rimY = b.y * 0.35 + c.y * 0.65 + ny * (spec.rPaw * 0.62);
                    const rimGrad = g.createRadialGradient(rimX, rimY, 0.5, rimX, rimY, 7.5);
                    rimGrad.addColorStop(0, isFar ? 'rgba(135, 142, 160, 0.12)' : 'rgba(145, 152, 170, 0.22)');
                    rimGrad.addColorStop(1, 'rgba(145, 152, 170, 0)');
                    g.fillStyle = rimGrad;
                    g.beginPath();
                    g.arc(rimX, rimY, 7.5, 0, TAU);
                    g.fill();

                    g.restore();

                    // Cute paw pads when paws face upward (splits / belly-up sleep)
                    if (spec.leg.pad > 0.25) {
                        g.save();
                        g.globalAlpha = clamp(spec.leg.pad, 0, 1);
                        g.fillStyle = COL.inkPad;
                        g.beginPath();
                        g.ellipse(c.x, c.y + 0.8, spec.rPaw * 0.42, spec.rPaw * 0.32, 0, 0, TAU);
                        g.fill();
                        for (const ox of [-2.2, 0, 2.2]) {
                            g.beginPath();
                            g.arc(c.x + ox, c.y - 2.0, 1.15, 0, TAU);
                            g.fill();
                        }
                        g.restore();
                    }
                }
            });
        }

        parts.sort((a, b) => a.depth - b.depth);

        // Bird position when resting (cleanly spaced in front-left of chin-resting Meng Lan)
        const birdX = pHead.x - 36.0;
        const birdY = pHead.y + 16.0 - (1 - (fx.bird || 0)) * 22.0;

        // Pass 0: smooth radial ground shadow (includes bird contact shadow)
        drawShadow(ctx, rig, pose);

        // Pass 1: unified seamless #F6F6F3 desktop sticker backing (exact CatRig OUTLINE = 3.1)
        ctx.save();
        ctx.fillStyle = COL.sticker;
        pathLoops(ctx, stickerLoops);
        ctx.fill();
        if (showBird) drawBird(ctx, birdX, birdY, fx.birdPhase || 0, true, clamp(fx.bird, 0, 1));
        ctx.restore();

        // Pass 2: true depth-sorted seamless SDF soft-sticker rendering
        for (const part of parts) part.draw(ctx);

        // Little dark bird friend in front
        if (showBird) drawBird(ctx, birdX, birdY, fx.birdPhase || 0, false, clamp(fx.bird, 0, 1));

        // Pass 3: floating hearts / Zzz / dizzy stars
        drawFx(ctx, rig, pose);

        // Optional skeletal rig overlay for sheet.html debugger
        if (opts && opts.showBones) drawBones(ctx, rig);

        return rig;
    }

    // Bear 4-beat plantigrade stride generator
    function bearStep(u, stride, duty, liftH) {
        const q = frac(u);
        const half = (stride * duty) / 2;
        if (q < duty) {
            return { z: half - stride * q, y: 0, pad: 0 };
        }
        const w = (q - duty) / (1 - duty);
        const z = mix(-half, half, smooth(0, 1, w));
        const y = liftH * Math.pow(Math.sin(Math.PI * w), 1.25);
        return { z, y, pad: Math.sin(Math.PI * w) * 0.2 };
    }

    // Reusable key poses for multi-keyframe sequences
    const STAND = makePose();
    const REST_BIRD = makePose({
        pelvis: { x: 0, y: 12.5, z: -12, roll: 0 },
        chest: { x: 0, y: 18.5, z: 8, roll: 0 },
        head: { x: 0, y: 31.8, z: 16.5, yaw: -0.22, pitch: 0.08, roll: -0.08 },
        legFL: { x: 7.2, y: 8.5, z: 25.0, pad: 0 },
        legFR: { x: -7.2, y: 8.0, z: 25.5, pad: 0 },
        legBL: { x: 13.5, y: 0, z: -11.5, pad: 0 },
        legBR: { x: -13.5, y: 0, z: -11.5, pad: 0 },
        eyes: { open: 1, happy: 0.25, dizzy: 0, lookX: -0.4, lookY: 0.1, phase: 0 },
        mouth: { open: 0.45, smile: 1.0 },
        fx: { bird: 1, birdPhase: 0, hearts: 0, zzz: 0, stars: 0, phase: 0 }
    });
    const SLEEP_BACK = makePose({
        // Horizontal reclining Meng Lan belly-up lounge (1.mp4 01:07 & 2.mp4 01:00)
        // Keeps big fluffy cream-white tummy clearly open between head and sprawled legs!
        pelvis: { x: 15.0, y: 13.5, z: -2.0, roll: 0.14 },
        chest: { x: -6.0, y: 15.5, z: 1.5, roll: -0.10 },
        head: { x: -20.5, y: 23.0, z: 5.5, yaw: 0.25, pitch: -0.18, roll: -0.32 },
        legFL: { x: -2.5, y: 16.5, z: -4.5, pad: 0.35 },
        legFR: { x: -16.5, y: 8.0, z: -9.5, pad: 0.3 },
        legBL: { x: 25.5, y: 20.5, z: 4.5, pad: 0.95 },
        legBR: { x: 26.5, y: 6.0, z: -7.5, pad: 0.85 },
        eyes: { open: 0, happy: 0, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
        mouth: { open: 0.12, smile: 0.7 },
        fx: { bird: 0, birdPhase: 0, hearts: 0, zzz: 1, stars: 0, phase: 0 }
    });

    const lieDownSeq = keySeq([
        [0.0, clonePose(REST_BIRD)],
        [0.22, makePose({
            pelvis: { x: 4.0, y: 12.8, z: -8.0, roll: 0.08 },
            chest: { x: -2.0, y: 16.5, z: 5.0, roll: 0.05 },
            head: { x: -6.0, y: 27.5, z: 12.5, yaw: -0.05, pitch: -0.04, roll: -0.15 },
            legFL: { x: 6.5, y: 13.5, z: 22.0, pad: 0.15 },
            legFR: { x: -10.0, y: 10.0, z: 12.0, pad: 0.1 },
            legBL: { x: 16.5, y: 4.0, z: -9.5, pad: 0.25 },
            legBR: { x: 10.0, y: 2.0, z: -11.5, pad: 0.2 },
            eyes: { open: 0.75, happy: 0, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
            mouth: { open: 0.22, smile: 0.7 },
            fx: { bird: 0, birdPhase: 0.4, hearts: 0, zzz: 0, stars: 0, phase: 0.2 }
        })],
        [0.62, makePose({
            pelvis: { x: 11.5, y: 13.2, z: -4.0, roll: 0.14 },
            chest: { x: -5.0, y: 15.8, z: 3.0, roll: -0.06 },
            head: { x: -16.0, y: 23.8, z: 8.0, yaw: 0.16, pitch: -0.14, roll: -0.28 },
            legFL: { x: 3.5, y: 16.5, z: 16.5, pad: 0.3 },
            legFR: { x: -14.5, y: 8.5, z: -3.0, pad: 0.25 },
            legBL: { x: 22.0, y: 14.0, z: 7.0, pad: 0.7 },
            legBR: { x: 23.0, y: 6.5, z: -10.0, pad: 0.65 },
            eyes: { open: 0.15, happy: 0, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
            mouth: { open: 0.12, smile: 0.7 },
            fx: { bird: 0, birdPhase: 0, hearts: 0, zzz: 0.4, stars: 0, phase: 0.6 }
        })],
        [1.0, clonePose(SLEEP_BACK)]
    ], { head: 0.06, legFL: 0.04, legFR: 0.04 });

    const wakeSeq = keySeq([
        [0.0, clonePose(SLEEP_BACK)],
        [0.45, makePose({
            pelvis: { x: 5.0, y: 17.5, z: -8.0, roll: 0.04 },
            chest: { x: -2.0, y: 20.5, z: 8.0, roll: -0.02 },
            head: { x: -6.0, y: 31.0, z: 18.0, yaw: 0.08, pitch: -0.05, roll: -0.12 },
            legFL: { x: 8.0, y: 10.0, z: 15.0, pad: 0.15 },
            legFR: { x: -10.0, y: 7.0, z: 8.0, pad: 0.15 },
            legBL: { x: 14.0, y: 6.0, z: -10.0, pad: 0.2 },
            legBR: { x: -8.0, y: 4.0, z: -13.0, pad: 0.15 },
            eyes: { open: 0.9, happy: 0, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
            mouth: { open: 0.2, smile: 0.7 },
            fx: { bird: 0, birdPhase: 0, hearts: 0, zzz: 0, stars: 0, phase: 0 }
        })],
        [1.0, clonePose(STAND)]
    ], { head: 0.05 });

    const splitsSeq = keySeq([
        [0.0, clonePose(STAND)],
        [0.14, makePose({
            pelvis: { x: 0, y: 15.5, z: -10, roll: 0 },
            chest: { x: 0, y: 19.0, z: 8, roll: 0 },
            head: { x: 0, y: 31.0, z: 19, yaw: 0, pitch: 0.06, roll: 0 },
            legFL: { x: 11.5, y: 0, z: 14, pad: 0 },
            legFR: { x: -11.5, y: 0, z: 14, pad: 0 },
            legBL: { x: 16.0, y: 0, z: -8, pad: 0 },
            legBR: { x: -16.0, y: 0, z: -8, pad: 0 },
            eyes: { open: 1, happy: 0.3, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
            mouth: { open: 0.2, smile: 0.8 },
            fx: { bird: 0, birdPhase: 0, hearts: 0, zzz: 0, stars: 0, phase: 0 }
        })],
        [0.32, makePose({
            pelvis: { x: 0, y: 9.2, z: -4, roll: 0 },
            chest: { x: 0, y: 24.5, z: 1, roll: 0.06 },
            head: { x: 0, y: 42.5, z: 5.5, yaw: 0.14, pitch: -0.04, roll: 0.08 },
            legFL: { x: 26.5, y: 40.0, z: 5.5, pad: 0.85 },
            legFR: { x: -26.5, y: 33.5, z: 5.5, pad: 0.85 },
            legBL: { x: 32.0, y: 1.5, z: 1.0, pad: 0.85 },
            legBR: { x: -32.0, y: 1.5, z: 1.0, pad: 0.85 },
            eyes: { open: 1, happy: 1, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
            mouth: { open: 0.35, smile: 1 },
            fx: { bird: 0, birdPhase: 0, hearts: 1, zzz: 0, stars: 0, phase: 0.3 }
        })],
        [0.52, makePose({
            pelvis: { x: 0, y: 9.0, z: -4, roll: 0 },
            chest: { x: 0, y: 25.0, z: 1, roll: -0.06 },
            head: { x: 0, y: 43.5, z: 5.5, yaw: -0.14, pitch: -0.06, roll: -0.08 },
            legFL: { x: 26.5, y: 33.0, z: 5.5, pad: 0.85 },
            legFR: { x: -26.5, y: 41.0, z: 5.5, pad: 0.85 },
            legBL: { x: 32.5, y: 1.5, z: 1.0, pad: 0.85 },
            legBR: { x: -32.5, y: 1.5, z: 1.0, pad: 0.85 },
            eyes: { open: 1, happy: 1, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
            mouth: { open: 0.42, smile: 1 },
            fx: { bird: 0, birdPhase: 0, hearts: 1, zzz: 0, stars: 0, phase: 0.6 }
        })],
        [0.74, makePose({
            pelvis: { x: 0, y: 9.2, z: -4, roll: 0 },
            chest: { x: 0, y: 24.5, z: 1, roll: 0.04 },
            head: { x: 0, y: 42.5, z: 5.5, yaw: 0.1, pitch: -0.04, roll: 0.06 },
            legFL: { x: 26.5, y: 37.5, z: 5.5, pad: 0.85 },
            legFR: { x: -26.5, y: 37.5, z: 5.5, pad: 0.85 },
            legBL: { x: 31.5, y: 1.5, z: 1.0, pad: 0.85 },
            legBR: { x: -31.5, y: 1.5, z: 1.0, pad: 0.85 },
            eyes: { open: 1, happy: 1, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
            mouth: { open: 0.30, smile: 1 },
            fx: { bird: 0, birdPhase: 0, hearts: 1, zzz: 0, stars: 0, phase: 0.9 }
        })],
        [1.0, clonePose(STAND)]
    ], { head: 0.04 });

    const spinFallSeq = keySeq([
        [0.0, clonePose(STAND)],
        [0.2, makePose({
            pelvis: { x: 3.5, y: 18, z: -12, roll: 0.22 },
            chest: { x: -3.5, y: 20, z: 10, roll: -0.22 },
            head: { x: 4, y: 30, z: 20, yaw: 0.35, pitch: -0.08, roll: 0.30 },
            legFL: { x: 12, y: 5, z: 15, pad: 0.2 },
            legFR: { x: -11, y: 0, z: 13, pad: 0 },
            legBL: { x: 13, y: 0, z: -11, pad: 0 },
            legBR: { x: -12, y: 2, z: -13, pad: 0.1 },
            eyes: { open: 1, happy: 0, dizzy: 1, lookX: 0, lookY: 0, phase: 0.2 },
            mouth: { open: 0.45, smile: 0.2 },
            fx: { bird: 0, birdPhase: 0, hearts: 0, zzz: 0, stars: 1, phase: 0.2 }
        })],
        [0.45, makePose({
            pelvis: { x: 0, y: 10.5, z: -10, roll: 0.12 },
            chest: { x: 0, y: 14.5, z: 6, roll: -0.10 },
            head: { x: 0, y: 25.0, z: 16, yaw: -0.22, pitch: -0.25, roll: -0.18 },
            legFL: { x: 15, y: 21, z: 13, pad: 0.8 },
            legFR: { x: -15, y: 19, z: 14, pad: 0.8 },
            legBL: { x: 17, y: 16, z: -6, pad: 0.9 },
            legBR: { x: -17, y: 18, z: -8, pad: 0.9 },
            eyes: { open: 1, happy: 0, dizzy: 1, lookX: 0, lookY: 0, phase: 0.5 },
            mouth: { open: 0.55, smile: 0.1 },
            fx: { bird: 0, birdPhase: 0, hearts: 0, zzz: 0, stars: 1, phase: 0.5 }
        })],
        [0.75, makePose({
            pelvis: { x: 0, y: 11.5, z: -10, roll: -0.05 },
            chest: { x: 0, y: 16.5, z: 7, roll: 0.05 },
            head: { x: 0, y: 27.5, z: 18, yaw: 0.14, pitch: -0.12, roll: 0.08 },
            legFL: { x: 14, y: 14, z: 15, pad: 0.5 },
            legFR: { x: -14, y: 15, z: 14, pad: 0.5 },
            legBL: { x: 16, y: 10, z: -9, pad: 0.5 },
            legBR: { x: -16, y: 10, z: -9, pad: 0.5 },
            eyes: { open: 1, happy: 0, dizzy: 1, lookX: 0, lookY: 0, phase: 0.8 },
            mouth: { open: 0.35, smile: 0.3 },
            fx: { bird: 0, birdPhase: 0, hearts: 0, zzz: 0, stars: 1, phase: 0.8 }
        })],
        [1.0, clonePose(STAND)]
    ]);

    function makePawClip(side, both) {
        const keyL = side === 'L' || both;
        const keyR = side === 'R' || both;
        return keySeq([
            [0.0, clonePose(STAND)],
            [0.24, makePose({
                pelvis: { x: 0, y: 20.0, z: -13.5, roll: 0 },
                chest: { x: 0, y: 24.5, z: 8.5, roll: keyL && !keyR ? -0.12 : (keyR && !keyL ? 0.12 : 0) },
                head: { x: 0, y: 36.0, z: 18.0, yaw: 0, pitch: -0.08, roll: 0 },
                legFL: keyL ? { x: 16.0, y: 28.0, z: 24.0, pad: 0.7 } : { x: 9.5, y: 0, z: 15.5, pad: 0 },
                legFR: keyR ? { x: -16.0, y: 28.0, z: 24.0, pad: 0.7 } : { x: -9.5, y: 0, z: 15.5, pad: 0 },
                eyes: { open: 1, happy: 0.65, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
                mouth: { open: 0.25, smile: 1 }
            })],
            [0.52, makePose({
                pelvis: { x: 0, y: 19.5, z: -13.5, roll: 0 },
                chest: { x: 0, y: 21.5, z: 12.0, roll: 0 },
                head: { x: 0, y: 31.0, z: 23.0, yaw: 0, pitch: 0.10, roll: 0 },
                legFL: keyL ? { x: 11.0, y: 6.0, z: 36.0, pad: 0.25 } : { x: 9.5, y: 0, z: 15.5, pad: 0 },
                legFR: keyR ? { x: -11.0, y: 6.0, z: 36.0, pad: 0.25 } : { x: -9.5, y: 0, z: 15.5, pad: 0 },
                eyes: { open: 1, happy: 0.85, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
                mouth: { open: 0.32, smile: 1 }
            })],
            [1.0, clonePose(STAND)]
        ]);
    }

    const PandaClips = {
        idle: {
            loop: true,
            pose(t) {
                const b = Math.sin(t * TAU);
                const look = bump(t, 0.55, 0.22);
                const blink = bump(t, 0.32, 0.045);
                return makePose({
                    pelvis: { x: 0, y: 22.0 + b * 0.55, z: -15.5, roll: 0 },
                    chest: { x: 0, y: 23.5 + b * 0.75, z: 12.5, roll: 0 },
                    head: { x: 0, y: 32.0 + b * 0.9, z: 22.5, yaw: look * 0.16, pitch: b * 0.03, roll: look * 0.08 },
                    earL: { pitch: b * 0.06, splay: 0.04 },
                    earR: { pitch: b * 0.06, splay: 0.04 },
                    eyes: { open: 1 - blink, happy: 0, dizzy: 0, lookX: look * 0.35, lookY: 0, phase: 0 },
                    mouth: { open: 0, smile: 0.7 }
                });
            }
        },
        walk: {
            loop: true,
            pose(t) {
                const p = makePose();
                const stride = 26, duty = 0.66;
                const sBL = bearStep(t - 0.00, stride, duty, 6.8);
                const sFL = bearStep(t - 0.25, stride, duty, 7.6);
                const sBR = bearStep(t - 0.50, stride, duty, 6.8);
                const sFR = bearStep(t - 0.75, stride, duty, 7.6);
                p.legFL = { x: 9.5, y: sFL.y, z: 15.5 + sFL.z, pad: sFL.pad };
                p.legFR = { x: -9.5, y: sFR.y, z: 15.5 + sFR.z, pad: sFR.pad };
                p.legBL = { x: 10.5, y: sBL.y, z: -15.5 + sBL.z, pad: sBL.pad };
                p.legBR = { x: -10.5, y: sBR.y, z: -15.5 + sBR.z, pad: sBR.pad };

                const w = Math.sin(t * TAU);
                const bob = Math.cos(t * TAU * 2);
                p.pelvis = { x: 1.5 * w, y: 22.8 + bob * 1.1, z: -15.5, roll: w * 0.13 };
                p.chest = { x: 1.3 * Math.sin(t * TAU - 0.45), y: 24.2 + bob * 1.0, z: 12.5, roll: Math.sin(t * TAU - 0.45) * 0.11 };
                p.head = {
                    x: 1.0 * Math.sin(t * TAU - 0.8),
                    y: 32.7 + Math.cos(t * TAU * 2 - 0.6) * 0.95,
                    z: 22.5,
                    yaw: 0,
                    pitch: 0.05 + bob * 0.03,
                    roll: -Math.sin(t * TAU - 0.8) * 0.07
                };
                p.earL = { pitch: 0.04 + bob * 0.06, splay: 0.04 };
                p.earR = { pitch: 0.04 - bob * 0.06, splay: 0.04 };
                return p;
            }
        },
        run: {
            loop: true,
            pose(t) {
                const p = makePose();
                const stride = 31, duty = 0.36;
                const sBL = bearStep(t - 0.00, stride, duty, 8.2);
                const sBR = bearStep(t - 0.10, stride, duty, 8.2);
                const sFL = bearStep(t - 0.48, stride, duty, 9.0);
                const sFR = bearStep(t - 0.58, stride, duty, 9.0);
                p.legFL = { x: 9.0, y: sFL.y, z: 14.5 + sFL.z, pad: sFL.pad };
                p.legFR = { x: -9.0, y: sFR.y, z: 14.5 + sFR.z, pad: sFR.pad };
                p.legBL = { x: 10.0, y: sBL.y, z: -13.5 + sBL.z, pad: sBL.pad };
                p.legBR = { x: -10.0, y: sBR.y, z: -13.5 + sBR.z, pad: sBR.pad };

                const b = Math.sin(t * TAU);
                const g = Math.cos(t * TAU * 2);
                p.pelvis = { x: 0, y: 20.5 + b * 2.8 + g * 1.4, z: -13.5 - Math.cos(t * TAU) * 2.2, roll: b * 0.07 };
                p.chest = { x: 0, y: 22.8 - b * 2.2 + g * 1.6, z: 11.5 + Math.cos(t * TAU) * 2.2, roll: -b * 0.06 };
                p.head = { x: 0, y: 31.8 - b * 1.8, z: 22.2, yaw: 0, pitch: 0.08 - b * 0.06, roll: b * 0.05 };
                p.earL = { pitch: 0.10 + Math.abs(b) * 0.14, splay: 0.06 };
                p.earR = { pitch: 0.10 + Math.abs(b) * 0.14, splay: 0.06 };
                p.eyes = { open: 1, happy: 0.5, dizzy: 0, lookX: 0, lookY: 0, phase: 0 };
                p.mouth = { open: 0.25, smile: 1 };
                return p;
            }
        },
        pushWalk: {
            loop: true,
            pose(t) {
                const sBL = bearStep(t - 0.0, 22, 0.60, 6.5);
                const sBR = bearStep(t - 0.5, 22, 0.60, 6.5);
                const w = Math.sin(t * TAU);
                return makePose({
                    pelvis: { x: 1.0 * w, y: 18.8 + Math.cos(t * TAU * 2) * 0.9, z: -16.0, roll: w * 0.08 },
                    chest: { x: 0.6 * w, y: 19.2, z: 10.5, roll: w * 0.06 },
                    head: { x: 0, y: 29.8 + Math.cos(t * TAU * 2) * 0.8, z: 20.5, yaw: 0, pitch: 0.06, roll: -w * 0.04 },
                    legFL: { x: 6.4, y: 16.5, z: 53.5, pad: 0.2 },
                    legFR: { x: -6.4, y: 16.5, z: 53.5, pad: 0.2 },
                    legBL: { x: 10.0, y: sBL.y, z: -15.5 + sBL.z, pad: sBL.pad },
                    legBR: { x: -10.0, y: sBR.y, z: -15.5 + sBR.z, pad: sBR.pad },
                    eyes: { open: 1, happy: 0.35, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
                    mouth: { open: 0.15, smile: 0.9 }
                });
            }
        },
        stretch: {
            loop: true,
            pose(t) {
                const b = Math.sin(t * TAU);
                return makePose({
                    pelvis: { x: 0, y: 18.5 + b * 0.4, z: -16.0, roll: 0 },
                    chest: { x: 0, y: 19.2 + b * 0.5, z: 10.5, roll: 0 },
                    head: { x: 0, y: 29.6 + b * 0.6, z: 20.5, yaw: 0, pitch: 0.06, roll: 0 },
                    legFL: { x: 6.4, y: 16.5, z: 53.5, pad: 0.2 },
                    legFR: { x: -6.4, y: 16.5, z: 53.5, pad: 0.2 },
                    legBL: { x: 10.5, y: 0, z: -18.0, pad: 0 },
                    legBR: { x: -10.5, y: 0, z: -18.0, pad: 0 },
                    eyes: { open: 1, happy: 0.35, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
                    mouth: { open: 0.12, smile: 0.9 }
                });
            }
        },
        pawLeft: { loop: false, pose: makePawClip('L', false) },
        pawRight: { loop: false, pose: makePawClip('R', false) },
        pawBoth: { loop: false, pose: makePawClip('B', true) },
        sit: {
            loop: true,
            pose(t) {
                // Resting chin on paws chatting happily with the little dark bird (User Image 2!)
                const p = clonePose(REST_BIRD);
                const b = Math.sin(t * TAU);
                const blink = bump(t, 0.72, 0.045);
                p.chest.y += b * 0.5;
                p.head.y += b * 0.7;
                p.head.roll = -0.10 + Math.sin(t * TAU * 2) * 0.05;
                p.earL.pitch = 0.04 + b * 0.06;
                p.earR.pitch = 0.04 - b * 0.04;
                p.eyes.open = 1 - blink;
                p.mouth.open = 0.38 + Math.max(0, Math.sin(t * TAU * 2)) * 0.18;
                p.fx = { bird: 1, birdPhase: t, hearts: 0, zzz: 0, stars: 0, phase: t };
                return p;
            }
        },
        lieDown: { loop: false, pose: lieDownSeq },
        sleep: {
            loop: true,
            pose(t) {
                const p = clonePose(SLEEP_BACK);
                const b = Math.sin(t * TAU);
                p.pelvis.y += b * 0.6;
                p.chest.y += b * 1.25;
                p.head.y += b * 0.75;
                p.legFL.y += b * 1.1;
                p.legFR.y -= b * 0.6;
                p.legBL.y += b * 0.7;
                p.legBR.y -= b * 0.5;
                p.mouth.open = 0.08 + Math.max(0, b) * 0.14;
                p.fx = { bird: 0, birdPhase: 0, hearts: 0, zzz: 1, stars: 0, phase: t };
                return p;
            }
        },
        wake: { loop: false, pose: wakeSeq },
        roll: {
            loop: true,
            pose(t) {
                const ang = t * TAU;
                return makePose({
                    root: { x: 0, y: 4 * Math.sin(Math.PI * t), z: 0, yaw: 0, pitch: ang, roll: 0, pivotY: 18 },
                    pelvis: { x: 0, y: 17, z: -7, roll: 0 },
                    chest: { x: 0, y: 19, z: 6, roll: 0 },
                    head: { x: 0, y: 25, z: 14, yaw: 0, pitch: 0.55, roll: 0 },
                    legFL: { x: 9, y: 8, z: 6, pad: 0.2 },
                    legFR: { x: -9, y: 8, z: 6, pad: 0.2 },
                    legBL: { x: 9, y: 8, z: -6, pad: 0.2 },
                    legBR: { x: -9, y: 8, z: -6, pad: 0.2 },
                    eyes: { open: 1, happy: 0.85, dizzy: 0, lookX: 0, lookY: 0, phase: 0 },
                    mouth: { open: 0.35, smile: 1 }
                });
            }
        },
        purr360: { loop: false, pose: splitsSeq },
        spinFall: { loop: false, pose: spinFallSeq }
    };

    // Bamboo-weave green ball prop (matches yarn.js API & radius 17)
    function createBambooBall() {
        const b = {
            x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, r: 17,
            tail: [],
            m: [0.8, 0.36, 0.48, -0.6, 0.48, 0.64, 0, -0.8, 0.6]
        };
        const bands = [];
        for (let axis = 0; axis < 3; axis++) {
            for (const s of [1, -1]) {
                for (let u = -1; u <= 1; u++) {
                    const m = (axis + 1) % 3;
                    const d = u * 0.34;
                    const rr = Math.sqrt(1 - d * d);
                    const pts = [];
                    for (let f = -9; f <= 9; f++) {
                        const v = (f / 9) * 0.92;
                        const pt = [0, 0, 0];
                        pt[m] = d;
                        pt[axis] = s * rr * Math.cos(v);
                        pt[3 - axis - m] = rr * Math.sin(v);
                        pts.push(pt);
                    }
                    bands.push(pts);
                }
            }
        }

        function rotate(dx, dz) {
            const len = Math.hypot(dx, dz);
            if (len < 1e-4) return;
            const ang = len / b.r;
            const ax = dz / len;
            const az = -dx / len;
            const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
            const R = [
                t * ax * ax + c, -s * az, t * ax * az,
                s * az, c, -s * ax,
                t * ax * az, s * ax, t * az * az + c
            ];
            const M = b.m;
            const out = [];
            for (let r = 0; r < 3; r++) {
                for (let col = 0; col < 3; col++) {
                    out.push(R[r * 3] * M[col] + R[r * 3 + 1] * M[3 + col] + R[r * 3 + 2] * M[6 + col]);
                }
            }
            b.m = out;
        }

        function bounds(x0, w, y0, h, scale, reset) {
            b.r = 17 * scale;
            if (reset) {
                b.tail = [];
                b.x = b.z = b.y = 0;
                for (let i = 0; i < 6; i++) b.tail.push({ x: i * 4.5, z: 0 });
            }
        }

        function carry(nx, nz) {
            rotate(nx - b.x, nz - b.z);
            b.x = nx;
            b.z = nz;
        }

        function draw(ctx, tailDir) {
            const r = b.r;
            const cx = b.x;
            const cy = b.z * SIN_E - (b.y + r) * COS_E;
            const dir = tailDir || 1;
            const wave = (b.tail && b.tail.length > 0 ? b.tail[b.tail.length - 1].z : 0) * 0.04;

            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            const sx = b.x + r * 0.5;
            const sy = b.z * SIN_E + r * 0.1;
            ctx.fillStyle = 'rgba(0,0,0,0.03)';
            for (let i = 0; i < 6; i++) {
                const sr = r * (1.22 - i * 0.12);
                ctx.beginPath();
                ctx.ellipse(sx, sy, sr, sr * SIN_E, 0, 0, TAU);
                ctx.fill();
            }

            const drawLeaf = (lx, ly, ang, len, wid, col) => {
                ctx.save();
                ctx.translate(lx, ly);
                ctx.rotate(ang);
                ctx.fillStyle = col;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.quadraticCurveTo(len * 0.45, -wid, len, 0);
                ctx.quadraticCurveTo(len * 0.45, wid, 0, 0);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            };

            const stemX = cx + dir * (r * 0.72);
            const stemY = cy + r * 0.42;
            const baseAng = dir > 0 ? 0.08 : Math.PI - 0.08;

            // Sticker backing (exact CatRig OUTLINE = 3.1)
            drawLeaf(stemX, stemY, baseAng - dir * (0.26 + wave), 24, 8.4, COL.sticker);
            drawLeaf(stemX, stemY + 1, baseAng + dir * (0.24 - wave), 19, 7.0, COL.sticker);
            ctx.beginPath();
            ctx.arc(cx, cy, r + OUTLINE, 0, TAU);
            ctx.fillStyle = COL.sticker;
            ctx.fill();

            // Soft-shaded trailing bamboo leaves (no heavy dark outer border)
            const drawShadedLeaf = (lx, ly, ang, len, wid, cHi, cLo) => {
                ctx.save();
                ctx.translate(lx, ly);
                ctx.rotate(ang);
                const lg = ctx.createLinearGradient(0, -wid * 0.6, len, wid * 0.6);
                lg.addColorStop(0, cLo);
                lg.addColorStop(0.45, cHi);
                lg.addColorStop(1, cLo);
                ctx.fillStyle = lg;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.quadraticCurveTo(len * 0.45, -wid, len, 0);
                ctx.quadraticCurveTo(len * 0.45, wid, 0, 0);
                ctx.closePath();
                ctx.fill();
                // Delicate center vein highlight
                ctx.strokeStyle = 'rgba(235, 255, 220, 0.55)';
                ctx.lineWidth = 0.85;
                ctx.beginPath();
                ctx.moveTo(2, 0);
                ctx.lineTo(len * 0.82, 0);
                ctx.stroke();
                ctx.restore();
            };

            drawShadedLeaf(stemX, stemY, baseAng - dir * (0.26 + wave), 21.5, 5.2, COL.bambooLight, COL.bamboo);
            drawShadedLeaf(stemX, stemY + 1, baseAng + dir * (0.24 - wave), 16.5, 4.3, COL.bamboo, COL.bambooDark);

            // 3D radial-shaded bamboo sphere
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, TAU);
            const ballGrad = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.38, r * 0.12, cx, cy, r * 1.05);
            ballGrad.addColorStop(0, COL.bambooHi);
            ballGrad.addColorStop(0.55, COL.bamboo);
            ballGrad.addColorStop(1, COL.bambooDark);
            ctx.fillStyle = ballGrad;
            ctx.fill();
            ctx.clip();

            // Softened bamboo weave bands
            const M = b.m;
            ctx.strokeStyle = 'rgba(34, 94, 40, 0.62)';
            ctx.lineWidth = Math.max(1.25, r * 0.082);
            ctx.beginPath();
            for (const pts of bands) {
                let on = false;
                for (const pt of pts) {
                    const rx = M[0] * pt[0] + M[1] * pt[1] + M[2] * pt[2];
                    const ry = M[3] * pt[0] + M[4] * pt[1] + M[5] * pt[2];
                    const rz = M[6] * pt[0] + M[7] * pt[1] + M[8] * pt[2];
                    if (rz * COS_E + ry * SIN_E < 0) { on = false; continue; }
                    const px = cx + rx * r;
                    const py = cy + (rz * SIN_E - ry * COS_E) * r;
                    if (on) ctx.lineTo(px, py);
                    else ctx.moveTo(px, py);
                    on = true;
                }
            }
            ctx.stroke();

            // Soft specular rim arc
            ctx.strokeStyle = 'rgba(226, 252, 206, 0.65)';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(cx - r * 0.18, cy - r * 0.18, r * 0.56, -Math.PI * 0.85, -Math.PI * 0.35);
            ctx.stroke();

            ctx.restore();
        }

        return { b, bounds, carry, draw };
    }

    global.PandaRig = { draw: drawPanda, solve: solveRig, project, drawBones, ELEVATION: ELEV };
    global.PandaClips = PandaClips;
    global.createBambooBall = createBambooBall;
})(typeof globalThis !== 'undefined' ? globalThis : window);
