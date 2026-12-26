const el = (id) => document.getElementById(id);

function getBridge() {
  return window.AstrBotPluginView || null;
}

const state = {
  data: null,
  tab: "overview",
  previewActive: false,
  previewDataUri: "",
  dirtyPaths: new Set(),
  mappingDirty: false,
  draft: null,
  pollTimer: null,
};

function showToast(msg, kind = "ok") {
  const stack = el("toast-stack");
  if (!stack || !msg) return;
  const item = document.createElement("div");
  item.className = `toast ${kind}`;
  item.textContent = msg;
  stack.append(item);
  setTimeout(() => item.remove(), 3200);
}

function setError(msg) {
  const box = el("error-banner");
  if (!box) return;
  box.hidden = !msg;
  box.textContent = msg || "";
}

function unwrap(raw) {
  if (!raw || typeof raw !== "object") return raw;
  if (raw.status === "error") throw new Error(raw.message || "请求返回错误");
  if ("plugin" in raw || "config" in raw || "ok" in raw) return raw;
  if (raw.data && typeof raw.data === "object") return raw.data;
  return raw;
}

async function apiGet(path, params = {}) {
  const b = getBridge();
  if (!b) throw new Error("AstrBot Bridge 未加载，请从侧边栏「扩展功能 → 大肥鱼桌宠」打开");
  const endpoint = String(path || "").replace(/^\/+/, "");
  return unwrap(await b.apiGet(endpoint, params));
}

async function apiPost(path, body = {}) {
  const b = getBridge();
  if (!b) throw new Error("AstrBot Bridge 未加载，请从侧边栏「扩展功能 → 大肥鱼桌宠」打开");
  const endpoint = String(path || "").replace(/^\/+/, "");
  return unwrap(await b.apiPost(endpoint, body));
}

function deepClone(v) {
  return JSON.parse(JSON.stringify(v));
}

function setByPath(obj, path, value) {
  const parts = path.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = value;
}

function getByPath(obj, path) {
  const parts = path.split(".");
  let cur = obj;
  for (const k of parts) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = cur[k];
  }
  return cur;
}

function markDirty(path, value) {
  if (!state.draft) return;
  setByPath(state.draft, path, value);
  state.dirtyPaths.add(path);
  renderSaveBar();
}

function buildSparsePatch() {
  const patch = {};
  for (const p of state.dirtyPaths) {
    setByPath(patch, p, getByPath(state.draft, p));
  }
  return patch;
}

function renderSaveBar() {
  const bar = el("save-bar");
  const hint = el("save-bar-hint");
  if (!bar) return;
  const n = state.dirtyPaths.size;
  bar.hidden = n === 0;
  if (hint) hint.textContent = `有 ${n} 项未保存的配置改动`;
}

// ------------------------------------------------------------------ 渲染逻辑

function renderTopbar(data) {
  const cfg = data.config || {};
  const host = data.host || {};
  const ls = data.live_state || {};
  const model = data.model || {};
  const perf = cfg.performance || {};

  el("plugin-version").textContent = `v${(data.plugin && data.plugin.version) || "1.0.0"}`;
  el("master-enable").checked = !!(cfg.basic && cfg.basic.enable);

  const pill = el("host-pill");
  const pillText = el("host-pill-text");
  pill.classList.remove("ok", "warn");
  if (host.running && ls.desktop_connected) {
    pill.classList.add("ok");
    pillText.textContent = ls.paused
      ? `桌面已休眠 (${ls.pause_reason || "fullscreen"})`
      : `桌面在线 · ${Math.round(ls.fps || 0)} FPS`;
  } else if (host.running) {
    pill.classList.add("warn");
    pillText.textContent = "桌面启动中…";
  } else {
    pillText.textContent = "已关闭 · 0 驻留";
  }

  const vramPill = el("vram-pill");
  if (model.ok) {
    vramPill.textContent = `Cubism ${model.moc_version} · ${perf.max_tex_size || 2048}px (~${model.est_vram_mb} MB / 原 ${model.raw_vram_mb} MB)`;
  } else {
    vramPill.textContent = "未加载模型";
  }

  const resolvedUmo = (data.sessions && data.sessions.resolved_umo) || "未绑定（将自动跟随最近私聊）";
  el("subtitle").textContent = model.ok
    ? `当前模型：${model.model_name}（${model.expressions.length} 表情 / ${model.gestures.length} 手势）· 联动会话：${resolvedUmo}`
    : `模型异常：${model.error || "请检查模型目录"}`;
}

