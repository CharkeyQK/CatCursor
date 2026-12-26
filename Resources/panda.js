// Chengdu giant panda ("滚滚" / "花花") extension for CatRig.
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
    const FUR = '#F7F6F0';
    const FUR_SHADE = '#E7E4DA';
    const BLUSH = 'rgba(244, 146, 166, 0.44)';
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

    function drawProjectedEllipsoid(ctx, center, rx, ry, rot, color) {
        ctx.save();
        ctx.translate(center.x, center.y);
        ctx.rotate(rot);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
    }

    function drawBambooShoot(ctx, rig, pose, nq) {
        const pL = nq.project(rig.legFL.paw);
        const pR = nq.project(rig.legFR.paw);
        const pH = nq.project(rig.head);
        const midX = (pL.x + pR.x) * 0.5;
        const midY = (pL.y + pR.y) * 0.5 + 8.5;
        const phase = (pose.fx && pose.fx.bambooPhase) || 0;
        const sway = Math.sin(phase * TAU * 2) * 0.06;
        const bob = Math.sin(phase * TAU * 4) * 1.1;

        // Angle bamboo slightly from between the paws toward the mouth (kept below eyes!)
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

        // White sticker backing
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = STICKER;
        ctx.lineWidth = 12.0;
        ctx.beginPath();
        ctx.moveTo(0, 11);
        ctx.lineTo(0, -10.5);
        ctx.stroke();

        // Backing for cute low leaves
        drawLeaf(2, -9.5, -0.45, 13.5, 5.2, STICKER);
        drawLeaf(-2, -8.5, -2.55, 11.5, 4.6, STICKER);

        // Bamboo stalk body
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

        // Bright highlight & bamboo segment rings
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

        // Cute tender leaves near the tip (staying below eyes)
        drawLeaf(1.5, -9.5, -0.45, 11.0, 3.4, BAMBOO_DARK);
        drawLeaf(1.5, -9.5, -0.45, 9.5, 2.5, BAMBOO_LIGHT);
        drawLeaf(-1.5, -8.5, -2.55, 9.2, 3.0, BAMBOO_DARK);
        drawLeaf(-1.5, -8.5, -2.55, 8.0, 2.2, BAMBOO);

        ctx.restore();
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
                ctx.ellipse(pPaw.x - rPaw * 0.15, pPaw.y - rPaw * 0.18, rPaw * 0.42, rPaw * 0.28, -0.3, 0, TAU);
                ctx.fill();
            }
        });
    }

    Rig.addAnimal('panda', {
        dim: {
            skull: [28.5, 22.5, 23.0],
            thigh: 10.5,
            shin: 10.0,
            upper: 9.8,
            fore: 9.8,
            tailN: 4,
            tailLen: 10,
            tailR0: 6.2,
            tailR1: 5.4,
            outline: 3.2,
            eyeAz: 0.45,
            eyeEl: 0.10,
            eyeR: 5.2,
            eyeW: 1.5,
            spinEl: 0.99,
            spinR: 7.4,
            spokeL: 5.4,
            spokeW: 3.5
        },
        body: {
            pelvis: [19.5, 19.2],
            mid: [19.0, 19.0],
            chest: [17.4, 17.8],
            neck: [13.5, 14.5],
            front: [8.4, 7.2],
            back: [[9.6, 12.2], [8.2, 10.0]],
            paw: 6.2,
            foot: [5.5, 8.0, 6.0]
        },
        head: 0.84,
        headPull: 0.82,
        earMelt: 1.5,
        earLoose: true,
        eyes: false,
        mouth: false,
        word: 'NOM',
        coats: {
            panda: {
                label: 'Chengdu giant panda',
                fur: FUR,
                rim: '#4E515C',
                eye: '#FFFFFF',
                lid: '#FFFFFF',
                pupil: INK_DEEP,
                spin: [[255, 255, 255], [36, 38, 44]],
                stripe: null,
                mouth: MOUTH
            }
        },
        ears(side, earPose) {
            const p = (earPose && earPose.pitch) || 0;
            const s = (earPose && earPose.splay) || 0;
            // Cute wide round black panda ears on the upper corners of the skull
            return [
                {
                    x: side * 19.4,
                    y: 17.2 - p * 2.0,
                    z: -2.0 - p * 1.2,
                    hw: 8.6,
                    hh: 8.5,
                    th: 5.5,
                    a: -p * 0.22,
                    b: side * (0.26 + s * 0.18)
                },
                {
                    x: side * 17.8,
                    y: 14.8 - p * 1.4,
                    z: -2.4 - p * 0.9,
                    hw: 7.4,
                    hh: 7.0,
                    th: 4.8,
                    a: -p * 0.18,
                    b: side * 0.18
                }
            ];
        },
        paint(ctx, rig, pose, nq) {
            const items = [];

            // Clean warm-white base inside the outer sticker border
            ctx.fillStyle = FUR;
            ctx.fillRect(-300, -300, 600, 600);

            // Round solid black ears (oversized slightly to eliminate white halo crescent)
            for (const [side, ear] of [[1, rig.earL], [-1, rig.earR]]) {
                const pe = nq.project(ear.tip);
                items.push({
                    depth: pe.depth - 0.5,
                    draw(c) {
                        drawRoundLump(c, rig, nq, side * 19.4, 17.2, -2.0, 11.4, 11.2, 8.2, INK);
                        drawRoundLump(c, rig, nq, side * 17.8, 14.8, -2.4, 9.8, 9.4, 7.2, INK);
                        // Tiny subtle ear-inner sheen
                        c.fillStyle = INK_SHEEN;
                        c.beginPath();
                        c.arc(pe.x - side * 0.8, pe.y + 0.6, 2.8, 0, TAU);
                        c.fill();
                    }
                });
            }

            // White head lump with crisp soft-charcoal contour edge for white backgrounds
            const pHead = nq.project(rig.head);
            items.push({
                depth: pHead.depth,
                draw(c) {
                    drawRoundLump(c, rig, nq, 0, 0, 0, 29.8, 23.6, 24.2, 'rgba(58,61,72,0.22)');
                    drawRoundLump(c, rig, nq, 0, 0, 0, 28.6, 22.4, 23.0, FUR);
                }
            });

            // White plump belly / lower torso
            const pPelvis = nq.project(rig.pelvis);
            const pMid = nq.project(nq.spine(rig, 0.45));
            items.push({
                depth: (pPelvis.depth + pMid.depth) * 0.5 - 0.6,
                draw(c) {
                    drawCapsule(c, pPelvis, pMid, 20.5, 19.8, FUR);
                    c.fillStyle = FUR_SHADE;
                    c.beginPath();
                    c.ellipse(pPelvis.x, pPelvis.y + 6.5, 16.0, 7.4, 0, 0, TAU);
                    c.fill();
                }
            });

            // Iconic Chengdu panda black "小披肩" (shoulder saddle connecting both front legs)
            const pChest = nq.project(rig.chest);
            const pSaddleBack = nq.project(nq.spine(rig, 0.56));
            const pFLHip = nq.project(rig.legFL.hip);
            const pFRHip = nq.project(rig.legFR.hip);
            const pNeck = nq.project(rig.neck);
            items.push({
                depth: pChest.depth + 0.3,
                draw(c) {
                    drawCapsule(c, pSaddleBack, pChest, 17.5, 18.8, INK);
                    drawCapsule(c, pFLHip, pFRHip, 11.8, 11.8, INK);
                    drawCapsule(c, pChest, pFLHip, 12.2, 10.6, INK);
                    drawCapsule(c, pChest, pFRHip, 12.2, 10.6, INK);
                    drawProjectedEllipsoid(c, {
                        x: (pChest.x + pNeck.x) * 0.5,
                        y: (pChest.y + pNeck.y) * 0.5 + 1.5
                    }, 18.2, 13.0, 0, INK);
                }
            });

            // Four chunky black legs
            drawLegCapsuleList(items, rig.legFL, nq, 9.6, 8.4, 7.6, 0.8);
            drawLegCapsuleList(items, rig.legFR, nq, 9.6, 8.4, 7.6, 0.8);
            drawLegCapsuleList(items, rig.legBL, nq, 10.8, 9.2, 8.0, 0.4);
            drawLegCapsuleList(items, rig.legBR, nq, 10.8, 9.2, 8.0, 0.4);

            // Authentic short round WHITE pom-pom tail!
            const tailTip = rig.tail[rig.tail.length - 1];
            const pTail = nq.project(tailTip);
            items.push({
                depth: pTail.depth + 0.2,
                draw(c) {
                    c.fillStyle = FUR_SHADE;
                    c.beginPath();
                    c.arc(pTail.x + 0.6, pTail.y + 1.0, 6.8, 0, TAU);
                    c.fill();
                    c.fillStyle = FUR;
                    c.beginPath();
                    c.arc(pTail.x, pTail.y, 6.2, 0, TAU);
                    c.fill();
                }
            });

            items.sort((a, b) => a.depth - b.depth);
            for (const item of items) item.draw(ctx);
        },
        faceUnder(ctx, rig, pose, nq) {
            // Iconic tilted "八字" oval black eye patches + rosy cheek blushes
            for (const side of [1, -1]) {
                const decPatch = nq.decal(rig, side * 0.47, 0.08);
                const vis = smooth(0.06, 0.25, decPatch(0, 0).f);
                if (vis <= 0.01) continue;
                ctx.save();
                ctx.globalAlpha = vis;
                drawDecalOval(ctx, decPatch, 9.0, 7.1, side * 0.28, INK);
                ctx.restore();

                const decBlush = nq.decal(rig, side * 0.68, -0.19);
                const bVis = smooth(0.08, 0.28, decBlush(0, 0).f);
                if (bVis > 0.01) {
                    ctx.save();
                    ctx.globalAlpha = bVis;
                    drawDecalOval(ctx, decBlush, 4.6, 2.8, 0, BLUSH);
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
                const dec = nq.decal(rig, side * 0.45 + lookX, 0.12 + lookY);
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
                        const r = 4.6 * (0.08 + 0.92 * u);
                        pts.push(dec(Math.cos(a) * r * side, Math.sin(a) * r));
                    }
                    ctx.strokeStyle = '#FFFFFF';
                    nq.strokeDecal(ctx, pts, false, 1.4, minW);
                } else if (happy > 0.45) {
                    const pts = [];
                    for (let i = 0; i <= 14; i++) {
                        const u = i / 14;
                        const t = u * 2 - 1;
                        pts.push(dec(t * 3.8, (1 - t * t) * 2.8 - 1.0));
                    }
                    ctx.strokeStyle = '#FFFFFF';
                    nq.strokeDecal(ctx, pts, false, 1.75, minW);
                } else if (open < 0.35) {
                    const pts = [];
                    for (let i = 0; i <= 14; i++) {
                        const u = i / 14;
                        const t = u * 2 - 1;
                        pts.push(dec(t * 3.8, -(1 - t * t) * 2.4 + 0.6));
                    }
                    ctx.strokeStyle = '#FFFFFF';
                    nq.strokeDecal(ctx, pts, false, 1.65, minW);
                } else {
                    // Big sparkling round white-rimmed cute eye + double catchlight
                    drawDecalOval(ctx, dec, 4.2, 4.3, 0, '#FFFFFF');
                    drawDecalOval(ctx, dec, 3.05, 3.15, 0, INK_DEEP);
                    const g1 = dec(-1.05 * side, 1.2);
                    if (g1.ok) {
                        ctx.fillStyle = '#FFFFFF';
                        ctx.beginPath();
                        ctx.arc(g1.u, g1.v, 1.45, 0, TAU);
                        ctx.fill();
                    }
                    const g2 = dec(1.05 * side, -0.95);
                    if (g2.ok) {
                        ctx.fillStyle = '#FFFFFF';
                        ctx.beginPath();
                        ctx.arc(g2.u, g2.v, 0.78, 0, TAU);
                        ctx.fill();
                    }
                }
                ctx.restore();
            }

            // Cute inverted-triangle black nose + :3 smile / chewing pink mouth
            const decNose = nq.decal(rig, 0, -0.14);
            const nVis = smooth(0.06, 0.24, decNose(0, 0).f);
            if (nVis > 0.01) {
                ctx.save();
                ctx.globalAlpha = nVis;
                drawDecalOval(ctx, decNose, 3.5, 2.35, 0, INK_DEEP);
                const glint = decNose(-1.0, 0.7);
                if (glint.ok) {
                    ctx.fillStyle = 'rgba(255,255,255,0.6)';
                    ctx.beginPath();
                    ctx.ellipse(glint.u, glint.v, 1.0, 0.55, -0.3, 0, TAU);
                    ctx.fill();
                }

                // Delicate 'w' mouth
                const mouthOpen = clamp((pose.mouth && pose.mouth.open) || 0, 0, 1);
                if (mouthOpen > 0.1) {
                    drawDecalOval(ctx, decNose, 2.8, 1.6 + mouthOpen * 2.2, 0, MOUTH);
                    const tongue = decNose(0, -3.5 - mouthOpen * 1.1);
                    if (tongue.ok) {
                        ctx.fillStyle = MOUTH;
                        ctx.beginPath();
                        ctx.ellipse(tongue.u, tongue.v, 2.6, 1.4 + mouthOpen * 1.8, 0, 0, TAU);
                        ctx.fill();
                    }
                }
                for (const s of [-1, 1]) {
                    const pts = [];
                    for (let i = 0; i <= 10; i++) {
                        const u = i / 10;
                        const mx = s * u * 3.8;
                        const my = -2.2 - Math.sin(u * Math.PI) * 1.5;
                        pts.push(decNose(mx, my));
                    }
                    ctx.strokeStyle = INK_DEEP;
                    nq.strokeDecal(ctx, pts, false, 1.15, minW);
                }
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

    const PandaClips = {
        walk: {
            loop: true,
            pose(t) {
                const p = clonePose(Clips.clips.walk.pose(t));
                const w = Math.sin(t * TAU);
                // Chubby pigeon-toed waddle sway
                p.pelvis.y = Math.max(20, p.pelvis.y - 3.5);
                p.chest.y = Math.max(22, p.chest.y - 3.5);
                p.head.y -= 4.0;
                p.pelvis.roll += w * 0.14;
                p.chest.roll += w * 0.11;
                p.head.roll -= w * 0.09;
                p.legFL.x = 9.5;
                p.legFR.x = -9.5;
                p.legBL.x = 10.5;
                p.legBR.x = -10.5;
                p.earL.pitch = 0.08 + w * 0.08;
                p.earR.pitch = 0.08 - w * 0.08;
                p.tail.lift = 0.2;
                return p;
            }
        },
        run: {
            loop: true,
            pose(t) {
                const p = clonePose(Clips.clips.run.pose(t));
                const b = Math.abs(Math.sin(t * TAU));
                p.pelvis.y -= 3.0;
                p.chest.y -= 3.0;
                p.head.y -= 3.5;
                p.pelvis.roll += Math.sin(t * TAU) * 0.12;
                p.chest.roll -= Math.sin(t * TAU) * 0.08;
                p.earL.pitch = 0.14 + b * 0.15;
                p.earR.pitch = 0.14 + b * 0.15;
                p.tail.lift = 0.2;
                return p;
            }
        },
        idle: {
            loop: true,
            pose(t) {
                const p = clonePose(Clips.clips.idle.pose(t));
                const b = Math.sin(t * TAU);
                p.pelvis.y = 24 + b * 0.8;
                p.chest.y = 25.5 + b * 1.0;
                p.head.y = 48.5 + b * 1.4;
                p.earL.pitch = 0.06 + b * 0.05;
                p.earR.pitch = 0.06 + b * 0.05;
                p.tail.lift = 0.18;
                return p;
            }
        },
        sit: {
            loop: true,
            pose(t) {
                // Iconic Chengdu "花花大爷坐" hugging & munching a fresh bamboo shoot!
                const p = clonePose(Clips.clips.sit.pose(t));
                const chew = Math.max(0, Math.sin(t * TAU * 4));
                const sway = Math.sin(t * TAU);
                p.pelvis = { x: 0, y: 13.5, z: -6, roll: 0 };
                p.chest = { x: 0, y: 31.0, z: 3.0, roll: sway * 0.045 };
                p.head = {
                    x: 0,
                    y: 57.5 + chew * 1.4,
                    z: 11.5,
                    yaw: 0.28 + sway * 0.14,
                    pitch: 0.10 + chew * 0.07,
                    roll: sway * 0.08
                };
                p.earL = { pitch: 0.12 + chew * 0.08, splay: 0.08 };
                p.earR = { pitch: 0.12 + chew * 0.08, splay: 0.08 };
                p.legBL = { x: 17.5, y: 1.0, z: 12.0, curl: 0 };
                p.legBR = { x: -17.5, y: 1.0, z: 12.0, curl: 0 };
                p.legFL = { x: 8.2, y: 21.5 + chew * 1.4, z: 22.0, curl: 0.35 };
                p.legFR = { x: -8.2, y: 21.5 + chew * 1.4, z: 22.0, curl: 0.35 };
                p.tail = { lift: 0.15, side: 0, curlUp: 0.2, curlSide: 0, wave: 0, phase: 0, ground: 1 };
                p.eyes = { open: 1, lookX: 0, lookY: 0, happy: 0.72, dizzy: 0, phase: 0 };
                p.mouth = { open: 0.2 + chew * 0.38 };
                p.fx = Object.assign({}, p.fx, { bamboo: 1, bambooPhase: t });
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
                p.pelvis.z -= 2;
                p.chest.y -= 1.5;
                p.chest.z += 3.5;
                p.head.y -= 2.5;
                p.legFL = { x: 6.2, y: 23.0, z: 54, curl: 0 };
                p.legFR = { x: -6.2, y: 23.0, z: 54, curl: 0 };
                p.legBL.z = p.legBL.z * 1.15 - 6;
                p.legBR.z = p.legBR.z * 1.15 - 6;
                p.tail.lift = 0.2;
                return p;
            }
        },
        stretch: {
            loop: true,
            pose(t) {
                const p = clonePose(Clips.stretchAt(t, 24.65));
                p.pelvis.y -= 2.5;
                p.pelvis.z -= 2;
                p.chest.y -= 1.5;
                p.chest.z += 3.5;
                p.head.y -= 2.5;
                p.legFL = { x: 6.2, y: 23.0, z: 54, curl: 0 };
                p.legFR = { x: -6.2, y: 23.0, z: 54, curl: 0 };
                p.legBL.z -= 4;
                p.legBR.z -= 4;
                p.tail.lift = 0.2;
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

            // Ground shadow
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

            // Sticker outline for trailing bamboo leaves & stem
            drawLeaf(stemX, stemY, baseAng - dir * (0.26 + wave), 24, 8.6, STICKER);
            drawLeaf(stemX, stemY + 1, baseAng + dir * (0.24 - wave), 19, 7.2, STICKER);
            // Sticker outline for ball
            ctx.beginPath();
            ctx.arc(cx, cy, r + 3.4, 0, TAU);
            ctx.fillStyle = STICKER;
            ctx.fill();

            // Inner trailing bamboo leaves
            drawLeaf(stemX, stemY, baseAng - dir * (0.26 + wave), 21.5, 5.8, BAMBOO_DARK);
            drawLeaf(stemX, stemY, baseAng - dir * (0.26 + wave), 19.0, 4.2, BAMBOO_LIGHT);
            drawLeaf(stemX, stemY + 1, baseAng + dir * (0.24 - wave), 16.5, 4.8, BAMBOO_DARK);
            drawLeaf(stemX, stemY + 1, baseAng + dir * (0.24 - wave), 14.5, 3.4, BAMBOO);

            // Vibrant green bamboo-weave sphere
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, TAU);
            ctx.fillStyle = BAMBOO;
            ctx.fill();
            ctx.clip();

            // Rotating 3D bamboo weave & node rings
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

            // Crisp specular highlight arc on upper-left of the bamboo ball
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
