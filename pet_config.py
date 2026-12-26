"""大肥鱼桌宠配置管理：默认值、性能预设、穿搭记忆、零 Token 语气/微表情/兽耳映射与 8 部位互动库。"""

from __future__ import annotations

import copy
import json
import os
from pathlib import Path
from typing import Any

PLUGIN_NAME = "astrbot_plugin_live2d_pet"
PLUGIN_VERSION = "1.5.0"

DEFAULT_MODEL_DIR = ""

PERF_PRESETS: dict[str, dict[str, Any]] = {
    "ultra_low": {
        "label": "极致轻载档",
        "desc": "1K 贴图（~20MB 显存）· 活跃 24 FPS / 待机 12 FPS · 优先核显",
        "max_tex_size": 1024,
        "active_fps": 24,
        "idle_fps": 12,
        "max_dpr": 1.0,
        "power_preference": "low-power",
        "physics_step_div": 2,
    },
    "balanced": {
        "label": "均衡省电档（推荐）",
        "desc": "2K 贴图（~64MB 显存）· 活跃 30 FPS / 待机 15 FPS · 优先核显",
        "max_tex_size": 2048,
        "active_fps": 30,
        "idle_fps": 15,
        "max_dpr": 1.5,
        "power_preference": "low-power",
        "physics_step_div": 1,
    },
    "high": {
        "label": "高帧流畅档",
        "desc": "2K 贴图（~64MB 显存）· 活跃 60 FPS / 待机 24 FPS · 物理更丝滑",
        "max_tex_size": 2048,
        "active_fps": 60,
        "idle_fps": 24,
        "max_dpr": 1.5,
        "power_preference": "default",
        "physics_step_div": 1,
    },
    "original": {
        "label": "4K 原画档",
        "desc": "原始贴图（高显存占用）· 活跃 60 FPS / 待机 24 FPS",
        "max_tex_size": 4096,
        "active_fps": 60,
        "idle_fps": 24,
        "max_dpr": 2.0,
        "power_preference": "default",
        "physics_step_div": 1,
    },
}

# 实测可用的 VBridger 微表情预设列表（供侧边栏展示与映射引用）
MICRO_EXPRESSION_CATALOG: list[dict[str, str]] = [
    {"id": "puff", "label": "鼓腮帮"},
    {"id": "tongue", "label": "吐舌头"},
    {"id": "pout", "label": "嘟嘴"},
    {"id": "smile", "label": "弯眼笑"},
    {"id": "wink", "label": "单眼 Wink"},
    {"id": "shock", "label": "惊讶 O 嘴"},
    {"id": "smug", "label": "坏笑撇嘴"},
    {"id": "sad", "label": "委屈压眉"},
    {"id": "shy_bite", "label": "害羞抿嘴"},
    {"id": "tsun_nose", "label": "傲娇皱鼻"},
    {"id": "focus", "label": "认真蹙眉"},
]

# 实测可用的独立兽耳动作预设
EAR_ACTION_CATALOG: list[dict[str, str]] = [
    {"id": "perk", "label": "警觉竖耳"},
    {"id": "wiggle", "label": "开心抖耳"},
    {"id": "droop", "label": "委屈耷拉耳"},
    {"id": "press", "label": "摸头压耳"},
    {"id": "flat", "label": "炸毛压耳"},
    {"id": "twitch_left", "label": "左耳轻抖"},
    {"id": "twitch_right", "label": "右耳轻抖"},
]

DEFAULT_TONE_MAPPINGS: list[dict[str, Any]] = [
    {"tone": "害羞", "aliases": ["害臊", "脸红", "不好意思", "心虚", "羞"], "expressions": ["脸红"], "micro": "shy_bite", "strong_micro": "pout", "ear": "press", "gesture": "", "duration": 7.0},
    {"tone": "高兴", "aliases": ["开心", "喜悦", "轻快", "兴奋", "得意", "愉快", "欣慰"], "expressions": [], "strong_expressions": ["爱心眼"], "micro": "smile", "ear": "wiggle", "sparkle": True, "gesture": "", "duration": 7.0},
    {"tone": "生气", "aliases": ["愤怒", "恼火", "凶狠", "发火", "炸毛", "不耐烦", "烦躁", "凶"], "expressions": ["黑脸"], "micro": "puff", "ear": "flat", "gesture": "", "duration": 7.0},
    {"tone": "伤心", "aliases": ["难过", "落寞", "绝望", "低落", "失落", "忧伤"], "expressions": ["流泪"], "micro": "sad", "ear": "droop", "gesture": "", "duration": 8.0},
    {"tone": "惊讶", "aliases": ["震惊", "吃惊", "惊呼", "惊讶反问", "反问"], "expressions": ["圈圈眼"], "micro": "shock", "ear": "perk", "gesture": "", "duration": 6.0},
    {"tone": "别扭", "aliases": ["傲娇", "口是心非", "嘴硬", "才不是"], "expressions": ["屑屑眼"], "weak_expressions": [], "micro": "tsun_nose", "strong_micro": "pout", "ear": "twitch_right", "gesture": "", "duration": 6.5},
    {"tone": "委屈", "aliases": ["哽咽", "可怜", "委屈巴巴", "哭腔"], "expressions": ["流泪", "＞＜"], "micro": "sad", "ear": "droop", "gesture": "", "duration": 7.5},
    {"tone": "嫌弃", "aliases": ["鄙视", "无语", "翻白眼", "冷漠", "吐槽", "嘲讽"], "expressions": ["屑屑眼"], "micro": "smug", "ear": "flat", "gesture": "", "duration": 6.5},
    {"tone": "紧张", "aliases": ["慌张", "害怕", "胆怯", "尴尬", "汗颜", "社死"], "expressions": ["流冷汗"], "micro": "shock", "ear": "perk", "gesture": "", "duration": 6.5},
    {"tone": "撒娇", "aliases": ["粘人", "讨好", "卖萌", "求摸头"], "expressions": ["脸红"], "strong_expressions": ["爱心眼", "脸红"], "micro": "smile", "ear": "wiggle", "sparkle": True, "gesture": "", "duration": 7.5},
    {"tone": "挑逗", "aliases": ["坏笑", "调戏", "捉弄", "戏谑"], "expressions": ["爱心眼"], "micro": "wink", "strong_micro": "tongue", "ear": "wiggle", "gesture": "", "duration": 7.0},
    {"tone": "温柔", "aliases": ["宠溺", "安慰", "轻声", "柔和", "体贴"], "expressions": ["脸红"], "micro": "smile", "ear": "press", "sparkle": True, "gesture": "", "duration": 6.5},
    {"tone": "疲惫", "aliases": ["困倦", "打哈欠", "累了", "无力", "迷糊"], "expressions": ["圈圈眼"], "micro": "sad", "ear": "droop", "gesture": "", "duration": 6.5},
    {"tone": "认真", "aliases": ["思考", "分析", "严肃", "专注", "推理", "冷静"], "expressions": [], "micro": "focus", "ear": "perk", "gesture": "", "duration": 6.5},
]

