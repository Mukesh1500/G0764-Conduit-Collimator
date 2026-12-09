(() => {
  "use strict";

  const CANVAS_W = 1160;
  const CANVAS_H = 640;
  const BORDER = 24;
  const STORAGE_KEY = "g0764_conduit_collimator_progress_v1";

  // =========================================================================
  // Audio Engine (Procedural Web Audio SFX with On/Off Toggle)
  // =========================================================================
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.lastTick = 0;
    }

    ensure() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
    }

    tone(freq, endFreq, type, dur, vol) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    beamActivate(on) {
      if (on) this.tone(260, 620, "triangle", 0.16, 0.11);
      else this.tone(420, 180, "sine", 0.12, 0.08);
    }

    alignmentSuccess() {
      this.tone(523.25, 659.25, "triangle", 0.14, 0.12);
      setTimeout(() => this.tone(783.99, 1046.5, "triangle", 0.2, 0.12), 80);
    }

    alignmentTick(p) {
      const now = performance.now();
      if (now - this.lastTick < 160) return;
      this.lastTick = now;
      this.tone(400 + p * 420, 440 + p * 420, "sine", 0.06, 0.04);
    }

    electricalSurge() {
      this.tone(140, 95, "sawtooth", 0.14, 0.05);
    }

    tokenCollect() {
      this.tone(660, 990, "sine", 0.14, 0.11);
    }

    damage() {
      this.tone(180, 55, "sawtooth", 0.28, 0.16);
      this.tone(860, 140, "square", 0.16, 0.08);
    }

    levelComplete() {
      [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
        setTimeout(() => this.tone(n, n, "triangle", 0.24, 0.13), i * 95);
      });
    }

    victoryFanfare() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((n, i) => {
        setTimeout(() => this.tone(n, n, "triangle", 0.3, 0.14), i * 100);
      });
    }

    gameOver() {
      this.tone(290, 100, "sawtooth", 0.36, 0.14);
      setTimeout(() => this.tone(190, 65, "sawtooth", 0.44, 0.14), 150);
    }
  }

  // =========================================================================
  // Math & Collision Utilities
  // =========================================================================
  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function circleRectCollide(c, r) {
    const cx = clamp(c.x, r.x, r.x + r.w);
    const cy = clamp(c.y, r.y, r.y + r.h);
    const dx = c.x - cx;
    const dy = c.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 < c.radius * c.radius) {
      const d = Math.sqrt(d2) || 0.001;
      const overlap = c.radius - d;
      const nx = dx / d;
      const ny = dy / d;
      c.x += nx * overlap;
      c.y += ny * overlap;
      if (c.vx !== undefined && c.vy !== undefined) {
        const vn = c.vx * nx + c.vy * ny;
        if (vn < 0) {
          c.vx -= nx * vn * 1.15;
          c.vy -= ny * vn * 1.15;
        }
      }
      return true;
    }
    return false;
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    if (l2 === 0) return { dist: Math.hypot(px - x1, py - y1), cx: x1, cy: y1 };
    const t = clamp(((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2, 0, 1);
    const cx = x1 + t * (x2 - x1);
    const cy = y1 + t * (y2 - y1);
    return { dist: Math.hypot(px - cx, py - cy), cx, cy };
  }

  function rayRectIntersect(ox, oy, dx, dy, rect) {
    const idx = dx === 0 ? 1e9 : 1 / dx;
    const idy = dy === 0 ? 1e9 : 1 / dy;
    const t1 = (rect.x - ox) * idx;
    const t2 = (rect.x + rect.w - ox) * idx;
    const t3 = (rect.y - oy) * idy;
    const t4 = (rect.y + rect.h - oy) * idy;
    const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
    const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
    if (tmax < 0 || tmin > tmax) return null;
    const t = tmin >= 0 ? tmin : tmax;
    return t >= 0 ? t : null;
  }

  function raySegmentIntersect(ox, oy, dx, dy, x1, y1, x2, y2) {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-6) return null;
    const qpx = x1 - ox;
    const qpy = y1 - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    const u = (qpx * dy - qpy * dx) / denom;
    if (t >= 0 && u >= 0 && u <= 1) return t;
    return null;
  }

  function rayCircleIntersect(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * c;
    if (disc < 0) return null;
    const s = Math.sqrt(disc);
    const t1 = (-b - s) * 0.5;
    if (t1 >= 0) return t1;
    const t2 = (-b + s) * 0.5;
    return t2 >= 0 ? t2 : null;
  }

  // =========================================================================
  // Core Game Entity Classes
  // =========================================================================
  class Obstacle {
    constructor(cfg) {
      this.baseX = cfg.x;
      this.baseY = cfg.y;
      this.x = cfg.x;
      this.y = cfg.y;
      this.w = cfg.w;
      this.h = cfg.h;
      this.kind = cfg.kind || "wall"; // 'wall' | 'conduit' | 'moving' | 'slit'
      this.moveAxis = cfg.moveAxis || null;
      this.moveRange = cfg.moveRange || 0;
      this.moveSpeed = cfg.moveSpeed || 0;
      this.phase = cfg.phase || 0;
      this.orientation = cfg.orientation || "vertical";
    }

    update(elapsed) {
      if (this.moveAxis && this.moveRange) {
        const offset = (Math.sin(elapsed * this.moveSpeed + this.phase) * 0.5 + 0.5) * this.moveRange;
        if (this.moveAxis === "x") this.x = this.baseX + offset;
        if (this.moveAxis === "y") this.y = this.baseY + offset;
      }
    }

    draw(ctx) {
      if (this.kind === "slit") {
        // Glowing plasma-conduit collimator gate gap (blocks vehicle chassis, admits parallel rays)
        ctx.save();
        ctx.fillStyle = "rgba(14, 165, 233, 0.14)";
        ctx.fillRect(this.x, this.y, this.w, this.h);
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 2;
        if (this.orientation === "vertical") {
          ctx.beginPath();
          ctx.moveTo(this.x, this.y);
          ctx.lineTo(this.x + this.w, this.y);
          ctx.moveTo(this.x, this.y + this.h);
          ctx.lineTo(this.x + this.w, this.y + this.h);
          ctx.stroke();
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(this.x + this.w * 0.5, this.y);
          ctx.lineTo(this.x + this.w * 0.5, this.y + this.h);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(this.x, this.y);
          ctx.lineTo(this.x, this.y + this.h);
          ctx.moveTo(this.x + this.w, this.y);
          ctx.lineTo(this.x + this.w, this.y + this.h);
          ctx.stroke();
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(this.x, this.y + this.h * 0.5);
          ctx.lineTo(this.x + this.w, this.y + this.h * 0.5);
          ctx.stroke();
        }
        ctx.restore();
        return;
      }

      if (this.kind === "moving") {
        ctx.save();
        ctx.fillStyle = "#1e1b4b";
        ctx.fillRect(this.x, this.y, this.w, this.h);
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2;
        ctx.strokeRect(this.x + 1, this.y + 1, this.w - 2, this.h - 2);
        // Hazard stripes on moving obstacle
        ctx.fillStyle = "rgba(250, 204, 21, 0.25)";
        ctx.fillRect(this.x + 4, this.y + 4, Math.max(2, this.w - 8), Math.max(2, this.h - 8));
        ctx.restore();
        return;
      }

      // Standard substation wall / conduit pipe casing
      ctx.fillStyle = this.kind === "conduit" ? "#0f2038" : "#111b2e";
      ctx.fillRect(this.x, this.y, this.w, this.h);
      ctx.strokeStyle = this.kind === "conduit" ? "#0ea5e9" : "#283e63";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(this.x + 0.5, this.y + 0.5, this.w - 1, this.h - 1);
    }
  }

  class Collimator {
    constructor(cfg, index) {
      this.index = index;
      this.x = cfg.x;
      this.y = cfg.y;
      this.minX = cfg.minX ?? BORDER + 20;
      this.maxX = cfg.maxX ?? CANVAS_W - BORDER - 20;
      this.minY = cfg.minY ?? BORDER + 20;
      this.maxY = cfg.maxY ?? CANVAS_H - BORDER - 20;
      this.angle = cfg.angle ?? 0;
      this.focus = cfg.focus ?? 0.65; // 0 = wide spread, 1 = tight parallel rays
      this.isPlayerMounted = Boolean(cfg.playerMounted);
      this.radius = 18;
      this.vx = 0;
      this.vy = 0;
    }

    get spreadRadians() {
      return (1 - this.focus) * 0.26; // 15deg wide down to 0deg parallel
    }

    get raySpacing() {
      return 13 - this.focus * 5.5; // narrows visibly as focus -> 1
    }

    draw(ctx, isSelected, beamActive, beamAligned) {
      ctx.save();
      ctx.translate(this.x, this.y);

      // Selection ring (for multi-beam clarity & mouse target)
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.strokeStyle = beamAligned ? "rgba(52, 211, 153, 0.85)" : "rgba(34, 211, 238, 0.75)";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Base mount (for secondary relay collimators)
      if (!this.isPlayerMounted) {
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fillStyle = "#0b1526";
        ctx.fill();
        ctx.strokeStyle = isSelected ? "#22d3ee" : "#475569";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Rotating collimator assembly & narrowing jaws
      ctx.rotate(this.angle);
      const jawGap = 9 - this.focus * 4.8;

      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fillStyle = beamAligned ? "#10b981" : beamActive ? "#22d3ee" : "#0284c7";
      ctx.fill();

      ctx.fillStyle = "#94a3b8";
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1.2;
      ctx.fillRect(5, -jawGap - 4, 18, 4);
      ctx.strokeRect(5, -jawGap - 4, 18, 4);
      ctx.fillRect(5, jawGap, 18, 4);
      ctx.strokeRect(5, jawGap, 18, 4);

      if (beamActive) {
        ctx.fillStyle = beamAligned ? "#34d399" : "#67e8f9";
        ctx.fillRect(20, -4, 4, 8);
      }
      ctx.restore();

      // Label badge for multi-beam identification
      ctx.save();
      ctx.font = "bold 10px Consolas, monospace";
      ctx.fillStyle = isSelected ? "#22d3ee" : "#94a3b8";
      ctx.textAlign = "center";
      ctx.fillText(`C${this.index + 1}`, this.x, this.y - 26);
      ctx.restore();
    }
  }

  class Player {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.radius = 18;
      this.chassisAngle = 0;
      this.health = 100;
      this.maxHealth = 100;
      this.invulnTimer = 0;
    }

    update(dt, input, obstacles, abyssZones, windSystem, collimator) {
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

      let mx = 0;
      let my = 0;
      if (input.keys["ArrowLeft"]) mx -= 1;
      if (input.keys["ArrowRight"]) mx += 1;
      if (input.keys["ArrowUp"]) my -= 1;
      if (input.keys["ArrowDown"]) my += 1;

      if (mx !== 0 || my !== 0) {
        const len = Math.hypot(mx, my);
        mx /= len;
        my /= len;
        this.vx += mx * 1380 * dt;
        this.vy += my * 1380 * dt;
        const targetAng = Math.atan2(my, mx);
        const diff = normalizeAngle(targetAng - this.chassisAngle);
        this.chassisAngle += diff * Math.min(1, dt * 11);
      }

      // Subtle wind push on vehicle during strong gusts
      if (windSystem.active) {
        this.vx += windSystem.dx * windSystem.intensity * 0.16 * dt;
        this.vy += windSystem.dy * windSystem.intensity * 0.16 * dt;
      }

      const damp = Math.exp(-6.5 * dt);
      this.vx *= damp;
      this.vy *= damp;
      const spd = Math.hypot(this.vx, this.vy);
      if (spd > 245) {
        this.vx = (this.vx / spd) * 245;
        this.vy = (this.vy / spd) * 245;
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      for (const ob of obstacles) {
        circleRectCollide(this, ob);
      }
      for (const az of abyssZones) {
        circleRectCollide(this, az);
      }

      this.x = clamp(this.x, BORDER + this.radius, CANVAS_W - BORDER - this.radius);
      this.y = clamp(this.y, BORDER + this.radius, CANVAS_H - BORDER - this.radius);

      if (collimator && collimator.isPlayerMounted) {
        collimator.x = this.x;
        collimator.y = this.y;
      }
    }

    takeDamage(amount) {
      if (this.invulnTimer > 0) return false;
      this.health = Math.max(0, this.health - amount);
      this.invulnTimer = 1.1;
      return true;
    }

    draw(ctx) {
      ctx.save();
      ctx.translate(this.x, this.y);
      if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 16) % 2 === 0) {
        ctx.globalAlpha = 0.45;
      }
      ctx.rotate(this.chassisAngle);
      // Narrow-driven vehicle treads
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-16, -15, 32, 6);
      ctx.fillRect(-16, 9, 32, 6);
      // Armored chassis
      ctx.fillStyle = "#091324";
      ctx.strokeStyle = "#0ea5e9";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-15, -10, 30, 20, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  class TargetAperture {
    constructor(cfg) {
      this.baseX = cfg.x;
      this.baseY = cfg.y;
      this.x = cfg.x;
      this.y = cfg.y;
      this.dirAngle = cfg.dirAngle ?? Math.PI;
      this.radius = cfg.radius ?? 25;
      this.toleranceDot = cfg.toleranceDot ?? -0.5; // stricter when closer to -1
      this.minFocus = cfg.minFocus ?? 0.84;
      this.moveAxis = cfg.moveAxis || null;
      this.moveRange = cfg.moveRange || 0;
      this.moveSpeed = cfg.moveSpeed || 0;
      this.phase = cfg.phase || 0;
      this.charge = 0;
      this.activated = false;
      this.receiving = false;
      this.holdGrace = 0;
    }

    update(elapsed, dt) {
      if (this.moveAxis && this.moveRange) {
        const offset = Math.sin(elapsed * this.moveSpeed + this.phase) * this.moveRange;
        if (this.moveAxis === "x") this.x = this.baseX + offset;
        if (this.moveAxis === "y") this.y = this.baseY + offset;
      }

      if (this.receiving) {
        this.charge = Math.min(1, this.charge + dt * 0.72);
        this.holdGrace = 1.4;
        if (this.charge >= 1) {
          this.activated = true;
        }
      } else {
        if (this.holdGrace > 0) {
          this.holdGrace = Math.max(0, this.holdGrace - dt);
        } else {
          this.charge = Math.max(0, this.charge - dt * 0.25);
          if (this.charge < 1) this.activated = false;
        }
      }
    }

    draw(ctx, elapsed) {
      ctx.save();
      ctx.translate(this.x, this.y);

      // Outer housing
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 5, 0, Math.PI * 2);
      ctx.fillStyle = this.activated ? "rgba(16, 185, 129, 0.25)" : "rgba(10, 18, 34, 0.92)";
      ctx.fill();
      ctx.strokeStyle = this.activated ? "#10b981" : this.receiving ? "#34d399" : "#475569";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Activation ring progress
      if (this.charge > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, this.radius + 9, -Math.PI / 2, -Math.PI / 2 + this.charge * Math.PI * 2);
        ctx.strokeStyle = this.activated ? "#34d399" : "#22d3ee";
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      // Directional intake arc
      ctx.rotate(this.dirAngle);
      ctx.beginPath();
      ctx.arc(0, 0, this.radius - 3, -0.85, 0.85);
      ctx.strokeStyle = this.activated ? "#34d399" : "#facc15";
      ctx.lineWidth = 4;
      ctx.stroke();

      // Core iris pulse
      const pulse = this.activated ? 9 + Math.sin(elapsed * 8) * 1.8 : 6;
      ctx.beginPath();
      ctx.arc(0, 0, pulse, 0, Math.PI * 2);
      ctx.fillStyle = this.activated ? "#34d399" : this.receiving ? "#22d3ee" : "#0ea5e9";
      ctx.fill();
      ctx.restore();
    }
  }

  class PlasmaBeam {
    constructor(collimator) {
      this.collimator = collimator;
      this.rays = [];
      this.aligned = false;
    }

    cast(active, obstacles, surges, apertures, particles) {
      this.rays = [];
      this.aligned = false;
      if (!active) return new Map();

      const c = this.collimator;
      const dx = Math.cos(c.angle);
      const dy = Math.sin(c.angle);
      const px = -dy;
      const py = dx;
      const muzzle = 22;

      const hitMap = new Map();
      const offsets = [-1, 0, 1];

      for (const i of offsets) {
        const ox = c.x + dx * muzzle + px * (i * c.raySpacing);
        const oy = c.y + dy * muzzle + py * (i * c.raySpacing);
        const ang = c.angle + i * c.spreadRadians;
        const rdx = Math.cos(ang);
        const rdy = Math.sin(ang);

        let bestT = 1400;
        let hitType = "none";
        let hitTarget = null;

        for (const ob of obstacles) {
          if (ob.kind === "slit") continue; // Parallel rays pass through optical slit gap
          const t = rayRectIntersect(ox, oy, rdx, rdy, ob);
          if (t !== null && t < bestT) {
            bestT = t;
            hitType = "obstacle";
          }
        }

        for (const s of surges) {
          if (s.status !== "active") continue;
          const t = raySegmentIntersect(ox, oy, rdx, rdy, s.ax1, s.ay1, s.ax2, s.ay2);
          if (t !== null && t < bestT) {
            bestT = t;
            hitType = "surge";
          }
        }

        for (const ap of apertures) {
          const t = rayCircleIntersect(ox, oy, rdx, rdy, ap.x, ap.y, ap.radius);
          if (t !== null && t < bestT) {
            bestT = t;
            hitType = "aperture";
            hitTarget = ap;
          }
        }

        const ex = ox + rdx * bestT;
        const ey = oy + rdy * bestT;
        let rayAligned = false;

        if (hitType === "aperture" && hitTarget) {
          const fx = Math.cos(hitTarget.dirAngle);
          const fy = Math.sin(hitTarget.dirAngle);
          const dot = rdx * fx + rdy * fy;
          if (dot <= hitTarget.toleranceDot && c.focus >= hitTarget.minFocus) {
            rayAligned = true;
            hitMap.set(hitTarget, (hitMap.get(hitTarget) || 0) + 1);
          }
        } else if (hitType === "surge" && Math.random() < 0.35) {
          particles.push({
            x: ex, y: ey,
            vx: (Math.random() - 0.5) * 140, vy: (Math.random() - 0.5) * 140,
            life: 0.22, maxLife: 0.22, color: "#ef4444", size: 2.2
          });
        } else if (hitType === "obstacle" && Math.random() < 0.18) {
          particles.push({
            x: ex, y: ey,
            vx: (Math.random() - 0.5) * 80, vy: (Math.random() - 0.5) * 80,
            life: 0.18, maxLife: 0.18, color: "#22d3ee", size: 1.8
          });
        }

        if (rayAligned) this.aligned = true;
        this.rays.push({ ox, oy, ex, ey, rayAligned });
      }

      return hitMap;
    }

    draw(ctx, elapsed) {
      const parallel = this.collimator.focus >= 0.84;
      for (const r of this.rays) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(r.ox, r.oy);
        ctx.lineTo(r.ex, r.ey);
        if (r.rayAligned) {
          ctx.strokeStyle = "rgba(16, 185, 129, 0.95)";
          ctx.shadowColor = "#34d399";
          ctx.shadowBlur = 14;
        } else if (parallel) {
          ctx.strokeStyle = "rgba(34, 211, 238, 0.92)";
          ctx.shadowColor = "#22d3ee";
          ctx.shadowBlur = 12;
        } else {
          ctx.strokeStyle = "rgba(14, 165, 233, 0.45)";
        }
        ctx.lineWidth = parallel ? 3.2 : 2.1;
        ctx.stroke();

        // Inner white-hot plasma core + animated traveling energy pulses
        if (parallel || r.rayAligned) {
          ctx.beginPath();
          ctx.moveTo(r.ox, r.oy);
          ctx.lineTo(r.ex, r.ey);
          ctx.strokeStyle = r.rayAligned ? "#d1fae5" : "#e0f2fe";
          ctx.lineWidth = 1.2;
          ctx.stroke();

          const len = Math.hypot(r.ex - r.ox, r.ey - r.oy);
          const ux = (r.ex - r.ox) / (len || 1);
          const uy = (r.ey - r.oy) / (len || 1);
          const spacing = 48;
          const offset = (elapsed * 320) % spacing;
          ctx.fillStyle = r.rayAligned ? "#6ee7b7" : "#a5f3fc";
          for (let d = offset; d < len; d += spacing) {
            ctx.beginPath();
            ctx.arc(r.ox + ux * d, r.oy + uy * d, 2.3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }
  }

  class ElectricalSurge {
    constructor(cfg) {
      this.x1 = cfg.x1;
      this.y1 = cfg.y1;
      this.x2 = cfg.x2;
      this.y2 = cfg.y2;
      this.ax1 = cfg.x1;
      this.ay1 = cfg.y1;
      this.ax2 = cfg.x2;
      this.ay2 = cfg.y2;
      this.cycleSec = cfg.cycleSec ?? 4.0;
      this.activeSec = cfg.activeSec ?? 1.5;
      this.phaseOffset = cfg.phaseOffset ?? 0;
      this.moveAxis = cfg.moveAxis || null;
      this.moveRange = cfg.moveRange || 0;
      this.moveSpeed = cfg.moveSpeed || 0;
      this.status = "dormant";
    }

    update(elapsed, sound) {
      let ox = 0;
      let oy = 0;
      if (this.moveAxis && this.moveRange) {
        const w = Math.sin(elapsed * this.moveSpeed + this.phaseOffset) * 0.5 + 0.5;
        if (this.moveAxis === "x") ox = w * this.moveRange;
        if (this.moveAxis === "y") oy = w * this.moveRange;
      }
      this.ax1 = this.x1 + ox;
      this.ay1 = this.y1 + oy;
      this.ax2 = this.x2 + ox;
      this.ay2 = this.y2 + oy;

      const prev = this.status;
      const phase = (elapsed + this.phaseOffset) % this.cycleSec;
      if (phase < this.activeSec) {
        this.status = "active";
      } else if (phase >= this.cycleSec - 0.9) {
        this.status = "warn";
      } else {
        this.status = "dormant";
      }

      if (prev !== "active" && this.status === "active") {
        sound.electricalSurge();
      }
    }

    draw(ctx) {
      for (const [px, py] of [[this.ax1, this.ay1], [this.ax2, this.ay2]]) {
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fillStyle = this.status === "active" ? "#ef4444" : this.status === "warn" ? "#facc15" : "#334155";
        ctx.fill();
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      if (this.status === "dormant") {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(this.ax1, this.ay1);
        ctx.lineTo(this.ax2, this.ay2);
        ctx.stroke();
      } else if (this.status === "warn") {
        ctx.save();
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(this.ax1, this.ay1);
        ctx.lineTo(this.ax2, this.ay2);
        ctx.stroke();
        ctx.restore();
      } else if (this.status === "active") {
        ctx.save();
        const steps = 11;
        ctx.beginPath();
        ctx.moveTo(this.ax1, this.ay1);
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          const bx = this.ax1 + (this.ax2 - this.ax1) * t + (Math.random() - 0.5) * 14;
          const by = this.ay1 + (this.ay2 - this.ay1) * t + (Math.random() - 0.5) * 14;
          ctx.lineTo(bx, by);
        }
        ctx.lineTo(this.ax2, this.ay2);
        ctx.strokeStyle = "#ef4444";
        ctx.shadowColor = "#ef4444";
        ctx.shadowBlur = 16;
        ctx.lineWidth = 4.2;
        ctx.stroke();
        ctx.strokeStyle = "#fecaca";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  class WindSystem {
    constructor(cfg) {
      this.enabled = Boolean(cfg && cfg.enabled);
      this.directions = (cfg && cfg.directions) || [{ dx: 0, dy: 1, label: "SOUTH ↓" }];
      this.dirIndex = 0;
      this.calmSec = cfg?.calmSec ?? 5.0;
      this.warnSec = cfg?.warnSec ?? 2.0;
      this.gustSec = cfg?.gustSec ?? 2.5;
      this.intensity = cfg?.intensity ?? 100;
      this.unpredictable = Boolean(cfg?.unpredictable);
      this.phase = "calm";
      this.timer = this.calmSec;
      this.streaks = [];
    }

    get dx() { return this.directions[this.dirIndex].dx; }
    get dy() { return this.directions[this.dirIndex].dy; }
    get label() { return this.directions[this.dirIndex].label; }
    get active() { return this.enabled && this.phase === "gust"; }

    update(dt) {
      if (!this.enabled) return;

      this.timer -= dt;
      if (this.phase === "calm" && this.timer <= 0) {
        this.phase = "warn";
        this.timer = this.warnSec;
      } else if (this.phase === "warn" && this.timer <= 0) {
        this.phase = "gust";
        this.timer = this.gustSec;
      } else if (this.phase === "gust" && this.timer <= 0) {
        this.phase = "calm";
        this.timer = this.unpredictable
          ? Math.max(2.0, this.calmSec * (0.65 + Math.random() * 0.7))
          : this.calmSec;
        this.dirIndex = (this.dirIndex + 1) % this.directions.length;
      }

      if (this.phase === "gust" && Math.random() < 0.5) {
        this.streaks.push({
          x: this.dx > 0 ? 0 : this.dx < 0 ? CANVAS_W : Math.random() * CANVAS_W,
          y: this.dy > 0 ? 0 : this.dy < 0 ? CANVAS_H : Math.random() * CANVAS_H,
          vx: this.dx * 760 + (Math.random() - 0.5) * 40,
          vy: this.dy * 760 + (Math.random() - 0.5) * 40,
          len: 36 + Math.random() * 44,
          life: 1.6
        });
      }

      for (let i = this.streaks.length - 1; i >= 0; i--) {
        const s = this.streaks[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        if (s.life <= 0 || s.x < -120 || s.x > CANVAS_W + 120 || s.y < -120 || s.y > CANVAS_H + 120) {
          this.streaks.splice(i, 1);
        }
      }
    }

    draw(ctx) {
      if (!this.enabled) return;
      for (const s of this.streaks) {
        const spd = Math.hypot(s.vx, s.vy) || 1;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - (s.vx / spd) * s.len, s.y - (s.vy / spd) * s.len);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  class EnergyToken {
    constructor(cfg) {
      this.x = cfg.x;
      this.y = cfg.y;
      this.vx = 0;
      this.vy = 0;
      this.radius = 12;
      this.lightweight = cfg.lightweight !== false;
      this.critical = Boolean(cfg.critical);
      this.collected = false;
      this.fallen = false;
      this.fallingAnim = 0;
    }

    update(dt, windSystem, obstacles, abyssZones, player) {
      if (this.collected) return "collected";
      if (this.fallen) {
        this.fallingAnim += dt;
        return "fallen";
      }

      if (this.lightweight && windSystem.active) {
        this.vx += windSystem.dx * windSystem.intensity * dt;
        this.vy += windSystem.dy * windSystem.intensity * dt;
      }

      const damp = Math.exp(-3.6 * dt);
      this.vx *= damp;
      this.vy *= damp;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      for (const ob of obstacles) {
        circleRectCollide(this, ob);
      }

      // Check player collection / rescue
      const dist = Math.hypot(this.x - player.x, this.y - player.y);
      if (dist <= this.radius + player.radius + 4) {
        this.collected = true;
        return "just_collected";
      }

      // Check unguarded ledge fall
      for (const az of abyssZones) {
        if (this.x >= az.x && this.x <= az.x + az.w && this.y >= az.y && this.y <= az.y + az.h) {
          this.fallen = true;
          return "just_fallen";
        }
      }

      return "ok";
    }

    draw(ctx, elapsed) {
      if (this.collected) return;
      ctx.save();
      const bob = Math.sin(elapsed * 4 + this.x * 0.05) * 2.5;
      ctx.translate(this.x, this.y + bob);

      if (this.fallen) {
        const scale = Math.max(0, 1 - this.fallingAnim * 2);
        ctx.scale(scale, scale);
        ctx.globalAlpha = scale;
      }

      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 3, 0, Math.PI * 2);
      ctx.strokeStyle = this.critical ? "rgba(250, 204, 21, 0.8)" : "rgba(34, 211, 238, 0.65)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, this.radius - 1, 0, Math.PI * 2);
      ctx.fillStyle = this.critical ? "#facc15" : "#22d3ee";
      ctx.fill();

      ctx.fillStyle = "#030712";
      ctx.font = "bold 10px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.critical ? "!" : "E", 0, 0.5);
      ctx.restore();
    }
  }

  // =========================================================================
  // LevelManager (All 10 Distinct Progressive Levels + LocalStorage Unlocks)
  // =========================================================================
  class LevelManager {
    constructor() {
      this.levels = [
        // LEVEL 1 – Basic Beam Alignment
        {
          id: 1,
          title: "Basic Beam Alignment",
          desc: "Stationary conduit & single target aperture. Use Arrows to position, A/D to rotate, W to focus rays parallel, and SPACE to fire.",
          playerSpawn: { x: 150, y: 320 },
          collimators: [{ playerMounted: true, angle: 0, focus: 0.6 }],
          obstacles: [
            { x: 560, y: 24, w: 32, h: 272, kind: "conduit" },
            { x: 560, y: 344, w: 32, h: 272, kind: "conduit" },
            { x: 560, y: 296, w: 32, h: 48, kind: "slit", orientation: "vertical" }
          ],
          abyssZones: [],
          apertures: [{ x: 1050, y: 320, dirAngle: Math.PI, radius: 27 }],
          surges: [],
          wind: { enabled: false },
          tokens: [
            { x: 340, y: 210, critical: false, lightweight: false },
            { x: 340, y: 430, critical: false, lightweight: false }
          ],
          timeLimit: 0
        },

        // LEVEL 2 – Introduction to Voltage Surges
        {
          id: 2,
          title: "Introduction to Voltage Surges",
          desc: "Time your beam & movement around periodic red Electrical Surges to activate the Target Aperture.",
          playerSpawn: { x: 140, y: 320 },
          collimators: [{ playerMounted: true, angle: 0, focus: 0.6 }],
          obstacles: [
            { x: 600, y: 24, w: 32, h: 176, kind: "conduit" },
            { x: 600, y: 244, w: 32, h: 372, kind: "conduit" },
            { x: 600, y: 200, w: 32, h: 44, kind: "slit", orientation: "vertical" }
          ],
          abyssZones: [],
          apertures: [{ x: 1050, y: 222, dirAngle: Math.PI, radius: 26 }],
          surges: [
            { x1: 380, y1: 110, x2: 380, y2: 530, cycleSec: 4.2, activeSec: 1.5, phaseOffset: 0 },
            { x1: 820, y1: 90, x2: 820, y2: 430, cycleSec: 4.2, activeSec: 1.6, phaseOffset: 2.0 }
          ],
          wind: { enabled: false },
          tokens: [
            { x: 480, y: 222, critical: false, lightweight: false },
            { x: 260, y: 480, critical: false, lightweight: false }
          ],
          timeLimit: 0
        },

        // LEVEL 3 – Wind Gust Challenge
        {
          id: 3,
          title: "Wind Gust Challenge",
          desc: "Periodic SOUTH wind gusts push lightweight (!) tokens toward the unguarded ledge! Collect them before they fall.",
          playerSpawn: { x: 150, y: 250 },
          collimators: [{ playerMounted: true, angle: 0, focus: 0.65 }],
          obstacles: [
            { x: 620, y: 24, w: 30, h: 156, kind: "conduit" },
            { x: 620, y: 222, w: 30, h: 196, kind: "conduit" },
            { x: 620, y: 180, w: 30, h: 42, kind: "slit", orientation: "vertical" }
          ],
          abyssZones: [
            { x: 240, y: 536, w: 680, h: 80, label: "UNGUARDED SOUTH LEDGE" }
          ],
          apertures: [{ x: 1050, y: 201, dirAngle: Math.PI, radius: 25 }],
          surges: [
            { x1: 820, y1: 70, x2: 820, y2: 370, cycleSec: 4.5, activeSec: 1.5, phaseOffset: 0.8 }
          ],
          wind: {
            enabled: true,
            directions: [{ dx: 0, dy: 1, label: "SOUTH ↓" }],
            calmSec: 5.2, warnSec: 2.0, gustSec: 2.3, intensity: 95
          },
          tokens: [
            { x: 350, y: 430, critical: true, lightweight: true },
            { x: 560, y: 430, critical: true, lightweight: true },
            { x: 770, y: 430, critical: true, lightweight: true }
          ],
          timeLimit: 0
        },

        // LEVEL 4 – Multiple Conduits
        {
          id: 4,
          title: "Multiple Conduits",
          desc: "Thread parallel rays through TWO sequential plasma-conduit sections while guarding the west ledge.",
          playerSpawn: { x: 250, y: 320 },
          collimators: [{ playerMounted: true, angle: 0, focus: 0.65 }],
          obstacles: [
            { x: 460, y: 24, w: 28, h: 274, kind: "conduit" },
            { x: 460, y: 340, w: 28, h: 276, kind: "conduit" },
            { x: 460, y: 298, w: 28, h: 42, kind: "slit", orientation: "vertical" },
            { x: 760, y: 24, w: 28, h: 274, kind: "conduit" },
            { x: 760, y: 340, w: 28, h: 276, kind: "conduit" },
            { x: 760, y: 298, w: 28, h: 42, kind: "slit", orientation: "vertical" }
          ],
          abyssZones: [
            { x: 24, y: 110, w: 86, h: 420, label: "WEST LEDGE" }
          ],
          apertures: [{ x: 1055, y: 319, dirAngle: Math.PI, radius: 25 }],
          surges: [
            { x1: 360, y1: 110, x2: 360, y2: 530, cycleSec: 4.0, activeSec: 1.4, phaseOffset: 0 },
            { x1: 615, y1: 150, x2: 615, y2: 340, cycleSec: 3.4, activeSec: 1.6, phaseOffset: 1.4, moveAxis: "y", moveRange: 140, moveSpeed: 1.4 }
          ],
          wind: {
            enabled: true,
            directions: [{ dx: -1, dy: 0, label: "WEST ←" }],
            calmSec: 4.8, warnSec: 1.9, gustSec: 2.3, intensity: 102
          },
          tokens: [
            { x: 190, y: 185, critical: true, lightweight: true },
            { x: 190, y: 455, critical: true, lightweight: true },
            { x: 320, y: 540, critical: false, lightweight: false }
          ],
          timeLimit: 0
        },

        // LEVEL 5 – Moving Target Apertures
        {
          id: 5,
          title: "Moving Target Apertures",
          desc: "Track the oscillating Target Aperture while stronger NORTH gusts push tokens toward the north ledge.",
          playerSpawn: { x: 150, y: 340 },
          collimators: [{ playerMounted: true, angle: 0, focus: 0.7 }],
          obstacles: [
            { x: 640, y: 24, w: 28, h: 120, kind: "conduit" },
            { x: 640, y: 500, w: 28, h: 116, kind: "conduit" }
          ],
          abyssZones: [
            { x: 230, y: 24, w: 600, h: 74, label: "NORTH DROP-OFF" }
          ],
          apertures: [
            { x: 1055, y: 320, dirAngle: Math.PI, radius: 25, moveAxis: "y", moveRange: 145, moveSpeed: 1.15 }
          ],
          surges: [
            { x1: 420, y1: 140, x2: 420, y2: 520, cycleSec: 3.8, activeSec: 1.4, phaseOffset: 0.5 },
            { x1: 840, y1: 120, x2: 840, y2: 520, cycleSec: 3.8, activeSec: 1.4, phaseOffset: 2.2 }
          ],
          wind: {
            enabled: true,
            directions: [{ dx: 0, dy: -1, label: "NORTH ↑" }],
            calmSec: 4.4, warnSec: 1.8, gustSec: 2.4, intensity: 115
          },
          tokens: [
            { x: 320, y: 165, critical: true, lightweight: true },
            { x: 540, y: 165, critical: true, lightweight: true },
            { x: 740, y: 165, critical: true, lightweight: true },
            { x: 500, y: 540, critical: false, lightweight: false }
          ],
          timeLimit: 0
        },

        // LEVEL 6 – Dual Beam Challenge
        {
          id: 6,
          title: "Dual Beam Challenge",
          desc: "Two separate Plasma Beams (C1 & C2)! Press 1/2 or Tab or click collimators to align BOTH into their Target Apertures.",
          playerSpawn: { x: 160, y: 180 },
          collimators: [
            { playerMounted: true, angle: 0, focus: 0.65 },
            { playerMounted: false, x: 200, y: 465, minX: 120, maxX: 460, minY: 360, maxY: 560, angle: -0.15, focus: 0.65 }
          ],
          obstacles: [
            { x: 640, y: 24, w: 28, h: 136, kind: "conduit" },
            { x: 640, y: 200, w: 28, h: 245, kind: "conduit" },
            { x: 640, y: 485, w: 28, h: 131, kind: "conduit" },
            { x: 640, y: 160, w: 28, h: 40, kind: "slit", orientation: "vertical" },
            { x: 640, y: 445, w: 28, h: 40, kind: "slit", orientation: "vertical" }
          ],
          abyssZones: [],
          apertures: [
            { x: 1055, y: 180, dirAngle: Math.PI, radius: 24 },
            { x: 1055, y: 465, dirAngle: Math.PI, radius: 24 }
          ],
          surges: [
            { x1: 430, y1: 70, x2: 430, y2: 300, cycleSec: 3.4, activeSec: 1.5, phaseOffset: 0 },
            { x1: 430, y1: 340, x2: 430, y2: 570, cycleSec: 3.4, activeSec: 1.5, phaseOffset: 1.7 },
            { x1: 860, y1: 100, x2: 860, y2: 540, cycleSec: 3.8, activeSec: 1.4, phaseOffset: 0.9 }
          ],
          wind: {
            enabled: true,
            directions: [{ dx: 0, dy: 1, label: "SOUTH ↓" }],
            calmSec: 4.5, warnSec: 1.8, gustSec: 2.2, intensity: 105
          },
          tokens: [
            { x: 330, y: 180, critical: false, lightweight: false },
            { x: 530, y: 310, critical: false, lightweight: false }
          ],
          timeLimit: 0
        },

        // LEVEL 7 – Advanced Relay Trenches
        {
          id: 7,
          title: "Advanced Relay Trenches",
          desc: "Dodge moving obstacles & unpredictable wind intervals while protecting tokens on dual ledges and aligning 2 beams.",
          playerSpawn: { x: 150, y: 220 },
          collimators: [
            { playerMounted: true, angle: 0, focus: 0.65 },
            { playerMounted: false, x: 220, y: 430, minX: 120, maxX: 460, minY: 340, maxY: 510, angle: 0.1, focus: 0.65 }
          ],
          obstacles: [
            { x: 670, y: 24, w: 28, h: 146, kind: "conduit" },
            { x: 670, y: 210, w: 28, h: 200, kind: "conduit" },
            { x: 670, y: 450, w: 28, h: 166, kind: "conduit" },
            { x: 670, y: 170, w: 28, h: 40, kind: "slit", orientation: "vertical" },
            { x: 670, y: 410, w: 28, h: 40, kind: "slit", orientation: "vertical" },
            // Moving obstacle shuttle
            { x: 430, y: 130, w: 34, h: 90, kind: "moving", moveAxis: "y", moveRange: 260, moveSpeed: 1.5, phase: 0 }
          ],
          abyssZones: [
            { x: 240, y: 24, w: 380, h: 66, label: "NORTH DROP" },
            { x: 240, y: 550, w: 380, h: 66, label: "SOUTH DROP" }
          ],
          apertures: [
            { x: 1055, y: 190, dirAngle: Math.PI, radius: 24 },
            { x: 1055, y: 430, dirAngle: Math.PI, radius: 24 }
          ],
          surges: [
            { x1: 830, y1: 100, x2: 830, y2: 300, cycleSec: 3.2, activeSec: 1.5, phaseOffset: 0 },
            { x1: 830, y1: 340, x2: 830, y2: 540, cycleSec: 3.2, activeSec: 1.5, phaseOffset: 1.6 }
          ],
          wind: {
            enabled: true,
            unpredictable: true,
            directions: [{ dx: 0, dy: -1, label: "NORTH ↑" }, { dx: 0, dy: 1, label: "SOUTH ↓" }],
            calmSec: 4.0, warnSec: 1.7, gustSec: 2.3, intensity: 118
          },
          tokens: [
            { x: 320, y: 145, critical: true, lightweight: true },
            { x: 540, y: 145, critical: true, lightweight: true },
            { x: 350, y: 495, critical: true, lightweight: true },
            { x: 540, y: 495, critical: true, lightweight: true }
          ],
          timeLimit: 0
        },

        // LEVEL 8 – High Voltage Challenge
        {
          id: 8,
          title: "High Voltage Challenge",
          desc: "Rapid voltage surges, moving target apertures, and narrow alignment tolerances! Focus beams tightly with W.",
          playerSpawn: { x: 150, y: 190 },
          collimators: [
            { playerMounted: true, angle: 0, focus: 0.6 },
            { playerMounted: false, x: 210, y: 445, minX: 120, maxX: 460, minY: 350, maxY: 530, angle: 0, focus: 0.6 }
          ],
          obstacles: [
            { x: 470, y: 270, w: 180, h: 28, kind: "conduit" },
            { x: 750, y: 120, w: 28, h: 120, kind: "moving", moveAxis: "y", moveRange: 250, moveSpeed: 1.6, phase: 1.2 }
          ],
          abyssZones: [
            { x: 210, y: 546, w: 500, h: 70, label: "SOUTH DROP" }
          ],
          apertures: [
            { x: 1055, y: 190, dirAngle: Math.PI, radius: 21, toleranceDot: -0.92, minFocus: 0.90, moveAxis: "y", moveRange: 75, moveSpeed: 1.3 },
            { x: 1055, y: 445, dirAngle: Math.PI, radius: 21, toleranceDot: -0.92, minFocus: 0.90, moveAxis: "y", moveRange: 75, moveSpeed: 1.3, phase: 2.0 }
          ],
          surges: [
            { x1: 350, y1: 60, x2: 350, y2: 260, cycleSec: 2.5, activeSec: 1.3, phaseOffset: 0 },
            { x1: 580, y1: 60, x2: 580, y2: 260, cycleSec: 2.5, activeSec: 1.3, phaseOffset: 1.2 },
            { x1: 580, y1: 310, x2: 580, y2: 520, cycleSec: 2.5, activeSec: 1.3, phaseOffset: 0.6 },
            { x1: 910, y1: 80, x2: 910, y2: 560, cycleSec: 2.8, activeSec: 1.25, phaseOffset: 1.5 }
          ],
          wind: {
            enabled: true,
            directions: [{ dx: 0, dy: 1, label: "SOUTH ↓" }],
            calmSec: 3.8, warnSec: 1.6, gustSec: 2.3, intensity: 122
          },
          tokens: [
            { x: 290, y: 480, critical: true, lightweight: true },
            { x: 470, y: 480, critical: true, lightweight: true },
            { x: 640, y: 480, critical: true, lightweight: true }
          ],
          timeLimit: 0
        },

        // LEVEL 9 – Extreme Collimator Challenge
        {
          id: 9,
          title: "Extreme Collimator Challenge",
          desc: "TIME LIMIT (95s)! Combine 2 beams, moving apertures, strong alternating gusts, moving obstacles & surge patterns.",
          playerSpawn: { x: 140, y: 200 },
          collimators: [
            { playerMounted: true, angle: 0, focus: 0.6 },
            { playerMounted: false, x: 220, y: 440, minX: 120, maxX: 460, minY: 340, maxY: 520, angle: 0, focus: 0.6 }
          ],
          obstacles: [
            { x: 630, y: 24, w: 28, h: 110, kind: "conduit" },
            { x: 630, y: 260, w: 28, h: 120, kind: "conduit" },
            { x: 630, y: 510, w: 28, h: 106, kind: "conduit" },
            { x: 460, y: 120, w: 32, h: 86, kind: "moving", moveAxis: "y", moveRange: 280, moveSpeed: 1.8, phase: 0.5 }
          ],
          abyssZones: [
            { x: 200, y: 24, w: 400, h: 66, label: "NORTH ABYSS" },
            { x: 200, y: 550, w: 400, h: 66, label: "SOUTH ABYSS" }
          ],
          apertures: [
            { x: 1055, y: 195, dirAngle: Math.PI, radius: 21, toleranceDot: -0.90, minFocus: 0.88, moveAxis: "y", moveRange: 55, moveSpeed: 1.4 },
            { x: 1055, y: 445, dirAngle: Math.PI, radius: 21, toleranceDot: -0.90, minFocus: 0.88, moveAxis: "y", moveRange: 55, moveSpeed: 1.4, phase: 1.6 }
          ],
          surges: [
            { x1: 340, y1: 110, x2: 340, y2: 530, cycleSec: 2.8, activeSec: 1.3, phaseOffset: 0 },
            { x1: 770, y1: 90, x2: 770, y2: 280, cycleSec: 2.6, activeSec: 1.4, phaseOffset: 0.9, moveAxis: "x", moveRange: 120, moveSpeed: 1.7 },
            { x1: 770, y1: 350, x2: 770, y2: 540, cycleSec: 2.6, activeSec: 1.4, phaseOffset: 2.1, moveAxis: "x", moveRange: 120, moveSpeed: 1.7 }
          ],
          wind: {
            enabled: true,
            directions: [{ dx: 0, dy: -1, label: "NORTH ↑" }, { dx: 0, dy: 1, label: "SOUTH ↓" }],
            calmSec: 3.4, warnSec: 1.6, gustSec: 2.4, intensity: 132
          },
          tokens: [
            { x: 280, y: 140, critical: true, lightweight: true },
            { x: 520, y: 140, critical: true, lightweight: true },
            { x: 280, y: 500, critical: true, lightweight: true },
            { x: 520, y: 500, critical: true, lightweight: true }
          ],
          timeLimit: 95
        },

        // LEVEL 10 – Ultimate Substation Finale
        {
          id: 10,
          title: "Ultimate Substation Finale",
          desc: "FINALE (120s): Align THREE Plasma Beams (C1, C2, C3) into 3 Target Apertures amid strong gusts, moving obstacles & surge arcs!",
          playerSpawn: { x: 145, y: 320 },
          collimators: [
            { playerMounted: true, angle: 0, focus: 0.62 },
            { playerMounted: false, x: 210, y: 155, minX: 120, maxX: 430, minY: 110, maxY: 225, angle: 0, focus: 0.62 },
            { playerMounted: false, x: 210, y: 485, minX: 120, maxX: 430, minY: 415, maxY: 530, angle: 0, focus: 0.62 }
          ],
          obstacles: [
            // Complex triple-bank conduit dividers with narrow slits
            { x: 640, y: 24, w: 28, h: 112, kind: "conduit" },
            { x: 640, y: 174, w: 28, h: 126, kind: "conduit" },
            { x: 640, y: 338, w: 28, h: 126, kind: "conduit" },
            { x: 640, y: 502, w: 28, h: 114, kind: "conduit" },
            { x: 640, y: 136, w: 28, h: 38, kind: "slit", orientation: "vertical" },
            { x: 640, y: 300, w: 28, h: 38, kind: "slit", orientation: "vertical" },
            { x: 640, y: 464, w: 28, h: 38, kind: "slit", orientation: "vertical" },
            // Moving patrol obstacle
            { x: 480, y: 115, w: 32, h: 90, kind: "moving", moveAxis: "y", moveRange: 300, moveSpeed: 1.9, phase: 0.8 }
          ],
          abyssZones: [
            { x: 220, y: 24, w: 390, h: 62, label: "NORTH ABYSS" },
            { x: 220, y: 554, w: 390, h: 62, label: "SOUTH ABYSS" }
          ],
          apertures: [
            { x: 1055, y: 155, dirAngle: Math.PI, radius: 22, toleranceDot: -0.90, minFocus: 0.88, moveAxis: "y", moveRange: 25, moveSpeed: 1.2 },
            { x: 1055, y: 319, dirAngle: Math.PI, radius: 22, toleranceDot: -0.90, minFocus: 0.88 },
            { x: 1055, y: 483, dirAngle: Math.PI, radius: 22, toleranceDot: -0.90, minFocus: 0.88, moveAxis: "y", moveRange: 25, moveSpeed: 1.2, phase: 1.8 }
          ],
          surges: [
            { x1: 350, y1: 110, x2: 350, y2: 530, cycleSec: 2.9, activeSec: 1.25, phaseOffset: 0 },
            { x1: 770, y1: 90, x2: 770, y2: 300, cycleSec: 2.7, activeSec: 1.4, phaseOffset: 0.7, moveAxis: "x", moveRange: 130, moveSpeed: 1.8 },
            { x1: 770, y1: 340, x2: 770, y2: 550, cycleSec: 2.7, activeSec: 1.4, phaseOffset: 2.0, moveAxis: "x", moveRange: 130, moveSpeed: 1.8 }
          ],
          wind: {
            enabled: true,
            directions: [{ dx: 0, dy: -1, label: "NORTH ↑" }, { dx: 0, dy: 1, label: "SOUTH ↓" }],
            calmSec: 3.3, warnSec: 1.5, gustSec: 2.5, intensity: 135
          },
          tokens: [
            { x: 290, y: 135, critical: true, lightweight: true },
            { x: 525, y: 135, critical: true, lightweight: true },
            { x: 290, y: 505, critical: true, lightweight: true },
            { x: 525, y: 505, critical: true, lightweight: true }
          ],
          timeLimit: 120
        }
      ];

      this.progress = this.loadProgress();
    }

    loadProgress() {
      try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
        return {
          unlocked: Math.max(1, Math.min(10, raw.unlocked || 1)),
          completed: Array.isArray(raw.completed) ? raw.completed : []
        };
      } catch (_) {
        return { unlocked: 1, completed: [] };
      }
    }

    saveProgress() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
      } catch (_) {}
    }

    isUnlocked(levelId) {
      return levelId <= this.progress.unlocked;
    }

    isCompleted(levelId) {
      return this.progress.completed.includes(levelId);
    }

    markCompleted(levelId) {
      if (!this.progress.completed.includes(levelId)) {
        this.progress.completed.push(levelId);
      }
      if (levelId >= this.progress.unlocked && levelId < 10) {
        this.progress.unlocked = levelId + 1;
      }
      this.saveProgress();
    }
  }

  // =========================================================================
  // GameManager (Main Controller, Loop, Inputs, HUD, Rendering)
  // =========================================================================
  class GameManager {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");
      this.sound = new SoundFX();
      this.levelMgr = new LevelManager();

      this.mode = "menu"; // 'menu' | 'levels' | 'playing' | 'paused' | 'complete' | 'gameover' | 'victory'
      this.currentLevelIdx = 0;
      this.selectedCollimatorIdx = 0;
      this.beamActive = false;

      this.input = {
        keys: {},
        dragging: false,
        mouseX: CANVAS_W / 2,
        mouseY: CANVAS_H / 2
      };

      this.state = null;
      this.toastTimer = 0;
      this.victoryFireworks = [];
      this.lastTime = performance.now();

      this.cacheDOM();
      this.bindEvents();
      this.syncSoundButtons();
      requestAnimationFrame(t => this.loop(t));
    }

    cacheDOM() {
      this.dom = {
        hudLevelText: document.getElementById("hud-level-text"),
        hudHealthBar: document.getElementById("hud-health-bar"),
        hudHealthText: document.getElementById("hud-health-text"),
        hudTokens: document.getElementById("hud-tokens"),
        hudTargets: document.getElementById("hud-targets"),
        hudAlignment: document.getElementById("hud-alignment"),
        hudSurge: document.getElementById("hud-surge"),
        hudWind: document.getElementById("hud-wind"),
        hudTimerLabel: document.getElementById("hud-timer-label"),
        hudTimer: document.getElementById("hud-timer"),
        beamSelectorBar: document.getElementById("beam-selector-bar"),
        beamSelectorBtns: document.getElementById("beam-selector-buttons"),
        toast: document.getElementById("level-toast"),
        toastTitle: document.getElementById("toast-title"),
        toastDesc: document.getElementById("toast-desc"),
        screenMenu: document.getElementById("screen-menu"),
        screenLevels: document.getElementById("screen-levels"),
        screenPause: document.getElementById("screen-pause"),
        screenComplete: document.getElementById("screen-complete"),
        screenGameOver: document.getElementById("screen-gameover"),
        screenVictory: document.getElementById("screen-victory"),
        levelGrid: document.getElementById("level-grid"),
        btnHudSound: document.getElementById("btn-hud-sound"),
        btnMenuSound: document.getElementById("btn-menu-sound"),
        btnNextLevel: document.getElementById("btn-next-level")
      };
    }

    hideAllScreens() {
      this.dom.screenMenu.classList.add("hidden");
      this.dom.screenLevels.classList.add("hidden");
      this.dom.screenPause.classList.add("hidden");
      this.dom.screenComplete.classList.add("hidden");
      this.dom.screenGameOver.classList.add("hidden");
      this.dom.screenVictory.classList.add("hidden");
    }

    showScreen(name) {
      this.hideAllScreens();
      if (name === "menu") this.dom.screenMenu.classList.remove("hidden");
      if (name === "levels") {
        this.renderLevelGrid();
        this.dom.screenLevels.classList.remove("hidden");
      }
      if (name === "pause") this.dom.screenPause.classList.remove("hidden");
      if (name === "complete") this.dom.screenComplete.classList.remove("hidden");
      if (name === "gameover") this.dom.screenGameOver.classList.remove("hidden");
      if (name === "victory") this.dom.screenVictory.classList.remove("hidden");
    }

    syncSoundButtons() {
      const txt = this.sound.enabled ? "SOUND: ON" : "SOUND: OFF";
      this.dom.btnHudSound.textContent = txt;
      this.dom.btnMenuSound.textContent = txt;
    }

    renderLevelGrid() {
      this.dom.levelGrid.innerHTML = "";
      this.levelMgr.levels.forEach((lvl, idx) => {
        const unlocked = this.levelMgr.isUnlocked(lvl.id);
        const done = this.levelMgr.isCompleted(lvl.id);
        const btn = document.createElement("button");
        btn.className = "lvl-btn" + (done ? " completed" : "") + (!unlocked ? " locked" : "");
        btn.disabled = !unlocked;
        btn.innerHTML = `
          <div class="lvl-top">
            <span>LEVEL ${lvl.id}</span>
            <span class="${done ? "lvl-badge-done" : !unlocked ? "lvl-badge-lock" : ""}">
              ${done ? "COMPLETED" : unlocked ? "UNLOCKED" : "LOCKED"}
            </span>
          </div>
          <div class="lvl-name">${lvl.title}</div>
          <div class="lvl-desc">${lvl.desc}</div>
        `;
        if (unlocked) {
          btn.addEventListener("click", () => this.startLevel(idx));
        }
        this.dom.levelGrid.appendChild(btn);
      });
    }

    startLevel(idx) {
      if (!this.levelMgr.isUnlocked(this.levelMgr.levels[idx].id)) return;
      this.sound.ensure();
      this.currentLevelIdx = idx;
      const def = this.levelMgr.levels[idx];

      const perimeter = [
        { x: 0, y: 0, w: CANVAS_W, h: BORDER, kind: "wall" },
        { x: 0, y: CANVAS_H - BORDER, w: CANVAS_W, h: BORDER, kind: "wall" },
        { x: 0, y: 0, w: BORDER, h: CANVAS_H, kind: "wall" },
        { x: CANVAS_W - BORDER, y: 0, w: BORDER, h: CANVAS_H, kind: "wall" }
      ];

      const player = new Player(def.playerSpawn.x, def.playerSpawn.y);
      const collimators = def.collimators.map((c, i) => {
        const cfg = c.playerMounted ? { ...c, x: player.x, y: player.y } : c;
        return new Collimator(cfg, i);
      });
      const beams = collimators.map(c => new PlasmaBeam(c));

      this.selectedCollimatorIdx = 0;
      this.beamActive = false;
      this.victoryFireworks = [];

      this.state = {
        def,
        elapsed: 0,
        shake: 0,
        player,
        collimators,
        beams,
        obstacles: [...perimeter, ...def.obstacles].map(o => new Obstacle(o)),
        abyssZones: def.abyssZones.map(a => ({ ...a })),
        apertures: def.apertures.map(a => new TargetAperture(a)),
        surges: def.surges.map(s => new ElectricalSurge(s)),
        wind: new WindSystem(def.wind),
        tokens: def.tokens.map(t => new EnergyToken(t)),
        particles: [],
        wasAlignedCount: 0
      };

      this.renderBeamSelector();
      this.showToast(`LEVEL ${def.id}: ${def.title}`, def.desc);
      this.hideAllScreens();
      this.mode = "playing";
      this.updateHUD();
    }

    renderBeamSelector() {
      const cols = this.state.collimators;
      if (cols.length <= 1) {
        this.dom.beamSelectorBar.classList.add("hidden");
        return;
      }
      this.dom.beamSelectorBar.classList.remove("hidden");
      this.dom.beamSelectorBtns.innerHTML = "";
      cols.forEach((c, i) => {
        const b = document.createElement("button");
        b.className = "bs-btn" + (i === this.selectedCollimatorIdx ? " active" : "");
        b.textContent = c.isPlayerMounted ? `C${i + 1} (VEHICLE)` : `C${i + 1} (RELAY)`;
        b.addEventListener("click", () => {
          this.selectedCollimatorIdx = i;
          this.renderBeamSelector();
        });
        this.dom.beamSelectorBtns.appendChild(b);
      });
    }

    showToast(title, desc) {
      this.dom.toastTitle.textContent = title;
      this.dom.toastDesc.textContent = desc;
      this.dom.toast.classList.remove("hidden");
      this.dom.toast.style.opacity = "1";
      this.toastTimer = 5.5;
    }

    togglePause() {
      if (this.mode === "playing") {
        this.mode = "paused";
        document.getElementById("pause-title").textContent =
          `PAUSED — LEVEL ${this.state.def.id}`;
        document.getElementById("pause-objective").textContent = this.state.def.desc;
        this.showScreen("pause");
      } else if (this.mode === "paused") {
        this.hideAllScreens();
        this.mode = "playing";
      }
    }

    goToMainMenu() {
      this.mode = "menu";
      this.dom.beamSelectorBar.classList.add("hidden");
      this.showScreen("menu");
    }

    completeLevel() {
      if (this.mode !== "playing") return;
      const lvlId = this.state.def.id;
      this.levelMgr.markCompleted(lvlId);

      const collected = this.state.tokens.filter(t => t.collected).length;
      const total = this.state.tokens.length;
      const statsHTML = `
        <div class="stat-cell"><span>TIME</span><strong>${this.state.elapsed.toFixed(1)}s</strong></div>
        <div class="stat-cell"><span>TOKENS</span><strong>${collected} / ${total}</strong></div>
        <div class="stat-cell"><span>HEALTH</span><strong>${Math.round(this.state.player.health)}%</strong></div>
      `;

      if (lvlId === 10) {
        this.mode = "victory";
        this.sound.victoryFanfare();
        document.getElementById("victory-stats").innerHTML = statsHTML;
        for (let i = 0; i < 6; i++) {
          this.spawnFirework(180 + i * 160, 140 + (i % 2) * 160);
        }
        this.showScreen("victory");
      } else {
        this.mode = "complete";
        this.sound.levelComplete();
        document.getElementById("complete-title").textContent =
          `LEVEL ${lvlId} COMPLETE`;
        document.getElementById("complete-stats").innerHTML = statsHTML;
        this.showScreen("complete");
      }
    }

    spawnFirework(x, y) {
      const colors = ["#22d3ee", "#34d399", "#facc15", "#0ea5e9"];
      for (let i = 0; i < 36; i++) {
        const ang = (Math.PI * 2 * i) / 36;
        const spd = 90 + Math.random() * 140;
        this.victoryFireworks.push({
          x, y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 1.4,
          maxLife: 1.4,
          color: colors[i % colors.length]
        });
      }
    }

    triggerGameOver(reason) {
      if (this.mode !== "playing") return;
      this.mode = "gameover";
      this.sound.gameOver();
      document.getElementById("gameover-reason").textContent = reason;
      this.showScreen("gameover");
    }

    update(dt) {
      if (this.toastTimer > 0) {
        this.toastTimer -= dt;
        if (this.toastTimer <= 0.5) {
          this.dom.toast.style.opacity = String(Math.max(0, this.toastTimer / 0.5));
        }
        if (this.toastTimer <= 0) this.dom.toast.classList.add("hidden");
      }

      // Special victory fireworks animation
      if (this.mode === "victory") {
        if (Math.random() < 0.08) {
          this.spawnFirework(140 + Math.random() * 880, 100 + Math.random() * 400);
        }
        for (let i = this.victoryFireworks.length - 1; i >= 0; i--) {
          const fw = this.victoryFireworks[i];
          fw.x += fw.vx * dt;
          fw.y += fw.vy * dt;
          fw.vy += 60 * dt;
          fw.life -= dt;
          if (fw.life <= 0) this.victoryFireworks.splice(i, 1);
        }
        return;
      }

      if (this.mode !== "playing" || !this.state) return;

      const s = this.state;
      s.elapsed += dt;
      if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 26);

      // Time limit check (Levels 9 & 10)
      if (s.def.timeLimit > 0 && s.elapsed >= s.def.timeLimit) {
        this.triggerGameOver(`Time limit (${s.def.timeLimit}s) expired before all Target Apertures locked!`);
        return;
      }

      // Update obstacles & wind
      for (const ob of s.obstacles) ob.update(s.elapsed);
      s.wind.update(dt);

      const activeCol = s.collimators[this.selectedCollimatorIdx];

      // Update Player (if C1 player-mounted is selected, Arrows move Player;
      // if a secondary relay collimator is selected, Arrows move that collimator!)
      if (activeCol.isPlayerMounted) {
        s.player.update(dt, this.input, s.obstacles, s.abyssZones, s.wind, activeCol);
      } else {
        s.player.update(dt, { keys: {} }, s.obstacles, s.abyssZones, s.wind, s.collimators[0]);
        if (this.input.keys["ArrowLeft"]) activeCol.x -= 170 * dt;
        if (this.input.keys["ArrowRight"]) activeCol.x += 170 * dt;
        if (this.input.keys["ArrowUp"]) activeCol.y -= 170 * dt;
        if (this.input.keys["ArrowDown"]) activeCol.y += 170 * dt;
        activeCol.x = clamp(activeCol.x, activeCol.minX, activeCol.maxX);
        activeCol.y = clamp(activeCol.y, activeCol.minY, activeCol.maxY);
      }

      // Keyboard Rotation (A / D) and Fine-Tuning Beam Width/Alignment (W / S)
      if (this.input.keys["KeyA"]) activeCol.angle = normalizeAngle(activeCol.angle - 1.75 * dt);
      if (this.input.keys["KeyD"]) activeCol.angle = normalizeAngle(activeCol.angle + 1.75 * dt);
      if (this.input.keys["KeyW"]) activeCol.focus = clamp(activeCol.focus + 0.85 * dt, 0, 1);
      if (this.input.keys["KeyS"]) activeCol.focus = clamp(activeCol.focus - 0.85 * dt, 0, 1);

      // Mouse drag aiming
      if (this.input.dragging) {
        activeCol.angle = Math.atan2(this.input.mouseY - activeCol.y, this.input.mouseX - activeCol.x);
      }

      // Electrical Surges
      for (const surge of s.surges) {
        surge.update(s.elapsed, this.sound);
        if (surge.status === "active") {
          const hit = distToSegment(s.player.x, s.player.y, surge.ax1, surge.ay1, surge.ax2, surge.ay2);
          if (hit.dist < s.player.radius + 7) {
            if (s.player.takeDamage(34)) {
              s.shake = 10;
              this.sound.damage();
              const kx = s.player.x - hit.cx;
              const ky = s.player.y - hit.cy;
              const kd = Math.hypot(kx, ky) || 1;
              s.player.vx += (kx / kd) * 260;
              s.player.vy += (ky / kd) * 260;
              for (let i = 0; i < 18; i++) {
                s.particles.push({
                  x: s.player.x, y: s.player.y,
                  vx: (Math.random() - 0.5) * 240, vy: (Math.random() - 0.5) * 240,
                  life: 0.45, maxLife: 0.45, color: "#ef4444", size: 2.5
                });
              }
              if (s.player.health <= 0) {
                this.triggerGameOver("Electrical voltage surges depleted your vehicle energy/health!");
                return;
              }
            }
          }
        }
      }

      // Moving obstacle collision damage
      for (const ob of s.obstacles) {
        if (ob.kind === "moving" && circleRectCollide(s.player, ob)) {
          if (s.player.takeDamage(25)) {
            s.shake = 7;
            this.sound.damage();
            if (s.player.health <= 0) {
              this.triggerGameOver("Moving substation obstacle crushed your vehicle hull!");
              return;
            }
          }
        }
      }

      // Tokens update & unguarded ledge check
      for (const tok of s.tokens) {
        const res = tok.update(dt, s.wind, s.obstacles, s.abyssZones, s.player);
        if (res === "just_collected") {
          this.sound.tokenCollect();
          s.player.health = Math.min(s.player.maxHealth, s.player.health + 8);
          for (let i = 0; i < 12; i++) {
            s.particles.push({
              x: tok.x, y: tok.y,
              vx: (Math.random() - 0.5) * 140, vy: (Math.random() - 0.5) * 140,
              life: 0.4, maxLife: 0.4, color: "#facc15", size: 2.2
            });
          }
        } else if (res === "just_fallen") {
          if (tok.critical) {
            this.triggerGameOver("A lightweight energy token was blown off an unguarded ledge!");
            return;
          }
        }
      }

      // Cast Plasma Beams & Evaluate Target Apertures
      for (const ap of s.apertures) ap.receiving = false;
      const totalHits = new Map();

      for (const beam of s.beams) {
        const map = beam.cast(this.beamActive, s.obstacles, s.surges, s.apertures, s.particles);
        for (const [ap, count] of map.entries()) {
          totalHits.set(ap, (totalHits.get(ap) || 0) + count);
        }
      }

      let activeTargets = 0;
      for (const ap of s.apertures) {
        const hits = totalHits.get(ap) || 0;
        if (hits >= 2) {
          ap.receiving = true;
          this.sound.alignmentTick(ap.charge);
        }
        const wasAct = ap.activated;
        ap.update(s.elapsed, dt);
        if (!wasAct && ap.activated) {
          this.sound.alignmentSuccess();
          for (let i = 0; i < 20; i++) {
            s.particles.push({
              x: ap.x, y: ap.y,
              vx: (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200,
              life: 0.55, maxLife: 0.55, color: "#10b981", size: 2.5
            });
          }
        }
        if (ap.activated) activeTargets++;
      }

      // Particles update
      for (let i = s.particles.length - 1; i >= 0; i--) {
        const pt = s.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) s.particles.splice(i, 1);
      }

      this.updateHUD();

      if (activeTargets === s.apertures.length) {
        this.completeLevel();
      }
    }

    updateHUD() {
      if (!this.state) return;
      const s = this.state;
      this.dom.hudLevelText.textContent = `LEVEL ${s.def.id} / 10 — ${s.def.title}`;

      const hp = Math.round(s.player.health);
      this.dom.hudHealthBar.style.width = `${hp}%`;
      this.dom.hudHealthBar.classList.toggle("low", hp <= 35);
      this.dom.hudHealthText.textContent = `${hp}%`;

      const collected = s.tokens.filter(t => t.collected).length;
      this.dom.hudTokens.textContent = `${collected} / ${s.tokens.length}`;

      const actTargets = s.apertures.filter(a => a.activated).length;
      this.dom.hudTargets.textContent = `${actTargets} / ${s.apertures.length}`;

      const col = s.collimators[this.selectedCollimatorIdx];
      const focusPct = Math.round(col.focus * 100);
      const anyAligned = s.beams.some(b => b.aligned);
      if (!this.beamActive) {
        this.dom.hudAlignment.textContent = `STANDBY (${focusPct}%)`;
        this.dom.hudAlignment.className = "t-val";
      } else if (anyAligned) {
        this.dom.hudAlignment.textContent = `LOCKED (${focusPct}%)`;
        this.dom.hudAlignment.className = "t-val green";
      } else if (col.focus >= 0.84) {
        this.dom.hudAlignment.textContent = `PARALLEL (${focusPct}%)`;
        this.dom.hudAlignment.className = "t-val cyan";
      } else {
        this.dom.hudAlignment.textContent = `WIDE (${focusPct}% W)`;
        this.dom.hudAlignment.className = "t-val yellow";
      }

      // Voltage surge status
      const hasActiveSurge = s.surges.some(sg => sg.status === "active");
      const hasWarnSurge = s.surges.some(sg => sg.status === "warn");
      if (s.surges.length === 0) {
        this.dom.hudSurge.textContent = "NONE";
        this.dom.hudSurge.className = "t-val";
      } else if (hasActiveSurge) {
        this.dom.hudSurge.textContent = "ACTIVE ARC!";
        this.dom.hudSurge.className = "t-val red";
      } else if (hasWarnSurge) {
        this.dom.hudSurge.textContent = "WARNING!";
        this.dom.hudSurge.className = "t-val yellow";
      } else {
        this.dom.hudSurge.textContent = "CLEAR";
        this.dom.hudSurge.className = "t-val green";
      }

      // Wind indicator
      if (!s.wind.enabled) {
        this.dom.hudWind.textContent = "CALM";
        this.dom.hudWind.className = "t-val";
      } else if (s.wind.phase === "gust") {
        this.dom.hudWind.textContent = `${s.wind.label} (${s.wind.intensity})`;
        this.dom.hudWind.className = "t-val cyan";
      } else if (s.wind.phase === "warn") {
        this.dom.hudWind.textContent = `WARN ${s.wind.label}`;
        this.dom.hudWind.className = "t-val yellow";
      } else {
        this.dom.hudWind.textContent = `CALM (${s.wind.timer.toFixed(0)}s)`;
        this.dom.hudWind.className = "t-val";
      }

      // Timer
      if (s.def.timeLimit > 0) {
        const rem = Math.max(0, s.def.timeLimit - s.elapsed);
        this.dom.hudTimerLabel.textContent = "TIME LEFT";
        this.dom.hudTimer.textContent = `${rem.toFixed(1)}s`;
        this.dom.hudTimer.className = rem <= 15 ? "t-val red" : "t-val yellow";
      } else {
        this.dom.hudTimerLabel.textContent = "TIMER";
        const mins = Math.floor(s.elapsed / 60);
        const secs = Math.floor(s.elapsed % 60);
        this.dom.hudTimer.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
        this.dom.hudTimer.className = "t-val";
      }
    }

    render() {
      const ctx = this.ctx;
      ctx.save();
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      // Futuristic substation background grid
      ctx.fillStyle = "#040812";
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.strokeStyle = "rgba(30, 58, 95, 0.35)";
      ctx.lineWidth = 1;
      for (let x = BORDER; x <= CANVAS_W - BORDER; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, BORDER);
        ctx.lineTo(x, CANVAS_H - BORDER);
        ctx.stroke();
      }
      for (let y = BORDER; y <= CANVAS_H - BORDER; y += 40) {
        ctx.beginPath();
        ctx.moveTo(BORDER, y);
        ctx.lineTo(CANVAS_W - BORDER, y);
        ctx.stroke();
      }

      if (!this.state) {
        ctx.restore();
        return;
      }

      const s = this.state;
      if (s.shake > 0) {
        ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);
      }

      // Abyss Zones (Unguarded Ledges)
      for (const az of s.abyssZones) {
        ctx.fillStyle = "#020307";
        ctx.fillRect(az.x, az.y, az.w, az.h);
        ctx.save();
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(az.x + 1, az.y + 1, az.w - 2, az.h - 2);
        ctx.restore();
        ctx.fillStyle = "rgba(250, 204, 21, 0.55)";
        ctx.font = "bold 11px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(az.label || "UNGUARDED LEDGE", az.x + az.w * 0.5, az.y + az.h * 0.5);
      }

      // Obstacles & Conduit Walls
      for (const ob of s.obstacles) ob.draw(ctx);

      // Target Apertures
      for (const ap of s.apertures) ap.draw(ctx, s.elapsed);

      // Tokens
      for (const tok of s.tokens) tok.draw(ctx, s.elapsed);

      // Electrical Surges
      for (const sg of s.surges) sg.draw(ctx);

      // Plasma Beams
      for (const b of s.beams) b.draw(ctx, s.elapsed);

      // Player Vehicle & Collimators
      s.player.draw(ctx);
      s.collimators.forEach((c, idx) => {
        c.draw(ctx, idx === this.selectedCollimatorIdx, this.beamActive, s.beams[idx].aligned);
      });

      // Wind particles
      s.wind.draw(ctx);

      // General particles
      for (const pt of s.particles) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Level 1 prompt if beam not yet fired
      if (s.def.id === 1 && !this.beamActive && this.mode === "playing") {
        ctx.fillStyle = "rgba(3, 7, 18, 0.82)";
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 1.5;
        ctx.fillRect(CANVAS_W / 2 - 220, CANVAS_H - 64, 440, 30);
        ctx.strokeRect(CANVAS_W / 2 - 220, CANVAS_H - 64, 440, 30);
        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 12px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Press SPACEBAR to fire beam • Hold W to focus parallel rays", CANVAS_W / 2, CANVAS_H - 49);
      }

      // Victory Fireworks
      for (const fw of this.victoryFireworks) {
        ctx.globalAlpha = Math.max(0, fw.life / fw.maxLife);
        ctx.fillStyle = fw.color;
        ctx.beginPath();
        ctx.arc(fw.x, fw.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.restore();
    }

    loop(now) {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.update(dt);
      this.render();
      requestAnimationFrame(t => this.loop(t));
    }

    getCanvasPoint(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
        y: ((e.clientY - rect.top) / rect.height) * CANVAS_H
      };
    }

    bindEvents() {
      window.addEventListener("keydown", e => {
        this.input.keys[e.code] = true;
        if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) {
          e.preventDefault();
        }

        if (e.code === "Space" && this.mode === "playing") {
          this.beamActive = !this.beamActive;
          this.sound.beamActivate(this.beamActive);
          this.updateHUD();
        } else if (e.code === "KeyR" && this.state && this.mode !== "menu" && this.mode !== "levels") {
          this.startLevel(this.currentLevelIdx);
        } else if (e.code === "KeyP" && (this.mode === "playing" || this.mode === "paused")) {
          this.togglePause();
        } else if (e.code === "Escape") {
          this.goToMainMenu();
        } else if (this.mode === "playing" && this.state && this.state.collimators.length > 1) {
          if (e.code === "Tab") {
            this.selectedCollimatorIdx = (this.selectedCollimatorIdx + 1) % this.state.collimators.length;
            this.renderBeamSelector();
          } else if (e.code === "Digit1") {
            this.selectedCollimatorIdx = 0;
            this.renderBeamSelector();
          } else if (e.code === "Digit2" && this.state.collimators.length >= 2) {
            this.selectedCollimatorIdx = 1;
            this.renderBeamSelector();
          } else if (e.code === "Digit3" && this.state.collimators.length >= 3) {
            this.selectedCollimatorIdx = 2;
            this.renderBeamSelector();
          }
        }
      });

      window.addEventListener("keyup", e => {
        this.input.keys[e.code] = false;
      });

      this.canvas.addEventListener("mousedown", e => {
        if (this.mode !== "playing" || !this.state) return;
        this.sound.ensure();
        const pt = this.getCanvasPoint(e);
        this.input.mouseX = pt.x;
        this.input.mouseY = pt.y;
        this.input.dragging = true;

        // If user clicks near a specific collimator, select it
        for (let i = 0; i < this.state.collimators.length; i++) {
          const c = this.state.collimators[i];
          if (Math.hypot(pt.x - c.x, pt.y - c.y) <= 34) {
            this.selectedCollimatorIdx = i;
            this.renderBeamSelector();
            break;
          }
        }
      });

      window.addEventListener("mousemove", e => {
        if (!this.input.dragging) return;
        const pt = this.getCanvasPoint(e);
        this.input.mouseX = pt.x;
        this.input.mouseY = pt.y;
      });

      window.addEventListener("mouseup", () => {
        this.input.dragging = false;
      });

      // UI Buttons
      document.getElementById("btn-start-game").addEventListener("click", () => {
        const nextIdx = Math.min(9, this.levelMgr.progress.unlocked - 1);
        this.startLevel(nextIdx);
      });
      document.getElementById("btn-open-levels").addEventListener("click", () => {
        this.mode = "levels";
        this.showScreen("levels");
      });
      document.getElementById("btn-levels-back").addEventListener("click", () => this.goToMainMenu());

      const toggleSnd = () => {
        this.sound.toggle();
        this.syncSoundButtons();
      };
      this.dom.btnHudSound.addEventListener("click", toggleSnd);
      this.dom.btnMenuSound.addEventListener("click", toggleSnd);

      document.getElementById("btn-hud-pause").addEventListener("click", () => this.togglePause());
      document.getElementById("btn-hud-restart").addEventListener("click", () => {
        if (this.state) this.startLevel(this.currentLevelIdx);
      });
      document.getElementById("btn-hud-menu").addEventListener("click", () => this.goToMainMenu());

      document.getElementById("btn-resume").addEventListener("click", () => this.togglePause());
      document.getElementById("btn-pause-restart").addEventListener("click", () => this.startLevel(this.currentLevelIdx));
      document.getElementById("btn-pause-levels").addEventListener("click", () => {
        this.mode = "levels";
        this.showScreen("levels");
      });
      document.getElementById("btn-pause-menu").addEventListener("click", () => this.goToMainMenu());

      this.dom.btnNextLevel.addEventListener("click", () => {
        if (this.currentLevelIdx + 1 < this.levelMgr.levels.length) {
          this.startLevel(this.currentLevelIdx + 1);
        }
      });
      document.getElementById("btn-complete-replay").addEventListener("click", () => this.startLevel(this.currentLevelIdx));
      document.getElementById("btn-complete-levels").addEventListener("click", () => {
        this.mode = "levels";
        this.showScreen("levels");
      });

      document.getElementById("btn-retry").addEventListener("click", () => this.startLevel(this.currentLevelIdx));
      document.getElementById("btn-gameover-menu").addEventListener("click", () => this.goToMainMenu());

      document.getElementById("btn-victory-levels").addEventListener("click", () => {
        this.mode = "levels";
        this.showScreen("levels");
      });
      document.getElementById("btn-victory-replay").addEventListener("click", () => this.startLevel(9));
      document.getElementById("btn-victory-menu").addEventListener("click", () => this.goToMainMenu());
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    window.gameManager = new GameManager();
  });
})();
