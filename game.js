/* ==========================================================================
   RED ASS — Core Game Engine, Physics, AI & Input Controller
   ========================================================================== */

(function () {
  const GEOM = window.RedAssGeom;
  const Audio = window.RedAssAudio;
  const { qualityToZone } = window.RedAssColor;

  const DIFFICULTIES = {
    easy: {
      label: 'EASY',
      gaugeSpeedMul: 0.82,
      aiKeeperSpeed: 105,
      aiKeeperReaction: 0.25,
      aiKeeperDiveReach: 25,
      aiKeeperError: 26,
      aiMissChance: 0.42,
      aiShotSpeed: 235,
    },
    medium: {
      label: 'MEDIUM',
      gaugeSpeedMul: 1.0,
      aiKeeperSpeed: 145,
      aiKeeperReaction: 0.15,
      aiKeeperDiveReach: 34,
      aiKeeperError: 15,
      aiMissChance: 0.30,
      aiShotSpeed: 290,
    },
    hard: {
      label: 'HARD',
      gaugeSpeedMul: 1.22,
      aiKeeperSpeed: 190,
      aiKeeperReaction: 0.07,
      aiKeeperDiveReach: 43,
      aiKeeperError: 6,
      aiMissChance: 0.20,
      aiShotSpeed: 345,
    },
  };

  class RedAssGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.renderer = new window.RedAssRenderer(this.canvas);

      // DOM elements
      this.overlayTitle = document.getElementById('overlay-title');
      this.overlayGameOver = document.getElementById('overlay-gameover');
      this.overlayHelp = document.getElementById('overlay-help');
      this.screenWrap = document.getElementById('screen-wrap');
      this.hudPhase = document.getElementById('hud-phase');
      this.hudPrompt = document.getElementById('hud-prompt');
      this.btnSound = document.getElementById('btn-sound');
      this.btnCrt = document.getElementById('btn-crt');

      // Keyboard state
      this.keys = {
        left: false,
        right: false,
      };
      this.lastMoveDir = 0;
      this.lastMoveDirTime = 0;
      this.helpOpen = false;

      // Persistent state object passed to renderer
      this.state = {
        time: 0,
        phase: 'TITLE',
        difficulty: 'medium',
        attacker: 'player', // 'player' or 'ai'
        playerLives: 3,
        aiLives: 3,
        playerLifeFlash: 0,
        aiLifeFlash: 0,
        shotCount: 1,

        // Entities
        crosser: { x: GEOM.CORNER_X + 6, y: GEOM.CORNER_Y + 2, kickTimer: 0 },
        striker: { x: GEOM.PENALTY_SPOT_X, y: GEOM.PENALTY_SPOT_Y + 12, z: 0, pose: 'idle', moving: false },
        keeper: {
          x: 240,
          y: GEOM.GOAL_LINE_Y + 4,
          z: 0,
          vx: 0,
          moveDir: 0,
          diveDir: 0,
          diveTimer: 0,
          diveCooldown: 0,
          aiReactTimer: 0,
          aiTargetX: 240,
          aiDived: false,
        },
        ball: {
          x: GEOM.CORNER_X,
          y: GEOM.CORNER_Y,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          spinAngle: 0,
          trail: [],
          powered: false,
          settled: false,
        },

        // Crossing gauges (0..1)
        crossHeightVal: 0.5,
        crossHeightDir: 1,
        crossDirVal: 0.5,
        crossDirDir: 1,
        crossQuality: 1,
        crossTarget: { x: GEOM.PENALTY_SPOT_X, y: GEOM.PENALTY_SPOT_Y, strikeZ: 18, peakZ: 55 },
        crossFlightT: 0,
        crossFlightDur: 0.85,
        crossStart: { x: GEOM.CORNER_X, y: GEOM.CORNER_Y },

        // Shooting gauges
        shotType: 'volley', // 'volley' or 'header'
        shootTimingVal: 0.05,
        shootTimingDir: 1,
        shootTimingLocked: 0.5,
        shootTimingQuality: 1,
        shootAimVal: 0.5,
        shootAimDir: 1,
        shotStart: { x: 240, y: 212, z: 18 },
        shotTarget: { x: 240, y: GEOM.GOAL_LINE_Y, z: 22, isMissIntent: false },
        shotFlightT: 0,
        shotFlightDur: 0.55,
        shotResolved: false,

        // AI timers
        phaseTimer: 0,
        nextActionAfterPause: null,

        // Juice & visual effects
        netRipple: 0,
        netHitX: 240,
        postFlashTimer: 0,
        crowdCheerTimer: 0,
        shakeTimer: 0,
        shakeMax: 0.25,
        shakeIntensity: 0,
        particles: [],
        floaters: [],
        banner: null,

        // Match stats
        stats: {
          goals: 0,
          saves: 0,
          perfectHits: 0,
        },

        // First-Person Red Ass Forfeit state
        forfeit: {
          shooter: 'player',
          loser: 'ai',
          aimLRVal: 0.1,
          aimLRDir: 1,
          aimLRLocked: 0.5,
          aimUDVal: 0.1,
          aimUDDir: 1,
          aimUDLocked: 0.5,
          powerVal: 0.1,
          powerDir: 1,
          powerLocked: 0.5,
          ballT: 0,
          ballX: 240,
          ballY: 312,
          ballGroundY: 316,
          ballSpin: 0,
          ballVx: 0,
          ballVy: 0,
          trail: [],
          powered: false,
          targetX: 240,
          targetY: 166,
          flightDur: 0.48,
          kickAnim: 0,
          loserPose: 'brace',
          loserJumpY: 0,
          loserJumpVy: 0,
          loserOffsetX: 0,
          outcome: null,
          summaryText: '',
          aiTargetLR: 0.5,
          aiTargetUD: 0.5,
          aiTargetPower: 0.5,
          aiWaitTimer: 0,
        },

        // Helper exposed to renderer
        getAimInfo: (val) => this.getAimInfo(val),
      };

      this._bindEvents();
      this._updateDeckHUD('READY', 'PRESS SPACE OR CLICK START TO PLAY', '');

      this.lastFrame = performance.now();
      requestAnimationFrame((ts) => this._loop(ts));
    }

    get diffCfg() {
      return DIFFICULTIES[this.state.difficulty] || DIFFICULTIES.medium;
    }

    /* ======================================================================
       AIM MAPPING (RED -> YELLOW -> GREEN -> YELLOW -> RED + CORNERS!)
       ====================================================================== */
    getAimInfo(val) {
      // Sweeps from wide left (GOAL_LEFT - 42) to wide right (GOAL_RIGHT + 42)
      const minX = GEOM.GOAL_LEFT - 42;
      const maxX = GEOM.GOAL_RIGHT + 42;
      const targetX = minX + val * (maxX - minX);

      let quality = 0;
      let targetZ = 22;

      if (targetX < GEOM.GOAL_LEFT + 2) {
        // Wide left -> RED (miss!)
        const distOut = (GEOM.GOAL_LEFT + 2 - targetX) / 44;
        quality = Math.max(0, 0.30 * (1 - distOut));
        targetZ = 18 + distOut * 14;
      } else if (targetX > GEOM.GOAL_RIGHT - 2) {
        // Wide right -> RED (miss!)
        const distOut = (targetX - (GEOM.GOAL_RIGHT - 2)) / 44;
        quality = Math.max(0, 0.30 * (1 - distOut));
        targetZ = 18 + distOut * 14;
      } else {
        // Inside the goalposts!
        // Normalize u in [-1, 1] where -1 = left post, 0 = dead center, +1 = right post
        const u = ((targetX - GEOM.GOAL_LEFT) / GEOM.GOAL_WIDTH) * 2 - 1;
        const absU = Math.abs(u);

        // Sweet spot GREEN corners around absU = 0.62 .. 0.88!
        // Center (absU = 0) = YELLOW (~0.50, right at keeper)
        // Very tight to post (absU > 0.92) = YELLOW (~0.58, post risk)
        if (absU >= 0.45 && absU <= 0.91) {
          const cornerCenter = 0.74;
          const d = Math.abs(absU - cornerCenter) / 0.28;
          quality = Math.max(0.68, 1.0 - d * 0.26);
          targetZ = 28 + (1 - d) * 10; // tucked into top corner!
        } else if (absU < 0.45) {
          // Center toward corner: yellow -> rising to green
          const t = absU / 0.45;
          quality = 0.46 + t * 0.24;
          targetZ = 18 + t * 10;
        } else {
          // Very close to goalpost edge
          const t = (absU - 0.91) / 0.09;
          quality = 0.68 - t * 0.26;
          targetZ = 26;
        }
      }

      return { targetX, targetZ, quality };
    }

    /* ======================================================================
       EVENTS & CONTROLS
       ====================================================================== */
    _bindEvents() {
      // Difficulty selection buttons
      document.querySelectorAll('.diff-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          Audio.uiClick();
          document.querySelectorAll('.diff-btn').forEach((b) => b.classList.remove('selected'));
          btn.classList.add('selected');
          this.state.difficulty = btn.dataset.diff;
        });
      });

      document.getElementById('btn-start').addEventListener('click', () => {
        Audio.uiClick();
        this.startMatch();
      });

      document.getElementById('btn-rematch').addEventListener('click', () => {
        Audio.uiClick();
        this.startMatch();
      });

      document.getElementById('btn-menu').addEventListener('click', () => {
        Audio.uiClick();
        this.returnToMenu();
      });

      this.btnSound.addEventListener('click', () => {
        const on = Audio.toggle();
        this.btnSound.textContent = on ? 'SFX: ON' : 'SFX: OFF';
        if (on) Audio.uiClick();
      });

      this.btnCrt.addEventListener('click', () => {
        Audio.uiClick();
        this.screenWrap.classList.toggle('crt-on');
        const on = this.screenWrap.classList.contains('crt-on');
        this.btnCrt.textContent = on ? 'CRT: ON' : 'CRT: OFF';
      });

      document.getElementById('btn-help').addEventListener('click', () => {
        Audio.uiClick();
        this._toggleHelp(true);
      });

      document.getElementById('btn-close-help').addEventListener('click', () => {
        Audio.uiClick();
        this._toggleHelp(false);
      });

      // Clicking the canvas acts like SPACE for gauge locking!
      this.canvas.addEventListener('mousedown', (e) => {
        if (this.helpOpen) return;
        if (e.button === 0) {
          this._handleActionPress();
        }
      });

      window.addEventListener('keydown', (e) => {
        if (e.code === 'Space' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowUp' || e.code === 'ArrowDown') {
          e.preventDefault();
        }

        if (e.code === 'Escape' && this.helpOpen) {
          this._toggleHelp(false);
          return;
        }
        if (e.code === 'KeyH') {
          this._toggleHelp(!this.helpOpen);
          return;
        }
        if (e.code === 'KeyM') {
          const on = Audio.toggle();
          this.btnSound.textContent = on ? 'SFX: ON' : 'SFX: OFF';
          return;
        }
        if (e.code === 'KeyC') {
          this.screenWrap.classList.toggle('crt-on');
          const on = this.screenWrap.classList.contains('crt-on');
          this.btnCrt.textContent = on ? 'CRT: ON' : 'CRT: OFF';
          return;
        }
        if (e.code === 'KeyR' && !this.helpOpen && this.state.phase !== 'TITLE') {
          Audio.uiClick();
          this.startMatch();
          return;
        }

        if (this.helpOpen) return;

        if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          this.keys.left = true;
          this.lastMoveDir = -1;
          this.lastMoveDirTime = this.state.time;
        }
        if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          this.keys.right = true;
          this.lastMoveDir = 1;
          this.lastMoveDirTime = this.state.time;
        }

        if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
          this._handleActionPress();
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = false;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = false;
      });
    }

    _toggleHelp(open) {
      this.helpOpen = open;
      this.overlayHelp.classList.toggle('visible', open);
    }

    /* ======================================================================
       MATCH LIFECYCLE
       ====================================================================== */
    startMatch() {
      const s = this.state;
      s.playerLives = 3;
      s.aiLives = 3;
      s.playerLifeFlash = 0;
      s.aiLifeFlash = 0;
      s.attacker = 'player';
      s.shotCount = 1;
      s.stats = { goals: 0, saves: 0, perfectHits: 0 };
      s.particles = [];
      s.floaters = [];
      s.banner = null;

      this.overlayTitle.classList.remove('visible');
      this.overlayGameOver.classList.remove('visible');

      Audio.whistle();
      this._startRound();
    }

    returnToMenu() {
      this.state.phase = 'TITLE';
      this.state.banner = null;
      this.overlayGameOver.classList.remove('visible');
      this.overlayTitle.classList.add('visible');
      this._updateDeckHUD('READY', 'SELECT DIFFICULTY & PRESS SPACE TO START', '');
    }

    _startRound() {
      const s = this.state;
      s.netRipple = 0;
      s.postFlashTimer = 0;
      s.shotResolved = false;
      s.banner = null;

      // Reset entity positions
      s.crosser = { x: GEOM.CORNER_X + 7, y: GEOM.CORNER_Y + 3, kickTimer: 0 };
      s.striker = {
        x: GEOM.PENALTY_SPOT_X + (Math.random() * 20 - 10),
        y: GEOM.PENALTY_SPOT_Y + 14,
        z: 0,
        pose: 'idle',
        moving: false,
      };
      s.keeper = {
        x: 240,
        y: GEOM.GOAL_LINE_Y + 4,
        z: 0,
        vx: 0,
        moveDir: 0,
        diveDir: 0,
        diveTimer: 0,
        diveCooldown: 0,
        aiReactTimer: 0,
        aiTargetX: 240,
        aiDived: false,
      };
      s.ball = {
        x: GEOM.CORNER_X,
        y: GEOM.CORNER_Y,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        spinAngle: 0,
        trail: [],
        powered: false,
        settled: false,
      };

      if (s.attacker === 'player') {
        s.phase = 'CROSS_HEIGHT';
        s.crossHeightVal = 0.08 + Math.random() * 0.2;
        s.crossHeightDir = 1;
        s.crossDirVal = 0.1 + Math.random() * 0.2;
        s.crossDirDir = 1;
        this._updateDeckHUD('CROSS 1/2', 'LOCK UP/DOWN ARROW (HEIGHT & DISTANCE) — PRESS SPACE!', 'cross');
      } else {
        s.phase = 'AI_CROSS_PREP';
        s.phaseTimer = 0.85;
        this._addFloater(240, 165, 'DEFEND THE GOAL!', '#38e2ff', 9);
        this._updateDeckHUD('IN GOAL', 'LEFT/RIGHT: MOVE KEEPER  |  HOLD DIR + SPACE: DIVE!', 'keeper');
      }
    }

    _triggerGameOver(playerWon) {
      const s = this.state;
      s.phase = 'GAME_OVER';
      s.banner = null;

      const badge = document.getElementById('go-badge');
      const title = document.getElementById('go-title');
      const sub = document.getElementById('go-subtitle');
      const forfeitEl = document.getElementById('go-forfeit');

      if (playerWon) {
        badge.textContent = 'CHAMPION!';
        badge.classList.remove('lose');
        title.textContent = 'YOU WIN!';
        sub.textContent = `CPU LOST ALL 3 LIVES ON ${this.diffCfg.label}`;
        Audio.victory();
      } else {
        badge.textContent = 'RED ASS!';
        badge.classList.add('lose');
        title.textContent = 'GAME OVER';
        sub.textContent = `YOU LOST ALL 3 LIVES TO ${this.diffCfg.label} CPU`;
        Audio.gameOver();
      }

      if (forfeitEl) {
        forfeitEl.textContent = s.forfeit.summaryText || 'FORFEIT COMPLETE!';
      }

      document.getElementById('stat-goals').textContent = String(s.stats.goals);
      document.getElementById('stat-saves').textContent = String(s.stats.saves);
      document.getElementById('stat-perfect').textContent = String(s.stats.perfectHits);
      document.getElementById('stat-diff').textContent = this.diffCfg.label;

      this.overlayGameOver.classList.add('visible');
      this._updateDeckHUD('FULL TIME', 'PRESS SPACE FOR REMATCH', '');
    }

    /* ======================================================================
       FIRST-PERSON RED ASS FORFEIT FINALE
       ====================================================================== */
    _startForfeit(playerWon) {
      const s = this.state;
      const f = s.forfeit;

      f.shooter = playerWon ? 'player' : 'ai';
      f.loser = playerWon ? 'ai' : 'player';
      f.aimLRVal = 0.08;
      f.aimLRDir = 1;
      f.aimLRLocked = 0.5;
      f.aimUDVal = 0.08;
      f.aimUDDir = 1;
      f.aimUDLocked = 0.5;
      f.powerVal = 0.05;
      f.powerDir = 1;
      f.powerLocked = 0.5;

      f.ballT = 0;
      f.ballX = 240;
      f.ballY = 312;
      f.ballGroundY = 316;
      f.ballSpin = 0;
      f.ballVx = 0;
      f.ballVy = 0;
      f.trail = [];
      f.powered = false;
      f.kickAnim = 0;

      f.loserPose = 'brace';
      f.loserJumpY = 0;
      f.loserJumpVy = 0;
      f.loserOffsetX = 0;
      f.outcome = null;
      f.summaryText = '';

      // Pre-compute AI forfeit accuracy based on difficulty (Easy can miss, Hard is lethal!)
      const spread =
        s.difficulty === 'easy' ? 0.16 : s.difficulty === 'medium' ? 0.095 : 0.04;
      f.aiTargetLR = Math.max(0.15, Math.min(0.85, 0.5 + (Math.random() * 2 - 1) * spread));
      f.aiTargetUD = Math.max(0.15, Math.min(0.85, 0.5 + (Math.random() * 2 - 1) * spread));
      f.aiTargetPower = Math.max(0.2, Math.min(0.8, 0.5 + (Math.random() * 2 - 1) * (spread * 0.8)));

      s.netRipple = 0;
      s.particles = [];
      s.floaters = [];
      s.phase = 'FORFEIT_INTRO';
      s.phaseTimer = 1.6;

      Audio.forfeitIntro();
      if (playerWon) {
        this._showBanner('RED ASS TIME!', "HIT CPU IN THE BUM FROM THE PENALTY SPOT!", '#ffd93d');
        this._updateDeckHUD('FORFEIT!', 'GET READY TO TAKE THE FIRST-PERSON FORFEIT SHOT!', '');
      } else {
        this._showBanner('RED ASS FORFEIT!', 'YOU LOST — LINE UP ON THE GOAL LINE!', '#ff3b4a');
        this._updateDeckHUD('FORFEIT!', 'BRACE YOURSELF — CPU IS TAKING THE FORFEIT SHOT!', '');
      }
    }

    _lockForfeitLR() {
      const s = this.state;
      const f = s.forfeit;
      f.aimLRLocked = f.aimLRVal;
      const q = 1 - Math.abs(f.aimLRLocked - 0.5) * 2;
      const zone = qualityToZone(q);
      Audio.lock(zone);
      const aimX = Math.max(85, Math.min(340, 112 + f.aimLRLocked * 256));
      this._addFloater(
        aimX,
        214,
        zone === 'green' ? 'DEAD CENTER!' : zone === 'yellow' ? 'CLOSE LINE!' : 'OFF TARGET!',
        zone === 'green' ? '#2ee86c' : zone === 'yellow' ? '#ffd93d' : '#ff3b4a',
        7
      );

      s.phase = 'FORFEIT_AIM_UD';
      f.aimUDVal = 0.06;
      f.aimUDDir = 1;
      f.aiWaitTimer = 0.55;
      if (f.shooter === 'player') {
        this._updateDeckHUD('FORFEIT 2/3', 'LOCK UP/DOWN HEIGHT ARROW ON THE BUM — SPACE!', 'cross');
      }
    }

    _lockForfeitUD() {
      const s = this.state;
      const f = s.forfeit;
      f.aimUDLocked = f.aimUDVal;
      const q = 1 - Math.abs(f.aimUDLocked - 0.5) * 2;
      const zone = qualityToZone(q);
      Audio.lock(zone);
      this._addFloater(
        396,
        156,
        zone === 'green' ? 'BUM HEIGHT!' : zone === 'yellow' ? 'CLOSE HEIGHT!' : 'TOO HIGH/LOW!',
        zone === 'green' ? '#2ee86c' : zone === 'yellow' ? '#ffd93d' : '#ff3b4a',
        7
      );

      s.phase = 'FORFEIT_POWER';
      f.powerVal = 0.04;
      f.powerDir = 1;
      f.aiWaitTimer = 0.55;
      if (f.shooter === 'player') {
        this._updateDeckHUD('FORFEIT 3/3', 'HIT GREEN ON THE TIMING BAR TO SMASH IT — SPACE!', 'shoot');
      }
    }

    _fireForfeitShot() {
      const s = this.state;
      const f = s.forfeit;
      f.powerLocked = f.powerVal;
      const qP = 1 - Math.abs(f.powerLocked - 0.5) * 2;
      const zone = qualityToZone(qP);
      Audio.lock(zone);

      let tx = 112 + f.aimLRLocked * 256;
      let ty = 226 - f.aimUDLocked * 120;

      // Red timing adds slight wild spray/droop, green timing = laser rocket!
      if (zone === 'red') {
        tx += (Math.random() < 0.5 ? -1 : 1) * (16 + Math.random() * 20);
        ty += (Math.random() * 2 - 1) * 18;
      } else if (zone === 'yellow') {
        tx += (Math.random() * 2 - 1) * 5;
        ty += (Math.random() * 2 - 1) * 5;
      }

      f.targetX = tx;
      f.targetY = ty;
      f.powered = zone === 'green';
      f.flightDur = zone === 'green' ? 0.38 : zone === 'yellow' ? 0.48 : 0.6;
      f.ballT = 0;
      f.trail = [];
      f.kickAnim = 0.32;

      Audio.kick(zone === 'green' ? 1.45 : 1.05);
      this._triggerShake(zone === 'green' ? 4 : 2, 0.14);
      this._spawnParticles(240, 312, 0, zone === 'green' ? '#ffd93d' : '#e2e8f0', 12);

      s.phase = 'FORFEIT_FLIGHT';
      this._updateDeckHUD('INCOMING!', 'WATCH THE FORFEIT SHOT!', 'shoot');
    }

    _resolveForfeitImpact() {
      const s = this.state;
      const f = s.forfeit;
      const dx = Math.abs(f.ballX - 240);
      const dy = Math.abs(f.ballY - 166);
      const playerShot = f.shooter === 'player';

      if (dx <= 18 && dy <= 18) {
        // DIRECT HIT ON THE BUM!!
        f.outcome = 'bullseye';
        f.loserPose = 'hit';
        f.loserJumpVy = 195;
        f.ballVx = (f.ballX - 240) * 4 + (Math.random() < 0.5 ? -65 : 65);
        f.ballVy = 140;

        Audio.forfeitSmack(true);
        s.crowdCheerTimer = 2.6;
        this._triggerShake(8, 0.36);
        this._spawnParticles(240, 166, 0, '#ff3b4a', 26);
        this._spawnParticles(240, 166, 0, '#ffd93d', 20);
        this._addFloater(240, 134, 'SMACK!!', '#ff3b4a', 12);

        if (playerShot) {
          f.summaryText = "FORFEIT: BULLSEYE! DIRECT HIT ON CPU'S BUM!";
          this._showBanner('BULLSEYE!!', "DIRECT HIT RIGHT ON CPU'S BUM!", '#2ee86c');
        } else {
          f.summaryText = 'FORFEIT: OUCH! CPU SMACKED YOU IN THE BUM!';
          this._showBanner('OUCH!! RED ASS!', 'CPU SMACKED YOU RIGHT IN THE BUM!', '#ff3b4a');
        }
      } else if (dx <= 28 && dy <= 34) {
        // GLANCING HIT!
        f.outcome = 'grazed';
        f.loserPose = 'hit';
        f.loserJumpVy = 120;
        f.loserOffsetX = f.ballX < 240 ? 12 : -12;
        f.ballVx = (f.ballX < 240 ? -1 : 1) * 95;
        f.ballVy = 110;

        Audio.forfeitSmack(false);
        s.crowdCheerTimer = 1.6;
        this._triggerShake(4.5, 0.22);
        this._spawnParticles(f.ballX, f.ballY, 0, '#ffd93d', 16);
        this._addFloater(f.ballX, f.ballY - 14, 'THWACK!', '#ffd93d', 10);

        if (playerShot) {
          f.summaryText = 'FORFEIT: GLANCING HIT ON CPU!';
          this._showBanner("GRAZED 'EM!", 'CLIPPED CPU ON THE GOAL LINE!', '#ffd93d');
        } else {
          f.summaryText = 'FORFEIT: CPU CLIPPED YOU ON THE GOAL LINE!';
          this._showBanner('STUNG!', 'CPU CLIPPED YOU ON THE GOAL LINE!', '#ff3b4a');
        }
      } else {
        // COMPLETE MISS!
        f.outcome = 'miss';
        f.loserPose = 'escaped';
        Audio.miss();

        const insideGoal = f.ballX > 96 && f.ballX < 384 && f.ballY > 94 && f.ballY < 198;
        if (insideGoal) {
          s.netRipple = 1.0;
          s.netHitX = f.ballX;
        }
        f.ballVx = (f.ballX - 240) * 0.4;
        f.ballVy = -45;

        if (playerShot) {
          f.summaryText = 'FORFEIT: SHOT MISSED — CPU ESCAPED!';
          this._showBanner('MISSED THE BUM!', 'CPU ESCAPES UNSCATHED!', '#38e2ff');
        } else {
          f.summaryText = 'FORFEIT: LUCKY ESCAPE — CPU MISSED YOU!';
          this._showBanner('CPU MISSED!', 'LUCKY ESCAPE — YOUR BUM SURVIVED!', '#2ee86c');
        }
      }

      s.phase = 'FORFEIT_RESULT';
      s.phaseTimer = 2.6;
      this._updateDeckHUD('FORFEIT DONE', 'PRESS SPACE FOR FINAL SCOREBOARD', '');
    }

    /* ======================================================================
       ACTION INPUT (SPACE / ENTER / CLICK)
       ====================================================================== */
    _handleActionPress() {
      const s = this.state;

      if (s.phase === 'TITLE') {
        Audio.uiClick();
        this.startMatch();
        return;
      }

      if (s.phase === 'GAME_OVER') {
        Audio.uiClick();
        this.startMatch();
        return;
      }

      if (s.phase === 'RESULT_PAUSE') {
        // Allow quick skip once banner has been shown for at least 0.7s
        if (s.phaseTimer < 1.15) {
          s.phaseTimer = 0;
        }
        return;
      }

      if (s.phase === 'FORFEIT_RESULT') {
        if (s.phaseTimer < 1.6) {
          s.phaseTimer = 0;
        }
        return;
      }

      // First-Person Forfeit inputs (when player won and is shooting!)
      if (s.forfeit.shooter === 'player') {
        if (s.phase === 'FORFEIT_AIM_LR') {
          this._lockForfeitLR();
          return;
        }
        if (s.phase === 'FORFEIT_AIM_UD') {
          this._lockForfeitUD();
          return;
        }
        if (s.phase === 'FORFEIT_POWER') {
          this._fireForfeitShot();
          return;
        }
      }

      // Player attacking phases
      if (s.phase === 'CROSS_HEIGHT') {
        const q = 1 - Math.abs(s.crossHeightVal - 0.5) * 2;
        const zone = qualityToZone(q);
        Audio.lock(zone);
        this._addFloater(
          410,
          140,
          zone === 'green' ? 'PERFECT LOFT!' : zone === 'yellow' ? 'GOOD HEIGHT' : 'WILD LOFT!',
          zone === 'green' ? '#2ee86c' : zone === 'yellow' ? '#ffd93d' : '#ff3b4a',
          7
        );
        s.phase = 'CROSS_DIR';
        s.crossDirVal = 0.05;
        s.crossDirDir = 1;
        this._updateDeckHUD('CROSS 2/2', 'LOCK LEFT/RIGHT ARROW (DIRECTION) — PRESS SPACE!', 'cross');
        return;
      }

      if (s.phase === 'CROSS_DIR') {
        const qH = 1 - Math.abs(s.crossHeightVal - 0.5) * 2;
        const qD = 1 - Math.abs(s.crossDirVal - 0.5) * 2;
        const zone = qualityToZone(qD);
        Audio.lock(zone);
        Audio.kick(0.95);
        this._addFloater(
          380,
          126,
          zone === 'green' ? 'PINPOINT CROSS!' : zone === 'yellow' ? 'DECENT CROSS' : 'OFF-LINE CROSS!',
          zone === 'green' ? '#2ee86c' : zone === 'yellow' ? '#ffd93d' : '#ff3b4a',
          7
        );
        this._launchCross(s.crossHeightVal, s.crossDirVal, (qH + qD) * 0.5, 'player');
        return;
      }

      if (s.phase === 'SHOOT_TIMING') {
        this._lockPlayerTiming();
        return;
      }

      if (s.phase === 'SHOOT_AIM') {
        this._firePlayerShot();
        return;
      }

      // Player in goal -> DIVE!
      if (
        s.attacker === 'ai' &&
        (s.phase === 'AI_CROSS_PREP' ||
          s.phase === 'AI_CROSS_FLIGHT' ||
          s.phase === 'AI_SHOOT_WINDUP' ||
          s.phase === 'AI_SHOT_FLIGHT')
      ) {
        this._triggerPlayerDive();
      }
    }

    _launchCross(heightVal, dirVal, quality, who) {
      const s = this.state;
      s.crosser.kickTimer = 0.35;
      s.crossQuality = quality;

      // Height/Distance controls X reach into penalty box AND ball height at strike!
      // heightVal = 0.5 -> x ≈ 240 (penalty spot). Lower = nearer right post; Higher = deeper far post.
      const targetX = Math.max(125, Math.min(355, 335 - heightVal * 190));
      // Direction controls Y depth (near goal vs edge of box)
      const targetY = Math.max(158, Math.min(252, 166 + dirVal * 92));

      // Determine VOLLEY vs HEADER based on height!
      const isHeader = heightVal > 0.53;
      s.shotType = isHeader ? 'header' : 'volley';
      const strikeZ = isHeader ? 26 + (heightVal - 0.53) * 16 : 12 + heightVal * 18;
      const peakZ = Math.max(strikeZ + 18, 28 + heightVal * 72);

      s.crossTarget = { x: targetX, y: targetY, strikeZ, peakZ };
      s.crossStart = { x: GEOM.CORNER_X, y: GEOM.CORNER_Y };
      s.crossFlightT = 0;
      s.crossFlightDur = who === 'player' ? 0.85 : 0.82;

      this._spawnParticles(GEOM.CORNER_X, GEOM.CORNER_Y, 0, '#e2e8f0', 7);

      if (who === 'player') {
        s.phase = 'CROSS_FLIGHT';
        this._updateDeckHUD('INCOMING!', 'GET READY TO TIME YOUR ' + s.shotType.toUpperCase() + '!', 'shoot');
      } else {
        s.phase = 'AI_CROSS_FLIGHT';
      }
    }

    _lockPlayerTiming() {
      const s = this.state;
      s.shootTimingLocked = s.shootTimingVal;

      const greenBonus = s.crossQuality * 0.12;
      const dist = Math.abs(s.shootTimingLocked - 0.5) * 2;
      const q = Math.max(0, Math.min(1, 1 - Math.max(0, dist - greenBonus) / (1 - greenBonus)));
      s.shootTimingQuality = q;

      const zone = qualityToZone(q);
      Audio.lock(zone);

      if (zone === 'green') {
        s.stats.perfectHits++;
        this._spawnParticles(s.striker.x, s.striker.y, s.crossTarget.strikeZ, '#2ee86c', 12);
        this._addFloater(
          s.striker.x,
          s.striker.y - 44,
          s.shotType === 'header' ? 'PERFECT HEADER!' : 'PERFECT VOLLEY!',
          '#2ee86c',
          8
        );
      } else if (zone === 'yellow') {
        this._spawnParticles(s.striker.x, s.striker.y, s.crossTarget.strikeZ, '#ffd93d', 8);
        this._addFloater(s.striker.x, s.striker.y - 44, 'GOOD CONTACT!', '#ffd93d', 8);
      } else {
        this._spawnParticles(s.striker.x, s.striker.y, s.crossTarget.strikeZ, '#ff3b4a', 8);
        this._addFloater(s.striker.x, s.striker.y - 44, 'MISHIT!', '#ff3b4a', 8);
      }

      // Snap striker into volley or header strike pose for dramatic impact frame!
      s.striker.x = s.crossTarget.x;
      s.striker.y = s.crossTarget.y;
      s.striker.z = s.shotType === 'header' ? 14 : 8;
      s.striker.pose = s.shotType;
      s.striker.moving = false;

      // Freeze ball at striker contact point
      s.ball.x = s.striker.x;
      s.ball.y = s.striker.y - 4;
      s.ball.z = s.crossTarget.strikeZ;

      // Enter AIM phase
      s.phase = 'SHOOT_AIM';
      s.shootAimVal = Math.random() < 0.5 ? 0.08 : 0.92;
      s.shootAimDir = s.shootAimVal < 0.5 ? 1 : -1;
      this._updateDeckHUD('AIM SHOT', 'LOCK THE ARROW IN GREEN FOR TOP CORNERS — SPACE!', 'shoot');
    }

    _firePlayerShot() {
      const s = this.state;
      const aim = this.getAimInfo(s.shootAimVal);
      const aimZone = qualityToZone(aim.quality);
      const timingZone = qualityToZone(s.shootTimingQuality);

      let finalX = aim.targetX;
      let finalZ = aim.targetZ;

      // Timing bar impact on accuracy & power!
      if (timingZone === 'red') {
        // Terrible timing causes wild spray or skies it over the bar!
        const spray = (Math.random() < 0.5 ? -1 : 1) * (24 + Math.random() * 34);
        finalX += spray;
        if (Math.random() < 0.52) {
          finalZ = GEOM.GOAL_HEIGHT + 10 + Math.random() * 18; // skied over the bar!
        } else {
          finalZ = 8 + Math.random() * 20;
        }
      } else if (timingZone === 'yellow') {
        // Slight realistic spread
        finalX += (Math.random() * 2 - 1) * 9;
        finalZ += (Math.random() * 2 - 1) * 5;
      } else {
        // GREEN timing = laser pinpoint accuracy!
        finalX += (Math.random() * 2 - 1) * 2;
      }

      // Compute shot speed & power
      const speed =
        timingZone === 'green'
          ? 385
          : timingZone === 'yellow'
          ? 290
          : 225;

      if (s.shotType === 'header') {
        Audio.header();
      } else {
        Audio.kick(timingZone === 'green' ? 1.35 : 1.0);
      }

      if (timingZone === 'green' && aimZone === 'green') {
        this._triggerShake(4.5, 0.22);
        this._spawnParticles(s.ball.x, s.ball.y, s.ball.z, '#ffd93d', 16);
      } else {
        this._triggerShake(2, 0.12);
      }

      this._launchShot(finalX, finalZ, speed, timingZone === 'green');
    }

    _launchShot(targetX, targetZ, speed, powered) {
      const s = this.state;
      s.shotStart = { x: s.ball.x, y: s.ball.y, z: s.ball.z };
      s.shotTarget = { x: targetX, y: GEOM.GOAL_LINE_Y, z: Math.max(4, targetZ) };

      const dist = Math.hypot(targetX - s.ball.x, GEOM.GOAL_LINE_Y - s.ball.y);
      s.shotFlightDur = Math.max(0.28, dist / speed);
      s.shotFlightT = 0;
      s.shotResolved = false;
      s.ball.trail = [];
      s.ball.powered = powered;

      // Setup AI keeper reaction when player is attacking
      if (s.attacker === 'player') {
        const cfg = this.diffCfg;
        s.keeper.aiReactTimer = cfg.aiKeeperReaction;
        // Perfect green+green shot makes keeper react slightly slower (harder to read!)
        if (powered) s.keeper.aiReactTimer += 0.05;
        const err = (Math.random() * 2 - 1) * cfg.aiKeeperError;
        s.keeper.aiTargetX = Math.max(GEOM.GOAL_LEFT + 12, Math.min(GEOM.GOAL_RIGHT - 12, targetX + err));
        s.keeper.aiDived = false;
        s.phase = 'SHOT_FLIGHT';
        this._updateDeckHUD('STRIKE!', 'WATCH THE SHOT!', 'shoot');
      } else {
        s.phase = 'AI_SHOT_FLIGHT';
      }
    }

    _triggerPlayerDive() {
      const k = this.state.keeper;
      if (k.diveTimer > 0 || k.diveCooldown > 0) return;

      // Determine dive direction: current held arrow key, or recently tapped direction within 140ms!
      let dir = 0;
      if (this.keys.left && !this.keys.right) dir = -1;
      else if (this.keys.right && !this.keys.left) dir = 1;
      else if (this.state.time - this.lastMoveDirTime < 0.14) dir = this.lastMoveDir;

      k.diveDir = dir;
      k.diveTimer = 0.44;
      k.diveCooldown = 0.62;
      k.z = dir === 0 ? 12 : 9;

      Audio.dive();
      this._spawnParticles(k.x, k.y, 0, '#bbf7d0', 8);
    }

    /* ======================================================================
       MAIN LOOP & PHASE UPDATES
       ====================================================================== */
    _loop(ts) {
      const rawDt = (ts - this.lastFrame) / 1000;
      this.lastFrame = ts;
      const dt = Math.min(0.05, Math.max(0, rawDt));

      if (!this.helpOpen) {
        this._update(dt);
      }
      this.renderer.render(this.state);
      requestAnimationFrame((t) => this._loop(t));
    }

    _update(dt) {
      const s = this.state;
      s.time += dt;

      // Decay juice timers
      if (s.crosser.kickTimer > 0) s.crosser.kickTimer = Math.max(0, s.crosser.kickTimer - dt);
      if (s.netRipple > 0) s.netRipple = Math.max(0, s.netRipple - dt * 1.1);
      if (s.postFlashTimer > 0) s.postFlashTimer = Math.max(0, s.postFlashTimer - dt);
      if (s.crowdCheerTimer > 0) s.crowdCheerTimer = Math.max(0, s.crowdCheerTimer - dt);
      if (s.shakeTimer > 0) s.shakeTimer = Math.max(0, s.shakeTimer - dt);
      if (s.playerLifeFlash > 0) s.playerLifeFlash = Math.max(0, s.playerLifeFlash - dt);
      if (s.aiLifeFlash > 0) s.aiLifeFlash = Math.max(0, s.aiLifeFlash - dt);
      if (s.banner && s.banner.timer > 0) s.banner.timer = Math.max(0, s.banner.timer - dt);

      this._updateParticles(dt);
      this._updateFloaters(dt);

      // Update player keeper whenever AI is attacking
      if (s.attacker === 'ai' && s.phase !== 'TITLE' && s.phase !== 'GAME_OVER') {
        this._updatePlayerKeeper(dt);
      }

      // Gentle AI keeper idle sway while waiting for cross
      if (s.attacker === 'player' && (s.phase === 'CROSS_HEIGHT' || s.phase === 'CROSS_DIR' || s.phase === 'CROSS_FLIGHT' || s.phase === 'SHOOT_TIMING')) {
        const target = 240 + Math.sin(s.time * 2.2) * 16;
        const diff = target - s.keeper.x;
        s.keeper.vx = diff * 2;
        s.keeper.x += s.keeper.vx * dt;
      }

      // Phase-specific logic
      const speedMul = this.diffCfg.gaugeSpeedMul;

      if (s.phase === 'CROSS_HEIGHT') {
        s.crossHeightVal += s.crossHeightDir * dt * 1.15 * speedMul;
        if (s.crossHeightVal >= 1) {
          s.crossHeightVal = 1;
          s.crossHeightDir = -1;
        } else if (s.crossHeightVal <= 0) {
          s.crossHeightVal = 0;
          s.crossHeightDir = 1;
        }
      } else if (s.phase === 'CROSS_DIR') {
        s.crossDirVal += s.crossDirDir * dt * 1.25 * speedMul;
        if (s.crossDirVal >= 1) {
          s.crossDirVal = 1;
          s.crossDirDir = -1;
        } else if (s.crossDirVal <= 0) {
          s.crossDirVal = 0;
          s.crossDirDir = 1;
        }
      } else if (s.phase === 'CROSS_FLIGHT') {
        this._stepCrossFlight(dt, 'player');
      } else if (s.phase === 'SHOOT_TIMING') {
        // Continue easing ball into striker while timing bar sweeps!
        this._stepCrossFlight(dt * 0.42, 'player_slow');

        // Bad cross makes timing bar sweep faster!
        const crossPenalty = 1 + (1 - s.crossQuality) * 0.45;
        s.shootTimingVal += s.shootTimingDir * dt * 1.48 * speedMul * crossPenalty;
        if (s.shootTimingVal >= 1) {
          s.shootTimingVal = 1;
          s.shootTimingDir = -1;
        } else if (s.shootTimingVal <= 0) {
          s.shootTimingVal = 0;
          s.shootTimingDir = 1;
        }
      } else if (s.phase === 'SHOOT_AIM') {
        s.shootAimVal += s.shootAimDir * dt * 1.28 * speedMul;
        if (s.shootAimVal >= 1) {
          s.shootAimVal = 1;
          s.shootAimDir = -1;
        } else if (s.shootAimVal <= 0) {
          s.shootAimVal = 0;
          s.shootAimDir = 1;
        }
      } else if (s.phase === 'SHOT_FLIGHT') {
        this._updateAIKeeper(dt);
        this._stepShotFlight(dt);
      } else if (s.phase === 'AI_CROSS_PREP') {
        s.phaseTimer -= dt;
        if (s.phaseTimer <= 0) {
          // AI executes a cross!
          const h = 0.25 + Math.random() * 0.55;
          const d = 0.28 + Math.random() * 0.44;
          Audio.kick(0.9);
          this._launchCross(h, d, 0.85, 'ai');
        }
      } else if (s.phase === 'AI_CROSS_FLIGHT') {
        this._stepCrossFlight(dt, 'ai');
      } else if (s.phase === 'AI_SHOOT_WINDUP') {
        s.phaseTimer -= dt;
        // Hover ball dramatically at contact point
        s.ball.spinAngle += dt * 10;
        if (s.phaseTimer <= 0) {
          this._fireAIShot();
        }
      } else if (s.phase === 'AI_SHOT_FLIGHT') {
        this._stepShotFlight(dt);
      } else if (s.phase === 'RESULT_PAUSE') {
        this._stepPostShotBall(dt);
        // Settle striker back to ground
        if (s.striker.z > 0) s.striker.z = Math.max(0, s.striker.z - 42 * dt);
        if (s.attacker === 'player') this._decayKeeperDive(dt);

        s.phaseTimer -= dt;
        if (s.phaseTimer <= 0) {
          if (s.aiLives <= 0) {
            this._startForfeit(true);
          } else if (s.playerLives <= 0) {
            this._startForfeit(false);
          } else {
            s.shotCount++;
            this._startRound();
          }
        }
      } else if (s.phase === 'FORFEIT_INTRO') {
        s.phaseTimer -= dt;
        if (s.phaseTimer <= 0) {
          s.banner = null;
          s.phase = 'FORFEIT_AIM_LR';
          s.forfeit.aiWaitTimer = 0.65;
          if (s.forfeit.shooter === 'player') {
            this._updateDeckHUD('FORFEIT 1/3', 'LOCK LEFT/RIGHT ARROW ON THE BUM — PRESS SPACE!', 'cross');
          } else {
            this._updateDeckHUD('FORFEIT!', 'CPU IS AIMING AT YOUR BUM...', '');
          }
        }
      } else if (s.phase === 'FORFEIT_AIM_LR') {
        const f = s.forfeit;
        f.aimLRVal += f.aimLRDir * dt * 1.25 * speedMul;
        if (f.aimLRVal >= 1) {
          f.aimLRVal = 1;
          f.aimLRDir = -1;
        } else if (f.aimLRVal <= 0) {
          f.aimLRVal = 0;
          f.aimLRDir = 1;
        }
        if (f.shooter === 'ai') {
          f.aiWaitTimer -= dt;
          if (f.aiWaitTimer <= 0 && Math.abs(f.aimLRVal - f.aiTargetLR) < 0.04) {
            f.aimLRVal = f.aiTargetLR;
            this._lockForfeitLR();
          }
        }
      } else if (s.phase === 'FORFEIT_AIM_UD') {
        const f = s.forfeit;
        f.aimUDVal += f.aimUDDir * dt * 1.3 * speedMul;
        if (f.aimUDVal >= 1) {
          f.aimUDVal = 1;
          f.aimUDDir = -1;
        } else if (f.aimUDVal <= 0) {
          f.aimUDVal = 0;
          f.aimUDDir = 1;
        }
        if (f.shooter === 'ai') {
          f.aiWaitTimer -= dt;
          if (f.aiWaitTimer <= 0 && Math.abs(f.aimUDVal - f.aiTargetUD) < 0.04) {
            f.aimUDVal = f.aiTargetUD;
            this._lockForfeitUD();
          }
        }
      } else if (s.phase === 'FORFEIT_POWER') {
        const f = s.forfeit;
        f.powerVal += f.powerDir * dt * 1.5 * speedMul;
        if (f.powerVal >= 1) {
          f.powerVal = 1;
          f.powerDir = -1;
        } else if (f.powerVal <= 0) {
          f.powerVal = 0;
          f.powerDir = 1;
        }
        if (f.shooter === 'ai') {
          f.aiWaitTimer -= dt;
          if (f.aiWaitTimer <= 0 && Math.abs(f.powerVal - f.aiTargetPower) < 0.05) {
            f.powerVal = f.aiTargetPower;
            this._fireForfeitShot();
          }
        }
      } else if (s.phase === 'FORFEIT_FLIGHT') {
        const f = s.forfeit;
        if (f.kickAnim > 0) f.kickAnim = Math.max(0, f.kickAnim - dt);
        f.ballT += dt / f.flightDur;
        const t = Math.min(1, f.ballT);

        const persp = 1 / (1 + t * 2.45);
        const curR = Math.max(4.5, 22 * persp);
        f.trail.push({ x: f.ballX, y: f.ballY, r: curR });
        if (f.trail.length > 9) f.trail.shift();

        // Subtle realistic kick lift arc in perspective
        const arcLift = Math.sin(t * Math.PI) * 22;
        f.ballX = 240 + (f.targetX - 240) * t;
        f.ballY = 312 + (f.targetY - 312) * t - arcLift;
        f.ballGroundY = 316 + (198 - 316) * t;
        f.ballSpin += dt * 28;

        if (f.ballT >= 1) {
          this._resolveForfeitImpact();
        }
      } else if (s.phase === 'FORFEIT_RESULT') {
        const f = s.forfeit;
        if (f.kickAnim > 0) f.kickAnim = Math.max(0, f.kickAnim - dt);

        // Animate loser jump on bum hit!
        if (f.loserJumpY > 0 || f.loserJumpVy > 0) {
          f.loserJumpY += f.loserJumpVy * dt;
          f.loserJumpVy -= 520 * dt;
          if (f.loserJumpY <= 0) {
            f.loserJumpY = 0;
            f.loserJumpVy = 0;
          }
        }

        // Rebound or settle ball after impact
        if (f.outcome === 'bullseye' || f.outcome === 'grazed') {
          f.ballT = Math.max(0.35, f.ballT - dt * 0.55);
          f.ballX += f.ballVx * dt;
          f.ballY += f.ballVy * dt;
          f.ballGroundY = Math.min(310, f.ballGroundY + 90 * dt);
          f.ballVy += 120 * dt;
          f.ballSpin += dt * 18;
        } else {
          // Missed ball rolls into back net
          f.ballT = Math.min(1.22, f.ballT + dt * 0.45);
          f.ballX += f.ballVx * dt;
          f.ballY = Math.min(182, f.ballY + 55 * dt);
          f.ballGroundY = 182;
          f.ballVx *= Math.pow(0.25, dt);
        }
        if (f.trail.length > 0) f.trail.shift();

        s.phaseTimer -= dt;
        if (s.phaseTimer <= 0) {
          this._triggerGameOver(f.shooter === 'player');
        }
      }
    }

    _stepCrossFlight(dt, mode) {
      const s = this.state;
      s.crossFlightT = Math.min(1, s.crossFlightT + dt / s.crossFlightDur);
      const t = s.crossFlightT;

      // Quadratic arc from corner to crossTarget
      const sx = s.crossStart.x;
      const sy = s.crossStart.y;
      const tx = s.crossTarget.x;
      const ty = s.crossTarget.y;

      // Slight authentic outswinging curve
      const curveY = Math.sin(t * Math.PI) * 18;
      s.ball.x = sx + (tx - sx) * t;
      s.ball.y = sy + (ty - sy) * t + curveY;

      // Parabolic Z height: starts at 0, peaks at peakZ, ends at strikeZ
      const endZ = s.crossTarget.strikeZ;
      const peakZ = s.crossTarget.peakZ;
      s.ball.z = (1 - t) * (1 - t) * 0 + 2 * (1 - t) * t * peakZ + t * t * endZ;
      s.ball.spinAngle += dt * 14;

      // Striker runs toward crossTarget!
      const dx = tx - s.striker.x;
      const dy = ty - s.striker.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 2) {
        s.striker.moving = true;
        const step = Math.min(dist, 160 * dt);
        s.striker.x += (dx / dist) * step;
        s.striker.y += (dy / dist) * step;
      } else {
        s.striker.moving = false;
      }

      if (mode === 'player' && t >= 0.36) {
        s.phase = 'SHOOT_TIMING';
        s.shootTimingVal = 0.04;
        s.shootTimingDir = 1;
        this._updateDeckHUD(
          s.shotType.toUpperCase(),
          'PRESS SPACE WHEN THE BAR HITS GREEN!',
          'shoot'
        );
      } else if (mode === 'ai' && t >= 0.98) {
        s.phase = 'AI_SHOOT_WINDUP';
        s.phaseTimer = 0.36;
        s.striker.x = tx;
        s.striker.y = ty;
        s.striker.moving = false;
        this._addFloater(tx, ty - 42, s.shotType === 'header' ? 'AI HEADER!' : 'AI VOLLEY!', '#ffd93d', 7);
      }
    }

    _fireAIShot() {
      const s = this.state;
      const cfg = this.diffCfg;

      // Snap AI striker into volley/header pose
      s.striker.z = s.shotType === 'header' ? 14 : 8;
      s.striker.pose = s.shotType;

      const willMiss = Math.random() < cfg.aiMissChance;
      let targetX, targetZ;

      if (willMiss) {
        const missType = Math.random();
        if (missType < 0.38) {
          // Wide left
          targetX = GEOM.GOAL_LEFT - (16 + Math.random() * 28);
          targetZ = 12 + Math.random() * 26;
        } else if (missType < 0.76) {
          // Wide right
          targetX = GEOM.GOAL_RIGHT + (16 + Math.random() * 28);
          targetZ = 12 + Math.random() * 26;
        } else {
          // Blazed over the crossbar!
          targetX = GEOM.GOAL_LEFT + 20 + Math.random() * (GEOM.GOAL_WIDTH - 40);
          targetZ = GEOM.GOAL_HEIGHT + 12 + Math.random() * 18;
        }
      } else {
        // On target! Aim left corner, right corner, or mid-side
        const side = Math.random();
        if (side < 0.42) {
          targetX = GEOM.GOAL_LEFT + 14 + Math.random() * 44;
        } else if (side < 0.84) {
          targetX = GEOM.GOAL_RIGHT - 14 - Math.random() * 44;
        } else {
          targetX = 215 + Math.random() * 50;
        }
        targetZ = 10 + Math.random() * 28;
      }

      if (s.shotType === 'header') Audio.header();
      else Audio.kick(1.1);

      this._launchShot(targetX, targetZ, cfg.aiShotSpeed, !willMiss && this.state.difficulty === 'hard');
    }

    _stepShotFlight(dt) {
      const s = this.state;
      s.shotFlightT += dt / s.shotFlightDur;
      const t = Math.min(1.02, s.shotFlightT);

      // Record shot trail
      s.ball.trail.push({ x: s.ball.x, y: s.ball.y, z: s.ball.z });
      if (s.ball.trail.length > 9) s.ball.trail.shift();

      const sx = s.shotStart.x;
      const sy = s.shotStart.y;
      const sz = s.shotStart.z;
      const tx = s.shotTarget.x;
      const ty = s.shotTarget.y;
      const tz = s.shotTarget.z;

      // Subtle rising/dipping arc
      const arcBoost = Math.sin(Math.min(1, t) * Math.PI) * 10;
      s.ball.x = sx + (tx - sx) * t;
      s.ball.y = sy + (ty - sy) * t;
      s.ball.z = sz + (tz - sz) * t + arcBoost;
      s.ball.spinAngle += dt * 26;

      // Drop striker back down after strike
      if (s.striker.z > 0) s.striker.z = Math.max(0, s.striker.z - 28 * dt);

      if (!s.shotResolved && s.ball.y <= GEOM.GOAL_LINE_Y + 3) {
        s.shotResolved = true;
        this._resolveShotAtGoalLine();
      }
    }

    _resolveShotAtGoalLine() {
      const s = this.state;
      const bx = s.ball.x;
      const bz = s.ball.z;
      const k = s.keeper;
      const isPlayerShooting = s.attacker === 'player';

      // Check if on frame (between posts and under crossbar)
      const insidePosts = bx > GEOM.GOAL_LEFT + 3 && bx < GEOM.GOAL_RIGHT - 3;
      const underBar = bz < GEOM.GOAL_HEIGHT - 2;

      // Check woodwork (post or crossbar)
      const hitLeftPost = Math.abs(bx - GEOM.GOAL_LEFT) <= 4.5 && bz <= GEOM.GOAL_HEIGHT + 3;
      const hitRightPost = Math.abs(bx - GEOM.GOAL_RIGHT) <= 4.5 && bz <= GEOM.GOAL_HEIGHT + 3;
      const hitCrossbar =
        bx >= GEOM.GOAL_LEFT - 3 &&
        bx <= GEOM.GOAL_RIGHT + 3 &&
        Math.abs(bz - GEOM.GOAL_HEIGHT) <= 4.5;

      // 1) Check Keeper Save (only on shots headed on-target!)
      if (insidePosts && underBar && this._checkKeeperSave(bx, bz, k, isPlayerShooting)) {
        Audio.save();
        this._triggerShake(3, 0.16);
        this._spawnParticles(bx, GEOM.GOAL_LINE_Y, bz, '#38e2ff', 14);
        s.crowdCheerTimer = 1.0;

        // Rebound ball back into box
        s.ball.vx = (bx - k.x) * 3.5 + (Math.random() * 80 - 40);
        s.ball.vy = 115 + Math.random() * 40;
        s.ball.vz = 55;

        if (isPlayerShooting) {
          this._showBanner('SAVED!', 'NOTHING HAPPENS — SHOOT AGAIN!', '#38e2ff');
        } else {
          s.stats.saves++;
          this._showBanner('WHAT A SAVE!', 'NO LIFE LOST — AI SHOOTS AGAIN!', '#2ee86c');
        }
        this._enterResultPause();
        return;
      }

      // 2) Woodwork clang -> counts as MISS!
      if (hitLeftPost || hitRightPost || hitCrossbar) {
        Audio.postClang();
        Audio.miss();
        s.postFlashTimer = 0.45;
        this._triggerShake(5, 0.25);
        this._spawnParticles(bx, GEOM.GOAL_LINE_Y, bz, '#ffd93d', 18);
        this._addFloater(bx, GEOM.GOAL_LINE_Y - bz - 10, 'CLANG!', '#ffd93d', 10);

        s.ball.vx = (Math.random() < 0.5 ? -1 : 1) * 110;
        s.ball.vy = 95;
        s.ball.vz = 75;

        this._handleMissOutcome(isPlayerShooting, 'OFF THE WOODWORK!');
        return;
      }

      // 3) GOAL!
      if (insidePosts && underBar) {
        Audio.goal();
        setTimeout(() => Audio.lifeLost(), 280);
        s.netRipple = 1.0;
        s.netHitX = bx;
        s.crowdCheerTimer = 2.0;
        this._triggerShake(6, 0.3);
        this._spawnParticles(bx, GEOM.GOAL_LINE_Y - 6, bz, '#ffd93d', 22);
        this._spawnParticles(bx, GEOM.GOAL_LINE_Y - 6, bz, '#2ee86c', 14);

        // Ball hits back of net and drops inside
        s.ball.vx = (bx - s.shotStart.x) * 0.15;
        s.ball.vy = -55;
        s.ball.vz = 15;
        s.striker.pose = 'celebrate';

        if (isPlayerShooting) {
          s.stats.goals++;
          s.aiLives = Math.max(0, s.aiLives - 1);
          s.aiLifeFlash = 1.4;
          this._showBanner(
            s.ball.powered ? 'SCREAMER!!' : 'GOAL!!',
            s.aiLives === 0 ? 'CPU IS OUT OF LIVES!' : `CPU LOSES A LIFE! (${s.aiLives} LEFT)`,
            '#2ee86c'
          );
        } else {
          s.playerLives = Math.max(0, s.playerLives - 1);
          s.playerLifeFlash = 1.4;
          this._showBanner(
            'AI SCORES!',
            s.playerLives === 0 ? 'YOU ARE OUT OF LIVES!' : `YOU LOSE A LIFE! (${s.playerLives} LEFT)`,
            '#ff3b4a'
          );
        }
        this._enterResultPause();
        return;
      }

      // 4) MISS (Wide or Over the bar!)
      Audio.miss();
      const reason = bz >= GEOM.GOAL_HEIGHT - 2 ? 'OVER THE BAR!' : 'SHOT WIDE!';
      // Keep ball flying past goal line
      s.ball.vx = (bx - s.shotStart.x) * 0.9;
      s.ball.vy = -120;
      s.ball.vz = bz >= GEOM.GOAL_HEIGHT ? 30 : 10;

      this._handleMissOutcome(isPlayerShooting, reason);
    }

    _handleMissOutcome(wasPlayerShooting, reason) {
      const s = this.state;
      setTimeout(() => Audio.swap(), 260);

      if (wasPlayerShooting) {
        // Player missed -> Player goes into goal!
        s.attacker = 'ai';
        this._showBanner('MISS! INTO GOAL!', `${reason} — YOU'RE IN GOAL NOW!`, '#ff3b4a');
      } else {
        // AI missed -> AI goes back into goal, Player shoots again!
        s.attacker = 'player';
        this._showBanner('AI MISSES!', `${reason} — YOUR TURN TO SHOOT!`, '#ffd93d');
      }
      this._enterResultPause();
    }

    _checkKeeperSave(bx, bz, k, isAIKeeper) {
      const reach = isAIKeeper ? this.diffCfg.aiKeeperDiveReach : 40;
      if (k.diveTimer > 0 && k.diveDir !== 0) {
        // Diving left or right: stretched horizontal glove reach!
        const minX = k.diveDir < 0 ? k.x - reach : k.x - 10;
        const maxX = k.diveDir > 0 ? k.x + reach : k.x + 10;
        return bx >= minX && bx <= maxX && bz <= 44;
      } else if (k.diveTimer > 0 && k.diveDir === 0) {
        // Center jump save (high reach!)
        return Math.abs(bx - k.x) <= 20 && bz <= 48;
      } else {
        // Standing keeper
        return Math.abs(bx - k.x) <= 16 && bz <= 34;
      }
    }

    _enterResultPause() {
      const s = this.state;
      s.phase = 'RESULT_PAUSE';
      s.phaseTimer = 1.85;
      this._updateDeckHUD('RESULT', 'PRESS SPACE TO CONTINUE', '');
    }

    /* ======================================================================
       KEEPER CONTROLLERS (PLAYER & AI)
       ====================================================================== */
    _updatePlayerKeeper(dt) {
      const k = this.state.keeper;
      if (k.diveCooldown > 0) k.diveCooldown = Math.max(0, k.diveCooldown - dt);

      // Horizontal movement input
      let moveDir = 0;
      if (this.keys.left && !this.keys.right) moveDir = -1;
      else if (this.keys.right && !this.keys.left) moveDir = 1;
      k.moveDir = moveDir;

      if (k.diveTimer > 0) {
        k.diveTimer = Math.max(0, k.diveTimer - dt);
        const diveProgress = 1 - k.diveTimer / 0.44;
        if (k.diveDir !== 0) {
          // Explosive horizontal dive gliding to a slide
          const diveSpeed = 245 * (1 - diveProgress * 0.55);
          k.vx = k.diveDir * diveSpeed;
          k.x += k.vx * dt;
          k.z = Math.sin(diveProgress * Math.PI) * 12;
        } else {
          // Upright jump
          k.vx = 0;
          k.z = Math.sin(diveProgress * Math.PI) * 16;
        }
        if (k.diveTimer === 0) {
          k.z = 0;
          k.diveDir = 0;
        }
      } else {
        const speed = 205;
        k.vx = moveDir * speed;
        k.x += k.vx * dt;
        k.z = 0;
      }

      // Clamp keeper along goal mouth
      k.x = Math.max(GEOM.GOAL_LEFT + 10, Math.min(GEOM.GOAL_RIGHT - 10, k.x));
    }

    _updateAIKeeper(dt) {
      const s = this.state;
      const k = s.keeper;
      const cfg = this.diffCfg;

      if (k.diveTimer > 0) {
        this._decayKeeperDive(dt);
        return;
      }

      if (k.aiReactTimer > 0) {
        k.aiReactTimer -= dt;
        return;
      }

      const dx = k.aiTargetX - k.x;
      const absDx = Math.abs(dx);

      // Dive if ball is getting close and target is to the side
      if (!k.aiDived && s.shotFlightT > 0.35 && absDx > 16) {
        k.aiDived = true;
        k.diveDir = dx < 0 ? -1 : 1;
        k.diveTimer = 0.44;
        k.z = 9;
        Audio.dive();
        return;
      }

      // Otherwise sidestep toward target
      const step = Math.min(absDx, cfg.aiKeeperSpeed * dt);
      k.vx = dx === 0 ? 0 : Math.sign(dx) * cfg.aiKeeperSpeed;
      k.x += Math.sign(dx) * step;
      k.x = Math.max(GEOM.GOAL_LEFT + 12, Math.min(GEOM.GOAL_RIGHT - 12, k.x));
    }

    _decayKeeperDive(dt) {
      const k = this.state.keeper;
      if (k.diveTimer <= 0) return;
      k.diveTimer = Math.max(0, k.diveTimer - dt);
      const p = 1 - k.diveTimer / 0.44;
      if (k.diveDir !== 0) {
        k.x += k.diveDir * 195 * (1 - p * 0.55) * dt;
        k.z = Math.sin(p * Math.PI) * 11;
      } else {
        k.z = Math.sin(p * Math.PI) * 14;
      }
      k.x = Math.max(GEOM.GOAL_LEFT + 10, Math.min(GEOM.GOAL_RIGHT - 10, k.x));
      if (k.diveTimer === 0) {
        k.z = 0;
        k.diveDir = 0;
      }
    }

    _stepPostShotBall(dt) {
      const b = this.state.ball;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.vz -= 260 * dt;

      // Clamp inside back of net if ball went in!
      if (b.y < GEOM.GOAL_LINE_Y - 14 && b.x > GEOM.GOAL_LEFT && b.x < GEOM.GOAL_RIGHT && b.z < GEOM.GOAL_HEIGHT) {
        b.y = GEOM.GOAL_LINE_Y - 14;
        b.vy *= -0.2;
        b.vx *= 0.6;
      }

      if (b.z <= 0) {
        b.z = 0;
        if (Math.abs(b.vz) > 25) {
          b.vz = -b.vz * 0.45;
        } else {
          b.vz = 0;
        }
        b.vx *= Math.pow(0.25, dt);
        b.vy *= Math.pow(0.25, dt);
      }
      b.spinAngle += Math.hypot(b.vx, b.vy) * dt * 0.08;
      if (b.trail.length > 0) b.trail.shift();
    }

    /* ======================================================================
       PARTICLES, FLOATERS & BANNERS
       ====================================================================== */
    _spawnParticles(x, y, z, color, count) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 25 + Math.random() * 85;
        const maxLife = 0.28 + Math.random() * 0.35;
        this.state.particles.push({
          x,
          y,
          z,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd * 0.6,
          vz: 30 + Math.random() * 75,
          size: Math.random() < 0.5 ? 2 : 3,
          color,
          life: maxLife,
          maxLife,
        });
      }
    }

    _updateParticles(dt) {
      const arr = this.state.particles;
      for (let i = arr.length - 1; i >= 0; i--) {
        const p = arr[i];
        p.life -= dt;
        if (p.life <= 0) {
          arr.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z = Math.max(0, p.z + p.vz * dt);
        p.vz -= 220 * dt;
      }
    }

    _addFloater(x, y, text, color, size = 8) {
      this.state.floaters.push({
        x: Math.max(60, Math.min(GEOM.W - 60, x)),
        y,
        text,
        color,
        size,
        life: 0.95,
      });
    }

    _updateFloaters(dt) {
      const arr = this.state.floaters;
      for (let i = arr.length - 1; i >= 0; i--) {
        const f = arr[i];
        f.life -= dt;
        f.y -= 18 * dt;
        if (f.life <= 0) arr.splice(i, 1);
      }
    }

    _showBanner(title, sub, color) {
      this.state.banner = {
        title,
        sub,
        color,
        timer: 1.85,
        maxTimer: 1.85,
      };
    }

    _triggerShake(intensity, duration) {
      this.state.shakeIntensity = intensity;
      this.state.shakeTimer = duration;
      this.state.shakeMax = duration;
    }

    _updateDeckHUD(pillText, promptText, pillClass) {
      this.hudPhase.textContent = pillText;
      this.hudPhase.className = 'phase-pill' + (pillClass ? ' ' + pillClass : '');
      this.hudPrompt.textContent = promptText;
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.redAssGame = new RedAssGame();
  });
})();