DEFAULT_ACTION_RULES: list[dict[str, Any]] = [
    {"name": "抚胸手势", "keywords": ["抚胸", "捂胸", "捂住胸口", "捂住心口", "按着胸口", "按住胸口", "轻拍胸口", "拍拍胸口", "拍了拍胸口", "举起手", "举手", "松了口气", "捂嘴"], "expressions": [], "gesture": "hand_chest", "duration": 8.0},
    {"name": "竖食指", "keywords": ["竖起食指", "竖食指", "竖手指", "指着你", "指了指", "摇手指", "摇了摇手指", "食指", "敲黑板", "提醒", "叉腰", "严肃", "强调", "记好"], "expressions": [], "gesture": "point_finger", "duration": 8.0},
    {"name": "狗尾草", "keywords": ["狗尾草", "狗尾巴草", "逗猫", "晃着草", "摇草", "挠痒", "逗你", "晃了晃"], "expressions": [], "gesture": "foxtail", "duration": 9.0},
    {"name": "凑近前倾", "keywords": ["前倾", "凑近", "探身", "贴近", "凑过来", "盯着你看", "俯身", "凑到你面前", "凑到屏幕前"], "expressions": ["前倾"], "gesture": "", "duration": 7.0},
    {"name": "社死大钢盆", "keywords": ["钢盆", "挨砸", "社死", "崩溃", "当场石化", "砸头"], "expressions": ["钢盆", "＞＜"], "ear": "flat", "gesture": "", "duration": 6.5},
    {"name": "推眼镜分析", "keywords": ["单片眼镜", "推眼镜", "推了推眼镜", "推理", "侦探", "分析一下"], "expressions": ["单片眼镜"], "micro": "smug", "gesture": "", "duration": 8.0},
    {"name": "黑框眼镜", "keywords": ["黑框眼镜", "戴眼镜", "认真看书", "看代码"], "expressions": ["黑框眼镜"], "micro": "focus", "gesture": "", "duration": 8.0},
    {"name": "鼓腮帮生气", "keywords": ["鼓起脸", "鼓腮帮", "鼓着腮", "气鼓鼓", "哼了一声"], "expressions": ["脸红"], "micro": "puff", "ear": "flat", "gesture": "", "duration": 6.5},
    {"name": "傲娇皱鼻", "keywords": ["皱了皱鼻", "皱起鼻", "撇过头", "别过头", "哼了声", "抬起下巴"], "expressions": [], "micro": "tsun_nose", "ear": "twitch_right", "gesture": "", "duration": 6.5},
    {"name": "吐舌鬼脸", "keywords": ["吐舌", "吐了吐舌", "做鬼脸", "略略略"], "expressions": [], "micro": "tongue", "ear": "wiggle", "gesture": "", "duration": 6.0},
    {"name": "单眼眨眼", "keywords": ["wink", "眨了眨眼", "抛媚眼", "挤眉弄眼"], "expressions": [], "micro": "wink", "ear": "wiggle", "sparkle": True, "gesture": "", "duration": 6.0},
    {"name": "流冷汗", "keywords": ["冷汗", "擦汗", "冒汗", "心虚地"], "expressions": ["流冷汗"], "ear": "droop", "gesture": "", "duration": 6.0},
    {"name": "脸红", "keywords": ["脸红", "红着脸", "涨红", "发烫", "别过脸", "耳尖泛红", "抿着嘴", "咬着唇"], "expressions": ["脸红"], "micro": "shy_bite", "ear": "press", "gesture": "", "duration": 7.0},
    {"name": "流泪", "keywords": ["落泪", "流泪", "眼眶红", "掉眼泪", "哭出来"], "expressions": ["流泪"], "micro": "sad", "ear": "droop", "gesture": "", "duration": 7.5},
    {"name": "黑脸", "keywords": ["黑脸", "脸色一沉", "阴沉", "杀气", "眯起眼"], "expressions": ["黑脸"], "micro": "puff", "ear": "flat", "gesture": "", "duration": 7.0},
    {"name": "爱心眼闪光", "keywords": ["星星眼", "两眼放光", "眼睛发亮", "爱心眼", "冒爱心"], "expressions": ["爱心眼"], "micro": "smile", "ear": "wiggle", "sparkle": True, "gesture": "", "duration": 7.0},
]

