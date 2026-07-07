# image_histogram_program

图像直方图计算及性能优化小程序版本，杭电软件开发实践 3。

这是一个微信小程序项目，围绕“图片灰度直方图统计”和“性能对比”展开，支持从相册选图、拍照取图、内置渐变图测试、内置样张测试，以及实时相机灰度直方图展示。

## 功能

- 相册选择图片并计算灰度直方图。
- 拍照后直接计算灰度直方图。
- 使用内置渐变图进行基准测试，便于观察性能表现。
- 使用内置真实样张快速验证功能。
- 对比三种实现的性能：单线程标量、多线程标量、NEON 多线程。
- 打开相机页面后，实时显示相机帧的灰度直方图。

## 计算说明

- 灰度口径与原项目保持一致：灰度值由 R、G、B 按 0.299、0.587、0.114 加权得到。
- 统计后会进行归一化，直方图输出范围为 0 到 100。
- 页面中展示的耗时只统计“直方图统计 + 归一化”，不包含图片解码和绘制。
- 相机页会根据帧数据类型自动处理 RGBA 帧或灰度 / Y 平面数据。

## 目录结构

```text
image_histogram_program/
├── app.js
├── app.json
├── app.wxss
├── images/
│   └── sample_photo.jpg
├── pages/
│   ├── camera/
│   │   ├── camera.js
│   │   ├── camera.json
│   │   ├── camera.wxml
│   │   └── camera.wxss
│   └── index/
│       ├── index.js
│       ├── index.json
│       ├── index.wxml
│       └── index.wxss
├── utils/
│   ├── histogram.js
│   └── util.js
└── project.config.json
```

## 运行方式

1. 使用微信开发者工具打开本项目目录。
2. 允许工具读取项目配置并完成编译。
3. 在首页选择图片、拍照，或者直接点击内置渐变图与样张测试。
4. 如需实时相机直方图，请点击“实时相机直方图”，并允许相机权限。

## 权限说明

- 本项目需要相机权限，用于实时相机灰度直方图。
- 首页的相册选择功能由微信小程序能力直接提供，无需额外配置。

## 开发说明

- 首页逻辑位于 [pages/index/index.js](pages/index/index.js)。
- 相机页逻辑位于 [pages/camera/camera.js](pages/camera/camera.js)。
- 直方图核心算法位于 [utils/histogram.js](utils/histogram.js)。
- 图片加载、绘图和导出辅助函数位于 [utils/util.js](utils/util.js)。

## 备注

- 项目内置样张位于 [images/sample_photo.jpg](images/sample_photo.jpg)。
- 页面标题与相机权限文案已在 [app.json](app.json) 中配置。
