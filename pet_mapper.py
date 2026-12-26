"""零 Token 文本解析与大肥鱼表情/微表情/兽耳/手势/8 部位互动调度器。"""

from __future__ import annotations

import random
import re
import time
from typing import Any

try:
    from . import pet_config
except ImportError:
    import pet_config  # type: ignore[no-redef]

TONE_TAG_RE = re.compile(r"^\s*[\[［]\s*([^\]］\n]{1,18}?)\s*[\]］]\s*")
TIER_SEP_RE = re.compile(r"[·•・\-—/:\s]+")
ACTION_RE = re.compile(r"【([^】]{1,80})】")
INNER_RE = re.compile(r"[（(]([^）)\n]{1,120})[）)]")
SPEAKABLE_RE = re.compile(r"[0-9A-Za-z\u4e00-\u9fff\u3040-\u30ff\u31f0-\u31ff\uac00-\ud7af]")
BRACKET_LEAD_RE = re.compile(r"^((?:[（(【][^）)】]{0,60}[）)】]\s*)+)")
MATCH_STRIP_RE = re.compile(r"[\s，。！？、,.!?;；：:…~～—\-·•・\"'“”‘’()（）【】\[\]［］]+")

EYE_EXP_GROUP = {"圈圈眼", "爱心眼", "＞＜", "屑屑眼"}

# 按默认语气补全旧配置可能缺失的 micro / ear / sparkle 字段
_DEFAULT_TONE_META: dict[str, dict[str, Any]] = {
    str(r.get("tone")): {
        "micro": str(r.get("micro") or ""),
        "strong_micro": str(r.get("strong_micro") or ""),
        "ear": str(r.get("ear") or ""),
        "sparkle": bool(r.get("sparkle", False)),
    }
    for r in pet_config.DEFAULT_TONE_MAPPINGS
}