function renderStage(data) {
  const model = data.model || {};
  const host = data.host || {};
  const ls = data.live_state || {};
  const cfg = data.config || {};

  el("model-title").textContent = model.ok ? `${model.model_name} · 实时状态` : "角色展示";

  const img = el("static-preview-img");
  const empty = el("static-preview-empty");
  const frame = el("live-preview-frame");
  const btn = el("btn-toggle-preview");

  if (state.previewActive && host.preview_url) {
    img.hidden = true;
    empty.hidden = true;
    if (frame.src !== host.preview_url) frame.src = host.preview_url;
    frame.hidden = false;
    btn.textContent = "关闭实时预览（省资源）";
  } else {
    if (frame.src) frame.src = "about:blank";
    frame.hidden = true;
    const uri = model.preview_data_uri || state.previewDataUri;
    if (uri) {
      if (img.src !== uri) img.src = uri;
      img.hidden = false;
      empty.hidden = true;
    } else {
      img.hidden = true;
      empty.hidden = false;
    }
    btn.textContent = "开启实时预览";
  }

  el("stage-fps").textContent = ls.paused ? "休眠 (0 FPS)" : `${Math.round(ls.fps || 0)} FPS`;
  const activeExps = ls.active_expressions || [];
  const tags = [...activeExps];
  if (ls.active_micro) tags.push(ls.active_micro);
  if (ls.active_ear) tags.push(ls.active_ear);
  el("stage-exp").textContent = ls.thinking
    ? "思考中 (加载)"
    : ls.dazing
      ? "挂机打盹中"
      : tags.length
        ? tags.join(" + ")
        : ls.active_gesture
          ? `手势：${ls.active_gesture}`
          : "待机";

  const kv = el("ov-kv");
  const rows = [
    ["宿主状态", host.running ? `PID ${host.pid || "?"}` : host.exists ? "未启动 (0 MB)" : "缺少 PetHost.exe"],
    ["本地端口", host.server_port ? `127.0.0.1:${host.server_port}` : "未启动"],
    ["贴图缓存", `${(cfg.performance && cfg.performance.max_tex_size) || 2048}px (${model.texture_count || 0} 张)`],
    ["最近气泡", ls.last_bubble ? ls.last_bubble.slice(0, 18) : "暂无"],
  ];
  kv.innerHTML = rows
    .map(
      ([k, v]) =>
        `<div class="kv-item"><div class="kv-k">${escapeHtml(k)}</div><div class="kv-v" title="${escapeHtml(v)}">${escapeHtml(v)}</div></div>`
    )
    .join("");

  el("quick-audio").checked = (cfg.audio && cfg.audio.play_desktop_audio) !== false;
  el("quick-lock").checked = !!(cfg.window && cfg.window.click_through_lock);
  el("quick-fs-pause").checked = (cfg.performance && cfg.performance.fullscreen_pause) !== false;
  const curFraming = (cfg.window && cfg.window.framing) || "upper";
  document.querySelectorAll("#quick-framing .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.framing === curFraming);
  });
}

function renderDeck(data) {
  const model = data.model || {};
  const ls = data.live_state || {};
  const cfg = data.config || {};
  const activeExps = new Set(ls.active_expressions || []);

  // 13 表情按钮
  const expGrid = el("exp-grid");
  expGrid.innerHTML = "";
  for (const exp of model.expressions || []) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `asset-btn${activeExps.has(exp.name) ? " active" : ""}`;
    btn.textContent = exp.label || exp.name;
    btn.addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "expression", name: exp.name, mode: "toggle" });
        btn.classList.toggle("active");
        setTimeout(() => refreshState(true), 220);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
    expGrid.append(btn);
  }

  // VBridger 微表情演播台
  const microGrid = el("micro-grid");
  if (microGrid) {
    microGrid.innerHTML = "";
    for (const m of data.micro_catalog || []) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `asset-btn${ls.active_micro === m.id ? " active" : ""}`;
      btn.textContent = m.label;
      btn.addEventListener("click", async () => {
        try {
          await apiPost("/control", { action: "micro", id: m.id, mode: "toggle" });
          setTimeout(() => refreshState(true), 220);
        } catch (e) {
          showToast(e.message, "err");
        }
      });
      microGrid.append(btn);
    }
  }

  // 独立兽耳演播台
  const earGrid = el("ear-grid");
  if (earGrid) {
    earGrid.innerHTML = "";
    for (const ea of data.ear_catalog || []) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `asset-btn${ls.active_ear === ea.id ? " active" : ""}`;
      btn.textContent = ea.label;
      btn.addEventListener("click", async () => {
        try {
          await apiPost("/control", { action: "ear", id: ea.id });
          setTimeout(() => refreshState(true), 220);
        } catch (e) {
          showToast(e.message, "err");
        }
      });
      earGrid.append(btn);
    }
  }

  const dazeBtn = el("btn-egg-daze");
  if (dazeBtn) {
    dazeBtn.classList.toggle("active", !!ls.dazing);
    dazeBtn.textContent = ls.dazing ? "⏰ 唤醒打盹中的大肥鱼" : "💤 预览 13s 打盹动画";
  }

  const pomoBtn = el("btn-egg-pomo");
  if (pomoBtn) {
    const pActive = !!ls.pomo_active && Number(ls.pomo_remaining_sec || 0) > 0;
    pomoBtn.classList.toggle("active", pActive);
    if (pActive) {
      const rem = Number(ls.pomo_remaining_sec || 0);
      const mm = String(Math.floor(rem / 60)).padStart(2, "0");
      const ss = String(rem % 60).padStart(2, "0");
      pomoBtn.textContent = `🍅 停用番茄钟 (${mm}:${ss})`;
    } else {
      pomoBtn.textContent = "🍅 开启/停用番茄钟";
    }
  }

  // 手势与额外动作
  const gGrid = el("gesture-grid");
  gGrid.innerHTML = "";
  for (const g of model.gestures || []) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `asset-btn${ls.active_gesture === g.id ? " active" : ""}`;
    btn.textContent = `✋ ${g.label}`;
    btn.addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "gesture", id: g.id });
        showToast(`已切换手势：${g.label}`);
        setTimeout(() => refreshState(true), 220);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
    gGrid.append(btn);
  }
  for (const m of model.extra_motions || []) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "asset-btn";
    btn.textContent = `▶ ${m.name} (${m.duration}s)`;
    btn.addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "motion", group: `extra_${m.name}` });
        showToast(`已播放动画：${m.name}`);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
    gGrid.append(btn);
  }

  // 常驻穿搭
  const outfit = cfg.outfit || {};
  const skinGroup = el("outfit-skin");
  if (skinGroup) {
    const skins = data.skins || [{ id: "default", label: "原版深蓝女仆" }];
    const curSkin = outfit.skin || "default";
    skinGroup.innerHTML = "";
    for (const sk of skins) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `seg-btn${sk.id === curSkin ? " active" : ""}`;
      btn.textContent = sk.label || sk.id;
      btn.title = sk.description || "";
      btn.addEventListener("click", async () => {
        try {
          showToast(`正在切换皮肤：${sk.label || sk.id}…`);
          await apiPost("/control", { action: "outfit", outfit: { skin: sk.id } });
          await refreshState(true);
        } catch (e) {
          showToast(e.message, "err");
        }
      });
      skinGroup.append(btn);
    }
  }
  document.querySelectorAll("#outfit-body .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.body === (outfit.body_type || "default"));
  });
  document.querySelectorAll("#outfit-glasses .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.glasses === (outfit.glasses || "none"));
  });
  const curWind = (cfg.window && cfg.window.wind_mode) || "gentle";
  document.querySelectorAll("#outfit-wind .seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.wind === curWind);
  });
  document.querySelectorAll("input[data-outfit]").forEach((cb) => {
    cb.checked = !!outfit[cb.dataset.outfit];
  });
  const ahogeCb = document.querySelector('input[data-outfit="hide_ahoge"]');
  if (ahogeCb && ahogeCb.nextElementSibling) {
    const skinsList = data.skins || [];
    const activeSkin = skinsList.find((s) => s && s.id === (outfit.skin || "default"));
    const autoAhoge = !!(activeSkin && activeSkin.auto_hide_ahoge) && !outfit.hide_headdress;
    ahogeCb.nextElementSibling.textContent = autoAhoge ? "隐藏呆毛（帽冠自动隐藏）" : "隐藏呆毛";
    ahogeCb.parentElement.title = autoAhoge
      ? "当前皮肤佩戴大型头饰，已自动隐藏呆毛防穿模；勾选「摘女仆头箍」或切换其他皮肤后自动恢复"
      : "";
  }
}

