/* ==========================================================================
   RED ASS — Retro 16-Bit Pixel-Art Renderer (480 x 360 Virtual Canvas)
   ========================================================================== */

(function () {
  const W = 480;
  const H = 360;

  // Pitch & Goal geometry (shared with game.js)
  const GEOM = {
    W,
    H,
    HUD_H: 34,
    PITCH_TOP: 86,
    GOAL_LINE_Y: 114,
    GOAL_LEFT: 160,
    GOAL_RIGHT: 320,
    GOAL_WIDTH: 160,
    GOAL_HEIGHT: 48, // crossbar z = 48 -> screenY = 66
    NET_DEPTH: 20,
    CORNER_X: 454,
    CORNER_Y: 120,
    BOX_LEFT: 76,
    BOX_RIGHT: 404,
    BOX_BOTTOM: 262,
    PENALTY_SPOT_X: 240,
    PENALTY_SPOT_Y: 212,
  };

  window.RedAssGeom = GEOM;

  // Map normalized quality (0 = worst red, 0.5 = yellow, 1 = perfect green) to vibrant retro RGB
  function qualityToColor(q) {
    const t = Math.max(0, Math.min(1, q));
    if (t < 0.5) {
      // Red (#ff3344) -> Yellow (#ffd93d)
      const u = t / 0.5;
      const r = 255;
      const g = Math.round(51 + (217 - 51) * u);
      const b = Math.round(68 + (61 - 68) * u);
      return `rgb(${r},${g},${b})`;
    } else {
      // Yellow (#ffd93d) -> Green (#2ee86c)
      const u = (t - 0.5) / 0.5;
      const r = Math.round(255 + (46 - 255) * u);
      const g = Math.round(217 + (232 - 217) * u);
      const b = Math.round(61 + (108 - 61) * u);
      return `rgb(${r},${g},${b})`;
    }
  }

  function qualityToZone(q) {
    if (q >= 0.72) return 'green';
    if (q >= 0.36) return 'yellow';
    return 'red';
  }

  window.RedAssColor = { qualityToColor, qualityToZone };

  class RetroRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.ctx.imageSmoothingEnabled = false;
      this.crowd = this._generateCrowd();
    }

    _generateCrowd() {
      const spectators = [];
      const shirtColors = ['#e63946', '#f4f7ff', '#ffd93d', '#38e2ff', '#2b6cb0', '#2ee86c', '#ff7b54', '#c77dff'];
      const skinColors = ['#f6c8a8', '#e0a57c', '#c6865c', '#8d5524'];
      for (let row = 0; row < 3; row++) {
        const y = 42 + row * 10;
        for (let x = 6; x < W - 6; x += 9) {
          spectators.push({
            x: x + ((row * 3) % 5),
            y,
            shirt: shirtColors[(x * 7 + row * 13) % shirtColors.length],
            skin: skinColors[(x + row * 5) % skinColors.length],
            phase: (x * 0.19 + row * 1.7),
          });
        }
      }
      return spectators;
    }

    render(state) {
      const ctx = this.ctx;
      ctx.save();
      ctx.imageSmoothingEnabled = false;

      // Screen shake on big hits / goals / woodwork
      if (state.shakeTimer > 0) {
        const mag = state.shakeIntensity * (state.shakeTimer / state.shakeMax);
        const dx = Math.round((Math.random() * 2 - 1) * mag);
        const dy = Math.round((Math.random() * 2 - 1) * mag);
        ctx.translate(dx, dy);
      }

      if (state.phase && state.phase.startsWith('FORFEIT_')) {
        this._renderFirstPersonForfeit(ctx, state);
      } else {
        this._drawStadium(ctx, state);
        this._drawPitch(ctx, state);
        this._drawGoalBack(ctx, state);

        // Depth-sorted entities on pitch
        this._drawEntities(ctx, state);

        // Goal front posts & crossbar (ball going inside net appears behind crossbar)
        this._drawGoalFront(ctx, state);

        // Particles (sparks, turf dust, confetti)
        this._drawParticles(ctx, state);

        // Active gameplay gauges & arrows
        this._drawGameplayUI(ctx, state);
      }

      // Floating callout texts (PERFECT!, VOLLEY!, HEADER!, CLANG!, SMACK!)
      this._drawFloaters(ctx, state);

      // Big retro arcade banner (GOAL!, SAVED!, MISS! INTO GOAL!, BULLSEYE!)
      this._drawBanner(ctx, state);

      // Top Arcade Scoreboard HUD
      this._drawScoreboard(ctx, state);

      ctx.restore();
    }

    _drawStadium(ctx, state) {
      // Sky / Roof band behind stands
      ctx.fillStyle = '#151c33';
      ctx.fillRect(0, GEOM.HUD_H, W, 42);

      // Stand rows background
      ctx.fillStyle = '#1e2742';
      ctx.fillRect(0, 38, W, 11);
      ctx.fillStyle = '#253052';
      ctx.fillRect(0, 49, W, 11);
      ctx.fillStyle = '#1b233d';
      ctx.fillRect(0, 60, W, 14);

      // Animated pixel spectators
      const cheerBoost = state.crowdCheerTimer > 0 ? 1 : 0;
      for (const s of this.crowd) {
        const speed = cheerBoost ? 14 : 3.2;
        const amp = cheerBoost ? 3 : 0.7;
        const bounce = Math.round(Math.abs(Math.sin(state.time * speed + s.phase)) * amp);
        // Body
        ctx.fillStyle = s.shirt;
        ctx.fillRect(s.x, s.y + 3 - bounce, 6, 5);
        // Head
        ctx.fillStyle = s.skin;
        ctx.fillRect(s.x + 1, s.y - bounce, 4, 3);
        // Raised arms when cheering
        if (cheerBoost && Math.sin(state.time * 16 + s.phase) > 0) {
          ctx.fillStyle = s.shirt;
          ctx.fillRect(s.x - 1, s.y - bounce, 2, 3);
          ctx.fillRect(s.x + 5, s.y - bounce, 2, 3);
        }
      }

      // Advertising boards (y = 74..86)
      const boards = [
        { text: "RED ASS '94", bg: '#c9182b', fg: '#ffd93d' },
        { text: 'SUPER VOLLEY', bg: '#1d4ed8', fg: '#ffffff' },
        { text: 'PIXEL KICK', bg: '#15803d', fg: '#ffd93d' },
        { text: 'TOP BINS FC', bg: '#111827', fg: '#38e2ff' },
      ];
      const bw = W / boards.length;
      boards.forEach((b, i) => {
        const bx = Math.round(i * bw);
        ctx.fillStyle = b.bg;
        ctx.fillRect(bx, 74, Math.ceil(bw), 12);
        ctx.fillStyle = '#090d16';
        ctx.fillRect(bx, 74, Math.ceil(bw), 1);
        ctx.fillRect(bx, 85, Math.ceil(bw), 1);
        ctx.fillRect(bx, 74, 1, 12);

        ctx.fillStyle = b.fg;
        ctx.font = 'bold 6px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.text, bx + bw / 2, 80);
      });
    }

    _drawPitch(ctx, state) {
      // Mowed grass horizontal stripes
      const stripeH = 18;
      for (let y = GEOM.PITCH_TOP; y < H; y += stripeH) {
        const idx = Math.floor((y - GEOM.PITCH_TOP) / stripeH);
        ctx.fillStyle = idx % 2 === 0 ? '#2b9348' : '#24823e';
        ctx.fillRect(0, y, W, stripeH);
      }

      // Subtle grass pixel dither speckles along stripes
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      for (let y = GEOM.PITCH_TOP + 2; y < H; y += 36) {
        ctx.fillRect(0, y, W, 1);
      }

      // Crisp white pitch lines
      ctx.strokeStyle = 'rgba(245, 255, 245, 0.88)';
      ctx.lineWidth = 2;

      // Outer touchlines & goal line
      ctx.beginPath();
      ctx.moveTo(18, H);
      ctx.lineTo(18, GEOM.GOAL_LINE_Y);
      ctx.lineTo(W - 18, GEOM.GOAL_LINE_Y);
      ctx.lineTo(W - 18, H);
      ctx.stroke();

      // 18-yard penalty box
      ctx.strokeRect(
        GEOM.BOX_LEFT,
        GEOM.GOAL_LINE_Y,
        GEOM.BOX_RIGHT - GEOM.BOX_LEFT,
        GEOM.BOX_BOTTOM - GEOM.GOAL_LINE_Y
      );

      // 6-yard box
      ctx.strokeRect(142, GEOM.GOAL_LINE_Y, 196, 38);

      // Penalty spot
      ctx.fillStyle = '#f5fff5';
      ctx.fillRect(GEOM.PENALTY_SPOT_X - 2, GEOM.PENALTY_SPOT_Y - 2, 4, 4);

      // Penalty arc
      ctx.beginPath();
      ctx.arc(GEOM.PENALTY_SPOT_X, GEOM.PENALTY_SPOT_Y, 64, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.stroke();

      // Corner arcs
      ctx.beginPath();
      ctx.arc(18, GEOM.GOAL_LINE_Y, 12, 0, 0.5 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W - 18, GEOM.GOAL_LINE_Y, 12, 0.5 * Math.PI, Math.PI);
      ctx.stroke();

      // Animated corner flags
      this._drawCornerFlag(ctx, 18, GEOM.GOAL_LINE_Y, state.time, 1);
      this._drawCornerFlag(ctx, W - 18, GEOM.GOAL_LINE_Y, state.time, -1);

      // If cross is in flight, draw subtle target ring on grass where ball will reach strike height
      if (state.phase === 'CROSS_FLIGHT' || state.phase === 'SHOOT_TIMING' || state.phase === 'AI_CROSS_FLIGHT') {
        const tx = Math.round(state.crossTarget.x);
        const ty = Math.round(state.crossTarget.y);
        const pulse = 1 + Math.sin(state.time * 16) * 0.15;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 217, 61, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(tx, ty, 11 * pulse, 5 * pulse, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawCornerFlag(ctx, x, y, time, dir) {
      // Pole
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 1, y - 20, 2, 20);
      // Fluttering pennant
      const wave = Math.round(Math.sin(time * 9 + x) * 2);
      ctx.fillStyle = '#ff3b4a';
      ctx.beginPath();
      ctx.moveTo(x + (dir > 0 ? 1 : -1), y - 20);
      ctx.lineTo(x + dir * 11, y - 17 + wave);
      ctx.lineTo(x + (dir > 0 ? 1 : -1), y - 13);
      ctx.closePath();
      ctx.fill();
    }

    _drawGoalBack(ctx, state) {
      const gl = GEOM.GOAL_LEFT;
      const gr = GEOM.GOAL_RIGHT;
      const gy = GEOM.GOAL_LINE_Y;
      const topY = gy - GEOM.GOAL_HEIGHT; // 66
      const backL = gl + 12;
      const backR = gr - 12;
      const backTopY = topY - 10; // 56
      const backBotY = gy - 16; // 98

      const ripple = state.netRipple > 0 ? Math.sin(state.time * 42) * state.netRipple * 5 : 0;

      // Subtle shadow inside goal floor
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.moveTo(gl, gy);
      ctx.lineTo(backL, backBotY);
      ctx.lineTo(backR, backBotY);
      ctx.lineTo(gr, gy);
      ctx.closePath();
      ctx.fill();

      // Net translucent fill
      ctx.fillStyle = 'rgba(220, 235, 255, 0.14)';
      ctx.beginPath();
      ctx.moveTo(backL, backTopY);
      ctx.lineTo(backR, backTopY);
      ctx.lineTo(backR, backBotY);
      ctx.lineTo(backL, backBotY);
      ctx.closePath();
      ctx.fill();

      // Net mesh lines (back wall)
      ctx.strokeStyle = 'rgba(235, 245, 255, 0.45)';
      ctx.lineWidth = 1;
      for (let x = backL; x <= backR; x += 8) {
        const dist = Math.abs(x - state.netHitX);
        const localR = dist < 44 ? ripple * (1 - dist / 44) : 0;
        ctx.beginPath();
        ctx.moveTo(x, backTopY);
        ctx.quadraticCurveTo(x + localR, (backTopY + backBotY) / 2, x, backBotY);
        ctx.stroke();
      }
      for (let y = backTopY; y <= backBotY; y += 7) {
        ctx.beginPath();
        ctx.moveTo(backL, y);
        ctx.quadraticCurveTo(state.netHitX, y + ripple * 0.7, backR, y);
        ctx.stroke();
      }

      // Side net panels & roof net
      ctx.strokeStyle = 'rgba(235, 245, 255, 0.38)';
      // Left side net
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        ctx.beginPath();
        ctx.moveTo(gl, topY + t * (gy - topY));
        ctx.lineTo(backL, backTopY + t * (backBotY - backTopY));
        ctx.stroke();
      }
      // Right side net
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        ctx.beginPath();
        ctx.moveTo(gr, topY + t * (gy - topY));
        ctx.lineTo(backR, backTopY + t * (backBotY - backTopY));
        ctx.stroke();
      }
      // Roof net lines
      for (let x = gl; x <= gr; x += 12) {
        const u = (x - gl) / (gr - gl);
        const bx = backL + u * (backR - backL);
        ctx.beginPath();
        ctx.moveTo(x, topY);
        ctx.lineTo(bx, backTopY);
        ctx.stroke();
      }

      // Back stanchion bars
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(backL, backBotY);
      ctx.lineTo(backL, backTopY);
      ctx.lineTo(backR, backTopY);
      ctx.lineTo(backR, backBotY);
      ctx.stroke();
    }

    _drawGoalFront(ctx, state) {
      const gl = GEOM.GOAL_LEFT;
      const gr = GEOM.GOAL_RIGHT;
      const gy = GEOM.GOAL_LINE_Y;
      const topY = gy - GEOM.GOAL_HEIGHT;

      // Post shadows
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(gl - 3, gy - 2, 8, 4);
      ctx.fillRect(gr - 5, gy - 2, 8, 4);

      // Flash posts briefly on clang
      const postColor = state.postFlashTimer > 0 ? '#ffd93d' : '#f8fafc';
      const shadeColor = state.postFlashTimer > 0 ? '#ff8800' : '#cbd5e1';

      // Left post
      ctx.fillStyle = postColor;
      ctx.fillRect(gl - 3, topY - 2, 5, gy - topY + 2);
      ctx.fillStyle = shadeColor;
      ctx.fillRect(gl + 1, topY, 1, gy - topY);

      // Right post
      ctx.fillStyle = postColor;
      ctx.fillRect(gr - 2, topY - 2, 5, gy - topY + 2);
      ctx.fillStyle = shadeColor;
      ctx.fillRect(gr + 2, topY, 1, gy - topY);

      // Crossbar
      ctx.fillStyle = postColor;
      ctx.fillRect(gl - 3, topY - 3, gr - gl + 6, 5);
      ctx.fillStyle = shadeColor;
      ctx.fillRect(gl - 3, topY + 1, gr - gl + 6, 1);
    }

    _drawEntities(ctx, state) {
      const playerAttacking = state.attacker === 'player';
      const attKit = playerAttacking
        ? { primary: '#e63946', stripe: '#ffffff', shorts: '#ffffff', socks: '#e63946', hair: '#3b2415' }
        : { primary: '#2563eb', stripe: '#ffd93d', shorts: '#1e293b', socks: '#2563eb', hair: '#1e1b18' };

      const gkKit = playerAttacking
        ? { primary: '#f59e0b', trim: '#1e293b', shorts: '#1e293b', gloves: '#ffffff', hair: '#2b1d12' }
        : { primary: '#06d6a0', trim: '#073b4c', shorts: '#0f172a', gloves: '#ffd93d', hair: '#3b2415' };

      // Build depth list so sprites overlap naturally by Y coordinate
      const drawList = [];

      // Keeper
      drawList.push({
        y: state.keeper.y,
        draw: () => this._drawKeeper(ctx, state.keeper, gkKit, state),
      });

      // Crosser
      drawList.push({
        y: state.crosser.y,
        draw: () => this._drawCrosser(ctx, state.crosser, attKit, state),
      });

      // Striker
      drawList.push({
        y: state.striker.y,
        draw: () => this._drawStriker(ctx, state.striker, attKit, state),
      });

      // Ball (drawn in depth order, with shadow always on ground)
      drawList.push({
        y: state.ball.y + 0.5,
        draw: () => this._drawBall(ctx, state.ball, state),
      });

      drawList.sort((a, b) => a.y - b.y);
      for (const item of drawList) {
        item.draw();
      }
    }

    _drawKeeper(ctx, k, kit, state) {
      const x = Math.round(k.x);
      const y = Math.round(k.y);
      const z = Math.round(k.z);
      const isPlayerGK = state.attacker === 'ai';

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      const shadowW = k.diveDir !== 0 && k.diveTimer > 0 ? 24 : 12;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, shadowW, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(x, y - z);

      if (k.diveTimer > 0 && k.diveDir !== 0) {
        // Horizontal full-stretch diving animation!
        const dir = k.diveDir;
        ctx.scale(dir, 1);

        // Speed lines behind dive
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.fillRect(-26, -10, 8, 2);
        ctx.fillRect(-22, -5, 6, 2);

        // Boots & legs trailing
        ctx.fillStyle = '#111827';
        ctx.fillRect(-19, -9, 5, 4);
        ctx.fillRect(-17, -4, 5, 4);
        ctx.fillStyle = kit.shorts;
        ctx.fillRect(-14, -10, 7, 10);

        // Stretched torso
        ctx.fillStyle = kit.primary;
        ctx.fillRect(-7, -11, 14, 11);
        ctx.fillStyle = kit.trim;
        ctx.fillRect(-3, -11, 4, 11);

        // Head
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(6, -12, 7, 7);
        ctx.fillStyle = kit.hair;
        ctx.fillRect(6, -13, 7, 3);

        // Outstretched arms + big glowing gloves!
        ctx.fillStyle = kit.primary;
        ctx.fillRect(11, -13, 9, 4);
        ctx.fillRect(11, -7, 9, 4);
        ctx.fillStyle = kit.gloves;
        ctx.fillRect(19, -15, 6, 6);
        ctx.fillRect(19, -8, 6, 6);
      } else {
        // Standing / sidestepping / upright catch-jump keeper
        const step = Math.abs(k.vx) > 5 ? Math.sin(state.time * 18) * 2 : 0;
        const bounce = k.diveTimer > 0 ? 0 : Math.round(Math.sin(state.time * 7) * 1);
        const jumpArms = k.diveTimer > 0 && k.diveDir === 0;

        // Boots
        ctx.fillStyle = '#111827';
        ctx.fillRect(-6, -3 + Math.round(step), 4, 3);
        ctx.fillRect(2, -3 - Math.round(step), 4, 3);

        // Legs
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-5, -8 + Math.round(step), 3, 5);
        ctx.fillRect(2, -8 - Math.round(step), 3, 5);

        // Shorts
        ctx.fillStyle = kit.shorts;
        ctx.fillRect(-6, -13 + bounce, 12, 6);

        // Jersey
        ctx.fillStyle = kit.primary;
        ctx.fillRect(-7, -23 + bounce, 14, 11);
        ctx.fillStyle = kit.trim;
        ctx.fillRect(-7, -19 + bounce, 14, 3);

        // Arms & Gloves
        ctx.fillStyle = kit.primary;
        if (jumpArms) {
          // Both gloves raised high!
          ctx.fillRect(-10, -33, 4, 12);
          ctx.fillRect(6, -33, 4, 12);
          ctx.fillStyle = kit.gloves;
          ctx.fillRect(-11, -38, 6, 6);
          ctx.fillRect(5, -38, 6, 6);
        } else {
          ctx.fillRect(-11, -22 + bounce, 4, 8);
          ctx.fillRect(7, -22 + bounce, 4, 8);
          ctx.fillStyle = kit.gloves;
          ctx.fillRect(-13, -17 + bounce, 5, 5);
          ctx.fillRect(8, -17 + bounce, 5, 5);
        }

        // Head
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-4, -30 + bounce, 8, 7);
        ctx.fillStyle = kit.hair;
        ctx.fillRect(-5, -32 + bounce, 10, 3);
        // Eyes
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-2, -27 + bounce, 1, 2);
        ctx.fillRect(2, -27 + bounce, 1, 2);
      }

      ctx.restore();

      // Player GK Indicator ("YOU" badge on grass below feet for crisp contrast + dive direction chevron)
      if (isPlayerGK && (state.phase.startsWith('AI_') || state.phase === 'KEEPER_READY')) {
        const badgeY = y + 8;
        ctx.fillStyle = 'rgba(10, 14, 24, 0.9)';
        ctx.fillRect(x - 16, badgeY, 32, 11);
        ctx.strokeStyle = '#38e2ff';
        ctx.lineWidth = 1;
        ctx.strokeRect(x - 16, badgeY, 32, 11);
        ctx.fillStyle = '#38e2ff';
        ctx.font = 'bold 6px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('YOU', x, badgeY + 6);
        ctx.textBaseline = 'alphabetic';

        // Movement / dive direction arrow hint
        if (k.moveDir !== 0 && k.diveTimer <= 0) {
          ctx.fillStyle = '#2ee86c';
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 1.5;
          const ax = x + k.moveDir * 20;
          ctx.beginPath();
          ctx.moveTo(ax, y - 16);
          ctx.lineTo(ax - k.moveDir * 7, y - 21);
          ctx.lineTo(ax - k.moveDir * 7, y - 11);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    _drawCrosser(ctx, c, kit, state) {
      const x = Math.round(c.x);
      const y = Math.round(c.y);

      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 8, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(x, y);

      const kickSwing = c.kickTimer > 0 ? Math.sin((c.kickTimer / 0.35) * Math.PI) * 7 : 0;
      const idle = Math.round(Math.sin(state.time * 6) * 1);

      // Boots & legs
      ctx.fillStyle = '#111827';
      ctx.fillRect(-5 - Math.round(kickSwing), -3 - Math.round(kickSwing * 0.4), 4, 3);
      ctx.fillRect(2, -3, 4, 3);
      ctx.fillStyle = kit.socks;
      ctx.fillRect(-4 - Math.round(kickSwing * 0.6), -8, 3, 5);
      ctx.fillRect(2, -8, 3, 5);

      // Shorts
      ctx.fillStyle = kit.shorts;
      ctx.fillRect(-5, -13 + idle, 10, 6);

      // Striped jersey
      ctx.fillStyle = kit.primary;
      ctx.fillRect(-6, -23 + idle, 12, 10);
      ctx.fillStyle = kit.stripe;
      ctx.fillRect(-3, -23 + idle, 2, 10);
      ctx.fillRect(2, -23 + idle, 2, 10);

      // Arms
      ctx.fillStyle = '#f3c19d';
      ctx.fillRect(-9, -21 + idle, 3, 7);
      ctx.fillRect(6, -21 + idle, 3, 7);

      // Head
      ctx.fillStyle = '#f3c19d';
      ctx.fillRect(-4, -30 + idle, 8, 7);
      ctx.fillStyle = kit.hair;
      ctx.fillRect(-4, -32 + idle, 8, 3);

      ctx.restore();
    }

    _drawStriker(ctx, s, kit, state) {
      const x = Math.round(s.x);
      const y = Math.round(s.y);
      const z = Math.round(s.z);

      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      const shW = Math.max(6, 10 - z * 0.12);
      ctx.beginPath();
      ctx.ellipse(x, y + 2, shW, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(x, y - z);

      if (s.pose === 'volley') {
        // Dramatic mid-air scissor / side volley pose!
        ctx.rotate(-0.35);
        // Supporting leg
        ctx.fillStyle = kit.socks;
        ctx.fillRect(-6, -8, 3, 7);
        ctx.fillStyle = '#111827';
        ctx.fillRect(-7, -2, 4, 3);
        // High kicking leg!
        ctx.fillStyle = kit.socks;
        ctx.fillRect(3, -15, 9, 4);
        ctx.fillStyle = '#ffd93d'; // golden arcade boot flash
        ctx.fillRect(11, -16, 5, 4);

        // Shorts
        ctx.fillStyle = kit.shorts;
        ctx.fillRect(-6, -15, 12, 7);
        // Jersey
        ctx.fillStyle = kit.primary;
        ctx.fillRect(-7, -25, 14, 11);
        ctx.fillStyle = kit.stripe;
        ctx.fillRect(-3, -25, 2, 11);
        ctx.fillRect(2, -25, 2, 11);
        // Arms for balance
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-12, -24, 5, 4);
        ctx.fillRect(7, -23, 5, 4);
        // Head
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-4, -32, 8, 7);
        ctx.fillStyle = kit.hair;
        ctx.fillRect(-4, -34, 8, 3);
      } else if (s.pose === 'header') {
        // Dramatic diving/leaping header pose!
        ctx.rotate(0.28);
        // Trailing legs
        ctx.fillStyle = '#111827';
        ctx.fillRect(-7, -2, 4, 3);
        ctx.fillRect(2, -4, 4, 3);
        ctx.fillStyle = kit.socks;
        ctx.fillRect(-6, -8, 3, 6);
        ctx.fillRect(2, -10, 3, 6);
        // Shorts
        ctx.fillStyle = kit.shorts;
        ctx.fillRect(-6, -15, 12, 7);
        // Jersey
        ctx.fillStyle = kit.primary;
        ctx.fillRect(-7, -26, 14, 11);
        ctx.fillStyle = kit.stripe;
        ctx.fillRect(-3, -26, 2, 11);
        ctx.fillRect(2, -26, 2, 11);
        // Arms pulled back
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-11, -22, 4, 7);
        ctx.fillRect(7, -22, 4, 7);
        // Head thrust forward toward goal!
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-4, -34, 8, 8);
        ctx.fillStyle = kit.hair;
        ctx.fillRect(-4, -36, 8, 3);
      } else if (s.pose === 'celebrate') {
        const jump = Math.round(Math.abs(Math.sin(state.time * 14)) * 7);
        ctx.translate(0, -jump);
        ctx.fillStyle = '#111827';
        ctx.fillRect(-5, -3, 4, 3);
        ctx.fillRect(2, -3, 4, 3);
        ctx.fillStyle = kit.socks;
        ctx.fillRect(-4, -8, 3, 5);
        ctx.fillRect(2, -8, 3, 5);
        ctx.fillStyle = kit.shorts;
        ctx.fillRect(-6, -14, 12, 6);
        ctx.fillStyle = kit.primary;
        ctx.fillRect(-7, -24, 14, 10);
        ctx.fillStyle = kit.stripe;
        ctx.fillRect(-3, -24, 2, 10);
        ctx.fillRect(2, -24, 2, 10);
        // Arms raised in triumph!
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-10, -33, 3, 11);
        ctx.fillRect(7, -33, 3, 11);
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-4, -31, 8, 7);
        ctx.fillStyle = kit.hair;
        ctx.fillRect(-4, -33, 8, 3);
      } else {
        // Ready / running stance (facing UP toward goal, back/number visible!)
        const run = s.moving ? Math.sin(state.time * 18) * 3 : 0;
        const bob = s.moving ? Math.abs(Math.cos(state.time * 18)) * 2 : Math.sin(state.time * 5) * 1;
        ctx.translate(0, -Math.round(bob));

        // Boots
        ctx.fillStyle = '#111827';
        ctx.fillRect(-6, -3 + Math.round(run), 4, 3);
        ctx.fillRect(2, -3 - Math.round(run), 4, 3);

        // Socks
        ctx.fillStyle = kit.socks;
        ctx.fillRect(-5, -9 + Math.round(run), 3, 6);
        ctx.fillRect(2, -9 - Math.round(run), 3, 6);

        // Shorts
        ctx.fillStyle = kit.shorts;
        ctx.fillRect(-6, -15, 12, 7);

        // Jersey (facing goal — classic #9 on back!)
        ctx.fillStyle = kit.primary;
        ctx.fillRect(-7, -26, 14, 11);
        ctx.fillStyle = kit.stripe;
        ctx.fillRect(-4, -26, 2, 11);
        ctx.fillRect(2, -26, 2, 11);

        // Arms
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-10, -24, 3, 8);
        ctx.fillRect(7, -24, 3, 8);

        // Head (back of head)
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-4, -32, 8, 6);
        ctx.fillStyle = kit.hair;
        ctx.fillRect(-5, -34, 10, 5);

        // AI wind-up glint right before AI strikes!
        if (state.phase === 'AI_SHOOT_WINDUP') {
          const pulse = Math.abs(Math.sin(state.time * 28));
          ctx.strokeStyle = `rgba(255, 217, 61, ${0.4 + pulse * 0.6})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, -18, 14 + pulse * 4, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    _drawBall(ctx, b, state) {
      const x = Math.round(b.x);
      const y = Math.round(b.y);
      const z = Math.max(0, b.z);
      const screenY = Math.round(y - z);

      // Fiery arcade shot trail for fast/perfect shots!
      if (b.trail && b.trail.length > 1) {
        for (let i = 0; i < b.trail.length; i++) {
          const p = b.trail[i];
          const alpha = ((i + 1) / b.trail.length) * (b.powered ? 0.65 : 0.3);
          const r = Math.max(1.5, ((i + 1) / b.trail.length) * (b.powered ? 5.5 : 3.5));
          ctx.fillStyle = b.powered
            ? `rgba(255, ${120 + i * 18}, 40, ${alpha})`
            : `rgba(255, 255, 255, ${alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y - p.z, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Ground shadow (scales smaller & lighter the higher the ball is)
      const shadowScale = Math.max(0.35, 1 - z / 150);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.38 * shadowScale})`;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 6 * shadowScale, 3 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ball scales slightly bigger when high in air (classic arcade height cue!)
      const radius = Math.max(4, Math.min(7.5, 4.6 + z * 0.025));

      // White ball sphere
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, screenY, radius, 0, Math.PI * 2);
      ctx.fill();

      // Pixelated black pentagon patches spinning
      const spin = b.spinAngle || 0;
      ctx.fillStyle = '#181e2c';
      const px = Math.round(Math.cos(spin) * (radius * 0.45));
      const py = Math.round(Math.sin(spin) * (radius * 0.45));
      ctx.fillRect(x + px - 1, screenY + py - 1, 2, 2);
      ctx.fillRect(x - px - 1, screenY - py - 1, 2, 2);

      // Outline
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, screenY, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    _drawParticles(ctx, state) {
      for (const p of state.particles) {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
        ctx.fillRect(Math.round(p.x), Math.round(p.y - (p.z || 0)), p.size, p.size);
      }
      ctx.globalAlpha = 1;
    }

    /* ======================================================================
       INTERACTIVE ARROWS & TIMING BAR (RED -> YELLOW -> GREEN)
       ====================================================================== */

    _drawGameplayUI(ctx, state) {
      if (state.phase === 'CROSS_HEIGHT') {
        this._drawCrossHeightArrow(ctx, state);
      } else if (state.phase === 'CROSS_DIR') {
        this._drawCrossDirArrow(ctx, state);
      } else if (state.phase === 'SHOOT_TIMING') {
        this._drawTimingBar(ctx, state);
      } else if (state.phase === 'SHOOT_AIM') {
        this._drawTimingBar(ctx, state, true); // keep locked result briefly visible
        this._drawShootAimArrow(ctx, state);
      }
    }

    // 1) Crosser UP & DOWN arrow (Height & Distance)
    _drawCrossHeightArrow(ctx, state) {
      const val = state.crossHeightVal; // 0..1 (0.5 = green sweet spot)
      const q = 1 - Math.abs(val - 0.5) * 2; // 1 at 0.5, 0 at 0 or 1
      const activeColor = qualityToColor(q);

      // Live dotted preview arc showing height & distance into box!
      ctx.save();
      ctx.strokeStyle = activeColor;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      const previewEndX = 335 - val * 185; // higher/longer goes deeper into box
      const previewPeakZ = 22 + val * 82;
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const px = GEOM.CORNER_X + (previewEndX - GEOM.CORNER_X) * t;
        const py = GEOM.CORNER_Y + (GEOM.PENALTY_SPOT_Y - GEOM.CORNER_Y) * t;
        const pz = 4 * previewPeakZ * t * (1 - t);
        if (i === 0) ctx.moveTo(px, py - pz);
        else ctx.lineTo(px, py - pz);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Vertical UP/DOWN gauge panel on the right side near the crosser
      const gx = 424;
      const gy = 148;
      const gw = 16;
      const gh = 112;

      // Panel backing
      ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
      ctx.fillRect(gx - 28, gy - 22, 74, gh + 40);
      ctx.strokeStyle = '#ffd93d';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx - 28, gy - 22, 74, gh + 40);

      // Title
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 6px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('HEIGHT', gx + 9, gy - 10);

      // Gradient track: Red (top) -> Yellow -> Green (middle) -> Yellow -> Red (bottom)
      for (let py = 0; py < gh; py++) {
        const norm = 1 - py / gh; // 1 at top, 0 at bottom
        const segQ = 1 - Math.abs(norm - 0.5) * 2;
        ctx.fillStyle = qualityToColor(segQ);
        ctx.fillRect(gx, gy + py, gw, 1);
      }

      // Sweet spot ticks
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(gx - 3, gy + Math.round(gh * 0.5) - 1, gw + 6, 2);

      // Track border
      ctx.strokeStyle = '#0b0e17';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx, gy, gw, gh);

      // Oscillating UP/DOWN Arrow indicator!
      const arrowY = gy + Math.round((1 - val) * gh);
      const movingUp = state.crossHeightDir > 0;

      // Horizontal pointer arrow into track
      ctx.fillStyle = activeColor;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx - 2, arrowY);
      ctx.lineTo(gx - 15, arrowY - 7);
      ctx.lineTo(gx - 15, arrowY - 3);
      ctx.lineTo(gx - 24, arrowY - 3);
      ctx.lineTo(gx - 24, arrowY + 3);
      ctx.lineTo(gx - 15, arrowY + 3);
      ctx.lineTo(gx - 15, arrowY + 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Up/Down motion arrows beside gauge
      ctx.fillStyle = movingUp ? activeColor : '#475569';
      ctx.beginPath();
      ctx.moveTo(gx + gw + 9, gy + 6);
      ctx.lineTo(gx + gw + 4, gy + 15);
      ctx.lineTo(gx + gw + 14, gy + 15);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = !movingUp ? activeColor : '#475569';
      ctx.beginPath();
      ctx.moveTo(gx + gw + 9, gy + gh - 6);
      ctx.lineTo(gx + gw + 4, gy + gh - 15);
      ctx.lineTo(gx + gw + 14, gy + gh - 15);
      ctx.closePath();
      ctx.fill();

      // Labels for shot type hint (HEADER vs VOLLEY)
      ctx.fillStyle = '#9aa7c7';
      ctx.font = 'bold 5px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('HI', gx + gw + 9, gy + 24);
      ctx.fillText('LO', gx + gw + 9, gy + gh - 20);
      ctx.fillStyle = '#ffd93d';
      ctx.fillText('SPACE', gx + 9, gy + gh + 12);
    }

    // 2) Crosser LEFT & RIGHT arrow (Direction)
    _drawCrossDirArrow(ctx, state) {
      const val = state.crossDirVal; // 0..1 (0.5 = center green right onto striker)
      const q = 1 - Math.abs(val - 0.5) * 2;
      const activeColor = qualityToColor(q);

      // Sweeping directional arrow originating from the ball at the corner into the box!
      const ox = GEOM.CORNER_X - 6;
      const oy = GEOM.CORNER_Y + 2;
      // Angle sweeps from upper-left (near goal line) to lower-left (edge of penalty box)
      // Base angle pointing to penalty spot ~(240, 212) from (448, 122) is atan2(90, -208) ≈ 2.73 rad
      const baseAngle = Math.atan2(GEOM.PENALTY_SPOT_Y - oy, GEOM.PENALTY_SPOT_X - ox);
      const spread = 0.55; // radians each side
      const angle = baseAngle + (val - 0.5) * 2 * spread;

      // Draw curved color-coded sweep fan (Red -> Yellow -> Green -> Yellow -> Red)
      const fanR = 64;
      const steps = 28;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const a0 = baseAngle + (t0 - 0.5) * 2 * spread;
        const a1 = baseAngle + (t1 - 0.5) * 2 * spread;
        const mid = (t0 + t1) / 2;
        const segQ = 1 - Math.abs(mid - 0.5) * 2;
        ctx.strokeStyle = qualityToColor(segQ);
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(ox, oy, fanR, a0, a1);
        ctx.stroke();
      }

      // Bold sweeping directional arrow in Red/Yellow/Green!
      this._drawRetroArrow(ctx, ox, oy, angle, 78, activeColor);

      // Horizontal LEFT/RIGHT indicator bar panel at bottom-right so L/R switch is crystal clear!
      const bx = 304;
      const by = 294;
      const bw = 152;
      const bh = 16;

      ctx.fillStyle = 'rgba(10, 14, 24, 0.9)';
      ctx.fillRect(bx - 10, by - 22, bw + 20, 56);
      ctx.strokeStyle = '#ffd93d';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx - 10, by - 22, bw + 20, 56);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 6px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('LEFT / RIGHT DIR', bx + bw / 2, by - 10);

      for (let px = 0; px < bw; px++) {
        const norm = px / bw;
        const segQ = 1 - Math.abs(norm - 0.5) * 2;
        ctx.fillStyle = qualityToColor(segQ);
        ctx.fillRect(bx + px, by, 1, bh);
      }
      ctx.strokeStyle = '#0b0e17';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);

      // Moving Left/Right marker triangle
      const mx = bx + Math.round(val * bw);
      ctx.fillStyle = activeColor;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mx, by - 1);
      ctx.lineTo(mx - 6, by - 8);
      ctx.lineTo(mx + 6, by - 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(mx - 1, by, 3, bh);

      ctx.fillStyle = '#ffd93d';
      ctx.font = 'bold 5px "Press Start 2P", monospace';
      ctx.fillText('PRESS SPACE TO CROSS!', bx + bw / 2, by + bh + 12);
    }

    // 3) Shooter TIMING BAR (Red -> Yellow -> Green -> Yellow -> Red)
    _drawTimingBar(ctx, state, locked = false) {
      const bw = 216;
      const bh = 18;
      const bx = Math.round((W - bw) / 2);
      const by = 298;

      // Backing card
      ctx.fillStyle = 'rgba(10, 14, 24, 0.92)';
      ctx.fillRect(bx - 14, by - 22, bw + 28, 58);
      ctx.strokeStyle = locked ? '#2ee86c' : '#ffd93d';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx - 14, by - 22, bw + 28, 58);

      // Header label
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 7px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      const label = state.shotType === 'header' ? 'HEADER TIMING!' : 'VOLLEY TIMING!';
      ctx.fillText(locked ? `${label} LOCKED` : label, W / 2, by - 9);

      // Red -> Yellow -> Green -> Yellow -> Red gradient bar
      // Width of green sweet spot slightly influenced by cross quality!
      const greenBonus = state.crossQuality * 0.12;
      for (let px = 0; px < bw; px++) {
        const norm = px / bw;
        const dist = Math.abs(norm - 0.5) * 2; // 0 at center, 1 at edge
        const adjQ = Math.max(0, Math.min(1, 1 - Math.max(0, dist - greenBonus) / (1 - greenBonus)));
        ctx.fillStyle = qualityToColor(adjQ);
        ctx.fillRect(bx + px, by, 1, bh);
      }

      // Center perfect tick
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(bx + bw / 2 - 1, by - 2, 2, bh + 4);

      ctx.strokeStyle = '#0b0e17';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);

      // Cursor bar
      const cursorVal = locked ? state.shootTimingLocked : state.shootTimingVal;
      const cx = bx + Math.round(cursorVal * bw);
      ctx.fillStyle = '#000000';
      ctx.fillRect(cx - 4, by - 4, 8, bh + 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 2, by - 2, 4, bh + 4);

      // Prompt below
      ctx.fillStyle = '#ffd93d';
      ctx.font = 'bold 5px "Press Start 2P", monospace';
      ctx.fillText(locked ? 'NOW AIM YOUR SHOT!' : 'HIT GREEN WITH SPACE!', W / 2, by + bh + 12);
    }

    // 4) Shooter AIM ARROW (Sweeping toward goal, Red -> Yellow -> Green!)
    _drawShootAimArrow(ctx, state) {
      const sx = state.striker.x;
      const sy = state.striker.y - state.striker.z - 10;
      const val = state.shootAimVal; // 0..1 across goal + wide margins

      const aimInfo = state.getAimInfo(val);
      const activeColor = qualityToColor(aimInfo.quality);

      // Arc radius in front of striker
      const arcR = 56;
      const leftAngle = Math.atan2(GEOM.GOAL_LINE_Y - sy, GEOM.GOAL_LEFT - 42 - sx);
      const rightAngle = Math.atan2(GEOM.GOAL_LINE_Y - sy, GEOM.GOAL_RIGHT + 42 - sx);

      // Draw color-coded arc showing RED (wide miss), YELLOW (center/edge), GREEN (corners!)
      const steps = 42;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const a0 = leftAngle + (rightAngle - leftAngle) * t0;
        const a1 = leftAngle + (rightAngle - leftAngle) * t1;
        const midInfo = state.getAimInfo((t0 + t1) / 2);
        ctx.strokeStyle = qualityToColor(midInfo.quality);
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(sx, sy, arcR, a0, a1);
        ctx.stroke();
      }

      // Target reticle preview along the goal mouth
      const targetScreenX = aimInfo.targetX;
      const targetScreenY = GEOM.GOAL_LINE_Y - aimInfo.targetZ;
      ctx.save();
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(targetScreenX, targetScreenY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Reticle crosshair at goal
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(targetScreenX, targetScreenY, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Big bold retro Aim Arrow pointing along current aim angle
      const curAngle = leftAngle + (rightAngle - leftAngle) * val;
      this._drawRetroArrow(ctx, sx, sy, curAngle, 68, activeColor);

      // Label pill above striker
      ctx.fillStyle = 'rgba(10, 14, 24, 0.9)';
      ctx.fillRect(W / 2 - 64, 256, 128, 16);
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(W / 2 - 64, 256, 128, 16);
      ctx.fillStyle = activeColor;
      ctx.font = 'bold 6px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AIM SHOT — SPACE!', W / 2, 264);
      ctx.textBaseline = 'alphabetic';
    }

    _drawRetroArrow(ctx, ox, oy, angle, length, color) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(angle);

      // Thick arcade arrow with crisp black pixel outline
      ctx.fillStyle = color;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(10, -4);
      ctx.lineTo(length - 16, -4);
      ctx.lineTo(length - 16, -11);
      ctx.lineTo(length, 0);
      ctx.lineTo(length - 16, 11);
      ctx.lineTo(length - 16, 4);
      ctx.lineTo(10, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner white highlight
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(14, -2, Math.max(4, length - 34), 2);

      ctx.restore();
    }

    _drawFloaters(ctx, state) {
      for (const f of state.floaters) {
        const alpha = Math.min(1, f.life / 0.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `bold ${f.size || 8}px "Press Start 2P", monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000000';
        ctx.fillText(f.text, Math.round(f.x) + 2, Math.round(f.y) + 2);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, Math.round(f.x), Math.round(f.y));
        ctx.restore();
      }
    }

    _drawBanner(ctx, state) {
      if (!state.banner || state.banner.timer <= 0) return;
      const b = state.banner;
      const scale = b.timer > b.maxTimer - 0.15
        ? 0.6 + ((b.maxTimer - b.timer) / 0.15) * 0.4
        : 1;

      ctx.save();
      ctx.translate(W / 2, 168);
      ctx.scale(scale, scale);

      // Ribbon bar
      ctx.fillStyle = 'rgba(9, 13, 22, 0.9)';
      ctx.fillRect(-175, -24, 350, 50);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 3;
      ctx.strokeRect(-175, -24, 350, 50);

      // Main headline
      ctx.font = 'bold 16px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000000';
      ctx.fillText(b.title, 3, -4);
      ctx.fillStyle = b.color;
      ctx.fillText(b.title, 0, -7);

      // Subtext
      if (b.sub) {
        ctx.font = 'bold 7px "Press Start 2P", monospace';
        ctx.fillStyle = '#f4f7ff';
        ctx.fillText(b.sub, 0, 14);
      }

      ctx.restore();
    }

    _drawScoreboard(ctx, state) {
      // Bar background
      ctx.fillStyle = '#0c1120';
      ctx.fillRect(0, 0, W, GEOM.HUD_H);
      ctx.fillStyle = '#2d3a5e';
      ctx.fillRect(0, GEOM.HUD_H - 2, W, 2);

      // PLAYER (Left)
      const pAtt = state.attacker === 'player';
      ctx.fillStyle = '#ff3b4a';
      ctx.fillRect(8, 7, 10, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(11, 7, 2, 10);
      ctx.fillRect(15, 7, 2, 10);

      ctx.font = 'bold 8px "Press Start 2P", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('YOU', 23, 6);

      // Role pill
      ctx.fillStyle = pAtt ? '#2ee86c' : '#38e2ff';
      ctx.font = 'bold 6px "Press Start 2P", monospace';
      ctx.fillText(pAtt ? 'SHOOTER' : 'KEEPER', 23, 19);

      // Player 3 lives (hearts)
      for (let i = 0; i < 3; i++) {
        const alive = i < state.playerLives;
        const flash = state.playerLifeFlash > 0 && i === state.playerLives;
        this._drawHeart(ctx, 88 + i * 16, 10, alive, flash, state.time);
      }

      // CENTER: Difficulty & Turn badge (or FORFEIT badge!)
      const isForfeit = state.phase && state.phase.startsWith('FORFEIT_');
      ctx.fillStyle = isForfeit ? '#4c0b16' : '#18223d';
      ctx.fillRect(190, 4, 100, 24);
      ctx.strokeStyle = isForfeit ? '#ff3b4a' : '#ffd93d';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(190, 4, 100, 24);

      ctx.textAlign = 'center';
      ctx.fillStyle = isForfeit ? '#ff3b4a' : '#ffd93d';
      ctx.font = 'bold 7px "Press Start 2P", monospace';
      ctx.fillText(isForfeit ? 'FORFEIT!' : state.difficulty.toUpperCase(), 240, 8);
      ctx.fillStyle = isForfeit ? '#ffd93d' : '#9aa7c7';
      ctx.font = 'bold 5px "Press Start 2P", monospace';
      ctx.fillText(isForfeit ? 'HIT THE BUM!' : `SHOT #${state.shotCount}`, 240, 19);

      // CPU (Right)
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(W - 18, 7, 10, 10);
      ctx.fillStyle = '#ffd93d';
      ctx.fillRect(W - 15, 7, 2, 10);
      ctx.fillRect(W - 11, 7, 2, 10);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px "Press Start 2P", monospace';
      ctx.fillText('CPU', W - 23, 6);

      ctx.fillStyle = !pAtt ? '#2ee86c' : '#f59e0b';
      ctx.font = 'bold 6px "Press Start 2P", monospace';
      ctx.fillText(!pAtt ? 'SHOOTER' : 'KEEPER', W - 23, 19);

      // CPU 3 lives (hearts)
      for (let i = 0; i < 3; i++) {
        const alive = i < state.aiLives;
        const flash = state.aiLifeFlash > 0 && i === state.aiLives;
        this._drawHeart(ctx, W - 102 - (2 - i) * 16, 10, alive, flash, state.time);
      }
    }

    _drawHeart(ctx, x, y, alive, flash, time) {
      const showWhite = flash && Math.floor(time * 20) % 2 === 0;
      const color = showWhite ? '#ffffff' : alive ? '#ff3b4a' : '#26304d';
      const hi = alive ? '#ff8fa3' : '#354166';

      // Crisp 11x10 pixel heart
      ctx.fillStyle = color;
      ctx.fillRect(x + 1, y, 3, 2);
      ctx.fillRect(x + 6, y, 3, 2);
      ctx.fillRect(x, y + 1, 10, 3);
      ctx.fillRect(x + 1, y + 4, 8, 2);
      ctx.fillRect(x + 2, y + 6, 6, 2);
      ctx.fillRect(x + 4, y + 8, 2, 1);

      if (alive) {
        ctx.fillStyle = hi;
        ctx.fillRect(x + 2, y + 1, 2, 2);
      }
    }

    /* ======================================================================
       FIRST-PERSON RED ASS FORFEIT VIEW (PENALTY SPOT LOOKING AT GOAL LINE)
       ====================================================================== */
    _renderFirstPersonForfeit(ctx, state) {
      const f = state.forfeit;

      // 1) Twilight arcade stadium sky & glowing floodlights
      const skyGrad = ctx.createLinearGradient(0, GEOM.HUD_H, 0, 126);
      skyGrad.addColorStop(0, '#0f162b');
      skyGrad.addColorStop(1, '#1e2c52');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, GEOM.HUD_H, W, 94);

      // Left & Right floodlight towers
      this._drawFloodlight(ctx, 52, 42);
      this._drawFloodlight(ctx, W - 52, 42);

      // Stadium stands behind goal (y = 86..122)
      ctx.fillStyle = '#1c2540';
      ctx.fillRect(0, 86, W, 36);
      ctx.fillStyle = '#253154';
      ctx.fillRect(0, 96, W, 12);
      ctx.fillStyle = '#192138';
      ctx.fillRect(0, 108, W, 14);

      // Animated pixel spectators
      const cheer = state.crowdCheerTimer > 0 ? 1 : 0;
      for (const s of this.crowd) {
        const sy = s.y + 46;
        const speed = cheer ? 16 : 3.8;
        const amp = cheer ? 3 : 0.8;
        const bounce = Math.round(Math.abs(Math.sin(state.time * speed + s.phase)) * amp);
        ctx.fillStyle = s.shirt;
        ctx.fillRect(s.x, sy + 3 - bounce, 6, 5);
        ctx.fillStyle = s.skin;
        ctx.fillRect(s.x + 1, sy - bounce, 4, 3);
      }

      // Retro ad hoardings (y = 122..136)
      const boards = [
        { text: 'RED ASS FINALE', bg: '#c9182b', fg: '#ffd93d' },
        { text: 'PENALTY SPOT', bg: '#1d4ed8', fg: '#ffffff' },
        { text: 'TARGET: BUM!', bg: '#15803d', fg: '#ffd93d' },
        { text: "NO MERCY '94", bg: '#111827', fg: '#38e2ff' },
      ];
      const bw = W / boards.length;
      boards.forEach((b, i) => {
        const bx = Math.round(i * bw);
        ctx.fillStyle = b.bg;
        ctx.fillRect(bx, 122, Math.ceil(bw), 14);
        ctx.fillStyle = '#090d16';
        ctx.fillRect(bx, 122, Math.ceil(bw), 1);
        ctx.fillRect(bx, 135, Math.ceil(bw), 1);
        ctx.fillRect(bx, 122, 1, 14);
        ctx.fillStyle = b.fg;
        ctx.font = 'bold 6px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.text, bx + bw / 2, 129);
      });
      ctx.textBaseline = 'alphabetic';

      // 2) First-person perspective grass pitch (stripes widen near camera!)
      const bands = [136, 148, 162, 179, 198, 222, 250, 284, 322, 360];
      for (let i = 0; i < bands.length - 1; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#2b9348' : '#237c3b';
        ctx.fillRect(0, bands[i], W, bands[i + 1] - bands[i]);
      }

      // Perspective white pitch markings
      const goalY = 198;
      ctx.strokeStyle = 'rgba(248, 255, 248, 0.9)';
      ctx.lineWidth = 3;
      // Goal line
      ctx.beginPath();
      ctx.moveTo(0, goalY);
      ctx.lineTo(W, goalY);
      ctx.stroke();

      // Perspective 6-yard box
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(76, goalY);
      ctx.lineTo(14, 266);
      ctx.lineTo(W - 14, 266);
      ctx.lineTo(W - 76, goalY);
      ctx.stroke();

      // Penalty spot white disc in foreground!
      ctx.fillStyle = '#f8fff8';
      ctx.beginPath();
      ctx.ellipse(240, 316, 18, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3) Towering Perspective Goal (Back Net)
      const gl = 94;
      const gr = 386;
      const topY = 92;
      const backL = 122;
      const backR = 358;
      const backTopY = 108;
      const backBotY = 178;

      const ripple = state.netRipple > 0 ? Math.sin(state.time * 40) * state.netRipple * 6 : 0;

      // Net floor shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.beginPath();
      ctx.moveTo(gl, goalY);
      ctx.lineTo(backL, backBotY);
      ctx.lineTo(backR, backBotY);
      ctx.lineTo(gr, goalY);
      ctx.closePath();
      ctx.fill();

      // Translucent net fill
      ctx.fillStyle = 'rgba(225, 240, 255, 0.14)';
      ctx.fillRect(backL, backTopY, backR - backL, backBotY - backTopY);

      // Back net mesh
      ctx.strokeStyle = 'rgba(240, 248, 255, 0.45)';
      ctx.lineWidth = 1;
      for (let x = backL; x <= backR; x += 10) {
        const dist = Math.abs(x - state.netHitX);
        const lr = dist < 56 ? ripple * (1 - dist / 56) : 0;
        ctx.beginPath();
        ctx.moveTo(x, backTopY);
        ctx.quadraticCurveTo(x + lr, (backTopY + backBotY) / 2, x, backBotY);
        ctx.stroke();
      }
      for (let y = backTopY; y <= backBotY; y += 9) {
        ctx.beginPath();
        ctx.moveTo(backL, y);
        ctx.quadraticCurveTo(state.netHitX, y + ripple * 0.7, backR, y);
        ctx.stroke();
      }
      // Side nets & roof net
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        ctx.beginPath();
        ctx.moveTo(gl, topY + t * (goalY - topY));
        ctx.lineTo(backL, backTopY + t * (backBotY - backTopY));
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(gr, topY + t * (goalY - topY));
        ctx.lineTo(backR, backTopY + t * (backBotY - backTopY));
        ctx.stroke();
      }
      for (let x = gl; x <= gr; x += 16) {
        const u = (x - gl) / (gr - gl);
        ctx.beginPath();
        ctx.moveTo(x, topY);
        ctx.lineTo(backL + u * (backR - backL), backTopY);
        ctx.stroke();
      }

      // Front goalposts & crossbar
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(gl - 4, topY - 4, 8, goalY - topY + 4);
      ctx.fillRect(gr - 4, topY - 4, 8, goalY - topY + 4);
      ctx.fillRect(gl - 4, topY - 4, gr - gl + 8, 8);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(gl + 3, topY, 2, goalY - topY);
      ctx.fillRect(gr + 3, topY, 2, goalY - topY);
      ctx.fillRect(gl - 4, topY + 3, gr - gl + 8, 2);

      // 4) If ball already passed goal line into net, draw ball BEHIND loser
      const ballPastLoser = f.ballT > 1.0 && f.outcome === 'miss';
      if (ballPastLoser) {
        this._drawFPBall(ctx, state);
      }

      // 5) Draw THE LOSER lined up on the goal line facing backwards!
      this._drawForfeitLoser(ctx, state);

      // 6) Particles
      this._drawParticles(ctx, state);

      // 7) First-Person Ball (in front of loser) & Kicking Boot
      if (!ballPastLoser) {
        this._drawFPBall(ctx, state);
      }
      this._drawFPBoot(ctx, state);

      // 8) First-Person Arrow & Timing Bar Gauges (Red -> Yellow -> Green!)
      this._drawForfeitUI(ctx, state);
    }

    _drawFloodlight(ctx, x, y) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(x - 3, y + 10, 6, 42);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x - 16, y, 32, 12);
      ctx.fillStyle = '#fef9c3';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(x - 13 + i * 7, y + 3, 5, 6);
      }
      // Subtle light beam cone
      ctx.fillStyle = 'rgba(254, 249, 195, 0.05)';
      ctx.beginPath();
      ctx.moveTo(x - 14, y + 12);
      ctx.lineTo(x + 14, y + 12);
      ctx.lineTo(x + 80, 210);
      ctx.lineTo(x - 80, 210);
      ctx.closePath();
      ctx.fill();
    }

    _drawForfeitLoser(ctx, state) {
      const f = state.forfeit;
      const loserIsCPU = f.loser === 'ai';
      const kit = loserIsCPU
        ? { primary: '#2563eb', stripe: '#ffd93d', shorts: '#1e293b', socks: '#2563eb', hair: '#1e1b18', label: 'CPU' }
        : { primary: '#e63946', stripe: '#ffffff', shorts: '#ffffff', socks: '#e63946', hair: '#3b2415', label: 'YOU' };

      const baseX = 240 + (f.loserOffsetX || 0);
      const baseY = 198;
      const jumpY = f.loserJumpY || 0;
      const tremble = f.loserPose === 'brace' ? Math.round(Math.sin(state.time * 28) * 1.2) : 0;

      // Ground shadow on goal line
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.ellipse(baseX, baseY + 2, Math.max(10, 20 - jumpY * 0.25), 5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(Math.round(baseX + tremble), Math.round(baseY - jumpY));

      if (f.loserPose === 'hit') {
        // DIRECT HIT!! Leaping wildly grabbing glowing RED backside!
        const flashRed = Math.floor(state.time * 22) % 2 === 0;
        // Flailing boots & legs
        ctx.fillStyle = '#111827';
        ctx.fillRect(-16, -6, 8, 6);
        ctx.fillRect(8, -10, 8, 6);
        ctx.fillStyle = kit.socks;
        ctx.fillRect(-14, -18, 6, 12);
        ctx.fillRect(8, -22, 6, 12);

        // GLOWING RED ASS shorts!
        ctx.fillStyle = flashRed ? '#ff2438' : '#ff6b6b';
        ctx.fillRect(-16, -38, 32, 20);
        // Comic sore glow ring
        ctx.strokeStyle = '#ffd93d';
        ctx.lineWidth = 2;
        ctx.strokeRect(-16, -38, 32, 20);

        // Jersey arching up
        ctx.fillStyle = kit.primary;
        ctx.fillRect(-15, -58, 30, 22);
        ctx.fillStyle = kit.stripe;
        ctx.fillRect(-7, -58, 4, 22);
        ctx.fillRect(4, -58, 4, 22);

        // Hands clutching backside!
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-20, -34, 8, 8);
        ctx.fillRect(12, -34, 8, 8);

        // Head looking back shocked
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-9, -71, 18, 13);
        ctx.fillStyle = kit.hair;
        ctx.fillRect(-10, -75, 20, 6);
        // Shocked eyes & O-mouth
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-5, -67, 3, 3);
        ctx.fillRect(3, -67, 3, 3);
        ctx.fillRect(-2, -62, 4, 4);

        // Orbiting cartoon stars!
        for (let i = 0; i < 3; i++) {
          const ang = state.time * 8 + (i * Math.PI * 2) / 3;
          const sx = Math.round(Math.cos(ang) * 20);
          const sy = -78 + Math.round(Math.sin(ang) * 5);
          ctx.fillStyle = '#ffd93d';
          ctx.fillRect(sx - 2, sy - 2, 4, 4);
        }
      } else if (f.loserPose === 'escaped') {
        // MISSED! Spins around facing camera laughing & waving!
        const hop = Math.round(Math.abs(Math.sin(state.time * 12)) * 6);
        ctx.translate(0, -hop);

        ctx.fillStyle = '#111827';
        ctx.fillRect(-11, -5, 7, 5);
        ctx.fillRect(4, -5, 7, 5);
        ctx.fillStyle = kit.socks;
        ctx.fillRect(-10, -16, 6, 11);
        ctx.fillRect(4, -16, 6, 11);
        ctx.fillStyle = kit.shorts;
        ctx.fillRect(-13, -29, 26, 13);
        ctx.fillStyle = kit.primary;
        ctx.fillRect(-14, -51, 28, 22);
        ctx.fillStyle = kit.stripe;
        ctx.fillRect(-6, -51, 4, 22);
        ctx.fillRect(3, -51, 4, 22);
        // Raised taunting arms!
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-21, -64, 7, 18);
        ctx.fillRect(14, -64, 7, 18);
        // Happy laughing face
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-9, -64, 18, 13);
        ctx.fillStyle = kit.hair;
        ctx.fillRect(-10, -68, 20, 6);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-5, -60, 3, 2);
        ctx.fillRect(2, -60, 3, 2);
        ctx.fillRect(-4, -55, 8, 3);
      } else {
        // BRACING / FACING BACKWARDS ON GOAL LINE (Bent forward holding knees, bum presented!)
        // Boots planted wide
        ctx.fillStyle = '#111827';
        ctx.fillRect(-15, -5, 8, 5);
        ctx.fillRect(7, -5, 8, 5);

        // Socks & calves
        ctx.fillStyle = kit.socks;
        ctx.fillRect(-14, -17, 7, 12);
        ctx.fillRect(7, -17, 7, 12);
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-13, -24, 6, 7);
        ctx.fillRect(7, -24, 6, 7);

        // Hands gripping knees from sides
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-18, -26, 5, 7);
        ctx.fillRect(13, -26, 5, 7);

        // Back of jersey (bent forward slightly below shoulders)
        ctx.fillStyle = kit.primary;
        ctx.fillRect(-15, -52, 30, 22);
        ctx.fillStyle = kit.stripe;
        ctx.fillRect(-7, -52, 4, 22);
        ctx.fillRect(4, -52, 4, 22);

        // Back of head (facing AWAY into the net!)
        ctx.fillStyle = '#f3c19d';
        ctx.fillRect(-8, -62, 16, 10);
        ctx.fillStyle = kit.hair;
        ctx.fillRect(-9, -65, 18, 9);

        // Prominent shorts / backside (TARGET BUM CENTER at y = -32 -> world y = 166!)
        ctx.fillStyle = kit.shorts;
        ctx.fillRect(-16, -40, 32, 18);
        // Subtle seam & highlight so the rear view reads unmistakably!
        ctx.fillStyle = loserIsCPU ? '#0f172a' : '#cbd5e1';
        ctx.fillRect(-1, -39, 2, 16);
        ctx.fillStyle = loserIsCPU ? '#334155' : '#f1f5f9';
        ctx.fillRect(-13, -38, 10, 4);
        ctx.fillRect(3, -38, 10, 4);

        // Nervous animated sweat drop!
        const sweatY = -62 + ((state.time * 24) % 14);
        ctx.fillStyle = '#38e2ff';
        ctx.fillRect(12, Math.round(sweatY), 3, 5);
      }

      ctx.restore();

      // Subtle pulsing target zone ring on the bum while aiming!
      if (
        f.loserPose === 'brace' &&
        (state.phase === 'FORFEIT_AIM_LR' || state.phase === 'FORFEIT_AIM_UD' || state.phase === 'FORFEIT_POWER')
      ) {
        const pulse = 1 + Math.sin(state.time * 10) * 0.12;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 59, 74, 0.75)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(240, 166, 14 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Label tag under feet ("CPU" or "YOU")
      ctx.fillStyle = 'rgba(10, 14, 24, 0.85)';
      ctx.fillRect(baseX - 18, baseY + 6, 36, 11);
      ctx.strokeStyle = loserIsCPU ? '#ffd93d' : '#ff3b4a';
      ctx.lineWidth = 1;
      ctx.strokeRect(baseX - 18, baseY + 6, 36, 11);
      ctx.fillStyle = loserIsCPU ? '#ffd93d' : '#ff3b4a';
      ctx.font = 'bold 6px "Press Start 2P", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(kit.label, baseX, baseY + 12);
      ctx.textBaseline = 'alphabetic';
    }

    _drawFPBall(ctx, state) {
      const f = state.forfeit;
      const t = Math.max(0, f.ballT);
      // Perspective scale: huge at penalty spot (t=0 -> r=22), small at goal line (t=1 -> r=6.5)
      const persp = 1 / (1 + t * 2.45);
      const radius = Math.max(4.5, 22 * persp);

      const bx = f.ballX;
      const by = f.ballY;
      const groundY = f.ballGroundY;

      // Ground shadow
      const heightAboveGround = Math.max(0, groundY - by);
      const shScale = Math.max(0.35, 1 - heightAboveGround / 120);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.42 * shScale})`;
      ctx.beginPath();
      ctx.ellipse(bx, groundY + radius * 0.5, radius * 1.05 * shScale, Math.max(2, radius * 0.34 * shScale), 0, 0, Math.PI * 2);
      ctx.fill();

      // Shot trail
      if (f.trail && f.trail.length > 1) {
        for (let i = 0; i < f.trail.length; i++) {
          const p = f.trail[i];
          const a = ((i + 1) / f.trail.length) * (f.powered ? 0.65 : 0.32);
          ctx.fillStyle = f.powered ? `rgba(255, ${100 + i * 20}, 40, ${a})` : `rgba(255, 255, 255, ${a})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(2, p.r * 0.72), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Main ball body
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, by, radius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle shaded lower crescent
      ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.beginPath();
      ctx.arc(bx + radius * 0.12, by + radius * 0.16, radius * 0.85, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.fill();

      // Classic spinning pentagon patches
      const spin = f.ballSpin || 0;
      ctx.fillStyle = '#181e2c';
      const pSize = Math.max(2, Math.round(radius * 0.36));
      for (let i = 0; i < 3; i++) {
        const ang = spin + (i * Math.PI * 2) / 3;
        const px = Math.round(bx + Math.cos(ang) * radius * 0.48);
        const py = Math.round(by + Math.sin(ang) * radius * 0.42);
        ctx.fillRect(px - Math.floor(pSize / 2), py - Math.floor(pSize / 2), pSize, pSize);
      }

      // Crisp retro outline
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = radius > 12 ? 2 : 1;
      ctx.beginPath();
      ctx.arc(bx, by, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    _drawFPBoot(ctx, state) {
      const f = state.forfeit;
      if (!f.kickAnim || f.kickAnim <= 0) return;

      // Chunky first-person retro football boot swinging from bottom-right!
      const prog = 1 - f.kickAnim / 0.32;
      const swing = Math.sin(prog * Math.PI);
      const bx = 305 - swing * 72;
      const by = 372 - swing * 60;

      ctx.save();
      ctx.translate(Math.round(bx), Math.round(by));
      ctx.rotate(-0.35 - swing * 0.3);

      // Leg & sock
      const shooterIsPlayer = f.shooter === 'player';
      ctx.fillStyle = shooterIsPlayer ? '#e63946' : '#2563eb';
      ctx.fillRect(10, 6, 22, 48);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(10, 14, 22, 5);

      // Boot body
      ctx.fillStyle = '#111827';
      ctx.fillRect(-18, -10, 44, 24);
      // Retro stripe on boot
      ctx.fillStyle = '#ffd93d';
      ctx.fillRect(-8, -4, 18, 5);
      // Studs
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-16, 14, 5, 5);
      ctx.fillRect(-4, 14, 5, 5);
      ctx.fillRect(8, 14, 5, 5);

      ctx.restore();
    }

    _drawForfeitUI(ctx, state) {
      const f = state.forfeit;
      const phase = state.phase;

      // Top callout badge for who is kicking
      if (phase === 'FORFEIT_INTRO' || phase === 'FORFEIT_AIM_LR' || phase === 'FORFEIT_AIM_UD' || phase === 'FORFEIT_POWER') {
        const isAI = f.shooter === 'ai';
        ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
        ctx.fillRect(102, 40, 276, 20);
        ctx.strokeStyle = isAI ? '#ff3b4a' : '#ffd93d';
        ctx.lineWidth = 2;
        ctx.strokeRect(102, 40, 276, 20);
        ctx.fillStyle = isAI ? '#ff3b4a' : '#ffd93d';
        ctx.font = 'bold 7px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          isAI ? 'CPU SHOOTING AT YOUR BUM!' : 'RED ASS FORFEIT — HIT THE BUM!',
          240,
          50
        );
        ctx.textBaseline = 'alphabetic';
      }

      // 1) Horizontal LEFT/RIGHT Aim Arrow (Red -> Yellow -> Green -> Yellow -> Red)
      if (phase === 'FORFEIT_AIM_LR' || phase === 'FORFEIT_AIM_UD' || phase === 'FORFEIT_POWER') {
        const locked = phase !== 'FORFEIT_AIM_LR';
        const val = locked ? f.aimLRLocked : f.aimLRVal;
        const q = 1 - Math.abs(val - 0.5) * 2;
        const activeColor = qualityToColor(q);
        const aimX = 112 + val * 256; // 0.5 -> 240 (dead center on bum!)

        // Live vertical aim sightline across the goal!
        ctx.save();
        ctx.strokeStyle = activeColor;
        ctx.globalAlpha = locked ? 0.5 : 0.8;
        ctx.lineWidth = locked ? 1.5 : 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(aimX, 94);
        ctx.lineTo(aimX, 224);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        if (!locked) {
          // Horizontal Left/Right gauge bar right below the goal line!
          const bx = 112;
          const by = 228;
          const bw = 256;
          const bh = 16;

          ctx.fillStyle = 'rgba(10, 14, 24, 0.9)';
          ctx.fillRect(bx - 12, by - 20, bw + 24, 54);
          ctx.strokeStyle = '#ffd93d';
          ctx.lineWidth = 2;
          ctx.strokeRect(bx - 12, by - 20, bw + 24, 54);

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 6px "Press Start 2P", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('AIM LEFT / RIGHT', 240, by - 8);

          for (let px = 0; px < bw; px++) {
            const norm = px / bw;
            const segQ = 1 - Math.abs(norm - 0.5) * 2;
            ctx.fillStyle = qualityToColor(segQ);
            ctx.fillRect(bx + px, by, 1, bh);
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(239, by - 2, 2, bh + 4);
          ctx.strokeStyle = '#0b0e17';
          ctx.lineWidth = 2;
          ctx.strokeRect(bx, by, bw, bh);

          // Bold pointing arrow right on the bar
          const mx = Math.round(aimX);
          ctx.fillStyle = activeColor;
          ctx.strokeStyle = '#000';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mx, by - 1);
          ctx.lineTo(mx - 7, by - 10);
          ctx.lineTo(mx + 7, by - 10);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(mx - 1, by, 3, bh);

          ctx.fillStyle = '#ffd93d';
          ctx.font = 'bold 5px "Press Start 2P", monospace';
          ctx.fillText(
            f.shooter === 'player' ? 'PRESS SPACE IN GREEN!' : 'CPU LINING UP...',
            240,
            by + bh + 12
          );
        }
      }

      // 2) Vertical UP/DOWN Elevation Arrow (Red -> Yellow -> Green -> Yellow -> Red)
      if (phase === 'FORFEIT_AIM_UD' || phase === 'FORFEIT_POWER') {
        const locked = phase !== 'FORFEIT_AIM_UD';
        const val = locked ? f.aimUDLocked : f.aimUDVal;
        const q = 1 - Math.abs(val - 0.5) * 2;
        const activeColor = qualityToColor(q);
        // val=0 -> low (226), val=0.5 -> bum center (166), val=1 -> over bar (106)
        const aimY = 226 - val * 120;
        const lockedX = 112 + f.aimLRLocked * 256;

        // Live crosshair on goal!
        ctx.save();
        ctx.strokeStyle = activeColor;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(96, aimY);
        ctx.lineTo(384, aimY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Crosshair target ring at (lockedX, aimY)
        ctx.beginPath();
        ctx.arc(lockedX, aimY, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = activeColor;
        ctx.fillRect(lockedX - 2, aimY - 2, 4, 4);
        ctx.restore();

        if (!locked) {
          // Vertical UP/DOWN arrow gauge on right side!
          const gx = 422;
          const gy = 116;
          const gw = 16;
          const gh = 116;

          ctx.fillStyle = 'rgba(10, 14, 24, 0.9)';
          ctx.fillRect(gx - 28, gy - 22, 74, gh + 40);
          ctx.strokeStyle = '#ffd93d';
          ctx.lineWidth = 2;
          ctx.strokeRect(gx - 28, gy - 22, 74, gh + 40);

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 6px "Press Start 2P", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('HEIGHT', gx + 9, gy - 10);

          for (let py = 0; py < gh; py++) {
            const norm = 1 - py / gh;
            const segQ = 1 - Math.abs(norm - 0.5) * 2;
            ctx.fillStyle = qualityToColor(segQ);
            ctx.fillRect(gx, gy + py, gw, 1);
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(gx - 3, gy + Math.round(gh * 0.5) - 1, gw + 6, 2);
          ctx.strokeStyle = '#0b0e17';
          ctx.lineWidth = 2;
          ctx.strokeRect(gx, gy, gw, gh);

          // Horizontal pointer arrow into vertical track
          const arrowY = gy + Math.round((1 - val) * gh);
          ctx.fillStyle = activeColor;
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(gx - 2, arrowY);
          ctx.lineTo(gx - 15, arrowY - 7);
          ctx.lineTo(gx - 15, arrowY - 3);
          ctx.lineTo(gx - 24, arrowY - 3);
          ctx.lineTo(gx - 24, arrowY + 3);
          ctx.lineTo(gx - 15, arrowY + 3);
          ctx.lineTo(gx - 15, arrowY + 7);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#ffd93d';
          ctx.font = 'bold 5px "Press Start 2P", monospace';
          ctx.fillText(f.shooter === 'player' ? 'SPACE!' : 'CPU...', gx + 9, gy + gh + 12);
        }
      }

      // 3) Power / Timing Bar (Red -> Yellow -> Green -> Yellow -> Red)
      if (phase === 'FORFEIT_POWER') {
        const bw = 224;
        const bh = 18;
        const bx = Math.round((W - bw) / 2);
        const by = 240;

        ctx.fillStyle = 'rgba(10, 14, 24, 0.92)';
        ctx.fillRect(bx - 14, by - 22, bw + 28, 58);
        ctx.strokeStyle = '#2ee86c';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx - 14, by - 22, bw + 28, 58);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 7px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('POWER TIMING!', W / 2, by - 9);

        for (let px = 0; px < bw; px++) {
          const norm = px / bw;
          const segQ = 1 - Math.abs(norm - 0.5) * 2;
          ctx.fillStyle = qualityToColor(segQ);
          ctx.fillRect(bx + px, by, 1, bh);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(bx + bw / 2 - 1, by - 2, 2, bh + 4);
        ctx.strokeStyle = '#0b0e17';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, bw, bh);

        const cx = bx + Math.round(f.powerVal * bw);
        ctx.fillStyle = '#000';
        ctx.fillRect(cx - 4, by - 4, 8, bh + 8);
        ctx.fillStyle = '#fff';
        ctx.fillRect(cx - 2, by - 2, 4, bh + 4);

        ctx.fillStyle = '#ffd93d';
        ctx.font = 'bold 5px "Press Start 2P", monospace';
        ctx.fillText(
          f.shooter === 'player' ? 'HIT GREEN FOR MAX POWER!' : 'CPU CHARGING SHOT...',
          W / 2,
          by + bh + 12
        );
      }
    }
  }

  window.RedAssRenderer = RetroRenderer;
})();
