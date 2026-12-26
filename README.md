# 大肥鱼桌宠 (`astrbot_plugin_live2d_pet`)

轻量级 **AstrBot 4.30+** Windows Live2D（Cubism 4 / 5）桌面伙伴插件，内置无边框透明 WebView2 桌面宿主（`PetHost.exe`）与可视化侧边栏控制台。

> 本插件**完全独立运行**，不强制依赖任何其他第三方插件，也不内置大体积模型或皮肤资源；模型与皮肤包均可按需单独下载、填路径即用，也可替换为你自己的任意 Cubism 4/5 Live2D 模型。

---

## 核心特性

- **开箱即用的轻量桌面宿主**：内置 Windows WebView2 透明无边框窗口，支持总开关一键彻底关闭（0 内存/显存占用）、2K / 1K 贴图降采样缓存、动态降帧、全屏自动休眠。
- **零 Token 灵动演绎引擎**：
  - 本地解析聊天语气标签、标点与关键词，驱动表情、微表情（VBridger）、兽耳、手势与 6 节尾巴摆动。
  - 支持情绪性格化说话肢体（起承转合、停顿换重心、标点收尾）与中英日文本韵母 + 声波融合真五元音口型。
- **精细桌面互动**：8 部位点击与连戳、鼠标揉头/顺耳、拖拽惯性与晃晕彩蛋、挂机打盹、番茄钟、拖放图片投喂、主会话双向同轨聊天。
- **外置模型与多套换装皮肤**：
  - 支持指定任意 Live2D 模型目录（含 `.model3.json`），兼容解压后嵌套外层文件夹自动识别。
  - 支持指定外置皮肤包目录（`skins_dir`），兼容「皮肤总目录」「解压外层包装目录」「单个皮肤目录」三种结构，热切换换装不改动原模型文件。
- **全部跨插件联动均为可选配置**：
  - 不安装任何其他插件即可完整使用；若安装了语音（TTS）、主动消息或陪看插件，可在侧边栏「可选插件联动」卡片中按需开启并自定义字段。

---

## 安装与使用步骤

### 1. 安装插件
- **方式 A（推荐，GitHub 一键安装）**：在 AstrBot WebUI **插件管理 → 安装插件 → 从 GitHub 链接安装** 中粘贴：
  ```text
  https://github.com/kkbeee/astrbot_plugin_live2d_pet
  ```