function renderMappingTab(data) {
  const cfg = state.draft || data.config || {};
  const mapping = cfg.mapping || {};
  const model = data.model || {};
  const tones = mapping.tones || [];
  el("badge-tones").textContent = String(tones.length);
  el("map-enable").checked = mapping.enable_auto_expression !== false;
  el("map-reset-sec").value = mapping.auto_reset_sec ?? 8.0;

  const thinkSel = el("map-thinking-exp");
  const curThink = (cfg.bridge && cfg.bridge.thinking_expression) || "加载";
  const expNames = (model.expressions || []).map((x) => x.name);
  if (!expNames.includes(curThink)) expNames.unshift(curThink);
  thinkSel.innerHTML = expNames
    .map((n) => `<option value="${escapeHtml(n)}"${n === curThink ? " selected" : ""}>${escapeHtml(n)}</option>`)
    .join("");

  const microCatalog = data.micro_catalog || [];
  const earCatalog = data.ear_catalog || [];
  const microLabelMap = Object.fromEntries(microCatalog.map((m) => [m.id, m.label]));
  const earLabelMap = Object.fromEntries(earCatalog.map((e) => [e.id, e.label]));
  const microOptsHtml = (cur) =>
    `<option value="">无（不叠加）</option>` +
    microCatalog
      .map((m) => `<option value="${escapeHtml(m.id)}"${m.id === cur ? " selected" : ""}>${escapeHtml(m.label)}</option>`)
      .join("");
  const earOptsHtml = (cur) =>
    `<option value="">无（不联动）</option>` +
    earCatalog
      .map((e) => `<option value="${escapeHtml(e.id)}"${e.id === cur ? " selected" : ""}>${escapeHtml(e.label)}</option>`)
      .join("");

  const list = el("tone-mapping-list");
  list.innerHTML = "";
  tones.forEach((rule, idx) => {
    const card = document.createElement("div");
    card.className = "map-card";
    card.innerHTML = `
      <div class="map-head">
        <span class="map-title">[${escapeHtml(rule.tone)}]</span>
        <span class="map-aliases">${escapeHtml((rule.aliases || []).join(" / "))}</span>
      </div>
      <label class="field">
        <span>默认触发表情（逗号分隔，如：脸红, 爱心眼）</span>
        <input type="text" class="input map-exp-input" data-idx="${idx}" value="${escapeHtml((rule.expressions || []).join(", "))}" />
      </label>
      <div class="form-grid-2">
        <label class="field">
          <span>联动微表情</span>
          <select class="input map-micro-select" data-idx="${idx}">${microOptsHtml(rule.micro || "")}</select>
        </label>
        <label class="field">
          <span>联动兽耳动作</span>
          <select class="input map-ear-select" data-idx="${idx}">${earOptsHtml(rule.ear || "")}</select>
        </label>
      </div>
      <label class="field">
        <span>联动手势（可选：hand_chest / point_finger / foxtail）</span>
        <input type="text" class="input map-gest-input" data-idx="${idx}" value="${escapeHtml(rule.gesture || "")}" placeholder="留空表示不切手势" />
      </label>
    `;
    list.append(card);
  });

  const actionGrid = el("action-rules-grid");
  actionGrid.innerHTML = (mapping.actions || [])
    .map((r) => {
      const tags = [
        ...(r.expressions || []),
        r.micro ? `微表情:${microLabelMap[r.micro] || r.micro}` : "",
        r.ear ? `兽耳:${earLabelMap[r.ear] || r.ear}` : "",
        r.sparkle ? "✨星光" : "",
        r.gesture ? `手势:${r.gesture}` : "",
      ].filter(Boolean);
      return `
      <div class="action-rule-card">
        <strong>${escapeHtml(r.name || "动作规则")}</strong>
        <div class="action-rule-kws">关键词：${escapeHtml((r.keywords || []).join("、"))}</div>
        <div class="pill soft">${escapeHtml(tags.join(" + ") || "无")}</div>
      </div>`;
    })
    .join("");
}

