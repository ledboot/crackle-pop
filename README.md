# 脆爆！CracklePop

一款面向 **iOS、Android、Web 三端共用** 的极速触感解压游戏。打开即捏，零学习门槛，内置五大物理拟真材质（气泡膜 / 软弹捏泡物理变形 / 碎冰块 / 机械轴 / 脆釉糖）、纯 Web Audio 实时物理拟音、多指滑爆/双指捏爆与跨端同图挑战码。

详细玩法与系统设计见 [docs/GAME_DESIGN.md](./docs/GAME_DESIGN.md)。

---

## 核心特性

- **三端一套代码**：基于 Vite + TypeScript + HTML5 Canvas 2D + Capacitor 构建，同时产出 Web / PWA、iOS 原生工程与 Android 原生工程。
- **打开即玩、极速解压**：无冗长新手引导和失败惩罚；支持点爆、连续滑爆、手机多指同划、桌面键盘狂敲。
- **3D 潮玩软胶美术素材（Nano Banana 设计）**：内置 1024×1024 App 图标（`public/assets/app-icon-1024.png`、PWA/iOS 图标）以及 24 张透明通道 3D 精灵贴图（`public/assets/sprites/`），与 Canvas 物理渲染（含软弹捏泡 16 点贝塞尔形变贴图映射）无缝融合。
- **五大触感材质**：气泡膜、**软弹捏泡（实时软体物理变形、按捏蓄压、双指挤压与邻泡弹性波）**、碎冰块、机械轴、脆釉糖——视觉光影、粒子碎屑与 Web Audio 实时合成音效全套联动。
- **三大模式**：
  - **45 秒极速（Blitz）**：节奏逐级升温、同色多米诺连爆、蓄压星泡/十字震波与 6 秒 FEVER 狂热爆发。
  - **无限解压（Zen）**：无倒计时压力，附带「一键满盘」模拟捏完整张气泡膜翻面重捏。
  - **同图挑战（Challenge）**：确定性随机种子（`?seed=XXXX`），iOS / Android / Web 好友输入同一口令即可玩完全相同的 45 秒关卡。
- **中英文双语支持**：自动识别系统语言（中文 / English），支持顶部一键实时切换 `EN / 中`（支持 `?lang=en` / `?lang=zh` 参数），所有界面、材质名称、Canvas 飘字、结算小票与三端分享文案全量同步切换。
- **三端触觉震动桥接**：原生包自动调用 `@capacitor/haptics`（iOS Taptic Engine / Android 震动反馈），移动浏览器自动降级至 `navigator.vibrate`。

---

## 快速开始（Web 端）

```bash
cd crackle-pop
npm install
npm run dev
```

启动后：
- 电脑浏览器访问终端输出的地址（默认 `http://localhost:5173`）。
- 同一局域网下的 **iPhone / Android 手机** 可直接访问局域网 IP 地址试玩，并可通过浏览器的「添加到主屏幕」作为 PWA 全屏离线使用。

---

## 打包至 iOS 与 Android（Capacitor 原生 App）

项目已预配置 `capacitor.config.ts` 与原生触觉/状态栏插件：

### 1. 构建 Web 产物
```bash
npm run build
```

### 2. 生成并打开 iOS 工程（需 macOS + Xcode）
```bash
npx cap add ios
npm run cap:ios
```

### 3. 生成并打开 Android 工程（需 Android Studio）
```bash
npx cap add android
npm run cap:android
```

后续修改代码后，只需执行 `npm run cap:sync` 即可将最新构建同步至 iOS 与 Android 原生工程。

---

## 运行测试与构建检查

```bash
npm test
npm run build
```

---

## 桌面端快捷操作

- **鼠标**：点击或按住连续拖划。
- **键盘**：`1-6`、`Q-Y`、`A-H`、`Z-N` 直接对应盘面单元按下爆破；`Space` 触发脉冲爆破或禅压满盘；结算界面按 `Enter` 快速重开，`Esc` 关闭弹窗。