- **方式 B（本地压缩包上传）**：前往 [Releases 页面](https://github.com/kkbeee/astrbot_plugin_live2d_pet/releases) 下载 `astrbot_plugin_live2d_pet.zip`，在 AstrBot **插件管理 → 从本地上传插件** 中直接导入。

> 运行环境要求：Windows 10 / 11（系统自带 Microsoft Edge WebView2 Runtime；若精简系统缺失，可前往微软官网安装 Evergreen WebView2 Runtime）。

### 2. 获取并配置 Live2D 模型（可选）
本插件仓库**不内置、也不重新分发**任何第三方 Live2D 完整模型文件（保持插件本体轻量，约 1.4 MB）。你可以自行获取配套的大肥鱼免费配布模型，或使用任意你喜欢的 Cubism 4/5 模型：

> **大肥鱼（DeepSeek-chan）原版模型来源与署名**：
> - 模型名称：DeepSeek-chan（大肥鱼）
> - 原画及拆分：**神宫凉子**（Bilibili 搜索「神宫凉子」进入作者主页获取原始发布链接）
> - Live2D 建模：**霓虹猫_NeonNeko**
> - 模型性质：神宫凉子免费公开配布模型（请严格遵守模型附带的《使用须知》，禁止二次销售与擅自重新分发完整模型文件）

1. 从原作者原始发布渠道下载并解压模型到本地任意目录，例如：`D:\Live2D\DeepSeek`
2. 打开 AstrBot 左侧边栏 **「大肥鱼桌宠」**（或在插件配置中填写）：
   - 在 **「Live2D 模型目录路径」** 中填入解压后的文件夹路径（填 `D:\Live2D\DeepSeek` 或其外层目录均可，插件会自动向下搜索 `.model3.json`）。
   - 或者不填路径，直接将解压后的模型目录放进 `data/plugin_data/astrbot_plugin_live2d_pet/models/`，插件会自动探测。
3. 点击保存并开启总开关即可拉起桌面伙伴。

### 3. 下载并配置二创换装皮肤包（可选）
如需搭配 6 套免费二创换装贴图包（黑色礼服、白色礼服、圣诞限定、JK 制服、水手服、凤冠霞帔长/短裙），可前往 [Releases 页面](https://github.com/kkbeee/astrbot_plugin_live2d_pet/releases) 下载 `dafeiyu_skins_pack.zip`（**仅含二创贴图与挂件，不含原版模型文件，必须先自行获取上述原作者免费原版模型后方可使用；严禁商用或倒卖**）：

1. 将 `dafeiyu_skins_pack.zip` 解压到本地任意目录，例如：`D:\Live2D\dafeiyu_skins`
2. 在侧边栏 **「自定义皮肤包目录路径 (`skins_dir`)」** 填入该路径并保存（或直接放入 `data/plugin_data/astrbot_plugin_live2d_pet/skins/`）。
3. 在侧边栏 **「穿搭与外观」** 中直接切换任意皮肤（支持即时预热缓存与长/短裙款切换）。

### 4. 可选插件联动（按需开启）
在侧边栏 **「设置 → 可选插件联动」** 中自由配置：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| 联动语音插件 (`enable_tts_sync`) | 开启 | 自动捕获任意 AstrBot TTS 插件产出的音频，在桌面同步播音并驱动真波形口型；未装 TTS 插件时无任何副作用，自动走纯文字模拟口型 |
| 语音配对等待 (`tts_pair_wait_sec`) | `1.4` 秒 | 逐条发送文字+语音时的配对窗口；纯文字用户设为 `0` 可零延迟立即出字 |
| 联动陪看插件 (`enable_watch_bridge`) | **关闭** | 开启后允许外部陪看插件通过 `127.0.0.1:<port>/external/watch_*` 推送伴看状态与吐槽 |
| 主动消息前缀 (`proactive_msg_prefix`) | `proactive` | 用于识别主动聊天插件的消息 ID 前缀 |
| 陪看事件标记键 (`watch_event_extra_key`) | `bili_watch_origin` | 用于识别外部陪看事件的 `event.extra` 键名 |
| 跳过语音口型键 (`skip_tts_extra_keys`) | `rvc_skip_tts` | 逗号分隔；命中时跳过语音口型（防 RVC 翻唱 MP3 误触发说话口型） |
| 忽略指令标记键 (`ignore_cmd_extra_keys`) | `tts_gsv_cmd` | 逗号分隔；命中时忽略其他插件管理指令输出，避免刷屏气泡 |
| 外部推送 Token (`external_api_token`) | 空 | 可选鉴权令牌；非空时外部调用需带 `X-Pet-Token` 请求头或 `?token=` 参数 |

---

## 常用聊天指令

- `/打开桌宠`（别名：`/开启桌宠`、`/启动桌宠`）
- `/关闭桌宠`（别名：`/关掉桌宠`、`/停止桌宠`）
- `/桌宠状态`

---

## 版权与署名说明

- **插件本体与 6 套二创换装皮肤包**：
  - 作者：**kkbeee**（仓库：[kkbeee/astrbot_plugin_live2d_pet](https://github.com/kkbeee/astrbot_plugin_live2d_pet)）
  - 6 套定制换装皮肤包（`dafeiyu_skins_pack.zip`）采用 **CC BY-NC-SA 4.0（署名 - 非商业性使用 - 相同方式共享）** 免费公开分享：允许个人使用、直播/视频展示与非商业学习改绘，公开使用请保留作者署名与仓库出处；**严禁倒卖、付费打包、商用、抹去署名或冒充原创**。
- **配套原版 Live2D 模型来源与致谢**：
  - 模型名称：DeepSeek-chan（大肥鱼）
  - 原画及拆分：**神宫凉子**（Bilibili：神宫凉子）
  - Live2D 建模：**霓虹猫_NeonNeko**
  - 本仓库不重新分发原版模型文件，请前往原作者主页获取并遵守原版附带的《使用须知》。

