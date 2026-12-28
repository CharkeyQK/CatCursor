// Beijing Zoo giant panda "萌兰" (西直门三太子) extension for CatRig.
// Registers animal "panda" via CatRig.addAnimal without modifying cat.js.
(function (global) {
    'use strict';

    const Rig = global.CatRig;
    const Clips = global.CatClips;
    if (!Rig || !Clips) throw new Error('panda.js requires cat.js loaded first');

    const TAU = Math.PI * 2;
    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const mix = (a, b, t) => a + (b - a) * t;
    const smooth = (a, b, t) => {
        const u = clamp((t - a) / (b - a), 0, 1);
        return u * u * (3 - 2 * u);
    };

    const INK = '#1D1F25';
    const INK_DEEP = '#14161B';
    const INK_SHEEN = '#2F333E';
    const FUR = '#F8F7F2';
    const FUR_SHADE = '#E5E1D6';
    const BLUSH = 'rgba(244, 146, 166, 0.46)';
    const MOUTH = '#D46B7A';
    const BAMBOO = '#4EB851';
    const BAMBOO_LIGHT = '#A5E488';
    const BAMBOO_DARK = '#2B6D30';
    const STICKER = '#F6F6F3';

    function drawCapsule(ctx, p0, p1, r0, r1, color) {
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const len = Math.hypot(dx, dy);
        ctx.fillStyle = color;
        if (len < 0.01) {
            ctx.beginPath();
            ctx.arc(p0.x, p0.y, Math.max(r0, r1), 0, TAU);
            ctx.fill();
            return;
        }
        const nx = -dy / len;
        const ny = dx / len;
        ctx.beginPath();
        ctx.arc(p0.x, p0.y, r0, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
        ctx.arc(p1.x, p1.y, r1, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
        ctx.closePath();
        ctx.fill();
    }

    function drawRoundLump(ctx, rig, nq, x, y, z, rx, ry, rz, color) {
        ctx.fillStyle = color;
        ctx.beginPath();
        nq.lump(ctx, rig, x, y, z, rx, ry, rz);
        ctx.fill();
    }

    function drawDecalOval(ctx, dec, rx, ry, rot, color) {
        const cr = Math.cos(rot);
        const sr = Math.sin(rot);
        ctx.fillStyle = color;
        ctx.beginPath();
        const steps = 28;
        let started = false;
        for (let i = 0; i <= steps; i++) {
            const a = (i / steps) * TAU;
            const ex = Math.cos(a) * rx;
            const ey = Math.sin(a) * ry;
            const u = ex * cr - ey * sr;
            const v = ex * sr + ey * cr;
            const pt = dec(u, v);
            if (!pt.ok) continue;
            if (!started) {
                ctx.moveTo(pt.u, pt.v);
                started = true;
            } else {
                ctx.lineTo(pt.u, pt.v);
            }
        }
        if (started) {
            ctx.closePath();
            ctx.fill();
        }
    }

    function drawLegCapsuleList(list, leg, nq, rHip, rKnee, rPaw, biasDepth) {
        const pHip = nq.project(leg.hip);
        const pKnee = nq.project(leg.knee);
        const pPaw = nq.project(leg.paw);
        const depth = (pHip.depth + pKnee.depth * 1.3 + pPaw.depth * 1.5) / 3.8 + biasDepth;
        list.push({
            depth,
            draw(ctx) {
                drawCapsule(ctx, pHip, pKnee, rHip, rKnee, INK);
                drawCapsule(ctx, pKnee, pPaw, rKnee, rPaw, INK);
                // Soft inner paw pad sheen for volume on black legs
                ctx.fillStyle = INK_SHEEN;
                ctx.beginPath();
                ctx.ellipse(pPaw.x - rPaw * 0.14, pPaw.y - rPaw * 0.16, rPaw * 0.40, rPaw * 0.25, -0.3, 0, TAU);
                ctx.fill();
            }
        });
    }

    function drawBambooShoot(ctx, rig, pose, nq) {
        const pL = nq.project(rig.legFL.paw);
        const pR = nq.project(rig.legFR.paw);
        const pH = nq.project(rig.head);
        const midX = (pL.x + pR.x) * 0.5;
        const midY = (pL.y + pR.y) * 0.5 + 8.0;
        const phase = (pose.fx && pose.fx.bambooPhase) || 0;
        const sway = Math.sin(phase * TAU * 2) * 0.06;
        const bob = Math.sin(phase * TAU * 4) * 1.1;

        const toMouthX = (pH.x - midX) * 0.2;
        const tilt = clamp(toMouthX * 0.015, -0.22, 0.22) + sway + 0.14;

        ctx.save();
        ctx.translate(midX, midY + bob);
        ctx.rotate(tilt);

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

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = STICKER;
        ctx.lineWidth = 12.0;
        ctx.beginPath();
        ctx.moveTo(0, 11);
        ctx.lineTo(0, -10.5);
        ctx.stroke();

        drawLeaf(2, -9.5, -0.45, 13.5, 5.2, STICKER);
        drawLeaf(-2, -8.5, -2.55, 11.5, 4.6, STICKER);

        ctx.strokeStyle = BAMBOO_DARK;
        ctx.lineWidth = 7.6;
        ctx.beginPath();
        ctx.moveTo(0, 10);
        ctx.lineTo(0, -10);
        ctx.stroke();

        ctx.strokeStyle = BAMBOO;
        ctx.lineWidth = 5.6;
        ctx.beginPath();
        ctx.moveTo(0, 10);
        ctx.lineTo(0, -10);
        ctx.stroke();

        ctx.strokeStyle = BAMBOO_LIGHT;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-1.1, 8.5);
        ctx.lineTo(-1.1, -8.5);
        ctx.stroke();

        for (const ry of [-5.5, 2.0, 8.0]) {
            ctx.strokeStyle = BAMBOO_LIGHT;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(-3.3, ry);
            ctx.lineTo(3.3, ry);
            ctx.stroke();

            ctx.strokeStyle = BAMBOO_DARK;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(-3.3, ry + 1.2);
            ctx.lineTo(3.3, ry + 1.2);
            ctx.stroke();
        }

        drawLeaf(1.5, -9.5, -0.45, 11.0, 3.4, BAMBOO_DARK);
        drawLeaf(1.5, -9.5, -0.45, 9.5, 2.5, BAMBOO_LIGHT);
        drawLeaf(-1.5, -8.5, -2.55, 9.2, 3.0, BAMBOO_DARK);
        drawLeaf(-1.5, -8.5, -2.55, 8.0, 2.2, BAMBOO);

        ctx.restore();
    }

    Rig.addAnimal('panda', {
        dim: {
            skull: [26.5, 21.5, 22.0],
            thigh: 10.2,
            shin: 9.8,
            upper: 9.6,
            fore: 9.6,
            tailN: 4,
            tailLen: 7.5,
            tailR0: 5.0,
            tailR1: 4.4,
            outline: 3.1,
            eyeAz: 0.48,
            eyeEl: 0.16,
            eyeR: 5.0,
            eyeW: 1.5,
            spinEl: 0.99,
            spinR: 7.4,
            spokeL: 5.4,
            spokeW: 3.5
        },
        body: {
            pelvis: [17.8, 17.8],
            mid: [18.2, 18.2],
            chest: [16.6, 17.0],
            neck: [12.8, 13.8],
            front: [7.6, 6.6],
            back: [[8.8, 10.8], [7.6, 9.0]],
            paw: 5.8,
            foot: [5.2, 7.2, 5.6]
        },
        head: 0.84,
        headPull: 0.84,
        earMelt: 1.5,
        earLoose: true,
        eyes: false,
        mouth: false,
        word: 'NOM',
        coats: {
            panda: {
                label: 'Beijing Zoo giant panda Meng Lan',
                fur: FUR,
                rim: '#ECE9E0',
                eye: '#FFFFFF',
                lid: '#FFFFFF',
                pupil: INK_DEEP,
                spin: [[255, 255, 255], [36, 38, 44]],
                stripe: null,
                mouth: MOUTH
            }
        },
        skull() {
            // Protruding 3D bear snout so side profile reads clearly as a panda muzzle
            return [[{ x: 0, y: -4.8, z: 17.2, r: [10.8, 8.6, 10.2] }]];
        },
        ears(side, earPose) {
            const p = (earPose && earPose.pitch) || 0;
            const s = (earPose && earPose.splay) || 0;
            // High round black ears positioned cleanly atop the skull
            return [
                {
                    x: side * 14.8,
                    y: 22.6 - p * 1.8,
                    z: -3.2 - p * 1.0,
                    hw: 7.5,
                    hh: 7.3,
                    th: 4.6,
                    a: -p * 0.2,
                    b: side * (0.22 + s * 0.15)
                },
                {
                    x: side * 13.6,
                    y: 20.0 - p * 1.2,
                    z: -3.4 - p * 0.7,
                    hw: 6.4,
                    hh: 6.0,
                    th: 4.2,
                    a: -p * 0.15,
                    b: side * 0.15
                }
            ];
        },
        paint(ctx, rig, pose, nq) {
            const items = [];

            ctx.fillStyle = FUR;
            ctx.fillRect(-300, -300, 600, 600);

            const pHead = nq.project(rig.head);
            const pMid = nq.project(nq.spine(rig, 0.44));
            const pPelvis = nq.project(rig.pelvis);
            const pChest = nq.project(rig.chest);
            const pSaddleBack = nq.project(nq.spine(rig, 0.76));
            const pFLHip = nq.project(rig.legFL.hip);
            const pFRHip = nq.project(rig.legFR.hip);

            // Round black ears ALWAYS tucked cleanly behind the white skull/cheek lump
            for (const [side] of [[1], [-1]]) {
                items.push({
                    depth: pHead.depth - 1.2,
                    draw(c) {
                        drawRoundLump(c, rig, nq, side * 14.8, 22.6, -3.2, 9.2, 9.0, 6.2, INK);
                        drawRoundLump(c, rig, nq, side * 13.6, 20.0, -3.4, 8.0, 7.6, 5.4, INK);
                    }
                });
            }

            // Wide clean cream-white mid-body & belly (separates black shoulder strap from hind legs!)
            const pBellyFront = nq.project(nq.spine(rig, 0.72));
            items.push({
                depth: pMid.depth - 0.35,
                draw(c) {
                    drawCapsule(c, pPelvis, pBellyFront, 18.6, 18.6, FUR);
                    // Gentle bottom shading for roundness on white wallpapers
                    c.fillStyle = FUR_SHADE;
                    c.beginPath();
                    c.ellipse(pPelvis.x * 0.65 + pMid.x * 0.35, pPelvis.y * 0.65 + pMid.y * 0.35 + 5.5, 14.5, 6.5, 0, 0, TAU);
                    c.fill();
                }
            });

            // Narrow, crisp black shoulder strap ("小背带") across front shoulders only
            items.push({
                depth: pChest.depth + 0.12,
                draw(c) {
                    drawCapsule(c, pSaddleBack, pChest, 12.4, 13.2, INK);
                    drawCapsule(c, pChest, pFLHip, 9.6, 9.0, INK);
                    drawCapsule(c, pChest, pFRHip, 9.6, 9.0, INK);
                    drawCapsule(c, pFLHip, pFRHip, 8.6, 8.6, INK);
                }
            });

            // White head lump + protruding 3D bear snout lump
            items.push({
                depth: pHead.depth,
                draw(c) {
                    drawRoundLump(c, rig, nq, 0, 0, 0, 27.6, 22.6, 23.0, 'rgba(58,61,72,0.20)');
                    drawRoundLump(c, rig, nq, 0, 0, 0, 26.8, 21.8, 22.2, FUR);
                }
            });

            const pSnout = nq.project(nq.hp(rig, 0, -4.8, 17.2));
            items.push({
                depth: pSnout.depth + 0.15,
                draw(c) {
                    drawRoundLump(c, rig, nq, 0, -4.8, 17.2, 11.4, 9.2, 10.8, FUR);
                    drawRoundLump(c, rig, nq, 0, -5.6, 17.2, 10.2, 6.8, 9.8, 'rgba(229,225,214,0.45)');
                    drawRoundLump(c, rig, nq, 0, -4.5, 17.2, 10.8, 8.6, 10.2, FUR);
                }
            });

            // Compact black front & hind legs (clearly separated by white belly in side view)
            drawLegCapsuleList(items, rig.legFL, nq, 8.4, 7.4, 6.6, 0.7);
            drawLegCapsuleList(items, rig.legFR, nq, 8.4, 7.4, 6.6, 0.7);
            drawLegCapsuleList(items, rig.legBL, nq, 9.2, 8.0, 6.8, 0.45);
            drawLegCapsuleList(items, rig.legBR, nq, 9.2, 8.0, 6.8, 0.45);

            // Compact authentic round WHITE pom-pom tail
            const tailTip = rig.tail[rig.tail.length - 1];
            const pTail = nq.project(tailTip);
            items.push({
                depth: pTail.depth + 0.25,
                draw(c) {
                    c.fillStyle = FUR_SHADE;
                    c.beginPath();
                    c.arc(pTail.x + 0.5, pTail.y + 0.8, 5.7, 0, TAU);
                    c.fill();
                    c.fillStyle = FUR;
                    c.beginPath();
                    c.arc(pTail.x, pTail.y, 5.2, 0, TAU);
                    c.fill();
                }
            });

            items.sort((a, b) => a.depth - b.depth);
            for (const item of items) item.draw(ctx);
        },
        faceUnder(ctx, rig, pose, nq) {
            // Iconic tilted oval black eye patches + rosy cheeks (visible in front, 3/4, and side profile!)
            for (const side of [1, -1]) {
                const decPatch = nq.decal(rig, side * 0.50, 0.15);
                const vis = smooth(0.06, 0.24, decPatch(0, 0).f);
                if (vis <= 0.01) continue;
                ctx.save();
                ctx.globalAlpha = vis;
                drawDecalOval(ctx, decPatch, 8.4, 6.5, side * 0.28, INK);
                ctx.restore();

                const decBlush = nq.decal(rig, side * 0.64, -0.14);
                const bVis = smooth(0.08, 0.28, decBlush(0, 0).f);
                if (bVis > 0.01) {
                    ctx.save();
                    ctx.globalAlpha = bVis;
                    drawDecalOval(ctx, decBlush, 4.3, 2.5, 0, BLUSH);
                    ctx.restore();
                }
            }
        },
        face(ctx, rig, pose, nq, opts) {
            const eyes = pose.eyes || {};
            const open = clamp(eyes.open == null ? 1 : eyes.open, 0, 1.25);
            const happy = clamp(eyes.happy || 0, 0, 1);
            const dizzy = clamp(eyes.dizzy || 0, 0, 1);
            const lookX = clamp(eyes.lookX || 0, -1, 1) * 0.08;
            const lookY = clamp(eyes.lookY || 0, -1, 1) * 0.08;
            const minW = opts.minW || 0.5;

            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            // Eyes centered inside each black eye patch
            for (const side of [1, -1]) {
                const dec = nq.decal(rig, side * 0.49 + lookX, 0.17 + lookY);
                const center = dec(0, 0);
                const vis = smooth(0.08, 0.26, center.f);
                if (vis <= 0.01) continue;

                ctx.save();
                ctx.globalAlpha = vis;
                if (dizzy > 0.5) {
                    const pts = [];
                    const ph = (eyes.phase || 0) * side;
                    for (let i = 0; i <= 26; i++) {
                        const u = i / 26;
                        const a = u * TAU * 2.1 + ph;
                        const r = 4.4 * (0.08 + 0.92 * u);
                        pts.push(dec(Math.cos(a) * r * side, Math.sin(a) * r));
                    }
                    ctx.strokeStyle = '#FFFFFF';
                    nq.strokeDecal(ctx, pts, false, 1.4, minW);
                } else if (happy > 0.45) {
                    const pts = [];
                    for (let i = 0; i <= 14; i++) {
                        const u = i / 14;
                        const t = u * 2 - 1;
                        pts.push(dec(t * 3.6, (1 - t * t) * 2.6 - 0.9));
                    }
                    ctx.strokeStyle = '#FFFFFF';
                    nq.strokeDecal(ctx, pts, false, 1.75, minW);
                } else if (open < 0.35) {
                    const pts = [];
                    for (let i = 0; i <= 14; i++) {
                        const u = i / 14;
                        const t = u * 2 - 1;
                        pts.push(dec(t * 3.6, -(1 - t * t) * 2.3 + 0.6));
                    }
                    ctx.strokeStyle = '#FFFFFF';
                    nq.strokeDecal(ctx, pts, false, 1.65, minW);
                } else {
                    drawDecalOval(ctx, dec, 4.0, 4.1, 0, '#FFFFFF');
                    drawDecalOval(ctx, dec, 2.9, 3.0, 0, INK_DEEP);
                    const g1 = dec(-1.0 * side, 1.15);
                    if (g1.ok) {
                        ctx.fillStyle = '#FFFFFF';
                        ctx.beginPath();
                        ctx.arc(g1.u, g1.v, 1.38, 0, TAU);
                        ctx.fill();
                    }
                    const g2 = dec(1.0 * side, -0.9);
                    if (g2.ok) {
                        ctx.fillStyle = '#FFFFFF';
                        ctx.beginPath();
                        ctx.arc(g2.u, g2.v, 0.74, 0, TAU);
                        ctx.fill();
                    }
                }
                ctx.restore();
            }

            // Cute black nose + :3 smile placed right on the tip of the 3D protruding bear snout!
            const noseVisCheck = nq.decal(rig, 0, -0.15)(0, 0).f;
            if (noseVisCheck > -0.35) {
                const nVis = smooth(-0.35, -0.05, noseVisCheck);
                const pNose = nq.project(nq.hp(rig, 0, -3.0, 27.6));
                const pMouthL = nq.project(nq.hp(rig, 3.8, -6.2, 25.4));
                const pMouthR = nq.project(nq.hp(rig, -3.8, -6.2, 25.4));
                const pMouthC = nq.project(nq.hp(rig, 0, -5.8, 26.8));

                ctx.save();
                ctx.globalAlpha = nVis;

                // Inverted rounded-triangle nose button on snout tip
                ctx.fillStyle = INK_DEEP;
                ctx.beginPath();
                ctx.ellipse(pNose.x, pNose.y, 3.6, 2.5, 0, 0, TAU);
                ctx.fill();
                ctx.fillStyle = 'rgba(255,255,255,0.62)';
                ctx.beginPath();
                ctx.ellipse(pNose.x - 1.0, pNose.y - 0.8, 1.05, 0.55, -0.3, 0, TAU);
                ctx.fill();

                const mouthOpen = clamp((pose.mouth && pose.mouth.open) || 0, 0, 1);
                if (mouthOpen > 0.12) {
                    ctx.fillStyle = MOUTH;
                    ctx.beginPath();
                    ctx.ellipse(pMouthC.x, pMouthC.y + 1.8, 2.5, 1.3 + mouthOpen * 1.9, 0, 0, TAU);
                    ctx.fill();
                }

                // Delicate ':3' smile curve
                ctx.strokeStyle = INK_DEEP;
                ctx.lineWidth = Math.max(1.15, minW);
                ctx.beginPath();
                ctx.moveTo(pNose.x, pNose.y + 1.8);
                ctx.lineTo(pMouthC.x, pMouthC.y);
                ctx.quadraticCurveTo((pMouthC.x + pMouthL.x) * 0.5, pMouthC.y + 2.2, pMouthL.x, pMouthL.y);
                ctx.moveTo(pMouthC.x, pMouthC.y);
                ctx.quadraticCurveTo((pMouthC.x + pMouthR.x) * 0.5, pMouthC.y + 2.2, pMouthR.x, pMouthR.y);
                ctx.stroke();

                ctx.restore();
            }

            // Fresh emerald bamboo shoot when sitting & munching!
            if (pose.fx && pose.fx.bamboo > 0) {
                drawBambooShoot(ctx, rig, pose, nq);
            }
        }
    });

    function clonePose(p) {
        const out = {};
        for (const k in p) out[k] = Object.assign({}, p[k]);
        return out;
    }

    function lerpPose(a, b, t) {
        const out = {};
        const u = clamp(t, 0, 1);
        for (const k in a) {
            if (typeof a[k] === 'object' && a[k] !== null) {
                out[k] = {};
                for (const prop in a[k]) {
                    const av = a[k][prop];
                    const bv = (b[k] && b[k][prop] != null) ? b[k][prop] : av;
                    out[k][prop] = (typeof av === 'number' && typeof bv === 'number') ? mix(av, bv, u) : (u < 0.5 ? av : bv);
                }
            }
        }
        return out;
    }

    function mengLanSitPose(t) {
        // Meng Lan's relaxed half-splits sit hugging & munching bamboo shoot!
        const p = clonePose(Clips.clips.sit.pose(t));
        const chew = Math.max(0, Math.sin(t * TAU * 4));
        const sway = Math.sin(t * TAU);
        p.pelvis = { x: 0, y: 13.0, z: -6, roll: 0 };
        p.chest = { x: 0, y: 30.0, z: 2.5, roll: sway * 0.045 };
        p.head = {
            x: 0,
            y: 55.5 + chew * 1.4,
            z: 10.5,
            yaw: 0.24 + sway * 0.12,
            pitch: 0.08 + chew * 0.07,
            roll: sway * 0.08
        };
        p.earL = { pitch: 0.10 + chew * 0.07, splay: 0.08 };
        p.earR = { pitch: 0.10 + chew * 0.07, splay: 0.08 };
        p.legBL = { x: 21.0, y: 1.0, z: 10.0, curl: 0 };
        p.legBR = { x: -21.0, y: 1.0, z: 10.0, curl: 0 };
        p.legFL = { x: 8.2, y: 21.0 + chew * 1.4, z: 21.0, curl: 0.35 };
        p.legFR = { x: -8.2, y: 21.0 + chew * 1.4, z: 21.0, curl: 0.35 };
        p.tail = { lift: 0.12, side: 0, curlUp: 0.15, curlSide: 0, wave: 0, phase: 0, ground: 1 };
        p.eyes = { open: 1, lookX: 0, lookY: 0, happy: 0.72, dizzy: 0, phase: 0 };
        p.mouth = { open: 0.18 + chew * 0.36 };
        p.fx = Object.assign({}, p.fx, { bamboo: 1, bambooPhase: t });
        return p;
    }

    function mengLanSleepPose(t) {
        // Meng Lan's iconic "四脚朝天仰面大字睡" (belly-up starfish snooze with all 4 paws pointing skyward!)
        const p = clonePose(Clips.clips.sleep.pose(t));
        const breath = Math.sin(t * TAU);
        p.root = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, pivotY: 0, squash: 1 };
        p.pelvis = { x: 0, y: 11.5 + breath * 0.6, z: -12.0, roll: 0.04 };
        p.chest = { x: 0, y: 13.5 + breath * 1.4, z: 9.0, roll: -0.04 };
        p.head = {
            x: 1.0,
            y: 23.0 + breath * 0.9,
            z: 24.5,
            yaw: 0.22 + breath * 0.05,
            pitch: -0.40,
            roll: 0.14
        };
        p.earL = { pitch: 0.18, splay: 0.20 };
        p.earR = { pitch: 0.18, splay: 0.20 };
        // All four black limbs kicked skyward & relaxed wide open!
        p.legFL = { x: 16.5, y: 30.0 + breath * 1.4, z: 12.5, curl: 0.45 };
        p.legFR = { x: -16.5, y: 28.5 - breath * 0.9, z: 14.5, curl: 0.45 };
        p.legBL = { x: 19.0, y: 24.5 + breath * 1.0, z: -15.5, curl: 0.35 };
        p.legBR = { x: -19.0, y: 26.0 - breath * 0.8, z: -13.5, curl: 0.35 };
        p.tail = { lift: 0.05, side: 0, curlUp: 0.05, curlSide: 0, wave: 0, phase: 0, ground: 1 };
        p.eyes = { open: 0, lookX: 0, lookY: 0, happy: 0, dizzy: 0, phase: 0 };
        p.mouth = { open: 0.06 + Math.max(0, breath) * 0.12 };
        p.fx = Object.assign({}, p.fx, { zzz: 1, bamboo: 0, hearts: 0, phase: t });
        return p;
    }

    const PandaClips = {
        walk: {
            loop: true,
            pose(t) {
                const p = clonePose(Clips.clips.walk.pose(t));
                const w = Math.sin(t * TAU);
                // Sturdy Meng Lan waddle with compact rear pelvis
                p.pelvis.y = Math.max(20, p.pelvis.y - 3.5);
                p.pelvis.z = -14.5;
                p.chest.y = Math.max(22, p.chest.y - 3.5);
                p.head.y -= 4.0;
                p.pelvis.roll += w * 0.14;
                p.chest.roll += w * 0.11;
                p.head.roll -= w * 0.09;
                p.legFL.x = 9.5;
                p.legFR.x = -9.5;
                p.legBL.x = 10.5;
                p.legBR.x = -10.5;
                p.earL.pitch = 0.06 + w * 0.07;
                p.earR.pitch = 0.06 - w * 0.07;
                p.tail.lift = 0.15;
                return p;
            }
        },
        run: {
            loop: true,
            pose(t) {
                const p = clonePose(Clips.clips.run.pose(t));
                const b = Math.abs(Math.sin(t * TAU));
                p.pelvis.y -= 3.0;
                p.pelvis.z = -15.0;
                p.chest.y -= 3.0;
                p.head.y -= 3.5;
                p.pelvis.roll += Math.sin(t * TAU) * 0.12;
                p.chest.roll -= Math.sin(t * TAU) * 0.08;
                p.earL.pitch = 0.12 + b * 0.14;
                p.earR.pitch = 0.12 + b * 0.14;
                p.tail.lift = 0.15;
                return p;
            }
        },
        idle: {
            loop: true,
            pose(t) {
                const p = clonePose(Clips.clips.idle.pose(t));
                const b = Math.sin(t * TAU);
                p.pelvis.y = 23.5 + b * 0.8;
                p.pelvis.z = -14.0;
                p.chest.y = 25.0 + b * 1.0;
                p.head.y = 47.0 + b * 1.3;
                p.earL.pitch = 0.05 + b * 0.05;
                p.earR.pitch = 0.05 + b * 0.05;
                p.tail.lift = 0.12;
                return p;
            }
        },
        sit: {
            loop: true,
            pose: mengLanSitPose
        },
        lieDown: {
            loop: false,
            pose(t) {
                // Smooth roll-back from bamboo-munching sit into Meng Lan's belly-up starfish snooze!
                const u = smooth(0.0, 1.0, t);
                const p = lerpPose(mengLanSitPose(0), mengLanSleepPose(0), u);
                p.fx = Object.assign({}, p.fx, {
                    bamboo: t < 0.15 ? 1 : 0,
                    bambooPhase: t,
                    zzz: t > 0.72 ? smooth(0.72, 1.0, t) : 0,
                    phase: t
                });
                return p;
            }
        },
        sleep: {
            loop: true,
            pose: mengLanSleepPose
        },
        purr360: {
            loop: false,
            pose(t) {
                // Meng Lan's legendary "标准一字马" (180° gymnast splits!) with waving paws & hearts
                const inOut = smooth(0.0, 0.22, t) * (1 - smooth(0.82, 1.0, t));
                const wave = Math.sin(t * TAU * 3);
                const p = clonePose(Clips.clips.sit.pose(0));
                p.root = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, pivotY: 0, squash: 1 };
                p.pelvis = { x: 0, y: mix(23.5, 9.0, inOut), z: mix(-14, -4, inOut), roll: 0 };
                p.chest = { x: 0, y: mix(25, 27.5, inOut), z: mix(14, 1.5, inOut), roll: wave * 0.08 * inOut };
                p.head = {
                    x: 0,
                    y: mix(47, 52.0 + Math.abs(wave) * 1.5, inOut),
                    z: mix(23, 8.0, inOut),
                    yaw: wave * 0.18 * inOut,
                    pitch: -0.06 * inOut,
                    roll: wave * 0.12 * inOut
                };
                p.earL = { pitch: 0.12 + Math.abs(wave) * 0.14 * inOut, splay: 0.14 * inOut };
                p.earR = { pitch: 0.12 + Math.abs(wave) * 0.14 * inOut, splay: 0.14 * inOut };
                // Full 180° wide horizontal splits!
                p.legBL = { x: mix(10.5, 36.0, inOut), y: mix(0, 1.0, inOut), z: mix(-14, 2.0, inOut), curl: 0 };
                p.legBR = { x: mix(-10.5, -36.0, inOut), y: mix(0, 1.0, inOut), z: mix(-14, 2.0, inOut), curl: 0 };
                // Raising & happily waving both front paws overhead
                p.legFL = { x: mix(9.5, 17.0, inOut), y: mix(0, 38.0 + wave * 4.5, inOut), z: mix(17, 10.0, inOut), curl: 0.15 * inOut };
                p.legFR = { x: mix(-9.5, -17.0, inOut), y: mix(0, 38.0 - wave * 4.5, inOut), z: mix(17, 10.0, inOut), curl: 0.15 * inOut };
                p.tail = { lift: 0.12, side: 0, curlUp: 0.1, curlSide: 0, wave: 0, phase: 0, ground: 1 };
                p.eyes = { open: 1, lookX: 0, lookY: 0, happy: inOut > 0.25 ? 1 : 0, dizzy: 0, phase: 0 };
                p.mouth = { open: 0.22 * inOut };
                p.fx = Object.assign({}, p.fx, { hearts: inOut > 0.2 ? 1 : 0, phase: t, bamboo: 0 });
                return p;
            }
        },
        pushWalk: {
            loop: true,
            pose(t) {
                const p = clonePose(Clips.clips.walk.pose(t));
                const sq = Clips.stretchAt(t, 24.65);
                for (const [part, w] of [['pelvis', 0.85], ['chest', 0.9], ['head', 0.9], ['earL', 1], ['earR', 1]]) {
                    for (const k in p[part]) p[part][k] = mix(p[part][k], sq[part][k], w);
                }
                p.pelvis.y -= 2.5;
                p.pelvis.z = -16.0;
                p.chest.y -= 1.5;
                p.chest.z += 3.5;
                p.head.y -= 2.5;
                p.legFL = { x: 6.2, y: 23.0, z: 54, curl: 0 };
                p.legFR = { x: -6.2, y: 23.0, z: 54, curl: 0 };
                p.legBL.z = p.legBL.z * 1.15 - 5;
                p.legBR.z = p.legBR.z * 1.15 - 5;
                p.tail.lift = 0.14;
                return p;
            }
        },
        stretch: {
            loop: true,
            pose(t) {
                const p = clonePose(Clips.stretchAt(t, 24.65));
                p.pelvis.y -= 2.5;
                p.pelvis.z = -16.0;
                p.chest.y -= 1.5;
                p.chest.z += 3.5;
                p.head.y -= 2.5;
                p.legFL = { x: 6.2, y: 23.0, z: 54, curl: 0 };
                p.legFR = { x: -6.2, y: 23.0, z: 54, curl: 0 };
                p.legBL.z -= 4;
                p.legBR.z -= 4;
                p.tail.lift = 0.14;
                return p;
            }
        }
    };

    // Bamboo-weave green ball prop (matches yarn.js API & radius 17)
    function createBambooBall() {
        const sinE = Math.sin(Rig.ELEVATION);
        const cosE = Math.cos(Rig.ELEVATION);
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
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            const t = 1 - c;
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
            const cy = b.z * sinE - (b.y + r) * cosE;
            const dir = tailDir || 1;
            const wave = (b.tail && b.tail.length > 0 ? b.tail[b.tail.length - 1].z : 0) * 0.04;

            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            const sx = b.x + r * 0.5;
            const sy = b.z * sinE + r * 0.1;
            ctx.fillStyle = 'rgba(0,0,0,0.03)';
            for (let i = 0; i < 6; i++) {
                const sr = r * (1.22 - i * 0.12);
                ctx.beginPath();
                ctx.ellipse(sx, sy, sr, sr * sinE, 0, 0, TAU);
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

            drawLeaf(stemX, stemY, baseAng - dir * (0.26 + wave), 24, 8.6, STICKER);
            drawLeaf(stemX, stemY + 1, baseAng + dir * (0.24 - wave), 19, 7.2, STICKER);
            ctx.beginPath();
            ctx.arc(cx, cy, r + 3.4, 0, TAU);
            ctx.fillStyle = STICKER;
            ctx.fill();

            drawLeaf(stemX, stemY, baseAng - dir * (0.26 + wave), 21.5, 5.8, BAMBOO_DARK);
            drawLeaf(stemX, stemY, baseAng - dir * (0.26 + wave), 19.0, 4.2, BAMBOO_LIGHT);
            drawLeaf(stemX, stemY + 1, baseAng + dir * (0.24 - wave), 16.5, 4.8, BAMBOO_DARK);
            drawLeaf(stemX, stemY + 1, baseAng + dir * (0.24 - wave), 14.5, 3.4, BAMBOO);

            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, TAU);
            ctx.fillStyle = BAMBOO;
            ctx.fill();
            ctx.clip();

            const M = b.m;
            ctx.strokeStyle = BAMBOO_DARK;
            ctx.lineWidth = Math.max(1.4, r * 0.095);
            ctx.beginPath();
            for (const pts of bands) {
                let on = false;
                for (const pt of pts) {
                    const rx = M[0] * pt[0] + M[1] * pt[1] + M[2] * pt[2];
                    const ry = M[3] * pt[0] + M[4] * pt[1] + M[5] * pt[2];
                    const rz = M[6] * pt[0] + M[7] * pt[1] + M[8] * pt[2];
                    if (rz * cosE + ry * sinE < 0) { on = false; continue; }
                    const px = cx + rx * r;
                    const py = cy + (rz * sinE - ry * cosE) * r;
                    if (on) ctx.lineTo(px, py);
                    else ctx.moveTo(px, py);
                    on = true;
                }
            }
            ctx.stroke();

            ctx.strokeStyle = 'rgba(218, 249, 194, 0.72)';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(cx - r * 0.2, cy - r * 0.2, r * 0.52, -Math.PI * 0.85, -Math.PI * 0.35);
            ctx.stroke();

            ctx.restore();
        }

        return { b, bounds, carry, draw };
    }

    global.PandaClips = PandaClips;
    global.createBambooBall = createBambooBall;
})(typeof globalThis !== 'undefined' ? globalThis : window);