function renderSettingsTab(data) {
  const cfg = state.draft || data.config || {};
  const perf = cfg.performance || {};
  const bridgeCfg = cfg.bridge || {};
  const audio = cfg.audio || {};
  const win = cfg.window || {};
  const presets = data.presets || {};

  // 性能档位卡片
  const pGrid = el("preset-grid");
  pGrid.innerHTML = "";
  for (const [key, info] of Object.entries(presets)) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `preset-card${perf.preset === key ? " active" : ""}`;
    card.innerHTML = `<div class="preset-title">${escapeHtml(info.label)}</div><div class="preset-desc">${escapeHtml(info.desc)}</div>`;
    card.addEventListener("click", async () => {
      try {
        const res = await apiPost("/config", { patch: { performance: { preset: key } } });
        for (const p of Array.from(state.dirtyPaths)) {
          if (p.startsWith("performance.")) state.dirtyPaths.delete(p);
        }
        renderSaveBar();
        showToast(
          res && res.need_host_restart
            ? `已切换至「${info.label}」（GPU 偏好需点击「重启宿主」生效）`
            : `已切换至「${info.label}」`
        );
        await refreshState(true);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
    pGrid.append(card);
  }

  el("cfg-active-fps").value = perf.active_fps ?? 30;
  el("cfg-idle-fps").value = perf.idle_fps ?? 15;
  el("cfg-idle-after").value = perf.idle_after_sec ?? 5.0;
  el("cfg-power-pref").value = perf.power_preference || "low-power";

  // 会话绑定下拉
  const sel = el("cfg-bind-umo-select");
  const cands = (data.sessions && data.sessions.candidates) || [];
  const curUmo = bridgeCfg.bind_umo || "";
  const opts = [`<option value="">自动跟随最近私聊会话</option>`];
  for (const c of cands) {
    const label = c.title ? `${c.title} (${c.umo})` : c.umo;
    opts.push(`<option value="${escapeHtml(c.umo)}"${c.umo === curUmo ? " selected" : ""}>${escapeHtml(label)}</option>`);
  }
  sel.innerHTML = opts.join("");
  el("cfg-bind-umo").value = curUmo;

  el("cfg-mirror-private").checked = bridgeCfg.mirror_all_private !== false;
  el("cfg-mirror-proactive").checked = bridgeCfg.mirror_proactive !== false;
  el("cfg-show-inner").checked = !!bridgeCfg.show_inner_in_bubble;
  el("cfg-show-tone").checked = !!bridgeCfg.show_tone_tag_in_bubble;
  el("cfg-bubble-hold").value = bridgeCfg.bubble_hold_sec ?? 7.5;

  el("cfg-play-audio").checked = audio.play_desktop_audio !== false;
  el("cfg-pseudo-lip").checked = audio.pseudo_lipsync_fallback !== false;
  el("cfg-vb-lipsync").checked = audio.enable_vbridger_lipsync !== false;
  el("cfg-speech-body").checked = audio.enable_speech_body !== false;
  if (el("cfg-tail-mood")) el("cfg-tail-mood").checked = audio.enable_tail_mood !== false;
  el("cfg-music-rhythm").checked = audio.enable_music_rhythm !== false;
  el("cfg-volume").value = audio.volume ?? 0.85;
  el("lbl-volume").textContent = `${Math.round((audio.volume ?? 0.85) * 100)}%`;
  el("cfg-lip-gain").value = audio.lipsync_gain ?? 1.35;
  el("lbl-lip-gain").textContent = String(audio.lipsync_gain ?? 1.35);
  if (el("cfg-speech-liveliness")) {
    const lv = audio.speech_liveliness ?? 1.0;
    el("cfg-speech-liveliness").value = lv;
    if (el("lbl-liveliness")) el("lbl-liveliness").textContent = `${Math.round(lv * 100)}%`;
  }

  el("cfg-framing").value = win.framing || "upper";
  el("cfg-win-w").value = win.width ?? 360;
  el("cfg-win-h").value = win.height ?? 500;
  el("cfg-opacity").value = win.opacity ?? 1.0;
  el("lbl-opacity").textContent = `${Math.round((win.opacity ?? 1.0) * 100)}%`;
  el("cfg-auto-launch").checked = (cfg.basic && cfg.basic.auto_launch) !== false;
  el("cfg-topmost").checked = win.topmost !== false;
  el("cfg-mouse-track").checked = win.enable_mouse_track !== false;
  el("cfg-touch-react").checked = win.enable_touch_reactions !== false;
  el("cfg-petting").checked = win.enable_petting !== false;
  el("cfg-daze-egg").checked = win.enable_daze_easter_egg !== false;
  el("cfg-daze-sec").value = win.daze_after_sec ?? 300;
  el("cfg-idle-motion").checked = win.enable_idle_motion !== false;
  el("cfg-organic-idle").checked = win.enable_organic_idle !== false;
  el("cfg-drag-inertia").checked = win.enable_drag_inertia !== false;
  el("cfg-typing-gaze").checked = win.enable_typing_gaze !== false;
  el("cfg-circadian").checked = win.enable_circadian !== false;
  el("cfg-atmosphere").checked = win.enable_atmosphere !== false;
  el("cfg-micro-auto").checked = (cfg.mapping && cfg.mapping.enable_micro_expressions) !== false;
  el("cfg-ear-auto").checked = (cfg.mapping && cfg.mapping.enable_ear_reactions) !== false;
  el("cfg-model-dir").value = (cfg.basic && cfg.basic.model_dir) || "";
  if (el("cfg-skins-dir")) el("cfg-skins-dir").value = (cfg.basic && cfg.basic.skins_dir) || "";

  const integ = cfg.integrations || {};
  if (el("cfg-integ-tts")) el("cfg-integ-tts").checked = integ.enable_tts_sync !== false;
  if (el("cfg-integ-watch")) el("cfg-integ-watch").checked = !!integ.enable_watch_bridge;
  if (el("cfg-integ-tts-wait")) el("cfg-integ-tts-wait").value = integ.tts_pair_wait_sec ?? 1.4;
  if (el("cfg-integ-proactive-prefix")) el("cfg-integ-proactive-prefix").value = integ.proactive_msg_prefix || "proactive";
  if (el("cfg-integ-watch-key")) el("cfg-integ-watch-key").value = integ.watch_event_extra_key || "bili_watch_origin";
  if (el("cfg-integ-ext-token")) el("cfg-integ-ext-token").value = integ.external_api_token || "";
  if (el("cfg-integ-skip-tts")) el("cfg-integ-skip-tts").value = integ.skip_tts_extra_keys ?? "rvc_skip_tts";
  if (el("cfg-integ-ignore-cmd")) el("cfg-integ-ignore-cmd").value = integ.ignore_cmd_extra_keys ?? "tts_gsv_cmd";
  if (el("integ-detected-hint")) {
    const det = Array.isArray(data.detected_plugins) ? data.detected_plugins : [];
    el("integ-detected-hint").textContent = det.length
      ? `已检测到本地联动插件：${det.map((d) => d.label).join(" · ")}（均可在下方自由开关）`
      : "当前为纯独立运行模式（未安装其他联动插件，完全不影响桌宠全部功能）";
  }

  const comp = cfg.companion || {};
  el("cfg-sys-monitor").checked = comp.enable_system_monitor !== false;
  el("cfg-app-sense").checked = !!comp.enable_app_sense;
  el("cfg-hourly-chime").checked = comp.enable_hourly_chime !== false;
  el("cfg-late-night").checked = comp.enable_late_night_care !== false;
  el("cfg-hydrate").checked = !!comp.enable_hydrate_reminder;
  el("cfg-file-drop").checked = comp.enable_file_drop !== false;
  el("cfg-pomo-min").value = comp.pomodoro_minutes ?? 25;
  el("cfg-hydrate-min").value = comp.hydrate_interval_min ?? 60;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ------------------------------------------------------------------ 数据刷新与事件绑定

async function refreshState(silent = false) {
  try {
    const useLite = silent && !!state.previewDataUri;
    const data = await apiGet("/state", useLite ? { lite: "1" } : {});
    if (data && data.model && data.model.preview_data_uri) {
      state.previewDataUri = data.model.preview_data_uri;
    }
    state.data = data;
    if (state.dirtyPaths.size === 0) {
      state.draft = deepClone(data.config || {});
    }
    setError("");
    renderTopbar(data);
    renderStage(data);
    renderDeck(data);
    if (!state.mappingDirty) {
      renderMappingTab(data);
    }
    if (state.dirtyPaths.size === 0) {
      renderSettingsTab(data);
    }
  } catch (e) {
    if (!silent) setError(`加载面板状态失败：${e.message}`);
  }
}

function bindEvents() {
  // 主标签切换（离开总览时自动释放实时预览 iframe）
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      state.tab = target;
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === target));
      document.querySelectorAll(".tab-panel").forEach((p) => {
        p.hidden = p.id !== `tab-${target}`;
      });
      if (target !== "overview" && state.previewActive) {
        state.previewActive = false;
        if (state.data) renderStage(state.data);
      }
    });
  });

  // 总开关
  el("master-enable").addEventListener("change", async (e) => {
    const enable = !!e.target.checked;
    try {
      await apiPost("/config", { patch: { basic: { enable } } });
      showToast(enable ? "桌宠总开关已打开，正在拉起大肥鱼~" : "桌宠总开关已关闭（进程已释放）");
      setTimeout(() => refreshState(true), 600);
    } catch (err) {
      e.target.checked = !enable;
      showToast(err.message, "err");
    }
  });

  el("btn-refresh").addEventListener("click", () => refreshState(false));

  el("btn-toggle-preview").addEventListener("click", () => {
    state.previewActive = !state.previewActive;
    if (state.data) renderStage(state.data);
  });

  el("btn-host-start").addEventListener("click", async () => {
    try {
      const res = await apiPost("/control", { action: "start_host" });
      if (!res.ok) throw new Error((res.result && res.result.error) || "启动失败");
      showToast("已拉起桌面桌宠");
      setTimeout(() => refreshState(true), 700);
    } catch (e) {
      showToast(e.message, "err");
    }
  });

  el("btn-host-stop").addEventListener("click", async () => {
    try {
      await apiPost("/control", { action: "stop_host" });
      showToast("已关闭桌面桌宠并释放内存");
      await refreshState(true);
    } catch (e) {
      showToast(e.message, "err");
    }
  });

  el("btn-host-restart").addEventListener("click", async () => {
    try {
      await apiPost("/control", { action: "restart_host" });
      showToast("正在重启桌面宿主…");
      setTimeout(() => refreshState(true), 900);
    } catch (e) {
      showToast(e.message, "err");
    }
  });

  el("btn-reset-pos").addEventListener("click", async () => {
    try {
      await apiPost("/control", { action: "reset_pos" });
      showToast("已重置桌宠位置与缩放");
    } catch (e) {
      showToast(e.message, "err");
    }
  });

  el("btn-clear-exp").addEventListener("click", async () => {
    try {
      await apiPost("/control", { action: "clear_expressions" });
      showToast("已清除所有临时表情与手势");
      setTimeout(() => refreshState(true), 300);
    } catch (e) {
      showToast(e.message, "err");
    }
  });

  // 快捷状态复选
  el("quick-audio").addEventListener("change", async (e) => {
    try {
      await apiPost("/config", { patch: { audio: { play_desktop_audio: !!e.target.checked } } });
      showToast(e.target.checked ? "已开启桌面播音" : "已静音（仅模拟口型）");
      await refreshState(true);
    } catch (err) {
      showToast(err.message, "err");
    }
  });

  el("quick-lock").addEventListener("change", async (e) => {
    try {
      await apiPost("/config", { patch: { window: { click_through_lock: !!e.target.checked } } });
      showToast(e.target.checked ? "已开启穿透锁定" : "已解除穿透锁定");
      await refreshState(true);
    } catch (err) {
      showToast(err.message, "err");
    }
  });

  el("quick-fs-pause").addEventListener("change", async (e) => {
    try {
      await apiPost("/config", { patch: { performance: { fullscreen_pause: !!e.target.checked } } });
      showToast(e.target.checked ? "已开启全屏自动休眠" : "已关闭全屏自动休眠");
      await refreshState(true);
    } catch (err) {
      showToast(err.message, "err");
    }
  });

  document.querySelectorAll("#quick-framing .seg-btn").forEach((b) => {
    b.addEventListener("click", async () => {
      try {
        await apiPost("/config", { patch: { window: { framing: b.dataset.framing, scale: 1.0, offset_x: 0, offset_y: 0 } } });
        showToast(`已切换取景：${b.textContent}`);
        await refreshState(true);
      } catch (err) {
        showToast(err.message, "err");
      }
    });
  });

  // 穿搭控制（立即生效并持久化）
  document.querySelectorAll("#outfit-body .seg-btn").forEach((b) => {
    b.addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "outfit", outfit: { body_type: b.dataset.body } });
        await refreshState(true);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  });

  document.querySelectorAll("#outfit-glasses .seg-btn").forEach((b) => {
    b.addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "outfit", outfit: { glasses: b.dataset.glasses } });
        await refreshState(true);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  });

  document.querySelectorAll("#outfit-wind .seg-btn").forEach((b) => {
    b.addEventListener("click", async () => {
      try {
        await apiPost("/config", { patch: { window: { wind_mode: b.dataset.wind } } });
        showToast(`微风物理已切换：${b.textContent}`);
        await refreshState(true);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  });

  document.querySelectorAll("input[data-outfit]").forEach((cb) => {
    cb.addEventListener("change", async () => {
      try {
        await apiPost("/control", { action: "outfit", outfit: { [cb.dataset.outfit]: !!cb.checked } });
        await refreshState(true);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  });

  // 隐藏彩蛋按钮
  if (el("btn-egg-sparkle")) {
    el("btn-egg-sparkle").addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "sparkle", duration: 3.5 });
        showToast("✨ 已触发宝石与星光闪耀");
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  }
  if (el("btn-egg-foxtail")) {
    el("btn-egg-foxtail").addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "gesture", id: "foxtail" });
        showToast("🌿 已切换狗尾草放大摇曳");
        setTimeout(() => refreshState(true), 220);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  }
  if (el("btn-egg-daze")) {
    el("btn-egg-daze").addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "daze" });
        setTimeout(() => refreshState(true), 260);
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  }
  if (el("btn-egg-wind")) {
    el("btn-egg-wind").addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "wind_gust" });
        showToast("🌬 呼——吹了一阵风！");
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  }
  if (el("btn-egg-ahoge")) {
    el("btn-egg-ahoge").addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "pull_ahoge" });
        showToast("🌱 已拔掉大肥鱼呆毛（8 秒后长回）");
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  }
  if (el("btn-egg-pomo")) {
    el("btn-egg-pomo").addEventListener("click", async () => {
      try {
        await apiPost("/control", { action: "pomodoro", mode: "toggle" });
        showToast("🍅 已切换番茄钟状态");
      } catch (e) {
        showToast(e.message, "err");
      }
    });
  }

  // 演练测试与快捷示例胶囊
  document.querySelectorAll("#quick-samples .sample-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sample = btn.dataset.sample || "";
      if (sample && el("test-speak-input")) {
        el("test-speak-input").value = sample;
        el("btn-test-speak").click();
      }
    });
  });

  el("btn-test-speak").addEventListener("click", async () => {
    const text = (el("test-speak-input").value || "").trim();
    if (!text) return;
    try {
      const res = await apiPost("/control", { action: "test_speak", text });
      const segs = res.segments || [];
      const exps = segs.flatMap((s) => s.expressions || []);
      showToast(`已推送演练（命中表情：${exps.join("、") || "无"}）`);
    } catch (e) {
      showToast(e.message, "err");
    }
  });

  // 映射页编辑保护（防止 4 秒轮询覆盖正在编辑的内容）
  el("tab-mapping").addEventListener("input", () => {
    state.mappingDirty = true;
  });
  el("tab-mapping").addEventListener("change", () => {
    state.mappingDirty = true;
  });

  // 映射页保存
  el("btn-save-mapping").addEventListener("click", async () => {
    if (!state.draft) return;
    const tones = deepClone((state.draft.mapping && state.draft.mapping.tones) || []);
    document.querySelectorAll(".map-exp-input").forEach((inp) => {
      const idx = Number(inp.dataset.idx);
      if (tones[idx]) {
        const prevKey = (tones[idx].expressions || []).join(",");
        const nextExps = inp.value
          .split(/[,，、\s]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        tones[idx].expressions = nextExps;
        // 若用户显式修改了该语气的表情列表，清除隐藏的强/弱档覆盖，确保自定义表情在所有档位生效
        if (nextExps.join(",") !== prevKey) {
          delete tones[idx].strong_expressions;
          delete tones[idx].weak_expressions;
        }
      }
    });
    document.querySelectorAll(".map-micro-select").forEach((sel) => {
      const idx = Number(sel.dataset.idx);
      if (tones[idx]) {
        const prevMicro = String(tones[idx].micro || "");
        const nextMicro = sel.value.trim();
        tones[idx].micro = nextMicro;
        if (nextMicro !== prevMicro) {
          delete tones[idx].strong_micro;
        }
      }
    });
    document.querySelectorAll(".map-ear-select").forEach((sel) => {
      const idx = Number(sel.dataset.idx);
      if (tones[idx]) tones[idx].ear = sel.value.trim();
    });
    document.querySelectorAll(".map-gest-input").forEach((inp) => {
      const idx = Number(inp.dataset.idx);
      if (tones[idx]) tones[idx].gesture = inp.value.trim();
    });
    try {
      await apiPost("/config", {
        patch: {
          mapping: {
            enable_auto_expression: !!el("map-enable").checked,
            auto_reset_sec: Number(el("map-reset-sec").value || 8.0),
            tones,
          },
          bridge: {
            thinking_expression: el("map-thinking-exp").value || "加载",
          },
        },
      });
      state.mappingDirty = false;
      showToast("映射规则已保存并实时生效");
      await refreshState(true);
    } catch (e) {
      showToast(e.message, "err");
    }
  });

  // 设置页脏路径绑定
  const bindInput = (id, path, parser) => {
    const node = el(id);
    if (!node) return;
    const evName = node.type === "checkbox" || node.tagName === "SELECT" ? "change" : "input";
    node.addEventListener(evName, () => {
      const val = parser(node);
      markDirty(path, val);
    });
  };

  bindInput("cfg-active-fps", "performance.active_fps", (n) => Number(n.value || 30));
  bindInput("cfg-idle-fps", "performance.idle_fps", (n) => Number(n.value || 15));
  bindInput("cfg-idle-after", "performance.idle_after_sec", (n) => Number(n.value || 5));
  bindInput("cfg-power-pref", "performance.power_preference", (n) => n.value);

  el("cfg-bind-umo-select").addEventListener("change", (e) => {
    el("cfg-bind-umo").value = e.target.value;
    markDirty("bridge.bind_umo", e.target.value);
  });
  bindInput("cfg-bind-umo", "bridge.bind_umo", (n) => n.value.trim());
  bindInput("cfg-mirror-private", "bridge.mirror_all_private", (n) => !!n.checked);
  bindInput("cfg-mirror-proactive", "bridge.mirror_proactive", (n) => !!n.checked);
  bindInput("cfg-show-inner", "bridge.show_inner_in_bubble", (n) => !!n.checked);
  bindInput("cfg-show-tone", "bridge.show_tone_tag_in_bubble", (n) => !!n.checked);
  bindInput("cfg-bubble-hold", "bridge.bubble_hold_sec", (n) => Number(n.value || 7.5));

  bindInput("cfg-play-audio", "audio.play_desktop_audio", (n) => !!n.checked);
  bindInput("cfg-pseudo-lip", "audio.pseudo_lipsync_fallback", (n) => !!n.checked);
  bindInput("cfg-vb-lipsync", "audio.enable_vbridger_lipsync", (n) => !!n.checked);
  bindInput("cfg-speech-body", "audio.enable_speech_body", (n) => !!n.checked);
  if (el("cfg-tail-mood")) bindInput("cfg-tail-mood", "audio.enable_tail_mood", (n) => !!n.checked);
  bindInput("cfg-music-rhythm", "audio.enable_music_rhythm", (n) => !!n.checked);
  if (el("cfg-speech-liveliness")) {
    el("cfg-speech-liveliness").addEventListener("input", (e) => {
      const v = Number(e.target.value);
      if (el("lbl-liveliness")) el("lbl-liveliness").textContent = `${Math.round(v * 100)}%`;
      markDirty("audio.speech_liveliness", v);
    });
  }
  el("cfg-volume").addEventListener("input", (e) => {
    const v = Number(e.target.value);
    el("lbl-volume").textContent = `${Math.round(v * 100)}%`;
    markDirty("audio.volume", v);
  });
  el("cfg-lip-gain").addEventListener("input", (e) => {
    const v = Number(e.target.value);
    el("lbl-lip-gain").textContent = v.toFixed(2);
    markDirty("audio.lipsync_gain", v);
  });

  bindInput("cfg-framing", "window.framing", (n) => n.value);
  bindInput("cfg-win-w", "window.width", (n) => Number(n.value || 360));
  bindInput("cfg-win-h", "window.height", (n) => Number(n.value || 500));
  el("cfg-opacity").addEventListener("input", (e) => {
    const v = Number(e.target.value);
    el("lbl-opacity").textContent = `${Math.round(v * 100)}%`;
    markDirty("window.opacity", v);
  });
  bindInput("cfg-auto-launch", "basic.auto_launch", (n) => !!n.checked);
  bindInput("cfg-topmost", "window.topmost", (n) => !!n.checked);
  bindInput("cfg-mouse-track", "window.enable_mouse_track", (n) => !!n.checked);
  bindInput("cfg-touch-react", "window.enable_touch_reactions", (n) => !!n.checked);
  bindInput("cfg-petting", "window.enable_petting", (n) => !!n.checked);
  bindInput("cfg-daze-egg", "window.enable_daze_easter_egg", (n) => !!n.checked);
  bindInput("cfg-daze-sec", "window.daze_after_sec", (n) => Number(n.value || 300));
  bindInput("cfg-idle-motion", "window.enable_idle_motion", (n) => !!n.checked);
  bindInput("cfg-organic-idle", "window.enable_organic_idle", (n) => !!n.checked);
  bindInput("cfg-drag-inertia", "window.enable_drag_inertia", (n) => !!n.checked);
  bindInput("cfg-typing-gaze", "window.enable_typing_gaze", (n) => !!n.checked);
  bindInput("cfg-circadian", "window.enable_circadian", (n) => !!n.checked);
  bindInput("cfg-atmosphere", "window.enable_atmosphere", (n) => !!n.checked);
  bindInput("cfg-micro-auto", "mapping.enable_micro_expressions", (n) => !!n.checked);
  bindInput("cfg-ear-auto", "mapping.enable_ear_reactions", (n) => !!n.checked);
  bindInput("cfg-model-dir", "basic.model_dir", (n) => n.value.trim());
  if (el("cfg-skins-dir")) bindInput("cfg-skins-dir", "basic.skins_dir", (n) => n.value.trim());

  if (el("cfg-integ-tts")) bindInput("cfg-integ-tts", "integrations.enable_tts_sync", (n) => !!n.checked);
  if (el("cfg-integ-watch")) bindInput("cfg-integ-watch", "integrations.enable_watch_bridge", (n) => !!n.checked);
  if (el("cfg-integ-tts-wait")) bindInput("cfg-integ-tts-wait", "integrations.tts_pair_wait_sec", (n) => Number(n.value ?? 1.4));
  if (el("cfg-integ-proactive-prefix")) bindInput("cfg-integ-proactive-prefix", "integrations.proactive_msg_prefix", (n) => n.value.trim() || "proactive");
  if (el("cfg-integ-watch-key")) bindInput("cfg-integ-watch-key", "integrations.watch_event_extra_key", (n) => n.value.trim() || "bili_watch_origin");
  if (el("cfg-integ-ext-token")) bindInput("cfg-integ-ext-token", "integrations.external_api_token", (n) => n.value.trim());
  if (el("cfg-integ-skip-tts")) bindInput("cfg-integ-skip-tts", "integrations.skip_tts_extra_keys", (n) => n.value.trim());
  if (el("cfg-integ-ignore-cmd")) bindInput("cfg-integ-ignore-cmd", "integrations.ignore_cmd_extra_keys", (n) => n.value.trim());

  bindInput("cfg-sys-monitor", "companion.enable_system_monitor", (n) => !!n.checked);
  bindInput("cfg-app-sense", "companion.enable_app_sense", (n) => !!n.checked);
  bindInput("cfg-hourly-chime", "companion.enable_hourly_chime", (n) => !!n.checked);
  bindInput("cfg-late-night", "companion.enable_late_night_care", (n) => !!n.checked);
  bindInput("cfg-hydrate", "companion.enable_hydrate_reminder", (n) => !!n.checked);
  bindInput("cfg-file-drop", "companion.enable_file_drop", (n) => !!n.checked);
  bindInput("cfg-pomo-min", "companion.pomodoro_minutes", (n) => Number(n.value || 25));
  bindInput("cfg-hydrate-min", "companion.hydrate_interval_min", (n) => Number(n.value || 60));

  el("btn-discard").addEventListener("click", () => {
    state.dirtyPaths.clear();
    renderSaveBar();
    if (state.data) {
      state.draft = deepClone(state.data.config || {});
      renderSettingsTab(state.data);
    }
  });

  el("btn-save-settings").addEventListener("click", async () => {
    const patch = buildSparsePatch();
    try {
      const res = await apiPost("/config", { patch });
      state.dirtyPaths.clear();
      renderSaveBar();
      showToast(
        res && res.need_host_restart
          ? "配置已保存（切换 GPU 偏好需点击「重启宿主」生效）"
          : "配置已保存并实时生效"
      );
      await refreshState(true);
    } catch (e) {
      showToast(e.message, "err");
    }
  });

  el("btn-warm-cache").addEventListener("click", async () => {
    try {
      showToast("正在生成降采样贴图缓存…");
      const res = await apiPost("/control", { action: "warm_cache" });
      const info = res.result || {};
      showToast(`缓存完成：${info.count || 0} 张贴图，估算显存 ~${info.est_vram_mb || 0} MB`);
      await refreshState(true);
    } catch (e) {
      showToast(e.message, "err");
    }
  });

  el("btn-rescan-model").addEventListener("click", async () => {
    try {
      const res = await apiPost("/control", { action: "rescan_model" });
      const sc = typeof res.skins_count === "number" ? `（共 ${res.skins_count} 套皮肤）` : "";
      showToast(res.ok ? `已重新扫描模型：${res.model_name}${sc}` : (res.error || "未扫描到有效模型"), res.ok ? "ok" : "err");
      await refreshState(true);
    } catch (e) {
      showToast(e.message, "err");
    }
  });
}

async function init() {
  bindEvents();
  const b = getBridge();
  if (b && typeof b.ready === "function") {
    try {
      await b.ready();
    } catch (err) {
      console.warn("bridge.ready failed", err);
    }
  }
  await refreshState(false);
  state.pollTimer = setInterval(() => {
    if (!document.hidden) refreshState(true);
  }, 4000);
}

init();
