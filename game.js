/**
 * VORTEX RUNNER
 * Safari-compatible 3D-projected tunnel shooter with progressive levels,
 * shield boosts on level completion, and varied tunnel hazards & alien ships.
 */

(() => {
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d', { alpha: false });

    // UI Elements
    const hud = document.getElementById('hud');
    const scoreVal = document.getElementById('score-val');
    const levelVal = document.getElementById('level-val');
    const levelBar = document.getElementById('level-bar');
    const shieldBar = document.getElementById('shield-bar');
    const levelBanner = document.getElementById('level-banner');
    const levelBannerTitle = document.getElementById('level-banner-title');
    const levelBannerSub = document.getElementById('level-banner-sub');
    const startScreen = document.getElementById('start-screen');
    const gameoverScreen = document.getElementById('gameover-screen');
    const finalScoreVal = document.getElementById('final-score-val');
    const finalLevelVal = document.getElementById('final-level-val');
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

    // --- Web Audio Synthesizer (Safari compatible: unlocked on user gesture) ---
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

        if (type === 'levelUp') {
            // Ascending harmonic arpeggio for level completion & shield boost
            const notes = [440, 554.37, 659.25, 880];
            notes.forEach((freq, idx) => {
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.type = 'triangle';
                const t = now + idx * 0.08;
                osc.frequency.setValueAtTime(freq, t);
                gain.gain.setValueAtTime(0.16, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
                osc.start(t);
                osc.stop(t + 0.28);
            });
            return;
        }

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
        } else if (type === 'deflect') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(620, now);
            osc.frequency.exponentialRampToValueAtTime(940, now + 0.08);
            gain.gain.setValueAtTime(0.1, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
            osc.start(now);
            osc.stop(now + 0.08);
        }
    }

    // --- Game Constants & Perspective Math ---
    const FOV = 360;
    const TUNNEL_RADIUS = 240;
    const MAX_Z = 2400;
    const SHIP_Z = 210;
    const SHIP_WORLD_ANGLE = Math.PI / 2; // Bottom center of screen
    const SIDES = 12;

    // Level Color Palettes (hue shifts as player descends deeper into the vortex)
    const LEVEL_HUES = [195, 275, 150, 35, 330, 175, 220, 15];

    // Game State
    let gameState = 'START'; // START, PLAYING, GAMEOVER
    let score = 0;
    let highScore = parseInt(localStorage.getItem('vortexRunnerHighScore') || '0', 10);
    let level = 1;
    let levelDistance = 0;
    let levelTargetDistance = 12000;
    let shield = 100;
    let shieldFlash = 0;
    let vortexAngle = 0;
    let vortexAngularVel = 0;
    let tunnelScrollZ = 0;
    let screenShake = 0;
    let shipRoll = 0;
    let lastFireTime = 0;
    let spawnTimer = 0;
    let bannerTimer = 0;
    let lastTime = 0;

    // Entities
    let entities = [];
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
            initAudio();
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

    function angleDiff(a, b) {
        let d = (a - b + Math.PI) % (Math.PI * 2);
        if (d < 0) d += Math.PI * 2;
        return d - Math.PI;
    }

    // --- Obstacle & Enemy Generators ---
    function createAsteroidPolygon(vertices = 9) {
        const pts = [];
        for (let i = 0; i < vertices; i++) {
            const a = (i / vertices) * Math.PI * 2;
            const r = 0.72 + Math.random() * 0.35;
            pts.push({ a, r });
        }
        return pts;
    }

    function spawnEntityForLevel() {
        const speedMult = 1 + (level - 1) * 0.11;
        const baseAngle = Math.random() * Math.PI * 2;

        // Weighted obstacle pool that expands as levels increase
        const pool = [
            { type: 'asteroid', weight: 30 },
            { type: 'alien', weight: 24 + level * 2 },
            { type: 'mine', weight: level >= 1 ? 18 + level : 0 },
            { type: 'laserGate', weight: level >= 2 ? 16 + level * 1.5 : 0 },
            { type: 'boulderCluster', weight: level >= 2 ? 15 + level : 0 },
            { type: 'alienGunship', weight: level >= 3 ? 12 + level * 2 : 0 }
        ];

        const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
        let roll = Math.random() * totalWeight;
        let chosen = 'asteroid';
        for (const item of pool) {
            roll -= item.weight;
            if (roll <= 0) {
                chosen = item.type;
                break;
            }
        }

        if (chosen === 'asteroid') {
            entities.push({
                type: 'asteroid',
                localAngle: baseAngle,
                radialDist: TUNNEL_RADIUS * 0.78,
                z: MAX_Z,
                speed: (520 + Math.random() * 110) * speedMult,
                radius: 30 + Math.random() * 11,
                hp: 3,
                destructible: true,
                points: 75,
                damage: 25,
                spin: (Math.random() - 0.5) * 3,
                rot: Math.random() * Math.PI * 2,
                shape: createAsteroidPolygon(9)
            });
        } else if (chosen === 'boulderCluster') {
            // Spawns a tight formation of 2 to 3 smaller fast-moving rocks
            const count = level >= 4 ? 3 : 2;
            for (let k = 0; k < count; k++) {
                entities.push({
                    type: 'asteroid',
                    localAngle: baseAngle + (k - (count - 1) / 2) * 0.42,
                    radialDist: TUNNEL_RADIUS * 0.78,
                    z: MAX_Z + k * 90,
                    speed: (580 + Math.random() * 80) * speedMult,
                    radius: 22,
                    hp: 2,
                    destructible: true,
                    points: 60,
                    damage: 20,
                    spin: (Math.random() - 0.5) * 4.5,
                    rot: Math.random() * Math.PI * 2,
                    shape: createAsteroidPolygon(7)
                });
            }
        } else if (chosen === 'mine') {
            // Proximity Plasma Mine: pulses and slowly drifts; explodes if shot or touched
            entities.push({
                type: 'mine',
                localAngle: baseAngle,
                radialDist: TUNNEL_RADIUS * 0.78,
                z: MAX_Z,
                speed: 470 * speedMult,
                radius: 28,
                hp: 1,
                destructible: true,
                points: 110,
                damage: 32,
                driftSpeed: (Math.random() < 0.5 ? 1 : -1) * 0.25,
                pulse: Math.random() * Math.PI * 2
            });
        } else if (chosen === 'laserGate') {
            // Rotating Energy Barrier spanning an arc of the tunnel wall (indestructible — must rotate around!)
            const arcSpan = Math.min(1.55, 0.95 + level * 0.07); // radians
            entities.push({
                type: 'laserGate',
                localAngle: baseAngle,
                radialDist: TUNNEL_RADIUS * 0.78,
                z: MAX_Z,
                speed: 460 * speedMult,
                arcSpan: arcSpan,
                rotSpeed: (Math.random() < 0.5 ? 1 : -1) * (0.35 + level * 0.08),
                destructible: false,
                damage: 30,
                pulse: 0
            });
        } else if (chosen === 'alien') {
            // Agile Alien Interceptor: strafes and fires single plasma bolts
            entities.push({
                type: 'alien',
                localAngle: baseAngle,
                radialDist: TUNNEL_RADIUS * 0.76,
                z: MAX_Z,
                speed: 440 * speedMult,
                radius: 26,
                hp: 2,
                destructible: true,
                points: 150,
                damage: 28,
                strafeDir: Math.random() < 0.5 ? 1 : -1,
                strafeSpeed: (0.48 + Math.random() * 0.35) * (1 + level * 0.05),
                fireCooldown: Math.max(0.65, 1.35 - level * 0.08),
                pulse: Math.random() * Math.PI * 2
            });
        } else if (chosen === 'alienGunship') {
            // Heavy Alien Gunship: armored hull, fires twin spread shots
            entities.push({
                type: 'alienGunship',
                localAngle: baseAngle,
                radialDist: TUNNEL_RADIUS * 0.75,
                z: MAX_Z,
                speed: 370 * speedMult,
                radius: 36,
                hp: 4 + Math.floor(level / 3),
                destructible: true,
                points: 300,
                damage: 35,
                strafeDir: Math.random() < 0.5 ? 1 : -1,
                strafeSpeed: 0.32 * (1 + level * 0.04),
                fireCooldown: Math.max(0.95, 1.8 - level * 0.08),
                pulse: Math.random() * Math.PI * 2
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

    // --- Level Progression & Shield Boost ---
    function completeLevel() {
        const completedLevel = level;
        level += 1;
        levelDistance = 0;
        // Each subsequent level is longer and faster
        levelTargetDistance = Math.round(12000 * (1 + (level - 1) * 0.18));

        // Grant +30% Shield Boost (capped at 100%) + level clear score bonus
        const boostAmount = 30;
        const prevShield = shield;
        shield = Math.min(100, shield + boostAmount);
        const actualGain = Math.round(shield - prevShield);
        score += completedLevel * 250;
        shieldFlash = 1.0;

        playSound('levelUp');
        updateHUD();

        // Show Level Complete Banner
        levelBannerTitle.textContent = `LEVEL ${completedLevel} COMPLETE`;
        levelBannerSub.textContent = actualGain > 0
            ? `SHIELD BOOSTED +${actualGain}%`
            : `SHIELDS AT MAXIMUM (100%)`;
        levelBanner.classList.remove('hidden');
        bannerTimer = 2.6;
    }

    // --- Game Lifecycle ---
    function resetGame() {
        score = 0;
        level = 1;
        levelDistance = 0;
        levelTargetDistance = 12000;
        shield = 100;
        shieldFlash = 0;
        vortexAngle = 0;
        vortexAngularVel = 0;
        tunnelScrollZ = 0;
        screenShake = 0;
        shipRoll = 0;
        bannerTimer = 0;
        levelBanner.classList.add('hidden');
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
        levelBanner.classList.add('hidden');
        playSound('explosion');
        if (score > highScore) {
            highScore = score;
            localStorage.setItem('vortexRunnerHighScore', String(highScore));
        }
        finalScoreVal.textContent = score;
        finalLevelVal.textContent = level;
        highScoreVal.textContent = highScore;
        hud.classList.add('hidden');
        gameoverScreen.classList.remove('hidden');
    }

    function updateHUD() {
        scoreVal.textContent = score;
        levelVal.textContent = level;
        const pct = Math.min(100, (levelDistance / levelTargetDistance) * 100);
        levelBar.style.width = `${pct}%`;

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
            vortexAngle += 0.25 * dt;
            tunnelScrollZ = (tunnelScrollZ + 350 * dt) % 150;
            return;
        }

        // Level Banner Timer
        if (bannerTimer > 0) {
            bannerTimer -= dt;
            if (bannerTimer <= 0) {
                levelBanner.classList.add('hidden');
            }
        }

        if (shieldFlash > 0) {
            shieldFlash = Math.max(0, shieldFlash - 1.5 * dt);
        }

        // Rotate Vortex on Left/Right input
        const ROT_ACCEL = 16.5;
        const MAX_ROT_SPEED = 3.5;
        const FRICTION = 10.0;

        if (keys.left && !keys.right) {
            vortexAngularVel += ROT_ACCEL * dt;
            shipRoll = Math.max(-0.45, shipRoll - 4.5 * dt);
        } else if (keys.right && !keys.left) {
            vortexAngularVel -= ROT_ACCEL * dt;
            shipRoll = Math.min(0.45, shipRoll + 4.5 * dt);
        } else {
            vortexAngularVel -= vortexAngularVel * Math.min(1, FRICTION * dt);
            shipRoll -= shipRoll * Math.min(1, 8.0 * dt);
        }

        vortexAngularVel = Math.max(-MAX_ROT_SPEED, Math.min(MAX_ROT_SPEED, vortexAngularVel));
        vortexAngle += vortexAngularVel * dt;

        // Scroll tunnel & advance level progress
        const tunnelSpeed = 680 + (level - 1) * 55;
        tunnelScrollZ = (tunnelScrollZ + tunnelSpeed * dt) % 150;
        levelDistance += tunnelSpeed * dt;

        if (levelDistance >= levelTargetDistance) {
            completeLevel();
        } else {
            const pct = Math.min(100, (levelDistance / levelTargetDistance) * 100);
            levelBar.style.width = `${pct}%`;
        }

        // Player Firing
        const now = performance.now() / 1000;
        if (keys.fire && now - lastFireTime > 0.17) {
            lastFireTime = now;
            const shotLocalAngle = SHIP_WORLD_ANGLE - vortexAngle;
            playerBullets.push({
                localAngle: shotLocalAngle,
                radialDist: TUNNEL_RADIUS * 0.78,
                z: SHIP_Z + 35,
                speed: 1800
            });
            playSound('laser');
        }

        // Spawn Enemies & Obstacles (faster cadence at higher levels)
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
            spawnEntityForLevel();
            const baseInterval = Math.max(0.28, 1.02 - (level - 1) * 0.085);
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

        // Update Entities
        for (let i = entities.length - 1; i >= 0; i--) {
            const ent = entities[i];
            ent.z -= ent.speed * dt;

            if (ent.type === 'asteroid') {
                ent.rot += ent.spin * dt;
            } else if (ent.type === 'mine') {
                ent.pulse += 7 * dt;
                ent.localAngle += ent.driftSpeed * dt;
            } else if (ent.type === 'laserGate') {
                ent.pulse += 8 * dt;
                ent.localAngle += ent.rotSpeed * dt;
            } else if (ent.type === 'alien') {
                ent.pulse += 5 * dt;
                ent.localAngle += ent.strafeDir * ent.strafeSpeed * dt;
                ent.fireCooldown -= dt;

                if (ent.fireCooldown <= 0 && ent.z > 480 && ent.z < 1950) {
                    ent.fireCooldown = Math.max(0.75, 1.75 - level * 0.1);
                    enemyBullets.push({
                        localAngle: ent.localAngle,
                        radialDist: ent.radialDist,
                        z: ent.z - 25,
                        speed: 780 + level * 42
                    });
                    playSound('alienLaser');
                }
            } else if (ent.type === 'alienGunship') {
                ent.pulse += 4 * dt;
                ent.localAngle += ent.strafeDir * ent.strafeSpeed * dt;
                ent.fireCooldown -= dt;

                if (ent.fireCooldown <= 0 && ent.z > 520 && ent.z < 2000) {
                    ent.fireCooldown = Math.max(1.0, 2.1 - level * 0.1);
                    // Fires twin spread plasma bolts
                    [-0.14, 0.14].forEach((offset) => {
                        enemyBullets.push({
                            localAngle: ent.localAngle + offset,
                            radialDist: ent.radialDist,
                            z: ent.z - 30,
                            speed: 820 + level * 45
                        });
                    });
                    playSound('alienLaser');
                }
            }

            // Check Player Bullet Hits
            let destroyed = false;
            for (let j = playerBullets.length - 1; j >= 0; j--) {
                const b = playerBullets[j];
                const zDist = Math.abs(b.z - ent.z);

                if (ent.type === 'laserGate') {
                    // Laser gates deflect player shots
                    const angDist = Math.abs(angleDiff(b.localAngle, ent.localAngle));
                    if (zDist < 45 && angDist < ent.arcSpan * 0.5) {
                        playerBullets.splice(j, 1);
                        spawnExplosion(b.localAngle, ent.radialDist, ent.z, '#f43f5e', 5);
                        playSound('deflect');
                    }
                    continue;
                }

                const angDist = Math.abs(angleDiff(b.localAngle, ent.localAngle));
                const arcDist = angDist * ent.radialDist;

                if (zDist < 65 && arcDist < ent.radius + 14) {
                    playerBullets.splice(j, 1);
                    ent.hp -= 1;
                    spawnExplosion(b.localAngle, ent.radialDist, ent.z, '#00f0ff', 6);
                    if (ent.hp <= 0) {
                        destroyed = true;
                        score += ent.points;
                        updateHUD();
                        playSound('explosion');
                        const boomColor =
                            ent.type === 'mine' ? '#f97316' :
                            (ent.type === 'alien' || ent.type === 'alienGunship') ? '#ff3b5c' : '#fbbf24';
                        spawnExplosion(ent.localAngle, ent.radialDist, ent.z, boomColor, 24);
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
                if (ent.type === 'laserGate') {
                    const gateWorldAngle = ent.localAngle + vortexAngle;
                    const angDiffToShip = Math.abs(angleDiff(gateWorldAngle, SHIP_WORLD_ANGLE));
                    if (angDiffToShip < ent.arcSpan * 0.5 + 0.06) {
                        spawnExplosion(SHIP_WORLD_ANGLE - vortexAngle, ent.radialDist, ent.z, '#f43f5e', 24);
                        entities.splice(i, 1);
                        damagePlayer(ent.damage);
                        continue;
                    }
                } else {
                    const entWorldAngle = ent.localAngle + vortexAngle;
                    const angDiffToShip = Math.abs(angleDiff(entWorldAngle, SHIP_WORLD_ANGLE));
                    const arcDistToShip = angDiffToShip * ent.radialDist;

                    if (arcDistToShip < ent.radius + 18) {
                        spawnExplosion(ent.localAngle, ent.radialDist, ent.z, '#ff3b5c', 24);
                        entities.splice(i, 1);
                        damagePlayer(ent.damage);
                        continue;
                    }
                }
            }

            if (ent.z < 20) {
                entities.splice(i, 1);
            }
        }

        // Update Enemy Bullets
        for (let i = enemyBullets.length - 1; i >= 0; i--) {
            const eb = enemyBullets[i];
            eb.z -= eb.speed * dt;

            if (Math.abs(eb.z - SHIP_Z) < 32) {
                const bulletWorldAngle = eb.localAngle + vortexAngle;
                const angDiffToShip = Math.abs(angleDiff(bulletWorldAngle, SHIP_WORLD_ANGLE));
                const arcDistToShip = angDiffToShip * eb.radialDist;

                if (arcDistToShip < 22) {
                    spawnExplosion(eb.localAngle, eb.radialDist, eb.z, '#ff3b5c', 14);
                    enemyBullets.splice(i, 1);
                    damagePlayer(16 + Math.min(10, level));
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
        const baseHue = LEVEL_HUES[(level - 1) % LEVEL_HUES.length];

        ctx.save();

        // Longitudinal Tunnel Ribs
        for (let s = 0; s < SIDES; s++) {
            const localAngle = (s / SIDES) * Math.PI * 2;
            const nearPt = project(localAngle, TUNNEL_RADIUS, 40);
            const farPt = project(localAngle, TUNNEL_RADIUS, MAX_Z);

            const grad = ctx.createLinearGradient(nearPt.x, nearPt.y, farPt.x, farPt.y);
            grad.addColorStop(0, `hsla(${baseHue}, 95%, 60%, 0.35)`);
            grad.addColorStop(0.5, `hsla(${(baseHue + 40) % 360}, 85%, 55%, 0.18)`);
            grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');

            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(nearPt.x, nearPt.y);
            ctx.lineTo(farPt.x, farPt.y);
            ctx.stroke();
        }

        // Concentric Polygonal Rings
        for (let r = numRings; r >= 1; r--) {
            const z = r * ringSpacing - tunnelScrollZ;
            if (z < 30 || z > MAX_Z) continue;

            const depthRatio = 1 - z / MAX_Z;
            const alpha = Math.pow(depthRatio, 1.4) * 0.55;
            const hue = (baseHue + (r % 2) * 32) % 360;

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

        // Singularity Core at far end
        const centerX = width * 0.5;
        const centerY = height * 0.48;
        const coreGrad = ctx.createRadialGradient(centerX, centerY, 2, centerX, centerY, 95);
        coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
        coreGrad.addColorStop(0.25, `hsla(${baseHue}, 95%, 60%, 0.45)`);
        coreGrad.addColorStop(0.6, `hsla(${(baseHue + 40) % 360}, 85%, 55%, 0.12)`);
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

    function drawMine(ent) {
        const p = project(ent.localAngle, ent.radialDist, ent.z);
        const r = ent.radius * p.scale;
        if (r < 1) return;

        const fog = Math.min(1, 1.25 - ent.z / MAX_Z);
        const pulseScale = 1 + 0.12 * Math.sin(ent.pulse);

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(ent.pulse * 0.35);

        // Spiked Plasma Mine Ring
        const spikes = 8;
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
            const a = (i / (spikes * 2)) * Math.PI * 2;
            const rad = (i % 2 === 0 ? r * 1.25 * pulseScale : r * 0.65);
            const vx = Math.cos(a) * rad;
            const vy = Math.sin(a) * rad;
            if (i === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
        }
        ctx.closePath();

        ctx.fillStyle = `rgba(124, 45, 18, ${fog})`;
        ctx.fill();
        ctx.lineWidth = Math.max(1.2, 2.2 * p.scale);
        ctx.strokeStyle = `rgba(249, 115, 22, ${fog})`;
        ctx.stroke();

        // Flashing Hazard Core
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
        ctx.fillStyle = Math.sin(ent.pulse) > 0
            ? `rgba(253, 224, 71, ${fog})`
            : `rgba(239, 68, 68, ${fog})`;
        ctx.fill();

        ctx.restore();
    }

    function drawLaserGate(ent) {
        const fog = Math.min(1, 1.25 - ent.z / MAX_Z);
        const startAng = ent.localAngle - ent.arcSpan * 0.5;
        const endAng = ent.localAngle + ent.arcSpan * 0.5;

        const pStart = project(startAng, ent.radialDist, ent.z);
        const pEnd = project(endAng, ent.radialDist, ent.z);

        const segments = 10;
        ctx.save();

        // Outer Energy Beam Arc
        ctx.beginPath();
        for (let i = 0; i <= segments; i++) {
            const a = startAng + (i / segments) * ent.arcSpan;
            const pt = project(a, ent.radialDist, ent.z);
            if (i === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
        }
        ctx.lineWidth = Math.max(3, 12 * pStart.scale);
        ctx.strokeStyle = `rgba(244, 63, 94, ${fog * 0.75})`;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Bright Inner Plasma Core
        ctx.lineWidth = Math.max(1.5, 4.5 * pStart.scale);
        ctx.strokeStyle = `rgba(255, 228, 230, ${fog * (0.7 + 0.3 * Math.sin(ent.pulse))})`;
        ctx.stroke();

        // Emitter Pylons at each end of the barrier
        [pStart, pEnd].forEach((pt) => {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, Math.max(2, 9 * pt.scale), 0, Math.PI * 2);
            ctx.fillStyle = `rgba(225, 29, 72, ${fog})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(255, 255, 255, ${fog})`;
            ctx.lineWidth = Math.max(1, 2 * pt.scale);
            ctx.stroke();
        });

        ctx.restore();
    }

    function drawAlien(ent) {
        const p = project(ent.localAngle, ent.radialDist, ent.z);
        const r = ent.radius * p.scale;
        if (r < 1) return;

        const fog = Math.min(1, 1.25 - ent.z / MAX_Z);

        ctx.save();
        ctx.translate(p.x, p.y);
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

        const glow = 0.7 + 0.3 * Math.sin(ent.pulse);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(163, 230, 53, ${fog * glow})`;
        ctx.fill();

        ctx.restore();
    }

    function drawAlienGunship(ent) {
        const p = project(ent.localAngle, ent.radialDist, ent.z);
        const r = ent.radius * p.scale;
        if (r < 1) return;

        const fog = Math.min(1, 1.25 - ent.z / MAX_Z);

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.worldAngle - Math.PI / 2);

        // Heavy Twin-Boom Gunship Hull
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.85);
        ctx.lineTo(r * 1.1, -r * 0.2);
        ctx.lineTo(r * 1.45, r * 0.65);
        ctx.lineTo(r * 0.7, r * 0.45);
        ctx.lineTo(r * 0.4, r * 0.95);
        ctx.lineTo(-r * 0.4, r * 0.95);
        ctx.lineTo(-r * 0.7, r * 0.45);
        ctx.lineTo(-r * 1.45, r * 0.65);
        ctx.lineTo(-r * 1.1, -r * 0.2);
        ctx.closePath();

        ctx.fillStyle = `rgba(88, 28, 135, ${fog})`;
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, 2.6 * p.scale);
        ctx.strokeStyle = `rgba(216, 180, 254, ${fog})`;
        ctx.stroke();

        // Twin Cannon Pods + Reactor Core
        const glow = 0.7 + 0.3 * Math.sin(ent.pulse);
        ctx.fillStyle = `rgba(255, 59, 92, ${fog * glow})`;
        ctx.beginPath();
        ctx.arc(-r * 0.75, r * 0.2, r * 0.2, 0, Math.PI * 2);
        ctx.arc(r * 0.75, r * 0.2, r * 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(56, 189, 248, ${fog * glow})`;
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

        ctx.beginPath();
        ctx.moveTo(head.x, head.y);
        ctx.lineTo(tail.x, tail.y);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, 2.5 * head.scale);
        ctx.beginPath();
        ctx.moveTo(head.x, head.y);
        ctx.lineTo(tail.x, tail.y);
        ctx.stroke();
        ctx.restore();
    }

    function drawPlayerShip() {
        const scale = FOV / SHIP_Z;
        const shipX = width * 0.5;
        const shipY = height * 0.48 + TUNNEL_RADIUS * 0.78 * scale;

        ctx.save();
        ctx.translate(shipX, shipY);
        ctx.rotate(shipRoll);

        // Shield Recharge Aura when completing a level
        if (shieldFlash > 0) {
            ctx.beginPath();
            ctx.arc(0, 0, 68 * (1.15 - shieldFlash * 0.15), 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(74, 222, 128, ${shieldFlash * 0.85})`;
            ctx.lineWidth = 4;
            ctx.stroke();
        }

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

        // Rear-view Starfighter Hull
        ctx.beginPath();
        ctx.moveTo(0, -24);
        ctx.lineTo(56, 16);
        ctx.lineTo(24, 18);
        ctx.lineTo(14, 24);
        ctx.lineTo(-14, 24);
        ctx.lineTo(-24, 18);
        ctx.lineTo(-56, 16);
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

        // Cockpit Canopy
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

        ctx.fillStyle = '#05050a';
        ctx.fillRect(0, 0, width, height);

        if (screenShake > 0) {
            const sx = (Math.random() - 0.5) * screenShake;
            const sy = (Math.random() - 0.5) * screenShake;
            ctx.translate(sx, sy);
        }

        drawVortex();

        // Painter's algorithm: sort back-to-front by Z depth
        const renderList = [];
        for (const ent of entities) renderList.push({ kind: ent.type, z: ent.z, obj: ent });
        for (const b of playerBullets) renderList.push({ kind: 'pBullet', z: b.z, obj: b });
        for (const eb of enemyBullets) renderList.push({ kind: 'eBullet', z: eb.z, obj: eb });

        renderList.sort((a, b) => b.z - a.z);

        for (const item of renderList) {
            if (item.kind === 'asteroid') drawAsteroid(item.obj);
            else if (item.kind === 'mine') drawMine(item.obj);
            else if (item.kind === 'laserGate') drawLaserGate(item.obj);
            else if (item.kind === 'alien') drawAlien(item.obj);
            else if (item.kind === 'alienGunship') drawAlienGunship(item.obj);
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
