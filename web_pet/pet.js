(() => {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const MODE = params.get("mode") === "preview" ? "preview" : "desktop";
  const IS_PREVIEW = MODE === "preview";
  if (IS_PREVIEW) {
    document.body.classList.add("mode-preview");
  }

  const hasWebViewHost =
    !IS_PREVIEW &&
    typeof window.chrome === "object" &&
    window.chrome &&
    window.chrome.webview &&
    typeof window.chrome.webview.postMessage === "function";

  function postHost(msg) {
    if (!hasWebViewHost) return;
    try {
      window.chrome.webview.postMessage(JSON.stringify(msg));
    } catch (_) {}
  }

  // ------------------------------------------------------------------ DOM
  const petRoot = document.getElementById("app");
  const canvas = document.getElementById("l2d-canvas");
  const previewHud = document.getElementById("preview-hud");
  const previewFpsEl = document.getElementById("preview-fps");
  const previewExpEl = document.getElementById("preview-exp");
  const pomoPill = document.getElementById("pomo-pill");
  const watchPill = document.getElementById("watch-pill");
  const dropOverlay = document.getElementById("drop-overlay");
  const bubbleWrap = document.getElementById("bubble-wrap");
  const bubbleEl = document.getElementById("bubble");
  const bubbleMeta = document.getElementById("bubble-meta");
  const bubbleText = document.getElementById("bubble-text");
  const quickBar = document.getElementById("quick-bar");
  const qbChat = document.getElementById("qb-chat");
  const qbMute = document.getElementById("qb-mute");
  const qbFrame = document.getElementById("qb-frame");
  const qbClear = document.getElementById("qb-clear");
  const chatBox = document.getElementById("chat-box");
  const chatInput = document.getElementById("chat-input");
  const chatClose = document.getElementById("chat-close");
  const ctxMenu = document.getElementById("ctx-menu");
  const ctxWatchTts = document.getElementById("ctx-watch-tts");
  const ctxWatchPause = document.getElementById("ctx-watch-pause");
  const ctxWatchStop = document.getElementById("ctx-watch-stop");
  const ctxPomo = document.getElementById("ctx-pomo");
  const ctxHydrate = document.getElementById("ctx-hydrate");
  const ctxExpToggle = document.getElementById("ctx-exp-toggle");
  const ctxExpDrawer = document.getElementById("ctx-exp-drawer");
  const ctxOutfitToggle = document.getElementById("ctx-outfit-toggle");
  const ctxOutfitDrawer = document.getElementById("ctx-outfit-drawer");
  const ctxMute = document.getElementById("ctx-mute");
  const ctxLock = document.getElementById("ctx-lock");
  const statusOverlay = document.getElementById("status-overlay");

  if (IS_PREVIEW && previewHud) {
    previewHud.hidden = false;
  }

  // ------------------------------------------------------------------ 大肥鱼参数映射表（直接驱动 Core 参数，避免单表情覆盖穿搭）
  const EXPRESSION_PARAMS = {
    "黑脸": { key1: 1.0 },
    "流泪": { key2: 1.0 },
    "圈圈眼": { key3: 1.0, key4: 0.0, key5: 0.0, key6: 0.0 },
    "爱心眼": { key4: 1.0, key3: 0.0, key5: 0.0, key6: 0.0 },
    "＞＜": { key5: 1.0, key3: 0.0, key4: 0.0, key6: 0.0 },
    "屑屑眼": { key6: 1.0, key3: 0.0, key4: 0.0, key5: 0.0 },
    "脸红": { key7: 1.0 },
    "加载": { key8: 1.0 },
    "兔牙": { key9: 1.0 },
    "钢盆": { key10: 1.0 },
    "黑框眼镜": { key11: 1.0 },
    "单片眼镜": { key12: 1.0 },
    "流冷汗": { key13: 1.0 },
    "前倾": { LeanInput: -30.0 },
  };
  // 3 组配对手势的稳定保持参数（来自对应 .motion3.json 终点曲线，置于 physics 之前平滑驱动）
  const GESTURE_PARAMS = {
    hand_chest: { Movement2: 1.0, Param59: 0.476, Param60: 0.86, Param62: 0.034 },
    foxtail: { Movement1: 1.0, Param36: 0.04, Param39: 0.2, Param41: -0.732 },
    point_finger: { Movement3: 1.0, Param40: 1.0, Param39: 0.322, Param41: 0.702 },
  };
  // 实测有真实形变/图层的 VBridger 微表情预设（物理前参数，已接入 NoseNeer / MouthSmile_L/R / BrowInnerUp / MouthRoll）
  const MICRO_PARAMS = {
    puff: { CheeckPuff: 0.95, Mouthpucker: 0.35, NoseNeer: 0.35, ParamBrowRY: -0.45, ParamBrowLY: -0.45 },
    tongue: { TongueOut: 1.0, MouthX: 0.25, MouthSmile_L: 0.45, REyeSquint: 0.75 },
    pout: { Mouthpucker: 0.95, MouthPuckerWiden: -0.5, CheeckPuff: 0.45, NoseNeer: 0.3, ParamBrowRY: -0.25, ParamBrowLY: -0.25 },
    smile: { EyeSmile: 0.95, MouthSmile_L: 0.6, MouthSmile_R: 0.6, ParamBrowRY: 0.35, ParamBrowLY: 0.35 },
    wink: { REyeSquint: 0.95, EyeSmile: 0.6, MouthSmile_L: 0.55 },
    shock: { MouthFunnel: 0.95, BrowInnerUp: 0.55, ParamBrowRY: 0.9, ParamBrowLY: 0.9 },
    smug: { MouthX: 0.78, MouthSmile_R: 0.85, MouthSmile_L: 0.12, NoseNeer: 0.42, REyeSquint: 0.45, LEyeSquint: 0.45, ParamBrowRY: 0.45, ParamBrowLY: -0.35 },
    sad: { EyeSmile: -0.82, BrowInnerUp: 0.85, ParamBrowRY: -0.78, ParamBrowLY: -0.78, Mouthpucker: 0.38 },
    shy_bite: { MouthRollLower: 0.72, MouthRollUpper: 0.25, EyeSmile: 0.35, BrowInnerUp: 0.3, ParamBrowRY: -0.15, ParamBrowLY: -0.15 },
    tsun_nose: { NoseNeer: 0.85, MouthSmile_R: 0.48, MouthX: 0.42, REyeSquint: 0.35, ParamBrowRY: 0.25, ParamBrowLY: -0.25 },
    focus: { BrowInnerUp: 0.65, REyeSquint: 0.25, LEyeSquint: 0.25, ParamBrowRY: -0.2, ParamBrowLY: -0.2 },
  };
  const EYE_EXP_SET = new Set(["圈圈眼", "爱心眼", "＞＜", "屑屑眼"]);
  // 非零默认值的参数表（避免归零误伤）
  const NON_ZERO_DEFAULTS = { Clothes1: 1.0, Clothes5: 1.0, Shine: -1.0 };

  // ------------------------------------------------------------------ 全局状态
  const state = {
    cfg: null,
    skins: [{ id: "default", label: "原版深蓝女仆" }],
    ws: null,
    wsRetryTimer: null,
    app: null,
    model: null,
    attachmentLayer: null,
    interleavedRoot: null,
    activePixiRenderer: null,
    attachmentSprites: [],
    texAlphaMasks: [],
    texAlphaReady: false,
    lastHitMorphSig: "",
    modelLoadedKey: "",
    loadingModel: false,
    pendingReload: false,
    basePhysicsFps: 60,

    // 自适应帧率与休眠
    paused: false,
    pauseReason: "",
    hostVisible: true,
    fullscreenPaused: false,
    lastActiveTs: performance.now(),
    lastFrameTs: 0,
    fpsSamples: 0,
    fpsWindowTs: performance.now(),
    currentFps: 0,

    // 表情/微表情/兽耳/手势/穿搭/彩蛋层
    activeExpressions: new Set(),
    expResetTimer: null,
    activeMicro: "",
    microResetTimer: null,
    activeEar: "",
    earStartTs: 0,
    earEndTs: 0,
    sparkleEndTs: 0,
    sparkleWasActive: false,
    lastStatusSig: "",
    activeGesture: "",
    gestureResetTimer: null,
    thinking: false,
    thinkingExp: "加载",
    dazing: false,
    dazeGraceUntil: 0,
    dazeAutoStopTimer: null,
    lastUserInteractTs: performance.now(),
    paramCurrent: {}, // { paramId: currentValue }
    postParamCurrent: {}, // 物理后参数平滑缓存（兽耳 / 宝石星光）

    // 抚摸（来回揉头）与连戳连击状态
    petTracker: { zone: "", lastX: 0, lastDir: 0, flips: 0, startTs: 0, cooldownUntil: 0 },
    comboTracker: { zone: "", count: 0, lastTs: 0 },

    // 视线追踪 + 眨眼 + 呼吸 + 轻弹动画 + 活人感引擎（微扫视/拖拽惯性/打字凝视/昼夜/音乐律动）
    gazeTargetX: 0,
    gazeTargetY: 0,
    gazeX: 0,
    gazeY: 0,
    saccadeX: 0,
    saccadeY: 0,
    saccadeTargetX: 0,
    saccadeTargetY: 0,
    saccadeTimer: 1.8,
    lastMouseMoveTs: performance.now(),
    cursorOverPet: false,
    isVideoPlayerFg: false,
    blinkTimer: 2.5,
    blinkPhase: 0,
    blinkValue: 1.0,
    touchBounce: 0.0,
    typingActive: false,
    dragPhys: { x: 0, y: 0, vx: 0, vy: 0 },
    shakeTracker: { lastDir: 0, flips: 0, startTs: 0, cooldownUntil: 0 },
    circadian: { period: "day", eyeMax: 1.0, blinkScale: 1.0, breathScale: 1.0, dazeFactor: 1.0 },
    music: { level: 0, beat: 0, smoothLevel: 0, smoothBeat: 0, swaySign: 1, lastBeatTs: 0, earPulse: 0 },
    tailGlowWasActive: false,
    cryWasActive: false,
    windGust: 0.0,
    windGustDir: 1,
    ahogePulledUntil: 0,
    ahogeRegrowNotified: true,

    // 桌面陪伴状态（硬件感知 / 前台写代码眼镜 / 番茄钟 / 喝水 / 整点 / 深夜关怀 / 拖放音乐）
    tempWorkGlasses: false,
    lastFgProc: "",
    watch: {
      active: false,
      title: "",
      pos: 0,
      dur: 0,
      paused: false,
      watch_gaze: true,
      tts_enabled: false,
      bridge_port: 9377,
    },
    pomoEndTs: 0,
    pomoMins: 25,
    pomoTimer: null,
    lastHydrateTs: Date.now(),
    lastChimeHourKey: "",
    lastLateNightDate: "",
    lowBattCooldownUntil: 0,
    highLoadStreak: 0,
    highLoadCooldownUntil: 0,
    droppedAudioUrl: "",
    droppedAudioEl: null,
    droppedAudioSrcNode: null,

    // 语音队列与 VBridger 真五元音口型 / 闭唇爆破音 / 五层情绪化说话演绎状态
    speechQueue: [],
    speaking: false,
    bubbleTimer: null,
    lipOpen: 0.0,
    lipForm: 0.0,
    lipJaw: 0.0,
    lipFunnel: 0.0,
    lipWiden: 0.0,
    lipPress: 0.0,
    lipVowels: { a: 0, i: 0, u: 0, e: 0, o: 0, sil: 1.0 },
    lipVowelsWereActive: false,
    speechEnergy: 0.0,
    speechPrevEnergy: 0.0,
    speechAccent: 0.0,
    speechAct: {
      active: false,
      style: "focus",
      intensity: 1.0,
      endingCue: "none",
      gazeBias: "direct",
      visemes: "",
      midBeats: [],
      firedBeats: 0,
      startMs: 0,
      estDurMs: 2400,
      preStartUntilMs: 0,
      followThroughUntilMs: 0,
      followThroughCue: "none",
      followThroughStyle: "focus",
      followThroughIntensity: 1.0,
      shiftSign: 1,
      shiftTarget: 1,
      beatNod: 0,
      onsetBurst: 0,
      tailPhase: 0,
      tailSmoothAmp: 0,
      tailSmoothBias: 0,
      shoulderSmoothY: 0,
      shoulderSmoothZ: 0,
    },
    pseudoLipEndTs: 0,
    pseudoLipCancel: null,
    audioCtx: null,
    analyser: null,
    freqBins: null,
    currentAudioEl: null,
    currentAudioSrcNode: null,

    // 交互
    chatOpen: false,
    ctxOpen: false,
    hoveringChar: false,
    lastHitPushTs: 0,
    hitPushTimer: null,
    previewDrag: false,
    previewDragStart: { x: 0, y: 0, ox: 0, oy: 0 },
  };

  function markActive(isUserInteract = false) {
    const now = performance.now();
    state.lastActiveTs = now;
    if (isUserInteract) {
      state.lastUserInteractTs = now;
      if (state.dazing && now > state.dazeGraceUntil) {
        stopDaze(true);
      }
    }
  }

  function showOverlay(text) {
    if (!statusOverlay) return;
    if (!text) {
      statusOverlay.hidden = true;
    } else {
      statusOverlay.textContent = text;
      statusOverlay.hidden = false;
    }
  }

  // ------------------------------------------------------------------ 气泡与音频口型队列
  function clearBubble() {
    if (state.bubbleTimer) {
      clearTimeout(state.bubbleTimer);
      state.bubbleTimer = null;
    }
    if (bubbleWrap) bubbleWrap.hidden = true;
    if (bubbleEl) bubbleEl.classList.remove("thinking");
    scheduleHitRegionsUpdate(true);
  }

  function showBubble(text, { meta = "", thinking = false, holdSec = 7.0 } = {}) {
    if (!bubbleWrap || !bubbleText) return;
    if (state.bubbleTimer) {
      clearTimeout(state.bubbleTimer);
      state.bubbleTimer = null;
    }
    if (!text) {
      clearBubble();
      return;
    }
    if (bubbleMeta) {
      if (meta) {
        bubbleMeta.textContent = meta;
        bubbleMeta.hidden = false;
      } else {
        bubbleMeta.hidden = true;
      }
    }
    bubbleText.textContent = text;
    bubbleEl.classList.toggle("thinking", !!thinking);
    bubbleWrap.hidden = false;
    markActive();
    scheduleHitRegionsUpdate(true);

    if (!thinking && holdSec > 0) {
      state.bubbleTimer = setTimeout(() => {
        if (!state.speaking && !state.thinking) {
          clearBubble();
        }
      }, holdSec * 1000);
    }
  }

  function setThinking(active, expName, earAction) {
    state.thinking = !!active;
    if (expName) state.thinkingExp = expName;
    if (active) {
      markActive(true);
      if (earAction) triggerEar(earAction, 1.8);
      showBubble("正在思考中…", { thinking: true, holdSec: 0 });
    } else {
      markActive();
      if (bubbleEl && bubbleEl.classList.contains("thinking")) {
        clearBubble();
      }
    }
    updatePreviewHud();
  }

  function ensureAudioGraph() {
    if (state.audioCtx) {
      if (state.audioCtx.state === "suspended") {
        state.audioCtx.resume().catch(() => {});
      }
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      state.audioCtx = new AC();
      state.analyser = state.audioCtx.createAnalyser();
      state.analyser.fftSize = 512;
      state.analyser.smoothingTimeConstant = 0.45;
      state.analyser.connect(state.audioCtx.destination);
      state.freqBins = new Uint8Array(state.analyser.frequencyBinCount);
      return true;
    } catch (_) {
      return false;
    }
  }

  function stopCurrentAudio() {
    if (state.currentAudioEl) {
      try {
        state.currentAudioEl.pause();
        state.currentAudioEl.src = "";
      } catch (_) {}
      state.currentAudioEl = null;
    }
    if (state.currentAudioSrcNode) {
      try {
        state.currentAudioSrcNode.disconnect();
      } catch (_) {}
      state.currentAudioSrcNode = null;
    }
  }

  function playSegmentAudio(url, volume, { preloadedAudio = null, onStart = null } = {}) {
    return new Promise((resolve) => {
      stopCurrentAudio();
      const audio = preloadedAudio || new Audio();
      if (!preloadedAudio) {
        audio.crossOrigin = "anonymous";
        audio.src = url;
      }
      audio.volume = Math.max(0, Math.min(1, volume));
      state.currentAudioEl = audio;

      let started = false;
      const fireStart = () => {
        if (started) return;
        started = true;
        clearTimeout(startGuardTimer);
        if (typeof onStart === "function") {
          try {
            onStart();
          } catch (_) {}
        }
      };

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(startGuardTimer);
        clearTimeout(maxTimer);
        fireStart();
        stopCurrentAudio();
        resolve();
      };

      // 最多等 260ms 兜底触发字幕，正常本机音频 20~60ms 内即在 playing 事件同帧切出字幕与表情
      const startGuardTimer = setTimeout(fireStart, 260);
      const maxTimer = setTimeout(done, 45000);

      audio.addEventListener("playing", fireStart, { once: true });
      audio.addEventListener("ended", done, { once: true });
      audio.addEventListener("error", done, { once: true });

      if (ensureAudioGraph()) {
        try {
          const src = state.audioCtx.createMediaElementSource(audio);
          src.connect(state.analyser);
          state.currentAudioSrcNode = src;
        } catch (_) {}
      }

      const p = audio.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => done());
      }
    });
  }

  function preloadSegmentAudio(seg) {
    if (!seg || !seg.audio_url || seg._preloadedAudio) return;
    const audioCfg = (state.cfg && state.cfg.audio) || {};
    if (IS_PREVIEW || seg.force_mute || audioCfg.play_desktop_audio === false) return;
    try {
      const a = new Audio();
      a.crossOrigin = "anonymous";
      a.preload = "auto";
      a.src = seg.audio_url;
      a.load();
      seg._preloadedAudio = a;
    } catch (_) {}
  }

  function enqueueSegment(seg) {
    if (!seg) return;
    preloadSegmentAudio(seg);
    if (state.speechQueue.length > 16) {
      const dropped = state.speechQueue.shift();
      if (dropped && dropped._preloadedAudio) {
        try {
          dropped._preloadedAudio.src = "";
        } catch (_) {}
        dropped._preloadedAudio = null;
      }
    }
    state.speechQueue.push(seg);
    // 若当前正在播纯文字假口型且刚收到补充纯音频段，立刻中断假口型进入真实音频播放
    if (!seg.display_text && seg.audio_url && typeof state.pseudoLipCancel === "function") {
      state.pseudoLipCancel();
    }
    if (!state.speaking) {
      drainSpeechQueue();
    }
  }

  function sleepCancellable(ms) {
    return new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        if (state.pseudoLipCancel === finish) {
          state.pseudoLipCancel = null;
        }
        resolve();
      };
      const timer = setTimeout(finish, ms);
      state.pseudoLipCancel = finish;
    });
  }

  async function drainSpeechQueue() {
    if (state.speaking) return;
    state.speaking = true;
    const resumeDropped = !!(state.droppedAudioEl && !state.droppedAudioEl.paused);
    if (resumeDropped) {
      try {
        state.droppedAudioEl.pause();
      } catch (_) {}
    }
    postHost({ type: "pet_speaking_state", speaking: true });
    let lastHoldSec = Number((state.cfg && state.cfg.bridge && state.cfg.bridge.bubble_hold_sec) || 7.5);
    let showedText = false;
    try {
      while (state.speechQueue.length > 0) {
        const seg = state.speechQueue.shift();
        if (!seg) continue;
        setThinking(false);
        markActive();

        // 触发本句表情、微表情、兽耳、星光与手势（表情回正遵循 mapping.auto_reset_sec，气泡停留遵循 bridge.bubble_hold_sec）
        const cfgReset = Number((state.cfg && state.cfg.mapping && state.cfg.mapping.auto_reset_sec) || 8.0);
        const cfgBubbleHold = Number((state.cfg && state.cfg.bridge && state.cfg.bridge.bubble_hold_sec) || 7.5);
        const expResetSec =
          seg.source === "touch"
            ? Number(seg.reset_sec || seg.hold_sec || 5.0)
            : Number(seg.reset_sec || cfgReset);
        const holdSec =
          seg.source === "touch"
            ? Number(seg.hold_sec || 5.0)
            : Number(seg.hold_sec || cfgBubbleHold);

        const meta = seg.meta_override || (seg.tone ? `${seg.tone}${seg.tier ? " · " + seg.tier : ""}` : "");
        const presentVisuals = () => {
          const nowAct = performance.now();
          const sa = state.speechAct;
          sa.active = true;
          sa.style = String(seg.speech_style || "focus");
          sa.intensity = Math.max(0.45, Math.min(1.5, Number(seg.speech_intensity || 1.0)));
          sa.endingCue = String(seg.ending_cue || "none");
          sa.gazeBias = String(seg.gaze_bias || "direct");
          sa.visemes = String(seg.visemes || "");
          sa.midBeats = Array.isArray(seg.mid_beats) ? seg.mid_beats : [];
          sa.firedBeats = 0;
          sa.startMs = nowAct;
          sa.estDurMs = Math.max(900, Number(seg.duration_hint || 2.4) * 1000);
          sa.preStartUntilMs = nowAct + 150;
          sa.followThroughUntilMs = 0;
          sa.onsetBurst = 1.0;
          sa.beatNod = 0.0;
          const initSign = Math.random() > 0.5 ? 1 : -1;
          sa.shiftTarget = initSign;
          if (!sa.shiftSign) sa.shiftSign = initSign;

          if (Array.isArray(seg.expressions) && seg.expressions.length > 0) {
            applyTemporaryExpressions(seg.expressions, expResetSec);
          }
          if (seg.micro) {
            applyMicro(seg.micro, expResetSec);
          }
          if (seg.ear) {
            triggerEar(seg.ear, Math.min(expResetSec, 6.5));
          }
          if (seg.sparkle) {
            triggerSparkle(3.2);
          }
          if (seg.gesture) {
            triggerGesture(seg.gesture, true, expResetSec + 1.0);
          }
          if (seg.display_text) {
            lastHoldSec = holdSec;
            showedText = true;
            // 播报期间不启动早退定时器，避免长语音播完后气泡卡死不消失
            showBubble(seg.display_text, { meta, thinking: false, holdSec: 0 });
          }
        };

        const audioCfg = (state.cfg && state.cfg.audio) || {};
        const allowSound = !IS_PREVIEW && !seg.force_mute && audioCfg.play_desktop_audio !== false;
        const volume = typeof audioCfg.volume === "number" ? audioCfg.volume : 0.85;

        if (seg.audio_url && allowSound) {
          state.pseudoLipEndTs = 0;
          const preloaded = seg._preloadedAudio || null;
          seg._preloadedAudio = null;
          await playSegmentAudio(seg.audio_url, volume, {
            preloadedAudio: preloaded,
            onStart: presentVisuals,
          });
        } else {
          presentVisuals();
          const dur = Number(seg.duration_hint || 2.2);
          if (dur > 0 && audioCfg.pseudo_lipsync_fallback !== false) {
            state.pseudoLipEndTs = performance.now() + dur * 1000;
            await sleepCancellable(Math.min(dur * 1000, 9000));
            state.pseudoLipEndTs = 0;
          } else {
            await sleepCancellable(900);
          }
        }

        // 本句结束 → 进入 1.45 秒句末标点余韵收尾（问句歪头等回复 / 感叹号点头闪光 / ~ 晃肩笑）
        const endNow = performance.now();
        const sa = state.speechAct;
        sa.active = false;
        if (sa.endingCue && sa.endingCue !== "none") {
          sa.followThroughCue = sa.endingCue;
          sa.followThroughStyle = sa.style;
          sa.followThroughIntensity = sa.intensity;
          sa.followThroughUntilMs = endNow + (state.speechQueue.length > 0 ? 450 : 1450);
          if (sa.endingCue === "exclaim") {
            triggerSparkle(1.4);
          }
        }
      }
    } finally {
      state.speaking = false;
      state.speechAct.active = false;
      state.pseudoLipEndTs = 0;
      state.pseudoLipCancel = null;
      postHost({ type: "pet_speaking_state", speaking: false });
      // 全部语音播完后，统一按最后一句的 holdSec 倒计时收起气泡
      if (showedText && !state.thinking && bubbleWrap && !bubbleWrap.hidden && lastHoldSec > 0) {
        if (state.bubbleTimer) clearTimeout(state.bubbleTimer);
        state.bubbleTimer = setTimeout(() => {
          if (!state.speaking && !state.thinking) {
            clearBubble();
          }
        }, lastHoldSec * 1000);
      }
      if (resumeDropped && state.droppedAudioEl) {
        try {
          state.droppedAudioEl.play().catch(() => {});
        } catch (_) {}
      }
    }
  }

  // ------------------------------------------------------------------ 表情与手势控制
  function applyTemporaryExpressions(names, resetSec = 8.0) {
    if (!Array.isArray(names)) return;
    for (const name of names) {
      if (!name) continue;
      if (EYE_EXP_SET.has(name)) {
        for (const e of EYE_EXP_SET) state.activeExpressions.delete(e);
      }
      state.activeExpressions.add(name);
    }
    markActive();
    updatePreviewHud();

    if (state.expResetTimer) clearTimeout(state.expResetTimer);
    const autoReset = Number(resetSec || (state.cfg && state.cfg.mapping && state.cfg.mapping.auto_reset_sec) || 8.0);
    if (autoReset > 0) {
      const scheduleReset = (delayMs) => {
        state.expResetTimer = setTimeout(() => {
          if (state.speaking) {
            scheduleReset(1500);
            return;
          }
          state.expResetTimer = null;
          state.activeExpressions.clear();
          updatePreviewHud();
          reportStatusNow();
        }, delayMs);
      };
      scheduleReset(autoReset * 1000);
    }
  }

  function reportStatusNow(force = true) {
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) return;
    const pomoRem = state.pomoEndTs ? Math.max(0, Math.ceil((state.pomoEndTs - Date.now()) / 1000)) : 0;
    const payload = {
      type: "status",
      fps: state.paused ? 0 : state.currentFps,
      paused: state.paused,
      pause_reason: state.pauseReason,
      active_expressions: Array.from(state.activeExpressions),
      active_micro: state.activeMicro,
      active_ear: state.activeEar,
      active_gesture: state.activeGesture,
      dazing: state.dazing,
      pomo_active: pomoRem > 0,
      pomo_remaining_sec: pomoRem,
    };
    const sig = `${payload.paused}|${payload.pause_reason}|${payload.fps}|${payload.active_expressions.join(",")}|${payload.active_micro}|${payload.active_ear}|${payload.active_gesture}|${payload.dazing}|${payload.pomo_active}|${Math.floor(pomoRem / 5)}`;
    if (!force && payload.paused && sig === state.lastStatusSig) return;
    state.lastStatusSig = sig;
    sendWs(payload);
  }

  function applyMicro(mid, resetSec = 7.5) {
    const mapCfg = (state.cfg && state.cfg.mapping) || {};
    if (mapCfg.enable_micro_expressions === false) return;
    if (state.microResetTimer) {
      clearTimeout(state.microResetTimer);
      state.microResetTimer = null;
    }
    state.activeMicro = MICRO_PARAMS[mid] ? mid : "";
    markActive();
    updatePreviewHud();
    reportStatusNow();
    if (state.activeMicro && resetSec > 0) {
      const scheduleMicroReset = (delayMs) => {
        state.microResetTimer = setTimeout(() => {
          if (state.speaking) {
            scheduleMicroReset(1500);
            return;
          }
          state.microResetTimer = null;
          state.activeMicro = "";
          updatePreviewHud();
          reportStatusNow();
        }, delayMs);
      };
      scheduleMicroReset(resetSec * 1000);
    }
  }

  function toggleMicro(mid, mode = "toggle") {
    if (!mid || !MICRO_PARAMS[mid]) return;
    if (state.microResetTimer) {
      clearTimeout(state.microResetTimer);
      state.microResetTimer = null;
    }
    const wantOn = mode === "on" ? true : mode === "off" ? false : state.activeMicro !== mid;
    state.activeMicro = wantOn ? mid : "";
    markActive(true);
    updatePreviewHud();
    reportStatusNow();
  }

  function triggerEar(eid, holdSec = 5.5) {
    const mapCfg = (state.cfg && state.cfg.mapping) || {};
    if (mapCfg.enable_ear_reactions === false) return;
    if (!eid) {
      state.activeEar = "";
      state.earEndTs = 0;
      return;
    }
    const now = performance.now();
    state.activeEar = eid;
    state.earStartTs = now;
    // 瞬时弹跳类动作自带短周期，姿态类保持 holdSec
    const dur =
      eid === "twitch_left" || eid === "twitch_right"
        ? 1.2
        : eid === "perk"
          ? 1.8
          : eid === "wiggle"
            ? 2.4
            : Math.max(2.0, holdSec);
    state.earEndTs = now + dur * 1000;
    markActive();
    reportStatusNow();
  }

  function triggerSparkle(durationSec = 3.2) {
    state.sparkleEndTs = performance.now() + Math.max(1.0, durationSec) * 1000;
    markActive();
  }

  function triggerWindGust(emitTouch = true) {
    state.windGust = 1.15;
    state.windGustDir = Math.random() > 0.5 ? 1 : -1;
    state.touchBounce = 0.85;
    markActive(true);
    if (emitTouch) {
      sendWs({ type: "touch", zone: "wind", kind: "gust" });
    }
  }

  function getActiveSkinMeta() {
    const outfit = (state.cfg && state.cfg.outfit) || {};
    const sid = String(outfit.skin || "default");
    return (state.skins || []).find((s) => s && s.id === sid) || null;
  }

  function getSkinVariant(outfit) {
    return outfit && outfit.skirt_short ? "long" : "short";
  }

  function isAhogeAutoHidden() {
    const outfit = (state.cfg && state.cfg.outfit) || {};
    if (outfit.hide_headdress) return false;
    const skinMeta = getActiveSkinMeta();
    return !!(skinMeta && skinMeta.auto_hide_ahoge);
  }

  function triggerPullAhoge(emitTouch = true) {
    const outfit = (state.cfg && state.cfg.outfit) || {};
    const autoHidden = isAhogeAutoHidden();
    if (outfit.hide_ahoge || autoHidden) {
      triggerEar("wiggle", 1.4);
      markActive(true);
      showBubble(
        autoHidden ? "呆毛藏在头饰下面防穿模啦，现在拔不到哦~" : "呆毛已经藏起来啦，现在拔不到哦~",
        { meta: "呆毛保护", holdSec: 3.5 }
      );
      return;
    }
    state.ahogePulledUntil = performance.now() + 8000;
    state.ahogeRegrowNotified = false;
    state.touchBounce = 1.2;
    markActive(true);
    if (emitTouch) {
      sendWs({ type: "touch", zone: "ahoge", kind: "pull" });
    }
  }

  // 原生 Live2D 微风物理风场（直接写入 physics._options.wind，驱动发丝/缎带/双袖/裙摆自然飘动）
  function updatePhysicsWind(dtSec, nowSec) {
    const phy = state.model && state.model.internalModel && state.model.internalModel.physics;
    if (!phy || !phy._options || !phy._options.wind) return;
    const winCfg = (state.cfg && state.cfg.window) || {};
    const mode = winCfg.wind_mode || "gentle";

    let wx = 0;
    let wy = 0;
    if (!state.dazing) {
      if (mode === "gentle") {
        wx = 0.14 + 0.12 * Math.sin(nowSec * 0.45) + 0.06 * Math.sin(nowSec * 1.13 + 0.8);
      } else if (mode === "medium") {
        wx = 0.28 + 0.22 * Math.sin(nowSec * 0.62) + 0.12 * Math.sin(nowSec * 1.48 + 0.5);
        wy = 0.04 * Math.sin(nowSec * 0.9);
      } else if (mode === "strong") {
        wx = 0.50 + 0.34 * Math.sin(nowSec * 0.85) + 0.18 * Math.sin(nowSec * 1.92);
        wy = 0.08 * Math.sin(nowSec * 1.25);
      }
    }

    if (state.windGust > 0.005) {
      wx += state.windGust * state.windGustDir * (0.75 + 0.25 * Math.sin(nowSec * 9.5));
      wy += state.windGust * 0.16;
      state.windGust *= Math.max(0, 1 - dtSec * 0.85);
    } else {
      state.windGust = 0;
    }

    phy._options.wind.x = Math.max(-1.6, Math.min(1.6, wx));
    phy._options.wind.y = Math.max(-0.5, Math.min(0.5, wy));
  }

  // 隐藏独立配饰拆装（基于实测安全的 5 个独立 Part，零改原文件）
  const HIDDEN_PART_MAP = [
    ["hide_headdress", "Part161"], // 女仆头箍
    ["hide_hairpin", "Part"],      // 蓝色蝴蝶结发夹 / DS 夹
    ["hide_back_bow", "Part135"],  // 身后大蝴蝶结
    ["hide_pen", "Part90"],        // 胸前口袋钢笔
    ["hide_ahoge", "Part3"],       // 头顶呆毛
  ];

  function applyHiddenParts(core, nowMs) {
    const outfit = (state.cfg && state.cfg.outfit) || {};
    const autoHideAhoge = isAhogeAutoHidden();
    const ahogeTempHidden = state.ahogePulledUntil > nowMs;
    if (!ahogeTempHidden && !state.ahogeRegrowNotified) {
      state.ahogeRegrowNotified = true;
      if (!outfit.hide_ahoge && !autoHideAhoge) {
        triggerEar("perk", 1.4);
        showBubble("咻——呆毛重新长回来啦！主人下次不许再拔了哦~", { meta: "呆毛回弹", holdSec: 4.0 });
      }
    }
    for (const [cfgKey, partId] of HIDDEN_PART_MAP) {
      const hidden =
        !!outfit[cfgKey] ||
        (cfgKey === "hide_ahoge" && (ahogeTempHidden || autoHideAhoge));
      try {
        core.setPartOpacityById(partId, hidden ? 0.0 : 1.0);
      } catch (_) {}
    }
  }

  function startDaze(manual = false) {
    if (state.dazing) return;
    if (state.dazeAutoStopTimer) {
      clearTimeout(state.dazeAutoStopTimer);
      state.dazeAutoStopTimer = null;
    }
    state.dazing = true;
    // 手动预览给 3.5 秒防误触保护，避免鼠标一动立刻打断 13 秒演示
    state.dazeGraceUntil = manual ? performance.now() + 3500 : 0;
    state.activeEar = "droop";
    state.earStartTs = performance.now();
    state.earEndTs = performance.now() + (manual ? 13600 : 600000);
    playMotionGroup("extra_脱捕");
    showBubble(manual ? "呼……进入 13 秒打盹发呆演示模式……" : "呼……好久没动静了，主人去忙了吗？我先靠边打个盹……", {
      holdSec: 5.5,
    });
    if (manual) {
      state.dazeAutoStopTimer = setTimeout(() => {
        if (state.dazing) stopDaze(false);
      }, 13600);
    }
    markActive();
    updatePreviewHud();
    reportStatusNow();
  }

  function stopDaze(showWakeBubble = false) {
    if (!state.dazing) return;
    if (state.dazeAutoStopTimer) {
      clearTimeout(state.dazeAutoStopTimer);
      state.dazeAutoStopTimer = null;
    }
    state.dazing = false;
    state.dazeGraceUntil = 0;
    const winCfg = (state.cfg && state.cfg.window) || {};
    if (state.model && state.model.internalModel && state.model.internalModel.motionManager) {
      try {
        state.model.internalModel.motionManager.stopAllMotions();
      } catch (_) {}
      if (winCfg.enable_idle_motion !== false) {
        playMotionGroup("Idle");
      }
    }
    triggerEar("perk", 1.8);
    if (showWakeBubble) {
      applyTemporaryExpressions(["圈圈眼"], 3.2);
      showBubble("唔？！主人回来了吗？我、我才没有打盹呢，一直在待命好不好！", { holdSec: 3.8 });
    }
    updatePreviewHud();
    reportStatusNow();
  }

  function toggleExpression(name, mode = "toggle") {
    if (!name) return;
    if (state.expResetTimer) {
      clearTimeout(state.expResetTimer);
      state.expResetTimer = null;
    }
    const exists = state.activeExpressions.has(name);
    const turnOn = mode === "on" ? true : mode === "off" ? false : !exists;
    if (turnOn) {
      if (EYE_EXP_SET.has(name)) {
        for (const e of EYE_EXP_SET) state.activeExpressions.delete(e);
      }
      state.activeExpressions.add(name);
    } else {
      state.activeExpressions.delete(name);
    }
    markActive(true);
    updatePreviewHud();
    reportStatusNow();
  }

  function clearExpressions() {
    stopDroppedAudio();
    stopCurrentAudio();
    if (typeof state.pseudoLipCancel === "function") {
      state.pseudoLipCancel();
    }
    for (const queued of state.speechQueue) {
      if (queued && queued._preloadedAudio) {
        try {
          queued._preloadedAudio.src = "";
        } catch (_) {}
        queued._preloadedAudio = null;
      }
    }
    state.speechQueue.length = 0;
    state.pseudoLipEndTs = 0;
    state.speechAct.active = false;
    state.speechAct.followThroughUntilMs = 0;
    state.speechAct.onsetBurst = 0;
    state.speechAct.beatNod = 0;
    if (state.thinking) {
      setThinking(false);
    }
    state.activeExpressions.clear();
    state.activeMicro = "";
    state.activeEar = "";
    state.earEndTs = 0;
    state.sparkleEndTs = 0;
    state.windGust = 0;
    if (state.dazing) stopDaze(false);
    if (state.expResetTimer) {
      clearTimeout(state.expResetTimer);
      state.expResetTimer = null;
    }
    if (state.microResetTimer) {
      clearTimeout(state.microResetTimer);
      state.microResetTimer = null;
    }
    if (state.activeGesture) {
      triggerGesture(state.activeGesture, false, 0);
    }
    markActive(true);
    updatePreviewHud();
    reportStatusNow();
  }

  function triggerGesture(gid, enabled, autoCloseSec = 0) {
    if (!gid) return;
    if (state.gestureResetTimer) {
      clearTimeout(state.gestureResetTimer);
      state.gestureResetTimer = null;
    }

    const wantOn = typeof enabled === "boolean" ? enabled : state.activeGesture !== gid;
    if (wantOn) {
      state.activeGesture = gid;
      if (autoCloseSec > 0) {
        const scheduleClose = (delayMs) => {
          state.gestureResetTimer = setTimeout(() => {
            if (state.activeGesture !== gid) return;
            if (state.speaking) {
              scheduleClose(1500);
              return;
            }
            triggerGesture(gid, false, 0);
          }, delayMs);
        };
        scheduleClose(autoCloseSec * 1000);
      }
    } else {
      if (state.activeGesture === gid || enabled === false) {
        if (state.activeGesture === gid) state.activeGesture = "";
      }
    }
    markActive();
    updatePreviewHud();
    reportStatusNow();
  }

  function playMotionGroup(group) {
    if (!state.model || !group) return;
    try {
      const priority =
        window.PIXI &&
        window.PIXI.live2d &&
        window.PIXI.live2d.MotionPriority
          ? window.PIXI.live2d.MotionPriority.FORCE
          : 3;
      state.model.motion(group, 0, priority);
      markActive();
    } catch (_) {}
  }

  // ------------------------------------------------------------------ 参数混合（阶段 1：物理前输入参数）
  // 注意：兽耳(LControl/RControl/Flip/Ear1~3)与星光(GemReflection/Kira*/Shine*)均为 physics3 输出项，
  // 必须在阶段 2（beforeModelUpdate，physics.evaluate 之后）写入，否则会被物理引擎覆盖！
  function computeTargetParams(nowMs) {
    const targets = {
      key1: 0, key2: 0, key3: 0, key4: 0, key5: 0, key6: 0,
      key7: 0, key8: 0, key9: 0, key10: 0, key11: 0, key12: 0, key13: 0,
      Clothes1: 1.0, Clothes2: 0, Clothes3: 0, Clothes4: 0, Clothes5: 1.0,
      LeanInput: 0,
      Movement1: 0, Movement2: 0, Movement3: 0,
      Param36: 0, Param39: 0, Param40: 0, Param41: 0, Param42: 0, Param43: 0,
      Param59: 0, Param60: 0, Param61: 0, Param62: 0,
      // VBridger 微表情与口型输入参数（含已解锁的高阶面部通道）
      CheeckPuff: 0, TongueOut: 0, Mouthpucker: 0, MouthFunnel: 0, MouthPuckerWiden: 0, MouthPressLipOpen: 0, MouthX: 0,
      MouthSmile_L: 0, MouthSmile_R: 0, NoseNeer: 0, BrowInnerUp: 0, MouthRollUpper: 0, MouthRollLower: 0,
      EyeSmile: 0, REyeSquint: 0, LEyeSquint: 0, ParamBrowRY: 0, ParamBrowLY: 0,
    };

    // 1) 常驻穿搭层（Clothes1/Clothes5 在 moc3 中默认值为 1.0，exp3 为 Add -1.0）
    const outfit = (state.cfg && state.cfg.outfit) || {};
    if (outfit.skirt_short) targets.Clothes1 = 0.0;
    if (outfit.body_type === "type1") targets.Clothes2 = 0.4;
    else if (outfit.body_type === "type2") targets.Clothes2 = 1.0;
    if (outfit.chest_cloth) targets.Clothes3 = 1.0;
    if (outfit.barefoot) targets.Clothes4 = 1.0;
    if (outfit.tail_hidden) targets.Clothes5 = 0.0;
    if (outfit.glasses === "black") targets.key11 = 1.0;
    else if (outfit.glasses === "monocle") targets.key12 = 1.0;
    else if (state.tempWorkGlasses) targets.key11 = 1.0; // 前台写代码/办公时临时戴黑框眼镜，不修改常驻穿搭

    // 1b) 皮肤变体专属参数覆写（如凤冠霞帔短裙借用长裙全长网格渲染真实过膝短马面裙）
    const activeMeta = getActiveSkinMeta();
    if (activeMeta && activeMeta.variant_params && typeof activeMeta.variant_params === "object") {
      const vp = activeMeta.variant_params[getSkinVariant(outfit)];
      if (vp && typeof vp === "object") {
        for (const [pid, val] of Object.entries(vp)) {
          if (typeof val === "number" && Number.isFinite(val)) targets[pid] = val;
        }
      }
    }

    // 2) 手势持久层（含 Param43 竖食指左右摇动、Param61 抚胸手腕呼吸轻拍、Param42 狗尾草摇摆）
    if (state.activeGesture && GESTURE_PARAMS[state.activeGesture]) {
      for (const [pid, val] of Object.entries(GESTURE_PARAMS[state.activeGesture])) {
        targets[pid] = val;
      }
      if (state.activeGesture === "foxtail") {
        targets.Param42 = 0.65 * Math.sin(nowMs * 0.006);
      } else if (state.activeGesture === "point_finger") {
        const wagSpeed = state.speaking ? 0.011 : 0.0075;
        targets.Param43 = 0.72 * Math.sin(nowMs * wagSpeed);
      } else if (state.activeGesture === "hand_chest") {
        const breathWave = Math.sin(nowMs * 0.0017);
        targets.Param61 = Math.max(-0.8, Math.min(0.85, breathWave * 0.32 + state.speechEnergy * 0.55));
      }
    }

    // 3) VBridger 微表情层
    if (state.activeMicro && MICRO_PARAMS[state.activeMicro]) {
      for (const [pid, val] of Object.entries(MICRO_PARAMS[state.activeMicro])) {
        targets[pid] = val;
      }
    }

    // 4) 临时表情层
    for (const expName of state.activeExpressions) {
      const spec = EXPRESSION_PARAMS[expName];
      if (!spec) continue;
      for (const [pid, val] of Object.entries(spec)) {
        targets[pid] = val;
      }
    }

    // 5) 思考态叠加
    if (state.thinking) {
      const thinkSpec = EXPRESSION_PARAMS[state.thinkingExp || "加载"];
      if (thinkSpec) {
        for (const [pid, val] of Object.entries(thinkSpec)) {
          targets[pid] = val;
        }
      }
      targets.BrowInnerUp = Math.max(targets.BrowInnerUp, 0.32);
    }

    // 6) 说话情绪微着色 + 句末标点余韵面部细节（轻度叠加，绝不覆盖显式微表情）
    const audioCfg = (state.cfg && state.cfg.audio) || {};
    if (audioCfg.enable_speech_body !== false && !state.dazing) {
      const sa = state.speechAct;
      const liveliness = Math.max(0.3, Math.min(1.6, Number(audioCfg.speech_liveliness ?? 1.0)));
      const k = Math.min(1.3, (sa.intensity || 1.0) * liveliness);
      if (sa.active) {
        if (sa.style === "tsundere") {
          targets.NoseNeer = Math.max(targets.NoseNeer, 0.30 * k);
          targets.MouthSmile_R = Math.max(targets.MouthSmile_R, 0.36 * k);
        } else if (sa.style === "happy") {
          targets.EyeSmile = Math.max(targets.EyeSmile, 0.35 * k);
          targets.MouthSmile_L = Math.max(targets.MouthSmile_L, 0.30 * k);
          targets.MouthSmile_R = Math.max(targets.MouthSmile_R, 0.30 * k);
        } else if (sa.style === "sad") {
          targets.BrowInnerUp = Math.max(targets.BrowInnerUp, 0.48 * k);
        } else if (sa.style === "shy") {
          if (state.lipOpen < 0.14) {
            targets.MouthRollLower = Math.max(targets.MouthRollLower, 0.34 * k);
          }
          targets.BrowInnerUp = Math.max(targets.BrowInnerUp, 0.22 * k);
        } else if (sa.style === "focus") {
          targets.BrowInnerUp = Math.max(targets.BrowInnerUp, 0.24 * k);
        }
      }
      if (sa.followThroughUntilMs > nowMs) {
        const ftEnv = Math.min(1.0, (sa.followThroughUntilMs - nowMs) / 700);
        if (sa.followThroughCue === "question") {
          targets.ParamBrowLY = Math.max(-1, Math.min(1, targets.ParamBrowLY + 0.26 * ftEnv));
          targets.ParamBrowRY = Math.max(-1, Math.min(1, targets.ParamBrowRY + 0.26 * ftEnv));
          targets.BrowInnerUp = Math.max(targets.BrowInnerUp, 0.25 * ftEnv);
        } else if (sa.followThroughCue === "tilde") {
          targets.EyeSmile = Math.max(targets.EyeSmile, 0.55 * ftEnv);
          targets.MouthSmile_L = Math.max(targets.MouthSmile_L, 0.42 * ftEnv);
          targets.MouthSmile_R = Math.max(targets.MouthSmile_R, 0.42 * ftEnv);
        }
      }
    }
    return targets;
  }

  // 昼夜生物钟与柔和氛围滤镜（每分钟更新一次，零额外算力开销）
  function updateCircadianAndAtmosphere() {
    const winCfg = (state.cfg && state.cfg.window) || {};
    const useCircadian = winCfg.enable_circadian !== false;
    const useAtmo = winCfg.enable_atmosphere !== false;

    const now = new Date();
    const hm = now.getHours() + now.getMinutes() / 60;
    let period = "day";
    let eyeMax = 1.02;
    let blinkScale = 1.0;
    let breathScale = 1.0;
    let dazeFactor = 1.0;

    if (hm >= 23.5 || hm < 5.5) {
      period = "night";
      eyeMax = 0.80;      // 深夜微困半眯眼
      blinkScale = 0.72;  // 眨眼更舒缓
      breathScale = 0.86; // 呼吸放缓
      dazeFactor = 0.5;   // 更容易靠边打盹
    } else if (hm >= 20.0) {
      period = "night";
      eyeMax = 0.94;
      blinkScale = 0.9;
      breathScale = 0.95;
    } else if (hm >= 17.0) {
      period = "evening";
      eyeMax = 0.98;
    }

    if (useCircadian) {
      state.circadian = { period, eyeMax, blinkScale, breathScale, dazeFactor };
    } else {
      state.circadian = { period, eyeMax: 1.0, blinkScale: 1.0, breathScale: 1.0, dazeFactor: 1.0 };
    }

    document.body.classList.toggle("atmo-on", useAtmo);
    document.body.classList.toggle("atmo-day", useAtmo && period === "day");
    document.body.classList.toggle("atmo-evening", useAtmo && period === "evening");
    document.body.classList.toggle("atmo-night", useAtmo && period === "night");
  }

  function onDragVelocity(vx, vy) {
    const winCfg = (state.cfg && state.cfg.window) || {};
    if (winCfg.enable_drag_inertia === false) return;
    markActive(true);
    // 窗口移动时施加反方向惯性冲量，触发头发/裙摆/尾巴物理甩动
    const ix = Math.max(-1.6, Math.min(1.6, -vx / 700));
    const iy = Math.max(-1.4, Math.min(1.4, -vy / 700));
    state.dragPhys.vx += (ix - state.dragPhys.x) * 14.0;
    state.dragPhys.vy += (iy - state.dragPhys.y) * 14.0;

    // 晃晕彩蛋检测：1.4 秒内左右急甩 >= 4 次
    const now = performance.now();
    const st = state.shakeTracker;
    if (now >= st.cooldownUntil && Math.abs(vx) >= 720) {
      const dir = vx > 0 ? 1 : -1;
      if (now - st.startTs > 1400) {
        st.startTs = now;
        st.flips = 0;
        st.lastDir = dir;
      } else if (st.lastDir !== 0 && dir !== st.lastDir) {
        st.flips += 1;
        st.lastDir = dir;
        if (st.flips >= 4) {
          st.flips = 0;
          st.cooldownUntil = now + 9500;
          state.touchBounce = 1.35;
          sendWs({ type: "touch", zone: "dizzy", kind: "shake" });
        }
      }
    }
  }

  function isVideoWatching() {
    if (state.droppedAudioEl && !state.droppedAudioEl.paused) return false;
    return !!(
      (state.watch && state.watch.active && !state.watch.paused) ||
      state.isVideoPlayerFg
    );
  }

  function isVideoFocusActive() {
    if (state.dazing || state.cursorOverPet) return false;
    const watchGaze = !!(
      state.watch &&
      state.watch.active &&
      !state.watch.paused &&
      state.watch.watch_gaze !== false
    );
    return watchGaze || !!state.isVideoPlayerFg;
  }

  function onMusicBeat(level, beat) {
    const audioCfg = (state.cfg && state.cfg.audio) || {};
    if (audioCfg.enable_music_rhythm === false || isVideoWatching()) {
      state.music.level = 0;
      state.music.beat = 0;
      state.music.earPulse = 0;
      return;
    }
    state.music.level = Math.max(0, Math.min(1, Number(level || 0)));
    state.music.beat = Math.max(0, Math.min(1, Number(beat || 0)));
    const now = performance.now();
    if (state.music.beat > 0.075 && now - state.music.lastBeatTs > 230) {
      state.music.lastBeatTs = now;
      state.music.swaySign = -state.music.swaySign;
      state.music.earPulse = Math.min(1.0, 0.35 + state.music.beat * 2.4);
      markActive(false);
    } else if (state.music.level > 0.03) {
      markActive(false);
    }
  }

  // 阶段 2（物理后）独立兽耳 + 宝石星光 + 狗尾草放大 + 音乐耳尾律动 + 泪花/高光闪烁
  function applyPostPhysicsEffects(core, dtSec, nowMs) {
    // 1) 独立左右兽耳（叠加在 physics3 输出之上，完整控制耳根 + 翻转 + 三段耳尖！）
    const earTargets = {
      LControl: 0, RControl: 0, LFlip: 0, LFlip2: 0, RFlip: 0, RFlip2: 0,
      LEar1: 0, LEar2: 0, LEar3: 0, REar1: 0, REar2: 0, REar3: 0,
    };
    let earActive = false;
    if (state.activeEar) {
      if (state.earEndTs > 0 && nowMs > state.earEndTs) {
        state.activeEar = "";
        state.earEndTs = 0;
        reportStatusNow();
      } else {
        earActive = true;
        const elapsed = Math.max(0, (nowMs - state.earStartTs) * 0.001);
        const e = state.activeEar;
        if (e === "perk") {
          const env = Math.exp(-elapsed * 1.4) * (0.78 + 0.22 * Math.cos(elapsed * 20));
          earTargets.LControl = 1.0 * env;
          earTargets.RControl = 1.0 * env;
          earTargets.LFlip = 0.85 * env;
          earTargets.RFlip = 0.85 * env;
          earTargets.LEar1 = earTargets.LEar2 = earTargets.LEar3 = 0.85 * env;
          earTargets.REar1 = earTargets.REar2 = earTargets.REar3 = 0.85 * env;
        } else if (e === "wiggle") {
          const env = Math.max(0, 1 - elapsed / 2.4);
          const s = Math.sin(elapsed * 18) * env;
          earTargets.LControl = 0.45 * env + 0.65 * s;
          earTargets.RControl = 0.45 * env - 0.65 * s;
          earTargets.LFlip = 0.8 * s;
          earTargets.RFlip = -0.8 * s;
          earTargets.LEar1 = earTargets.LEar2 = 0.9 * s;
          earTargets.REar1 = earTargets.REar2 = -0.9 * s;
        } else if (e === "droop") {
          earTargets.LControl = -0.95;
          earTargets.RControl = -0.95;
          earTargets.LFlip = -0.85;
          earTargets.RFlip = -0.85;
          earTargets.LFlip2 = -0.65;
          earTargets.RFlip2 = -0.65;
          earTargets.LEar1 = earTargets.LEar2 = earTargets.LEar3 = -0.9;
          earTargets.REar1 = earTargets.REar2 = earTargets.REar3 = -0.9;
        } else if (e === "press") {
          earTargets.LControl = -0.65;
          earTargets.RControl = -0.65;
          earTargets.LFlip2 = -0.7;
          earTargets.RFlip2 = -0.7;
          earTargets.LEar1 = earTargets.LEar2 = -0.65;
          earTargets.REar1 = earTargets.REar2 = -0.65;
        } else if (e === "flat") {
          earTargets.LControl = -1.0;
          earTargets.RControl = -1.0;
          earTargets.LFlip = -1.0;
          earTargets.RFlip = -1.0;
          earTargets.LFlip2 = -0.85;
          earTargets.RFlip2 = -0.85;
          earTargets.LEar1 = earTargets.LEar2 = earTargets.LEar3 = -1.0;
          earTargets.REar1 = earTargets.REar2 = earTargets.REar3 = -1.0;
        } else if (e === "twitch_left") {
          const w = Math.sin(elapsed * 26) * Math.exp(-elapsed * 2.2);
          const dip = Math.exp(-elapsed * 2.0);
          earTargets.LControl = -0.75 * dip + 0.9 * w;
          earTargets.LFlip = 1.0 * w;
          earTargets.LFlip2 = -0.8 * dip;
          earTargets.LEar1 = earTargets.LEar2 = earTargets.LEar3 = 1.0 * w - 0.55 * dip;
        } else if (e === "twitch_right") {
          const w = Math.sin(elapsed * 26) * Math.exp(-elapsed * 2.2);
          const dip = Math.exp(-elapsed * 2.0);
          earTargets.RControl = -0.75 * dip + 0.9 * w;
          earTargets.RFlip = 1.0 * w;
          earTargets.RFlip2 = -0.8 * dip;
          earTargets.REar1 = earTargets.REar2 = earTargets.REar3 = 1.0 * w - 0.55 * dip;
        }
      }
    }

    const earLerp = Math.min(1.0, dtSec * 14.0);
    // 音乐律动期间，若无主动兽耳指令，叠加轻快的小幅度节拍抖耳与摇尾巴
    const musicActive = !state.speaking && !state.dazing && state.music.smoothLevel > 0.025;
    if (musicActive) {
      state.music.earPulse *= Math.max(0, 1 - dtSec * 6.5);
      if (!earActive && state.music.earPulse > 0.01) {
        const ep = state.music.earPulse * 0.42;
        earTargets.LControl += ep * (state.music.swaySign > 0 ? 1 : 0.45);
        earTargets.RControl += ep * (state.music.swaySign < 0 ? 1 : 0.45);
        earTargets.LEar1 += ep * 0.55;
        earTargets.REar1 += ep * 0.55;
      }
      try {
        const tailWave = Math.sin(nowMs * 0.0065) * (6.0 + state.music.smoothLevel * 16.0);
        core.addParameterValueById("Param_Angle_Rotation84", tailWave);
        core.addParameterValueById("Param_Angle_Rotation85", tailWave * 0.85);
      } catch (_) {}
    }

    // 1b) 6 节鲸鱼大尾巴按情绪波浪摆动 + 说话肩部微动（physics3 输出项，必须在物理后 add 叠加）
    const audioCfg2 = (state.cfg && state.cfg.audio) || {};
    const outfitCfg2 = (state.cfg && state.cfg.outfit) || {};
    const sa2 = state.speechAct;
    const liveliness2 = Math.max(0.3, Math.min(1.6, Number(audioCfg2.speech_liveliness ?? 1.0)));
    const ftActive2 = sa2.followThroughUntilMs > nowMs;
    if (!state.dazing && !musicActive && audioCfg2.enable_tail_mood !== false && !outfitCfg2.tail_hidden) {
      let tFreq = 1.65;
      let tAmp = 2.8;
      let tBias = 0.0;
      const effStyle = sa2.active ? sa2.style : (ftActive2 ? sa2.followThroughStyle : "idle");
      const effInt = (sa2.active ? sa2.intensity : (ftActive2 ? sa2.followThroughIntensity * 0.65 : 0.6)) * liveliness2;
      const eBoost = 0.55 + Math.min(1.0, state.speechEnergy * 1.15 + state.speechAccent * 0.65);

      if (sa2.active || ftActive2) {
        if (effStyle === "happy") {
          tFreq = 5.6; tAmp = 11.5 * effInt * eBoost; tBias = 2.5;
        } else if (effStyle === "tsundere") {
          tFreq = 4.3; tAmp = 8.2 * effInt * eBoost; tBias = 1.5 * (sa2.shiftSign || 1);
        } else if (effStyle === "angry") {
          tFreq = 7.4; tAmp = 11.0 * effInt * eBoost; tBias = -1.5;
        } else if (effStyle === "shy") {
          tFreq = 2.6; tAmp = 5.8 * effInt; tBias = 4.2;
        } else if (effStyle === "sad") {
          tFreq = 1.3; tAmp = 2.6 * effInt; tBias = -6.0;
        } else if (effStyle === "shock") {
          tFreq = 6.5; tAmp = (6.5 + sa2.onsetBurst * 9.0) * effInt; tBias = 3.5;
        } else {
          tFreq = 3.0; tAmp = 5.5 * effInt * eBoost; tBias = 0.5;
        }
      } else if (state.thinking) {
        tFreq = 2.2; tAmp = 4.2 * liveliness2; tBias = 1.0;
      }

      sa2.tailPhase = (sa2.tailPhase + dtSec * tFreq) % (Math.PI * 200);
      const tLerp = Math.min(1.0, dtSec * 5.5);
      sa2.tailSmoothAmp += (tAmp - sa2.tailSmoothAmp) * tLerp;
      sa2.tailSmoothBias += (tBias - sa2.tailSmoothBias) * tLerp;

      if (Math.abs(sa2.tailSmoothAmp) > 0.08 || Math.abs(sa2.tailSmoothBias) > 0.08) {
        const tailBones = [
          "Param_Angle_Rotation84", "Param_Angle_Rotation85", "Param_Angle_Rotation86",
          "Param_Angle_Rotation87", "Param_Angle_Rotation88", "Param_Angle_Rotation89",
        ];
        for (let bi = 0; bi < tailBones.length; bi++) {
          const wave = Math.sin(sa2.tailPhase - bi * 0.52) * sa2.tailSmoothAmp * (0.72 + bi * 0.14);
          const bias = sa2.tailSmoothBias * (0.65 + bi * 0.08);
          try {
            core.addParameterValueById(tailBones[bi], wave + bias);
          } catch (_) {}
        }
      }
    }

    // 1c) 说话肩部微抬/微垂/起手吸气（ShoulderY / ShoulderZ 为 physics3 输出，物理后柔和叠加）
    if (!state.dazing && audioCfg2.enable_speech_body !== false) {
      let shY = 0;
      let shZ = 0;
      const kSh = Math.min(1.35, (sa2.intensity || 1.0) * liveliness2);
      if (sa2.active) {
        if (sa2.preStartUntilMs > nowMs) {
          const pPre = (sa2.preStartUntilMs - nowMs) / 150;
          shY += 0.28 * pPre * kSh;
        }
        if (sa2.style === "happy") {
          shY += (state.speechEnergy * 0.22 + state.speechAccent * 0.25) * kSh;
          shZ += Math.sin(nowMs * 0.0042) * 0.24 * kSh;
        } else if (sa2.style === "sad") {
          shY -= 0.30 * kSh;
        } else if (sa2.style === "angry" || sa2.style === "shock") {
          shY += (state.speechAccent * 0.34 + sa2.onsetBurst * 0.35) * kSh;
        } else if (sa2.style === "shy") {
          shY += 0.16 * kSh;
          shZ += (sa2.shiftSign || 1) * 0.18 * kSh;
        }
      } else if (ftActive2 && sa2.followThroughCue === "tilde") {
        const ftEnv = Math.min(1.0, (sa2.followThroughUntilMs - nowMs) / 700);
        shZ += Math.sin(nowMs * 0.0055) * 0.26 * ftEnv * liveliness2;
      }
      const shLerp = Math.min(1.0, dtSec * 8.0);
      sa2.shoulderSmoothY += (shY - sa2.shoulderSmoothY) * shLerp;
      sa2.shoulderSmoothZ += (shZ - sa2.shoulderSmoothZ) * shLerp;
      try {
        if (Math.abs(sa2.shoulderSmoothY) > 0.004) core.addParameterValueById("ShoulderY", sa2.shoulderSmoothY);
        if (Math.abs(sa2.shoulderSmoothZ) > 0.004) core.addParameterValueById("ShoulderZ", sa2.shoulderSmoothZ);
      } catch (_) {}
    }

    for (const [pid, tval] of Object.entries(earTargets)) {
      const cur = pid in state.postParamCurrent ? state.postParamCurrent[pid] : 0;
      const next = Math.abs(tval - cur) < 0.005 ? tval : cur + (tval - cur) * earLerp;
      state.postParamCurrent[pid] = next;
      if (earActive || musicActive || Math.abs(next) > 0.005) {
        try {
          core.addParameterValueById(pid, next);
        } catch (_) {}
      }
    }

    // 眼内高光闪烁（Param32）、泪花闪烁（Param31）与尾巴 4 段流光（Param55~58 + Startwinkle）
    const glowActive =
      !state.dazing &&
      (musicActive ||
        state.sparkleEndTs > nowMs ||
        state.activeExpressions.has("爱心眼") ||
        state.speechEnergy > 0.16);
    try {
      if (state.activeExpressions.has("流泪")) {
        state.cryWasActive = true;
        core.setParameterValueById("Param31", 0.5 + 0.5 * Math.sin(nowMs * 0.012));
      } else if (state.cryWasActive) {
        state.cryWasActive = false;
        core.setParameterValueById("Param31", 0);
      }
      if (glowActive) {
        state.tailGlowWasActive = true;
        const speed = musicActive ? 0.0085 + state.music.smoothLevel * 0.008 : state.sparkleEndTs > nowMs ? 0.010 : 0.0055;
        const amp = state.sparkleEndTs > nowMs ? 1.0 : musicActive ? Math.min(1.0, 0.45 + state.music.smoothLevel * 0.9) : 0.72;
        const p = nowMs * speed;
        core.setParameterValueById("Param55", (0.5 + 0.5 * Math.sin(p)) * amp);
        core.setParameterValueById("Param56", (0.5 + 0.5 * Math.sin(p - 0.9)) * amp);
        core.setParameterValueById("Param57", (0.5 + 0.5 * Math.sin(p - 1.8)) * amp);
        core.setParameterValueById("Param58", (0.5 + 0.5 * Math.sin(p - 2.7)) * amp);
        core.setParameterValueById("Startwinkle", Math.sin(nowMs * 0.011) * amp);
        const shimmer = Math.min(1.0, (state.speechEnergy * 0.75 + 0.25) * (0.5 + 0.5 * Math.sin(nowMs * 0.014)));
        core.setParameterValueById("Param32", shimmer);
      } else if (state.tailGlowWasActive) {
        state.tailGlowWasActive = false;
        core.setParameterValueById("Param55", 0);
        core.setParameterValueById("Param56", 0);
        core.setParameterValueById("Param57", 0);
        core.setParameterValueById("Param58", 0);
        core.setParameterValueById("Startwinkle", 0);
        core.setParameterValueById("Param32", 0);
      }
    } catch (_) {}

    // 2) 宝石与星光闪耀（在 physics 之后直接覆盖输出，结束后主动归位防残影）
    if (state.sparkleEndTs > nowMs) {
      state.sparkleWasActive = true;
      const rem = (state.sparkleEndTs - nowMs) * 0.001;
      const env = Math.min(1.0, rem * 1.4);
      const t = nowMs * 0.008;
      try {
        core.setParameterValueById("GemReflection", Math.sin(t) * env);
        core.setParameterValueById("KiraA", (0.5 + 0.5 * Math.sin(t * 1.5)) * env);
        core.setParameterValueById("KiraB", (0.5 + 0.5 * Math.cos(t * 1.9)) * env);
        core.setParameterValueById("KiraC", (0.5 + 0.5 * Math.sin(t * 2.2 + 1.0)) * env);
        core.setParameterValueById("KiraD", (0.5 + 0.5 * Math.cos(t * 1.6 + 2.0)) * env);
        core.setParameterValueById("Shine", -1.0 + 2.0 * (0.45 + 0.55 * Math.sin(t * 1.4)) * env);
        core.setParameterValueById("ShineX", Math.sin(t * 0.9) * env);
        core.setParameterValueById("ShineBIG", 0.9 * env);
      } catch (_) {}
    } else if (state.sparkleWasActive) {
      state.sparkleWasActive = false;
      try {
        core.setParameterValueById("GemReflection", 0);
        core.setParameterValueById("KiraA", 0);
        core.setParameterValueById("KiraB", 0);
        core.setParameterValueById("KiraC", 0);
        core.setParameterValueById("KiraD", 0);
        core.setParameterValueById("Shine", -1.0);
        core.setParameterValueById("ShineX", 0);
        core.setParameterValueById("ShineBIG", 0);
      } catch (_) {}
    }

    // 3) 狗尾草放大特效（Param51 在狗尾草手势开启时稳定放大并轻晃）
    const targetFoxBig = state.activeGesture === "foxtail" ? 0.85 + 0.15 * Math.sin(nowMs * 0.006) : 0;
    const curFoxBig = "Param51" in state.postParamCurrent ? state.postParamCurrent.Param51 : 0;
    const nextFoxBig = Math.abs(targetFoxBig - curFoxBig) < 0.004 ? targetFoxBig : curFoxBig + (targetFoxBig - curFoxBig) * Math.min(1.0, dtSec * 8.0);
    state.postParamCurrent.Param51 = nextFoxBig;
    if (Math.abs(nextFoxBig) > 0.004 || curFoxBig !== 0) {
      try {
        core.setParameterValueById("Param51", nextFoxBig);
      } catch (_) {}
    }
  }

  function updateLipSync(dtSec) {
    const audioCfg = (state.cfg && state.cfg.audio) || {};
    const gain = Number(audioCfg.lipsync_gain || 1.35);
    const useVb = audioCfg.enable_vbridger_lipsync !== false;
    let targetOpen = 0;
    let targetForm = 0;
    let targetJaw = 0;
    let targetFunnel = 0;
    let targetWiden = 0;
    let targetPress = 0;
    let rawEnergy = 0;

    // 拖放音频播放时同样从 AnalyserNode 驱动音乐节拍律动
    if (state.droppedAudioEl && !state.droppedAudioEl.paused && !state.speaking && state.analyser && state.freqBins) {
      state.analyser.getByteFrequencyData(state.freqBins);
      let bassSum = 0;
      let allSum = 0;
      const n = state.freqBins.length;
      for (let i = 1; i < Math.min(10, n); i++) bassSum += state.freqBins[i];
      for (let i = 1; i < Math.min(64, n); i++) allSum += state.freqBins[i];
      const lvl = Math.min(1.0, (allSum / (63 * 255)) * 2.2);
      const bass = Math.min(1.0, (bassSum / (9 * 255)) * 1.9);
      onMusicBeat(lvl, Math.max(0, bass - lvl * 0.82));
    }

    if (state.currentAudioEl && !state.currentAudioEl.paused && state.analyser && state.freqBins) {
      state.analyser.getByteFrequencyData(state.freqBins);
      const n = state.freqBins.length;
      let subLow = 0;  // F0 / U / O (~90-550Hz)
      let lowMid = 0;  // F1 / A / O (~550-1400Hz)
      let mid = 0;     // F2 / E / I (~1400-3000Hz)
      let high = 0;    // Sibilants / I (~3000-7000Hz)
      for (let i = 1; i < Math.min(7, n); i++) subLow += state.freqBins[i];
      for (let i = 7; i < Math.min(16, n); i++) lowMid += state.freqBins[i];
      for (let i = 16; i < Math.min(34, n); i++) mid += state.freqBins[i];
      for (let i = 34; i < Math.min(76, n); i++) high += state.freqBins[i];
      subLow /= 6 * 255;
      lowMid /= 9 * 255;
      mid /= 18 * 255;
      high /= 42 * 255;

      const avg = subLow * 0.35 + lowMid * 0.45 + mid * 0.35;
      rawEnergy = Math.min(1.0, Math.max(0.0, (avg - 0.025) * 3.2 * gain));
      targetOpen = rawEnergy;

      const total = Math.max(0.001, subLow + lowMid + mid + high);
      const lowRatio = (subLow + lowMid) / total;
      const highRatio = (mid + high) / total;
      targetForm = Math.max(-0.35, Math.min(0.65, (highRatio - 0.42) * 1.55));

      if (useVb && targetOpen > 0.04) {
        // 五元音拟合：A/O 下巴下沉触发脸颊物理；O/U 撮嘴 Funnel；I/E 拉宽 Widen
        targetJaw = Math.min(1.0, targetOpen * (0.58 + 0.55 * (lowMid / total)));
        targetFunnel = Math.min(0.9, Math.max(0.0, (subLow / total - 0.28) * 2.1 * targetOpen));
        targetWiden = Math.max(-0.65, Math.min(0.75, (highRatio - lowRatio) * 1.25 * Math.min(1.0, targetOpen * 1.4)));
      }
    } else if (state.pseudoLipEndTs > performance.now()) {
      const t = performance.now() * 0.014;
      const wave =
        0.5 +
        0.34 * Math.sin(t * 1.35) +
        0.22 * Math.sin(t * 2.85 + 1.1) +
        0.15 * Math.cos(t * 4.6);
      rawEnergy = Math.max(0.06, Math.min(0.88, wave * 0.72));
      targetOpen = rawEnergy;
      targetForm = 0.25 * Math.sin(t * 0.7);
      if (useVb) {
        // 模拟五元音轮转（A/I/U/E/O）
        const vPhase = Math.sin(t * 0.92);
        targetJaw = targetOpen * (0.62 + 0.28 * Math.max(0, vPhase));
        targetFunnel = Math.max(0, -vPhase) * targetOpen * 0.65;
        targetWiden = Math.cos(t * 1.15) * targetOpen * 0.52;
      }
    }

    // 融合「文本韵母序列 + 实时音量包络」驱动大肥鱼原生 ParamA/I/U/E/O 与句中转折节拍
    const sa = state.speechAct;
    const nowLip = performance.now();
    let vTarget = { a: 0, i: 0, u: 0, e: 0, o: 0, sil: 1.0 };
    if (sa.active && (targetOpen > 0.02 || state.speaking)) {
      let prog = 0;
      const aEl = state.currentAudioEl;
      if (aEl && !aEl.paused && Number.isFinite(aEl.duration) && aEl.duration > 0.12) {
        prog = Math.max(0, Math.min(0.999, aEl.currentTime / aEl.duration));
      } else {
        prog = Math.max(0, Math.min(0.999, (nowLip - sa.startMs) / Math.max(400, sa.estDurMs)));
      }

      // 触发长句中段换气/转折点（顺滑切换重心 + 轻点头）
      while (sa.firedBeats < sa.midBeats.length && prog >= sa.midBeats[sa.firedBeats]) {
        sa.firedBeats += 1;
        sa.shiftTarget = -(sa.shiftTarget || 1);
        sa.beatNod = 1.0;
      }

      const vis = sa.visemes;
      if (vis && vis.length > 0 && targetOpen > 0.03) {
        const vch = vis[Math.min(vis.length - 1, Math.floor(prog * vis.length))];
        const amp = Math.min(1.0, targetOpen * 1.12);
        if (vch === "_") {
          // 逗号换气短停顿：嘴型自然轻收
          targetOpen *= 0.45;
          vTarget.sil = 0.85;
        } else if (vch === "m") {
          // b/p/m 闭唇爆破音：瞬间轻抿再弹开
          targetPress = -0.68;
          targetOpen *= 0.42;
          vTarget.sil = 0.72;
        } else if (vch === "a") {
          vTarget.a = amp;
          if (useVb) { targetJaw = Math.max(targetJaw, amp * 0.85); targetForm = Math.max(targetForm, 0.18 * amp); }
        } else if (vch === "i") {
          vTarget.i = amp;
          if (useVb) { targetWiden = Math.max(targetWiden, 0.58 * amp); targetForm = Math.max(targetForm, 0.42 * amp); }
        } else if (vch === "u") {
          vTarget.u = amp;
          if (useVb) { targetFunnel = Math.max(targetFunnel, 0.72 * amp); targetWiden = Math.min(targetWiden, -0.35 * amp); }
        } else if (vch === "e") {
          vTarget.e = amp;
          if (useVb) { targetWiden = Math.max(targetWiden, 0.35 * amp); targetJaw = Math.max(targetJaw, amp * 0.55); }
        } else if (vch === "o") {
          vTarget.o = amp;
          if (useVb) { targetFunnel = Math.max(targetFunnel, 0.58 * amp); targetJaw = Math.max(targetJaw, amp * 0.72); }
        }
        const maxV = Math.max(vTarget.a, vTarget.i, vTarget.u, vTarget.e, vTarget.o);
        if (maxV > 0.01) vTarget.sil = Math.max(0, 1.0 - maxV * 1.25);
      } else if (targetOpen > 0.04) {
        // 无文本序列时按声学特征退化映射到 A/I/U/E/O
        const amp = Math.min(1.0, targetOpen);
        if (targetFunnel > 0.35) vTarget.u = amp;
        else if (targetWiden > 0.25) vTarget.i = amp;
        else if (targetJaw > 0.6) vTarget.a = amp;
        else vTarget.e = amp;
        vTarget.sil = Math.max(0, 1.0 - amp * 1.25);
      }
    }

    const vLerp = Math.min(1.0, dtSec * 16.5);
    for (const vk of ["a", "i", "u", "e", "o", "sil"]) {
      state.lipVowels[vk] += (vTarget[vk] - state.lipVowels[vk]) * vLerp;
    }

    const smoothOpen = targetOpen > state.lipOpen ? Math.min(1, dtSec * 22) : Math.min(1, dtSec * 14);
    const smoothShape = Math.min(1, dtSec * 13);
    state.lipOpen += (targetOpen - state.lipOpen) * smoothOpen;
    state.lipForm += (targetForm - state.lipForm) * Math.min(1, dtSec * 10);
    state.lipJaw += (targetJaw - state.lipJaw) * smoothShape;
    state.lipFunnel += (targetFunnel - state.lipFunnel) * smoothShape;
    state.lipWiden += (targetWiden - state.lipWiden) * smoothShape;

    // 说话能量包络与重音突刺（驱动点头、挑眉、微前倾与眼高光颤动）
    const envRate = rawEnergy > state.speechEnergy ? Math.min(1, dtSec * 14) : Math.min(1, dtSec * 5.5);
    state.speechEnergy += (rawEnergy - state.speechEnergy) * envRate;
    const onset = Math.max(0, rawEnergy - state.speechPrevEnergy);
    state.speechPrevEnergy += (rawEnergy - state.speechPrevEnergy) * Math.min(1, dtSec * 6.0);
    const accentTarget = Math.min(1.0, onset * 3.0);
    const accRate = accentTarget > state.speechAccent ? Math.min(1, dtSec * 18) : Math.min(1, dtSec * 7.0);
    state.speechAccent += (accentTarget - state.speechAccent) * accRate;

    // VBridger 闭唇爆破音（b/p/m）：音节起手或短停顿瞬间嘴唇自然轻抿
    if (useVb && targetPress === 0 && (state.speaking || state.pseudoLipEndTs > performance.now())) {
      if (targetOpen < 0.09 && state.speechEnergy > 0.08) {
        targetPress = -0.52;
      } else if (onset > 0.14) {
        targetPress = Math.min(0.45, onset * 1.8);
      }
    }
    state.lipPress += (targetPress - state.lipPress) * Math.min(1, dtSec * 18);
  }

  // 阶段 1（afterMotionUpdate，在 saveParameters 与 physics.evaluate 之前）
  // 关键约束 1：cubism4.min.js 在 afterMotionUpdate 之后会立刻调用 coreModel.saveParameters()，必须用 setParameterValueById 写入精确目标值，绝不跨帧累加。
  // 关键约束 2：大肥鱼.physics3.json 的 PhysicsSetting1/2/3/4/8/9 以 100% 权重把 AngleX/Y/Z → ParamAngleX/Y/Z、PositionX/Y/Z → ParamBodyAngleX/Y/Z！
  // 因此驱动 AngleX/Y/Z 与 PositionX/Y/Z 才是真正的 VTube Studio 六轴主控入口，能完整唤醒 91 组侧发/后发与头部弹簧物理！
  const DAZE_OWNED_PARAMS = new Set(["key3", "key8", "Movement1", "Param36", "Param39", "Param41", "Param42", "Param43"]);

  function onAfterMotionUpdate(dtSec) {
    if (!state.model || !state.model.internalModel || !state.model.internalModel.coreModel) return;
    const core = state.model.internalModel.coreModel;
    const nowMs = performance.now();
    const nowSec = nowMs * 0.001;
    const winCfg = (state.cfg && state.cfg.window) || {};
    const audioCfg = (state.cfg && state.cfg.audio) || {};

    // 1) 昼夜节奏呼吸（ParamBreath）与原生微风物理风场
    const bt = nowSec * (state.circadian.breathScale || 1.0);
    const breathVal = 0.5 + 0.5 * Math.sin(bt * 1.68);
    try {
      core.setParameterValueById("ParamBreath", breathVal);
    } catch (_) {}
    updatePhysicsWind(dtSec, nowSec);

    // 1b) 平滑视线主控坐标（同步驱动 VTS 六轴控制器 AngleX/Y/Z 与 PositionX/Y/Z + 说话眼神交流感）
    const sa = state.speechAct;
    const ftActive = sa.followThroughUntilMs > nowMs;
    const watchFocusActive = isVideoFocusActive();
    const winX =
      typeof winCfg.x === "number" && winCfg.x >= 0
        ? winCfg.x
        : (typeof window.screenX === "number" ? window.screenX : -1);
    const screenW =
      typeof screen !== "undefined" && screen.availWidth > 0 ? screen.availWidth : 1920;
    const watchLookDir =
      winX >= 0 && winX + (window.innerWidth || 360) * 0.5 < screenW * 0.5 ? 1 : -1;
    let targetGx = 0;
    let targetGy = 0;
    if (!state.dazing) {
      if (state.typingActive && winCfg.enable_typing_gaze !== false) {
        targetGx = 0.0;
        targetGy = -0.68;
      } else if (state.thinking) {
        // 思考态：微微斜向上方思索，开口瞬间立刻回正看你
        targetGx = 0.24 + 0.12 * Math.sin(nowSec * 0.65);
        targetGy = 0.22 + 0.06 * Math.cos(nowSec * 0.55);
      } else if (sa.active && audioCfg.enable_speech_body !== false) {
        // 说话眼神交流：默认温和看向主人，害羞/嘴硬时先撇开再偷偷瞟回，思考词略微斜看再看回
        const elapsedS = Math.max(0, (nowMs - sa.startMs) * 0.001);
        const mouseMix = winCfg.enable_mouse_track !== false && !watchFocusActive ? 0.28 : 0.0;
        if (sa.gazeBias === "shy_avert") {
          const avertWave = Math.sin(elapsedS * 2.1);
          const avert = avertWave > 0.15 ? 1.0 : 0.0;
          targetGx = avert * (sa.shiftSign || 1) * 0.44 + (1 - avert) * state.gazeTargetX * mouseMix;
          targetGy = avert * -0.10 + (1 - avert) * (0.04 + state.gazeTargetY * mouseMix);
        } else if (sa.gazeBias === "think_up" && elapsedS < 1.35) {
          targetGx = 0.32;
          targetGy = 0.26;
        } else {
          targetGx = state.gazeTargetX * mouseMix;
          targetGy = 0.05 + state.gazeTargetY * mouseMix;
        }
      } else if (ftActive && sa.followThroughCue === "question") {
        // 问句收尾：盯住主人等回复
        targetGx = 0.0;
        targetGy = 0.08;
      } else if (watchFocusActive) {
        // 观影专注视线：安静偏头朝屏幕中央视频区凝视（不被视频区移动鼠标轻易抢走注意力）
        const subtleMouse = winCfg.enable_mouse_track !== false && nowMs - state.lastMouseMoveTs < 1400 ? 0.08 : 0.0;
        targetGx = watchLookDir * 0.28 + 0.03 * Math.sin(nowSec * 0.28) + state.gazeTargetX * subtleMouse;
        targetGy = 0.06 + 0.02 * Math.cos(nowSec * 0.24) + state.gazeTargetY * subtleMouse;
      } else if (winCfg.enable_mouse_track !== false) {
        targetGx = state.gazeTargetX;
        targetGy = state.gazeTargetY;
      }
    }
    const gazeLerp = Math.min(1.0, dtSec * (watchFocusActive && !sa.active ? 4.2 : 8.5));
    state.gazeX += (targetGx - state.gazeX) * gazeLerp;
    state.gazeY += (targetGy - state.gazeY) * gazeLerp;

    // 2) 汇总本帧精确姿势偏移（写入六轴主控，绝不累加到上一帧 savedParameters）
    let poseAngleX = 0;
    let poseAngleY = 0;
    let poseAngleZ = 0;
    let poseBodyZ = 0;
    let posePosX = 0;
    let posePosY = 0;
    let poseHipX = 0;
    let poseHipZ = 0;
    let poseLean = 0;
    let poseBrowY = 0;
    let poseBrowAngle = 0;
    let poseShock = 0;

    // 2a) 有机多谐波待机微动（观影专注时自动降幅至 0.35x，保持安静沉稳的陪伴感）
    if (winCfg.enable_organic_idle !== false && !state.dazing) {
      const idleAmp = watchFocusActive && !sa.active ? 0.35 : 1.0;
      poseAngleX += Math.sin(bt * 0.37) * 2.2 * idleAmp;
      poseAngleY += ((breathVal - 0.5) * 1.8 + Math.cos(bt * 0.49) * 1.2) * idleAmp;
      poseAngleZ += (Math.sin(bt * 0.63 + 0.7) * 2.4 + Math.cos(bt * 1.11) * 0.8) * idleAmp;
      posePosX += (Math.sin(bt * 0.41) * 1.8 + Math.sin(bt * 0.87 + 1.2) * 0.7) * idleAmp;
      posePosY += ((breathVal - 0.5) * 2.4 + Math.cos(bt * 0.53) * 0.7) * idleAmp;
      poseBodyZ += Math.sin(bt * 0.59 + 0.2) * 2.2 * idleAmp;
      poseHipX += (Math.sin(bt * 0.47 + 0.4) * 2.0 + Math.cos(bt * 0.93) * 0.6) * idleAmp;
      poseHipZ += Math.cos(bt * 0.57) * 1.6 * idleAmp;
    }

    // 2b) 五层情绪性格化说话肢体语言（起手吸气 + 7 种大肥鱼性格曲线 + 句中换重心点头 + 句末标点余韵）
    sa.onsetBurst *= Math.max(0, 1 - dtSec * 4.5);
    if (sa.onsetBurst < 0.005) sa.onsetBurst = 0;
    sa.beatNod *= Math.max(0, 1 - dtSec * 6.0);
    if (sa.beatNod < 0.005) sa.beatNod = 0;
    sa.shiftSign += ((sa.shiftTarget || 1) - (sa.shiftSign || 1)) * Math.min(1.0, dtSec * 4.2);

    if (audioCfg.enable_speech_body !== false && !state.dazing) {
      const liveliness = Math.max(0.3, Math.min(1.6, Number(audioCfg.speech_liveliness ?? 1.0)));

      // 思考态拟人姿态：轻轻歪头 + 微仰思索
      if (state.thinking && !sa.active) {
        poseAngleZ += (5.2 + Math.sin(nowSec * 1.1) * 1.6) * liveliness;
        poseAngleY += 2.0 * liveliness;
        poseBodyZ += 2.2 * liveliness;
      }

      if (sa.active || state.speechEnergy > 0.015) {
        const e = state.speechEnergy;
        const acc = state.speechAccent;
        const k = Math.min(1.5, (sa.intensity || 1.0) * liveliness);
        const sgn = sa.shiftSign || 1;
        const style = sa.active ? sa.style : "focus";

        // 起手 0.15s 吸气抬眼预备动作（打破僵硬的突然开口）
        if (sa.preStartUntilMs > nowMs) {
          const preP = (sa.preStartUntilMs - nowMs) / 150;
          poseAngleY += 3.2 * preP * k;
          posePosY += 2.2 * preP * k;
        }

        // 句中换气转折点头 + 重心切换
        if (sa.beatNod > 0.01) {
          poseAngleY -= sa.beatNod * 5.2 * k;
          posePosY -= sa.beatNod * 1.5 * k;
        }
        poseAngleX += sgn * (1.8 + e * 2.4) * k;
        poseHipX += sgn * (1.6 + e * 2.2) * k;

        if (style === "happy") {
          // 高兴/撒娇：轻快上弹 + 俏皮左右晃头 + 弯眉亮眼
          poseAngleY += (acc * 7.8 + Math.sin(nowSec * 4.4) * e * 3.8) * k;
          poseAngleZ += Math.sin(nowSec * 3.1 + 0.4) * (2.6 + e * 5.8) * k;
          poseBodyZ += Math.sin(nowSec * 3.1) * (1.8 + e * 3.8) * k;
          posePosY += (e * 3.6 + acc * 4.2) * k;
          poseLean -= (1.8 + e * 2.8) * k;
          poseBrowY += (0.14 + e * 0.22 + acc * 0.28) * k;
          poseBrowAngle += acc * 0.35 * k;
          poseShock += acc * 0.30 * k;
        } else if (style === "tsundere") {
          // 傲娇/别扭/挑逗：微抬下巴 + 侧身撇头 + 干脆嘴硬节奏
          poseAngleY += (3.0 + acc * 5.5 + Math.sin(nowSec * 3.6) * e * 2.2) * k;
          poseAngleX += sgn * (3.5 + e * 2.5) * k;
          poseAngleZ += (-sgn * 3.8 + Math.sin(nowSec * 2.6) * e * 3.5) * k;
          poseBodyZ += -sgn * (2.4 + e * 2.0) * k;
          posePosY += (1.2 + acc * 2.6) * k;
          poseLean -= e * 1.8 * k;
          poseBrowY += (e * 0.16 + acc * 0.22) * k;
          poseBrowAngle += acc * 0.28 * k;
        } else if (style === "angry") {
          // 生气/炸毛：前冲压迫 + 重音短促有力下点头 + 高频情绪微震
          poseAngleY += (-acc * 10.2 + Math.sin(nowSec * 5.2) * e * 2.6) * k;
          poseAngleZ += Math.sin(nowSec * 4.8) * e * 3.6 * k;
          poseBodyZ += Math.sin(nowSec * 4.8) * e * 2.8 * k;
          posePosY += (acc * 3.2 + sa.onsetBurst * 2.8) * k;
          poseLean -= (3.5 + e * 4.2 + acc * 3.0) * k;
          poseBrowY -= (0.15 + acc * 0.22) * k;
          poseBrowAngle -= (0.20 + acc * 0.25) * k;
          poseShock += acc * 0.22 * k;
        } else if (style === "shy") {
          // 害羞/温柔：柔顺歪头轻靠 + 柔和慢摇 + 轻柔点头
          poseAngleY += (-1.6 + acc * 4.2 + Math.sin(nowSec * 2.5) * e * 2.0) * k;
          poseAngleZ += (sgn * 5.2 + Math.sin(nowSec * 1.8) * e * 3.2) * k;
          poseBodyZ += (sgn * 2.8 + Math.sin(nowSec * 1.8) * e * 2.2) * k;
          posePosY += e * 1.4 * k;
          poseLean -= (1.5 + e * 2.2) * k;
          poseBrowY += e * 0.14 * k;
        } else if (style === "sad") {
          // 委屈/伤心/疲惫：低头微沉 + 舒缓小幅度动作
          poseAngleY += (-4.8 + Math.sin(nowSec * 1.9) * e * 1.8 - acc * 2.8) * k;
          poseAngleZ += (sgn * 3.2 + Math.sin(nowSec * 1.4) * e * 2.0) * k;
          poseBodyZ += sgn * 1.8 * k;
          posePosY -= (2.4 - e * 0.8) * k;
          poseLean += 1.6 * k;
          poseBrowY -= 0.18 * k;
        } else if (style === "shock") {
          // 惊讶/紧张：开头瞬间后仰一激灵 + 快速回正 + 睁眼微颤
          poseAngleY += (sa.onsetBurst * 6.5 + acc * 6.0) * k;
          poseAngleZ += Math.sin(nowSec * 5.5) * (sa.onsetBurst * 4.5 + e * 3.0) * k;
          posePosY += (sa.onsetBurst * 5.5 + acc * 3.5) * k;
          poseLean += (sa.onsetBurst * 6.5 - e * 1.5) * k;
          poseBrowY += (0.28 + sa.onsetBurst * 0.35 + acc * 0.25) * k;
          poseShock += (sa.onsetBurst * 0.55 + acc * 0.32) * k;
        } else {
          // 认真/推理/默认：沉稳微前倾 + 清晰重音点头与温和交流摇摆
          poseAngleY += (-acc * 6.2 + Math.sin(nowSec * 3.4) * e * 2.6) * k;
          poseAngleZ += Math.sin(nowSec * 2.1 + 0.5) * (1.2 + e * 3.8) * k;
          poseBodyZ += Math.sin(nowSec * 2.1) * e * 2.6 * k;
          posePosY += (e * 1.8 + acc * 2.4) * k;
          poseLean -= (2.2 + e * 2.8) * k;
          poseBrowY += (e * 0.16 + acc * 0.22) * k;
          poseBrowAngle += acc * 0.24 * k;
          poseShock += acc * 0.20 * k;
        }
      } else if (ftActive) {
        // 句末标点余韵收尾（自然停顿过渡，不僵硬瞬间回正）
        const ftEnv = Math.min(1.0, (sa.followThroughUntilMs - nowMs) / 900);
        const ftK = Math.min(1.4, (sa.followThroughIntensity || 1.0) * liveliness) * ftEnv;
        if (sa.followThroughCue === "question") {
          poseAngleZ += 7.2 * (sa.shiftSign || 1) * ftK;
          poseBodyZ += 3.0 * (sa.shiftSign || 1) * ftK;
          poseLean -= 2.4 * ftK;
          poseBrowY += 0.24 * ftK;
        } else if (sa.followThroughCue === "exclaim") {
          poseAngleY -= 4.8 * ftK;
          poseLean -= 2.8 * ftK;
          poseShock += 0.18 * ftK;
        } else if (sa.followThroughCue === "tilde") {
          poseAngleZ += Math.sin(nowSec * 4.6) * 5.0 * ftK;
          poseBodyZ += Math.sin(nowSec * 4.6) * 2.4 * ftK;
          posePosY += 1.6 * ftK;
        } else if (sa.followThroughCue === "ellipsis") {
          poseAngleY -= 2.4 * ftK;
          poseAngleZ += 2.8 * (sa.shiftSign || 1) * ftK;
        }
      }
    }

    // 2c) 打字专注凝视（输入框聚焦时微微歪头凑近认真听你敲字）
    if (winCfg.enable_typing_gaze !== false && state.typingActive && !state.dazing) {
      poseAngleZ += 6.5;
      poseLean -= 3.5;
      posePosY -= 1.0;
    } else if (watchFocusActive) {
      poseAngleZ += watchLookDir * 2.0;
    }

    // 2d) 桌面音乐律动（观影期间自动静默，避免把视频人声/音效当成蹦迪节拍）
    const m = state.music;
    if (isVideoWatching()) {
      m.level = 0;
      m.beat = 0;
    }
    const mRate = m.level > m.smoothLevel ? Math.min(1, dtSec * 16) : Math.min(1, dtSec * 5.5);
    m.smoothLevel += (m.level - m.smoothLevel) * mRate;
    m.smoothBeat += (m.beat - m.smoothBeat) * Math.min(1, dtSec * 18);
    if (audioCfg.enable_music_rhythm !== false && !isVideoWatching() && !state.speaking && !state.dazing && m.smoothLevel > 0.02) {
      const ml = m.smoothLevel;
      const mb = m.smoothBeat;
      poseAngleZ += m.swaySign * (ml * 6.5 + mb * 7.5);
      poseAngleY -= mb * 9.0;
      posePosY += mb * 5.0;
      poseBodyZ += m.swaySign * (ml * 4.5 + mb * 4.0);
      poseHipX += m.swaySign * ml * 4.5;
    }

    // 2e) 拖拽惯性弹簧物理（窗口被拎着跑时，头发/裙摆/尾巴物理反甩）
    const dp = state.dragPhys;
    if (Math.abs(dp.x) > 0.002 || Math.abs(dp.y) > 0.002 || Math.abs(dp.vx) > 0.002 || Math.abs(dp.vy) > 0.002) {
      const step = Math.min(0.04, dtSec);
      const k = 64.0;
      const damp = 8.8;
      dp.vx += (-k * dp.x - damp * dp.vx) * step;
      dp.vy += (-k * dp.y - damp * dp.vy) * step;
      dp.x = Math.max(-1.8, Math.min(1.8, dp.x + dp.vx * step));
      dp.y = Math.max(-1.6, Math.min(1.6, dp.y + dp.vy * step));
      posePosX += dp.x * 16.0;
      posePosY += dp.y * 14.0;
      poseAngleZ += dp.x * 18.0;
      poseBodyZ += dp.x * 15.0;
      poseHipZ += dp.x * 11.0;
    } else {
      dp.x = dp.y = dp.vx = dp.vy = 0;
    }

    // 2f) 摸头/戳脸轻弹衰减（放进物理前，连头发和尾巴都会跟着晃！）
    if (state.touchBounce > 0.001) {
      state.touchBounce *= Math.max(0, 1 - dtSec * 5.2);
    } else {
      state.touchBounce = 0;
    }
    const bounceAngleZ = Math.sin(nowSec * 18) * 12.0 * state.touchBounce;
    if (Math.abs(bounceAngleZ) > 0.01) {
      poseAngleZ += bounceAngleZ;
      poseBodyZ += bounceAngleZ * 0.4;
    }

    // 3) 写入穿搭/表情/微表情/手势参数（把 poseLean 与 poseBrowY 合并进 targets 统一 set，永不残留）
    const targets = computeTargetParams(nowMs);
    targets.LeanInput = Math.max(-30, Math.min(30, (targets.LeanInput || 0) + poseLean));
    targets.ParamBrowLY = Math.max(-1, Math.min(1, (targets.ParamBrowLY || 0) + poseBrowY));
    targets.ParamBrowRY = Math.max(-1, Math.min(1, (targets.ParamBrowRY || 0) + poseBrowY));

    const lerpRate = Math.min(1.0, dtSec * 9.5);
    for (const [pid, tval] of Object.entries(targets)) {
      // 播放 13 秒「脱捕」打盹动画时，不覆盖其自带的头部/手部/眼部曲线
      if (state.dazing && DAZE_OWNED_PARAMS.has(pid)) continue;
      const defVal = pid in NON_ZERO_DEFAULTS ? NON_ZERO_DEFAULTS[pid] : 0;
      const cur = pid in state.paramCurrent ? state.paramCurrent[pid] : defVal;
      const next = Math.abs(tval - cur) < 0.002 ? tval : cur + (tval - cur) * lerpRate;
      state.paramCurrent[pid] = next;
      try {
        core.setParameterValueById(pid, next);
      } catch (_) {}
    }

    // 4) VBridger 实时五元音下巴/嘴形/闭唇爆破物理输入（打盹时交还给脱捕.motion3.json）
    if (!state.dazing) {
      const useVb = audioCfg.enable_vbridger_lipsync !== false;
      try {
        core.setParameterValueById("JawOpen", useVb ? state.lipJaw : 0);
        if (useVb && (Math.abs(state.lipPress) > 0.005 || state.speaking)) {
          core.setParameterValueById("MouthPressLipOpen", state.lipPress);
        }
        if (useVb && (state.lipJaw > 0.008 || state.speaking)) {
          if (!state.activeMicro || (state.activeMicro !== "pout" && state.activeMicro !== "shock")) {
            if (state.lipFunnel > 0.01) core.setParameterValueById("MouthFunnel", state.lipFunnel);
            if (Math.abs(state.lipWiden) > 0.01) core.setParameterValueById("MouthPuckerWiden", state.lipWiden);
          }
        }
      } catch (_) {}
    }

    // 5) 写入真正的 VTS 六轴物理主控（AngleX/Y/Z + PositionX/Y/Z），完整激活全套头发/头颈/身躯物理链！
    if (!state.dazing) {
      const clamp30 = (v) => Math.max(-30, Math.min(30, v));
      const ctrlAngleX = clamp30(state.gazeX * 26.0 + poseAngleX);
      const ctrlAngleY = clamp30(state.gazeY * 22.0 + poseAngleY);
      const ctrlAngleZ = clamp30(-state.gazeX * 5.5 + poseAngleZ);
      const ctrlPosX = clamp30(state.gazeX * 14.0 + posePosX);
      const ctrlPosY = clamp30(state.gazeY * 6.0 + posePosY);
      const ctrlPosZ = clamp30(-state.gazeX * 4.0 + poseBodyZ);
      try {
        core.setParameterValueById("AngleX", ctrlAngleX);
        core.setParameterValueById("AngleY", ctrlAngleY);
        core.setParameterValueById("AngleZ", ctrlAngleZ);
        core.setParameterValueById("PositionX", ctrlPosX);
        core.setParameterValueById("PositionY", ctrlPosY);
        core.setParameterValueById("PositionZ", ctrlPosZ);
        core.setParameterValueById("HipAngleX", clamp30(poseHipX));
        core.setParameterValueById("HipAngleY", 0);
        core.setParameterValueById("HipAngleZ", clamp30(poseHipZ));
        core.setParameterValueById("ParamBrowLAngle", poseBrowAngle);
        core.setParameterValueById("ParamBrowRAngle", poseBrowAngle);
        if (winCfg.enable_idle_motion !== false) {
          if (Math.abs(poseShock) > 0.005) {
            core.addParameterValueById("ShockL", poseShock);
            core.addParameterValueById("ShockR", poseShock);
          }
        } else {
          core.setParameterValueById("ShockL", poseShock);
          core.setParameterValueById("ShockR", poseShock);
        }
      } catch (_) {}
    }
  }

  // 阶段 2（beforeModelUpdate，在 physics 之后、顶点计算前）：兽耳、星光、自动眨眼（含昼夜微困）、微扫视与口型
  function onBeforeModelUpdate(dtSec) {
    if (!state.model || !state.model.internalModel || !state.model.internalModel.coreModel) return;
    const core = state.model.internalModel.coreModel;
    const nowMs = performance.now();
    const winCfg = (state.cfg && state.cfg.window) || {};

    applyPostPhysicsEffects(core, dtSec, nowMs);
    applyHiddenParts(core, nowMs);

    // 1) 自动眨眼（结合昼夜生物钟：深夜微困上限略低、眨眼更舒缓；兴奋/惊讶时眼眸略微睁大）
    const bScale = state.circadian.blinkScale || 1.0;
    state.blinkTimer -= dtSec * bScale;
    if (state.blinkTimer <= 0 && state.blinkPhase === 0) {
      state.blinkPhase = 1;
      state.blinkTimer = 2.4 + Math.random() * 3.6;
    }
    if (state.blinkPhase === 1) {
      state.blinkValue -= dtSec * 11.5 * bScale;
      if (state.blinkValue <= 0) {
        state.blinkValue = 0;
        state.blinkPhase = 2;
      }
    } else if (state.blinkPhase === 2) {
      state.blinkValue += dtSec * 9.5 * bScale;
      if (state.blinkValue >= 1) {
        state.blinkValue = 1;
        state.blinkPhase = 0;
      }
    }
    if (!state.activeExpressions.has("＞＜") && !state.dazing) {
      const widenBoost = state.speechAccent > 0.25 ? Math.min(0.18, state.speechAccent * 0.22) : 0;
      const openScale = Math.min(1.25, (state.circadian.eyeMax || 1.0) + widenBoost);
      const lOpen = state.blinkValue * openScale;
      const rOpen = state.activeMicro === "wink" ? 0.04 : lOpen;
      try {
        core.setParameterValueById("ParamEyeLOpen", lOpen);
        core.setParameterValueById("ParamEyeROpen", rOpen);
      } catch (_) {}
    }

    // 2) 眼神微扫视（Micro-saccades）：观影时保持安静轻微扫视屏幕，不再四处乱飘
    if (winCfg.enable_organic_idle !== false && !state.dazing) {
      const saEye = state.speechAct;
      const ftEye = saEye.followThroughUntilMs > nowMs;
      const watchCalmEye = isVideoFocusActive() && !saEye.active && !state.thinking && !state.typingActive;
      state.saccadeTimer -= dtSec;
      if (state.saccadeTimer <= 0) {
        const idleCursor = nowMs - state.lastMouseMoveTs > 2200;
        if (state.typingActive) {
          state.saccadeTargetX = (Math.random() - 0.5) * 0.16;
          state.saccadeTargetY = -0.14 + (Math.random() - 0.5) * 0.06;
          state.saccadeTimer = 1.0 + Math.random() * 1.4;
        } else if (state.thinking || (ftEye && saEye.followThroughCue === "ellipsis")) {
          state.saccadeTargetX = 0.26 + (Math.random() - 0.5) * 0.14;
          state.saccadeTargetY = 0.22 + (Math.random() - 0.5) * 0.10;
          state.saccadeTimer = 0.9 + Math.random() * 1.2;
        } else if (ftEye && saEye.followThroughCue === "question") {
          state.saccadeTargetX = (Math.random() - 0.5) * 0.05;
          state.saccadeTargetY = 0.04;
          state.saccadeTimer = 1.2;
        } else if (state.activeExpressions.has("脸红") || (saEye.active && saEye.gazeBias === "shy_avert")) {
          state.saccadeTargetX = (Math.random() > 0.5 ? 1 : -1) * (0.24 + Math.random() * 0.18);
          state.saccadeTargetY = -0.10 + (Math.random() - 0.5) * 0.12;
          state.saccadeTimer = 0.9 + Math.random() * 1.4;
        } else if (watchCalmEye) {
          state.saccadeTargetX = (Math.random() - 0.5) * 0.08;
          state.saccadeTargetY = (Math.random() - 0.5) * 0.05;
          state.saccadeTimer = 3.0 + Math.random() * 2.8;
        } else if (idleCursor) {
          state.saccadeTargetX = (Math.random() - 0.5) * 0.42;
          state.saccadeTargetY = (Math.random() - 0.5) * 0.24;
          state.saccadeTimer = 1.6 + Math.random() * 2.8;
        } else {
          state.saccadeTargetX = (Math.random() - 0.5) * 0.08;
          state.saccadeTargetY = (Math.random() - 0.5) * 0.06;
          state.saccadeTimer = 1.8 + Math.random() * 2.2;
        }
      }
      const sLerp = Math.min(1.0, dtSec * (watchCalmEye ? 4.0 : 8.5));
      state.saccadeX += (state.saccadeTargetX - state.saccadeX) * sLerp;
      state.saccadeY += (state.saccadeTargetY - state.saccadeY) * sLerp;
      try {
        core.addParameterValueById("ParamEyeBallX", state.saccadeX);
        core.addParameterValueById("ParamEyeBallY", state.saccadeY);
        core.addParameterValueById("PupilX", state.saccadeX * 0.85);
        core.addParameterValueById("PupilY", state.saccadeY * 0.85);
      } catch (_) {}
    }

    // 3) 实时口型同步（含大肥鱼原生 ParamA/I/U/E/O + ParamSilence 真五元音通道；未说话时由微表情接管）
    const audioCfg3 = (state.cfg && state.cfg.audio) || {};
    const useVb3 = audioCfg3.enable_vbridger_lipsync !== false;
    if (state.lipOpen > 0.005 || state.speaking) {
      state.lipVowelsWereActive = true;
      try {
        core.setParameterValueById("ParamMouthOpenY", state.lipOpen);
        core.setParameterValueById("ParamMouthForm", state.lipForm);
        if (useVb3) {
          core.setParameterValueById("ParamA", state.lipVowels.a);
          core.setParameterValueById("ParamI", state.lipVowels.i);
          core.setParameterValueById("ParamU", state.lipVowels.u);
          core.setParameterValueById("ParamE", state.lipVowels.e);
          core.setParameterValueById("ParamO", state.lipVowels.o);
          core.setParameterValueById("ParamSilence", state.lipVowels.sil);
        }
      } catch (_) {}
    } else {
      if (state.lipVowelsWereActive) {
        state.lipVowelsWereActive = false;
        try {
          core.setParameterValueById("ParamA", 0);
          core.setParameterValueById("ParamI", 0);
          core.setParameterValueById("ParamU", 0);
          core.setParameterValueById("ParamE", 0);
          core.setParameterValueById("ParamO", 0);
          core.setParameterValueById("ParamSilence", 1.0);
        } catch (_) {}
      }
      if (state.activeMicro) {
        try {
          if (state.activeMicro === "tongue") {
            core.setParameterValueById("ParamMouthOpenY", 0.56);
            core.setParameterValueById("ParamMouthForm", 0.5);
          } else if (state.activeMicro === "shock") {
            core.setParameterValueById("ParamMouthOpenY", 0.45);
            core.setParameterValueById("ParamMouthForm", -0.2);
          } else if (state.activeMicro === "smile") {
            core.setParameterValueById("ParamMouthForm", 0.85);
          } else if (state.activeMicro === "wink") {
            core.setParameterValueById("ParamMouthForm", 0.65);
          } else if (state.activeMicro === "sad") {
            core.setParameterValueById("ParamMouthForm", -0.6);
          } else if (state.activeMicro === "shy_bite") {
            core.setParameterValueById("ParamMouthOpenY", 0.04);
            core.setParameterValueById("ParamMouthForm", 0.25);
          } else if (state.activeMicro === "tsun_nose") {
            core.setParameterValueById("ParamMouthForm", -0.15);
          }
        } catch (_) {}
      }
    }

    // 4) 皮肤专属物理后参数限幅（如露肩皮肤限制前倾耸肩参数 Param50 <= 0.36，防止无女仆荷叶边遮挡时肩臂垂直错位）
    const activeSid = String((state.cfg && state.cfg.outfit && state.cfg.outfit.skin) || "default");
    const activeSkinMeta = (state.skins || []).find((s) => s && s.id === activeSid);
    const clamps = activeSkinMeta && activeSkinMeta.param_clamps;
    if (clamps && typeof clamps === "object") {
      for (const [pid, bounds] of Object.entries(clamps)) {
        if (!Array.isArray(bounds) || bounds.length !== 2) continue;
        const lo = Number(bounds[0]);
        const hi = Number(bounds[1]);
        if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi) continue;
        try {
          const curVal = core.getParameterValueById(pid);
          if (typeof curVal === "number" && Number.isFinite(curVal)) {
            const clamped = Math.max(lo, Math.min(hi, curVal));
            if (clamped !== curVal) {
              core.setParameterValueById(pid, clamped);
            }
          }
        } catch (_) {}
      }
    }
  }

  // ------------------------------------------------------------------ 贴图 Alpha 像素采样缓存（256x256/张，消除透明空气与换装擦除区误点）
  const TEX_ALPHA_SIZE = 256;

  function buildTextureAlphaMasks(model) {
    state.texAlphaMasks = [];
    state.texAlphaReady = false;
    if (!model || !Array.isArray(model.textures) || !model.textures.length) return;
    let readyCnt = 0;
    const tmpCanvas = document.createElement("canvas");
    tmpCanvas.width = TEX_ALPHA_SIZE;
    tmpCanvas.height = TEX_ALPHA_SIZE;
    const ctx = tmpCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    for (let i = 0; i < model.textures.length; i++) {
      const tex = model.textures[i];
      const src = tex && tex.baseTexture && tex.baseTexture.resource && tex.baseTexture.resource.source;
      const valid = !!(tex && tex.baseTexture && tex.baseTexture.valid && src);
      if (!valid) {
        state.texAlphaMasks.push(null);
        continue;
      }
      try {
        ctx.clearRect(0, 0, TEX_ALPHA_SIZE, TEX_ALPHA_SIZE);
        ctx.drawImage(src, 0, 0, TEX_ALPHA_SIZE, TEX_ALPHA_SIZE);
        const rgba = ctx.getImageData(0, 0, TEX_ALPHA_SIZE, TEX_ALPHA_SIZE).data;
        const alpha = new Uint8Array(TEX_ALPHA_SIZE * TEX_ALPHA_SIZE);
        for (let p = 0, q = 3; p < alpha.length; p++, q += 4) {
          alpha[p] = rgba[q];
        }
        state.texAlphaMasks.push(alpha);
        readyCnt += 1;
      } catch (_) {
        state.texAlphaMasks.push(null);
      }
    }
    state.texAlphaReady = readyCnt === model.textures.length;
  }

  function ensureTextureAlphaMasks() {
    if (!state.texAlphaReady && state.model) {
      buildTextureAlphaMasks(state.model);
    }
  }

  function sampleTexAlpha(texIdx, uvX, uvY) {
    const mask = state.texAlphaMasks[texIdx];
    if (!mask) return 255;
    if (!Number.isFinite(uvX) || !Number.isFinite(uvY)) return 0;
    const x = Math.max(0, Math.min(TEX_ALPHA_SIZE - 1, Math.round(uvX * (TEX_ALPHA_SIZE - 1))));
    // Cubism 4 顶点着色器使用 v_texCoord.y = 1.0 - a_texCoord.y，Canvas 行 0 为贴图顶部
    const y = Math.max(0, Math.min(TEX_ALPHA_SIZE - 1, Math.round((1.0 - uvY) * (TEX_ALPHA_SIZE - 1))));
    return mask[y * TEX_ALPHA_SIZE + x];
  }

  function getStageDims() {
    const sw = (state.app && state.app.screen && state.app.screen.width) || window.innerWidth || 360;
    const sh = (state.app && state.app.screen && state.app.screen.height) || window.innerHeight || 500;
    return { sw, sh };
  }

  // ------------------------------------------------------------------ 模型布局与取景（自动适配默认体型 / 体型1 / 体型2 Q版）
  function layoutModel() {
    if (!state.model || !state.app) return;
    const { sw: w, sh: h } = getStageDims();
    const winCfg = (state.cfg && state.cfg.window) || {};
    const outfit = (state.cfg && state.cfg.outfit) || {};
    const bodyType = outfit.body_type || "default";
    const framing = winCfg.framing || "upper";
    const userScale = Number(winCfg.scale || 1.0);
    const ox = Number(winCfg.offset_x || 0);
    const oy = Number(winCfg.offset_y || 0);

    const iw = state.model.internalModel.originalWidth || 3749;
    const ih = state.model.internalModel.originalHeight || 7697;

    let baseScale = Math.min((w * 0.92) / iw, (h * 0.94) / ih);
    let anchorY = 0.5;
    let posY = h * 0.52;

    if (bodyType === "type2") {
      // 体型 2（Q 版二头身，位于画布 Y:[0.113..0.344]）：自动放大并居中展示
      if (framing === "closeup") {
        baseScale = Math.min((w * 2.75) / iw, (h * 3.55) / ih);
        anchorY = 0.205;
        posY = h * 0.48;
      } else if (framing === "full") {
        baseScale = Math.min((w * 2.15) / iw, (h * 2.85) / ih);
        anchorY = 0.228;
        posY = h * 0.52;
      } else {
        baseScale = Math.min((w * 2.25) / iw, (h * 2.95) / ih);
        anchorY = 0.228;
        posY = h * 0.50;
      }
    } else if (bodyType === "type1") {
      // 体型 1（少女缩小体型，真实运行时 Y:[0.095..0.645]，中心 0.370）
      if (framing === "upper") {
        baseScale = Math.max((w * 1.42) / iw, (h * 1.48) / ih);
        anchorY = 0.235;
        posY = h * 0.44;
      } else if (framing === "closeup") {
        baseScale = Math.max((w * 1.90) / iw, (h * 2.00) / ih);
        anchorY = 0.195;
        posY = h * 0.43;
      } else {
        baseScale = Math.min((w * 1.15) / iw, (h * 1.45) / ih);
        anchorY = 0.370;
        posY = h * 0.50;
      }
    } else if (framing === "upper") {
      // 默认体型上半身聚焦：脸部与手势动作饱满清晰
      baseScale = Math.max((w * 1.48) / iw, (h * 1.56) / ih);
      anchorY = 0.25;
      posY = h * 0.44;
    } else if (framing === "closeup") {
      baseScale = Math.max((w * 1.95) / iw, (h * 2.05) / ih);
      anchorY = 0.2;
      posY = h * 0.42;
    } else {
      // 默认体型全身立绘：留出上下安全边距，确保头饰到双脚/鞋子完整展示
      baseScale = Math.min((w * 0.94) / iw, (h * 0.90) / ih);
      anchorY = 0.51;
      posY = h * 0.50;
    }

    const finalScale = Math.max(0.02, baseScale * userScale);
    state.model.anchor.set(0.5, anchorY);
    state.model.scale.set(finalScale);
    state.model.position.set(w * 0.5 + ox, posY + oy);
    scheduleHitRegionsUpdate(true);
  }

  // ------------------------------------------------------------------ 实时网格级 8 部位精准命中配置（供透明穿透与点击/抚摸共享）
  const HIT_IGNORE_PARTS = new Set([
    "Part45", "Part73", "Part74", "Part77", "Part79", "Part80", "Part81",
    "Part109", "Part59", "Part60", "Part62", "Part63", "NONE",
  ]);

  // ------------------------------------------------------------------ 透明穿透命中区域计算（严格乘以 devicePixelRatio 换算为 Win32 物理像素）
  function pushHitRegionsNow() {
    if (!hasWebViewHost) return;
    state.lastHitPushTs = performance.now();

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const rects = [];
    const w = window.innerWidth || 360;
    const h = window.innerHeight || 500;

    const addCssRect = (x, y, rw, rh, pad = 0) => {
      if (rw <= 2 || rh <= 2) return;
      const px = Math.max(0, Math.floor((x - pad) * dpr));
      const py = Math.max(0, Math.floor((y - pad) * dpr));
      const pw = Math.ceil((rw + pad * 2) * dpr);
      const ph = Math.ceil((rh + pad * 2) * dpr);
      rects.push({ x: px, y: py, w: pw, h: ph });
    };

    if (state.model && state.model.internalModel) {
      try {
        ensureTextureAlphaMasks();
        const im = state.model.internalModel;
        const raw = im.coreModel && im.coreModel._model;
        let rx = 0, ry = 0, rw = 0, rh = 0;
        let computed = false;

        if (raw && raw.drawables && raw.parts && window.PIXI && window.PIXI.Point) {
          const d = raw.drawables;
          const pOp = raw.parts.opacities;
          const pIds = raw.parts.ids;
          const dFlags = d.dynamicFlags;
          const hasVisUtil = !!(window.Live2DCubismCore && window.Live2DCubismCore.Utils && window.Live2DCubismCore.Utils.hasIsVisibleBit);
          const ppu = im.pixelsPerUnit || 3749;
          const ow = im.originalWidth || 3749;
          const oh = im.originalHeight || 7697;
          let minUx = Infinity, maxUx = -Infinity, minUy = Infinity, maxUy = -Infinity;
          for (let i = 0; i < d.count; i++) {
            if (d.opacities[i] < 0.08) continue;
            if (dFlags && hasVisUtil && !window.Live2DCubismCore.Utils.hasIsVisibleBit(dFlags[i])) continue;
            const pi = d.parentPartIndices[i];
            if (pi >= 0) {
              if (pOp && pOp[pi] < 0.08) continue;
              const pid = pIds[pi];
              if (HIT_IGNORE_PARTS.has(pid)) continue;
            }
            const vp = d.vertexPositions[i];
            const vuv = d.vertexUvs && d.vertexUvs[i];
            const ti = d.textureIndices ? d.textureIndices[i] : -1;
            const hasAlpha = ti >= 0 && !!state.texAlphaMasks[ti] && !!vuv;
            if (!vp || vp.length < 6) continue;
            for (let k = 0; k < vp.length; k += 2) {
              if (hasAlpha && sampleTexAlpha(ti, vuv[k], vuv[k + 1]) < 20) continue;
              const vx = vp[k], vy = vp[k + 1];
              if (vx < minUx) minUx = vx;
              if (vx > maxUx) maxUx = vx;
              if (vy < minUy) minUy = vy;
              if (vy > maxUy) maxUy = vy;
            }
          }
          if (isFinite(minUx) && maxUx > minUx && maxUy > minUy) {
            if (typeof state.model._recursivePostUpdateTransform === "function") {
              state.model._recursivePostUpdateTransform();
            }
            const rect = canvas.getBoundingClientRect();
            const { sw, sh } = getStageDims();
            const scaleToCssX = sw > 0 && rect.width > 0 ? rect.width / sw : 1;
            const scaleToCssY = sh > 0 && rect.height > 0 ? rect.height / sh : 1;
            const toCss = (ux, uy) => {
              const pt = new window.PIXI.Point(ux * ppu + ow * 0.5, oh * 0.5 - uy * ppu);
              if (im.localTransform) im.localTransform.apply(pt, pt);
              state.model.transform.worldTransform.apply(pt, pt);
              return { x: pt.x * scaleToCssX + rect.left, y: pt.y * scaleToCssY + rect.top };
            };
            const pTL = toCss(minUx, maxUy);
            const pBR = toCss(maxUx, minUy);
            let x0 = Math.min(pTL.x, pBR.x) - 6;
            let x1 = Math.max(pTL.x, pBR.x) + 6;
            let y0 = Math.min(pTL.y, pBR.y) - 6;
            let y1 = Math.max(pTL.y, pBR.y) + 6;
            // 把可见的 3D 挂件（如圣诞帽）也纳入非穿透命中区
            for (const att of state.attachmentSprites) {
              const sp = att && att.sprite;
              if (!sp || !sp.visible) continue;
              try {
                const b = sp.getBounds();
                x0 = Math.min(x0, b.x * scaleToCssX + rect.left);
                x1 = Math.max(x1, (b.x + b.width) * scaleToCssX + rect.left);
                y0 = Math.min(y0, b.y * scaleToCssY + rect.top);
                y1 = Math.max(y1, (b.y + b.height) * scaleToCssY + rect.top);
              } catch (_) {}
            }
            x0 = Math.max(0, x0);
            x1 = Math.min(w, x1);
            y0 = Math.max(0, y0);
            y1 = Math.min(h, y1);
            rx = x0;
            ry = y0;
            rw = x1 - x0;
            rh = y1 - y0;
            computed = rw > 30 && rh > 30;
          }
        }

        if (!computed) {
          const b = state.model.getBounds();
          const padX = b.width * 0.2;
          rx = Math.max(0, b.x + padX);
          ry = Math.max(0, b.y + b.height * 0.03);
          rw = Math.min(w - rx, b.width - padX * 2);
          rh = Math.min(h - ry, b.height * 0.95);
        }
        if (rw > 30 && rh > 30) {
          addCssRect(rx, ry, rw, rh, 0);
        }
      } catch (_) {
        addCssRect(w * 0.16, h * 0.08, w * 0.68, h * 0.88, 0);
      }
    } else {
      addCssRect(0, 0, w, h, 0);
    }

    for (const node of [bubbleWrap, quickBar, chatBox, ctxMenu, pomoPill, watchPill]) {
      if (node && !node.hidden) {
        const r = node.getBoundingClientRect();
        if (r.width > 4 && r.height > 4) {
          addCssRect(r.left, r.top, r.width, r.height, 8);
        }
      }
    }
    postHost({ type: "hit_regions", rects });
  }

  function scheduleHitRegionsUpdate(force = false) {
    if (!hasWebViewHost) return;
    if (force) {
      if (state.hitPushTimer) {
        clearTimeout(state.hitPushTimer);
        state.hitPushTimer = null;
      }
      // 下一帧布局完成后再采样 getBoundingClientRect，确保显隐切换坐标最新
      requestAnimationFrame(() => pushHitRegionsNow());
      return;
    }
    const elapsed = performance.now() - state.lastHitPushTs;
    if (elapsed >= 70) {
      pushHitRegionsNow();
    } else if (!state.hitPushTimer) {
      state.hitPushTimer = setTimeout(() => {
        state.hitPushTimer = null;
        pushHitRegionsNow();
      }, 75 - elapsed);
    }
  }

  // ------------------------------------------------------------------ Pixi + Cubism 5 模型加载
  async function loadLive2DModel(forceReload = false) {
    if (!state.cfg) return;
    if (state.loadingModel) {
      state.pendingReload = true;
      return;
    }
    const perf = state.cfg.performance || {};
    const maxTex = Number(perf.max_tex_size || 2048);
    const modelDir = (state.cfg.basic && state.cfg.basic.model_dir) || "";
    const skinsDir = (state.cfg.basic && state.cfg.basic.skins_dir) || "";
    const outfitCfg = state.cfg.outfit || {};
    const skinId = outfitCfg.skin || "default";
    const skinMeta = getActiveSkinMeta();
    const variant = skinMeta && skinMeta.has_variants ? getSkinVariant(outfitCfg) : "";
    const key = `${modelDir}|${skinsDir}|${maxTex}|${perf.power_preference || "low-power"}|${skinId}|${variant}`;
    if (!forceReload && state.model && state.modelLoadedKey === key) return;

    state.loadingModel = true;
    showOverlay("正在加载 Live2D 模型…");

    try {
      if (!state.app) {
        const maxDpr = Number(perf.max_dpr || 1.5);
        state.app = new window.PIXI.Application({
          view: canvas,
          autoStart: false,
          backgroundAlpha: 0,
          antialias: true,
          powerPreference: perf.power_preference || "low-power",
          resolution: Math.min(window.devicePixelRatio || 1, maxDpr),
          autoDensity: true,
          resizeTo: window,
        });
      }

      clearSkinAttachments();
      if (state.model) {
        try {
          state.app.stage.removeChild(state.model);
          state.model.destroy({ children: true, texture: true, baseTexture: true });
        } catch (_) {}
        state.model = null;
      }

      const varQs = variant ? `&variant=${encodeURIComponent(variant)}` : "";
      const url = `/model/model3.json?max_tex=${maxTex}&skin=${encodeURIComponent(skinId)}${varQs}&t=${Date.now()}`;
      const probeResp = await fetch(url);
      if (!probeResp.ok) {
        let errHint = "尚未找到可用的 Live2D 模型";
        try {
          const j = await probeResp.json();
          if (j && j.error) errHint = j.error;
        } catch (_) {}
        showOverlay(errHint);
        return;
      }
      const Live2DModel = window.PIXI.live2d.Live2DModel;
      const model = await Live2DModel.from(url, {
        autoInteract: false,
        autoUpdate: false,
      });

      // 关键修复：大肥鱼拥有 49 组裁剪蒙版，超过默认单张蒙版纹理的 36 组上限！
      // 动态扩展 maskBufferCount（每张支持 32 组，49 组需 2 张）并把蒙版分辨率提到 512（仅 ~2MB 显存）
      const im = model.internalModel;
      if (im && im.renderer && im.coreModel) {
        const cm = im.renderer._clippingManager;
        const maskCount =
          cm && Array.isArray(cm._clippingContextListForMask)
            ? cm._clippingContextListForMask.length
            : 0;
        const neededBuffers = maskCount > 36 ? Math.ceil(maskCount / 32) : 1;
        if (neededBuffers > 1 && typeof im.renderer.initialize === "function") {
          im.renderer.initialize(im.coreModel, neededBuffers);
          im.renderer.setIsPremultipliedAlpha(true);
        }
        if (typeof im.renderer.setClippingMaskBufferSize === "function") {
          im.renderer.setClippingMaskBufferSize(512);
        }
      }

      // 初始化参数平滑缓存为当前常驻穿搭真实目标值，避免首帧体型/裙长/尾巴闪烁及命中框错位
      const initOutfit = (state.cfg && state.cfg.outfit) || {};
      const initC2 = initOutfit.body_type === "type2" ? 1.0 : initOutfit.body_type === "type1" ? 0.4 : 0.0;
      state.paramCurrent = {
        Clothes1: initOutfit.skirt_short ? 0.0 : 1.0,
        Clothes2: initC2,
        Clothes3: initOutfit.chest_cloth ? 1.0 : 0.0,
        Clothes4: initOutfit.barefoot ? 1.0 : 0.0,
        Clothes5: initOutfit.tail_hidden ? 0.0 : 1.0,
        key11: initOutfit.glasses === "black" ? 1.0 : 0.0,
        key12: initOutfit.glasses === "monocle" ? 1.0 : 0.0,
        Shine: -1.0,
      };
      if (skinMeta && skinMeta.variant_params && typeof skinMeta.variant_params === "object") {
        const initVp = skinMeta.variant_params[getSkinVariant(initOutfit)];
        if (initVp && typeof initVp === "object") {
          for (const [pid, val] of Object.entries(initVp)) {
            if (typeof val === "number" && Number.isFinite(val)) state.paramCurrent[pid] = val;
          }
        }
      }
      state.postParamCurrent = {};
      state.sparkleWasActive = false;
      state.lastHitMorphSig = "";

      if (im && im.physics && im.physics._physicsRig) {
        state.basePhysicsFps = im.physics._physicsRig.fps || 60;
        const stepDiv = Math.max(1, Math.min(4, Number(perf.physics_step_div || 1)));
        im.physics._physicsRig.fps = Math.max(15, Math.round(state.basePhysicsFps / stepDiv));
      }

      state.model = model;
      state.modelLoadedKey = key;
      buildTextureAlphaMasks(model);
      state.app.stage.addChild(model);
      if (!state.interleavedRoot) {
        state.interleavedRoot = new window.PIXI.Container();
      }
      if (!state.attachmentLayer) {
        state.attachmentLayer = new window.PIXI.Container();
      }
      state.app.stage.addChild(state.attachmentLayer);
      installInterleavedRenderer(model);
      layoutModel();
      syncSkinAttachments(skinId);

      // 挂载两阶段自定义参数混合钩子：afterMotionUpdate（物理前）+ beforeModelUpdate（口型/眨眼）
      if (model.internalModel && typeof model.internalModel.on === "function") {
        let lastAfterTs = performance.now();
        model.internalModel.on("afterMotionUpdate", () => {
          const now = performance.now();
          const dt = Math.min(0.1, Math.max(0.001, (now - lastAfterTs) / 1000));
          lastAfterTs = now;
          onAfterMotionUpdate(dt);
        });
        let lastBeforeTs = performance.now();
        model.internalModel.on("beforeModelUpdate", () => {
          const now = performance.now();
          const dt = Math.min(0.1, Math.max(0.001, (now - lastBeforeTs) / 1000));
          lastBeforeTs = now;
          onBeforeModelUpdate(dt);
        });
      }

      const winCfg = (state.cfg && state.cfg.window) || {};
      if (winCfg.enable_idle_motion !== false) {
        playMotionGroup("Idle");
      }
      showOverlay("");
      markActive();
      scheduleHitRegionsUpdate();
    } catch (err) {
      console.error("[live2d_pet] load model failed:", err);
      showOverlay(`模型加载失败：${err && err.message ? err.message : err}`);
    } finally {
      state.loadingModel = false;
      if (state.pendingReload) {
        state.pendingReload = false;
        setTimeout(() => loadLive2DModel(true), 0);
      }
    }
  }

  // ------------------------------------------------------------------ 皮肤独立挂件（支持 3D 随头/布料垂摆 + Cubism 真 render_order 深度插层）
  function installInterleavedRenderer(model) {
    if (!model || !model.internalModel || !model.internalModel.renderer) return;
    const im = model.internalModel;
    const renderer = im.renderer;
    if (renderer._interleavePatched) return;
    renderer._interleavePatched = true;

    if (typeof model._render === "function") {
      const origModelRender = model._render.bind(model);
      model._render = function (pixiRenderer) {
        state.activePixiRenderer = pixiRenderer;
        try {
          return origModelRender(pixiRenderer);
        } finally {
          state.activePixiRenderer = null;
        }
      };
    }

    if (typeof renderer.doDrawModel !== "function") return;
    const origDoDrawModel = renderer.doDrawModel.bind(renderer);

    renderer.doDrawModel = function () {
      const pixiR = state.activePixiRenderer;
      const interleaved = [];
      if (pixiR && state.interleavedRoot && state.attachmentSprites.length) {
        for (let k = 0; k < state.attachmentSprites.length; k++) {
          const it = state.attachmentSprites[k];
          if (
            it &&
            typeof it.renderOrder === "number" &&
            it.sprite &&
            it.sprite.visible
          ) {
            interleaved.push(it);
          }
        }
      }
      if (!interleaved.length || (typeof this.isUsingHighPrecisionMask === "function" && this.isUsingHighPrecisionMask())) {
        return origDoDrawModel();
      }
      if (this.gl == null) return;

      interleaved.sort((a, b) => a.renderOrder - b.renderOrder);

      if (this._clippingManager != null) {
        this.preDraw();
        this._clippingManager.setupClippingContext(this.getModel(), this);
      }
      this.preDraw();

      const csmModel = this.getModel();
      const count = csmModel.getDrawableCount();
      const renderOrders = csmModel.getDrawableRenderOrders();
      for (let i = 0; i < count; ++i) {
        this._sortedDrawableIndexList[renderOrders[i]] = i;
      }

      const flushInterleavedBatch = (batch) => {
        if (!batch.length) return;
        this.restoreProfile();
        try {
          pixiR.batch.reset();
          pixiR.geometry.reset();
          pixiR.shader.reset();
          pixiR.state.reset();
          if (pixiR.texture && typeof pixiR.texture.reset === "function") {
            pixiR.texture.reset();
          }
          if (state.app && state.app.stage) {
            state.interleavedRoot.transform.updateTransform(state.app.stage.transform);
          }
          state.interleavedRoot.worldAlpha = 1;
          for (let b = 0; b < batch.length; b++) {
            const sp = batch[b].sprite;
            if (!sp || !sp.visible) continue;
            sp.updateTransform();
            sp.render(pixiR);
          }
          pixiR.batch.flush();
          pixiR.batch.reset();
          pixiR.geometry.reset();
          pixiR.shader.reset();
          pixiR.state.reset();
          if (pixiR.texture && typeof pixiR.texture.reset === "function") {
            pixiR.texture.reset();
          }
        } catch (_) {}
        try {
          if (typeof this.gl.bindVertexArray === "function") {
            this.gl.bindVertexArray(null);
          }
          this.gl.activeTexture(this.gl.TEXTURE0);
        } catch (_) {}
        this.saveProfile();
        this.preDraw();
      };

      let nextPtr = 0;
      const clipList =
        this._clippingManager != null
          ? this._clippingManager.getClippingContextListForDraw()
          : null;

      for (let i = 0; i < count; ++i) {
        if (nextPtr < interleaved.length && interleaved[nextPtr].renderOrder <= i) {
          const batch = [];
          while (nextPtr < interleaved.length && interleaved[nextPtr].renderOrder <= i) {
            batch.push(interleaved[nextPtr++]);
          }
          flushInterleavedBatch(batch);
        }

        const drawableIndex = this._sortedDrawableIndexList[i];
        if (!csmModel.getDrawableDynamicFlagIsVisible(drawableIndex)) continue;
        const clipCtx = clipList != null ? clipList[drawableIndex] : null;
        this.setClippingContextBufferForDraw(clipCtx);
        this.setIsCulling(csmModel.getDrawableCulling(drawableIndex));
        this.drawMesh(
          csmModel.getDrawableTextureIndex(drawableIndex),
          csmModel.getDrawableVertexIndexCount(drawableIndex),
          csmModel.getDrawableVertexCount(drawableIndex),
          csmModel.getDrawableVertexIndices(drawableIndex),
          csmModel.getDrawableVertices(drawableIndex),
          csmModel.getDrawableVertexUvs(drawableIndex),
          csmModel.getMultiplyColor(drawableIndex),
          csmModel.getScreenColor(drawableIndex),
          csmModel.getDrawableOpacity(drawableIndex),
          csmModel.getDrawableBlendMode(drawableIndex),
          csmModel.getDrawableInvertedMaskBit(drawableIndex)
        );
      }

      if (nextPtr < interleaved.length) {
        flushInterleavedBatch(interleaved.slice(nextPtr));
      }
    };
  }

  function clearSkinAttachments() {
    for (const item of state.attachmentSprites) {
      try {
        if (item.sprite) {
          if (item.sprite.parent) item.sprite.parent.removeChild(item.sprite);
          item.sprite.destroy({ children: true });
        }
      } catch (_) {}
    }
    state.attachmentSprites = [];
  }

  function getBodyHeadScale(core) {
    let c2 = 0;
    try {
      if (core && typeof core.getParameterValueById === "function") {
        c2 = Number(core.getParameterValueById("Clothes2") || 0);
      }
    } catch (_) {}
    // 实测大肥鱼头部在 默认体型(0)=1.0、体型1(0.4)=0.923、体型2(1.0)=0.937
    if (c2 <= 0.4) {
      return 1.0 - (1.0 - 0.923) * Math.max(0, c2 / 0.4);
    }
    return 0.923 + (0.937 - 0.923) * Math.min(1, (c2 - 0.4) / 0.6);
  }

  function getBodyClothScale(core) {
    let c2 = 0;
    try {
      if (core && typeof core.getParameterValueById === "function") {
        c2 = Number(core.getParameterValueById("Clothes2") || 0);
      }
    } catch (_) {}
    // 实测大肥鱼躯干/衣袖在 默认体型(0)=(1,1)、体型1(0.4)=(0.672,0.656)、体型2 Q版(1.0)=(0.265,0.178)
    if (c2 <= 0.4) {
      const t = Math.max(0, c2 / 0.4);
      return { sx: 1.0 + (0.672 - 1.0) * t, sy: 1.0 + (0.656 - 1.0) * t };
    }
    const t = Math.min(1, (c2 - 0.4) / 0.6);
    return { sx: 0.672 + (0.265 - 0.672) * t, sy: 0.656 + (0.178 - 0.656) * t };
  }

  function findMeshIdx(d, meshId) {
    if (!d || !d.ids || !meshId) return -1;
    const targetId = String(meshId);
    for (let i = 0; i < d.count; i++) {
      if (d.ids[i] === targetId) return i;
    }
    return -1;
  }

  function calibrateAttachmentAnchor(item, d, core) {
    if (!d || !d.ids || !d.vertexPositions) return false;
    if (item.meshIdx < 0) {
      item.meshIdx = findMeshIdx(d, item.cfg.anchor_mesh || "ArtMesh133");
    }
    if (item.meshIdx < 0) return false;
    if (d.opacities && d.opacities[item.meshIdx] < 0.05) return false;
    if (item.secMeshIdx < 0 && item.cfg.secondary_anchor_mesh) {
      item.secMeshIdx = findMeshIdx(d, item.cfg.secondary_anchor_mesh);
    }
    const scaleRefName = item.cfg.scale_ref_mesh || item.cfg.secondary_anchor_mesh || item.cfg.anchor_mesh || "ArtMesh133";
    const scaleRefIdx = findMeshIdx(d, scaleRefName);

    const vp = d.vertexPositions[item.meshIdx];
    if (!vp || vp.length < 6) return false;

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let lIdx = 0, rIdx = 0, tIdx = 0, bIdx = 0;
    for (let k = 0; k < vp.length; k += 2) {
      const vx = vp[k], vy = vp[k + 1];
      if (vx < minX) { minX = vx; lIdx = k; }
      if (vx > maxX) { maxX = vx; rIdx = k; }
      if (vy > maxY) { maxY = vy; tIdx = k; }
      if (vy < minY) { minY = vy; bIdx = k; }
    }
    item.leftIdx = lIdx;
    item.rightIdx = rIdx;
    item.topIdx = tIdx;
    item.botIdx = bIdx;

    let refW = Math.hypot(vp[rIdx] - vp[lIdx], vp[rIdx + 1] - vp[lIdx + 1]);
    if (scaleRefIdx >= 0 && scaleRefIdx !== item.meshIdx) {
      const svp = d.vertexPositions[scaleRefIdx];
      if (svp && svp.length >= 6) {
        let sMinX = Infinity, sMaxX = -Infinity, sL = 0, sR = 0;
        for (let k = 0; k < svp.length; k += 2) {
          if (svp[k] < sMinX) { sMinX = svp[k]; sL = k; }
          if (svp[k] > sMaxX) { sMaxX = svp[k]; sR = k; }
        }
        const sw = Math.hypot(svp[sR] - svp[sL], svp[sR + 1] - svp[sL + 1]);
        if (sw > 1e-4) refW = sw;
      }
    }
    const bodyScale = Math.max(0.5, getBodyHeadScale(core));
    item.restWidthU = refW > 1e-4 ? refW / bodyScale : 0.278;
    item.restRot = Math.atan2(-(vp[rIdx + 1] - vp[lIdx + 1]), vp[rIdx] - vp[lIdx]);
    item.calibrated = true;
    return true;
  }

  function getActiveAttachmentsList(skinMeta) {
    const raw = skinMeta && Array.isArray(skinMeta.attachments) ? skinMeta.attachments : [];
    const curVar = getSkinVariant(state.cfg && state.cfg.outfit);
    return raw.filter((att) => att && att.image && (!att.only_variant || att.only_variant === curVar));
  }

  function syncSkinAttachments(skinId) {
    clearSkinAttachments();
    if (!state.attachmentLayer || !state.model) return;
    const sid = String(skinId || (state.cfg && state.cfg.outfit && state.cfg.outfit.skin) || "default");
    const skinMeta = (state.skins || []).find((s) => s && s.id === sid);
    const list = getActiveAttachmentsList(skinMeta);
    if (!list.length) return;

    const raw =
      state.model.internalModel &&
      state.model.internalModel.coreModel &&
      state.model.internalModel.coreModel._model;
    const d = raw && raw.drawables ? raw.drawables : null;

    for (const att of list) {
      if (!att || !att.image) continue;
      const qs = att.ver ? `?v=${encodeURIComponent(att.ver)}` : `?t=${Date.now()}`;
      const imgUrl = `/model/skin_asset/${encodeURIComponent(sid)}/${att.image
        .split("/")
        .map((p) => encodeURIComponent(p))
        .join("/")}${qs}`;
      let tex = window.PIXI.Texture.from(imgUrl);
      if (tex && tex.baseTexture && tex.baseTexture.destroyed) {
        try {
          window.PIXI.Texture.removeFromCache(imgUrl);
          window.PIXI.BaseTexture.removeFromCache(imgUrl);
        } catch (_) {}
        tex = window.PIXI.Texture.from(imgUrl);
      }
      const use3D = att.mesh_3d !== false && typeof window.PIXI.SimplePlane === "function";
      const segsX = use3D ? Math.max(5, Math.min(21, Number(att.mesh_segs_x || 13))) : 0;
      const segsY = use3D ? Math.max(5, Math.min(21, Number(att.mesh_segs_y || 13))) : 0;
      const sprite = use3D
        ? new window.PIXI.SimplePlane(tex, segsX, segsY)
        : new window.PIXI.Sprite(tex);
      if (!use3D && sprite.anchor) {
        sprite.anchor.set(
          typeof att.anchor_x === "number" ? att.anchor_x : 0.5,
          typeof att.anchor_y === "number" ? att.anchor_y : 0.5
        );
      } else if (use3D && "autoResize" in sprite) {
        sprite.autoResize = false;
      }
      sprite.visible = false;
      const hasRenderOrder = typeof att.render_order === "number" && Number.isFinite(att.render_order);
      const targetLayer = hasRenderOrder && state.interleavedRoot ? state.interleavedRoot : state.attachmentLayer;
      targetLayer.addChild(sprite);
      const item = {
        cfg: att,
        renderOrder: hasRenderOrder ? att.render_order : null,
        sprite,
        isPlane: use3D,
        segsX,
        segsY,
        wasVisible: false,
        swayAngle: 0,
        swayVel: 0,
        prevHeadX: 0,
        prevTs: performance.now(),
        meshIdx: -1,
        secMeshIdx: -1,
        leftIdx: 0,
        rightIdx: 0,
        topIdx: 0,
        botIdx: 0,
        restWidthU: 0.278,
        restRot: 0,
        restAspect: 1.6,
        calibrated: false,
      };
      if (d) calibrateAttachmentAnchor(item, d, state.model.internalModel && state.model.internalModel.coreModel);
      state.attachmentSprites.push(item);
    }
  }

  function refreshAttachmentConfigs() {
    if (!state.model) return;
    const sid = String((state.cfg && state.cfg.outfit && state.cfg.outfit.skin) || "default");
    const skinMeta = (state.skins || []).find((s) => s && s.id === sid);
    const list = getActiveAttachmentsList(skinMeta);
    const curSig = state.attachmentSprites
      .map((it) => `${(it.cfg && it.cfg.id) || ""}|${(it.cfg && it.cfg.image) || ""}|${(it.cfg && it.cfg.ver) || ""}|${it.renderOrder ?? ""}`)
      .join(";");
    const nextSig = list
      .map((att) => `${att.id || ""}|${att.image || ""}|${att.ver || ""}|${typeof att.render_order === "number" ? att.render_order : ""}`)
      .join(";");
    if (curSig !== nextSig) {
      syncSkinAttachments(sid);
      scheduleHitRegionsUpdate(true);
      return;
    }
    for (let i = 0; i < state.attachmentSprites.length && i < list.length; i++) {
      state.attachmentSprites[i].cfg = list[i];
    }
  }

  function updateAttachments() {
    if (!state.attachmentSprites.length || !state.model || !state.model.internalModel) return;
    const im = state.model.internalModel;
    const raw = im.coreModel && im.coreModel._model;
    if (!raw || !raw.drawables || !raw.parts || !window.PIXI || !window.PIXI.Point) return;

    if (typeof state.model._recursivePostUpdateTransform === "function") {
      state.model._recursivePostUpdateTransform();
    }
    const d = raw.drawables;
    const pIds = raw.parts.ids;
    const pOp = raw.parts.opacities;
    const ppu = im.pixelsPerUnit || 3749;
    const ow = im.originalWidth || 3749;
    const oh = im.originalHeight || 7697;

    const toStage = (ux, uy) => {
      const pt = new window.PIXI.Point(ux * ppu + ow * 0.5, oh * 0.5 - uy * ppu);
      if (im.localTransform) im.localTransform.apply(pt, pt);
      state.model.transform.worldTransform.apply(pt, pt);
      return pt;
    };

    let hitRegionDirty = false;
    const setAttVisible = (item, vis) => {
      if (item.sprite) item.sprite.visible = vis;
      if (item.wasVisible !== vis) {
        item.wasVisible = vis;
        hitRegionDirty = true;
      }
    };

    for (const item of state.attachmentSprites) {
      const sp = item.sprite;
      const att = item.cfg;
      if (!sp || !sp.texture || !sp.texture.baseTexture || !sp.texture.baseTexture.valid) {
        setAttVisible(item, false);
        continue;
      }
      if (!item.calibrated && !calibrateAttachmentAnchor(item, d, im.coreModel)) {
        setAttVisible(item, false);
        continue;
      }
      const idx = item.meshIdx;
      const pi = d.parentPartIndices[idx];
      const rawMeshOp = Number(d.opacities[idx] || 0);
      const partOp = pi >= 0 && pOp ? Number(pOp[pi] || 0) : 1.0;
      let effAlpha = Math.max(0, Math.min(1, rawMeshOp * partOp));
      const minOp = typeof att.min_opacity === "number" ? att.min_opacity : 0.05;
      let visible = effAlpha >= minOp;
      if (visible && att.hide_with_part) {
        const hp = String(att.hide_with_part);
        for (let j = 0; j < pIds.length; j++) {
          if (pIds[j] === hp) {
            if (pOp[j] < 0.05) visible = false;
            else effAlpha *= Math.max(0, Math.min(1, Number(pOp[j] || 0)));
            break;
          }
        }
      }
      if (visible && Array.isArray(att.hide_when_params) && att.hide_when_params.length && im.coreModel && typeof im.coreModel.getParameterValueById === "function") {
        let maxTrig = 0;
        for (let j = 0; j < att.hide_when_params.length; j++) {
          try {
            const v = Math.abs(Number(im.coreModel.getParameterValueById(att.hide_when_params[j]) || 0));
            if (v > maxTrig) maxTrig = v;
          } catch (_) {}
        }
        const fadeOut = Math.max(0, Math.min(1, (0.14 - maxTrig) / 0.12));
        effAlpha *= fadeOut;
        if (effAlpha < 0.02) visible = false;
      }
      if (!visible) {
        sp.alpha = 0;
        setAttVisible(item, false);
        continue;
      }
      if (minOp > 0.12) {
        effAlpha = Math.max(0, Math.min(1, (effAlpha - minOp) / Math.max(0.05, 0.92 - minOp)));
      }
      sp.alpha = effAlpha;
      const vp = d.vertexPositions[idx];
      if (!vp || vp.length < 6) {
        setAttVisible(item, false);
        continue;
      }
      let minUx = Infinity, maxUx = -Infinity, minUy = Infinity, maxUy = -Infinity;
      for (let k = 0; k < vp.length; k += 2) {
        const vx = vp[k], vy = vp[k + 1];
        if (vx < minUx) minUx = vx;
        if (vx > maxUx) maxUx = vx;
        if (vy < minUy) minUy = vy;
        if (vy > maxUy) maxUy = vy;
      }
      let cxU = (minUx + maxUx) * 0.5;
      let cyU = (minUy + maxUy) * 0.5;
      if (item.secMeshIdx >= 0) {
        const svp = d.vertexPositions[item.secMeshIdx];
        if (svp && svp.length >= 6) {
          let sMinX = Infinity, sMaxX = -Infinity, sMinY = Infinity, sMaxY = -Infinity;
          for (let k = 0; k < svp.length; k += 2) {
            const vx = svp[k], vy = svp[k + 1];
            if (vx < sMinX) sMinX = vx;
            if (vx > sMaxX) sMaxX = vx;
            if (vy < sMinY) sMinY = vy;
            if (vy > sMaxY) sMaxY = vy;
          }
          const bx = typeof att.blend_x === "number" ? att.blend_x : 0.62;
          const by = typeof att.blend_y === "number" ? att.blend_y : 0.78;
          cxU = bx * cxU + (1 - bx) * ((sMinX + sMaxX) * 0.5);
          cyU = by * cyU + (1 - by) * ((sMinY + sMaxY) * 0.5);
        }
      }
      const isCloth = att.attach_mode === "cloth_drape";
      const clothSc = isCloth ? getBodyClothScale(im.coreModel) : { sx: 1.0, sy: 1.0 };
      if (typeof att.offset_wx === "number") cxU += att.offset_wx * clothSc.sx;
      if (typeof att.offset_wy === "number") cyU += att.offset_wy * clothSc.sy;
      const pL = toStage(vp[item.leftIdx], vp[item.leftIdx + 1]);
      const pR = toStage(vp[item.rightIdx], vp[item.rightIdx + 1]);
      const pC = toStage(cxU, cyU);

      const o0 = toStage(0, 0);
      const ox1 = toStage(1, 0);
      const unitPx = Math.hypot(ox1.x - o0.x, ox1.y - o0.y);
      const baseW =
        typeof att.world_width === "number" && att.world_width > 0
          ? unitPx * att.world_width * clothSc.sx
          : unitPx * (item.restWidthU || 0.278) * (isCloth ? clothSc.sx : getBodyHeadScale(im.coreModel));
      if (baseW < 4) {
        setAttVisible(item, false);
        continue;
      }
      const rawRot = Math.atan2(pR.y - pL.y, pR.x - pL.x);
      let dRot = isCloth ? rawRot - (item.restRot || 0) : rawRot;
      if (dRot > Math.PI) dRot -= Math.PI * 2;
      if (dRot < -Math.PI) dRot += Math.PI * 2;
      const rot = dRot * (typeof att.rot_factor === "number" ? att.rot_factor : 1.0);
      const widthScale = typeof att.width_scale === "number" ? att.width_scale : (isCloth ? 1.0 : 1.2);
      const heightScale = typeof att.height_scale === "number" ? att.height_scale : 1.0;
      const texW = Math.max(1, sp.texture.orig ? sp.texture.orig.width : sp.texture.width);
      const texH = Math.max(1, sp.texture.orig ? sp.texture.orig.height : sp.texture.height);
      const aspectRatio = clothSc.sx > 0.01 ? clothSc.sy / clothSc.sx : 1.0;
      const drawW = baseW * widthScale;
      const drawH = baseW * widthScale * (texH / texW) * heightScale * aspectRatio;

      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const oxPx = (typeof att.offset_x === "number" ? att.offset_x : 0) * baseW;
      const oyPx = (typeof att.offset_y === "number" ? att.offset_y : 0) * baseW;
      const posX = pC.x + oxPx * cosR - oyPx * sinR;
      const posY = pC.y + oxPx * sinR + oyPx * cosR;

      // 读取实时 Live2D 3D 姿态参数（头饰用 ParamAngleX/Y；布料挂件如霞帔/广袖用 ParamBodyAngleX/Y + HipAngleX）
      let headAngleX = 0;
      let headAngleY = 0;
      let bodyAngleX = 0;
      let bodyAngleY = 0;
      let hipAngleX = 0;
      try {
        if (im.coreModel && typeof im.coreModel.getParameterValueById === "function") {
          headAngleX = Number(im.coreModel.getParameterValueById("ParamAngleX") || 0);
          headAngleY = Number(im.coreModel.getParameterValueById("ParamAngleY") || 0);
          bodyAngleX = Number(im.coreModel.getParameterValueById("ParamBodyAngleX") || 0);
          bodyAngleY = Number(im.coreModel.getParameterValueById("ParamBodyAngleY") || 0);
          hipAngleX = Number(im.coreModel.getParameterValueById("HipAngleX") || 0);
        }
      } catch (_) {}

      const yawFactor = typeof att.yaw_factor === "number" ? att.yaw_factor : (isCloth ? 0.62 : 1.05);
      const pitchFactor = typeof att.pitch_factor === "number" ? att.pitch_factor : (isCloth ? 0.18 : 0.72);
      const curveDepth = typeof att.curve_depth === "number" ? att.curve_depth : (isCloth ? 0.26 : 0.48);
      const perspStrength = typeof att.persp_strength === "number" ? att.persp_strength : (isCloth ? 0.25 : 0.44);
      const foreheadParallax = typeof att.forehead_parallax === "number" ? att.forehead_parallax : (isCloth ? 0.0 : 0.22);
      const anchorX = typeof att.anchor_x === "number" ? att.anchor_x : 0.5;
      const anchorY = typeof att.anchor_y === "number" ? att.anchor_y : 0.5;
      const driveX = isCloth ? bodyAngleX : headAngleX + bodyAngleX * 0.22;
      const driveY = isCloth ? bodyAngleY : headAngleY;
      const yawRad = (driveX * yawFactor) * (Math.PI / 180);
      const pitchRad = (driveY * pitchFactor) * (Math.PI / 180);

      // 额面球心视差补偿（头饰专属；cloth_drape 设为 0）
      const paraX = Math.sin(yawRad) * baseW * foreheadParallax;
      const paraY = -Math.sin(pitchRad) * baseW * (foreheadParallax * 0.72);
      const finalPosX = posX + paraX * cosR - paraY * sinR;
      const finalPosY = posY + paraX * sinR + paraY * cosR;

      if (item.isPlane && sp.geometry && typeof sp.geometry.getBuffer === "function") {
        const posBuf = sp.geometry.getBuffer("aVertexPosition");
        const data = posBuf && posBuf.data;
        const sxN = item.segsX || 13;
        const syN = item.segsY || 13;
        if (data && data.length >= sxN * syN * 2) {
          const cosY = Math.cos(yawRad);
          const sinY = Math.sin(yawRad);
          const cosP = Math.cos(pitchRad);
          const sinP = Math.sin(pitchRad);
          const focal = drawW / Math.max(0.05, perspStrength);

          // 重力垂摆与微风布料物理（凤冠流苏 / 霞帔长布条 / 广袖水袖共用阻尼弹簧）
          const tasselStartV = typeof att.tassel_start_v === "number" ? att.tassel_start_v : 1.0;
          const tasselGrav = typeof att.tassel_gravity === "number" ? att.tassel_gravity : 0.72;
          const tasselTuck = typeof att.tassel_tuck === "number" ? att.tassel_tuck : 0.24;
          const hipSwayFactor = typeof att.hip_sway_factor === "number" ? att.hip_sway_factor : 0.0;
          const windAmp = typeof att.wind_amp === "number" ? att.wind_amp : 0.0;
          const windPhase = typeof att.wind_phase === "number" ? att.wind_phase : 0.0;
          const nowTs = performance.now();
          if (!item.wasVisible) {
            item.prevHeadX = driveX;
            item.prevTs = nowTs;
            item.swayAngle = 0;
            item.swayVel = 0;
          }
          const dt = Math.min(0.05, Math.max(0.001, (nowTs - (item.prevTs || nowTs)) / 1000));
          item.prevTs = nowTs;
          const dDriveX = (driveX - (item.prevHeadX || 0)) / Math.max(0.008, dt);
          item.prevHeadX = driveX;
          if (tasselStartV < 0.99) {
            const windWave = windAmp > 0 ? Math.sin(nowTs * 0.0022 + windPhase) * windAmp + (state.windGust || 0) * 0.08 * (state.windGustDir || 1) : 0;
            const targetSway =
              -rot * tasselGrav +
              hipAngleX * hipSwayFactor -
              Math.max(-0.28, Math.min(0.28, dDriveX * 0.0014)) +
              windWave;
            const kSpring = isCloth ? 28.0 : 38.0;
            const damping = isCloth ? 6.2 : 7.2;
            const acc = (targetSway - item.swayAngle) * kSpring - item.swayVel * damping;
            item.swayVel += acc * dt;
            item.swayAngle += item.swayVel * dt;
            item.swayAngle = Math.max(-0.55, Math.min(0.55, item.swayAngle));
          } else {
            item.swayAngle = 0;
            item.swayVel = 0;
          }

          let ptr = 0;
          for (let iy = 0; iy < syN; iy++) {
            const v = iy / (syN - 1);
            const lyBase = (v - anchorY) * drawH;
            const topDome = !isCloth && v < 0.45 ? 0.12 * drawW * Math.sin((1.0 - v / 0.45) * Math.PI) : 0;
            const tasselT = tasselStartV < 0.99 && v > tasselStartV
              ? Math.min(1.0, (v - tasselStartV) / Math.max(0.05, 1.0 - tasselStartV))
              : 0;
            const tasselAng = tasselT > 0 ? item.swayAngle * Math.pow(tasselT, 1.25) : 0;
            const cosT = tasselT > 0 ? Math.cos(tasselAng) : 1.0;
            const sinT = tasselT > 0 ? Math.sin(tasselAng) : 0.0;
            const pivY = (tasselStartV - anchorY) * drawH;

            for (let ix = 0; ix < sxN; ix++) {
              const u = ix / (sxN - 1);
              const nx = (u - 0.5) * 2.0; // -1..+1
              let lx = (u - anchorX) * drawW;
              let ly = lyBase;

              // 流苏部分绕垂挂起点柔顺向重力方向偏摆，且远侧流苏随转头内收贴近脸颊轮廓
              if (tasselT > 0) {
                const dyP = ly - pivY;
                lx = lx - dyP * sinT;
                ly = pivY + dyP * cosT;
                const farSide = nx * sinY < 0 ? Math.abs(sinY) * Math.abs(nx) : 0;
                if (farSide > 0) {
                  lx *= 1.0 - farSide * tasselTuck * (0.4 + 0.6 * tasselT);
                }
              }

              // 3D 圆柱贴头曲率：额头中心靠前(+z)，太阳穴与两侧流苏向后深度环抱(-z)
              const archCos = Math.cos(nx * Math.PI * 0.5);
              const z0 = curveDepth * drawW * (archCos - 0.36) + topDome;

              // 绕 Y 轴水平转头（ParamAngleX）
              const rx = lx * cosY + z0 * sinY;
              const rz = -lx * sinY + z0 * cosY;

              // 绕 X 轴点头仰头（ParamAngleY）+ 额头弧线俯仰弯曲（仰头时帽檐中间自然上弯贴合发际线）
              const ry = ly * cosP - rz * sinP - sinP * (archCos - 0.5) * drawW * 0.16;
              const rz2 = ly * sinP + rz * cosP;

              // 透视投影（近大远小）
              const persp = focal / Math.max(focal * 0.42, focal - rz2);
              data[ptr++] = rx * persp;
              data[ptr++] = ry * persp;
            }
          }
          posBuf.update();
          sp.position.set(finalPosX, finalPosY);
          sp.rotation = rot;
          sp.scale.set(1, 1);
          setAttVisible(item, true);
          continue;
        }
      }

      // 降级方案（不支持 SimplePlane 时保留 Sprite 透视压缩）
      sp.position.set(finalPosX, finalPosY);
      sp.rotation = rot;
      sp.width = drawW * Math.max(0.72, Math.cos(yawRad));
      sp.height = drawH * Math.max(0.82, Math.cos(pitchRad));
      setAttVisible(item, true);
    }
    if (hitRegionDirty) {
      scheduleHitRegionsUpdate(true);
    }
  }

  // ------------------------------------------------------------------ 自适应低占用渲染循环
  function computeEffectivePaused() {
    if (document.hidden) return { paused: true, reason: "tab_hidden" };
    if (!state.hostVisible) return { paused: true, reason: "hidden" };
    if (state.fullscreenPaused) return { paused: true, reason: "fullscreen" };
    return { paused: false, reason: "" };
  }

  function renderTick(now) {
    requestAnimationFrame(renderTick);

    const pInfo = computeEffectivePaused();
    state.paused = pInfo.paused;
    state.pauseReason = pInfo.reason;
    if (state.paused || !state.app || !state.model) {
      state.currentFps = 0;
      return;
    }

    const perf = (state.cfg && state.cfg.performance) || {};
    const activeFps = Number(perf.active_fps || 30);
    const idleFps = Number(perf.idle_fps || 15);
    const idleAfterMs = Number(perf.idle_after_sec || 5.0) * 1000;

    const isBusy =
      state.speaking ||
      state.speechAct.followThroughUntilMs > now ||
      state.thinking ||
      state.dazing ||
      state.typingActive ||
      state.music.smoothLevel > 0.025 ||
      Math.abs(state.dragPhys.x) > 0.01 ||
      state.windGust > 0.02 ||
      state.sparkleEndTs > now ||
      (state.activeEar && state.earEndTs > now) ||
      state.touchBounce > 0.02 ||
      now - state.lastActiveTs < idleAfterMs;

    // 挂机打盹彩蛋检测（深夜按昼夜生物钟更易打盹；正在一起看视频时不自动睡着）
    const winCfg = (state.cfg && state.cfg.window) || {};
    if (
      !IS_PREVIEW &&
      !state.dazing &&
      !state.speaking &&
      !state.thinking &&
      !(state.watch.active && !state.watch.paused) &&
      winCfg.enable_daze_easter_egg !== false
    ) {
      const dazeMs = Math.max(30, Number(winCfg.daze_after_sec || 300) * (state.circadian.dazeFactor || 1.0)) * 1000;
      if (now - state.lastUserInteractTs > dazeMs) {
        startDaze(false);
      }
    }
    const targetFps = isBusy ? activeFps : idleFps;
    const minInterval = 1000 / Math.max(5, targetFps);

    const dtMs = now - state.lastFrameTs;
    if (dtMs < minInterval - 1.0) return;
    state.lastFrameTs = now;

    try {
      const clampedMs = Math.min(100, Math.max(8, dtMs));
      // 先采样本帧声波五元音与重音能量，确保阶段 1（下巴/说话肢体）与阶段 2（嘴形）零帧延迟同步
      updateLipSync(clampedMs / 1000);
      const fc = state.model.internalModel && state.model.internalModel.focusController;
      if (fc && typeof fc.focus === "function") {
        if (!state.dazing && (winCfg.enable_mouse_track !== false || state.typingActive || state.thinking || state.speechAct.active || state.speechAct.followThroughUntilMs > now || isVideoFocusActive())) {
          fc.focus(state.gazeX, state.gazeY);
        } else {
          fc.focus(0, 0);
        }
      }
      state.model.update(clampedMs);
      updateAttachments();
      state.app.renderer.render(state.app.stage);

      // 体型/裙长/尾巴平滑插值落位后自动重算精准穿透命中框
      if (hasWebViewHost && state.cfg) {
        const of = state.cfg.outfit || {};
        const targetC2 = of.body_type === "type2" ? 1.0 : of.body_type === "type1" ? 0.4 : 0.0;
        const curC2 = "Clothes2" in state.paramCurrent ? state.paramCurrent.Clothes2 : 0.0;
        if (Math.abs(curC2 - targetC2) < 0.005) {
          const wCfg = state.cfg.window || {};
          const sig = `${of.body_type || "default"}|${!!of.skirt_short}|${!!of.tail_hidden}|${wCfg.framing || "upper"}|${wCfg.scale || 1}|${state.texAlphaReady ? 1 : 0}`;
          if (sig !== state.lastHitMorphSig) {
            state.lastHitMorphSig = sig;
            scheduleHitRegionsUpdate(true);
          }
        }
      }
    } catch (_) {}

    state.fpsSamples += 1;
    if (now - state.fpsWindowTs >= 1000) {
      state.currentFps = Math.round((state.fpsSamples * 1000) / (now - state.fpsWindowTs));
      state.fpsSamples = 0;
      state.fpsWindowTs = now;
      updatePreviewHud();
    }
  }

  function updatePreviewHud() {
    if (!IS_PREVIEW) return;
    if (previewFpsEl) {
      previewFpsEl.textContent = state.paused ? "已休眠" : `${state.currentFps} FPS`;
    }
    if (previewExpEl) {
      const tags = Array.from(state.activeExpressions);
      if (state.activeMicro) tags.push(state.activeMicro);
      if (state.activeEar) tags.push(state.activeEar);
      if (state.dazing) tags.unshift("打盹中");
      if (state.thinking) tags.unshift(state.thinkingExp || "加载");
      previewExpEl.textContent = tags.length ? tags.join(" + ") : "待机";
    }
    syncCtxMenuHighlights();
  }

  // ------------------------------------------------------------------ 宿主选项同步 & UI 状态
  function syncUiFromConfig() {
    if (!state.cfg) return;
    const audioCfg = state.cfg.audio || {};
    const winCfg = state.cfg.window || {};
    const perfCfg = state.cfg.performance || {};
    const compCfg = state.cfg.companion || {};
    const muted = audioCfg.play_desktop_audio === false;

    if (qbMute) {
      qbMute.textContent = muted ? "🔇" : "🔊";
      qbMute.classList.toggle("muted", muted);
    }
    if (ctxMute) {
      ctxMute.textContent = muted ? "🔊 开启桌面播音" : "🔇 关闭桌面播音";
    }
    if (ctxLock) {
      ctxLock.textContent = winCfg.click_through_lock
        ? "🔓 取消穿透锁定"
        : "🛡 穿透锁定（防误触）";
    }
    if (ctxHydrate) {
      ctxHydrate.textContent = compCfg.enable_hydrate_reminder
        ? "💧 关闭喝水久坐提醒"
        : `💧 开启喝水提醒 (${compCfg.hydrate_interval_min || 60}m)`;
    }
    if (ctxPomo && !state.pomoEndTs) {
      ctxPomo.textContent = `🍅 开启 ${compCfg.pomodoro_minutes || 25} 分钟番茄钟`;
    }
    if (!compCfg.enable_app_sense) {
      state.tempWorkGlasses = false;
    } else if (state.lastFgProc) {
      handleForegroundApp(state.lastFgProc);
    }
    const vol = typeof audioCfg.volume === "number" ? audioCfg.volume : 0.85;
    if (state.currentAudioEl) {
      state.currentAudioEl.volume = Math.max(0, Math.min(1, vol));
      state.currentAudioEl.muted = muted;
    }
    if (state.droppedAudioEl) {
      state.droppedAudioEl.volume = Math.max(0.05, Math.min(1, vol));
      state.droppedAudioEl.muted = muted;
    }

    // 热同步物理降步频（physics_step_div）与渲染分辨率上限（max_dpr）
    const phy = state.model && state.model.internalModel && state.model.internalModel.physics;
    if (phy && phy._physicsRig) {
      const stepDiv = Math.max(1, Math.min(4, Number(perfCfg.physics_step_div || 1)));
      const baseFps = state.basePhysicsFps || phy._physicsRig.fps || 60;
      phy._physicsRig.fps = Math.max(15, Math.round(baseFps / stepDiv));
    }
    if (state.app && state.app.renderer) {
      const targetRes = Math.min(window.devicePixelRatio || 1, Number(perfCfg.max_dpr || 1.5));
      if (Math.abs((state.app.renderer.resolution || 1) - targetRes) > 0.01) {
        state.app.renderer.resolution = targetRes;
        if (typeof state.app.resize === "function") {
          state.app.resize();
        } else if (typeof state.app.renderer.resize === "function") {
          state.app.renderer.resize(window.innerWidth || 360, window.innerHeight || 500);
        }
        layoutModel();
      }
    }

    updateCircadianAndAtmosphere();
    syncCtxMenuHighlights();

    postHost({
      type: "sync_host_options",
      topmost: winCfg.topmost !== false,
      click_through_lock: !!winCfg.click_through_lock,
      fullscreen_pause: perfCfg.fullscreen_pause !== false,
      music_rhythm: audioCfg.enable_music_rhythm !== false,
      muted,
      opacity: typeof winCfg.opacity === "number" ? winCfg.opacity : 1.0,
      width: winCfg.width || 360,
      height: winCfg.height || 500,
    });
  }

  // ------------------------------------------------------------------ WebSocket 通信
  function sendWs(obj) {
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify(obj));
    }
  }

  function connectWs() {
    if (state.wsRetryTimer) {
      clearTimeout(state.wsRetryTimer);
      state.wsRetryTimer = null;
    }
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${window.location.host}/ws?role=${MODE}`;
    const ws = new WebSocket(url);
    state.ws = ws;

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch (_) {
        return;
      }
      if (!msg || !msg.type) return;

      switch (msg.type) {
        case "init":
          state.cfg = msg.config || state.cfg;
          if (Array.isArray(msg.skins) && msg.skins.length) state.skins = msg.skins;
          if (msg.watch) applyWatchState(msg.watch);
          syncUiFromConfig();
          loadLive2DModel(false);
          break;
        case "state_sync": {
          const prevIdle = state.cfg && state.cfg.window ? state.cfg.window.enable_idle_motion !== false : true;
          const prevBody = state.cfg && state.cfg.outfit ? state.cfg.outfit.body_type || "default" : "default";
          state.cfg = msg.config || state.cfg;
          if (Array.isArray(msg.skins) && msg.skins.length) state.skins = msg.skins;
          syncUiFromConfig();
          markActive();
          if (msg.reload_model) {
            loadLive2DModel(true);
          } else {
            layoutModel();
            refreshAttachmentConfigs();
            const nextBody = state.cfg && state.cfg.outfit ? state.cfg.outfit.body_type || "default" : "default";
            if (prevBody !== nextBody) {
              setTimeout(() => scheduleHitRegionsUpdate(true), 650);
            }
            const nextIdle = state.cfg && state.cfg.window ? state.cfg.window.enable_idle_motion !== false : true;
            if (state.model && prevIdle !== nextIdle) {
              if (nextIdle) {
                playMotionGroup("Idle");
              } else if (state.model.internalModel && state.model.internalModel.motionManager) {
                try {
                  state.model.internalModel.motionManager.stopAllMotions();
                } catch (_) {}
              }
            }
          }
          break;
        }
        case "thinking":
          setThinking(!!msg.active, msg.expression || "加载", msg.ear || "");
          break;
        case "speak_segment":
          enqueueSegment(msg.segment);
          break;
        case "expression_cmd":
          toggleExpression(msg.name, msg.mode || "toggle");
          break;
        case "micro_cmd":
          toggleMicro(msg.id, msg.mode || "toggle");
          break;
        case "ear_cmd":
          triggerEar(msg.id, 6.0);
          break;
        case "sparkle_cmd":
          triggerSparkle(Number(msg.duration || 3.2));
          break;
        case "wind_gust_cmd":
          triggerWindGust(false);
          break;
        case "pull_ahoge_cmd":
          triggerPullAhoge(false);
          break;
        case "daze_cmd":
          if (msg.enable === false || (msg.enable == null && state.dazing)) stopDaze(false);
          else startDaze(true);
          break;
        case "pomodoro_cmd":
          togglePomodoro(msg.mode || "toggle", msg.minutes);
          break;
        case "watch_state":
          if (msg.watch) applyWatchState(msg.watch);
          break;
        case "watch_react": {
          const hasBigReact = !!(msg.sparkle || (Array.isArray(msg.expressions) && msg.expressions.length));
          if (Array.isArray(msg.expressions) && msg.expressions.length) {
            applyTemporaryExpressions(msg.expressions, 3.6);
          }
          if (msg.micro) applyMicro(msg.micro, 3.4);
          if (msg.ear) triggerEar(msg.ear, 2.0);
          if (msg.sparkle) triggerSparkle(2.6);
          if (hasBigReact) {
            state.touchBounce = Math.max(state.touchBounce, 0.16);
          }
          markActive(false);
          break;
        }
        case "clear_expressions":
          clearExpressions();
          break;
        case "gesture_cmd":
          triggerGesture(msg.id, msg.enabled, 0);
          break;
        case "motion_cmd":
          if (msg.group === "extra_脱捕") startDaze(true);
          else playMotionGroup(msg.group);
          break;
        case "window_cmd":
          if (msg.config) state.cfg = msg.config;
          if (msg.cmd === "reset_pos") {
            postHost({ type: "reset_pos" });
            layoutModel();
          }
          break;
      }
    };

    ws.onclose = () => {
      state.wsRetryTimer = setTimeout(connectWs, 2500);
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch (_) {}
    };
  }

  // 每 2 秒回报运行指标（休眠状态无变化时跳过重复心跳）
  setInterval(() => {
    reportStatusNow(false);
  }, 2000);

  // 页面/预览关闭时彻底释放 WebGL、Web Audio 与 WebSocket 资源
  window.addEventListener("beforeunload", () => {
    try {
      stopCurrentAudio();
      stopDroppedAudio();
      if (state.pomoTimer) clearInterval(state.pomoTimer);
      if (state.audioCtx && state.audioCtx.state !== "closed") {
        state.audioCtx.close().catch(() => {});
      }
      if (state.wsRetryTimer) clearTimeout(state.wsRetryTimer);
      if (state.ws) {
        state.ws.onclose = null;
        state.ws.close();
      }
      clearSkinAttachments();
      if (state.model) {
        state.model.destroy({ children: true, texture: true, baseTexture: true });
        state.model = null;
      }
      if (state.app) {
        state.app.destroy(false, { children: true, texture: true, baseTexture: true });
        state.app = null;
      }
    } catch (_) {}
  });

  // ------------------------------------------------------------------ WebView2 Host 消息接收
  if (hasWebViewHost) {
    window.chrome.webview.addEventListener("message", (ev) => {
      let msg = ev.data;
      if (typeof msg === "string") {
        try {
          msg = JSON.parse(msg);
        } catch (_) {
          return;
        }
      }
      if (!msg || !msg.type) return;

      if (msg.type === "global_cursor") {
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        const cssX = msg.x / dpr;
        const cssY = msg.y / dpr;
        const w = window.innerWidth || 360;
        const h = window.innerHeight || 500;
        const nx = Math.max(-1, Math.min(1, (cssX - w * 0.5) / (w * 0.9)));
        const ny = Math.max(-1, Math.min(1, -(cssY - h * 0.35) / (h * 0.9)));
        state.gazeTargetX = nx;
        state.gazeTargetY = ny;
        state.lastMouseMoveTs = performance.now();
        if (msg.inside) {
          const overChar = !!detectBodyZone(cssX, cssY);
          state.cursorOverPet = overChar;
          if (overChar) {
            markActive(true);
            handlePettingMove(cssX, cssY);
          }
          if (!IS_PREVIEW && quickBar) {
            const nearBar = !quickBar.hidden && cssX >= w - 58 && cssY >= h - 220;
            if ((overChar || nearBar) && quickBar.hidden && cssX > w * 0.1 && cssX < w * 0.98 && cssY > h * 0.08) {
              quickBar.hidden = false;
              scheduleHitRegionsUpdate(true);
            } else if (!overChar && !nearBar && !quickBar.hidden && !state.ctxOpen) {
              quickBar.hidden = true;
              scheduleHitRegionsUpdate(true);
            }
          }
        } else {
          state.cursorOverPet = false;
          if (!IS_PREVIEW && quickBar && !quickBar.hidden && !state.ctxOpen) {
            quickBar.hidden = true;
            scheduleHitRegionsUpdate(true);
          }
        }
      } else if (msg.type === "drag_motion") {
        onDragVelocity(Number(msg.vx || 0), Number(msg.vy || 0));
      } else if (msg.type === "drag_end") {
        markActive(true);
      } else if (msg.type === "music_beat") {
        if (!state.droppedAudioEl || state.droppedAudioEl.paused) {
          onMusicBeat(msg.level, msg.beat);
        }
      } else if (msg.type === "fg_app") {
        handleForegroundApp(String(msg.proc || ""));
      } else if (msg.type === "system_status") {
        handleSystemStatus(msg);
      } else if (msg.type === "fullscreen_state") {
        state.fullscreenPaused = !!msg.fullscreen;
        if (!state.fullscreenPaused) markActive();
      } else if (msg.type === "host_visibility") {
        state.hostVisible = !!msg.visible;
        if (state.hostVisible) markActive();
      } else if (msg.type === "host_rect") {
        if (state.cfg && state.cfg.window) {
          if (typeof msg.x === "number") state.cfg.window.x = msg.x;
          if (typeof msg.y === "number") state.cfg.window.y = msg.y;
          if (typeof msg.width === "number") state.cfg.window.width = msg.width;
          if (typeof msg.height === "number") state.cfg.window.height = msg.height;
        }
        sendWs({
          type: "window_rect",
          x: msg.x,
          y: msg.y,
          width: msg.width,
          height: msg.height,
        });
      } else if (msg.type === "host_click_through") {
        sendWs({ type: "toggle_click_through", click_through_lock: !!msg.locked });
      } else if (msg.type === "host_mute") {
        sendWs({ type: "toggle_mute", play_desktop_audio: !msg.muted });
      } else if (msg.type === "host_quit") {
        sendWs({ type: "host_quit" });
      }
    });
  }

  // ------------------------------------------------------------------ 实时网格级 8 部位精准命中（不受体型/取景/缩放/歪头前倾偏移影响）
  const PART_ZONE_MAP = {
    // 兽耳（再按实时脸部中心 X 区分左右耳）
    Part156: "ear_auto", Part157: "ear_auto", Part158: "ear_auto", Part159: "ear_auto", Part160: "ear_auto",
    // 眼睛
    Part11: "eyes", Part35: "eyes", Part36: "eyes", Part37: "eyes",
    Part40: "eyes", Part43: "eyes", Part48: "eyes", Part49: "eyes", Part69: "eyes",
    Part115: "eyes", Part142: "eyes",
    // 脸颊 / 嘴 / 鼻
    Part9: "face", Part10: "face", Part12: "face", Part13: "face", Part14: "face",
    Part15: "face", Part16: "face", Part39: "face", Part46: "face", Part149: "face",
    Part151: "face", Part152: "face", Part153: "face", Part154: "face",
    // 头顶 / 前发 / 呆毛 / 头饰 / 眉毛（排除全脸阴影层 Part99 避免遮挡眼睛与脸颊）
    Part: "head", Part2: "head", Part3: "head", Part4: "head", Part5: "head",
    Part6: "head", Part7: "head", Part34: "head", Part38: "head", Part41: "head",
    Part155: "head", Part161: "head",
    // 后长发（仅上部算摸头，下部退让给身体/尾巴）
    Part32: "back_hair", Part33: "back_hair", Part148: "back_hair", Part162: "back_hair", Part163: "back_hair",
    // 领子 / 胸衣 / 胸 / 脖子 / 上身
    Part82: "chest", Part83: "chest", Part84: "chest", Part85: "chest",
    Part86: "chest", Part87: "chest", Part88: "chest", Part93: "chest",
    Part96: "chest", Part113: "chest", Part117: "chest",
    // 手臂 / 袖子 / 手 / 3 组手势道具
    Part44: "hand", Part50: "hand", Part51: "hand", Part52: "hand", Part53: "hand",
    Part54: "hand", Part55: "hand", Part56: "hand", Part68: "hand", Part94: "hand",
    Part127: "hand", Part128: "hand", Part129: "hand", Part130: "hand", Part131: "hand",
    // 腰身 / 胸腹马甲 / 钢笔（与裙摆分开，避免点腰腹/马甲误触发“别拽裙子”）
    Part89: "body", Part90: "body", Part91: "body", Part92: "body", Part95: "body",
    // 短裙 / 长裙 / 身后蝴蝶结
    Part97: "skirt", Part98: "skirt", Part100: "skirt", Part101: "skirt", Part102: "skirt",
    Part103: "skirt", Part104: "skirt", Part106: "skirt", Part107: "skirt", Part108: "skirt",
    Part110: "skirt", Part112: "skirt", Part125: "skirt", Part126: "skirt", Part135: "skirt",
    // 腿与双脚
    Part18: "feet", Part30: "feet", Part114: "feet",
    // 鲸鱼尾巴
    Part136: "tail",
    ArtMesh668_Skinning: "tail", ArtMesh669_Skinning: "tail", ArtMesh670_Skinning: "tail",
    ArtMesh675_Skinning: "tail", ArtMesh678_Skinning: "tail",
  };

  function pointInTriBary(px, py, ax, ay, bx, by, cx, cy) {
    const v0x = cx - ax, v0y = cy - ay;
    const v1x = bx - ax, v1y = by - ay;
    const v2x = px - ax, v2y = py - ay;
    const dot00 = v0x * v0x + v0y * v0y;
    const dot01 = v0x * v1x + v0y * v1y;
    const dot02 = v0x * v2x + v0y * v2y;
    const dot11 = v1x * v1x + v1y * v1y;
    const dot12 = v1x * v2x + v1y * v2y;
    const denom = dot00 * dot11 - dot01 * dot01;
    if (Math.abs(denom) < 1e-12) return null;
    const inv = 1 / denom;
    const u = (dot11 * dot02 - dot01 * dot12) * inv;
    const v = (dot00 * dot12 - dot01 * dot02) * inv;
    const w = 1 - u - v;
    if (u >= -1e-4 && v >= -1e-4 && w >= -1e-4) {
      return [w, v, u];
    }
    return null;
  }

  function detectBodyZone(clientX, clientY) {
    if (!state.model || !state.model.internalModel) return "";
    ensureTextureAlphaMasks();
    const im = state.model.internalModel;
    const ow = im.originalWidth || 3749;
    const oh = im.originalHeight || 7697;
    const ppu = im.pixelsPerUnit || 3749;

    // 1) 把 CSS 指针坐标严格映射到 Pixi stage 坐标系，再用官方 toModelPosition 反算精确模型坐标
    //    无论画质(max_tex/max_dpr)、窗口尺寸、缩放比例还是 3 种体型都 100% 对齐
    const rect = canvas.getBoundingClientRect();
    const { sw, sh } = getStageDims();
    const stageX = rect.width > 0 ? ((clientX - rect.left) * sw) / rect.width : clientX;
    const stageY = rect.height > 0 ? ((clientY - rect.top) * sh) / rect.height : clientY;

    let mx, my;
    try {
      const pt = new window.PIXI.Point(stageX, stageY);
      const mp = state.model.toModelPosition(pt);
      mx = mp.x;
      my = mp.y;
    } catch (_) {
      const scaleX = Math.max(0.001, state.model.scale.x || 1);
      const scaleY = Math.max(0.001, state.model.scale.y || 1);
      const anchorX = state.model.anchor ? state.model.anchor.x : 0.5;
      const anchorY = state.model.anchor ? state.model.anchor.y : 0.5;
      mx = ((stageX - state.model.position.x) / (scaleX * ow) + anchorX) * ow;
      my = ((stageY - state.model.position.y) / (scaleY * oh) + anchorY) * oh;
    }

    // 2) 实时网格级 + 贴图 Alpha 像素级命中：跳过透明空气与皮肤擦除区域，三体型自适应比例
    const raw = im.coreModel && im.coreModel._model;
    if (raw && raw.drawables && raw.parts) {
      const d = raw.drawables;
      const pIds = raw.parts.ids;
      const pOp = raw.parts.opacities;
      const dFlags = d.dynamicFlags;
      const hasVisUtil = !!(window.Live2DCubismCore && window.Live2DCubismCore.Utils && window.Live2DCubismCore.Utils.hasIsVisibleBit);
      const ux = (mx - ow * 0.5) / ppu;
      const uy = (oh * 0.5 - my) / ppu;

      // 实时定位脸部中心/宽度/下巴（Part15/Part39）与眼部上下沿（Part35/Part43），全自动适配默认/体型1/体型2
      let faceCx = 0.0;
      let faceMinX = Infinity, faceMaxX = -Infinity;
      let faceMinY = Infinity;
      let eyeMinY = Infinity, eyeMaxY = -Infinity;
      let faceSumX = 0, faceCnt = 0;
      for (let i = 0; i < d.count; i++) {
        if (d.opacities[i] < 0.08) continue;
        if (dFlags && hasVisUtil && !window.Live2DCubismCore.Utils.hasIsVisibleBit(dFlags[i])) continue;
        const pi = d.parentPartIndices[i];
        if (pi < 0) continue;
        const pid = pIds[pi];
        const vp = d.vertexPositions[i];
        if (!vp || vp.length < 4) continue;
        if (pid === "Part15" || pid === "Part39") {
          for (let k = 0; k < vp.length; k += 2) {
            const vx = vp[k], vy = vp[k + 1];
            faceSumX += vx;
            if (vx < faceMinX) faceMinX = vx;
            if (vx > faceMaxX) faceMaxX = vx;
            if (vy < faceMinY) faceMinY = vy;
            faceCnt++;
          }
        } else if (pid === "Part35" || pid === "Part43") {
          for (let k = 1; k < vp.length; k += 2) {
            if (vp[k] < eyeMinY) eyeMinY = vp[k];
            if (vp[k] > eyeMaxY) eyeMaxY = vp[k];
          }
        }
      }
      if (faceCnt > 0) faceCx = faceSumX / faceCnt;
      const faceHalfW = faceMaxX > faceMinX ? (faceMaxX - faceMinX) * 0.5 : 0.1;
      const eyeMargin = eyeMaxY > eyeMinY ? Math.max(0.004, (eyeMaxY - eyeMinY) * 0.16) : 0.008;

      // 容差按固定屏幕像素（6 CSS px）换算回模型单位，保证任意缩放/体型下手感一致
      const modelScale = Math.max(0.01, Math.abs(state.model.scale.x || 0.1));
      const screenPxToModelU = 1 / (modelScale * ppu);
      const maxNearDist = Math.min(0.024, 6.0 * screenPxToModelU);

      let bestOrder = -Infinity;
      let bestZone = "";
      let nearDist = maxNearDist;
      let nearZone = "";

      for (let i = 0; i < d.count; i++) {
        if (d.opacities[i] < 0.08) continue;
        if (dFlags && hasVisUtil && !window.Live2DCubismCore.Utils.hasIsVisibleBit(dFlags[i])) continue;
        const pi = d.parentPartIndices[i];
        if (pi < 0) continue;
        if (pOp && pOp[pi] < 0.08) continue;
        const pid = pIds[pi];
        const zone = PART_ZONE_MAP[pid];
        if (!zone) continue;

        const vp = d.vertexPositions[i];
        const idx = d.indices[i];
        if (!vp || !idx || vp.length < 6 || idx.length < 3) continue;

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let k = 0; k < vp.length; k += 2) {
          const vx = vp[k], vy = vp[k + 1];
          if (vx < minX) minX = vx;
          if (vx > maxX) maxX = vx;
          if (vy < minY) minY = vy;
          if (vy > maxY) maxY = vy;
        }

        if (ux < minX - nearDist || ux > maxX + nearDist || uy < minY - nearDist || uy > maxY + nearDist) {
          continue;
        }

        // 精确三角形命中 + 贴图 Alpha 像素采样（跳过透明空气和皮肤擦除区域）
        const vuv = d.vertexUvs && d.vertexUvs[i];
        const ti = d.textureIndices ? d.textureIndices[i] : -1;
        const useAlpha = ti >= 0 && !!state.texAlphaMasks[ti] && !!vuv;
        let hit = false;
        if (ux >= minX && ux <= maxX && uy >= minY && uy <= maxY) {
          for (let t = 0; t < idx.length; t += 3) {
            const i0 = idx[t] * 2, i1 = idx[t + 1] * 2, i2 = idx[t + 2] * 2;
            const bary = pointInTriBary(ux, uy, vp[i0], vp[i0 + 1], vp[i1], vp[i1 + 1], vp[i2], vp[i2 + 1]);
            if (!bary) continue;
            if (useAlpha) {
              const uvX = bary[0] * vuv[i0] + bary[1] * vuv[i1] + bary[2] * vuv[i2];
              const uvY = bary[0] * vuv[i0 + 1] + bary[1] * vuv[i1 + 1] + bary[2] * vuv[i2 + 1];
              if (sampleTexAlpha(ti, uvX, uvY) < 24) continue;
            }
            hit = true;
            break;
          }
        }

        const resolvedZone =
          zone === "ear_auto"
            ? (ux < faceCx ? "ear_left" : "ear_right")
            : zone === "face"
              ? (eyeMaxY > -Infinity && uy > eyeMaxY + eyeMargin ? "head" : "face")
              : zone === "back_hair"
                ? (faceMinY < Infinity && uy >= faceMinY ? "head" : "")
                : zone;
        if (!resolvedZone) continue;

        if (hit) {
          const order = d.renderOrders ? d.renderOrders[i] : i;
          // 外露兽耳高优先；藏在刘海后的耳根降低权重，让前方刘海优先判为 head
          const isOuterEar = (resolvedZone === "ear_left" || resolvedZone === "ear_right") && Math.abs(ux - faceCx) > faceHalfW * 0.78;
          const bonus = isOuterEar
            ? 950
            : resolvedZone === "ear_left" || resolvedZone === "ear_right"
              ? 150
              : resolvedZone === "eyes"
                ? 850
                : resolvedZone === "face"
                  ? 650
                  : resolvedZone === "hand"
                    ? 180
                    : resolvedZone === "chest"
                      ? 120
                      : 0;
          if (order + bonus > bestOrder) {
            bestOrder = order + bonus;
            bestZone = resolvedZone;
          }
        } else if (!bestZone && (resolvedZone === "ear_left" || resolvedZone === "ear_right" || resolvedZone === "hand" || resolvedZone === "feet")) {
          // 仅对细窄四肢/耳尖启用 6px 边缘容差，绝不让头发/裙摆的透明空气误触发
          const dx = ux < minX ? minX - ux : ux > maxX ? ux - maxX : 0;
          const dy = uy < minY ? minY - uy : uy > maxY ? uy - maxY : 0;
          const dist = Math.hypot(dx, dy);
          if (dist < nearDist) {
            nearDist = dist;
            nearZone = resolvedZone;
          }
        }
      }
      if (bestZone) return bestZone;

      // 检测是否点中了可见的 3D 头部挂件（如凤冠/圣诞帽，排除衣饰布条类挂件以免误触发摸头）
      const hitPt = window.PIXI && window.PIXI.Point ? new window.PIXI.Point(stageX, stageY) : null;
      for (const att of state.attachmentSprites) {
        const sp = att && att.sprite;
        if (!sp || !sp.visible) continue;
        if (att.cfg && att.cfg.attach_mode === "cloth_drape") continue;
        try {
          if (hitPt && typeof sp.containsPoint === "function") {
            if (sp.containsPoint(hitPt)) return "head";
          } else {
            const b = sp.getBounds();
            if (stageX >= b.x && stageX <= b.x + b.width && stageY >= b.y && stageY <= b.y + b.height) {
              return "head";
            }
          }
        } catch (_) {}
      }
      if (nearZone) return nearZone;
      return "";
    }

    // 兜底：若极少数第三方模型无 _model.drawables，按精确 toModelPosition 归一化坐标回退
    const normX = mx / ow;
    const normY = my / oh;
    if (normY < 0.19) return "head";
    if (normY < 0.27 && normX > 0.35 && normX < 0.65) return "face";
    if (normY < 0.38) return "chest";
    if (normY >= 0.68) return "feet";
    return "skirt";
  }

  function handlePettingMove(cssX, cssY) {
    const winCfg = (state.cfg && state.cfg.window) || {};
    if (winCfg.enable_touch_reactions === false || winCfg.enable_petting === false) return;
    if (ptrDown || state.ctxOpen || state.chatOpen) return;

    const now = performance.now();
    const tr = state.petTracker;
    if (now < tr.cooldownUntil) return;

    const zone = detectBodyZone(cssX, cssY);
    if (zone !== "head" && zone !== "ear_left" && zone !== "ear_right") {
      tr.flips = 0;
      tr.zone = "";
      return;
    }

    if (tr.zone !== zone || now - tr.startTs > 1050) {
      tr.zone = zone;
      tr.lastX = cssX;
      tr.lastDir = 0;
      tr.flips = 0;
      tr.startTs = now;
      return;
    }

    const dx = cssX - tr.lastX;
    if (Math.abs(dx) >= 11) {
      const dir = dx > 0 ? 1 : -1;
      if (tr.lastDir !== 0 && dir !== tr.lastDir) {
        tr.flips += 1;
      }
      tr.lastDir = dir;
      tr.lastX = cssX;
      if (tr.flips >= 3) {
        tr.flips = 0;
        tr.cooldownUntil = now + 4200;
        state.touchBounce = 0.7;
        markActive(true);
        sendWs({ type: "touch", zone, kind: "rub" });
      }
    }
  }

  // ------------------------------------------------------------------ 指针 / 拖拽 / 缩放 / 8 部位互动 / 右键菜单
  let ptrDown = null;
  let dragged = false;

  canvas.addEventListener("pointerdown", (e) => {
    hideCtxMenu();
    if (e.button === 2) return;
    markActive();
    ptrDown = { x: e.clientX, y: e.clientY, t: performance.now() };
    dragged = false;
    if (IS_PREVIEW && state.cfg && state.cfg.window) {
      state.previewDrag = true;
      state.previewDragStart = {
        x: e.clientX,
        y: e.clientY,
        ox: Number(state.cfg.window.offset_x || 0),
        oy: Number(state.cfg.window.offset_y || 0),
      };
    }
  });

  window.addEventListener("pointermove", (e) => {
    const w = window.innerWidth || 360;
    const h = window.innerHeight || 500;
    if (!hasWebViewHost) {
      state.gazeTargetX = Math.max(-1, Math.min(1, (e.clientX - w * 0.5) / (w * 0.65)));
      state.gazeTargetY = Math.max(-1, Math.min(1, -(e.clientY - h * 0.35) / (h * 0.65)));
      state.lastMouseMoveTs = performance.now();
      handlePettingMove(e.clientX, e.clientY);
    }
    markActive();

    if (!IS_PREVIEW && quickBar) {
      const showQb = e.clientX > w * 0.1 && e.clientX < w * 0.98 && e.clientY > h * 0.08;
      if (quickBar.hidden === showQb) {
        quickBar.hidden = !showQb;
        scheduleHitRegionsUpdate(true);
      }
    }

    if (ptrDown && !dragged) {
      const dist = Math.hypot(e.clientX - ptrDown.x, e.clientY - ptrDown.y);
      if (dist > 6) {
        dragged = true;
        if (!IS_PREVIEW && hasWebViewHost) {
          ptrDown = null;
          postHost({ type: "start_drag" });
          return;
        }
      }
    }

    if (IS_PREVIEW && state.previewDrag && state.cfg && state.cfg.window) {
      state.cfg.window.offset_x = state.previewDragStart.ox + (e.clientX - state.previewDragStart.x);
      state.cfg.window.offset_y = state.previewDragStart.oy + (e.clientY - state.previewDragStart.y);
      layoutModel();
    }
  });

  window.addEventListener("pointerup", (e) => {
    state.previewDrag = false;
    if (!ptrDown) return;
    const wasDrag = dragged;
    ptrDown = null;
    dragged = false;
    if (wasDrag || e.button !== 0) return;

    // 单击角色触发精细 8 部位互动（含 4 秒内连戳 3 次升级反应）
    const winCfg = (state.cfg && state.cfg.window) || {};
    if (winCfg.enable_touch_reactions === false) return;
    const zone = detectBodyZone(e.clientX, e.clientY);
    if (!zone) return;
    const now = performance.now();
    const ct = state.comboTracker;
    if (ct.zone === zone && now - ct.lastTs <= 4000) {
      ct.count += 1;
    } else {
      ct.zone = zone;
      ct.count = 1;
    }
    ct.lastTs = now;

    let kind = "tap";
    if (ct.count >= 3) {
      kind = "combo";
      ct.count = 0;
    }
    state.touchBounce = kind === "combo" ? 1.25 : 0.9;
    markActive(true);
    sendWs({ type: "touch", zone, kind });
  });

  canvas.addEventListener("dblclick", () => {
    if (!IS_PREVIEW) toggleChatBox(true);
  });

  let scaleSaveTimer = null;
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (!state.cfg || !state.cfg.window) return;
      const delta = e.deltaY > 0 ? -0.06 : 0.06;
      const next = Math.max(0.45, Math.min(2.4, Number(state.cfg.window.scale || 1.0) + delta));
      state.cfg.window.scale = Math.round(next * 100) / 100;
      layoutModel();
      markActive();
      if (!IS_PREVIEW) {
        if (scaleSaveTimer) clearTimeout(scaleSaveTimer);
        scaleSaveTimer = setTimeout(() => {
          sendWs({ type: "set_scale", scale: state.cfg.window.scale });
        }, 450);
      }
    },
    { passive: false }
  );

  // ------------------------------------------------------------------ 桌面陪伴模块（硬件/前台感知、番茄钟、喝水/整点/深夜、拖放投喂）
  const CODING_PROCS = new Set([
    "code", "cursor", "windsurf", "trae", "pycharm64", "idea64", "webstorm64",
    "devenv", "notepad++", "sublime_text",
  ]);
  const VIDEO_PROCS = new Set([
    "bilibili", "potplayermini64", "potplayermini", "mpv", "vlc",
    "mpc-hc64", "mpc-be64", "iqiyi", "qyclient", "qqlive", "qqvideo",
    "youku", "youkumedia", "danmaku", "douyu", "huya", "kodi",
  ]);

  function handleForegroundApp(proc) {
    if (proc) state.lastFgProc = String(proc);
    const pLow = String(proc || state.lastFgProc || "").toLowerCase();
    state.isVideoPlayerFg = VIDEO_PROCS.has(pLow);
    const compCfg = (state.cfg && state.cfg.companion) || {};
    if (!compCfg.enable_app_sense) {
      state.tempWorkGlasses = false;
      return;
    }
    const next = CODING_PROCS.has(pLow);
    if (next !== state.tempWorkGlasses) {
      state.tempWorkGlasses = next;
      markActive(false);
    }
  }

  function handleSystemStatus(msg) {
    if (IS_PREVIEW || state.paused) return;
    const compCfg = (state.cfg && state.cfg.companion) || {};
    if (compCfg.enable_system_monitor === false) return;
    const now = Date.now();

    const hasBatt = !!msg.has_battery;
    const charging = !!msg.charging;
    const batt = Number(msg.battery_pct ?? 100);
    if (charging) {
      state.lowBattCooldownUntil = 0;
    } else if (hasBatt && batt <= 20 && now >= state.lowBattCooldownUntil && !state.speaking) {
      state.lowBattCooldownUntil = now + 25 * 60 * 1000;
      applyTemporaryExpressions(["加载"], 6.5);
      applyMicro("sad", 6.0);
      triggerEar("droop", 5.5);
      showBubble(`主人，笔记本电量只剩 ${batt}% 啦！快插上充电器，不然我也要跟着关机打盹了哦~`, {
        meta: "电量提醒",
        holdSec: 7.5,
      });
    }

    const cpu = Number(msg.cpu_pct || 0);
    const ram = Number(msg.ram_pct || 0);
    if (cpu >= 88 || ram >= 90) {
      state.highLoadStreak += 1;
      if (state.highLoadStreak >= 2 && now >= state.highLoadCooldownUntil && !state.speaking) {
        state.highLoadCooldownUntil = now + 12 * 60 * 1000;
        state.highLoadStreak = 0;
        applyTemporaryExpressions(["流冷汗"], 6.5);
        applyMicro("pout", 5.5);
        triggerEar("press", 5.0);
        showBubble(`唔……CPU ${cpu}% · 内存 ${ram}% 了！电脑风扇都快起飞啦，主人小心烫手哦~`, {
          meta: "负载感知",
          holdSec: 7.0,
        });
      }
    } else {
      state.highLoadStreak = 0;
    }
  }

  function renderPomoPill() {
    if (!pomoPill) return;
    if (!state.pomoEndTs) {
      pomoPill.hidden = true;
      if (ctxPomo) {
        const m = (state.cfg && state.cfg.companion && state.cfg.companion.pomodoro_minutes) || 25;
        ctxPomo.textContent = `🍅 开启 ${m} 分钟番茄钟`;
      }
      scheduleHitRegionsUpdate(true);
      return;
    }
    const remSec = Math.max(0, Math.ceil((state.pomoEndTs - Date.now()) / 1000));
    const mm = String(Math.floor(remSec / 60)).padStart(2, "0");
    const ss = String(remSec % 60).padStart(2, "0");
    pomoPill.textContent = `🍅 ${mm}:${ss}`;
    pomoPill.hidden = false;
    if (ctxPomo) ctxPomo.textContent = `⏹ 取消番茄钟 (${mm}:${ss})`;
  }

  function togglePomodoro(mode = "toggle", minutes) {
    const compCfg = (state.cfg && state.cfg.companion) || {};
    const mins = Math.max(1, Number(minutes || compCfg.pomodoro_minutes || 25));
    const wantStart = mode === "start" ? true : mode === "stop" ? false : !state.pomoEndTs;

    if (state.pomoTimer) {
      clearInterval(state.pomoTimer);
      state.pomoTimer = null;
    }
    if (!wantStart) {
      state.pomoEndTs = 0;
      renderPomoPill();
      reportStatusNow();
      showBubble("好哒，已经帮主人取消番茄钟啦~", { meta: "番茄钟", holdSec: 3.5 });
      return;
    }

    state.pomoMins = mins;
    state.pomoEndTs = Date.now() + mins * 60 * 1000;
    renderPomoPill();
    reportStatusNow();
    scheduleHitRegionsUpdate(true);
    triggerEar("perk", 1.8);
    applyMicro("smile", 4.0);
    showBubble(`收到！${mins} 分钟专注番茄钟开始计时，主人加油，我在这里认真陪着你~`, {
      meta: "番茄钟启动",
      holdSec: 5.0,
    });

    state.pomoTimer = setInterval(() => {
      if (!state.pomoEndTs) return;
      if (Date.now() >= state.pomoEndTs) {
        clearInterval(state.pomoTimer);
        state.pomoTimer = null;
        state.pomoEndTs = 0;
        renderPomoPill();
        reportStatusNow();
        triggerSparkle(4.0);
        triggerEar("wiggle", 3.0);
        triggerGesture("point_finger", true, 7.0);
        applyTemporaryExpressions(["脸红"], 7.0);
        applyMicro("smile", 7.0);
        showBubble(`叮咚~ 主人辛苦啦！${state.pomoMins} 分钟专注达成！快站起来伸个懒腰，休息 5 分钟吧！`, {
          meta: "番茄钟完成",
          holdSec: 9.0,
        });
      } else {
        renderPomoPill();
      }
    }, 1000);
  }

  function fmtWatchSec(sec) {
    const s = Math.max(0, Math.round(Number(sec || 0)));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`
      : `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function applyWatchState(w) {
    const prevActive = state.watch.active;
    state.watch = {
      active: !!w.active,
      title: String(w.title || ""),
      pos: Number(w.pos || 0),
      dur: Number(w.dur || 0),
      paused: !!w.paused,
      watch_gaze: w.watch_gaze !== false,
      tts_enabled: !!w.tts_enabled,
      bridge_port: Number(w.bridge_port || 9377),
    };
    if (watchPill) {
      if (!state.watch.active || IS_PREVIEW) {
        watchPill.hidden = true;
      } else {
        watchPill.hidden = false;
        watchPill.classList.toggle("paused", state.watch.paused);
        const tag = state.watch.paused ? "已暂停" : "陪看中";
        watchPill.textContent = `📺 ${fmtWatchSec(state.watch.pos)} · ${tag}`;
        watchPill.title = state.watch.title ? `《${state.watch.title}》（点击暂停/继续）` : "点击暂停/继续一起看";
      }
    }
    if (ctxWatchTts) {
      ctxWatchTts.hidden = !state.watch.active;
      ctxWatchTts.textContent = "💬 立刻聊这一段";
    }
    if (ctxWatchPause) {
      ctxWatchPause.hidden = !state.watch.active;
      ctxWatchPause.textContent = state.watch.paused ? "▶ 继续一起看" : "⏸ 暂停一起看";
    }
    if (ctxWatchStop) {
      ctxWatchStop.hidden = !state.watch.active;
    }
    if (state.watch.active && !prevActive) {
      state.music.level = 0;
      state.music.beat = 0;
      state.music.earPulse = 0;
      triggerEar("perk", 1.8);
      applyMicro("smile", 3.2);
      markActive(true);
    }
    scheduleHitRegionsUpdate(true);
  }

  function sendWatchAction(action) {
    const port = state.watch.bridge_port || 9377;
    fetch(`http://127.0.0.1:${port}/api/pet_action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    }).catch(() => {});
  }

  if (watchPill) {
    watchPill.addEventListener("click", () => sendWatchAction("toggle_pause"));
  }

  if (pomoPill) {
    pomoPill.addEventListener("click", () => togglePomodoro("stop"));
  }

  function checkCompanionTimers() {
    if (IS_PREVIEW || state.paused || state.speaking || state.dazing) return;
    const compCfg = (state.cfg && state.cfg.companion) || {};
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();

    // 1) 整点报时（08:00–23:00，每小时仅触发一次）
    if (compCfg.enable_hourly_chime !== false && h >= 8 && h <= 23 && m === 0) {
      const hKey = `${now.toDateString()}_${h}`;
      if (state.lastChimeHourKey !== hKey) {
        state.lastChimeHourKey = hKey;
        triggerEar("wiggle", 2.2);
        applyMicro("smile", 4.5);
        showBubble(`整点报时~ 现在是 ${String(h).padStart(2, "0")}:00 啦，主人这一小时过得还顺利吗？`, {
          meta: "整点报时",
          holdSec: 6.0,
        });
      }
    }

    // 2) 喝水与久坐提醒
    if (compCfg.enable_hydrate_reminder) {
      const intervalMs = Math.max(15, Number(compCfg.hydrate_interval_min || 60)) * 60 * 1000;
      if (Date.now() - state.lastHydrateTs >= intervalMs) {
        state.lastHydrateTs = Date.now();
        triggerGesture("point_finger", true, 6.5);
        triggerEar("perk", 2.2);
        applyTemporaryExpressions(["脸红"], 6.0);
        showBubble("咚咚咚~ 主人已经坐了好久啦，快喝口温水、活动一下肩膀和脖子哦！", {
          meta: "喝水提醒",
          holdSec: 8.0,
        });
      }
    }

    // 3) 深夜活跃关怀（00:30–04:30，每晚最多一次）
    if (compCfg.enable_late_night_care !== false && ((h === 0 && m >= 30) || (h >= 1 && h <= 4))) {
      const dKey = now.toDateString();
      const recentActive = performance.now() - state.lastUserInteractTs < 120000;
      if (recentActive && state.lastLateNightDate !== dKey) {
        state.lastLateNightDate = dKey;
        triggerEar("droop", 5.0);
        applyTemporaryExpressions(["脸红"], 7.0);
        applyMicro("sad", 6.5);
        showBubble("已经过半夜啦主人……再忙也要早点休息哦，熬夜太伤身体了。", {
          meta: "深夜关怀",
          holdSec: 8.5,
        });
      }
    }
  }

  setInterval(checkCompanionTimers, 10000);

  // 拖放文件投喂（音频本地跟跳 / 文本发主会话 / 图片发主会话看图）
  function stopDroppedAudio() {
    if (state.droppedAudioEl) {
      try {
        state.droppedAudioEl.pause();
        state.droppedAudioEl.src = "";
      } catch (_) {}
      state.droppedAudioEl = null;
    }
    if (state.droppedAudioSrcNode) {
      try {
        state.droppedAudioSrcNode.disconnect();
      } catch (_) {}
      state.droppedAudioSrcNode = null;
    }
    if (state.droppedAudioUrl) {
      try {
        URL.revokeObjectURL(state.droppedAudioUrl);
      } catch (_) {}
      state.droppedAudioUrl = "";
    }
    state.music.level = 0;
    state.music.beat = 0;
  }

  function playDroppedAudioFile(file) {
    stopDroppedAudio();
    const url = URL.createObjectURL(file);
    state.droppedAudioUrl = url;
    const audio = new Audio();
    audio.src = url;
    const audioCfg = (state.cfg && state.cfg.audio) || {};
    const vol = typeof audioCfg.volume === "number" ? audioCfg.volume : 0.85;
    audio.volume = Math.max(0.05, Math.min(1, vol));
    audio.muted = audioCfg.play_desktop_audio === false;
    state.droppedAudioEl = audio;

    if (ensureAudioGraph()) {
      try {
        const src = state.audioCtx.createMediaElementSource(audio);
        src.connect(state.analyser);
        state.droppedAudioSrcNode = src;
      } catch (_) {}
    }
    audio.addEventListener("ended", () => stopDroppedAudio(), { once: true });
    audio.addEventListener("error", () => stopDroppedAudio(), { once: true });
    audio.play().catch(() => {});

    triggerSparkle(4.0);
    triggerEar("wiggle", 2.8);
    applyMicro("smile", 5.5);
    showBubble(`收到主人投喂的音乐《${file.name}》！让我跟着节拍晃起来~（点气泡或清除可停播）`, {
      meta: "音乐投喂",
      holdSec: 6.5,
    });
  }

  async function handleDroppedFile(file) {
    if (!file) return;
    const compCfg = (state.cfg && state.cfg.companion) || {};
    if (compCfg.enable_file_drop === false) return;
    const name = file.name || "文件";
    const low = name.toLowerCase();
    markActive(true);

    if (/\.(mp3|wav|ogg|m4a|flac|webm|aac)$/.test(low) || (file.type && file.type.startsWith("audio/"))) {
      playDroppedAudioFile(file);
      return;
    }
    if (/\.(png|jpg|jpeg|webp|gif)$/.test(low) || (file.type && file.type.startsWith("image/"))) {
      if (file.size > 5 * 1024 * 1024) {
        showBubble("这张图片超过 5MB 啦，压缩一下再喂给我吧主人~", { meta: "图片投喂", holdSec: 5.0 });
        return;
      }
      try {
        setThinking(true, (state.cfg && state.cfg.bridge && state.cfg.bridge.thinking_expression) || "加载", "perk");
        const resp = await fetch(`/drop_image?name=${encodeURIComponent(name)}`, {
          method: "POST",
          body: file,
        });
        const res = await resp.json();
        if (!resp.ok || !res.ok) {
          setThinking(false);
          showBubble(`图片投喂失败：${(res && res.error) || resp.status}`, { meta: "图片投喂", holdSec: 5.0 });
        }
      } catch (err) {
        setThinking(false);
        showBubble(`图片投喂异常：${err && err.message ? err.message : err}`, { meta: "图片投喂", holdSec: 5.0 });
      }
      return;
    }
    if (/\.(txt|md|json|py|js|ts|css|html|log|yaml|yml|ini|csv)$/.test(low) || (file.type && file.type.startsWith("text/"))) {
      try {
        const text = (await file.text()).slice(0, 3500).trim();
        if (!text) return;
        sendWs({ type: "chat_send", text: `主人拖给我一个文件《${name}》，请帮我看看：\n${text}` });
        setThinking(true, (state.cfg && state.cfg.bridge && state.cfg.bridge.thinking_expression) || "加载", "perk");
      } catch (_) {}
      return;
    }
    showBubble(`收到《${name}》啦，不过我目前只吃音频、图片和文本类文件哦主人~`, { meta: "文件投喂", holdSec: 5.0 });
  }

  if (!IS_PREVIEW && petRoot) {
    let dragDepth = 0;
    petRoot.addEventListener("dragenter", (e) => {
      if ((state.cfg && state.cfg.companion && state.cfg.companion.enable_file_drop) === false) return;
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes("Files")) return;
      e.preventDefault();
      dragDepth += 1;
      if (dropOverlay) dropOverlay.hidden = false;
    });
    petRoot.addEventListener("dragover", (e) => {
      if ((state.cfg && state.cfg.companion && state.cfg.companion.enable_file_drop) === false) return;
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    });
    petRoot.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 && dropOverlay) dropOverlay.hidden = true;
    });
    petRoot.addEventListener("drop", (e) => {
      e.preventDefault();
      dragDepth = 0;
      if (dropOverlay) dropOverlay.hidden = true;
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleDroppedFile(f);
    });
  }

  // 右键菜单高亮同步
  function syncCtxMenuHighlights() {
    if (!ctxMenu) return;
    const outfit = (state.cfg && state.cfg.outfit) || {};
    ctxMenu.querySelectorAll("button.ctx-chip").forEach((btn) => {
      if (btn.dataset.exp) {
        btn.classList.toggle("active", state.activeExpressions.has(btn.dataset.exp));
      } else if (btn.dataset.micro) {
        btn.classList.toggle("active", state.activeMicro === btn.dataset.micro);
      } else if (btn.dataset.gest) {
        btn.classList.toggle("active", state.activeGesture === btn.dataset.gest);
      } else if (btn.dataset.outfitAct) {
        const oa = btn.dataset.outfitAct;
        if (oa === "cycle_skin" || oa === "cycle_glasses" || oa === "cycle_body") {
          btn.classList.remove("active");
        } else {
          btn.classList.toggle("active", !!outfit[oa]);
        }
      }
    });
  }

  // 右键菜单
  function clampCtxMenu() {
    if (!ctxMenu || ctxMenu.hidden) return;
    const mw = ctxMenu.offsetWidth || 210;
    const mh = ctxMenu.offsetHeight || 280;
    const curX = parseFloat(ctxMenu.style.left) || 8;
    const curY = parseFloat(ctxMenu.style.top) || 8;
    ctxMenu.style.left = `${Math.max(4, Math.min(curX, window.innerWidth - mw - 6))}px`;
    ctxMenu.style.top = `${Math.max(4, Math.min(curY, window.innerHeight - mh - 6))}px`;
  }

  function hideCtxMenu() {
    if (ctxMenu && !ctxMenu.hidden) {
      ctxMenu.hidden = true;
      state.ctxOpen = false;
      scheduleHitRegionsUpdate(true);
    }
  }

  if (!IS_PREVIEW) {
    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (!ctxMenu) return;
      ctxMenu.hidden = false;
      syncCtxMenuHighlights();
      const mw = ctxMenu.offsetWidth || 210;
      const mh = ctxMenu.offsetHeight || 320;
      const x = Math.min(e.clientX, Math.max(4, window.innerWidth - mw - 6));
      const y = Math.min(e.clientY, Math.max(4, window.innerHeight - mh - 6));
      ctxMenu.style.left = `${x}px`;
      ctxMenu.style.top = `${y}px`;
      state.ctxOpen = true;
      markActive();
      scheduleHitRegionsUpdate(true);
    });

    document.addEventListener("pointerdown", (e) => {
      if (state.ctxOpen && ctxMenu && !ctxMenu.contains(e.target)) {
        hideCtxMenu();
      }
    });

    ctxMenu.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      if (btn.dataset.exp) {
        toggleExpression(btn.dataset.exp, "toggle");
        return;
      }
      if (btn.dataset.micro) {
        toggleMicro(btn.dataset.micro, "toggle");
        return;
      }
      if (btn.dataset.gest) {
        triggerGesture(btn.dataset.gest);
        return;
      }
      if (btn.dataset.outfitAct) {
        const oa = btn.dataset.outfitAct;
        const outfit = (state.cfg && state.cfg.outfit) || {};
        let patch = {};
        if (oa === "cycle_skin") {
          const ids = (state.skins || []).map((s) => s.id);
          const order = ids.length > 1 ? ids : ["default", "white_dress"];
          const nextSkin = order[(order.indexOf(outfit.skin || "default") + 1) % order.length];
          patch = { skin: nextSkin };
        } else if (oa === "cycle_glasses") {
          const order = ["none", "black", "monocle"];
          patch = { glasses: order[(order.indexOf(outfit.glasses || "none") + 1) % order.length] };
        } else if (oa === "cycle_body") {
          const order = ["default", "type1", "type2"];
          patch = { body_type: order[(order.indexOf(outfit.body_type || "default") + 1) % order.length] };
        } else {
          patch = { [oa]: !outfit[oa] };
        }
        sendWs({ type: "set_outfit", outfit: patch });
        return;
      }

      const act = btn.dataset.act;
      if (!act) return;
      if (act === "toggle_exp_drawer" && ctxExpDrawer) {
        ctxExpDrawer.hidden = !ctxExpDrawer.hidden;
        if (ctxExpToggle) ctxExpToggle.textContent = ctxExpDrawer.hidden ? "🎭 快捷表情与手势 ▸" : "🎭 快捷表情与手势 ▾";
        clampCtxMenu();
        scheduleHitRegionsUpdate(true);
        return;
      }
      if (act === "toggle_outfit_drawer" && ctxOutfitDrawer) {
        ctxOutfitDrawer.hidden = !ctxOutfitDrawer.hidden;
        if (ctxOutfitToggle) ctxOutfitToggle.textContent = ctxOutfitDrawer.hidden ? "👗 快捷穿搭切换 ▸" : "👗 快捷穿搭切换 ▾";
        clampCtxMenu();
        scheduleHitRegionsUpdate(true);
        return;
      }

      hideCtxMenu();
      if (act === "chat") toggleChatBox(true);
      else if (act === "watch_tts") sendWatchAction("wake_now");
      else if (act === "watch_pause") sendWatchAction("toggle_pause");
      else if (act === "watch_stop") sendWatchAction("stop");
      else if (act === "pomodoro") togglePomodoro("toggle");
      else if (act === "hydrate") {
        const cur = !!(state.cfg && state.cfg.companion && state.cfg.companion.enable_hydrate_reminder);
        state.lastHydrateTs = Date.now();
        sendWs({ type: "set_companion", companion: { enable_hydrate_reminder: !cur } });
        showBubble(!cur ? "好哒！我会定时提醒主人喝水活动哦~" : "已暂停喝水久坐提醒~", { meta: "喝水提醒", holdSec: 4.0 });
      } else if (act === "sparkle") triggerSparkle(3.5);
      else if (act === "wind_gust") triggerWindGust();
      else if (act === "pull_ahoge") triggerPullAhoge();
      else if (act === "mute") sendWs({ type: "toggle_mute" });
      else if (act === "lock") sendWs({ type: "toggle_click_through" });
      else if (act === "frame_upper") setFraming("upper");
      else if (act === "frame_closeup") setFraming("closeup");
      else if (act === "frame_full") setFraming("full");
      else if (act === "clear_exp") clearExpressions();
      else if (act === "reset_pos") {
        if (state.cfg && state.cfg.window) {
          state.cfg.window.scale = 1.0;
          state.cfg.window.offset_x = 0;
          state.cfg.window.offset_y = 0;
          layoutModel();
        }
        sendWs({ type: "set_scale", scale: 1.0, offset_x: 0, offset_y: 0 });
        postHost({ type: "reset_pos" });
      } else if (act === "hide") {
        postHost({ type: "hide_window" });
      }
    });
  }

  function setFraming(mode) {
    if (!state.cfg || !state.cfg.window) return;
    state.cfg.window.framing = mode;
    state.cfg.window.scale = 1.0;
    state.cfg.window.offset_x = 0;
    state.cfg.window.offset_y = 0;
    layoutModel();
    markActive();
    if (!IS_PREVIEW) {
      sendWs({ type: "set_framing", framing: mode });
    }
  }

  function toggleChatBox(force) {
    if (!chatBox) return;
    const next = typeof force === "boolean" ? force : chatBox.hidden;
    chatBox.hidden = !next;
    state.chatOpen = next;
    if (!next) state.typingActive = false;
    markActive();
    scheduleHitRegionsUpdate(true);
    if (next && chatInput) {
      setTimeout(() => chatInput.focus(), 30);
    }
  }

  if (chatInput) {
    chatInput.addEventListener("focus", () => {
      state.typingActive = true;
      markActive(true);
      if ((state.cfg && state.cfg.window && state.cfg.window.enable_typing_gaze) !== false) {
        triggerEar("perk", 1.2);
      }
    });
    chatInput.addEventListener("input", () => {
      state.typingActive = true;
      markActive(true);
    });
    chatInput.addEventListener("blur", () => {
      state.typingActive = false;
    });
  }

  if (qbChat) qbChat.addEventListener("click", () => toggleChatBox());
  if (qbMute) qbMute.addEventListener("click", () => sendWs({ type: "toggle_mute" }));
  if (qbFrame) {
    qbFrame.addEventListener("click", () => {
      const order = ["upper", "closeup", "full"];
      const cur = (state.cfg && state.cfg.window && state.cfg.window.framing) || "upper";
      const next = order[(order.indexOf(cur) + 1) % order.length];
      setFraming(next);
    });
  }
  if (qbClear) qbClear.addEventListener("click", () => clearExpressions());
  if (chatClose) chatClose.addEventListener("click", () => toggleChatBox(false));
  if (bubbleEl) {
    bubbleEl.addEventListener("click", () => {
      stopDroppedAudio();
      clearBubble();
    });
  }

  if (chatBox) {
    chatBox.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = (chatInput.value || "").trim();
      if (!text) return;
      chatInput.value = "";
      state.typingActive = false;
      sendWs({ type: "chat_send", text });
      setThinking(true, (state.cfg && state.cfg.bridge && state.cfg.bridge.thinking_expression) || "加载", "perk");
    });
  }

  window.addEventListener("resize", () => {
    if (state.app && typeof state.app.resize === "function") {
      try {
        state.app.resize();
      } catch (_) {}
    }
    layoutModel();
    scheduleHitRegionsUpdate(true);
  });

  // ------------------------------------------------------------------ 启动
  updateCircadianAndAtmosphere();
  setInterval(updateCircadianAndAtmosphere, 60000);
  connectWs();
  requestAnimationFrame(renderTick);
})();
