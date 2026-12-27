"""本机 127.0.0.1 桌宠静态资源、降采样贴图、TTS 音频桥接与 WebSocket 实时控制服务。"""

from __future__ import annotations

import asyncio
import json
import mimetypes
import shutil
import time
import uuid
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any
from urllib.parse import unquote

from aiohttp import WSMsgType, web

try:
    from . import pet_mapper, pet_model_cache
except ImportError:
    import pet_mapper  # type: ignore[no-redef]
    import pet_model_cache  # type: ignore[no-redef]

AUDIO_TTL_SEC = 180.0
MAX_AUDIO_ITEMS = 48


class PetLocalServer:
    """仅供本机桌面宿主与侧边栏按需预览使用的轻量 HTTP + WebSocket 服务。"""

    def __init__(
        self,
        plugin_dir: Path,
        data_dir: Path,
        model_cache: pet_model_cache.ModelCache,
        get_cfg: Callable[[], dict[str, Any]],
        on_desktop_chat: Callable[[str], Awaitable[None]],
        on_client_action: Callable[[dict[str, Any]], Awaitable[None]],
        on_desktop_drop_image: Callable[[Path, str], Awaitable[None]] | None = None,
    ):
        self.plugin_dir = plugin_dir
        self.web_pet_dir = plugin_dir / "web_pet"
        self.data_dir = data_dir
        self.audio_cache_dir = data_dir / "audio_cache"
        self.audio_cache_dir.mkdir(parents=True, exist_ok=True)
        self.drop_cache_dir = data_dir / "drop_cache"
        self.drop_cache_dir.mkdir(parents=True, exist_ok=True)
        self.model_cache = model_cache
        self.get_cfg = get_cfg
        self.on_desktop_chat = on_desktop_chat
        self.on_client_action = on_client_action
        self.on_desktop_drop_image = on_desktop_drop_image

        self.runner: web.AppRunner | None = None
        self.site: web.TCPSite | None = None
        self.port: int = 0
        self.clients: dict[web.WebSocketResponse, str] = {}
        self._audio_registry: dict[str, tuple[Path, float, bool]] = {}
        self._bg_tasks: set[asyncio.Task] = set()

        self.live_state: dict[str, Any] = {
            "desktop_connected": False,
            "preview_count": 0,
            "fps": 0.0,
            "paused": False,
            "pause_reason": "",
            "thinking": False,
            "active_expressions": [],
            "active_micro": "",
            "active_ear": "",
            "active_gesture": "",
            "dazing": False,
            "pomo_active": False,
            "pomo_remaining_sec": 0,
            "last_bubble": "",
            "last_update": 0.0,
        }

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.port}" if self.port else ""

    @property
    def pet_url(self) -> str:
        return f"{self.base_url}/pet/index.html" if self.port else ""

    @property
    def preview_url(self) -> str:
        return f"{self.base_url}/pet/index.html?mode=preview" if self.port else ""

    def _cors_headers(self, request: web.Request) -> dict[str, str]:
        origin = (request.headers.get("Origin") or "").strip()
        headers = {
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, X-Pet-Token",
            "Cache-Control": "no-store",
        }
        if not origin:
            return headers
        if (
            origin.startswith("http://127.0.0.1")
            or origin.startswith("http://localhost")
            or origin == "null"
        ):
            headers["Access-Control-Allow-Origin"] = origin
            headers["Vary"] = "Origin"
        return headers

    def _spawn(self, coro: Awaitable[Any]) -> asyncio.Task:
        t = asyncio.create_task(coro)
        self._bg_tasks.add(t)
        t.add_done_callback(self._bg_tasks.discard)
        return t

    def _sweep_orphan_audio_files(self, force: bool = False) -> None:
        """清理上次异常退出遗留在 audio_cache / drop_cache 目录中的过期临时文件。"""
        now = time.time()
        tracked = {entry[0].resolve() for entry in self._audio_registry.values()}
        for folder in (self.audio_cache_dir, self.drop_cache_dir):
            try:
                for p in folder.iterdir():
                    if not p.is_file():
                        continue
                    if not force and folder == self.audio_cache_dir and p.resolve() in tracked:
                        continue
                    try:
                        if force or (now - p.stat().st_mtime > AUDIO_TTL_SEC):
                            p.unlink()
                    except Exception:
                        pass
            except Exception:
                pass

    async def start(self, preferred_port: int = 18765) -> int:
        if self.runner is not None and self.port > 0:
            return self.port

        self._sweep_orphan_audio_files(force=False)
        app = web.Application(client_max_size=6 * 1024 * 1024)
        app.router.add_get("/health", self._handle_health)
        app.router.add_get("/ws", self._handle_ws)
        app.router.add_post("/drop_image", self._handle_drop_image)
        app.router.add_options("/drop_image", self._handle_options)
        app.router.add_post("/external/watch_state", self._handle_ext_watch_state)
        app.router.add_post("/external/watch_speak", self._handle_ext_watch_speak)
        app.router.add_post("/external/watch_react", self._handle_ext_watch_react)
        app.router.add_options("/external/{tail:.*}", self._handle_options)
        app.router.add_get("/model/model3.json", self._handle_model3)
        app.router.add_get("/model/preview.png", self._handle_preview_png)
        app.router.add_get("/model/tex/{size}/{rel:.*}", self._handle_texture)
        app.router.add_get("/model/skin_asset/{skin_id}/{rel:.*}", self._handle_skin_asset)
        app.router.add_get("/model/file/{rel:.*}", self._handle_model_file)
        app.router.add_get("/audio/{token}", self._handle_audio)
        app.router.add_get("/pet/{rel:.*}", self._handle_pet_static)

        self.runner = web.AppRunner(app, access_log=None)
        await self.runner.setup()

        last_err: Exception | None = None
        for offset in range(16):
            cand = preferred_port + offset
            if cand > 65535:
                break
            try:
                site = web.TCPSite(self.runner, "127.0.0.1", cand)
                await site.start()
                self.site = site
                self.port = cand
                return self.port
            except OSError as e:
                last_err = e
                continue

        await self.stop()
        raise RuntimeError(f"无法启动本机桌宠服务（端口 {preferred_port}..{preferred_port + 15} 均被占用）：{last_err}")

    async def stop(self) -> None:
        for t in list(self._bg_tasks):
            t.cancel()
        self._bg_tasks.clear()
        for ws in list(self.clients.keys()):
            try:
                await ws.close()
            except Exception:
                pass
        self.clients.clear()
        self._refresh_client_counts()
        if self.runner is not None:
            try:
                await self.runner.cleanup()
            except Exception:
                pass
        self.runner = None
        self.site = None
        self.port = 0
        self._sweep_audio(force=True)
        self._sweep_orphan_audio_files(force=True)

    def _refresh_client_counts(self) -> None:
        roles = list(self.clients.values())
        self.live_state["desktop_connected"] = any(r == "desktop" for r in roles)
        self.live_state["preview_count"] = sum(1 for r in roles if r == "preview")
        if not self.live_state["desktop_connected"] and self.live_state["preview_count"] == 0:
            self.live_state["fps"] = 0.0

    def register_audio(self, src_path: Path) -> str | None:
        """把本地 TTS 音频安全登记为一次性临时访问令牌（同时防 tts_gsv 提前清理）。"""
        self._sweep_audio()
        if not src_path or not src_path.exists() or not src_path.is_file():
            return None

        # 浏览器 Web Audio 原生支持 wav/mp3/ogg；若上游给了 amr，优先找同目录同前缀的 wav
        chosen = src_path
        ext = chosen.suffix.lower()
        if ext in (".amr", ".silk"):
            alt_wav = chosen.with_suffix(".wav")
            if alt_wav.exists():
                chosen = alt_wav
                ext = ".wav"
            else:
                alt_mp3 = chosen.with_suffix(".voice.mp3")
                if alt_mp3.exists():
                    chosen = alt_mp3
                    ext = ".mp3"
                else:
                    return None
        if ext not in (".wav", ".mp3", ".ogg", ".m4a", ".webm"):
            return None

        token = f"{uuid.uuid4().hex}{ext}"
        cached = self.audio_cache_dir / token
        try:
            shutil.copy2(chosen, cached)
            self._audio_registry[token] = (cached, time.time(), True)
        except Exception:
            self._audio_registry[token] = (chosen, time.time(), False)
        return f"{self.base_url}/audio/{token}" if self.port else None

    def _sweep_audio(self, force: bool = False) -> None:
        now = time.time()
        expired = [
            tok
            for tok, (_, ts, _) in self._audio_registry.items()
            if force or (now - ts > AUDIO_TTL_SEC)
        ]
        while len(self._audio_registry) - len(expired) > MAX_AUDIO_ITEMS:
            oldest = min(self._audio_registry.items(), key=lambda kv: kv[1][1])[0]
            if oldest not in expired:
                expired.append(oldest)
        for tok in expired:
            item = self._audio_registry.pop(tok, None)
            if item and item[2]:
                try:
                    if item[0].exists():
                        item[0].unlink()
                except Exception:
                    pass

    async def broadcast(self, payload: dict[str, Any], *, role_filter: str | None = None) -> int:
        if not self.clients:
            return 0
        raw = json.dumps(payload, ensure_ascii=False)
        dead: list[web.WebSocketResponse] = []
        sent = 0
        for ws, role in list(self.clients.items()):
            if role_filter and role != role_filter:
                continue
            try:
                await ws.send_str(raw)
                sent += 1
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.pop(ws, None)
        if dead:
            self._refresh_client_counts()
        return sent

    def _build_init_payload(self) -> dict[str, Any]:
        cfg = self.get_cfg()
        basic = cfg.get("basic") or {}
        model_dir = basic.get("model_dir") or ""
        self.model_cache.set_skins_dir(str(basic.get("skins_dir") or ""))
        scan = self.model_cache.scan(model_dir)
        return {
            "type": "init",
            "config": cfg,
            "skins": self.model_cache.list_skins(),
            "model": {
                "ok": bool(scan.get("ok")),
                "error": scan.get("error", ""),
                "model_name": scan.get("model_name", ""),
                "moc_version": scan.get("moc_version", 0),
                "expressions": [
                    {"name": e["name"], "label": e["label"]}
                    for e in (scan.get("expressions") or [])
                ],
                "gestures": [
                    {"id": g["id"], "label": g["label"], "duration": g["duration"]}
                    for g in (scan.get("gestures") or [])
                ],
                "extra_motions": [
                    {"name": m["name"], "duration": m["duration"]}
                    for m in (scan.get("extra_motions") or [])
                ],
            },
            "live_state": self.live_state,
            "watch": self.live_state.get("watch") or {"active": False},
        }

    # ------------------------------------------------------------------ HTTP / WS Handlers

    async def _handle_options(self, request: web.Request) -> web.Response:
        return web.Response(status=204, headers=self._cors_headers(request))

    def _check_watch_bridge(self, request: web.Request) -> web.Response | None:
        """校验可选陪看联动开关与可选外部 Token（默认关闭时直接拒绝，零副作用）。"""
        integ = (self.get_cfg().get("integrations") or {})
        if not bool(integ.get("enable_watch_bridge", False)):
            return web.json_response(
                {"ok": False, "error": "watch_bridge_disabled"},
                status=403,
                headers=self._cors_headers(request),
            )
        token = str(integ.get("external_api_token") or "").strip()
        if token:
            got = str(request.headers.get("X-Pet-Token") or request.query.get("token") or "").strip()
            if got != token:
                return web.json_response(
                    {"ok": False, "error": "invalid_token"},
                    status=401,
                    headers=self._cors_headers(request),
                )
        return None

    async def _handle_ext_watch_state(self, request: web.Request) -> web.Response:
        """接收外部陪看插件（如 bili_vision）推送的实时陪看状态（需在可选联动中开启）。"""
        deny = self._check_watch_bridge(request)
        if deny is not None:
            return deny
        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            return web.json_response({"ok": False}, status=400, headers=self._cors_headers(request))
        watch = {
            "active": bool(body.get("active", False)),
            "title": str(body.get("title") or "")[:80],
            "pos": float(body.get("pos") or 0.0),
            "dur": float(body.get("dur") or 0.0),
            "paused": bool(body.get("paused", False)),
            "watch_gaze": bool(body.get("watch_gaze", True)),
            "tts_enabled": bool(body.get("tts_enabled", False)),
            "bridge_port": int(body.get("bridge_port") or 9377),
        }
        self.live_state["watch"] = watch
        await self.broadcast({"type": "watch_state", "watch": watch})
        return web.json_response({"ok": True}, headers=self._cors_headers(request))

    async def _handle_ext_watch_speak(self, request: web.Request) -> web.Response:
        """接收陪看卡点吐槽，走桌宠同款语气/动作映射并支持可选本地音频口型。"""
        deny = self._check_watch_bridge(request)
        if deny is not None:
            return deny
        try:
            body = await request.json()
        except Exception:
            return web.json_response({"ok": False}, status=400, headers=self._cors_headers(request))
        raw_text = str((body or {}).get("raw_text") or "").strip()
        if not raw_text:
            return web.json_response({"ok": False, "error": "empty raw_text"}, status=400, headers=self._cors_headers(request))
        cfg = self.get_cfg()
        seg = pet_mapper.analyze_segment(raw_text, cfg)
        seg["source"] = "watch"
        meta = str((body or {}).get("meta") or "").strip()
        if meta:
            seg["meta_override"] = meta
        force_mute = bool((body or {}).get("force_mute", False))
        seg["force_mute"] = force_mute
        audio_raw = str((body or {}).get("audio_path") or "").strip()
        if audio_raw and not force_mute:
            p = Path(audio_raw)
            if p.is_file():
                url = await asyncio.to_thread(self.register_audio, p)
                if url:
                    seg["audio_url"] = url
        self.live_state["thinking"] = False
        self.live_state["last_bubble"] = seg.get("display_text", "")
        await self.broadcast({"type": "speak_segment", "segment": seg})
        return web.json_response({"ok": True}, headers=self._cors_headers(request))

    async def _handle_ext_watch_react(self, request: web.Request) -> web.Response:
        """接收陪看弹幕高能零 Token 微反应（竖耳/星光/微表情，不弹长气泡、不打断原声）。"""
        deny = self._check_watch_bridge(request)
        if deny is not None:
            return deny
        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            return web.json_response({"ok": False}, status=400, headers=self._cors_headers(request))
        await self.broadcast(
            {
                "type": "watch_react",
                "mood": str(body.get("mood") or "hype"),
                "sample": str(body.get("sample") or "")[:40],
                "expressions": list(body.get("expressions") or []),
                "micro": str(body.get("micro") or ""),
                "ear": str(body.get("ear") or ""),
                "sparkle": bool(body.get("sparkle", False)),
            }
        )
        return web.json_response({"ok": True}, headers=self._cors_headers(request))

    async def _handle_drop_image(self, request: web.Request) -> web.Response:
        if not (self.get_cfg().get("companion") or {}).get("enable_file_drop", True):
            return web.json_response({"ok": False, "error": "拖放投喂已关闭"}, status=403, headers=self._cors_headers(request))
        if self.on_desktop_drop_image is None:
            return web.json_response({"ok": False, "error": "未配置图片投喂回调"}, status=501, headers=self._cors_headers(request))
        try:
            raw = await request.read()
        except Exception as e:  # noqa: BLE001
            return web.json_response({"ok": False, "error": str(e)}, status=400, headers=self._cors_headers(request))
        if not raw or len(raw) > 5 * 1024 * 1024:
            return web.json_response({"ok": False, "error": "图片过大（限制 5MB）或为空"}, status=400, headers=self._cors_headers(request))
        orig_name = Path(unquote(request.query.get("name") or "drop.png")).name
        ext = Path(orig_name).suffix.lower()
        if ext not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
            ext = ".png"
        self._sweep_orphan_audio_files(force=False)
        dst = self.drop_cache_dir / f"{uuid.uuid4().hex}{ext}"
        await asyncio.to_thread(dst.write_bytes, raw)
        self._spawn(self.on_desktop_drop_image(dst, orig_name))
        return web.json_response({"ok": True, "name": orig_name}, headers=self._cors_headers(request))

    async def _handle_health(self, request: web.Request) -> web.Response:
        return web.json_response(
            {"ok": True, "port": self.port, "live_state": self.live_state},
            headers=self._cors_headers(request),
        )

    async def _handle_ws(self, request: web.Request) -> web.WebSocketResponse:
        role = (request.query.get("role") or "desktop").strip().lower()
        if role not in ("desktop", "preview"):
            role = "desktop"
        ws = web.WebSocketResponse(heartbeat=25.0)
        await ws.prepare(request)
        self.clients[ws] = role
        self._refresh_client_counts()

        try:
            init_payload = await asyncio.to_thread(self._build_init_payload)
            await ws.send_str(json.dumps(init_payload, ensure_ascii=False))
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    continue
                try:
                    data = json.loads(msg.data)
                except Exception:
                    continue
                if not isinstance(data, dict):
                    continue
                mtype = str(data.get("type") or "")
                if mtype == "status":
                    if role == "desktop" or not self.live_state.get("desktop_connected"):
                        self.live_state["fps"] = round(float(data.get("fps") or 0.0), 1)
                        self.live_state["paused"] = bool(data.get("paused", False))
                        self.live_state["pause_reason"] = str(data.get("pause_reason") or "")
                        if isinstance(data.get("active_expressions"), list):
                            self.live_state["active_expressions"] = [
                                str(x) for x in data["active_expressions"]
                            ]
                        if "active_micro" in data:
                            self.live_state["active_micro"] = str(data.get("active_micro") or "")
                        if "active_ear" in data:
                            self.live_state["active_ear"] = str(data.get("active_ear") or "")
                        if "active_gesture" in data:
                            self.live_state["active_gesture"] = str(data.get("active_gesture") or "")
                        if "dazing" in data:
                            self.live_state["dazing"] = bool(data.get("dazing"))
                        if "pomo_active" in data:
                            self.live_state["pomo_active"] = bool(data.get("pomo_active"))
                        if "pomo_remaining_sec" in data:
                            self.live_state["pomo_remaining_sec"] = max(0, int(data.get("pomo_remaining_sec") or 0))
                        self.live_state["last_update"] = time.time()
                elif mtype == "chat_send":
                    text = str(data.get("text") or "").strip()
                    if text:
                        self._spawn(self.on_desktop_chat(text))
                elif mtype == "touch":
                    zone = str(data.get("zone") or "body")
                    kind = str(data.get("kind") or "tap")
                    reaction = pet_mapper.pick_touch_reaction(zone, kind=kind)
                    self.live_state["last_bubble"] = reaction["display_text"]
                    await self.broadcast({"type": "speak_segment", "segment": reaction})
                elif mtype in (
                    "window_rect",
                    "toggle_mute",
                    "toggle_click_through",
                    "set_outfit",
                    "set_companion",
                    "toggle_expression",
                    "toggle_gesture",
                    "clear_expressions",
                    "host_quit",
                    "set_scale",
                    "set_framing",
                ):
                    self._spawn(self.on_client_action(data))
        finally:
            self.clients.pop(ws, None)
            self._refresh_client_counts()
        return ws

    async def _handle_model3(self, request: web.Request) -> web.Response:
        cfg = self.get_cfg()
        model_dir = (cfg.get("basic") or {}).get("model_dir") or ""
        req_size = request.query.get("max_tex")
        max_tex = int(req_size) if (req_size and req_size.isdigit()) else int((cfg.get("performance") or {}).get("max_tex_size") or 2048)
        outfit = cfg.get("outfit") or {}
        skin_id = str(request.query.get("skin") or outfit.get("skin") or "default").strip()
        default_var = "long" if outfit.get("skirt_short") else "short"
        variant = str(request.query.get("variant") or default_var).strip()
        try:
            payload = await asyncio.to_thread(
                self.model_cache.build_runtime_model3, model_dir, max_tex, skin_id, variant
            )
            return web.json_response(payload, headers=self._cors_headers(request))
        except Exception as e:  # noqa: BLE001
            return web.json_response(
                {"error": str(e)}, status=404, headers=self._cors_headers(request)
            )

    async def _handle_preview_png(self, request: web.Request) -> web.StreamResponse:
        cfg = self.get_cfg()
        model_dir = (cfg.get("basic") or {}).get("model_dir") or ""
        scan = self.model_cache.scan(model_dir)
        rel = scan.get("preview_file") or ""
        if not scan.get("ok") or not rel:
            return web.Response(status=404, text="preview not found")
        path = self.model_cache.resolve_model_file(scan["model_dir"], rel)
        if not path:
            return web.Response(status=404, text="preview missing")
        return web.FileResponse(path, headers=self._cors_headers(request))

    async def _handle_texture(self, request: web.Request) -> web.StreamResponse:
        cfg = self.get_cfg()
        model_dir = (cfg.get("basic") or {}).get("model_dir") or ""
        raw_size = request.match_info.get("size", "2048")
        max_size = int(raw_size) if raw_size.isdigit() else 2048
        rel = unquote(request.match_info.get("rel", ""))
        outfit = cfg.get("outfit") or {}
        skin_id = str(request.query.get("skin") or outfit.get("skin") or "default").strip()
        variant = str(request.query.get("variant") or "").strip()
        path = await asyncio.to_thread(
            self.model_cache.get_downsampled_texture, model_dir, rel, max_size, skin_id, variant
        )
        if not path or not path.exists():
            return web.Response(status=404, text="texture not found")
        headers = self._cors_headers(request)
        headers["Cache-Control"] = "public, max-age=3600" if request.query.get("v") else "no-cache"
        return web.FileResponse(path, headers=headers)

    async def _handle_skin_asset(self, request: web.Request) -> web.StreamResponse:
        skin_id = unquote(request.match_info.get("skin_id", "")).strip()
        rel = unquote(request.match_info.get("rel", ""))
        path = await asyncio.to_thread(self.model_cache.resolve_skin_asset, skin_id, rel)
        if not path or not path.exists():
            return web.Response(status=404, text="skin asset not found")
        headers = self._cors_headers(request)
        headers["Cache-Control"] = "public, max-age=3600" if request.query.get("v") else "no-cache"
        return web.FileResponse(path, headers=headers)

    async def _handle_model_file(self, request: web.Request) -> web.StreamResponse:
        cfg = self.get_cfg()
        model_dir = (cfg.get("basic") or {}).get("model_dir") or ""
        scan = self.model_cache.scan(model_dir)
        if not scan.get("ok"):
            return web.Response(status=404, text="model not found")
        rel = unquote(request.match_info.get("rel", ""))
        path = self.model_cache.resolve_model_file(scan["model_dir"], rel)
        if not path:
            return web.Response(status=404, text="file not found")
        headers = self._cors_headers(request)
        headers["Cache-Control"] = "public, max-age=600"
        return web.FileResponse(path, headers=headers)

    async def _handle_audio(self, request: web.Request) -> web.StreamResponse:
        token = request.match_info.get("token", "")
        entry = self._audio_registry.get(token)
        if not entry or not entry[0].exists():
            return web.Response(status=404, text="audio expired")
        ctype, _ = mimetypes.guess_type(str(entry[0]))
        headers = self._cors_headers(request)
        if ctype:
            headers["Content-Type"] = ctype
        return web.FileResponse(entry[0], headers=headers)

    async def _handle_pet_static(self, request: web.Request) -> web.StreamResponse:
        rel = unquote(request.match_info.get("rel", "") or "index.html").lstrip("/")
        if not rel:
            rel = "index.html"
        if ".." in Path(rel).parts:
            return web.Response(status=403, text="forbidden")
        base = self.web_pet_dir.resolve()
        target = (base / rel).resolve()
        try:
            target.relative_to(base)
        except ValueError:
            return web.Response(status=403, text="forbidden")
        if not target.exists() or not target.is_file():
            return web.Response(status=404, text="not found")
        headers = self._cors_headers(request)
        return web.FileResponse(target, headers=headers)
