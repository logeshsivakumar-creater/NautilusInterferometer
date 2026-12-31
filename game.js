"use strict";

/**
 * Nautilus Interferometer - Core Game Engine (Phase 1)
 */
class GameEngine {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext("2d");

    this.width = 0;
    this.height = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.lastTime = 0;
    this.elapsedTime = 0;
    this.isRunning = false;
    this.state = "menu"; // "menu" | "playing" | "instructions" | "exited"

    this.particles = [];
    this.particleCount = 75;
    this.bubbles = [];
    this.vents = [];
    this.flora = [];
    this.nodes = [];
    this.splitters = [];
    this.pylons = [];
    this.ripples = [];
    this.rippleSpawnTimer = 0;
    this.interferenceActive = false;
    this.frictionMode = "high"; // "high" | "zero"
    this.levelComplete = false;
    this.levelFailed = false;
    this.currentLevel = 1;
    this.unlockedLevel = Number(localStorage.getItem("nautilus_unlocked") || 1);
    this.completedLevels = new Set(
      JSON.parse(localStorage.getItem("nautilus_completed") || "[]")
    );
    this.pressureZones = [];
    this.frictionSwitches = [];
    this.exitPortal = { x: 0, y: 0, radius: 28 };
    this.score = 0;
    this.levelTime = 0;
    this.health = 3;
    this.maxHealth = 3;
    this.invulnTimer = 0;
    this.audioCtx = null;