# 精细 8 部位 + 手势进阶（tap 单击 / rub 来回抚摸 / combo 连戳 3 次升级）零 Token 本地互动台词库
DEFAULT_INTERACTION_QUIPS: dict[str, dict[str, list[dict[str, Any]]]] = {
    "head": {
        "tap": [
            {"text": "唔……别突然拍我头啦，主人，女仆发饰会歪掉的！", "expressions": ["脸红"], "micro": "pout", "ear": "press"},
            {"text": "喂，主人，呆毛可不是开关，不许乱拽！", "expressions": ["＞＜"], "micro": "puff", "ear": "perk"},
            {"text": "哼，手法勉强及格吧……就准主人摸一下下。", "expressions": ["脸红"], "micro": "smile", "ear": "press"},
        ],
        "rub": [
            {"text": "唔嗯……主人别这么温柔地揉啦，我、我才没有觉得舒服呢！", "expressions": ["脸红"], "micro": "smile", "ear": "press", "sparkle": True},
            {"text": "真是的，主人揉得还挺顺手的……今天就破例让你多摸一会儿好了~", "expressions": ["爱心眼", "脸红"], "micro": "smile", "ear": "wiggle", "sparkle": True},
            {"text": "再这么一直揉下去，我可要跟主人讨双倍布丁当辛苦费了哦。", "expressions": ["脸红"], "micro": "smile", "ear": "press", "sparkle": True},
        ],
        "combo": [
            {"text": "呜哇！头发全被主人揉乱了啦！笨蛋！", "expressions": ["脸红", "＞＜", "钢盆"], "micro": "puff", "ear": "flat"},
            {"text": "敲敲敲，主人把我脑袋当鼓敲呢？！再敲我真生气了！", "expressions": ["黑脸"], "micro": "puff", "ear": "flat", "gesture": "point_finger"},
        ],
    },
    "ear_left": {
        "tap": [
            {"text": "呀！左边耳朵很敏感的，主人不许突然捏啦！", "expressions": ["脸红", "＞＜"], "micro": "pout", "ear": "twitch_left"},
            {"text": "唔……耳朵自己动起来才不是因为被主人摸开心了！", "expressions": ["脸红"], "micro": "pout", "ear": "twitch_left"},
        ],
        "rub": [
            {"text": "唔……耳根那里不行啦主人，酥酥麻麻的……", "expressions": ["脸红"], "micro": "smile", "ear": "press", "sparkle": True},
        ],
        "combo": [
            {"text": "说了别一直捏我左耳！！主人都快把它捏红透了啦！", "expressions": ["脸红", "流冷汗", "＞＜"], "micro": "puff", "ear": "flat"},
        ],
    },
    "ear_right": {
        "tap": [
            {"text": "呀啊！右耳突然被偷袭了！主人你手太快了吧！", "expressions": ["脸红", "圈圈眼"], "micro": "shock", "ear": "twitch_right"},
            {"text": "哼，偷捏耳朵是要请下午茶的，我给主人记账了哦。", "expressions": ["脸红"], "micro": "smug", "ear": "twitch_right"},
        ],
        "rub": [
            {"text": "嗯……顺着耳尖摸还怪舒服的……才、才不是在跟主人撒娇！", "expressions": ["脸红"], "micro": "smile", "ear": "press", "sparkle": True},
        ],
        "combo": [
            {"text": "右耳抗议！主人再捏下去我可要反击了哦！", "expressions": ["黑脸", "脸红"], "micro": "puff", "ear": "flat"},
        ],
    },
    "eyes": {
        "tap": [
            {"text": "喂，主人！差点戳到我眼睛了！小心我眨给你看~", "expressions": [], "micro": "wink", "ear": "perk"},
            {"text": "唔！主人干嘛遮我视线，盯——", "expressions": ["＞＜"], "micro": "pout", "ear": "twitch_left"},
        ],
        "combo": [
            {"text": "呜呜，眼睛进风沙了啦，坏主人快赔礼道歉！", "expressions": ["流泪", "＞＜"], "micro": "sad", "ear": "droop"},
        ],
    },
    "face": {
        "tap": [
            {"text": "主人干嘛戳我脸！我又不是软乎乎的糯米团子！", "expressions": ["脸红"], "micro": "puff", "ear": "twitch_right"},
            {"text": "略略略~ 主人想捏我脸？还早一百年呢！", "expressions": [], "micro": "tongue", "ear": "wiggle"},
            {"text": "唔……嘴角被戳歪了啦，主人现在很闲吗？", "expressions": ["屑屑眼"], "micro": "pout", "ear": "droop"},
        ],
        "combo": [
            {"text": "够了哦主人！再捏我脸蛋，看我拿狗尾草挠你痒痒！", "expressions": ["脸红", "＞＜"], "micro": "puff", "ear": "flat", "gesture": "foxtail"},
        ],
    },
    "chest": {
        "tap": [
            {"text": "喂！！主人手往哪儿点呢？！变态！", "expressions": ["脸红", "黑脸"], "micro": "puff", "ear": "flat", "gesture": "hand_chest"},
            {"text": "哼，只是想看胸口宝石反光对吧？姑且信主人一次！", "expressions": ["脸红", "屑屑眼"], "micro": "smug", "ear": "perk", "sparkle": True},
        ],
        "combo": [
            {"text": "忍无可忍！！大钢盆制裁，主人给我好好反省！", "expressions": ["黑脸", "钢盆"], "micro": "puff", "ear": "flat", "gesture": "hand_chest"},
        ],
    },
    "hand": {
        "tap": [
            {"text": "主人要击掌吗？啪！今天也要一起把事办漂亮~", "expressions": [], "micro": "smile", "ear": "wiggle", "sparkle": True},
            {"text": "想玩狗尾草吗主人？拿去，给你晃两下！", "expressions": [], "micro": "wink", "ear": "wiggle", "gesture": "foxtail"},
        ],
        "combo": [
            {"text": "抓着我的手不放干嘛呀……真是拿主人没办法，就牵一会儿好了。", "expressions": ["脸红", "爱心眼"], "micro": "smile", "ear": "press", "sparkle": True},
        ],
    },
    "skirt": {
        "tap": [
            {"text": "主人别乱拽女仆裙啦，刚熨平的蕾丝边！", "expressions": ["脸红", "屑屑眼"], "micro": "pout", "ear": "press"},
            {"text": "喂，主人的绅士风度呢？手拿远一点！", "expressions": ["流冷汗"], "micro": "puff", "ear": "flat", "gesture": "point_finger"},
        ],
        "combo": [
            {"text": "警报警报！主人再掀裙摆我就要竖食指严肃警告了！", "expressions": ["黑脸", "脸红"], "micro": "puff", "ear": "flat", "gesture": "point_finger"},
        ],
    },
    "tail": {
        "tap": [
            {"text": "呀啊！！主人不许突然揪尾巴！！吓我一跳！", "expressions": ["脸红", "＞＜"], "micro": "shock", "ear": "perk"},
            {"text": "尾、尾巴只能轻轻碰，不准抓着不放啦主人！", "expressions": ["脸红", "流冷汗"], "micro": "pout", "ear": "flat"},
        ],
        "combo": [
            {"text": "尾巴进入最高戒备！！主人再拉我就不帮你干活了！", "expressions": ["黑脸", "脸红"], "micro": "puff", "ear": "flat"},
        ],
    },
    "feet": {
        "tap": [
            {"text": "呀哈哈！主人别挠我脚丫啦，好痒的！", "expressions": ["＞＜", "脸红"], "micro": "smile", "ear": "wiggle"},
            {"text": "喂，主人切到全身就是为了戳我小腿吗？真是服了你~", "expressions": ["屑屑眼"], "micro": "smug", "ear": "twitch_left"},
        ],
        "combo": [
            {"text": "投降投降！脚心最怕痒啦，主人快住手哈哈哈！", "expressions": ["＞＜", "流泪", "脸红"], "micro": "smile", "ear": "wiggle"},
        ],
    },
    "body": {
        "tap": [
            {"text": "乱戳什么呢，主人专心看屏幕干活啦！", "expressions": ["屑屑眼"], "micro": "pout", "ear": "twitch_right"},
            {"text": "别一直戳我了，主人有事双击气泡直接说嘛~", "expressions": ["流冷汗"], "micro": "wink", "ear": "perk"},
        ],
        "combo": [
            {"text": "连戳三次！主人今天是不是又想趁我不注意摸鱼？", "expressions": ["黑脸"], "micro": "puff", "ear": "flat", "gesture": "point_finger"},
        ],
    },
    "dizzy": {
        "shake": [
            {"text": "呜哇哇——停下停下主人！！天旋地转了啦，我又不是摇摇乐！！", "expressions": ["圈圈眼", "流冷汗"], "micro": "shock", "ear": "flat"},
            {"text": "晕、晕了啦主人……再这么拎着我晃下去，女仆裙都要转飞了！", "expressions": ["圈圈眼", "＞＜"], "micro": "sad", "ear": "droop"},
            {"text": "咕噜噜……眼睛全是蚊香圈了，坏主人快把我放稳啦！", "expressions": ["圈圈眼", "脸红"], "micro": "pout", "ear": "press"},
        ],
    },
    "ahoge": {
        "pull": [
            {"text": "呀啊！！主人居然真的把我的呆毛拔掉了？！快还给我啦，没有呆毛本体要失去信号了！", "expressions": ["黑脸", "圈圈眼"], "micro": "shock", "ear": "flat"},
            {"text": "呜哇！呆毛被主人拔走了……坏蛋！等我八秒后重新长出来再找你算账！", "expressions": ["脸红", "＞＜"], "micro": "puff", "ear": "droop"},
        ],
    },
    "wind": {
        "gust": [
            {"text": "呀——突然好大一阵风！主人快帮我按住女仆裙啦！", "expressions": ["脸红", "＞＜"], "micro": "shock", "ear": "press"},
            {"text": "呼哇~ 凉丝丝的风好舒服……喂主人，不许趁乱偷看裙摆！", "expressions": ["脸红", "屑屑眼"], "micro": "pout", "ear": "wiggle"},
        ],
    },
}