# 零依赖中文高频字 + 英文/假名 → 真五元音（a/i/u/e/o）+ 闭唇爆破（m）口型映射表
_VISEME_BILABIAL = set(
    "吧把爸八拔白百摆班半办帮傍包保报抱北被本奔笨比笔必闭边变便表别宾并病波播伯博补布步部"
    "怕帕拍排牌派盘判胖跑泡陪配佩喷盆碰批皮啤脾匹片偏骗漂票撇拼品平评凭瓶破扑铺葡普谱"
    "妈吗嘛马骂买卖麦满慢忙盲猫毛帽冒么没美妹门们闷梦迷米密秘棉免面描秒妙民敏名明命摸魔模抹某母木目牧幕慕"
    "发乏法帆翻烦反饭方房防放飞非肥费分粉奋份风封疯峰逢凤佛否夫肤扶服福府付负副富复腹"
)
_VISEME_CHAR_GROUPS: dict[str, str] = {
    "a": (
        "啊呀哇哈啦嘛哪嘎渣咔嚓呐吧吗哒撒查茶叉插察差他她它大打达搭答那拿哪拉辣腊马妈骂怕帕发法"
        "把爸八拔白百摆开看干感敢刚钢高搞告好号早找照草操扫少烧老脑闹道到倒跑泡猫毛帽包保报抱"
        "要药咬叫教觉笑小校巧掉跳条料聊表漂票妙秒笑晓想香向象像样阳扬养让长常场唱张章掌账商伤赏"
        "上尚当挡党放房方忙盲帮棒旁胖汤糖堂躺刚光广黄皇荒装撞窗床双爽王望忘网往厂产站战占谈叹"
        "看感慢满男难兰蓝半办班般三散山闪善单担但弹蛋站赞咱残惨参站安按暗岸案汉汗含喊寒看惯关官"
        "管馆换欢还环暖软算酸短断段乱团专转传穿川船欢玩完晚万弯湾话花画化华划滑挂瓜夸跨抓刷耍"
    ),
    "i": (
        "一衣医依伊椅已以意艺易异议义亿忆益译你泥拟逆礼理里李力立利丽励例历历粒起气器汽弃期奇"
        "其骑棋齐旗企启契几机鸡积基击激及极级急吉集即计记纪季技既际寄寂继系细戏洗喜习息席惜西"
        "吸希稀析悉膝夕七妻欺漆齐奇其迷米密秘比笔必闭避币壁毕碧皮批啤脾匹低底地弟第帝递提题体"
        "替梯踢剔涕你离梨黎礼理里历力利鸡机及极级西系细喜气起七其去区驱曲取趣娶聚剧巨具拒距句"
        "居局菊橘举女许虚需须徐续序绪叙雨语鱼玉育遇预欲域与于余愚娱愉绿律虑滤旅屡履侣"
        "给黑北被美每梅妹眉媒内累泪类雷谁水税睡对队堆退腿推追坠吹垂锤最罪醉嘴岁碎随遂为位味未"
        "尾伟伪维委围微危威卫喂慰会回灰挥辉毁悔惠慧汇绘飞非肥废费肺配陪佩赔倍备背贝辈杯悲碑"
        "来啦赖爱哀埃哎唉在再载宰才财采彩菜猜太态台抬泰代带待袋戴呆待买卖迈麦海害还孩开凯概改"
        "盖该改排拍牌派外坏怀怪快块帅衰甩怀"
    ),
    "u": (
        "不布步部补捕捕怖主住注柱助著煮嘱筑驻出初除厨楚储触处础如入乳辱儒数书叔熟暑属鼠束术述"
        "树竖输舒疏蔬殊图突途徒涂吐土兔度读独毒堵赌肚渡杜路录陆鹿露鲁卢炉芦驴物无五午舞武务雾"
        "误悟屋乌污呜恶木目母暮幕墓慕牧扑铺葡普谱苦哭库酷枯裤忽呼胡湖壶狐虎护互户糊姑孤古股鼓"
        "骨故固顾雇谷估苏素速诉肃俗宿塑粗促醋族祖阻组租足卒嘴做作坐座错措所锁索缩拖脱托妥拓"
        "多夺朵躲落洛络骆罗逻螺裸磨魔模摸末莫默墨膜破迫泊泼颇博播伯驳波玻坡婆佛活火伙或货获祸"
        "国果过锅裹郭阔括扩说硕烁弱若桌捉拙卓琢着酌戳绰错"
    ),
    "o": (
        "哦喔噢噢哟唷唷咯啰呦呦我握卧沃窝涡喔喔懂动东冬冻洞董懂通同童痛统桶筒中终钟忠肿种重众"
        "虫充冲崇宠从丛葱聪匆松送宋耸颂公工功攻宫弓供共贡红洪宏虹鸿空控恐孔龙隆笼拢弄农浓脓"
        "总纵宗踪棕容荣融溶绒用拥永勇涌泳咏雍凶兄胸雄熊穷穹琼琼朋友梦蒙猛盟风封疯峰逢奉凤丰"
        "口扣叩抠狗够构购勾沟钩头偷投透豆斗逗抖楼漏露陋否走奏揍凑手首守受授售瘦肉柔揉周州洲"
        "舟昼皱骤抽愁仇筹丑臭收熟手有友又右幼诱由游油邮优忧悠犹留流刘柳六牛扭纽酒久九救究旧就"
        "秋球求救究秀袖修休羞朽丢谬"
    ),
    "e": (
        "的得地了呢么嘛嘛这那着过个各格哥歌割鸽革隔阁和河何合盒核贺赫荷喝吓可克刻客课渴咳科颗"
        "壳咳乐勒色涩瑟社设射舍涉摄蛇舌热惹惹惹车扯彻撤澈侧策测册泽则责择折哲者遮蔗额恶饿鹅俄"
        "俄厄特特德得额嗯哼真针珍阵震镇振人任认忍刃仁韧很恨狠痕门们闷本奔笨分粉份奋纷盆喷神身"
        "深伸申审沈慎肾甚什森僧生声升胜省剩绳圣盛正政证争征整症挣睁成城诚承程呈乘惩称撑秤更耕"
        "梗耿能嫩冷愣棱恒横衡灯等登凳邓疼腾藤能曾层增赠憎朋棚彭捧碰风丰封峰锋蜂逢缝梦蒙盟猛"
        "也野夜业叶页爷耶液腋姐接街节洁结杰捷截借界介戒届解切且怯窃茄写谢卸鞋携斜邪协血雪薛学"
        "觉决绝掘脚角月越悦阅跃乐约曰略掠虐略别瘪憋灭蔑捏聂孽烈列裂猎劣贴铁帖跌叠蝶碟爹"
        "跟根肯恳垦啃痕很狠恩"
    ),
}
_CHAR_TO_VISEME: dict[str, str] = {}
for _v_key, _chars in _VISEME_CHAR_GROUPS.items():
    for _ch in _chars:
        if _ch not in _CHAR_TO_VISEME:
            _CHAR_TO_VISEME[_ch] = _v_key

