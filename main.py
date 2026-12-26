"""大肥鱼桌宠（astrbot_plugin_live2d_pet）主入口：AstrBot 钩子联动、主会话同轨桥接与侧边栏 Web API。"""

from __future__ import annotations

import asyncio
import base64
import json
import sqlite3
import time
import uuid
from pathlib import Path
from typing import Any

from astrbot.api import logger
from astrbot.api.event import AstrMessageEvent, filter
from astrbot.api.message_components import File, Image, Plain, Record
from astrbot.api.star import Context, Star, StarTools, register
from astrbot.api.web import error_response, json_response, request
from astrbot.core.message.message_event_result import MessageChain

try:
    from astrbot.core.platform.astrbot_message import AstrBotMessage, Group, MessageMember
    from astrbot.core.platform.message_session import MessageSesion
    from astrbot.core.platform.message_type import MessageType
    from astrbot.core.platform.platform_metadata import PlatformMetadata
except Exception:  # noqa: BLE001
    AstrBotMessage = None  # type: ignore[assignment]
    Group = None  # type: ignore[assignment]
    MessageMember = None  # type: ignore[assignment]
    MessageSesion = None  # type: ignore[assignment]
    MessageType = None  # type: ignore[assignment]
    PlatformMetadata = None  # type: ignore[assignment]

try:
    from . import pet_config, pet_host_mgr, pet_mapper, pet_model_cache, pet_server
except ImportError:
    import pet_config  # type: ignore[no-redef]
    import pet_host_mgr  # type: ignore[no-redef]
    import pet_mapper  # type: ignore[no-redef]
    import pet_model_cache  # type: ignore[no-redef]
    import pet_server  # type: ignore[no-redef]

PLUGIN_NAME = pet_config.PLUGIN_NAME
PLUGIN_VERSION = pet_config.PLUGIN_VERSION


class PetBridgeMessageEvent(AstrMessageEvent):
    """把桌宠输入框消息注入绑定的主私聊会话，QQ 照常回复，桌宠同轨演绎。"""

    def __init__(
        self,
        *,
        plugin: "Live2DPetPlugin",
        bound_umo: str,
        user_text: str,
        platform_meta: Any,
        session_id: str,
        message_type: Any,
        is_group: bool = False,
        extra_components: list[Any] | None = None,
    ) -> None:
        self._pet_plugin = plugin
        self._pet_umo = bound_umo
        self._pet_is_group = is_group

        msg_obj = AstrBotMessage()
        msg_obj.type = message_type
        msg_obj.self_id = ""
        msg_obj.session_id = session_id
        msg_obj.message_id = f"live2d_pet:{uuid.uuid4().hex}"
        comps: list[Any] = [Plain(user_text)]
        if extra_components:
            comps.extend(extra_components)
        msg_obj.message = comps
        msg_obj.message_str = user_text
        msg_obj.raw_message = {"source": "live2d_pet", "text": user_text}
        msg_obj.sender = MessageMember(user_id=str(session_id), nickname="主人")
        if is_group and Group is not None:
            msg_obj.group = Group(group_id=str(session_id))

        super().__init__(
            message_str=user_text,
            message_obj=msg_obj,
            platform_meta=platform_meta,
            session_id=str(session_id),
        )
        self.is_wake = True
        self.is_at_or_wake_command = True
        self.role = "admin"
        self.set_extra("live2d_pet_origin", True)

    @property
    def unified_msg_origin(self) -> str:  # type: ignore[override]
        return self._pet_umo

    @unified_msg_origin.setter
    def unified_msg_origin(self, value: str) -> None:  # type: ignore[override]
        self._pet_umo = value

    async def send(self, message: MessageChain) -> None:  # type: ignore[override]
        self._has_send_oper = True
        if message is None:
            return
        # 1) 照常发到绑定的 QQ / 平台会话
        try:
            await self._pet_plugin.context.send_message(self._pet_umo, message)
        except Exception as e:  # noqa: BLE001
            logger.warning(f"[live2d_pet] 桌宠回复同步到主会话 {self._pet_umo} 失败：{e}")
        # 2) 同步推送给桌宠前端（文字气泡 + 音频口型）
        try:
            await self._pet_plugin._observe_outgoing_chain(self, message.chain or [])
        except Exception as e:  # noqa: BLE001
            logger.debug(f"[live2d_pet] 桌宠观察出站链异常：{e}")