def default_config() -> dict[str, Any]:
    return {
        "basic": {
            "enable": False,
            "model_dir": DEFAULT_MODEL_DIR,
            "skins_dir": "",
            "server_port": 18765,
            "auto_launch": True,
        },
        "integrations": {
            "enable_tts_sync": True,
            "tts_pair_wait_sec": 1.4,
            "enable_watch_bridge": False,
            "watch_event_extra_key": "bili_watch_origin",
            "watch_kind_extra_key": "bili_watch_kind",
            "proactive_msg_prefix": "proactive",
            "skip_tts_extra_keys": "rvc_skip_tts",
            "ignore_cmd_extra_keys": "tts_gsv_cmd",
            "external_api_token": "",
        },
        "bridge": {
            "bind_umo": "",
            "mirror_all_private": True,
            "mirror_proactive": True,
            "show_inner_in_bubble": False,
            "show_tone_tag_in_bubble": False,
            "bubble_hold_sec": 7.5,
            "thinking_expression": "加载",
        },
        "audio": {
            "play_desktop_audio": True,
            "volume": 0.85,
            "lipsync_gain": 1.35,
            "pseudo_lipsync_fallback": True,
            "enable_vbridger_lipsync": True,
            "enable_speech_body": True,
            "enable_tail_mood": True,
            "speech_liveliness": 1.0,
            "enable_music_rhythm": True,
        },
        "performance": {
            "preset": "balanced",
            "max_tex_size": 2048,
            "active_fps": 30,
            "idle_fps": 15,
            "idle_after_sec": 5.0,
            "fullscreen_pause": True,
            "max_dpr": 1.5,
            "power_preference": "low-power",
            "physics_step_div": 1,
        },
        "window": {
            "width": 360,
            "height": 500,
            "x": -1,
            "y": -1,
            "topmost": True,
            "click_through_lock": False,
            "opacity": 1.0,
            "scale": 1.0,
            "framing": "upper",
            "offset_x": 0.0,
            "offset_y": 0.0,
            "enable_mouse_track": True,
            "enable_touch_reactions": True,
            "enable_petting": True,
            "enable_daze_easter_egg": True,
            "daze_after_sec": 300.0,
            "enable_idle_motion": True,
            "enable_organic_idle": True,
            "enable_drag_inertia": True,
            "enable_typing_gaze": True,
            "enable_circadian": True,
            "enable_atmosphere": True,
            "wind_mode": "gentle",
        },
        "outfit": {
            "skin": "default",
            "skirt_short": False,
            "body_type": "default",
            "chest_cloth": False,
            "barefoot": False,
            "tail_hidden": False,
            "glasses": "none",
            "hide_headdress": False,
            "hide_hairpin": False,
            "hide_back_bow": False,
            "hide_pen": False,
            "hide_ahoge": False,
        },
        "companion": {
            "enable_system_monitor": True,
            "enable_app_sense": False,
            "enable_hourly_chime": True,
            "enable_late_night_care": True,
            "enable_hydrate_reminder": False,
            "hydrate_interval_min": 60,
            "pomodoro_minutes": 25,
            "enable_file_drop": True,
        },
        "mapping": {
            "enable_auto_expression": True,
            "enable_micro_expressions": True,
            "enable_ear_reactions": True,
            "auto_reset_sec": 8.0,
            "tones": copy.deepcopy(DEFAULT_TONE_MAPPINGS),
            "actions": copy.deepcopy(DEFAULT_ACTION_RULES),
        },
    }


