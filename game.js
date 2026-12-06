/**
 * VORTEX RUNNER
 * Safari-compatible 3D-projected tunnel shooter using HTML5 Canvas & Web Audio API.
 * Rotating the tunnel (Left/Right) revolves all obstacles, enemies, and projectiles around the ship.
 */

(() => {
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d', { alpha: false });

    // UI Elements
    const hud = document.getElementById('hud');
    const scoreVal = document.getElementById('score-val');
    const waveVal = document.getElementById('wave-val');
    const shieldBar = document.getElementById('shield-bar');
    const startScreen = document.getElementById('start-screen');
    const gameoverScreen = document.getElementById('gameover-screen');
    const finalScoreVal = document.getElementById('final-score-val');
    const highScoreVal = document.getElementById('high-score-val');
    const startBtn = document.getElementById('start-btn');
    const restartBtn = document.getElementById('restart-btn');
    const touchControls = document.getElementById('touch-controls');

    // Screen sizing & Retina support for Safari
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize);
    resize();

    // Detect touch device for on-screen controls
    const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    if (isTouchDevice) {
        touchControls.classList.remove('hidden');
    }

    // --- Web Audio Synthesizer (Safari compatible: unlocked on user click) ---
    let audioCtx = null;

    function initAudio() {
        if (!audioCtx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            audioCtx = new AudioContext();
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
    }

    function playSound(type) {
        if (!audioCtx) return;
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);

        if (type === 'laser') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(880, now);
            osc.frequency.exponentialRampToValueAtTime(160, now + 0.12);
            gain.gain.setValueAtTime(0.12, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
            osc.start(now);
            osc.stop(now + 0.12);
        } else if (type === 'alienLaser') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(420, now);
            osc.frequency.exponentialRampToValueAtTime(110, now + 0.18);
            gain.gain.setValueAtTime(0.08, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
            osc.start(now);
            osc.stop(now + 0.18);
        } else if (type === 'explosion') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(140, now);
            osc.frequency.exponentialRampToValueAtTime(28, now + 0.35);
            gain.gain.setValueAtTime(0.25, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
            osc.start(now);
            osc.stop(now + 0.35);
        } else if (type === 'hit') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(190, now);
            osc.frequency.linearRampToValueAtTime(55, now + 0.25);
            gain.gain.setValueAtTime(0.25, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
            osc.start(now);
            osc.stop(now + 0.25);
        }
    }

    // --- Game Constants & Perspective Math ---
    // Camera is at z = 0 looking down +Z into the vortex.
    // Ship hovers at z = SHIP_Z at the bottom of the tunnel (world angle = Math.PI / 2).
    const FOV = 360;
    const TUNNEL_RADIUS = 240;
    const MAX_Z = 2400;
    const SHIP_Z = 210;
    const SHIP_WORLD_ANGLE = Math.PI / 2; // Bottom center of screen
    const SIDES = 12; // 12-sided polygonal vortex tube

    // Game State
    let gameState = 'START'; // START, PLAYING, GAMEOVER
    let score = 0;
    let highScore = parseInt(localStorage.getItem('vortexRunnerHighScore') || '0', 10);
    let wave = 1;
    let shield = 100;
    let vortexAngle = 0; // Cumulative rotation of the vortex
    let vortexAngularVel = 0;
    let tunnelScrollZ = 0;
    let screenShake = 0;
    let shipRoll = 0;
    let lastFireTime = 0;
    let spawnTimer = 0;
    let lastTime = 0;

    // Entities
    let entities = []; // Asteroids & Aliens
    let playerBullets = [];
    let enemyBullets = [];
    let particles = [];

    // Input State
    const keys = {
        left: false,
        right: false,
        fire: false
    };

    window.addEventListener('keydown', (e) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
        if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
            keys.fire = true;
            if (gameState === 'PLAYING') e.preventDefault();
        }
    });

    window.addEventListener('keyup', (e) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
        if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') keys.fire = false;
    });

    // Touch Listeners
    const touchLeft = document.getElementById('touch-left');
    const touchRight = document.getElementById('touch-right');
    const touchFire = document.getElementById('touch-fire');

    function bindTouch(el, prop) {
        el.addEventListener('touchstart', (e) => {
            e.preventDefault();
            keys[prop] = true;
        }, { passive: false });
        el.addEventListener('touchend', (e) => {
            e.preventDefault();
            keys[prop] = false;
        }, { passive: false });
        el.addEventListener('touchcancel', () => {
            keys[prop] = false;
        });
    }
    bindTouch(touchLeft, 'left');
    bindTouch(touchRight, 'right');
    bindTouch(touchFire, 'fire');

    // --- 3D Projection Helper ---
    function project(localAngle, radialDist, z) {
        const clampedZ = Math.max(10, z);
        const scale = FOV / clampedZ;
        const worldAngle = localAngle + vortexAngle;
        const x = Math.cos(worldAngle) * radialDist * scale + width * 0.5;
        const y = Math.sin(worldAngle) * radialDist * scale + height * 0.48;
        return { x, y, scale, worldAngle };
    }

    // Shortest angular difference between two angles (-PI to PI)
    function angleDiff(a, b) {
        let d = (a - b + Math.PI) % (Math.PI * 2);
        if (d < 0) d += Math.PI * 2;
        return d - Math.PI;
    }

    // --- Entity Spawning ---
    function createAsteroidPolygon() {
        const pts = [];
        const vertices = 9;
        for (let i = 0; i < vertices; i++) {
            const a = (i / vertices) * Math.PI * 2;
            const r = 0.72 + Math.random() * 0.35;
            pts.push({ a, r });
        }
        return pts;
    }

    function spawnWaveEntity() {
        const isAlien = Math.random() < Math.min(0.28 + wave * 0.04, 0.55);
        const localAngle = Math.random() * Math.PI * 2;

        if (isAlien) {
            entities.push({
                type: 'alien',
                localAngle: localAngle,
                radialDist: TUNNEL_RADIUS * 0.76,
                z: MAX_Z,
                speed: 440 + wave * 28,
                radius: 26,
                hp: 2,
                strafeDir: Math.random() < 0.5 ? 1 : -1,
                strafeSpeed: (0.45 + Math.random() * 0.4) * (1 + wave * 0.06),
                fireCooldown: 0.9 + Math.random() * 1.1,
                pulse: Math.random() * Math.PI * 2
            });
        } else {
            entities.push({
                type: 'asteroid',
                localAngle: localAngle,
                radialDist: TUNNEL_RADIUS * 0.78,
                z: MAX_Z,
                speed: 520 + wave * 35 + Math.random() * 120,
                radius: 30 + Math.random() * 12,
                hp: 3,
                spin: (Math.random() - 0.5) * 3,
                rot: Math.random() * Math.PI * 2,
                shape: createAsteroidPolygon()
            });
        }
    }

    function spawnExplosion(localAngle, radialDist, z, color, count = 18) {
        for (let i = 0; i < count; i++) {
            particles.push({
                localAngle: localAngle + (Math.random() - 0.5) * 0.15,
                radialDist: radialDist + (Math.random() - 0.5) * 20,
                z: z,
                vAngle: (Math.random() - 0.5) * 2.8,
                vRadial: (Math.random() - 0.5) * 180,
                vZ: (Math.random() - 0.5) * 350,
                life: 1.0,
                decay: 1.6 + Math.random() * 1.2,
                size: 2.5 + Math.random() * 3.5,
                color: color
            });
        }
    }

    // --- Game Lifecycle ---
    function resetGame() {
        score = 0;
        wave = 1;
        shield = 100;
        vortexAngle = 0;
        vortexAngularVel = 0;
        tunnelScrollZ = 0;
        screenShake = 0;
        shipRoll = 0;
        entities = [];
        playerBullets = [];
        enemyBullets = [];
        particles = [];
        spawnTimer = 0.4;
        updateHUD();
    }

    function startGame() {
        initAudio();
        resetGame();
        gameState = 'PLAYING';
        startScreen.classList.add('hidden');
        gameoverScreen.classList.add('hidden');
        hud.classList.remove('hidden');
    }

    function triggerGameOver() {
        gameState = 'GAMEOVER';
        playSound('explosion');
        if (score > highScore) {
            highScore = score;
            localStorage.setItem('vortexRunnerHighScore', String(highScore));
        }
        finalScoreVal.textContent = score;
        highScoreVal.textContent = highScore;
        hud.classList.add('hidden');
        gameoverScreen.classList.remove('hidden');
    }

    function updateHUD() {
        scoreVal.textContent = score;
        waveVal.textContent = wave;
        shieldBar.style.width = `${Math.max(0, shield)}%`;
        if (shield > 50) {
            shieldBar.style.background = 'linear-gradient(90deg, #00f0ff, #38bdf8)';
            shieldBar.style.boxShadow = '0 0 10px #00f0ff';
        } else if (shield > 25) {
            shieldBar.style.background = 'linear-gradient(90deg, #facc15, #fb923c)';
            shieldBar.style.boxShadow = '0 0 10px #facc15';
        } else {
            shieldBar.style.background = 'linear-gradient(90deg, #ff3b5c, #ef4444)';
            shieldBar.style.boxShadow = '0 0 12px #ff3b5c';
        }
    }

    function damagePlayer(amount) {
        shield -= amount;
        screenShake = 14;
        playSound('hit');
        updateHUD();
        if (shield <= 0) {
            triggerGameOver();
        }
    }

    // --- Update Loop ---
    function update(dt) {
        if (gameState !== 'PLAYING') {
            // Subtle idle rotation on start/gameover screen
            vortexAngle += 0.25 * dt;
            tunnelScrollZ = (tunnelScrollZ + 350 * dt) % 150;
            return;
        }

        // Progression
        wave = 1 + Math.floor(score / 600);

        // Rotate Vortex on Left/Right input
        const ROT_ACCEL = 16.0;
        const MAX_ROT_SPEED = 3.4;
        const FRICTION = 10.0;

        if (keys.left && !keys.right) {
            // Pressing Left rotates vortex clockwise so ship moves counter-clockwise along the rim
            vortexAngularVel += ROT_ACCEL * dt;
            shipRoll = Math.max(-0.45, shipRoll - 4.5 * dt);
        } else if (keys.right && !keys.left) {
            // Pressing Right rotates vortex counter-clockwise so ship moves clockwise along the rim
            vortexAngularVel -= ROT_ACCEL * dt;
            shipRoll = Math.min(0.45, shipRoll + 4.5 * dt);
        } else {
            vortexAngularVel -= vortexAngularVel * Math.min(1, FRICTION * dt);
            shipRoll -= shipRoll * Math.min(1, 8.0 * dt);
        }

        vortexAngularVel = Math.max(-MAX_ROT_SPEED, Math.min(MAX_ROT_SPEED, vortexAngularVel));
        vortexAngle += vortexAngularVel * dt;

        // Scroll tunnel rings forward
        const tunnelSpeed = 680 + wave * 35;
        tunnelScrollZ = (tunnelScrollZ + tunnelSpeed * dt) % 150;

        // Player Firing
        const now = performance.now() / 1000;
        if (keys.fire && now - lastFireTime > 0.18) {
            lastFireTime = now;
            // Convert ship's world angle (PI/2) into tunnel local angle so shots travel straight down the vortex lane
            const shotLocalAngle = SHIP_WORLD_ANGLE - vortexAngle;
            playerBullets.push({
                localAngle: shotLocalAngle,
                radialDist: TUNNEL_RADIUS * 0.78,
                z: SHIP_Z + 35,
                speed: 1750
            });
            playSound('laser');
        }

        // Spawn Enemies & Asteroids
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
            spawnWaveEntity();
            const baseInterval = Math.max(0.32, 1.05 - wave * 0.06);
            spawnTimer = baseInterval * (0.7 + Math.random() * 0.6);
        }

        // Update Player Bullets
        for (let i = playerBullets.length - 1; i >= 0; i--) {
            const b = playerBullets[i];
            b.z += b.speed * dt;
            if (b.z > MAX_Z) {
                playerBullets.splice(i, 1);
            }
        }

        // Update Entities (Asteroids & Aliens)
        for (let i = entities.length - 1; i >= 0; i--) {
            const ent = entities[i];
            ent.z -= ent.speed * dt;

            if (ent.type === 'asteroid') {
                ent.rot += ent.spin * dt;
            } else if (ent.type === 'alien') {
                ent.pulse += 5 * dt;
                ent.localAngle += ent.strafeDir * ent.strafeSpeed * dt;
                ent.fireCooldown -= dt;

                // Aliens fire when within mid-range
                if (ent.fireCooldown <= 0 && ent.z > 480 && ent.z < 1900) {
                    ent.fireCooldown = Math.max(0.85, 1.85 - wave * 0.08);
                    enemyBullets.push({
                        localAngle: ent.localAngle,
                        radialDist: ent.radialDist,
                        z: ent.z - 25,
                        speed: 780 + wave * 30
                    });
                    playSound('alienLaser');
                }
            }

            // Check Player Bullet Hits
            let destroyed = false;
            for (let j = playerBullets.length - 1; j >= 0; j--) {
                const b = playerBullets[j];
                const zDist = Math.abs(b.z - ent.z);
                const angDist = Math.abs(angleDiff(b.localAngle, ent.localAngle));
                const arcDist = angDist * ent.radialDist;

                if (zDist < 65 && arcDist < ent.radius + 14) {
                    playerBullets.splice(j, 1);
                    ent.hp -= 1;
                    spawnExplosion(b.localAngle, ent.radialDist, ent.z, '#00f0ff', 6);
                    if (ent.hp <= 0) {
                        destroyed = true;
                        score += ent.type === 'alien' ? 150 : 75;
                        updateHUD();
                        playSound('explosion');
                        spawnExplosion(
                            ent.localAngle,
                            ent.radialDist,
                            ent.z,
                            ent.type === 'alien' ? '#ff3b5c' : '#fbbf24',
                            22
                        );
                    }
                    break;
                }
            }

            if (destroyed) {
                entities.splice(i, 1);
                continue;
            }

            // Check Collision with Player Ship
            if (Math.abs(ent.z - SHIP_Z) < 42) {
                const entWorldAngle = ent.localAngle + vortexAngle;
                const angDiffToShip = Math.abs(angleDiff(entWorldAngle, SHIP_WORLD_ANGLE));
                const arcDistToShip = angDiffToShip * ent.radialDist;

                if (arcDistToShip < ent.radius + 18) {
                    spawnExplosion(ent.localAngle, ent.radialDist, ent.z, '#ff3b5c', 24);
                    entities.splice(i, 1);
                    damagePlayer(ent.type === 'alien' ? 30 : 25);
                    continue;
                }
            }

            // Passed behind camera
            if (ent.z < 20) {
                entities.splice(i, 1);
            }
        }

        // Update Enemy Bullets
        for (let i = enemyBullets.length - 1; i >= 0; i--) {
            const eb = enemyBullets[i];
            eb.z -= eb.speed * dt;

            // Check Hit on Player Ship
            if (Math.abs(eb.z - SHIP_Z) < 32) {
                const bulletWorldAngle = eb.localAngle + vortexAngle;
                const angDiffToShip = Math.abs(angleDiff(bulletWorldAngle, SHIP_WORLD_ANGLE));
                const arcDistToShip = angDiffToShip * eb.radialDist;

                if (arcDistToShip < 22) {
                    spawnExplosion(eb.localAngle, eb.radialDist, eb.z, '#ff3b5c', 14);
                    enemyBullets.splice(i, 1);
                    damagePlayer(18);
                    continue;
                }
            }

            if (eb.z < 20) {
                enemyBullets.splice(i, 1);
            }
        }

        // Update Particles
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.localAngle += p.vAngle * dt;
            p.radialDist += p.vRadial * dt;
            p.z += p.vZ * dt;
            p.life -= p.decay * dt;
            if (p.life <= 0 || p.z < 15) {
                particles.splice(i, 1);
            }
        }

        if (screenShake > 0) {
            screenShake = Math.max(0, screenShake - 45 * dt);
        }
    }

    // --- Rendering ---
    function drawVortex() {
        const ringSpacing = 150;
        const numRings = Math.ceil(MAX_Z / ringSpacing);

        ctx.save();

        // Draw Longitudinal Tunnel Ribs
        for (let s = 0; s < SIDES; s++) {
            const localAngle = (s / SIDES) * Math.PI * 2;
            const nearPt = project(localAngle, TUNNEL_RADIUS, 40);
            const farPt = project(localAngle, TUNNEL_RADIUS, MAX_Z);

            const grad = ctx.createLinearGradient(nearPt.x, nearPt.y, farPt.x, farPt.y);
            grad.addColorStop(0, 'rgba(0, 240, 255, 0.35)');
            grad.addColorStop(0.5, 'rgba(99, 102, 241, 0.18)');
            grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');

            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(nearPt.x, nearPt.y);
            ctx.lineTo(farPt.x, farPt.y);
            ctx.stroke();
        }

        // Draw Concentric Polygonal Rings from back to front
        for (let r = numRings; r >= 1; r--) {
            const z = r * ringSpacing - tunnelScrollZ;
            if (z < 30 || z > MAX_Z) continue;

            const depthRatio = 1 - z / MAX_Z;
            const alpha = Math.pow(depthRatio, 1.4) * 0.55;
            const hue = (195 + (r % 2) * 35 + wave * 12) % 360;

            ctx.strokeStyle = `hsla(${hue}, 95%, 60%, ${alpha})`;
            ctx.lineWidth = Math.max(1, 3 * depthRatio);
            ctx.beginPath();

            for (let s = 0; s <= SIDES; s++) {
                const localAngle = (s / SIDES) * Math.PI * 2;
                const pt = project(localAngle, TUNNEL_RADIUS, z);
                if (s === 0) ctx.moveTo(pt.x, pt.y);
                else ctx.lineTo(pt.x, pt.y);
            }
            ctx.stroke();
        }

        // Glowing Singularity Core at the far end of the vortex
        const centerX = width * 0.5;
        const centerY = height * 0.48;
        const coreGrad = ctx.createRadialGradient(centerX, centerY, 2, centerX, centerY, 95);
        coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
        coreGrad.addColorStop(0.25, 'rgba(0, 240, 255, 0.45)');
        coreGrad.addColorStop(0.6, 'rgba(99, 102, 241, 0.12)');
        coreGrad.addColorStop(1, 'rgba(5, 5, 10, 0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(centerX, centerY, 95, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    function drawAsteroid(ent) {
        const p = project(ent.localAngle, ent.radialDist, ent.z);
        const r = ent.radius * p.scale;
        if (r < 1) return;

        const fog = Math.min(1, 1.2 - ent.z / MAX_Z);

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(ent.rot);

        ctx.beginPath();
        for (let i = 0; i < ent.shape.length; i++) {
            const v = ent.shape[i];
            const vx = Math.cos(v.a) * r * v.r;
            const vy = Math.sin(v.a) * r * v.r;
            if (i === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
        }
        ctx.closePath();

        ctx.fillStyle = `rgba(68, 56, 50, ${fog})`;
        ctx.fill();
        ctx.lineWidth = Math.max(1.2, 2.5 * p.scale);
        ctx.strokeStyle = `rgba(251, 191, 36, ${fog * 0.9})`;
        ctx.stroke();

        ctx.restore();
    }

    function drawAlien(ent) {
        const p = project(ent.localAngle, ent.radialDist, ent.z);
        const r = ent.radius * p.scale;
        if (r < 1) return;

        const fog = Math.min(1, 1.25 - ent.z / MAX_Z);

        ctx.save();
        ctx.translate(p.x, p.y);
        // Orient alien relative to tunnel wall
        ctx.rotate(p.worldAngle - Math.PI / 2);

        // Swept Alien Interceptor Wings
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.9);
        ctx.lineTo(r * 1.35, r * 0.45);
        ctx.lineTo(r * 0.5, r * 0.25);
        ctx.lineTo(0, r * 0.85);
        ctx.lineTo(-r * 0.5, r * 0.25);
        ctx.lineTo(-r * 1.35, r * 0.45);
        ctx.closePath();

        ctx.fillStyle = `rgba(136, 19, 55, ${fog})`;
        ctx.fill();
        ctx.lineWidth = Math.max(1.2, 2.2 * p.scale);
        ctx.strokeStyle = `rgba(255, 59, 92, ${fog})`;
        ctx.stroke();

        // Glowing Alien Core
        const glow = 0.7 + 0.3 * Math.sin(ent.pulse);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(163, 230, 53, ${fog * glow})`;
        ctx.fill();

        ctx.restore();
    }

    function drawBullet(b, isEnemy) {
        const head = project(b.localAngle, b.radialDist, b.z);
        const tail = project(b.localAngle, b.radialDist, b.z + (isEnemy ? 65 : -65));

        ctx.save();
        ctx.strokeStyle = isEnemy ? '#ff3b5c' : '#00f0ff';
        ctx.lineWidth = Math.max(2, (isEnemy ? 7 : 6) * head.scale);
        ctx.lineCap = 'round';
        ctx.shadowColor = isEnemy ? '#ff3b5c' : '#00f0ff';
        ctx.shadowBlur = 12;

        ctx.beginPath();
        ctx.moveTo(head.x, head.y);
        ctx.lineTo(tail.x, tail.y);
        ctx.stroke();

        // Bright inner core
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, 2.5 * head.scale);
        ctx.beginPath();
        ctx.moveTo(head.x, head.y);
        ctx.lineTo(tail.x, tail.y);
        ctx.stroke();
        ctx.restore();
    }

    function drawPlayerShip() {
        // Ship is positioned at the bottom of the vortex (worldAngle = PI / 2)
        const scale = FOV / SHIP_Z;
        const shipX = width * 0.5;
        const shipY = height * 0.48 + TUNNEL_RADIUS * 0.78 * scale;

        ctx.save();
        ctx.translate(shipX, shipY);
        ctx.rotate(shipRoll);

        // Twin Engine Thruster Glow
        const flicker = 0.85 + Math.random() * 0.3;
        const thrusterGrad = ctx.createRadialGradient(0, 14, 2, 0, 18, 34 * flicker);
        thrusterGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        thrusterGrad.addColorStop(0.35, 'rgba(0, 240, 255, 0.85)');
        thrusterGrad.addColorStop(1, 'rgba(0, 119, 255, 0)');
        ctx.fillStyle = thrusterGrad;
        ctx.beginPath();
        ctx.arc(0, 18, 34 * flicker, 0, Math.PI * 2);
        ctx.fill();

        // Rear-view Starfighter Hull (angled slightly into the tunnel perspective)
        // Left & Right Swept Wings
        ctx.beginPath();
        ctx.moveTo(0, -24);      // Nose pointing into tunnel
        ctx.lineTo(56, 16);      // Right wingtip
        ctx.lineTo(24, 18);      // Right inner wing
        ctx.lineTo(14, 24);      // Right thruster housing
        ctx.lineTo(-14, 24);     // Left thruster housing
        ctx.lineTo(-24, 18);     // Left inner wing
        ctx.lineTo(-56, 16);     // Left wingtip
        ctx.closePath();

        const hullGrad = ctx.createLinearGradient(0, -24, 0, 24);
        hullGrad.addColorStop(0, '#38bdf8');
        hullGrad.addColorStop(0.5, '#1e293b');
        hullGrad.addColorStop(1, '#0f172a');
        ctx.fillStyle = hullGrad;
        ctx.fill();

        ctx.lineWidth = 2.2;
        ctx.strokeStyle = '#6ee7ff';
        ctx.stroke();

        // Cockpit Canopy (seen from behind/above)
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(10, 4);
        ctx.lineTo(0, 9);
        ctx.lineTo(-10, 4);
        ctx.closePath();
        ctx.fillStyle = '#00f0ff';
        ctx.fill();

        // Wingtip Laser Pods
        ctx.fillStyle = '#ff3b5c';
        ctx.fillRect(-54, 11, 5, 8);
        ctx.fillRect(49, 11, 5, 8);

        // Twin Exhaust Nozzles
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-9, 20, 4.5, 0, Math.PI * 2);
        ctx.arc(9, 20, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    function drawParticles() {
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const proj = project(p.localAngle, p.radialDist, p.z);
            const radius = Math.max(1, p.size * proj.scale * p.life);
            ctx.save();
            ctx.globalAlpha = Math.max(0, p.life);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(proj.x, proj.y, radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    function render() {
        ctx.save();

        // Clear background
        ctx.fillStyle = '#05050a';
        ctx.fillRect(0, 0, width, height);

        // Apply impact shake
        if (screenShake > 0) {
            const sx = (Math.random() - 0.5) * screenShake;
            const sy = (Math.random() - 0.5) * screenShake;
            ctx.translate(sx, sy);
        }

        drawVortex();

        // Painter's algorithm: sort entities back-to-front by Z depth
        const renderList = [];
        for (const ent of entities) renderList.push({ kind: ent.type, z: ent.z, obj: ent });
        for (const b of playerBullets) renderList.push({ kind: 'pBullet', z: b.z, obj: b });
        for (const eb of enemyBullets) renderList.push({ kind: 'eBullet', z: eb.z, obj: eb });

        renderList.sort((a, b) => b.z - a.z);

        for (const item of renderList) {
            if (item.kind === 'asteroid') drawAsteroid(item.obj);
            else if (item.kind === 'alien') drawAlien(item.obj);
            else if (item.kind === 'pBullet') drawBullet(item.obj, false);
            else if (item.kind === 'eBullet') drawBullet(item.obj, true);
        }

        drawParticles();

        if (gameState === 'PLAYING') {
            drawPlayerShip();
        }

        ctx.restore();
    }

    // --- Main Animation Loop ---
    function loop(timestamp) {
        if (!lastTime) lastTime = timestamp;
        const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
        lastTime = timestamp;

        update(dt);
        render();

        requestAnimationFrame(loop);
    }

    startBtn.addEventListener('click', startGame);
    restartBtn.addEventListener('click', startGame);

    requestAnimationFrame(loop);
})();