_TONE_TO_STYLE: dict[str, str] = {
    "高兴": "happy",
    "开心": "happy",
    "兴奋": "happy",
    "得意": "happy",
    "撒娇": "happy",
    "别扭": "tsundere",
    "傲娇": "tsundere",
    "嫌弃": "tsundere",
    "挑逗": "tsundere",
    "吐槽": "tsundere",
    "生气": "angry",
    "愤怒": "angry",
    "炸毛": "angry",
    "害羞": "shy",
    "温柔": "shy",
    "宠溺": "shy",
    "伤心": "sad",
    "委屈": "sad",
    "疲惫": "sad",
    "惊讶": "shock",
    "紧张": "shock",
    "认真": "focus",
    "思考": "focus",
    "分析": "focus",
}

_SMART_GESTURE_LAST_TS: float = 0.0
_SMART_GESTURE_COOLDOWN_SEC: float = 14.0


def build_viseme_sequence(spoken_text: str) -> str:
    """将口播文本转为紧凑五元音序列（a/i/u/e/o/m/_），零外部依赖、0ms 延迟。"""
    if not spoken_text:
        return ""
    out: list[str] = []
    for ch in spoken_text:
        if ch in "，,、；;：:…—- ":
            if out and out[-1] != "_":
                out.append("_")
            continue
        if ch in "。！？!?~～\"'“”‘’()（）【】[]《》":
            continue
        lo = ch.lower()
        if "a" <= lo <= "z":
            if lo in ("b", "p", "m"):
                out.append("m")
            elif lo in ("a", "i", "u", "e", "o"):
                out.append(lo)
            elif lo == "y":
                out.append("i")
            elif lo == "w":
                out.append("u")
            else:
                out.append("aeiuo"[ord(lo) % 5])
            continue
        if "0" <= lo <= "9":
            out.append("oieaauoioi"[int(lo)])
            continue
        if "\u3040" <= ch <= "\u30ff":
            # 日文假名粗映射
            out.append("aiueo"[ord(ch) % 5])
            continue
        if "\u4e00" <= ch <= "\u9fff":
            if ch in _VISEME_BILABIAL:
                out.append("m")
            v = _CHAR_TO_VISEME.get(ch)
            if v is None:
                v = "aeioaieuou"[ord(ch) % 10]
            out.append(v)
    return "".join(out)[:140]


def detect_ending_cue(raw_line: str, spoken_text: str) -> str:
    s = (spoken_text or raw_line or "").strip()
    if not s:
        return "none"
    tail = s[-3:]
    if "？" in tail or "?" in tail:
        return "question"
    if "！" in tail or "!" in tail:
        return "exclaim"
    if "~" in tail or "～" in tail:
        return "tilde"
    if "…" in tail or "..." in tail or "。。" in tail:
        return "ellipsis"
    return "none"


def detect_mid_beats(spoken_text: str) -> list[float]:
    """检测长句中段的换气/转折点（归一化比例 0.22..0.82），用于说话中段自然换重心点头。"""
    s = (spoken_text or "").strip()
    n = len(s)
    if n < 14:
        return []
    beats: list[float] = []
    for m in re.finditer(r"[，,、；;]|(?:不过|但是|可是|而且|其实|话说|等等|哼|诶)", s):
        pos = m.start() / float(n)
        if 0.22 <= pos <= 0.82:
            if not beats or pos - beats[-1] >= 0.24:
                beats.append(round(pos, 2))
    return beats[:3]


def detect_gaze_bias(style: str, actions: list[str], spoken_text: str) -> str:
    hay = " ".join(actions) + " " + (spoken_text or "")
    if any(k in hay for k in ("撇过头", "别过脸", "别过头", "才不是", "才没有", "别看", "讨厌", "不好意思", "心虚")):
        return "shy_avert"
    if any(k in hay for k in ("让我想想", "好像", "难道", "按理说", "琢磨", "思考", "推理", "回忆")):
        return "think_up"
    if style == "shy":
        return "shy_avert"
    return "direct"


