"""Live2D 模型资产扫描、VTS 快捷键解析、运行时 model3.json 动态组装与贴图降采样缓存。"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Any
from urllib.parse import quote

try:
    from PIL import Image
except Exception:  # noqa: BLE001
    Image = None  # type: ignore[assignment]

# 明确定义大肥鱼手势配对（开 / 关 motion3），其它模型自动按命名退化为通用动画列表
GESTURE_PAIRS: list[dict[str, str]] = [
    {
        "id": "hand_chest",
        "label": "抚胸手",
        "open_file": "默认手切举手.motion3.json",
        "close_file": "举手切默认手.motion3.json",
    },
    {
        "id": "point_finger",
        "label": "竖食指",
        "open_file": "竖手指切出来动画.motion3.json",
        "close_file": "竖手指切回默认.motion3.json",
    },
    {
        "id": "foxtail",
        "label": "狗尾草",
        "open_file": "狗尾草切换出来.motion3.json",
        "close_file": "狗尾草切回默认手.motion3.json",
    },
]

OUTFIT_EXP_NAMES = {
    "裙子切换",
    "体型1",
    "体型2",
    "默认体型",
    "胸口衣服",
    "脱鞋",
    "尾巴开关",
    "黑框眼镜",
    "单片眼镜",
    "竖食指开",
    "竖食指关",
}

EXPRESSION_DISPLAY_LABELS: dict[str, str] = {
    "黑脸": "黑脸",
    "流泪": "流泪",
    "圈圈眼": "圈圈眼",
    "爱心眼": "爱心眼",
    "＞＜": "＞＜眼",
    "屑屑眼": "屑屑眼",
    "脸红": "脸红",
    "加载": "加载中",
    "兔牙": "兔牙",
    "钢盆": "大钢盆",
    "流冷汗": "流冷汗",
    "前倾": "凑近前倾",
    "黑框眼镜": "黑框眼镜",
    "单片眼镜": "单片眼镜",
}


class ModelCache:
    """扫描任意 Cubism 4/5 模型目录并生成低显存贴图缓存（只读原目录，绝不修改源文件）。"""

    def __init__(self, data_dir: Path, plugin_dir: Path | None = None, skins_dir: str = ""):
        self.data_dir = data_dir
        self.plugin_dir = plugin_dir
        self._custom_skins_dir = str(skins_dir or "").strip()
        self.tex_cache_root = data_dir / "tex_cache"
        self.tex_cache_root.mkdir(parents=True, exist_ok=True)
        self._scan_cache: dict[str, dict[str, Any]] = {}

    def set_skins_dir(self, skins_dir: str) -> None:
        self._custom_skins_dir = str(skins_dir or "").strip()

    def _skin_roots(self, skins_dir: str | None = None) -> list[Path]:
        roots: list[Path] = []
        custom = str(self._custom_skins_dir if skins_dir is None else skins_dir).strip()
        if custom:
            cp = Path(custom)
            if cp not in roots:
                roots.append(cp)
        for cand in (
            self.data_dir / "skins",
            (self.plugin_dir / "skins") if self.plugin_dir is not None else None,
        ):
            if cand is not None and cand not in roots:
                roots.append(cand)
        return roots

    def _iter_skin_manifests(self, skins_dir: str | None = None) -> list[Path]:
        """收集全部皮肤包 manifest（同时兼容「皮肤总目录（内含多个子目录/skin.json）」与「单个皮肤目录（直接含 skin.json）」）。"""
        manifests: list[Path] = []
        seen_paths: set[Path] = set()
        for root in self._skin_roots(skins_dir):
            if not root.exists() or not root.is_dir():
                continue
            direct = root / "skin.json"
            if direct.is_file():
                rp = direct.resolve()
                if rp not in seen_paths:
                    seen_paths.add(rp)
                    manifests.append(direct)
            for mf in sorted(root.glob("*/skin.json")):
                rp = mf.resolve()
                if rp not in seen_paths:
                    seen_paths.add(rp)
                    manifests.append(mf)
            for mf in sorted(root.glob("*/*/skin.json")):
                rp = mf.resolve()
                if rp not in seen_paths:
                    seen_paths.add(rp)
                    manifests.append(mf)
        return manifests

    def _find_skin_dir(self, skin_id: str, skins_dir: str | None = None) -> Path | None:
        sid = str(skin_id or "default").strip()
        if not sid or sid == "default":
            return None
        for mf in self._iter_skin_manifests(skins_dir):
            try:
                raw = json.loads(mf.read_text(encoding="utf-8"))
                cur_id = str(raw.get("id") or mf.parent.name).strip()
            except Exception:
                cur_id = mf.parent.name
            if cur_id == sid or mf.parent.name == sid:
                return mf.parent.resolve()
        return None

    def list_skins(self, skins_dir: str | None = None) -> list[dict[str, Any]]:
        """发现全部可用贴图皮肤包（永不改动原始模型目录）。"""
        skins: list[dict[str, Any]] = [
            {
                "id": "default",
                "label": "原版深蓝女仆",
                "description": "官方原版精模贴图",
                "auto_hide_ahoge": False,
                "has_variants": False,
                "variant_params": {},
            },
        ]
        seen = {"default"}
        for mf in self._iter_skin_manifests(skins_dir):
            try:
                raw = json.loads(mf.read_text(encoding="utf-8"))
                sid = str(raw.get("id") or mf.parent.name).strip()
                if not sid or sid in seen:
                    continue
                seen.add(sid)
                attachments: list[dict[str, Any]] = []
                for att in (raw.get("attachments") or []):
                    if not isinstance(att, dict):
                        continue
                    img_rel = str(att.get("image") or "").strip()
                    if not img_rel:
                        continue
                    cand = (mf.parent / img_rel).resolve()
                    try:
                        cand.relative_to(mf.parent.resolve())
                    except ValueError:
                        continue
                    if not (cand.exists() and cand.is_file()):
                        continue
                    st = cand.stat()
                    item = dict(att)
                    item["image"] = img_rel.replace("\\", "/")
                    item["ver"] = f"{st.st_mtime_ns}_{st.st_size}"
                    attachments.append(item)
                param_clamps: dict[str, list[float]] = {}
                raw_clamps = raw.get("param_clamps")
                if isinstance(raw_clamps, dict):
                    for pid, bounds in raw_clamps.items():
                        if (
                            isinstance(pid, str)
                            and pid.strip()
                            and isinstance(bounds, (list, tuple))
                            and len(bounds) == 2
                        ):
                            try:
                                lo, hi = float(bounds[0]), float(bounds[1])
                                if lo <= hi:
                                    param_clamps[pid.strip()] = [lo, hi]
                            except (TypeError, ValueError):
                                continue
                variant_params: dict[str, dict[str, float]] = {}
                raw_vp = raw.get("variant_params")
                if isinstance(raw_vp, dict):
                    for vk, vmap in raw_vp.items():
                        if not isinstance(vk, str) or not isinstance(vmap, dict):
                            continue
                        clean_vmap: dict[str, float] = {}
                        for pid, val in vmap.items():
                            if isinstance(pid, str) and pid.strip():
                                try:
                                    clean_vmap[pid.strip()] = float(val)
                                except (TypeError, ValueError):
                                    continue
                        if clean_vmap:
                            variant_params[vk.strip()] = clean_vmap
                has_variants = isinstance(raw.get("variant_overrides"), dict) and bool(raw.get("variant_overrides"))
                skins.append({
                    "id": sid,
                    "label": str(raw.get("label") or sid),
                    "description": str(raw.get("description") or ""),
                    "attachments": attachments,
                    "param_clamps": param_clamps,
                    "auto_hide_ahoge": bool(raw.get("auto_hide_ahoge", False)),
                    "has_variants": has_variants,
                    "variant_params": variant_params,
                })
            except Exception:
                continue
        return skins

    def resolve_skin_asset(self, skin_id: str, rel: str, skins_dir: str | None = None) -> Path | None:
        """安全解析皮肤包内的独立挂件资源（如头部挂件 PNG）。"""
        sid = str(skin_id or "default").strip()
        if not sid or sid == "default":
            return None
        rel_norm = str(rel or "").replace("\\", "/").lstrip("/")
        if not rel_norm or ".." in Path(rel_norm).parts:
            return None
        skin_dir = self._find_skin_dir(sid, skins_dir)
        if skin_dir is None:
            return None
        cand = (skin_dir / rel_norm).resolve()
        try:
            cand.relative_to(skin_dir)
        except ValueError:
            return None
        return cand if (cand.exists() and cand.is_file()) else None

    def resolve_skin_override(
        self, skin_id: str, rel: str, variant: str = "", skins_dir: str | None = None
    ) -> Path | None:
        sid = str(skin_id or "default").strip()
        if not sid or sid == "default":
            return None
        fname = Path(rel).name
        rel_norm = rel.replace("\\", "/")
        var = str(variant or "").strip()
        skin_dir = self._find_skin_dir(sid, skins_dir)
        if skin_dir is None:
            return None
        mf = skin_dir / "skin.json"
        if not mf.exists():
            return None
        try:
            raw = json.loads(mf.read_text(encoding="utf-8"))
            mapped = None
            if var:
                v_all = raw.get("variant_overrides")
                if isinstance(v_all, dict) and isinstance(v_all.get(var), dict):
                    v_ov = v_all[var]
                    mapped = v_ov.get(rel_norm) or v_ov.get(fname)
            if not mapped:
                overrides = raw.get("overrides") or {}
                mapped = overrides.get(rel_norm) or overrides.get(fname)
            if not mapped:
                return None
            cand = (skin_dir / str(mapped)).resolve()
            cand.relative_to(skin_dir)
            if cand.exists() and cand.is_file():
                return cand
        except Exception:
            return None
        return None

    @staticmethod
    def _safe_rel(model_dir: Path, rel: str) -> Path | None:
        if not rel or rel.startswith(("/", "\\")) or ".." in Path(rel).parts:
            return None
        base = model_dir.resolve()
        candidate = (base / rel).resolve()
        try:
            candidate.relative_to(base)
        except ValueError:
            return None
        return candidate if candidate.exists() and candidate.is_file() else None

    def resolve_model_file(self, model_dir_str: str, rel: str) -> Path | None:
        model_dir = Path(model_dir_str)
        if not model_dir.exists() or not model_dir.is_dir():
            return None
        return self._safe_rel(model_dir, rel)

    def _auto_discover_model_dir(self) -> Path | None:
        """当用户留空 model_dir 时，自动探测 data_dir/models 与 plugin_dir/models 下的 .model3.json。"""
        bases = [self.data_dir / "models"]
        if self.plugin_dir is not None:
            bases.append(self.plugin_dir / "models")
        for base in bases:
            if not base.exists() or not base.is_dir():
                continue
            direct = sorted(base.glob("*.model3.json"))
            if direct:
                return direct[0].parent
            nested = sorted(base.glob("*/*.model3.json"))
            if nested:
                return nested[0].parent
            deep = sorted(base.glob("*/*/*.model3.json"))
            if deep:
                return deep[0].parent
        return None

    def scan(self, model_dir_str: str, force: bool = False) -> dict[str, Any]:
        key = str(model_dir_str or "").strip()
        if not force and key in self._scan_cache:
            return self._scan_cache[key]

        model_dir = Path(key) if key else self._auto_discover_model_dir()
        if model_dir is None or not model_dir.exists() or not model_dir.is_dir():
            hint = (
                "尚未设置 Live2D 模型目录：请下载模型包后在侧边栏「模型与皮肤路径」填入包含 .model3.json 的目录"
                if not key
                else f"模型目录不存在：{key}"
            )
            return {
                "ok": False,
                "error": hint,
                "model_dir": key,
                "expressions": [],
                "gestures": [],
                "extra_motions": [],
                "outfits": [],
                "textures": [],
            }

        model3_files = sorted(model_dir.glob("*.model3.json"))
        if not model3_files:
            # 容错：若用户填了父目录（如解压后的外层文件夹），自动向下搜两层
            sub_hits = sorted(model_dir.glob("*/*.model3.json")) or sorted(model_dir.glob("*/*/*.model3.json"))
            if sub_hits:
                model_dir = sub_hits[0].parent
                model3_files = [sub_hits[0]]
        if not model3_files:
            return {
                "ok": False,
                "error": f"目录中未找到 .model3.json：{key}",
                "model_dir": str(model_dir),
                "expressions": [],
                "gestures": [],
                "extra_motions": [],
                "outfits": [],
                "textures": [],
            }

        model3_path = model3_files[0]
        raw_model3 = json.loads(model3_path.read_text(encoding="utf-8"))
        refs = raw_model3.get("FileReferences") or {}
        moc_rel = str(refs.get("Moc") or "")
        moc_path = model_dir / moc_rel if moc_rel else None
        moc_version = 0
        moc_size_mb = 0.0
        if moc_path and moc_path.exists():
            hdr = moc_path.read_bytes()[:8]
            if hdr[:4] == b"MOC3" and len(hdr) >= 5:
                moc_version = int(hdr[4])
            moc_size_mb = round(moc_path.stat().st_size / (1024 * 1024), 2)

        # 扫描贴图尺寸与原始显存估算
        textures: list[dict[str, Any]] = []
        raw_vram_mb = 0.0
        for rel in refs.get("Textures") or []:
            tpath = model_dir / rel
            w, h = 0, 0
            size_mb = 0.0
            if tpath.exists():
                size_mb = round(tpath.stat().st_size / (1024 * 1024), 2)
                if Image is not None:
                    try:
                        with Image.open(tpath) as im:
                            w, h = im.size
                    except Exception:
                        pass
            raw_vram_mb += (w * h * 4) / (1024 * 1024)
            textures.append({"rel": rel.replace("\\", "/"), "width": w, "height": h, "size_mb": size_mb})

        # 扫描所有 .exp3.json（包含 Exp3/ 与根目录）
        exp_map: dict[str, dict[str, Any]] = {}
        for f in sorted(model_dir.rglob("*.exp3.json")):
            rel = f.relative_to(model_dir).as_posix()
            name = f.name[:-len(".exp3.json")]
            params: list[dict[str, Any]] = []
            try:
                data = json.loads(f.read_text(encoding="utf-8"))
                params = data.get("Parameters") or []
            except Exception:
                params = []
            exp_map[name] = {
                "name": name,
                "label": EXPRESSION_DISPLAY_LABELS.get(name, name),
                "file": rel,
                "is_outfit": name in OUTFIT_EXP_NAMES,
                "parameters": params,
            }

        # 扫描所有 .motion3.json
        motion_by_filename: dict[str, dict[str, Any]] = {}
        for f in sorted(model_dir.rglob("*.motion3.json")):
            rel = f.relative_to(model_dir).as_posix()
            dur = 0.0
            loop = False
            try:
                mdata = json.loads(f.read_text(encoding="utf-8"))
                meta = mdata.get("Meta") or {}
                dur = round(float(meta.get("Duration") or 0.0), 2)
                loop = bool(meta.get("Loop", False))
            except Exception:
                pass
            motion_by_filename[f.name] = {
                "name": f.name[:-len(".motion3.json")],
                "filename": f.name,
                "file": rel,
                "duration": dur,
                "loop": loop,
            }

        # 组装配对手势（狗尾草 / 抚胸手 / 竖食指）与独立动画
        gestures: list[dict[str, Any]] = []
        used_motions: set[str] = set()
        for pair in GESTURE_PAIRS:
            open_m = motion_by_filename.get(pair["open_file"])
            close_m = motion_by_filename.get(pair["close_file"])
            if open_m and close_m:
                gestures.append({
                    "id": pair["id"],
                    "label": pair["label"],
                    "open_file": open_m["file"],
                    "close_file": close_m["file"],
                    "open_name": open_m["name"],
                    "close_name": close_m["name"],
                    "duration": open_m["duration"],
                })
                used_motions.add(pair["open_file"])
                used_motions.add(pair["close_file"])

        idle_motion = motion_by_filename.get("IDLE.motion3.json")
        if idle_motion:
            used_motions.add("IDLE.motion3.json")

        extra_motions = [
            m for fname, m in motion_by_filename.items() if fname not in used_motions
        ]

        # 静态立绘预览图（优先与模型同名的 .png）
        preview_rel = ""
        stem_png = model_dir / f"{model3_path.name[:-len('.model3.json')]}.png"
        if stem_png.exists():
            preview_rel = stem_png.relative_to(model_dir).as_posix()
        else:
            root_pngs = sorted(model_dir.glob("*.png"))
            if root_pngs:
                preview_rel = root_pngs[0].relative_to(model_dir).as_posix()

        expressions_list = [v for v in exp_map.values() if not v["is_outfit"]]
        outfits_list = [v for v in exp_map.values() if v["is_outfit"]]

        info = {
            "ok": True,
            "model_dir": str(model_dir),
            "model_name": model3_path.name[:-len(".model3.json")],
            "model3_file": model3_path.name,
            "moc_file": moc_rel,
            "moc_version": moc_version,
            "moc_size_mb": moc_size_mb,
            "preview_file": preview_rel,
            "textures": textures,
            "raw_vram_mb": round(raw_vram_mb, 1),
            "expressions": expressions_list,
            "all_expressions": list(exp_map.values()),
            "exp_by_name": exp_map,
            "gestures": gestures,
            "idle_motion": idle_motion,
            "extra_motions": extra_motions,
            "outfits": outfits_list,
            "raw_model3": raw_model3,
        }
        self._scan_cache[key] = info
        return info

    def build_runtime_model3(
        self, model_dir_str: str, max_tex_size: int = 2048, skin_id: str = "default", variant: str = ""
    ) -> dict[str, Any]:
        """构造供前端 Cubism 5 加载的运行时 model3.json（含降采样贴图、皮肤包覆写、LipSync、全部表情与动画）。"""
        info = self.scan(model_dir_str)
        if not info.get("ok"):
            raise FileNotFoundError(info.get("error") or "Model not found")

        raw = json.loads(json.dumps(info["raw_model3"]))
        refs = raw.setdefault("FileReferences", {})

        def enc_rel(rel: str) -> str:
            return "/".join(quote(part, safe="") for part in rel.replace("\\", "/").split("/"))

        # 把所有静态资源重定向到 /model/file/... 和 /model/tex/{max_tex_size}/...
        if refs.get("Moc"):
            refs["Moc"] = f"/model/file/{enc_rel(refs['Moc'])}"
        if refs.get("Physics"):
            refs["Physics"] = f"/model/file/{enc_rel(refs['Physics'])}"
        if refs.get("DisplayInfo"):
            refs["DisplayInfo"] = f"/model/file/{enc_rel(refs['DisplayInfo'])}"
        if refs.get("Pose"):
            refs["Pose"] = f"/model/file/{enc_rel(refs['Pose'])}"

        sid = str(skin_id or "default").strip()
        var = str(variant or "").strip()
        model_dir = Path(info["model_dir"])
        tex_urls: list[str] = []
        for tex in info["textures"]:
            override = self.resolve_skin_override(sid, tex["rel"], variant=var)
            src = override if override is not None else self._safe_rel(model_dir, tex["rel"])
            ver = ""
            if src is not None and src.exists():
                try:
                    st = src.stat()
                    ver = f"{st.st_mtime_ns}_{st.st_size}"
                except Exception:
                    ver = ""
            qs_parts: list[str] = []
            if sid and sid != "default":
                qs_parts.append(f"skin={quote(sid, safe='')}")
            if var and sid and sid != "default":
                qs_parts.append(f"variant={quote(var, safe='')}")
            if ver:
                qs_parts.append(f"v={ver}")
            qs = ("?" + "&".join(qs_parts)) if qs_parts else ""
            tex_urls.append(f"/model/tex/{int(max_tex_size)}/{enc_rel(tex['rel'])}{qs}")
        refs["Textures"] = tex_urls

        # 注入全部表情（含穿搭 exp3），便于直接按名驱动
        refs["Expressions"] = [
            {"Name": e["name"], "File": f"/model/file/{enc_rel(e['file'])}"}
            for e in info["all_expressions"]
        ]

        # 注入动画组：Idle + 各手势开/关 + 额外动作
        motions: dict[str, list[dict[str, Any]]] = {}
        if info.get("idle_motion"):
            motions["Idle"] = [
                {
                    "File": f"/model/file/{enc_rel(info['idle_motion']['file'])}",
                    "FadeInTime": 0.6,
                    "FadeOutTime": 0.6,
                }
            ]
        for g in info["gestures"]:
            motions[f"gesture_{g['id']}_open"] = [
                {"File": f"/model/file/{enc_rel(g['open_file'])}", "FadeInTime": 0.25, "FadeOutTime": 0.25}
            ]
            motions[f"gesture_{g['id']}_close"] = [
                {"File": f"/model/file/{enc_rel(g['close_file'])}", "FadeInTime": 0.25, "FadeOutTime": 0.25}
            ]
        for m in info["extra_motions"]:
            motions[f"extra_{m['name']}"] = [
                {"File": f"/model/file/{enc_rel(m['file'])}", "FadeInTime": 0.35, "FadeOutTime": 0.35}
            ]
        refs["Motions"] = motions

        # 补齐 LipSync 参数组（大肥鱼原 model3.json 里 LipSync 为空）
        groups = list(raw.get("Groups") or [])
        has_lip = False
        for g in groups:
            if g.get("Name") == "LipSync":
                if not g.get("Ids"):
                    g["Ids"] = ["ParamMouthOpenY"]
                has_lip = True
        if not has_lip:
            groups.append({"Target": "Parameter", "Name": "LipSync", "Ids": ["ParamMouthOpenY"]})
        raw["Groups"] = groups
        return raw

    def get_downsampled_texture(
        self, model_dir_str: str, rel: str, max_size: int, skin_id: str = "default", variant: str = ""
    ) -> Path | None:
        """按 max_size 与 skin_id/variant 返回缓存降采样 PNG（绝不改动原文件；4096 或小于阈值时直接返原图）。"""
        info = self.scan(model_dir_str)
        if not info.get("ok"):
            return None
        model_dir = Path(info["model_dir"])
        override = self.resolve_skin_override(skin_id, rel, variant=variant)
        src = override if override is not None else self._safe_rel(model_dir, rel)
        if src is None:
            return None

        max_size = max(512, min(4096, int(max_size or 2048)))
        if max_size >= 4096 or Image is None:
            return src

        st = src.stat()
        sig = hashlib.sha1(f"{src.resolve()}|{st.st_size}|{st.st_mtime_ns}|{max_size}|ham1".encode("utf-8")).hexdigest()[:16]
        bucket = self.tex_cache_root / f"s{max_size}"
        bucket.mkdir(parents=True, exist_ok=True)
        dst = bucket / f"{sig}_{src.stem}.png"
        if dst.exists() and dst.stat().st_size > 0:
            return dst

        with Image.open(src) as im:
            w, h = im.size
            if max(w, h) <= max_size:
                return src
            scale = max_size / float(max(w, h))
            nw = max(1, int(round(w * scale)))
            nh = max(1, int(round(h * scale)))
            # 使用无负瓣的 HAMMING 滤镜避免 PIL LANCZOS 在 RGBA 反预乘时沿透明边缘产生纯白振铃细线
            resized = im.convert("RGBA").resize((nw, nh), Image.Resampling.HAMMING)
            tmp = bucket / f"{sig}_{os.getpid()}.tmp.png"
            resized.save(tmp, format="PNG", optimize=True)
            os.replace(tmp, dst)
        return dst

    def estimate_vram_mb(self, model_dir_str: str, max_tex_size: int) -> float:
        info = self.scan(model_dir_str)
        if not info.get("ok"):
            return 0.0
        total = 0.0
        for tex in info["textures"]:
            w, h = tex.get("width", 0), tex.get("height", 0)
            if w <= 0 or h <= 0:
                continue
            scale = min(1.0, float(max_tex_size) / float(max(w, h)))
            nw = int(round(w * scale))
            nh = int(round(h * scale))
            total += (nw * nh * 4) / (1024 * 1024)
        return round(total, 1)

    def warm_texture_cache(
        self, model_dir_str: str, max_tex_size: int, skin_id: str = "default", variant: str = ""
    ) -> dict[str, Any]:
        """预热指定分辨率与皮肤包的贴图缓存，避免首次渲染卡顿。"""
        info = self.scan(model_dir_str)
        if not info.get("ok"):
            return {"ok": False, "count": 0, "error": info.get("error")}
        done = 0
        for tex in info["textures"]:
            p = self.get_downsampled_texture(info["model_dir"], tex["rel"], max_tex_size, skin_id=skin_id, variant=variant)
            if p and p.exists():
                done += 1
        return {
            "ok": True,
            "count": done,
            "max_tex_size": max_tex_size,
            "skin_id": skin_id,
            "variant": variant,
            "est_vram_mb": self.estimate_vram_mb(info["model_dir"], max_tex_size),
        }