@register(
    PLUGIN_NAME,
    "dsh",
    "大肥鱼桌宠 — 轻量 Cubism 5 Live2D 桌面伙伴与侧边栏控制台",
    PLUGIN_VERSION,
)
class Live2DPetPlugin(Star):
    def __init__(self, context: Context, config: dict | None = None):
        super().__init__(context, config)
        self.plugin_dir = Path(__file__).resolve().parent
        self.data_dir = Path(StarTools.get_data_dir(PLUGIN_NAME))
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.astr_cfg = config or {}

        self.cfg = pet_config.load_config(self.data_dir, self.astr_cfg)
        self.model_cache = pet_model_cache.ModelCache(
            self.data_dir,
            self.plugin_dir,
            skins_dir=str((self.cfg.get("basic") or {}).get("skins_dir") or ""),
        )
        self.host_mgr = pet_host_mgr.PetHostManager(self.plugin_dir, self.data_dir)
        self.server = pet_server.PetLocalServer(
            plugin_dir=self.plugin_dir,
            data_dir=self.data_dir,
            model_cache=self.model_cache,
            get_cfg=lambda: self.cfg,
            on_desktop_chat=self._handle_desktop_chat,
            on_client_action=self._handle_client_action,
            on_desktop_drop_image=self._handle_desktop_drop_image,
        )

        self._tasks: set[asyncio.Task] = set()
        self._recent_umos: dict[str, float] = {}
        self._turn_states: dict[int, dict[str, Any]] = {}
        self._preview_b64_cache: tuple[str, str] = ("", "")

        self._register_web_routes(context)

    def _register_web_routes(self, context: Context) -> None:
        routes = [
            (f"/{PLUGIN_NAME}/state", self.api_state, ["GET"], "读取大肥鱼桌宠状态、配置与模型资产"),
            (f"/{PLUGIN_NAME}/config", self.api_save_config, ["POST"], "保存大肥鱼桌宠配置（支持稀疏补丁）"),
            (f"/{PLUGIN_NAME}/control", self.api_control, ["POST"], "控制桌宠启停、表情、手势、穿搭与测试"),
        ]
        for path, handler, methods, desc in routes:
            try:
                context.register_web_api(path, handler, methods, desc)
            except Exception as e:  # noqa: BLE001
                logger.warning(f"[live2d_pet] 注册 Web API {path} 失败：{e}")

    def _track_task(self, coro: Any) -> asyncio.Task:
        t = asyncio.create_task(coro)
        self._tasks.add(t)
        t.add_done_callback(self._tasks.discard)
        return t

    async def initialize(self) -> None:
        """插件就绪：启动本机轻服务；若总开关为开则预热缓存并拉起桌面宿主。"""
        port = int((self.cfg.get("basic") or {}).get("server_port") or 18765)
        try:
            actual_port = await self.server.start(port)
            logger.info(f"[live2d_pet] 本机服务已就绪：http://127.0.0.1:{actual_port}")
        except Exception as e:  # noqa: BLE001
            logger.error(f"[live2d_pet] 本机服务启动失败：{e}")
            return

        if (self.cfg.get("basic") or {}).get("enable") and (self.cfg.get("basic") or {}).get("auto_launch", True):
            self._track_task(self._boot_desktop_pet())

    async def _boot_desktop_pet(self) -> None:
        basic = self.cfg.get("basic") or {}
        outfit = self.cfg.get("outfit") or {}
        model_dir = basic.get("model_dir") or ""
        self.model_cache.set_skins_dir(str(basic.get("skins_dir") or ""))
        max_tex = int((self.cfg.get("performance") or {}).get("max_tex_size") or 2048)
        skin_id = str(outfit.get("skin") or "default")
        variant = "long" if outfit.get("skirt_short") else "short"
        await asyncio.to_thread(self.model_cache.warm_texture_cache, model_dir, max_tex, skin_id, variant)
        res = await asyncio.to_thread(self.host_mgr.start, self.server.pet_url, self.cfg)
        if res.get("ok"):
            logger.info(f"[live2d_pet] 桌面宿主已启动（state={res.get('state')} pid={res.get('pid')}）")
        else:
            logger.warning(f"[live2d_pet] 桌面宿主启动失败：{res.get('error')}")

    async def terminate(self) -> None:
        """插件停用/重载：彻底关闭桌面宿主进程与本机服务，确保零残留。"""
        for st in list(self._turn_states.values()):
            self._cancel_pending_timers(st)
        self._turn_states.clear()
        for t in list(self._tasks):
            t.cancel()
        self._tasks.clear()
        await asyncio.to_thread(self.host_mgr.stop)
        await self.server.stop()
        logger.info("[live2d_pet] 桌宠服务与桌面宿主已清理退出")

    # ------------------------------------------------------------------ 会话匹配与 UMO 发现

    def _record_umo(self, umo: str | None) -> None:
        s = str(umo or "").strip()
        if s:
            self._recent_umos[s] = time.time()

    def _is_private_umo(self, umo: str) -> bool:
        return "FriendMessage" in umo or "private" in umo.lower()

    def _should_mirror_umo(
        self, umo: str, is_proactive: bool = False, is_pet_origin: bool = False
    ) -> bool:
        if not (self.cfg.get("basic") or {}).get("enable"):
            return False
        if is_pet_origin:
            return True
        bridge = self.cfg.get("bridge") or {}
        if is_proactive and not bridge.get("mirror_proactive", True):
            return False
        bind_umo = str(bridge.get("bind_umo") or "").strip()
        if bind_umo:
            return umo == bind_umo
        if bridge.get("mirror_all_private", True):
            return self._is_private_umo(umo) or "webchat" in umo.lower()
        return False

    def _resolve_target_umo(self) -> str:
        bind_umo = str((self.cfg.get("bridge") or {}).get("bind_umo") or "").strip()
        if bind_umo:
            return bind_umo
        # 优先取最近交互过的私聊 UMO
        priv = [(u, ts) for u, ts in self._recent_umos.items() if self._is_private_umo(u)]
        if priv:
            priv.sort(key=lambda x: x[1], reverse=True)
            return priv[0][0]
        # 从数据库兜底读取最近活跃的私聊会话
        db_umos = self._list_db_umos_sync(limit=12)
        for item in db_umos:
            if self._is_private_umo(item["umo"]):
                return item["umo"]
        return db_umos[0]["umo"] if db_umos else ""

    def _list_db_umos_sync(self, limit: int = 20) -> list[dict[str, Any]]:
        """只读扫描 data_v4.db 中的会话 UMO 列表（PRAGMA temp_store = MEMORY）。"""
        db_path = self.data_dir.parent.parent / "data_v4.db"
        out: list[dict[str, Any]] = []
        seen: set[str] = set()

        for u, ts in sorted(self._recent_umos.items(), key=lambda x: x[1], reverse=True):
            seen.add(u)
            out.append({"umo": u, "title": "", "source": "recent", "updated_at": ts})

        if not db_path.exists():
            return out[:limit]
        try:
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=2.0)
            try:
                conn.execute("PRAGMA temp_store = MEMORY")
                cur = conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('conversations_v3','conversations')"
                )
                tables = {r[0] for r in cur.fetchall()}
                if "conversations_v3" in tables:
                    cols = {r[1] for r in conn.execute("PRAGMA table_info(conversations_v3)").fetchall()}
                    id_col = "umo" if "umo" in cols else ("user_id" if "user_id" in cols else "")
                    if id_col:
                        rows = conn.execute(
                            f"SELECT {id_col}, COALESCE(title,''), MAX(updated_at) FROM conversations_v3 "
                            f"WHERE {id_col} IS NOT NULL AND {id_col} != '' "
                            f"GROUP BY {id_col} ORDER BY MAX(updated_at) DESC LIMIT ?",
                            (limit,),
                        ).fetchall()
                        for uid, title, upd in rows:
                            u = str(uid or "").strip()
                            if u and u not in seen:
                                seen.add(u)
                                out.append({"umo": u, "title": str(title or ""), "source": "db", "updated_at": upd})
            finally:
                conn.close()
        except Exception:
            pass
        return out[:limit]

    # ------------------------------------------------------------------ AstrBot 事件钩子

    def _ensure_event_send_tap(self, event: AstrMessageEvent) -> None:
        if getattr(event, "_live2d_pet_tapped", False) or isinstance(event, PetBridgeMessageEvent):
            return
        orig_send = getattr(event, "send", None)
        if not callable(orig_send):
            return

        async def _tapped_send(message: MessageChain, *args: Any, **kwargs: Any):
            res = await orig_send(message, *args, **kwargs)
            if getattr(event, "_watch_dropped", False):
                return res
            try:
                chain = getattr(message, "chain", None) or []
                await self._observe_outgoing_chain(event, chain)
            except Exception as e:  # noqa: BLE001
                logger.debug(f"[live2d_pet] tap send 观察异常：{e}")
            return res

        try:
            event.send = _tapped_send  # type: ignore[method-assign]
            event._live2d_pet_tapped = True  # type: ignore[attr-defined]
        except Exception:
            pass

    def _new_turn_state(self, umo: str) -> dict[str, Any]:
        return {
            "umo": umo,
            "raw_text": "",
            "segments": [],
            "cursor": 0,
            "pending_audio": None,
            "pending_audio_ts": 0.0,
            "pending_audio_task": None,
            "pending_plain": None,
            "pending_plain_ts": 0.0,
            "pending_plain_task": None,
            "saw_plain": False,
            "audio_only_flushes": 0,
            "last_source": "chat",
            "decorated_chain_ref": None,
            "dispatched": 0,
            "created_at": time.time(),
        }

    @staticmethod
    def _cancel_pending_audio_timer(st: dict[str, Any]) -> None:
        task = st.get("pending_audio_task")
        st["pending_audio_task"] = None
        if task is not None and not task.done():
            task.cancel()

    @staticmethod
    def _cancel_pending_plain_timer(st: dict[str, Any]) -> None:
        task = st.get("pending_plain_task")
        st["pending_plain_task"] = None
        if task is not None and not task.done():
            task.cancel()

    @classmethod
    def _cancel_pending_timers(cls, st: dict[str, Any]) -> None:
        cls._cancel_pending_audio_timer(st)
        cls._cancel_pending_plain_timer(st)

    async def _flush_pending_audio_now(
        self, st: dict[str, Any], source: str, *, count_as_audio_only: bool = False
    ) -> bool:
        self._cancel_pending_audio_timer(st)
        audio_p = st.get("pending_audio")
        if audio_p is None:
            return False
        st["pending_audio"] = None
        st["pending_audio_ts"] = 0.0
        segs: list[dict[str, Any]] = st["segments"]
        if st["cursor"] < len(segs):
            cur_seg = dict(segs[st["cursor"]])
            st["cursor"] += 1
        else:
            cur_seg = {
                "display_text": "",
                "spoken_text": "",
                "expressions": [],
                "gesture": "",
                "hold_sec": 6.0,
                "duration_hint": 3.0,
            }
        if count_as_audio_only:
            st["audio_only_flushes"] = int(st.get("audio_only_flushes") or 0) + 1
        await self._push_segment_to_pet(cur_seg, audio_path=audio_p, source=source)
        st["dispatched"] += 1
        return True

    async def _flush_pending_plain_now(self, st: dict[str, Any], source: str) -> bool:
        self._cancel_pending_plain_timer(st)
        seg = st.get("pending_plain")
        if seg is None:
            return False
        st["pending_plain"] = None
        st["pending_plain_ts"] = 0.0
        await self._push_segment_to_pet(seg, audio_path=None, source=source)
        st["dispatched"] += 1
        return True

    def _schedule_pending_audio_flush(self, st: dict[str, Any], source: str, delay: float = 4.0) -> None:
        self._cancel_pending_audio_timer(st)

        async def _flush() -> None:
            try:
                await asyncio.sleep(delay)
                st["pending_audio_task"] = None
                await self._flush_pending_audio_now(st, source, count_as_audio_only=True)
            except asyncio.CancelledError:
                return
            except Exception as e:  # noqa: BLE001
                logger.debug(f"[live2d_pet] 延迟冲刷待配对音频异常：{e}")

        st["pending_audio_task"] = self._track_task(_flush())

    def _schedule_pending_plain_flush(self, st: dict[str, Any], source: str, delay: float = 1.4) -> None:
        self._cancel_pending_plain_timer(st)

        async def _flush() -> None:
            try:
                await asyncio.sleep(delay)
                st["pending_plain_task"] = None
                await self._flush_pending_plain_now(st, source)
            except asyncio.CancelledError:
                return
            except Exception as e:  # noqa: BLE001
                logger.debug(f"[live2d_pet] 延迟冲刷待配对文字异常：{e}")

        st["pending_plain_task"] = self._track_task(_flush())

    def _integ(self) -> dict[str, Any]:
        return self.cfg.get("integrations") or {}

    def _is_proactive_event(self, event: AstrMessageEvent) -> bool:
        mid = str(getattr(getattr(event, "message_obj", None), "message_id", "") or "")
        prefix = str(self._integ().get("proactive_msg_prefix") or "proactive").strip()
        return bool(prefix and mid.startswith(prefix))

    def _is_watch_event(self, event: AstrMessageEvent) -> bool:
        integ = self._integ()
        if not bool(integ.get("enable_watch_bridge", False)):
            return False
        key = str(integ.get("watch_event_extra_key") or "bili_watch_origin").strip()
        return bool(key and event.get_extra(key))

    @staticmethod
    def _parse_csv_keys(raw: str) -> list[str]:
        return [k.strip() for k in str(raw or "").replace("，", ",").split(",") if k.strip()]

    def _is_ignored_cmd_event(self, event: AstrMessageEvent) -> bool:
        if event.get_extra("live2d_pet_cmd"):
            return True
        keys = self._parse_csv_keys(str(self._integ().get("ignore_cmd_extra_keys") or ""))
        return any(bool(event.get_extra(k)) for k in keys)

    def _should_skip_tts_audio(self, event: AstrMessageEvent) -> bool:
        keys = self._parse_csv_keys(str(self._integ().get("skip_tts_extra_keys") or ""))
        return any(bool(event.get_extra(k)) for k in keys)

    def _detect_partner_plugins(self) -> list[dict[str, Any]]:
        """只读检测同级 plugins 目录下已安装的可选联动插件（零硬依赖，未装时返回空列表）。"""
        parent = self.plugin_dir.parent
        catalog = [
            ("astrbot_plugin_tts_gsv", "大肥鱼语音 (TTS)", "tts"),
            ("astrbot_plugin_bili_vision", "大肥鱼电视机 (陪看)", "watch"),
            ("astrbot_plugin_proactive_chat", "主动消息", "proactive"),
            ("astrbot_plugin_rvc_cover", "RVC 翻唱 (防口型冲突)", "rvc"),
        ]
        found: list[dict[str, Any]] = []
        for folder, label, role in catalog:
            if (parent / folder).is_dir():
                found.append({"id": folder, "label": label, "role": role})
        return found

    def _is_watch_batch_event(self, event: AstrMessageEvent) -> bool:
        if not self._is_watch_event(event):
            return False
        key = str(self._integ().get("watch_kind_extra_key") or "bili_watch_kind").strip()
        return bool(key and event.get_extra(key) == "batch")

    @filter.on_llm_request(priority=10)
    async def on_llm_request(self, event: AstrMessageEvent, req: Any) -> None:
        umo = str(getattr(event, "unified_msg_origin", "") or "")
        self._record_umo(umo)
        is_proactive = self._is_proactive_event(event)
        is_pet_origin = bool(event.get_extra("live2d_pet_origin"))
        if not self._should_mirror_umo(umo, is_proactive=is_proactive, is_pet_origin=is_pet_origin):
            return

        # 可选陪看插件静默批写（batch）：只轻竖耳看画面，不建桌宠发言状态
        if self._is_watch_batch_event(event):
            await self.server.broadcast({"type": "watch_react", "mood": "hype", "ear": "perk", "micro": "", "expressions": [], "sparkle": False})
            return

        self._ensure_event_send_tap(event)
        old_st = self._turn_states.get(id(event))
        if old_st is not None:
            self._cancel_pending_timers(old_st)
        self._turn_states[id(event)] = self._new_turn_state(umo)
        if self._is_watch_event(event):
            await self.server.broadcast({"type": "watch_react", "mood": "hype", "ear": "perk", "micro": "", "expressions": [], "sparkle": False})
            return
        think_exp = str((self.cfg.get("bridge") or {}).get("thinking_expression") or "加载")
        self.server.live_state["thinking"] = True
        await self.server.broadcast({"type": "thinking", "active": True, "expression": think_exp, "ear": "perk"})

    @filter.on_llm_response(priority=10)
    async def on_llm_response(self, event: AstrMessageEvent, resp: Any) -> None:
        if self._is_watch_batch_event(event):
            return
        umo = str(getattr(event, "unified_msg_origin", "") or "")
        self._record_umo(umo)
        is_proactive = self._is_proactive_event(event)
        is_pet_origin = bool(event.get_extra("live2d_pet_origin"))
        if not self._should_mirror_umo(umo, is_proactive=is_proactive, is_pet_origin=is_pet_origin):
            return

        raw_text = str(getattr(resp, "completion_text", "") or "").strip()
        if not raw_text:
            return
        self._ensure_event_send_tap(event)
        segments = pet_mapper.analyze_reply(raw_text, self.cfg)
        st = self._turn_states.setdefault(id(event), self._new_turn_state(umo))
        st["raw_text"] = raw_text
        st["segments"] = segments
        st["cursor"] = 0

    def _extract_audio_path(self, comp: Any) -> Path | None:
        if isinstance(comp, Record):
            raw = getattr(comp, "file", None) or getattr(comp, "path", None) or ""
        elif isinstance(comp, File):
            raw = getattr(comp, "file", None) or getattr(comp, "path", None) or ""
        else:
            return None
        s = str(raw or "").strip()
        if s.startswith("file:///"):
            s = s[8:]
        elif s.startswith("file://"):
            s = s[7:]
        if not s:
            return None
        p = Path(s)
        return p if p.exists() and p.is_file() else None

    async def _push_segment_to_pet(
        self,
        seg: dict[str, Any],
        *,
        audio_path: Path | None = None,
        source: str = "chat",
    ) -> None:
        payload = dict(seg)
        payload["source"] = source
        if audio_path is not None:
            audio_url = await asyncio.to_thread(self.server.register_audio, audio_path)
            if audio_url:
                payload["audio_url"] = audio_url
        self.server.live_state["thinking"] = False
        self.server.live_state["last_bubble"] = payload.get("display_text", "")
        await self.server.broadcast({"type": "speak_segment", "segment": payload})

    async def _observe_outgoing_chain(
        self, event: AstrMessageEvent, chain: list[Any], *, from_decorating: bool = False
    ) -> None:
        if not chain or not (self.cfg.get("basic") or {}).get("enable"):
            return
        st = self._turn_states.get(id(event))
        if st is None:
            umo = str(getattr(event, "unified_msg_origin", "") or "")
            if not self._should_mirror_umo(
                umo,
                is_proactive=self._is_proactive_event(event),
                is_pet_origin=bool(event.get_extra("live2d_pet_origin")),
            ):
                return
            st = self._new_turn_state(umo)
            self._turn_states[id(event)] = st

        # 防重入：on_decorating_result 与 event.send(result) 传同一条存活的 result.chain 时只推送一次
        # 用对象引用 `is` 而非 id(chain)，避免临时 list 释放后被 Python freelist 复用导致误去重
        if chain is st.get("decorated_chain_ref"):
            return

        source = (
            "watch"
            if self._is_watch_event(event)
            else ("desktop" if event.get_extra("live2d_pet_origin") else "chat")
        )
        st["last_source"] = source
        segs: list[dict[str, Any]] = st["segments"]
        integ = self._integ()
        tts_sync = bool(integ.get("enable_tts_sync", True))
        tts_wait = max(0.0, min(5.0, float(integ.get("tts_pair_wait_sec", 1.4))))

        # 提取本条 chain 内的有效音频（仅开启语音插件联动且未命中跳口型标记时捕获）与文字组件
        skip_audio = self._should_skip_tts_audio(event)
        items: list[tuple[str, Any]] = []
        for comp in chain:
            audio_p = self._extract_audio_path(comp) if (tts_sync and not skip_audio) else None
            if audio_p is not None:
                items.append(("audio", audio_p))
            elif isinstance(comp, Plain) and (comp.text or "").strip():
                items.append(("plain", (comp.text or "").strip()))
        if not items:
            return

        audio_items = [val for kind, val in items if kind == "audio"]
        plain_items = [val for kind, val in items if kind == "plain"]

        # 场景 A：单条 chain 内同时包含音频和文字（例如主动消息或关闭逐条发送）
        # 完整支持 voice_first / text_first / text_all_first，确保每段文字与对应音频严格绑定推送
        if audio_items and plain_items:
            await self._flush_pending_plain_now(st, source)
            await self._flush_pending_audio_now(st, source)
            st["saw_plain"] = True

            first_audio_pos = next(i for i, (k, _) in enumerate(items) if k == "audio")
            all_plains_before_audios = all(k == "plain" for k, _ in items[:first_audio_pos]) and all(
                k == "audio" for k, _ in items[first_audio_pos:]
            )
            if all_plains_before_audios and len(plain_items) > 1:
                # text_all_first：[Plain1, Plain2, ..., Audio1, Audio2, ...]
                pair_cnt = max(len(plain_items), len(audio_items))
                for idx in range(pair_cnt):
                    txt = plain_items[idx] if idx < len(plain_items) else None
                    ap = audio_items[idx] if idx < len(audio_items) else None
                    if txt is not None:
                        seg, st["cursor"] = pet_mapper.match_outgoing_segment(txt, segs, st["cursor"], self.cfg)
                        await self._push_segment_to_pet(seg, audio_path=ap, source=source)
                    elif ap is not None:
                        st["pending_audio"] = ap
                        await self._flush_pending_audio_now(st, source, count_as_audio_only=True)
                    st["dispatched"] += 1 if txt is not None else 0
                return

            # 交替模式：自动识别 text_first（Plain 在前）或 voice_first（Audio 在前）
            text_first_chain = items[0][0] == "plain" and len(items) >= 2 and items[1][0] == "audio"
            i = 0
            while i < len(items):
                k, v = items[i]
                if text_first_chain and k == "plain":
                    ap = items[i + 1][1] if (i + 1 < len(items) and items[i + 1][0] == "audio") else None
                    seg, st["cursor"] = pet_mapper.match_outgoing_segment(v, segs, st["cursor"], self.cfg)
                    await self._push_segment_to_pet(seg, audio_path=ap, source=source)
                    st["dispatched"] += 1
                    i += 2 if ap is not None else 1
                elif (not text_first_chain) and k == "audio":
                    if i + 1 < len(items) and items[i + 1][0] == "plain":
                        seg, st["cursor"] = pet_mapper.match_outgoing_segment(
                            items[i + 1][1], segs, st["cursor"], self.cfg
                        )
                        await self._push_segment_to_pet(seg, audio_path=v, source=source)
                        st["dispatched"] += 1
                        i += 2
                    else:
                        st["pending_audio"] = v
                        await self._flush_pending_audio_now(st, source, count_as_audio_only=True)
                        i += 1
                elif k == "plain":
                    seg, st["cursor"] = pet_mapper.match_outgoing_segment(v, segs, st["cursor"], self.cfg)
                    await self._push_segment_to_pet(seg, audio_path=None, source=source)
                    st["dispatched"] += 1
                    i += 1
                else:
                    st["pending_audio"] = v
                    await self._flush_pending_audio_now(st, source, count_as_audio_only=True)
                    i += 1
            return

        # 场景 B：逐条发送流（tts_gsv._send_pairs 每次仅发单条 Audio 或单条 Plain）或纯文字整链
        for kind, val in items:
            if kind == "audio":
                # text_first：若刚才暂存了待配对文字，立刻合并推送，保证音画同帧触发
                if st.get("pending_plain") is not None:
                    self._cancel_pending_plain_timer(st)
                    seg = st["pending_plain"]
                    st["pending_plain"] = None
                    st["pending_plain_ts"] = 0.0
                    await self._push_segment_to_pet(seg, audio_path=val, source=source)
                    st["dispatched"] += 1
                    continue

                # voice_first 或纯语音模式：若已有上一条待配对音频，先冲刷上一条，再暂存本条
                if st.get("pending_audio") is not None:
                    await self._flush_pending_audio_now(st, source, count_as_audio_only=True)
                st["pending_audio"] = val
                st["pending_audio_ts"] = time.time()
                if not from_decorating:
                    # 给足 QQ 发送文字 + 重试的配对窗口，避免 0.65s 误冲刷拆散音画
                    self._schedule_pending_audio_flush(st, source, delay=4.0)
                continue

            # kind == "plain"
            st["saw_plain"] = True
            seg, st["cursor"] = pet_mapper.match_outgoing_segment(val, segs, st["cursor"], self.cfg)

            # voice_first：若刚才暂存了待配对音频，立刻绑定推送，彻底对齐本句字幕与本条语音
            if st.get("pending_audio") is not None:
                self._cancel_pending_audio_timer(st)
                audio_to_use = st["pending_audio"]
                st["pending_audio"] = None
                st["pending_audio_ts"] = 0.0
                await self._push_segment_to_pet(seg, audio_path=audio_to_use, source=source)
                st["dispatched"] += 1
                continue

            # on_decorating_result 的纯文字整链，或关闭语音插件联动 / 配对等待为 0 时直接 0 延迟推送
            if from_decorating or (not tts_sync) or tts_wait <= 0.0:
                await self._flush_pending_plain_now(st, source)
                await self._push_segment_to_pet(seg, audio_path=None, source=source)
                st["dispatched"] += 1
                continue

            # 逐条发送中的纯文字：若前一条待配对文字还在，先冲刷前一条；暂存本条以等待可能紧随的 text_first 语音
            if st.get("pending_plain") is not None:
                await self._flush_pending_plain_now(st, source)
            st["pending_plain"] = seg
            st["pending_plain_ts"] = time.time()
            self._schedule_pending_plain_flush(st, source, delay=tts_wait)

    @filter.on_decorating_result(priority=-50)
    async def on_decorating_result(self, event: AstrMessageEvent) -> None:
        if self._is_ignored_cmd_event(event) or self._is_watch_batch_event(event):
            return
        umo = str(getattr(event, "unified_msg_origin", "") or "")
        if not self._should_mirror_umo(
            umo,
            is_proactive=self._is_proactive_event(event),
            is_pet_origin=bool(event.get_extra("live2d_pet_origin")),
        ):
            return
        result = event.get_result()
        chain = getattr(result, "chain", None) or []
        if not chain:
            return
        st = self._turn_states.get(id(event))
        if st and st.get("dispatched", 0) > 0:
            return
        await self._observe_outgoing_chain(event, chain, from_decorating=True)
        st = self._turn_states.get(id(event))
        if st is not None:
            st["decorated_chain_ref"] = chain
            source = str(st.get("last_source") or "chat")
            if st.get("pending_plain") is not None:
                await self._flush_pending_plain_now(st, source)
            if st.get("pending_audio") is not None:
                await self._flush_pending_audio_now(st, source, count_as_audio_only=True)

    @filter.after_message_sent()
    async def after_message_sent(self, event: AstrMessageEvent) -> None:
        if getattr(event, "_watch_dropped", False) or self._is_watch_batch_event(event):
            old = self._turn_states.pop(id(event), None)
            if old is not None:
                self._cancel_pending_timers(old)
            return
        st = self._turn_states.get(id(event))
        if st is not None:
            source = str(
                st.get("last_source")
                or (
                    "watch"
                    if self._is_watch_event(event)
                    else ("desktop" if event.get_extra("live2d_pet_origin") else "chat")
                )
            )
            now_ts = time.time()
            # 冲刷残留待配对项：仅在确认已发完（纯语音模式/无新文字，或等待已超短暂宽限）时立刻冲刷，
            # 避免 AstrBot 主管道在 tts_gsv 后台 _send_pairs 尚未发完时抢先冲断正在配对的 (Voice, Plain)
            if st.get("pending_plain") is not None:
                age = now_ts - float(st.get("pending_plain_ts") or 0.0)
                if age >= 0.45 or st.get("dispatched", 0) > 0:
                    await self._flush_pending_plain_now(st, source)
            if st.get("pending_audio") is not None:
                age = now_ts - float(st.get("pending_audio_ts") or 0.0)
                pure_voice_mode = (not st.get("saw_plain")) and (int(st.get("audio_only_flushes") or 0) > 0)
                if pure_voice_mode or age >= 1.5:
                    await self._flush_pending_audio_now(st, source, count_as_audio_only=True)

            # 若 tts_gsv 采用后台 _send_pairs，此时 dispatched 可能还未完成，稍后自动清理状态即可
            if (
                st.get("dispatched", 0) == 0
                and st.get("pending_audio") is None
                and st.get("pending_plain") is None
                and st.get("segments")
            ):
                has_send_oper = bool(getattr(event, "_has_send_oper", False))
                if not has_send_oper:
                    for seg in st["segments"]:
                        await self._push_segment_to_pet(seg, source=source)
                    st["dispatched"] += len(st["segments"])
            if self.server.live_state.get("thinking"):
                self.server.live_state["thinking"] = False
                await self.server.broadcast({"type": "thinking", "active": False})

        # 清理超过 3 分钟的旧 turn 状态
        now = time.time()
        for k in [eid for eid, v in self._turn_states.items() if now - float(v.get("created_at") or 0) > 180]:
            old = self._turn_states.pop(k, None)
            if old is not None:
                self._cancel_pending_timers(old)

    # ------------------------------------------------------------------ 桌宠直接发消息 → 主会话同轨

    async def _handle_desktop_chat(self, text: str) -> None:
        clean = (text or "").strip()
        if not clean:
            return

        umo = self._resolve_target_umo()
        think_exp = str((self.cfg.get("bridge") or {}).get("thinking_expression") or "加载")
        self.server.live_state["thinking"] = True
        await self.server.broadcast({"type": "thinking", "active": True, "expression": think_exp, "ear": "perk"})

        if umo and AstrBotMessage is not None and MessageSesion is not None:
            try:
                sess = MessageSesion.from_str(umo)
                platform = self.context.get_platform_inst(sess.platform_name)
                if platform is not None:
                    is_group = sess.message_type == MessageType.GROUP_MESSAGE
                    ev = PetBridgeMessageEvent(
                        plugin=self,
                        bound_umo=umo,
                        user_text=clean,
                        platform_meta=platform.meta(),
                        session_id=str(sess.session_id),
                        message_type=sess.message_type,
                        is_group=is_group,
                    )
                    eq = self.context.get_event_queue()
                    eq.put_nowait(ev)
                    logger.info(f"[live2d_pet] 桌宠消息已注入主会话 {umo}：{clean[:40]}")
                    return
            except Exception as e:  # noqa: BLE001
                logger.warning(f"[live2d_pet] 注入主会话失败，回退直连 LLM：{e}")

        # 兜底：若尚未绑定任何在线平台，直接调用当前 LLM 提供商并回复到桌面气泡
        try:
            prov = await self.context.get_using_provider_async(umo=umo or None)
            if prov is None:
                raise RuntimeError("未找到可用的 LLM 提供商")
            resp = await asyncio.wait_for(prov.text_chat(prompt=clean), timeout=45.0)
            reply_text = str(getattr(resp, "completion_text", "") or "").strip()
            if reply_text:
                segs = pet_mapper.analyze_reply(reply_text, self.cfg)
                for seg in segs:
                    await self._push_segment_to_pet(seg, source="desktop")
            else:
                await self.server.broadcast({"type": "thinking", "active": False})
        except Exception as e:  # noqa: BLE001
            self.server.live_state["thinking"] = False
            await self.server.broadcast({"type": "thinking", "active": False})
            await self._push_segment_to_pet(
                {
                    "display_text": f"呜……对话请求出错了：{e}",
                    "spoken_text": "",
                    "expressions": ["流冷汗"],
                    "gesture": "",
                    "hold_sec": 5.5,
                    "duration_hint": 0.0,
                },
                source="system",
            )

    async def _handle_desktop_drop_image(self, img_path: Path, orig_name: str) -> None:
        """桌面拖放图片投喂：注入绑定的主私聊会话，由大肥鱼看图并同轨回复。"""
        umo = self._resolve_target_umo()
        prompt = f"主人拖给你一张图片（{orig_name}），看看里面是什么并陪主人聊聊吧。"
        think_exp = str((self.cfg.get("bridge") or {}).get("thinking_expression") or "加载")
        self.server.live_state["thinking"] = True
        await self.server.broadcast({"type": "thinking", "active": True, "expression": think_exp, "ear": "perk"})

        if umo and AstrBotMessage is not None and MessageSesion is not None:
            try:
                sess = MessageSesion.from_str(umo)
                platform = self.context.get_platform_inst(sess.platform_name)
                if platform is not None:
                    is_group = sess.message_type == MessageType.GROUP_MESSAGE
                    img_comp = Image.fromFileSystem(str(img_path))
                    ev = PetBridgeMessageEvent(
                        plugin=self,
                        bound_umo=umo,
                        user_text=prompt,
                        platform_meta=platform.meta(),
                        session_id=str(sess.session_id),
                        message_type=sess.message_type,
                        is_group=is_group,
                        extra_components=[img_comp],
                    )
                    self.context.get_event_queue().put_nowait(ev)
                    logger.info(f"[live2d_pet] 桌面拖放图片已注入主会话 {umo}：{orig_name}")
                    return
            except Exception as e:  # noqa: BLE001
                logger.warning(f"[live2d_pet] 桌面拖放图片注入主会话失败：{e}")

        self.server.live_state["thinking"] = False
        await self.server.broadcast({"type": "thinking", "active": False})
        await self._push_segment_to_pet(
            {
                "display_text": f"收到图片《{orig_name}》啦！请先在侧边栏绑定一个在线 QQ 会话，我才能帮主人看图回复哦~",
                "spoken_text": "",
                "expressions": ["流冷汗"],
                "micro": "pout",
                "ear": "droop",
                "gesture": "",
                "hold_sec": 5.5,
                "duration_hint": 0.0,
            },
            source="system",
        )

    # ------------------------------------------------------------------ 桌宠前端反控回调

    async def _handle_client_action(self, data: dict[str, Any]) -> None:
        mtype = str(data.get("type") or "")
        if mtype == "window_rect":
            patch: dict[str, Any] = {"window": {}}
            for key in ("x", "y", "width", "height"):
                if key in data and isinstance(data[key], (int, float)):
                    patch["window"][key] = int(data[key])
            if "scale" in data and isinstance(data["scale"], (int, float)):
                patch["window"]["scale"] = round(float(data["scale"]), 3)
            if patch["window"]:
                self.cfg = pet_config.patch_config(self.data_dir, patch, self.cfg)
        elif mtype == "set_scale":
            win_patch: dict[str, Any] = {}
            if isinstance(data.get("scale"), (int, float)):
                win_patch["scale"] = round(float(data["scale"]), 3)
            if isinstance(data.get("offset_x"), (int, float)):
                win_patch["offset_x"] = round(float(data["offset_x"]), 1)
            if isinstance(data.get("offset_y"), (int, float)):
                win_patch["offset_y"] = round(float(data["offset_y"]), 1)
            if win_patch:
                self.cfg = pet_config.patch_config(self.data_dir, {"window": win_patch}, self.cfg)
        elif mtype == "set_framing":
            fm = str(data.get("framing") or "").strip()
            if fm in ("upper", "full", "closeup"):
                self.cfg = pet_config.patch_config(
                    self.data_dir,
                    {"window": {"framing": fm, "scale": 1.0, "offset_x": 0.0, "offset_y": 0.0}},
                    self.cfg,
                )
                await self.server.broadcast({"type": "state_sync", "config": self.cfg})
        elif mtype == "toggle_mute":
            cur = bool((self.cfg.get("audio") or {}).get("play_desktop_audio", True))
            val = bool(data["play_desktop_audio"]) if "play_desktop_audio" in data else (not cur)
            self.cfg = pet_config.patch_config(self.data_dir, {"audio": {"play_desktop_audio": val}}, self.cfg)
            await self.server.broadcast({"type": "state_sync", "config": self.cfg})
        elif mtype == "toggle_click_through":
            cur = bool((self.cfg.get("window") or {}).get("click_through_lock", False))
            val = bool(data["click_through_lock"]) if "click_through_lock" in data else (not cur)
            self.cfg = pet_config.patch_config(self.data_dir, {"window": {"click_through_lock": val}}, self.cfg)
            await self.server.broadcast({"type": "state_sync", "config": self.cfg})
        elif mtype == "toggle_expression":
            name = str(data.get("name") or "").strip()
            if name:
                mode = str(data.get("mode") or "toggle")
                await self.server.broadcast({"type": "expression_cmd", "name": name, "mode": mode})
        elif mtype == "toggle_gesture":
            gid = str(data.get("id") or "").strip()
            if gid:
                await self.server.broadcast({"type": "gesture_cmd", "id": gid, "enabled": data.get("enabled")})
        elif mtype == "clear_expressions":
            self.server.live_state["thinking"] = False
            await self.server.broadcast({"type": "clear_expressions"})
        elif mtype == "set_outfit":
            outfit_patch = data.get("outfit")
            if isinstance(outfit_patch, dict):
                old_outfit = self.cfg.get("outfit") or {}
                old_skin = str(old_outfit.get("skin") or "default")
                old_long = bool(old_outfit.get("skirt_short"))
                self.cfg = pet_config.patch_config(self.data_dir, {"outfit": outfit_patch}, self.cfg)
                new_outfit = self.cfg.get("outfit") or {}
                new_skin = str(new_outfit.get("skin") or "default")
                new_long = bool(new_outfit.get("skirt_short"))
                skins_list = self.model_cache.list_skins()
                skin_meta = next((s for s in skins_list if s.get("id") == new_skin), None)
                var_changed = (new_long != old_long) and bool(skin_meta and skin_meta.get("has_variants"))
                reload_model = (new_skin != old_skin) or ("skin" in outfit_patch) or var_changed
                if reload_model:
                    model_dir = (self.cfg.get("basic") or {}).get("model_dir") or ""
                    max_tex = int((self.cfg.get("performance") or {}).get("max_tex_size") or 2048)
                    variant = "long" if new_long else "short"
                    await asyncio.to_thread(self.model_cache.warm_texture_cache, model_dir, max_tex, new_skin, variant)
                await self.server.broadcast(
                    {
                        "type": "state_sync",
                        "config": self.cfg,
                        "skins": skins_list,
                        "reload_model": reload_model,
                    }
                )
        elif mtype == "set_companion":
            comp_patch = data.get("companion")
            if isinstance(comp_patch, dict):
                self.cfg = pet_config.patch_config(self.data_dir, {"companion": comp_patch}, self.cfg)
                await self.server.broadcast({"type": "state_sync", "config": self.cfg})
        elif mtype == "host_quit":
            self.cfg = pet_config.patch_config(self.data_dir, {"basic": {"enable": False}}, self.cfg)
            await asyncio.to_thread(self.host_mgr.stop)
            logger.info("[live2d_pet] 桌面端已退出，总开关自动置为关闭")

    # ------------------------------------------------------------------ 聊天开关命令

    @filter.command("打开桌宠", alias={"开启桌宠", "启动桌宠"}, desc="打开大肥鱼桌宠")
    async def cmd_pet_on(self, event: AstrMessageEvent):
        event.set_extra("live2d_pet_cmd", True)
        self.cfg = pet_config.patch_config(self.data_dir, {"basic": {"enable": True}}, self.cfg)
        await self._boot_desktop_pet()
        yield event.plain_result("大肥鱼桌宠已启动。可在 AstrBot 侧边栏「大肥鱼桌宠」里切换表情、穿搭与性能档位。")
        event.stop_event()

    @filter.command("关闭桌宠", alias={"关掉桌宠", "停止桌宠"}, desc="关闭大肥鱼桌宠并释放全部内存显存")
    async def cmd_pet_off(self, event: AstrMessageEvent):
        event.set_extra("live2d_pet_cmd", True)
        self.cfg = pet_config.patch_config(self.data_dir, {"basic": {"enable": False}}, self.cfg)
        await asyncio.to_thread(self.host_mgr.stop)
        yield event.plain_result("大肥鱼桌宠已彻底关闭，桌面进程已释放（0 占用）。")
        event.stop_event()

    @filter.command("桌宠状态", desc="查看大肥鱼桌宠运行状态")
    async def cmd_pet_status(self, event: AstrMessageEvent):
        event.set_extra("live2d_pet_cmd", True)
        running = await asyncio.to_thread(self.host_mgr.is_running)
        ls = self.server.live_state
        perf = self.cfg.get("performance") or {}
        yield event.plain_result(
            f"大肥鱼桌宠：{'运行中' if running else '已关闭'} | "
            f"连接={'在线' if ls.get('desktop_connected') else '离线'} | "
            f"FPS={ls.get('fps', 0)} | 贴图档={perf.get('max_tex_size', 2048)}px"
        )
        event.stop_event()

    # ------------------------------------------------------------------ 侧边栏 Web API

    def _get_preview_b64_sync(self, scan: dict[str, Any]) -> str:
        rel = scan.get("preview_file") or ""
        if not scan.get("ok") or not rel:
            return ""
        path = self.model_cache.resolve_model_file(scan["model_dir"], rel)
        if not path or not path.exists():
            return ""
        sig = f"{path}|{path.stat().st_mtime_ns}"
        if self._preview_b64_cache[0] == sig:
            return self._preview_b64_cache[1]
        data = base64.b64encode(path.read_bytes()).decode("ascii")
        uri = f"data:image/png;base64,{data}"
        self._preview_b64_cache = (sig, uri)
        return uri

    async def api_state(self):
        lite = str((request.query or {}).get("lite") or "").strip().lower() in ("1", "true", "yes")
        basic = self.cfg.get("basic") or {}
        model_dir = basic.get("model_dir") or ""
        self.model_cache.set_skins_dir(str(basic.get("skins_dir") or ""))
        scan = await asyncio.to_thread(self.model_cache.scan, model_dir)
        host_running = await asyncio.to_thread(self.host_mgr.is_running)
        host_pid = await asyncio.to_thread(self.host_mgr.current_pid)
        max_tex = int((self.cfg.get("performance") or {}).get("max_tex_size") or 2048)
        est_vram = self.model_cache.estimate_vram_mb(model_dir, max_tex) if scan.get("ok") else 0.0
        umos = await asyncio.to_thread(self._list_db_umos_sync, 20)
        preview_data_uri = "" if lite else await asyncio.to_thread(self._get_preview_b64_sync, scan)

        return json_response(
            {
                "plugin": {"name": PLUGIN_NAME, "version": PLUGIN_VERSION},
                "detected_plugins": self._detect_partner_plugins(),
                "config": self.cfg,
                "presets": pet_config.PERF_PRESETS,
                "skins": self.model_cache.list_skins(),
                "micro_catalog": pet_config.MICRO_EXPRESSION_CATALOG,
                "ear_catalog": pet_config.EAR_ACTION_CATALOG,
                "host": {
                    "exists": self.host_mgr.exe_path.exists(),
                    "exe_path": str(self.host_mgr.exe_path),
                    "running": host_running,
                    "pid": host_pid,
                    "server_port": self.server.port,
                    "pet_url": self.server.pet_url,
                    "preview_url": self.server.preview_url,
                },
                "live_state": self.server.live_state,
                "model": {
                    "ok": bool(scan.get("ok")),
                    "error": scan.get("error", ""),
                    "model_dir": scan.get("model_dir", model_dir),
                    "model_name": scan.get("model_name", ""),
                    "moc_version": scan.get("moc_version", 0),
                    "moc_size_mb": scan.get("moc_size_mb", 0),
                    "texture_count": len(scan.get("textures") or []),
                    "raw_vram_mb": scan.get("raw_vram_mb", 0),
                    "est_vram_mb": est_vram,
                    "expressions": [
                        {"name": e["name"], "label": e["label"]}
                        for e in (scan.get("expressions") or [])
                    ],
                    "gestures": scan.get("gestures") or [],
                    "extra_motions": scan.get("extra_motions") or [],
                    "outfits": [
                        {"name": e["name"], "label": e["label"]}
                        for e in (scan.get("outfits") or [])
                    ],
                    "preview_data_uri": preview_data_uri,
                    "preview_omitted": lite,
                },
                "sessions": {
                    "resolved_umo": self._resolve_target_umo(),
                    "candidates": umos,
                },
            }
        )

    async def api_save_config(self):
        body = await request.json(default={})
        if not isinstance(body, dict):
            return error_response("配置补丁必须是 JSON 对象", 400)
        patch = body.get("patch") if isinstance(body.get("patch"), dict) else body

        old_enable = bool((self.cfg.get("basic") or {}).get("enable"))
        old_tex = int((self.cfg.get("performance") or {}).get("max_tex_size") or 2048)
        old_power = str((self.cfg.get("performance") or {}).get("power_preference") or "low-power")
        old_model = str((self.cfg.get("basic") or {}).get("model_dir") or "")
        old_skins_dir = str((self.cfg.get("basic") or {}).get("skins_dir") or "")
        old_skin = str((self.cfg.get("outfit") or {}).get("skin") or "default")
        old_long = bool((self.cfg.get("outfit") or {}).get("skirt_short"))
        old_framing = str((self.cfg.get("window") or {}).get("framing") or "upper")

        # 切换取景方式且未显式指定缩放时，自动归位 scale/offset，防止沿用旧取景缩放错位
        win_patch = patch.get("window") if isinstance(patch.get("window"), dict) else None
        if win_patch is not None and "framing" in win_patch and win_patch.get("framing") != old_framing:
            win_patch = dict(win_patch)
            if "scale" not in win_patch:
                win_patch["scale"] = 1.0
            if "offset_x" not in win_patch:
                win_patch["offset_x"] = 0.0
            if "offset_y" not in win_patch:
                win_patch["offset_y"] = 0.0
            patch = dict(patch)
            patch["window"] = win_patch

        self.cfg = pet_config.patch_config(self.data_dir, patch, self.cfg)
        new_enable = bool((self.cfg.get("basic") or {}).get("enable"))
        new_tex = int((self.cfg.get("performance") or {}).get("max_tex_size") or 2048)
        new_power = str((self.cfg.get("performance") or {}).get("power_preference") or "low-power")
        new_model = str((self.cfg.get("basic") or {}).get("model_dir") or "")
        new_skins_dir = str((self.cfg.get("basic") or {}).get("skins_dir") or "")
        self.model_cache.set_skins_dir(new_skins_dir)
        new_skin = str((self.cfg.get("outfit") or {}).get("skin") or "default")
        new_long = bool((self.cfg.get("outfit") or {}).get("skirt_short"))
        skins_list = self.model_cache.list_skins()
        skin_meta = next((s for s in skins_list if s.get("id") == new_skin), None)
        if new_skin != "default" and skin_meta is None:
            # 若切换皮肤目录后原皮肤不存在，自动安全回退到 default 防贴图缺失
            new_skin = "default"
            self.cfg = pet_config.patch_config(self.data_dir, {"outfit": {"skin": "default"}}, self.cfg)
        var_changed = (new_long != old_long) and bool(skin_meta and skin_meta.get("has_variants"))

        host_res: dict[str, Any] = {}
        if new_enable != old_enable:
            if new_enable:
                await self._boot_desktop_pet()
                host_res = {"action": "started"}
            else:
                host_res = await asyncio.to_thread(self.host_mgr.stop)

        need_reload = (
            (new_tex != old_tex)
            or (new_model != old_model)
            or (new_skins_dir != old_skins_dir)
            or (new_skin != old_skin)
            or var_changed
        )
        need_host_restart = (new_power != old_power) and (new_enable == old_enable) and new_enable
        if need_reload:
            await asyncio.to_thread(self.model_cache.scan, new_model, True)
            variant = "long" if new_long else "short"
            await asyncio.to_thread(self.model_cache.warm_texture_cache, new_model, new_tex, new_skin, variant)

        await self.server.broadcast(
            {
                "type": "state_sync",
                "config": self.cfg,
                "skins": skins_list,
                "reload_model": need_reload,
            }
        )
        return json_response(
            {
                "ok": True,
                "config": self.cfg,
                "host": host_res,
                "reload_model": need_reload,
                "need_host_restart": need_host_restart,
            }
        )

    async def api_control(self):
        body = await request.json(default={})
        action = str((body or {}).get("action") or "").strip()

        if action == "start_host":
            self.cfg = pet_config.patch_config(self.data_dir, {"basic": {"enable": True}}, self.cfg)
            outfit = self.cfg.get("outfit") or {}
            model_dir = (self.cfg.get("basic") or {}).get("model_dir") or ""
            max_tex = int((self.cfg.get("performance") or {}).get("max_tex_size") or 2048)
            skin_id = str(outfit.get("skin") or "default")
            variant = "long" if outfit.get("skirt_short") else "short"
            await asyncio.to_thread(self.model_cache.warm_texture_cache, model_dir, max_tex, skin_id, variant)
            res = await asyncio.to_thread(self.host_mgr.start, self.server.pet_url, self.cfg)
            return json_response({"ok": bool(res.get("ok")), "result": res, "config": self.cfg})

        if action == "stop_host":
            self.cfg = pet_config.patch_config(self.data_dir, {"basic": {"enable": False}}, self.cfg)
            res = await asyncio.to_thread(self.host_mgr.stop)
            return json_response({"ok": True, "result": res, "config": self.cfg})

        if action == "restart_host":
            await asyncio.to_thread(self.host_mgr.stop)
            await asyncio.sleep(0.25)
            self.cfg = pet_config.patch_config(self.data_dir, {"basic": {"enable": True}}, self.cfg)
            res = await asyncio.to_thread(self.host_mgr.start, self.server.pet_url, self.cfg)
            return json_response({"ok": bool(res.get("ok")), "result": res})

        if action == "expression":
            name = str(body.get("name") or "").strip()
            mode = str(body.get("mode") or "toggle")
            await self.server.broadcast({"type": "expression_cmd", "name": name, "mode": mode})
            return json_response({"ok": True})

        if action == "micro":
            mid = str(body.get("id") or "").strip()
            mode = str(body.get("mode") or "toggle")
            await self.server.broadcast({"type": "micro_cmd", "id": mid, "mode": mode})
            return json_response({"ok": True})

        if action == "ear":
            eid = str(body.get("id") or "").strip()
            await self.server.broadcast({"type": "ear_cmd", "id": eid})
            return json_response({"ok": True})

        if action == "sparkle":
            await self.server.broadcast({"type": "sparkle_cmd", "duration": float(body.get("duration") or 3.2)})
            return json_response({"ok": True})

        if action == "wind_gust":
            await self.server.broadcast({"type": "wind_gust_cmd"})
            reaction = pet_mapper.pick_touch_reaction("wind", kind="gust")
            self.server.live_state["last_bubble"] = reaction["display_text"]
            await self.server.broadcast({"type": "speak_segment", "segment": reaction})
            return json_response({"ok": True})

        if action == "pull_ahoge":
            outfit = self.cfg.get("outfit") or {}
            cur_skin = str(outfit.get("skin") or "default")
            skin_meta = next((s for s in self.model_cache.list_skins() if s.get("id") == cur_skin), None)
            auto_hidden = bool(skin_meta and skin_meta.get("auto_hide_ahoge")) and not bool(outfit.get("hide_headdress"))
            await self.server.broadcast({"type": "pull_ahoge_cmd"})
            if not bool(outfit.get("hide_ahoge")) and not auto_hidden:
                reaction = pet_mapper.pick_touch_reaction("ahoge", kind="pull")
                self.server.live_state["last_bubble"] = reaction["display_text"]
                await self.server.broadcast({"type": "speak_segment", "segment": reaction})
            return json_response({"ok": True})

        if action == "daze":
            enable = body.get("enable")
            await self.server.broadcast({"type": "daze_cmd", "enable": enable})
            return json_response({"ok": True})

        if action == "pomodoro":
            mode = str(body.get("mode") or "toggle")
            mins = int(body.get("minutes") or (self.cfg.get("companion") or {}).get("pomodoro_minutes") or 25)
            await self.server.broadcast({"type": "pomodoro_cmd", "mode": mode, "minutes": mins})
            return json_response({"ok": True})

        if action == "clear_expressions":
            self.server.live_state["thinking"] = False
            await self.server.broadcast({"type": "clear_expressions"})
            return json_response({"ok": True})

        if action == "gesture":
            gid = str(body.get("id") or "").strip()
            enabled = body.get("enabled")
            await self.server.broadcast({"type": "gesture_cmd", "id": gid, "enabled": enabled})
            return json_response({"ok": True})

        if action == "motion":
            group = str(body.get("group") or "").strip()
            await self.server.broadcast({"type": "motion_cmd", "group": group})
            return json_response({"ok": True})

        if action == "outfit":
            outfit_patch = body.get("outfit")
            if isinstance(outfit_patch, dict):
                old_outfit = self.cfg.get("outfit") or {}
                old_skin = str(old_outfit.get("skin") or "default")
                old_long = bool(old_outfit.get("skirt_short"))
                self.cfg = pet_config.patch_config(self.data_dir, {"outfit": outfit_patch}, self.cfg)
                new_outfit = self.cfg.get("outfit") or {}
                new_skin = str(new_outfit.get("skin") or "default")
                new_long = bool(new_outfit.get("skirt_short"))
                skins_list = self.model_cache.list_skins()
                skin_meta = next((s for s in skins_list if s.get("id") == new_skin), None)
                var_changed = (new_long != old_long) and bool(skin_meta and skin_meta.get("has_variants"))
                reload_model = (new_skin != old_skin) or ("skin" in outfit_patch) or var_changed
                if reload_model:
                    model_dir = (self.cfg.get("basic") or {}).get("model_dir") or ""
                    max_tex = int((self.cfg.get("performance") or {}).get("max_tex_size") or 2048)
                    variant = "long" if new_long else "short"
                    await asyncio.to_thread(self.model_cache.warm_texture_cache, model_dir, max_tex, new_skin, variant)
                await self.server.broadcast(
                    {
                        "type": "state_sync",
                        "config": self.cfg,
                        "skins": skins_list,
                        "reload_model": reload_model,
                    }
                )
            return json_response({"ok": True, "outfit": self.cfg.get("outfit")})

        if action == "reset_pos":
            self.cfg = pet_config.patch_config(
                self.data_dir,
                {"window": {"x": -1, "y": -1, "scale": 1.0, "offset_x": 0.0, "offset_y": 0.0}},
                self.cfg,
            )
            await self.server.broadcast({"type": "window_cmd", "cmd": "reset_pos", "config": self.cfg})
            return json_response({"ok": True})

        if action == "test_speak":
            sample = str(body.get("text") or "[害羞·强]哼，才不是特意在等你测试呢！【抚胸】").strip()
            segs = pet_mapper.analyze_reply(sample, self.cfg)
            for seg in segs:
                await self._push_segment_to_pet(seg, source="test")
            return json_response({"ok": True, "segments": segs})

        if action == "warm_cache":
            outfit = self.cfg.get("outfit") or {}
            model_dir = (self.cfg.get("basic") or {}).get("model_dir") or ""
            max_tex = int(body.get("max_tex_size") or (self.cfg.get("performance") or {}).get("max_tex_size") or 2048)
            skin_id = str(outfit.get("skin") or "default")
            variant = "long" if outfit.get("skirt_short") else "short"
            res = await asyncio.to_thread(self.model_cache.warm_texture_cache, model_dir, max_tex, skin_id, variant)
            return json_response({"ok": bool(res.get("ok")), "result": res})

        if action == "rescan_model":
            basic = self.cfg.get("basic") or {}
            model_dir = basic.get("model_dir") or ""
            self.model_cache.set_skins_dir(str(basic.get("skins_dir") or ""))
            scan = await asyncio.to_thread(self.model_cache.scan, model_dir, True)
            skins_list = self.model_cache.list_skins()
            await self.server.broadcast(
                {"type": "state_sync", "config": self.cfg, "skins": skins_list, "reload_model": False}
            )
            return json_response(
                {
                    "ok": bool(scan.get("ok")),
                    "model_name": scan.get("model_name", ""),
                    "error": scan.get("error", ""),
                    "skins_count": len(skins_list),
                }
            )

        return error_response(f"未知操作：{action}", 400)