def _deep_merge(base: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    out = copy.deepcopy(base)
    for k, v in (patch or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = copy.deepcopy(v)
    return out


def apply_preset(cfg: dict[str, Any], preset_key: str) -> dict[str, Any]:
    preset = PERF_PRESETS.get(preset_key)
    if not preset:
        return cfg
    perf = cfg.setdefault("performance", {})
    perf["preset"] = preset_key
    for field in ("max_tex_size", "active_fps", "idle_fps", "max_dpr", "power_preference", "physics_step_div"):
        perf[field] = preset[field]
    return cfg


def normalize_config(raw: dict[str, Any] | None) -> dict[str, Any]:
    cfg = _deep_merge(default_config(), raw or {})
    basic = cfg["basic"]
    basic["enable"] = bool(basic.get("enable", False))
    basic["auto_launch"] = bool(basic.get("auto_launch", True))
    basic["model_dir"] = str(basic.get("model_dir") or DEFAULT_MODEL_DIR).strip()
    basic["skins_dir"] = str(basic.get("skins_dir") or "").strip()
    try:
        port = int(basic.get("server_port") or 18765)
        basic["server_port"] = port if 1024 <= port <= 65535 else 18765
    except (TypeError, ValueError):
        basic["server_port"] = 18765

    integ = cfg["integrations"]
    integ["enable_tts_sync"] = bool(integ.get("enable_tts_sync", True))
    try:
        integ["tts_pair_wait_sec"] = max(0.0, min(5.0, round(float(integ.get("tts_pair_wait_sec", 1.4)), 2)))
    except (TypeError, ValueError):
        integ["tts_pair_wait_sec"] = 1.4
    integ["enable_watch_bridge"] = bool(integ.get("enable_watch_bridge", False))
    integ["watch_event_extra_key"] = str(integ.get("watch_event_extra_key") or "bili_watch_origin").strip() or "bili_watch_origin"
    integ["watch_kind_extra_key"] = str(integ.get("watch_kind_extra_key") or "bili_watch_kind").strip() or "bili_watch_kind"
    integ["proactive_msg_prefix"] = str(integ.get("proactive_msg_prefix") or "proactive").strip() or "proactive"
    integ["skip_tts_extra_keys"] = str(integ.get("skip_tts_extra_keys") if integ.get("skip_tts_extra_keys") is not None else "rvc_skip_tts").strip()
    integ["ignore_cmd_extra_keys"] = str(integ.get("ignore_cmd_extra_keys") if integ.get("ignore_cmd_extra_keys") is not None else "tts_gsv_cmd").strip()
    integ["external_api_token"] = str(integ.get("external_api_token") or "").strip()

    bridge = cfg["bridge"]
    bridge["bind_umo"] = str(bridge.get("bind_umo") or "").strip()
    bridge["mirror_all_private"] = bool(bridge.get("mirror_all_private", True))
    bridge["mirror_proactive"] = bool(bridge.get("mirror_proactive", True))
    bridge["show_inner_in_bubble"] = bool(bridge.get("show_inner_in_bubble", False))
    bridge["show_tone_tag_in_bubble"] = bool(bridge.get("show_tone_tag_in_bubble", False))
    try:
        bridge["bubble_hold_sec"] = max(2.0, min(30.0, float(bridge.get("bubble_hold_sec") or 7.5)))
    except (TypeError, ValueError):
        bridge["bubble_hold_sec"] = 7.5
    bridge["thinking_expression"] = str(bridge.get("thinking_expression") or "加载").strip() or "加载"

    audio = cfg["audio"]
    audio["play_desktop_audio"] = bool(audio.get("play_desktop_audio", True))
    audio["volume"] = max(0.0, min(1.0, float(audio.get("volume", 0.85))))
    audio["lipsync_gain"] = max(0.2, min(3.0, float(audio.get("lipsync_gain", 1.35))))
    audio["pseudo_lipsync_fallback"] = bool(audio.get("pseudo_lipsync_fallback", True))
    audio["enable_vbridger_lipsync"] = bool(audio.get("enable_vbridger_lipsync", True))
    audio["enable_speech_body"] = bool(audio.get("enable_speech_body", True))
    audio["enable_tail_mood"] = bool(audio.get("enable_tail_mood", True))
    try:
        audio["speech_liveliness"] = max(0.3, min(1.6, round(float(audio.get("speech_liveliness", 1.0)), 2)))
    except (TypeError, ValueError):
        audio["speech_liveliness"] = 1.0
    audio["enable_music_rhythm"] = bool(audio.get("enable_music_rhythm", True))

    perf = cfg["performance"]
    if perf.get("preset") not in PERF_PRESETS and perf.get("preset") != "custom":
        perf["preset"] = "balanced"
    perf["max_tex_size"] = int(perf.get("max_tex_size") or 2048)
    if perf["max_tex_size"] not in (512, 1024, 2048, 4096):
        perf["max_tex_size"] = 2048
    perf["active_fps"] = max(12, min(60, int(perf.get("active_fps") or 30)))
    perf["idle_fps"] = max(5, min(perf["active_fps"], int(perf.get("idle_fps") or 15)))
    perf["idle_after_sec"] = max(1.0, min(60.0, float(perf.get("idle_after_sec") or 5.0)))
    perf["fullscreen_pause"] = bool(perf.get("fullscreen_pause", True))
    perf["max_dpr"] = max(0.75, min(2.0, float(perf.get("max_dpr") or 1.5)))
    if perf.get("power_preference") not in ("low-power", "default", "high-performance"):
        perf["power_preference"] = "low-power"
    perf["physics_step_div"] = max(1, min(4, int(perf.get("physics_step_div") or 1)))

    win = cfg["window"]
    win["width"] = max(200, min(900, int(win.get("width") or 360)))
    win["height"] = max(240, min(1200, int(win.get("height") or 500)))
    win["topmost"] = bool(win.get("topmost", True))
    win["click_through_lock"] = bool(win.get("click_through_lock", False))
    win["scale"] = max(0.4, min(2.5, float(win.get("scale") or 1.0)))
    win["opacity"] = max(0.25, min(1.0, float(win.get("opacity") or 1.0)))
    win["enable_mouse_track"] = bool(win.get("enable_mouse_track", True))
    win["enable_touch_reactions"] = bool(win.get("enable_touch_reactions", True))
    win["enable_petting"] = bool(win.get("enable_petting", True))
    win["enable_daze_easter_egg"] = bool(win.get("enable_daze_easter_egg", True))
    win["daze_after_sec"] = max(30.0, min(3600.0, float(win.get("daze_after_sec") or 300.0)))
    win["enable_idle_motion"] = bool(win.get("enable_idle_motion", True))
    win["enable_organic_idle"] = bool(win.get("enable_organic_idle", True))
    win["enable_drag_inertia"] = bool(win.get("enable_drag_inertia", True))
    win["enable_typing_gaze"] = bool(win.get("enable_typing_gaze", True))
    win["enable_circadian"] = bool(win.get("enable_circadian", True))
    win["enable_atmosphere"] = bool(win.get("enable_atmosphere", True))
    if win.get("wind_mode") not in ("off", "gentle", "medium", "strong"):
        win["wind_mode"] = "gentle"
    if win.get("framing") not in ("upper", "full", "closeup"):
        win["framing"] = "upper"

    outfit = cfg["outfit"]
    outfit["skin"] = str(outfit.get("skin") or "default").strip() or "default"
    if outfit.get("body_type") not in ("default", "type1", "type2"):
        outfit["body_type"] = "default"
    if outfit.get("glasses") not in ("none", "black", "monocle"):
        outfit["glasses"] = "none"
    for fk in (
        "skirt_short",
        "chest_cloth",
        "barefoot",
        "tail_hidden",
        "hide_headdress",
        "hide_hairpin",
        "hide_back_bow",
        "hide_pen",
        "hide_ahoge",
    ):
        outfit[fk] = bool(outfit.get(fk, False))

    comp = cfg["companion"]
    comp["enable_system_monitor"] = bool(comp.get("enable_system_monitor", True))
    comp["enable_app_sense"] = bool(comp.get("enable_app_sense", False))
    comp["enable_hourly_chime"] = bool(comp.get("enable_hourly_chime", True))
    comp["enable_late_night_care"] = bool(comp.get("enable_late_night_care", True))
    comp["enable_hydrate_reminder"] = bool(comp.get("enable_hydrate_reminder", False))
    comp["hydrate_interval_min"] = max(15, min(240, int(comp.get("hydrate_interval_min") or 60)))
    comp["pomodoro_minutes"] = max(5, min(90, int(comp.get("pomodoro_minutes") or 25)))
    comp["enable_file_drop"] = bool(comp.get("enable_file_drop", True))

    mapping = cfg["mapping"]
    mapping["enable_auto_expression"] = bool(mapping.get("enable_auto_expression", True))
    mapping["enable_micro_expressions"] = bool(mapping.get("enable_micro_expressions", True))
    mapping["enable_ear_reactions"] = bool(mapping.get("enable_ear_reactions", True))
    try:
        mapping["auto_reset_sec"] = max(2.0, min(60.0, float(mapping.get("auto_reset_sec") or 8.0)))
    except (TypeError, ValueError):
        mapping["auto_reset_sec"] = 8.0

    # 一次性平滑迁移旧版 config.json（v2: 清理“兔牙”并补齐语气微表情/兽耳；v3: 清理重复爱心眼规则并补齐动作规则微表情/兽耳）
    if int(mapping.get("_schema_ver") or 0) < 2:
        def_by_tone = {r["tone"]: r for r in DEFAULT_TONE_MAPPINGS}
        for rule in mapping.get("tones") or []:
            if not isinstance(rule, dict):
                continue
            for field in ("expressions", "strong_expressions", "weak_expressions"):
                if isinstance(rule.get(field), list):
                    rule[field] = [x for x in rule[field] if x != "兔牙"]
            ref = def_by_tone.get(rule.get("tone"))
            if ref:
                for extra_k in ("micro", "strong_micro", "ear", "sparkle"):
                    if extra_k in ref and not rule.get(extra_k):
                        rule[extra_k] = ref[extra_k]
        existing_act_names = {
            r.get("name") for r in (mapping.get("actions") or []) if isinstance(r, dict)
        }
        for arule in mapping.get("actions") or []:
            if isinstance(arule, dict) and isinstance(arule.get("expressions"), list):
                arule["expressions"] = [x for x in arule["expressions"] if x != "兔牙"]
        for ref_act in DEFAULT_ACTION_RULES:
            if ref_act["name"] not in existing_act_names:
                mapping.setdefault("actions", []).append(copy.deepcopy(ref_act))
        mapping["_schema_ver"] = 2

    if int(mapping.get("_schema_ver") or 0) < 3:
        def_by_act = {r["name"]: r for r in DEFAULT_ACTION_RULES}
        acts = [r for r in (mapping.get("actions") or []) if isinstance(r, dict)]
        has_new_heart = any(r.get("name") == "爱心眼闪光" for r in acts)
        if has_new_heart:
            acts = [r for r in acts if r.get("name") != "爱心眼"]
        for arule in acts:
            ref = def_by_act.get(arule.get("name"))
            if ref:
                for extra_k in ("micro", "ear", "sparkle"):
                    if extra_k in ref and extra_k not in arule:
                        arule[extra_k] = ref[extra_k]
        mapping["actions"] = acts
        mapping["_schema_ver"] = 3

    if int(mapping.get("_schema_ver") or 0) < 4:
        # v4: 补齐自然动作手势关键词 + 新增「认真」语气与「傲娇皱鼻」规则，不覆盖用户自定义项
        def_tones = {r["tone"]: r for r in DEFAULT_TONE_MAPPINGS}
        cur_tone_names = {r.get("tone") for r in (mapping.get("tones") or []) if isinstance(r, dict)}
        for tname, tref in def_tones.items():
            if tname not in cur_tone_names:
                mapping.setdefault("tones", []).append(copy.deepcopy(tref))
        def_acts = {r["name"]: r for r in DEFAULT_ACTION_RULES}
        cur_act_names = set()
        for arule in mapping.get("actions") or []:
            if not isinstance(arule, dict):
                continue
            aname = arule.get("name")
            cur_act_names.add(aname)
            ref = def_acts.get(aname)
            if ref and isinstance(arule.get("keywords"), list):
                existing_kw = set(arule["keywords"])
                for kw in ref.get("keywords") or []:
                    if kw not in existing_kw:
                        arule["keywords"].append(kw)
                        existing_kw.add(kw)
        for aname, aref in def_acts.items():
            if aname not in cur_act_names:
                mapping.setdefault("actions", []).append(copy.deepcopy(aref))
        mapping["_schema_ver"] = 4

    if int(mapping.get("_schema_ver") or 0) < 5:
        # v5: 仅对旧版已存在的配置保留原陪看联动兼容，全新安装默认保持关闭（由用户按需开启）
        if isinstance(raw, dict) and raw and "integrations" not in raw:
            integ["enable_watch_bridge"] = True
        mapping["_schema_ver"] = 5

    return cfg


def config_path(data_dir: Path) -> Path:
    return data_dir / "config.json"


def load_config(data_dir: Path, astr_cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    path = config_path(data_dir)
    raw: dict[str, Any] = {}
    need_save = False
    if path.exists():
        try:
            loaded = json.loads(path.read_text(encoding="utf-8-sig"))
            if isinstance(loaded, dict):
                raw = loaded
        except Exception:
            raw = {}
        if astr_cfg:
            seen = raw.get("_astr_cfg_seen")
            if not isinstance(seen, dict):
                seen = {}
            new_seen = dict(seen)

            def _astr_changed(key: str, val: Any) -> bool:
                return (key in seen) and (seen.get(key) != val)

            if "server_port" in astr_cfg and astr_cfg.get("server_port"):
                try:
                    astr_port = int(astr_cfg["server_port"])
                    cur_port = int(((raw.get("basic") or {}).get("server_port")) or 18765)
                    if 1024 <= astr_port <= 65535 and (_astr_changed("server_port", astr_port) or (astr_port != 18765 and cur_port == 18765)):
                        raw.setdefault("basic", {})["server_port"] = astr_port
                        need_save = True
                    new_seen["server_port"] = astr_port
                except (TypeError, ValueError):
                    pass
            if "model_dir" in astr_cfg:
                md = str(astr_cfg.get("model_dir") or "").strip()
                if _astr_changed("model_dir", md) or (md and not (raw.get("basic") or {}).get("model_dir")):
                    raw.setdefault("basic", {})["model_dir"] = md
                    need_save = True
                new_seen["model_dir"] = md
            if "skins_dir" in astr_cfg:
                sd = str(astr_cfg.get("skins_dir") or "").strip()
                if _astr_changed("skins_dir", sd) or (sd and not (raw.get("basic") or {}).get("skins_dir")):
                    raw.setdefault("basic", {})["skins_dir"] = sd
                    need_save = True
                new_seen["skins_dir"] = sd
            if "enable_tts_sync" in astr_cfg:
                et = bool(astr_cfg["enable_tts_sync"])
                if _astr_changed("enable_tts_sync", et):
                    raw.setdefault("integrations", {})["enable_tts_sync"] = et
                    need_save = True
                new_seen["enable_tts_sync"] = et
            if "enable_watch_bridge" in astr_cfg:
                ew = bool(astr_cfg["enable_watch_bridge"])
                if _astr_changed("enable_watch_bridge", ew):
                    raw.setdefault("integrations", {})["enable_watch_bridge"] = ew
                    need_save = True
                new_seen["enable_watch_bridge"] = ew
            if new_seen != seen:
                raw["_astr_cfg_seen"] = new_seen
                need_save = True
    elif astr_cfg:
        basic: dict[str, Any] = {}
        integ: dict[str, Any] = {}
        seen_init: dict[str, Any] = {}
        if "enable" in astr_cfg:
            basic["enable"] = bool(astr_cfg["enable"])
        if "model_dir" in astr_cfg:
            md = str(astr_cfg.get("model_dir") or "").strip()
            if md:
                basic["model_dir"] = md
            seen_init["model_dir"] = md
        if "skins_dir" in astr_cfg:
            sd = str(astr_cfg.get("skins_dir") or "").strip()
            if sd:
                basic["skins_dir"] = sd
            seen_init["skins_dir"] = sd
        if astr_cfg.get("server_port"):
            try:
                sp = int(astr_cfg["server_port"])
                basic["server_port"] = sp
                seen_init["server_port"] = sp
            except (TypeError, ValueError):
                pass
        if "enable_tts_sync" in astr_cfg:
            integ["enable_tts_sync"] = bool(astr_cfg["enable_tts_sync"])
            seen_init["enable_tts_sync"] = bool(astr_cfg["enable_tts_sync"])
        if "enable_watch_bridge" in astr_cfg:
            integ["enable_watch_bridge"] = bool(astr_cfg["enable_watch_bridge"])
            seen_init["enable_watch_bridge"] = bool(astr_cfg["enable_watch_bridge"])
        if basic:
            raw["basic"] = basic
        if integ:
            raw["integrations"] = integ
        if seen_init:
            raw["_astr_cfg_seen"] = seen_init
    old_ver = int(((raw.get("mapping") or {}).get("_schema_ver")) or 0) if isinstance(raw, dict) else 0
    clean = normalize_config(raw)
    if path.exists() and (old_ver < 5 or need_save):
        try:
            save_config(data_dir, clean)
        except Exception:
            pass
    return clean


def save_config(data_dir: Path, cfg: dict[str, Any]) -> dict[str, Any]:
    data_dir.mkdir(parents=True, exist_ok=True)
    clean = normalize_config(cfg)
    target = config_path(data_dir)
    tmp = data_dir / f"config.{os.getpid()}.tmp"
    tmp.write_text(json.dumps(clean, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, target)
    return clean


def patch_config(data_dir: Path, patch: dict[str, Any], current: dict[str, Any] | None = None) -> dict[str, Any]:
    base = current if current is not None else load_config(data_dir)
    merged = _deep_merge(base, patch)
    perf_patch = patch.get("performance") if isinstance(patch, dict) else None
    if isinstance(perf_patch, dict) and "preset" in perf_patch and perf_patch["preset"] in PERF_PRESETS:
        preset_key = perf_patch["preset"]
        apply_preset(merged, preset_key)
        for k, v in perf_patch.items():
            merged["performance"][k] = v
    elif isinstance(perf_patch, dict) and any(
        k in perf_patch for k in ("max_tex_size", "active_fps", "idle_fps", "max_dpr", "power_preference", "physics_step_div")
    ):
        cur_p = merged.get("performance") or {}
        ref = PERF_PRESETS.get(str(cur_p.get("preset") or ""))
        if ref and any(
            cur_p.get(f) != ref.get(f)
            for f in ("max_tex_size", "active_fps", "idle_fps", "max_dpr", "power_preference", "physics_step_div")
        ):
            cur_p["preset"] = "custom"
    return save_config(data_dir, merged)