    this.keys = new Set();
    this.player = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 22,
      accel: 1200,
      maxSpeed: 320,
      drag: 4.5,
      facing: 1,
      tilt: 0,
      propellerAngle: 0,
    };

    this.overlays = {
      menu: document.getElementById("mainMenu"),
      levelSelect: document.getElementById("levelSelectModal"),
      instructions: document.getElementById("instructionsModal"),
      exit: document.getElementById("exitOverlay"),
    };

    this.handleResize = this.handleResize.bind(this);
    this.loop = this.loop.bind(this);
  }

  init() {
    this.handleResize();
    window.addEventListener("resize", this.handleResize);
    this.bindUI();
    this.initEnvironment();
    this.setState("menu");
    this.start();
  }

  bindUI() {
    document.getElementById("playBtn").addEventListener("click", () => {
      this.currentLevel = 1;
      this.setState("playing");
    });

    document.getElementById("levelSelectBtn").addEventListener("click", () => {
      this.updateLevelSelectUI();
      this.setState("levelSelect");
    });

    document.getElementById("level1Btn").addEventListener("click", () => {
      this.currentLevel = 1;
      this.setState("playing");
    });

    document.getElementById("level2Btn").addEventListener("click", () => {
      if (this.unlockedLevel >= 2) {
        this.currentLevel = 2;
        this.setState("playing");
      }
    });

    document.getElementById("closeLevelSelectBtn").addEventListener("click", () => {
      this.setState("menu");
    });

    document.getElementById("instructionsBtn").addEventListener("click", () => {
      this.setState("instructions");
    });

    document.getElementById("closeInstructionsBtn").addEventListener("click", () => {
      this.setState("menu");
    });

    document.getElementById("exitBtn").addEventListener("click", () => {
      this.setState("exited");
    });

    document.getElementById("returnMenuBtn").addEventListener("click", () => {
      this.setState("menu");
    });

    window.addEventListener("keydown", (e) => {
      const key = e.key.toLowerCase();
      this.keys.add(key);
      if (
        key === "escape" &&
        (this.state === "playing" || this.state === "instructions" || this.state === "levelSelect")
      ) {
        this.setState("menu");
      }
      if (this.state === "playing" && !e.repeat) {
        if (key === "1" || key === "q") this.shiftSplitter(0);
        if (key === "2" || key === "e") this.shiftSplitter(1);
        if (key === "f") {
          this.toggleNearestPylon();
          this.toggleNearestNode();
        }
        if (key === "g") {
          this.frictionMode = this.frictionMode === "high" ? "zero" : "high";
        }
        if (key === "r") {
          this.resetPlayer();
        }
        if (key === "n" && this.levelComplete && this.currentLevel === 1) {
          this.currentLevel = 2;
          this.resetPlayer();
        }
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    this.canvas.addEventListener("click", (e) => {
      if (this.state !== "playing") return;
      const rect = this.canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      this.splitters.forEach((s, idx) => {
        if (Math.hypot(mx - s.x, my - s.y) <= 28) {
          this.shiftSplitter(idx);
        }
      });

      this.pylons.forEach((p) => {
        if (Math.hypot(mx - p.x, my - p.y) <= 32) {
          p.active = !p.active;
        }
      });

      this.nodes.forEach((n) => {
        if (Math.hypot(mx - n.x, my - n.y) <= n.radius + 10) {
          n.tuned = !n.tuned;
        }
      });
    });
  }

  toggleNearestNode() {
    for (const n of this.nodes) {
      if (Math.hypot(this.player.x - n.x, this.player.y - n.y) <= 85) {
        n.tuned = !n.tuned;
        break;
      }
    }
  }

  updateLevelSelectUI() {
    const l1Status = document.getElementById("level1Status");
    const l2Btn = document.getElementById("level2Btn");
    const l2Status = document.getElementById("level2Status");
    if (l1Status) {
      l1Status.textContent = this.completedLevels.has(1) ? "✓ Completed" : "Unlocked";
    }
    if (l2Btn && l2Status) {
      const unlocked = this.unlockedLevel >= 2;
      l2Btn.disabled = !unlocked;
      l2Status.textContent = this.completedLevels.has(2)
        ? "✓ Completed"
        : unlocked
        ? "Unlocked"
        : "Locked";
    }
  }

  toggleNearestPylon() {
    for (const p of this.pylons) {
      if (Math.hypot(this.player.x - p.x, this.player.y - p.y) <= 95) {
        p.active = !p.active;
        break;
      }
    }
  }

  playTone(freq, duration = 0.12, type = "sine", volume = 0.08) {
    try {
      if (!this.audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume();
      }
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);
      gain.gain.setValueAtTime(volume, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      osc.stop(this.audioCtx.currentTime + duration);
    } catch {
      // Ignore audio errors if blocked by browser policy
    }
  }

  shiftSplitter(index) {
    const s = this.splitters[index];
    if (!s) return;
    s.slot = (s.slot + 1) % 3;
    const offsets = [-34, 0, 34];
    s.targetY = s.baseY + offsets[s.slot];
    this.playTone(s.slot === 1 ? 660 : 440, 0.12, "triangle", 0.07);
  }

  setState(newState) {
    this.state = newState;

    if (newState === "playing") {
      this.resetPlayer();
    }

    Object.entries(this.overlays).forEach(([key, el]) => {
      if (!el) return;
      const isActive = key === newState;
      el.classList.toggle("active", isActive);
      el.setAttribute("aria-hidden", String(!isActive));
    });
  }

  handleResize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.initEnvironment();
    if (this.player.x === 0 && this.player.y === 0) {
      this.resetPlayer();
    }
  }

  resetPlayer() {
    this.player.x = this.width * 0.5;
    this.player.y = this.height * 0.45;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.tilt = 0;
    this.ripples = [];
    this.rippleSpawnTimer = 1.0;
    this.levelComplete = false;
    this.levelFailed = false;
    this.score = 0;
    this.levelTime = 0;
    this.health = this.maxHealth;
    this.invulnTimer = 0;
    this.initEnvironment();
  }

  initEnvironment() {
    this.initParticles();

    if (this.currentLevel === 2) {
      this.vents = [
        { xRatio: 0.18, width: 46, height: 64, phase: 0.0 },
        { xRatio: 0.39, width: 52, height: 74, phase: 1.4 },
        { xRatio: 0.62, width: 50, height: 70, phase: 2.8 },
        { xRatio: 0.83, width: 44, height: 60, phase: 4.1 },
      ];
      this.pressureZones = [
        {
          baseX: this.width * 0.35,
          baseY: this.height * 0.56,
          x: this.width * 0.35,
          y: this.height * 0.56,
          radius: 46,
          rangeX: 90,
          rangeY: 35,
          speed: 1.1,
          phase: 0,
        },
        {
          baseX: this.width * 0.65,
          baseY: this.height * 0.52,
          x: this.width * 0.65,
          y: this.height * 0.52,
          radius: 46,
          rangeX: 85,
          rangeY: 45,
          speed: 1.35,
          phase: Math.PI,
        },
      ];
    } else {
      this.vents = [
        { xRatio: 0.22, width: 42, height: 55, phase: 0.0 },
        { xRatio: 0.54, width: 54, height: 70, phase: 1.8 },
        { xRatio: 0.81, width: 38, height: 48, phase: 3.4 },
      ];
      this.pressureZones = [];
    }

    this.flora = [];
    const floraCount = 18;
    for (let i = 0; i < floraCount; i++) {
      this.flora.push({
        xRatio: 0.08 + (i / (floraCount - 1)) * 0.84,
        height: 36 + (i % 4) * 18,
        phase: i * 0.7,
        hue: i % 3 === 0 ? 185 : 165,
      });
    }

    this.bubbles = [];
    for (let i = 0; i < 28; i++) {
      const vent = this.vents[i % this.vents.length];
      this.bubbles.push({
        ventIndex: i % this.vents.length,
        offsetX: (Math.random() - 0.5) * vent.width * 0.6,
        y: Math.random() * this.height,
        radius: 1.5 + Math.random() * 3.5,
        speedY: 28 + Math.random() * 35,
        alpha: 0.25 + Math.random() * 0.45,
      });
    }

    this.nodes = [
      { x: this.width * 0.26, y: this.height * 0.34, radius: 18, phase: 0, tuned: true },
      {
        x: this.width * 0.74,
        y: this.height * 0.34,
        radius: 18,
        phase: Math.PI * 0.5,
        tuned: this.currentLevel === 1,
      },
    ];

    const channelY = this.height * 0.34;
    const offsets = [-34, 0, 34];
    this.splitters = [
      { x: this.width * 0.42, baseY: channelY, y: channelY + offsets[0], targetY: channelY + offsets[0], slot: 0, label: "1 / Q" },
      { x: this.width * 0.58, baseY: channelY, y: channelY + offsets[2], targetY: channelY + offsets[2], slot: 2, label: "2 / E" },
    ];

    this.exitPortal = {
      x: this.width * 0.80,
      y: this.height * 0.72,
      radius: 28,
    };

    this.frictionSwitches =
      this.currentLevel === 2
        ? [
            { x: this.width * 0.30, y: this.height * 0.72, radius: 18, cooldown: 0 },
            { x: this.width * 0.52, y: this.height * 0.55, radius: 18, cooldown: 0 },
          ]
        : [{ x: this.width * 0.50, y: this.height * 0.68, radius: 18, cooldown: 0 }];

    if (this.currentLevel === 2) {
      this.pylons = [
        { x: this.width * 0.14, y: this.height * 0.38, side: 1, active: true },
        { x: this.width * 0.14, y: this.height * 0.68, side: 1, active: false },
        { x: this.width * 0.86, y: this.height * 0.52, side: -1, active: true },
      ];
    } else {
      this.pylons = [
        { x: this.width * 0.14, y: this.height * 0.58, side: 1, active: true },
        { x: this.width * 0.86, y: this.height * 0.42, side: -1, active: true },
      ];
    }
  }

  initParticles() {
    this.particles = [];
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        radius: 0.8 + Math.random() * 2.2,
        speedY: -8 - Math.random() * 18,
        driftX: (Math.random() - 0.5) * 10,
        alpha: 0.15 + Math.random() * 0.45,
      });
    }
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  loop(timestamp) {
    if (!this.isRunning) return;

    const dt = Math.min((timestamp - this.lastTime) / 1000, 0.1);
    this.lastTime = timestamp;
    this.elapsedTime += dt;

    this.update(dt);
    this.render();

    requestAnimationFrame(this.loop);
  }

  update(dt) {
    for (const p of this.particles) {
      p.y += p.speedY * dt;
      p.x += (p.driftX + Math.sin(this.elapsedTime + p.y * 0.02) * 6) * dt;

      if (p.y < -10) {
        p.y = this.height + 10;
        p.x = Math.random() * this.width;
      }
      if (p.x < -10) p.x = this.width + 10;
      if (p.x > this.width + 10) p.x = -10;
    }

    for (const b of this.bubbles) {
      b.y -= b.speedY * dt;
      if (b.y < -15) {
        const vent = this.vents[b.ventIndex];
        b.y = this.height - vent.height * 0.8;
        b.offsetX = (Math.random() - 0.5) * vent.width * 0.55;
      }
    }

    if (this.state === "playing") {
      if (!this.levelComplete && !this.levelFailed) {
        this.levelTime += dt;
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
        this.updatePlayer(dt);
        this.updatePressureZones(dt);
        this.updateFrictionSwitches(dt);
      }
      for (const s of this.splitters) {
        s.y += (s.targetY - s.y) * Math.min(1, dt * 12);
      }
      this.updateRipples(dt);

      if (
        this.interferenceActive &&
        !this.levelComplete &&
        !this.levelFailed &&
        Math.hypot(this.player.x - this.exitPortal.x, this.player.y - this.exitPortal.y) <=
          this.player.radius + this.exitPortal.radius
      ) {
        this.levelComplete = true;
        this.score += this.currentLevel === 2 ? 500 : 250;
        this.playTone(523.25, 0.18, "sine", 0.09);
        setTimeout(() => this.playTone(659.25, 0.25, "sine", 0.09), 120);
        this.completedLevels.add(this.currentLevel);
        if (this.currentLevel === 1 && this.unlockedLevel < 2) {
          this.unlockedLevel = 2;
          localStorage.setItem("nautilus_unlocked", "2");
        }
        localStorage.setItem("nautilus_completed", JSON.stringify([...this.completedLevels]));
      }
    }
  }

  updateRipples(dt) {
    const machineryOnline = this.pylons.length > 0 && this.pylons.every((p) => p.active);
    const nodesTuned = this.nodes.length > 0 && this.nodes.every((n) => n.tuned);
    // Interference is active when machinery is online, both nodes are tuned, and all splitters are aligned
    this.interferenceActive =
      machineryOnline &&
      nodesTuned &&
      this.splitters.length > 0 &&
      this.splitters.every((s) => s.slot === 1);

    this.rippleSpawnTimer -= dt;
    if (this.rippleSpawnTimer <= 0 && this.vents.length > 0) {
      this.rippleSpawnTimer = this.currentLevel === 2 ? 1.7 : 2.6;
      const vent = this.vents[Math.floor(Math.random() * this.vents.length)];
      this.ripples.push({
        x: this.width * vent.xRatio,
        y: this.height - vent.height - 20,
        radius: 10,
        maxRadius: Math.max(this.width, this.height) * 0.55,
        speed: this.currentLevel === 2 ? 155 : 115,
        cancelled: false,
        alpha: 0.85,
      });
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.radius += r.speed * dt;

      if (this.interferenceActive && !r.cancelled && r.radius > 45) {
        r.cancelled = true;
        if (!this.levelComplete && !this.levelFailed) {
          this.score += 25;
        }
      }

      // Check destructive ripple collision with player
      if (!r.cancelled && !this.levelComplete && !this.levelFailed && this.invulnTimer <= 0) {
        const distToPlayer = Math.hypot(this.player.x - r.x, this.player.y - r.y);
        if (Math.abs(distToPlayer - r.radius) <= this.player.radius * 0.75) {
          this.health = Math.max(0, this.health - 1);
          this.invulnTimer = 1.2;
          if (this.health <= 0) {
            this.levelFailed = true;
          }
        }
      }

      if (r.cancelled) {
        r.alpha -= dt * 2.2;
      } else {
        r.alpha = Math.max(0, 0.85 * (1 - r.radius / r.maxRadius));
      }

      if (r.alpha <= 0 || r.radius >= r.maxRadius) {
        this.ripples.splice(i, 1);
      }
    }
  }

  updateFrictionSwitches(dt) {
    for (const sw of this.frictionSwitches) {
      if (sw.cooldown > 0) sw.cooldown = Math.max(0, sw.cooldown - dt);
      if (
        sw.cooldown <= 0 &&
        Math.hypot(this.player.x - sw.x, this.player.y - sw.y) <= sw.radius + this.player.radius
      ) {
        this.frictionMode = this.frictionMode === "high" ? "zero" : "high";
        sw.cooldown = 1.5;
      }
    }
  }

  updatePressureZones(dt) {
    for (const z of this.pressureZones) {
      z.x = z.baseX + Math.sin(this.elapsedTime * z.speed + z.phase) * z.rangeX;
      z.y = z.baseY + Math.cos(this.elapsedTime * z.speed * 0.8 + z.phase) * z.rangeY;

      if (this.invulnTimer <= 0) {
        const dx = this.player.x - z.x;
        const dy = this.player.y - z.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= z.radius + this.player.radius * 0.7) {
          this.health = Math.max(0, this.health - 1);
          this.invulnTimer = 1.2;
          if (dist > 0) {
            this.player.vx = (dx / dist) * 240;
            this.player.vy = (dy / dist) * 240;
          }
          if (this.health <= 0) {
            this.levelFailed = true;
          }
        }
      }
    }
  }

  updatePlayer(dt) {
    const p = this.player;
    let ax = 0;
    let ay = 0;

    if (this.keys.has("a") || this.keys.has("arrowleft")) ax -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) ax += 1;
    if (this.keys.has("w") || this.keys.has("arrowup")) ay -= 1;
    if (this.keys.has("s") || this.keys.has("arrowdown")) ay += 1;

    if (ax !== 0 && ay !== 0) {
      const inv = 1 / Math.SQRT2;
      ax *= inv;
      ay *= inv;
    }

    p.vx += ax * p.accel * dt;
    p.vy += ay * p.accel * dt;

    // Chamber friction mode: high-friction vs zero-friction glide
    const activeDrag = this.frictionMode === "high" ? 6.5 : 0.15;
    const activeMaxSpeed = this.frictionMode === "high" ? 280 : 420;

    p.vx -= p.vx * activeDrag * dt;
    p.vy -= p.vy * activeDrag * dt;

    // Clamp max speed
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > activeMaxSpeed) {
      p.vx = (p.vx / speed) * activeMaxSpeed;
      p.vy = (p.vy / speed) * activeMaxSpeed;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (ax !== 0) p.facing = ax > 0 ? 1 : -1;
    p.tilt += ((p.vy / p.maxSpeed) * 0.28 * p.facing - p.tilt) * Math.min(1, dt * 10);
    p.propellerAngle += (4 + speed * 0.06) * dt;

    // Chamber wall & floor collision detection
    const minX = this.width * 0.12 + p.radius;
    const maxX = this.width * 0.88 - p.radius;
    const minY = p.radius + 16;
    const maxY = this.height - 44 - p.radius;

    if (p.x < minX) {
      p.x = minX;
      p.vx = Math.max(0, p.vx);
    } else if (p.x > maxX) {
      p.x = maxX;
      p.vx = Math.min(0, p.vx);
    }

    if (p.y < minY) {
      p.y = minY;
      p.vy = Math.max(0, p.vy);
    } else if (p.y > maxY) {
      p.y = maxY;
      p.vy = Math.min(0, p.vy);
    }
  }

  render() {
    const { ctx, width, height } = this;

    // Deep underwater gradient (darker in Level 2)
    const bgGradient = ctx.createLinearGradient(0, 0, 0, height);
    if (this.currentLevel === 2) {
      bgGradient.addColorStop(0, "#031826");
      bgGradient.addColorStop(0.5, "#010c14");
      bgGradient.addColorStop(1, "#000408");
    } else {
      bgGradient.addColorStop(0, "#062c43");
      bgGradient.addColorStop(0.5, "#031926");
      bgGradient.addColorStop(1, "#010910");
    }
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, width, height);

    // Subtle surface light rays
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const rayX = width * (0.18 + i * 0.22) + Math.sin(this.elapsedTime * 0.3 + i) * 30;
      const rayWidth = 80 + i * 25;
      const rayGrad = ctx.createLinearGradient(rayX, 0, rayX + 120, height * 0.75);
      rayGrad.addColorStop(0, "rgba(110, 210, 245, 0.07)");
      rayGrad.addColorStop(1, "rgba(110, 210, 245, 0)");

      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(rayX - rayWidth * 0.4, 0);
      ctx.lineTo(rayX + rayWidth * 0.4, 0);
      ctx.lineTo(rayX + rayWidth * 1.4, height * 0.75);
      ctx.lineTo(rayX - rayWidth * 0.6, height * 0.75);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Ambient underwater particles / plankton
    ctx.save();
    for (const p of this.particles) {
      ctx.fillStyle = `rgba(160, 235, 255, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    this.renderTrenchWalls(ctx, width, height);
    this.renderPressureZones(ctx);
    this.renderMachinery(ctx, width, height);
    this.renderVents(ctx, width, height);
    this.renderDecorations(ctx, width, height);
    this.renderBubbles(ctx, width);

    if (this.state === "playing") {
      this.renderRipples(ctx);
      this.renderInterferometer(ctx);
      this.renderSplitters(ctx);
      this.renderFrictionSwitches(ctx);
      this.renderExitPortal(ctx);
      this.renderPlayer(ctx);
      this.renderFrictionHUD(ctx);
    }
  }

  renderFrictionSwitches(ctx) {
    ctx.save();
    const isZero = this.frictionMode === "zero";
    for (const sw of this.frictionSwitches) {
      ctx.fillStyle = isZero ? "rgba(103, 232, 249, 0.2)" : "rgba(56, 189, 248, 0.15)";
      ctx.strokeStyle = isZero ? "#67e8f9" : "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#bae6fd";
      ctx.font = "600 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("FRICTION SW", sw.x, sw.y - sw.radius - 6);
    }
    ctx.restore();
  }

  renderExitPortal(ctx) {
    const ex = this.exitPortal;
    const unlocked = this.interferenceActive;
    const pulse = 0.75 + 0.25 * Math.sin(this.elapsedTime * 4);

    ctx.save();
    ctx.strokeStyle = unlocked ? `rgba(52, 211, 153, ${pulse})` : "rgba(148, 163, 184, 0.45)";
    ctx.fillStyle = unlocked ? "rgba(16, 185, 129, 0.18)" : "rgba(15, 23, 42, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex.x, ex.y, ex.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = unlocked ? "#6ee7b7" : "#94a3b8";
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(unlocked ? "EXIT OPEN" : "EXIT LOCKED", ex.x, ex.y - ex.radius - 10);

    if (this.levelComplete || this.levelFailed) {
      const won = this.levelComplete;
      ctx.fillStyle = "rgba(5, 28, 44, 0.9)";
      ctx.strokeStyle = won ? "#34d399" : "#f87171";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(this.width * 0.5 - 180, this.height * 0.5 - 64, 360, 128, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = won ? "#6ee7b7" : "#fca5a5";
      ctx.font = "700 22px system-ui, sans-serif";
      ctx.fillText(
        won ? `Level ${this.currentLevel} Complete!` : "Hull Breached!",
        this.width * 0.5,
        this.height * 0.5 - 24
      );
      ctx.fillStyle = "#e0f2fe";
      ctx.font = "14px system-ui, sans-serif";
      ctx.fillText(`Final Score: ${this.score}`, this.width * 0.5, this.height * 0.5 + 4);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "13px system-ui, sans-serif";
      const hint =
        won && this.currentLevel === 1
          ? "[N] Next Level  |  [R] Replay  |  [Esc] Menu"
          : "Press [R] to Restart or [Esc] for Menu";
      ctx.fillText(hint, this.width * 0.5, this.height * 0.5 + 34);
    }
    ctx.restore();
  }

  renderFrictionHUD(ctx) {
    ctx.save();
    const isZero = this.frictionMode === "zero";
    const alignedCount = this.splitters.filter((s) => s.slot === 1).length;
    const activePylons = this.pylons.filter((p) => p.active).length;
    const tunedNodes = this.nodes.filter((n) => n.tuned).length;
    const mins = String(Math.floor(this.levelTime / 60)).padStart(2, "0");
    const secs = String(Math.floor(this.levelTime % 60)).padStart(2, "0");

    // Top-left HUD panel
    ctx.fillStyle = "rgba(5, 28, 44, 0.82)";
    ctx.strokeStyle = "rgba(103, 232, 249, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(16, 16, 260, 108, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "#67e8f9";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.fillText(
      this.currentLevel === 2 ? "LEVEL 2: HADAL TRENCH" : "LEVEL 1: ABYSSAL CALIBRATION",
      28,
      34
    );

    ctx.fillStyle = "#e0f2fe";
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.fillText(`SCORE: ${this.score}  |  TIME: ${mins}:${secs}  |  HULL: ${this.health}/${this.maxHealth}`, 28, 56);

    ctx.fillStyle = "#bae6fd";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText(
      `Splitters ${alignedCount}/${this.splitters.length} · Pylons ${activePylons}/${this.pylons.length} · Nodes ${tunedNodes}/${this.nodes.length}`,
      28,
      78
    );

    ctx.fillStyle = isZero ? "#67e8f9" : "#7dd3fc";
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.fillText(
      `[G] FRICTION: ${isZero ? "ZERO-FRICTION" : "HIGH-FRICTION"}`,
      28,
      100
    );

    // Bottom-center on-screen instructions bar
    const barW = Math.min(this.width - 32, 680);
    const barX = (this.width - barW) * 0.5;
    const barY = this.height - 42;
    ctx.fillStyle = "rgba(5, 28, 44, 0.75)";
    ctx.strokeStyle = "rgba(103, 232, 249, 0.25)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 28, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      "WASD/Arrows: Move  |  1/Q & 2/E or Click: Shift Splitters  |  F: Toggle Pylon  |  G: Friction  |  Esc: Menu",
      this.width * 0.5,
      barY + 14
    );
    ctx.restore();
  }

  renderRipples(ctx) {
    ctx.save();
    for (const r of this.ripples) {
      ctx.strokeStyle = r.cancelled
        ? `rgba(103, 232, 249, ${r.alpha})`
        : `rgba(248, 113, 113, ${r.alpha})`;
      ctx.lineWidth = r.cancelled ? 2 : 3;
      ctx.setLineDash(r.cancelled ? [6, 6] : []);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  renderSplitters(ctx) {
    ctx.save();
    for (const s of this.splitters) {
      const aligned = s.slot === 1;

      // Vertical rail
      ctx.strokeStyle = "rgba(125, 211, 252, 0.2)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.baseY - 42);
      ctx.lineTo(s.x, s.baseY + 42);
      ctx.stroke();

      // Slot markers
      for (const offset of [-34, 0, 34]) {
        ctx.fillStyle = "rgba(125, 211, 252, 0.35)";
        ctx.beginPath();
        ctx.arc(s.x, s.baseY + offset, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Prism / Wave-splitter diamond
      ctx.translate(s.x, s.y);
      ctx.fillStyle = aligned ? "rgba(56, 189, 248, 0.35)" : "rgba(15, 58, 82, 0.75)";
      ctx.strokeStyle = aligned ? "#67e8f9" : "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(14, 0);
      ctx.lineTo(0, 16);
      ctx.lineTo(-14, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Keybind hint
      ctx.fillStyle = "rgba(186, 230, 253, 0.75)";
      ctx.font = "11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(s.label, 0, -22);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    ctx.restore();
  }

  renderInterferometer(ctx) {
    if (this.nodes.length < 2) return;
    const [n1, n2] = this.nodes;
    const dx = n2.x - n1.x;
    const dy = n2.y - n1.y;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const channelHalfWidth = 16;

    ctx.save();
    ctx.translate(n1.x, n1.y);
    ctx.rotate(angle);

    // Narrow wave channel background & rails
    ctx.fillStyle = "rgba(14, 165, 233, 0.08)";
    ctx.fillRect(0, -channelHalfWidth, dist, channelHalfWidth * 2);

    ctx.strokeStyle = "rgba(103, 232, 249, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -channelHalfWidth);
    ctx.lineTo(dist, -channelHalfWidth);
    ctx.moveTo(0, channelHalfWidth);
    ctx.lineTo(dist, channelHalfWidth);
    ctx.stroke();

    // Animated counter-propagating wave signals with glow
    const drawWave = (color, speed, freq, amp) => {
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= dist; x += 6) {
        const y = Math.sin(x * freq - this.elapsedTime * speed) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    drawWave("rgba(56, 189, 248, 0.85)", 6, 0.045, 9);
    drawWave("rgba(167, 243, 208, 0.65)", -5, 0.045, 7);

    // Travelling signal pulse
    const pulseX = ((this.elapsedTime * 160) % dist);
    ctx.fillStyle = "#e0f2fe";
    ctx.beginPath();
    ctx.arc(pulseX, 0, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Render the two interference nodes
    for (const node of this.nodes) {
      const pulse = 0.75 + 0.25 * Math.sin(this.elapsedTime * 3.2 + node.phase);

      ctx.save();
      const glow = ctx.createRadialGradient(node.x, node.y, 4, node.x, node.y, node.radius * 2.2);
      glow.addColorStop(0, `rgba(56, 189, 248, ${0.45 * pulse})`);
      glow.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#082f49";
      ctx.strokeStyle = node.tuned ? "#67e8f9" : "#f59e0b";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = node.tuned ? "#bae6fd" : "#fbbf24";
      ctx.beginPath();
      ctx.arc(node.x, node.y, 6 * pulse, 0, Math.PI * 2);
      ctx.fill();

      if (this.state === "playing" && Math.hypot(this.player.x - node.x, this.player.y - node.y) <= 85) {
        ctx.fillStyle = "rgba(224, 242, 254, 0.9)";
        ctx.font = "11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(node.tuned ? "[F] Detune Node" : "[F] Tune Node", node.x, node.y - node.radius - 10);
      }
      ctx.restore();
    }
  }

  renderPlayer(ctx) {
    const p = this.player;
    const bob = Math.sin(this.elapsedTime * 3) * 3;

    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.scale(p.facing, 1);
    ctx.rotate(p.tilt);

    // Headlight beam
    const beam = ctx.createLinearGradient(16, 0, 140, 0);
    beam.addColorStop(0, "rgba(186, 230, 253, 0.35)");
    beam.addColorStop(1, "rgba(186, 230, 253, 0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(18, -4);
    ctx.lineTo(140, -34);
    ctx.lineTo(140, 34);
    ctx.lineTo(18, 4);
    ctx.closePath();
    ctx.fill();

    // Propeller
    const propScale = Math.cos(p.propellerAngle);
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-26, -9 * propScale);
    ctx.lineTo(-26, 9 * propScale);
    ctx.stroke();

    // Submarine hull
    ctx.fillStyle = "#0e4a6b";
    ctx.strokeStyle = "#67e8f9";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Conning tower
    ctx.fillStyle = "#155e75";
    ctx.beginPath();
    ctx.roundRect(-8, -20, 14, 8, 3);
    ctx.fill();
    ctx.stroke();

    // Glowing viewport
    ctx.fillStyle = "#bae6fd";
    ctx.beginPath();
    ctx.arc(10, -2, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  renderPressureZones(ctx) {
    if (this.pressureZones.length === 0) return;
    ctx.save();
    for (const z of this.pressureZones) {
      const pulse = 0.65 + 0.35 * Math.sin(this.elapsedTime * 3.5 + z.x);
      const grad = ctx.createRadialGradient(z.x, z.y, 6, z.x, z.y, z.radius);
      grad.addColorStop(0, `rgba(168, 85, 247, ${0.28 * pulse})`);
      grad.addColorStop(1, "rgba(168, 85, 247, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(192, 132, 252, ${0.5 * pulse})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  renderTrenchWalls(ctx, width, height) {
    // Left abyssal cliff
    ctx.save();
    ctx.fillStyle = "#020e17";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(width * 0.08, 0);
    ctx.lineTo(width * 0.11, height * 0.22);
    ctx.lineTo(width * 0.07, height * 0.45);
    ctx.lineTo(width * 0.12, height * 0.72);
    ctx.lineTo(width * 0.09, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();

    // Right abyssal cliff
    ctx.beginPath();
    ctx.moveTo(width, 0);
    ctx.lineTo(width * 0.92, 0);
    ctx.lineTo(width * 0.89, height * 0.26);
    ctx.lineTo(width * 0.93, height * 0.52);
    ctx.lineTo(width * 0.88, height * 0.76);
    ctx.lineTo(width * 0.91, height);
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();

    // Seabed floor
    ctx.fillStyle = "#01070d";
    ctx.beginPath();
    ctx.moveTo(0, height - 28);
    ctx.lineTo(width * 0.25, height - 42);
    ctx.lineTo(width * 0.5, height - 30);
    ctx.lineTo(width * 0.75, height - 44);
    ctx.lineTo(width, height - 26);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  renderVents(ctx, width, height) {
    ctx.save();
    for (const vent of this.vents) {
      const vx = width * vent.xRatio;
      const vy = height - 26;
      const pulse = 0.65 + 0.35 * Math.sin(this.elapsedTime * 2.4 + vent.phase);

      // Thermal glow
      const glow = ctx.createRadialGradient(vx, vy - vent.height * 0.7, 4, vx, vy - vent.height * 0.7, 90);
      glow.addColorStop(0, `rgba(255, 115, 45, ${0.42 * pulse})`);
      glow.addColorStop(0.5, `rgba(255, 70, 20, ${0.14 * pulse})`);
      glow.addColorStop(1, "rgba(255, 70, 20, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(vx, vy - vent.height * 0.7, 90, 0, Math.PI * 2);
      ctx.fill();

      // Vent chimney
      ctx.fillStyle = "#0a1c28";
      ctx.beginPath();
      ctx.moveTo(vx - vent.width * 0.5, vy);
      ctx.lineTo(vx - vent.width * 0.22, vy - vent.height);
      ctx.lineTo(vx + vent.width * 0.22, vy - vent.height);
      ctx.lineTo(vx + vent.width * 0.5, vy);
      ctx.closePath();
      ctx.fill();

      // Glowing rim
      ctx.fillStyle = `rgba(255, 140, 60, ${0.75 * pulse})`;
      ctx.fillRect(vx - vent.width * 0.2, vy - vent.height - 2, vent.width * 0.4, 4);
    }
    ctx.restore();
  }

  renderMachinery(ctx, width, height) {
    ctx.save();
    for (const p of this.pylons) {
      // Support strut
      ctx.strokeStyle = "#16384d";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(p.x - p.side * 50, p.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      // Sensor housing
      ctx.fillStyle = "#0e2a3b";
      ctx.strokeStyle = p.active ? "#38bdf8" : "#f59e0b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(p.x - 14, p.y - 22, 28, 44, 6);
      ctx.fill();
      ctx.stroke();

      // Pulsing interferometer beacon
      const beaconAlpha = p.active ? 0.5 + 0.5 * Math.sin(this.elapsedTime * 3 + p.x) : 0.35;
      ctx.fillStyle = p.active
        ? `rgba(56, 189, 248, ${beaconAlpha})`
        : `rgba(245, 158, 11, ${beaconAlpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 8, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Proximity interaction prompt
      if (this.state === "playing" && Math.hypot(this.player.x - p.x, this.player.y - p.y) <= 95) {
        ctx.fillStyle = "rgba(224, 242, 254, 0.9)";
        ctx.font = "11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(p.active ? "[F] Deactivate" : "[F] Activate", p.x, p.y - 30);
      }
    }
    ctx.restore();
  }

  renderDecorations(ctx, width, height) {
    ctx.save();
    for (const f of this.flora) {
      const fx = width * f.xRatio;
      const fy = height - 24;
      const sway = Math.sin(this.elapsedTime * 1.6 + f.phase) * 10;

      ctx.strokeStyle = `hsla(${f.hue}, 70%, 45%, 0.55)`;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(fx + sway * 0.5, fy - f.height * 0.5, fx + sway, fy - f.height);
      ctx.stroke();

      ctx.fillStyle = `hsla(${f.hue}, 90%, 70%, 0.8)`;
      ctx.beginPath();
      ctx.arc(fx + sway, fy - f.height, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  renderBubbles(ctx, width) {
    ctx.save();
    for (const b of this.bubbles) {
      const vent = this.vents[b.ventIndex];
      const bx = width * vent.xRatio + b.offsetX + Math.sin(this.elapsedTime * 2 + b.y * 0.03) * 4;
      ctx.strokeStyle = `rgba(186, 230, 253, ${b.alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bx, b.y, b.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const game = new GameEngine("gameCanvas");
  game.init();
});
