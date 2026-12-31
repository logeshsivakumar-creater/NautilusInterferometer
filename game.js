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
    this.particleCount = 60;

    this.overlays = {
      menu: document.getElementById("mainMenu"),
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
    this.initParticles();
    this.setState("menu");
    this.start();
  }

  bindUI() {
    document.getElementById("playBtn").addEventListener("click", () => {
      this.setState("playing");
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
      if (e.key === "Escape" && (this.state === "playing" || this.state === "instructions")) {
        this.setState("menu");
      }
    });
  }

  setState(newState) {
    this.state = newState;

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
  }

  render() {
    const { ctx, width, height } = this;

    // Deep underwater gradient
    const bgGradient = ctx.createLinearGradient(0, 0, 0, height);
    bgGradient.addColorStop(0, "#062c43");
    bgGradient.addColorStop(0.5, "#031926");
    bgGradient.addColorStop(1, "#010910");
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
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const game = new GameEngine("gameCanvas");
  game.init();
});
