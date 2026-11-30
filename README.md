# 一掌山河

用摄像头识别手势的网页破坏游戏：挥手劈山，聚气炸屋。青绿山水风格，山体、建筑和音效由代码生成。

![青绿山水间，玩家挥掌击碎建筑](docs/landscape.jpg)

## 用 AI 创作

本项目的提示词收录在 [prompt.md](prompt.md)。

- **从零搭建**　在空目录中打开你的编程 AI，复制[从零搭建提示词](prompt.md#从零搭建)，让它从第一行代码开始实现。
- **基于本项目二创**　克隆本仓库，用编程 AI 打开项目目录，再选一个方向：[一刀断桥](prompt.md#一刀断桥)、[把山河冻成冰川](prompt.md#把山河冻成冰川)、[三十秒连破](prompt.md#三十秒连破)。每个示例都可单独复制。

## 运行

使用 Node.js 22.12 或更高版本。在项目根目录执行以下命令，安装依赖并下载摄像头手势识别所用的 MediaPipe Hand Landmarker 模型。

```bash
npm ci
curl -fL https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task -o public/hand/hand_landmarker.task
npm run dev
```

打开 http://localhost:5188 。`npm test` 跑切割与手势测试，`npm run build` 输出到 `dist/`（可独立托管；摄像头需要 HTTPS 或 localhost）。

## 操作

| 招式 | 手势 | 鼠标 / 触屏 |
|---|---|---|
| 劈 | 张手快速挥砍，切口沿挥手方向 | 按住左键快划 |
| 炸 | 握拳聚气，快速挥出或张开手；元气弹渐变成紫色，握满 1.5 秒全紫，紫色爆炸威力翻倍 | 按住蓄力（或按住右键），松开 |
| 复 | 双掌张开静举一秒 | R 键 |

坐在离镜头半米到一米、光线正面照手时识别最稳。画面只在本机识别，不上传、不保存。

## 代码

- `src/slice.js` 任意封闭网格的平面切割与断面补面
- `src/destruct.js` 物理、劈砍、爆炸、复原（Rapier），以及岩石 / 墙 / 木 / 瓦 / 石的程序材质
- `src/shapes.js` 山、浮空岛、民居、大殿、塔、桥等几何
- `src/world.js` 场景布局、地形、湖面倒影、天空、云海、瀑布
- `src/flora.js` 山林、地面树木、草、花、芦苇；`src/atmos.js` 光照方向与大气雾
- `src/hand.js` 画面里的手（骨骼模型、护腕衣袖、挥砍拖光）；`src/gestures.js` 手势判定，灵敏度在顶部 `CFG`
- `src/predict.js` 手的位置预测（抵消识别延迟）；手感偏拖就调大 `maxLead`，急停冲过头就调小
- `src/camera.js`、`public/hand/track.js` 摄像头与 Worker 内的手部追踪（MediaPipe）
- `src/fx.js`、`src/textures.js`、`src/audio.js` 特效、程序贴图、合成音效

画质随帧率自动调整，上限是 `main.js` 里的 `maxQ`。

手模型 `public/hand/model/right.glb` 来自 WebXR Input Profiles（MIT，许可见同目录 LICENSE.md）。

## 许可

原创代码采用 [MIT 许可证](LICENSE)。手势识别模型由 Google MediaPipe 提供。