def resolve_speech_style(tone: str, expressions: list[str], micro: str, spoken_text: str) -> str:
    t = (tone or "").strip()
    if t in _TONE_TO_STYLE:
        return _TONE_TO_STYLE[t]
    for k, v in _TONE_TO_STYLE.items():
        if k in t:
            return v
    if "黑脸" in expressions or micro == "puff":
        return "angry"
    if "流泪" in expressions or micro == "sad":
        return "sad"
    if "圈圈眼" in expressions or "流冷汗" in expressions or micro == "shock":
        return "shock"
    if "屑屑眼" in expressions or micro in ("smug", "tsun_nose"):
        return "tsundere"
    if "脸红" in expressions or micro == "shy_bite":
        return "shy"
    if "爱心眼" in expressions or micro in ("smile", "wink", "tongue"):
        return "happy"
    if any(k in (spoken_text or "") for k in ("哼", "切，", "笨蛋", "才不是", "真是拿你没办法")):
        return "tsundere"
    if any(k in (spoken_text or "") for k in ("哈哈", "太好了", "好耶", "棒", "喜欢", "开心")):
        return "happy"
    return "focus"


def _maybe_pick_smart_gesture(
    style: str,
    tier: str,
    spoken_text: str,
    actions: list[str],
    *,
    allow_cooldown: bool = True,
) -> str:
    """在自然对话关键瞬间智能补全 3 套大肥鱼手势（带 14 秒冷却，绝不每句话乱挥手）。"""
    global _SMART_GESTURE_LAST_TS
    if len(spoken_text or "") < 6:
        return ""
    now = time.monotonic()
    if allow_cooldown and (now - _SMART_GESTURE_LAST_TS) < _SMART_GESTURE_COOLDOWN_SEC:
        return ""

    hay = " ".join(actions) + " " + (spoken_text or "")
    cand = ""
    if (
        (style in ("angry", "tsundere", "focus") and tier == "强")
        or any(k in hay for k in ("记住", "注意", "听好了", "告诉你", "不许", "绝对不能", "重点是", "先说好", "警告"))
    ):
        cand = "point_finger"
    elif (
        (style in ("shy", "shock") and tier == "强")
        or any(k in hay for k in ("吓我一跳", "吓死", "心跳", "保证", "发誓", "谢谢", "感动", "放心", "交给我", "我来"))
    ):
        cand = "hand_chest"
    elif (
        (style in ("happy", "tsundere") and any(k in hay for k in ("猜猜", "逗你", "笨蛋主人", "略略", "怎么样呀", "夸夸我", "小鱼干", "布丁")))
    ):
        cand = "foxtail"

    if cand and allow_cooldown:
        _SMART_GESTURE_LAST_TS = now
    return cand


def _is_speakable(text: str) -> bool:
    return bool(SPEAKABLE_RE.search(text or ""))


def split_sentences(text: str) -> list[str]:
    """与 tts_gsv 对齐的按句切分：按换行、句末标点与句中［语气］拆句，保留括号内上下文并合并句首旁白。"""
    raw = str(text or "").replace("\r\n", "\n").replace("\r", "\n")
    out: list[str] = []
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        buf = ""
        depth = 0
        for ch in line:
            buf += ch
            if ch in "【（(":
                depth += 1
            elif ch in "】）)":
                depth = max(0, depth - 1)
            elif ch == "［" and depth == 0 and buf[:-1].strip():
                out.append(buf[:-1].strip())
                buf = "［"
            elif ch in "。！？!?" and depth == 0:
                if buf.strip():
                    out.append(buf.strip())
                buf = ""
        if buf.strip():
            out.append(buf.strip())

    merged: list[str] = []
    for seg in out:
        if merged and not _is_speakable(seg):
            merged[-1] += seg
        else:
            merged.append(seg)

    fixed: list[str] = []
    for seg in merged:
        m = BRACKET_LEAD_RE.match(seg)
        if fixed and m:
            fixed[-1] += m.group(1)
            rest = seg[m.end() :].strip()
            if rest:
                fixed.append(rest)
            continue
        fixed.append(seg)
    return fixed


def _norm_match_key(text: str) -> str:
    s = clean_spoken_text(text)
    return MATCH_STRIP_RE.sub("", s).lower()


def _text_similarity(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    if a in b or b in a:
        return min(len(a), len(b)) / max(len(a), len(b))
    # 顺序字符重合率（对短句足够快且稳健）
    shorter, longer = (a, b) if len(a) <= len(b) else (b, a)
    pos = 0
    hit = 0
    for ch in shorter:
        idx = longer.find(ch, pos)
        if idx >= 0:
            hit += 1
            pos = idx + 1
    return hit / max(1, len(longer))


def match_outgoing_segment(
    txt: str,
    segments: list[dict[str, Any]],
    cursor: int,
    cfg: dict[str, Any],
) -> tuple[dict[str, Any], int]:
    """把实际发出的 Plain 文案与原始 LLM 切句对齐：字幕永远以 txt 为准，同时继承原句［语气］表情/兽耳。"""
    parsed = analyze_segment(txt, cfg)
    if not segments or cursor >= len(segments):
        return parsed, cursor

    out_key = _norm_match_key(txt)
    if not out_key:
        # 纯动作/纯旁白文字，尝试与当前游标段的 display_text 对齐
        raw_norm = MATCH_STRIP_RE.sub("", TONE_TAG_RE.sub("", txt)).lower()
        seg0 = segments[cursor]
        seg0_norm = MATCH_STRIP_RE.sub("", TONE_TAG_RE.sub("", str(seg0.get("raw_text") or ""))).lower()
        if raw_norm and seg0_norm and (raw_norm in seg0_norm or seg0_norm in raw_norm):
            merged = dict(seg0)
            merged["display_text"] = parsed["display_text"]
            merged["spoken_text"] = parsed["spoken_text"]
            return merged, cursor + 1
        return parsed, cursor

    # 在 [cursor, cursor + 6) 窗口内寻找最匹配的原始切句（或连续合并多句）
    win_end = min(len(segments), cursor + 6)
    best_idx = -1
    best_span = 1
    best_score = 0.0

    for i in range(cursor, win_end):
        seg_key = _norm_match_key(str(segments[i].get("raw_text") or segments[i].get("spoken_text") or ""))
        if not seg_key:
            continue
        score = _text_similarity(out_key, seg_key)
        # 略微优先靠前的游标位置，避免重复短句跳格
        weighted = score - (i - cursor) * 0.03
        if score >= 0.55 and weighted > best_score:
            best_score = weighted
            best_idx = i
            best_span = 1
        # 检查 tts_gsv 把相邻无语音句子用 \n 合并在一起的场景
        if len(out_key) > len(seg_key) + 2 and i + 1 < win_end:
            comb = seg_key
            for j in range(i + 1, min(win_end, i + 4)):
                nxt_key = _norm_match_key(str(segments[j].get("raw_text") or segments[j].get("spoken_text") or ""))
                if not nxt_key:
                    continue
                comb += nxt_key
                c_score = _text_similarity(out_key, comb)
                c_weighted = c_score - (i - cursor) * 0.03
                if c_score >= 0.65 and c_weighted > best_score:
                    best_score = c_weighted
                    best_idx = i
                    best_span = (j - i) + 1

    if best_idx < 0:
        # 未匹配（例如外部插件附加提示语），保持原游标不动，字幕直接按 txt 渲染
        return parsed, cursor

    base = dict(segments[best_idx])
    # 字幕文案与预计时长永远以实际发出的 txt 为准，杜绝音字错位
    base["raw_text"] = parsed["raw_text"]
    base["display_text"] = parsed["display_text"]
    base["spoken_text"] = parsed["spoken_text"]
    base["duration_hint"] = parsed["duration_hint"]
    base["visemes"] = parsed["visemes"]
    base["ending_cue"] = parsed["ending_cue"]
    base["mid_beats"] = parsed["mid_beats"]
    if parsed.get("gaze_bias") and parsed["gaze_bias"] != "direct":
        base["gaze_bias"] = parsed["gaze_bias"]
    if not base.get("tone") and parsed.get("tone"):
        base["tone"] = parsed["tone"]
        base["tier"] = parsed["tier"]
    if parsed.get("expressions"):
        base["expressions"] = _dedupe_expressions(list(base.get("expressions") or []) + list(parsed["expressions"]))
    if parsed.get("gesture") and not base.get("gesture"):
        base["gesture"] = parsed["gesture"]
    if parsed.get("micro") and not base.get("micro"):
        base["micro"] = parsed["micro"]
    if parsed.get("ear") and not base.get("ear"):
        base["ear"] = parsed["ear"]
    if parsed.get("sparkle"):
        base["sparkle"] = True
    if not base.get("speech_style"):
        base["speech_style"] = parsed.get("speech_style") or "focus"
    if not base.get("speech_intensity"):
        base["speech_intensity"] = parsed.get("speech_intensity") or 1.0
    return base, best_idx + best_span


def parse_tone_and_tier(raw_tag: str) -> tuple[str, str]:
    s = (raw_tag or "").strip()
    if not s:
        return "", "中"
    parts = [p for p in TIER_SEP_RE.split(s) if p]
    if len(parts) >= 2 and parts[-1] in ("弱", "中", "强"):
        return "".join(parts[:-1]), parts[-1]
    if len(s) >= 2 and s[-1] in ("弱", "中", "强"):
        return s[:-1], s[-1]
    return s, "中"


def format_bubble_text(
    line: str,
    *,
    show_inner: bool = False,
    show_tone_tag: bool = False,
) -> str:
    txt = str(line or "").strip()
    if not show_tone_tag:
        txt = TONE_TAG_RE.sub("", txt).strip()
    if not show_inner:
        txt = INNER_RE.sub("", txt).strip()
    return re.sub(r"\s{2,}", " ", txt).strip()


def clean_spoken_text(line: str) -> str:
    txt = TONE_TAG_RE.sub("", str(line or "")).strip()
    txt = ACTION_RE.sub("", txt)
    txt = INNER_RE.sub("", txt)
    return re.sub(r"\s+", " ", txt).strip()


def _dedupe_expressions(exps: list[str]) -> list[str]:
    out: list[str] = []
    for e in exps:
        if not e:
            continue
        if e in EYE_EXP_GROUP:
            out = [x for x in out if x not in EYE_EXP_GROUP]
        if e not in out:
            out.append(e)
    return out


def match_tone_rule(
    tone: str,
    tier: str,
    tone_rules: list[dict[str, Any]],
) -> dict[str, Any]:
    empty = {"expressions": [], "gesture": "", "micro": "", "ear": "", "sparkle": False, "duration": 7.0}
    if not tone:
        return empty
    t_low = tone.strip().lower()
    for rule in tone_rules:
        t_key = str(rule.get("tone") or "").strip()
        names = [t_key.lower()]
        names.extend(str(a).strip().lower() for a in (rule.get("aliases") or []))
        if t_low in names or any(n and n in t_low for n in names):
            if tier == "强" and isinstance(rule.get("strong_expressions"), list):
                exps = list(rule["strong_expressions"])
            elif tier == "弱" and isinstance(rule.get("weak_expressions"), list):
                exps = list(rule["weak_expressions"])
            else:
                exps = list(rule.get("expressions") or [])
            fallback = _DEFAULT_TONE_META.get(t_key) or {}
            base_micro = rule["micro"] if "micro" in rule else fallback.get("micro", "")
            micro = str(
                rule["strong_micro"]
                if (tier == "强" and rule.get("strong_micro"))
                else (base_micro or "")
            ).strip()
            ear = str((rule["ear"] if "ear" in rule else fallback.get("ear", "")) or "").strip()
            sparkle = bool(rule["sparkle"] if "sparkle" in rule else fallback.get("sparkle", False))
            return {
                "expressions": exps,
                "gesture": str(rule.get("gesture") or "").strip(),
                "micro": micro,
                "ear": ear,
                "sparkle": sparkle,
                "duration": float(rule.get("duration") or 7.0),
            }
    return empty


def match_action_rules(
    actions: list[str],
    full_text: str,
    action_rules: list[dict[str, Any]],
) -> dict[str, Any]:
    exps: list[str] = []
    gesture = ""
    micro = ""
    ear = ""
    sparkle = False
    dur = 7.0
    haystack = " ".join(actions) + " " + full_text
    for rule in action_rules:
        kws = [str(k).strip() for k in (rule.get("keywords") or []) if str(k).strip()]
        if any(kw in haystack for kw in kws):
            for e in rule.get("expressions") or []:
                exps.append(str(e))
            if rule.get("gesture") and not gesture:
                gesture = str(rule["gesture"]).strip()
            if rule.get("micro") and not micro:
                micro = str(rule["micro"]).strip()
            if rule.get("ear") and not ear:
                ear = str(rule["ear"]).strip()
            if rule.get("sparkle"):
                sparkle = True
            dur = max(dur, float(rule.get("duration") or 7.0))
    return {"expressions": exps, "gesture": gesture, "micro": micro, "ear": ear, "sparkle": sparkle, "duration": dur}


def fallback_punctuation_hints(spoken: str) -> tuple[list[str], str, str]:
    s = spoken or ""
    if any(k in s for k in ("？！", "!?", "?!", "什么！", "居然")):
        return ["圈圈眼"], "shock", "perk"
    if any(k in s for k in ("><", "＞＜", "呜哇")):
        return ["＞＜"], "pout", "press"
    if any(k in s for k in ("呜呜", "好难过", "伤心")):
        return ["流泪"], "sad", "droop"
    if any(k in s for k in ("鼓腮", "气鼓鼓", "哼！")):
        return ["脸红"], "puff", "flat"
    if any(k in s for k in ("哼", "切，", "切！", "无语", "撇嘴")):
        return ["屑屑眼"], "smug", "twitch_right"
    if any(k in s for k in ("哈哈", "太好了", "棒", "喜欢", "偷笑", "坏笑", "憋笑", "捂嘴笑")):
        return [], "smile", "wiggle"
    return [], "", ""


def analyze_segment(line: str, cfg: dict[str, Any]) -> dict[str, Any]:
    """解析单句回复，产出气泡文案 + 表情/微表情/兽耳/星光/手势调度载荷（0 LLM Token）。"""
    bridge = cfg.get("bridge") or {}
    mapping = cfg.get("mapping") or {}
    auto_exp = bool(mapping.get("enable_auto_expression", True))
    use_micro = bool(mapping.get("enable_micro_expressions", True))
    use_ear = bool(mapping.get("enable_ear_reactions", True))

    m_tone = TONE_TAG_RE.match(line or "")
    raw_tag = m_tone.group(1).strip() if m_tone else ""
    tone, tier = parse_tone_and_tier(raw_tag)
    actions = [m.group(1).strip() for m in ACTION_RE.finditer(line or "") if m.group(1).strip()]

    display_text = format_bubble_text(
        line,
        show_inner=bool(bridge.get("show_inner_in_bubble", False)),
        show_tone_tag=bool(bridge.get("show_tone_tag_in_bubble", False)),
    )
    spoken_text = clean_spoken_text(line)
    if not display_text:
        display_text = spoken_text or line.strip()

    exps: list[str] = []
    gesture = ""
    micro = ""
    ear = ""
    sparkle = False
    hold_sec = max(2.0, min(30.0, float(bridge.get("bubble_hold_sec") or 7.5)))
    reset_sec = max(2.0, min(60.0, float(mapping.get("auto_reset_sec") or 8.0)))

    if auto_exp:
        t_hit = match_tone_rule(tone, tier, mapping.get("tones") or [])
        exps.extend(t_hit["expressions"])
        if t_hit["gesture"]:
            gesture = t_hit["gesture"]
        if t_hit["micro"]:
            micro = t_hit["micro"]
        if t_hit["ear"]:
            ear = t_hit["ear"]
        if t_hit["sparkle"]:
            sparkle = True

        a_hit = match_action_rules(actions, spoken_text, mapping.get("actions") or [])
        exps.extend(a_hit["expressions"])
        if a_hit["gesture"]:
            gesture = a_hit["gesture"]
        if a_hit["micro"]:
            micro = a_hit["micro"]
        if a_hit["ear"]:
            ear = a_hit["ear"]
        if a_hit["sparkle"]:
            sparkle = True

        if not exps and not gesture and not micro:
            fb_exps, fb_micro, fb_ear = fallback_punctuation_hints(" ".join(actions) + " " + spoken_text)
            exps.extend(fb_exps)
            if fb_micro:
                micro = fb_micro
            if fb_ear:
                ear = fb_ear

    exps = _dedupe_expressions(exps)
    if not use_micro:
        micro = ""
    if not use_ear:
        ear = ""

    char_cnt = len(re.sub(r"[\s，。！？、,.!?;；：:…~—\-]+", "", spoken_text))
    duration_hint = round(max(1.2, min(12.0, char_cnt * 0.16 + 0.5)), 2) if char_cnt > 0 else 0.0

    speech_style = resolve_speech_style(tone, exps, micro, spoken_text)
    ending_cue = detect_ending_cue(line, spoken_text)
    base_int = 1.32 if tier == "强" else (0.65 if tier == "弱" else 1.0)
    if ending_cue == "exclaim":
        base_int = min(1.45, base_int + 0.14)
    elif ending_cue == "ellipsis":
        base_int = max(0.55, base_int - 0.15)
    gaze_bias = detect_gaze_bias(speech_style, actions, spoken_text)
    visemes = build_viseme_sequence(spoken_text)
    mid_beats = detect_mid_beats(spoken_text)

    if auto_exp and not gesture:
        gesture = _maybe_pick_smart_gesture(speech_style, tier, spoken_text, actions, allow_cooldown=True)

    return {
        "raw_text": line.strip(),
        "display_text": display_text,
        "spoken_text": spoken_text,
        "tone": tone,
        "tier": tier,
        "actions": actions,
        "expressions": exps,
        "micro": micro,
        "ear": ear,
        "sparkle": sparkle,
        "gesture": gesture,
        "speech_style": speech_style,
        "speech_intensity": round(base_int, 2),
        "ending_cue": ending_cue,
        "gaze_bias": gaze_bias,
        "visemes": visemes,
        "mid_beats": mid_beats,
        "hold_sec": round(hold_sec, 2),
        "reset_sec": round(reset_sec, 2),
        "duration_hint": duration_hint,
    }


def analyze_reply(raw_text: str, cfg: dict[str, Any]) -> list[dict[str, Any]]:
    lines = split_sentences(raw_text)
    if not lines:
        return []
    out: list[dict[str, Any]] = []
    last_state: dict[str, Any] = {
        "tone": "", "tier": "中", "expressions": [], "micro": "", "ear": "", "sparkle": False,
        "speech_style": "focus", "speech_intensity": 1.0,
    }
    for ln in lines:
        seg = analyze_segment(ln, cfg)
        inherited_tone = False
        if not seg["tone"] and last_state["tone"]:
            seg["tone"] = last_state["tone"]
            seg["tier"] = last_state["tier"]
            inherited_tone = True
        if not seg["expressions"] and not seg["micro"] and (last_state["expressions"] or last_state["micro"]):
            seg["expressions"] = list(last_state["expressions"])
            seg["micro"] = last_state["micro"]
            if not seg["ear"]:
                seg["ear"] = last_state["ear"]
            if not seg["sparkle"] and last_state["sparkle"]:
                seg["sparkle"] = True
            inherited_tone = True
        if inherited_tone:
            seg["speech_style"] = resolve_speech_style(
                seg["tone"], seg["expressions"], seg["micro"], seg["spoken_text"]
            )
            seg["speech_intensity"] = round(max(0.55, float(last_state.get("speech_intensity") or 1.0) * 0.92), 2)
            if seg["gaze_bias"] == "direct":
                seg["gaze_bias"] = detect_gaze_bias(seg["speech_style"], seg["actions"], seg["spoken_text"])
        if seg["tone"] or seg["expressions"] or seg["micro"]:
            last_state = {
                "tone": seg["tone"],
                "tier": seg["tier"],
                "expressions": list(seg["expressions"]),
                "micro": seg["micro"],
                "ear": seg["ear"],
                "sparkle": bool(seg["sparkle"]),
                "speech_style": seg["speech_style"],
                "speech_intensity": seg["speech_intensity"],
            }
        out.append(seg)
    return out


def pick_touch_reaction(zone: str, kind: str = "tap") -> dict[str, Any]:
    """精细 8 部位 + 单击/来回抚摸/连戳升级的本地零 Token 反馈。"""
    z = zone if zone in pet_config.DEFAULT_INTERACTION_QUIPS else "body"
    z_bank = pet_config.DEFAULT_INTERACTION_QUIPS[z]
    if kind in z_bank and z_bank[kind]:
        k = kind
    elif "tap" in z_bank and z_bank["tap"]:
        k = "tap"
    else:
        k = next(iter(z_bank))
    item = random.choice(z_bank[k])
    txt = item["text"]
    exps = list(item.get("expressions") or [])
    micro = str(item.get("micro") or "")
    style = resolve_speech_style("", exps, micro, txt)
    return {
        "zone": z,
        "kind": k,
        "display_text": txt,
        "spoken_text": txt,
        "expressions": exps,
        "micro": micro,
        "ear": str(item.get("ear") or ""),
        "sparkle": bool(item.get("sparkle", False)),
        "gesture": str(item.get("gesture") or ""),
        "speech_style": style,
        "speech_intensity": 1.15 if k == "combo" else 0.95,
        "ending_cue": detect_ending_cue(txt, txt),
        "gaze_bias": detect_gaze_bias(style, [], txt),
        "visemes": build_viseme_sequence(txt),
        "mid_beats": detect_mid_beats(txt),
        "hold_sec": 4.6 if k == "tap" else 5.8,
        "reset_sec": 4.6 if k == "tap" else 5.8,
        "duration_hint": round(max(1.4, len(txt) * 0.12), 2),
        "source": "touch",
    }
