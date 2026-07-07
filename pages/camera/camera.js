/**
 * pages/camera/camera.js — 实时相机灰度直方图
 * 对应 Flutter：lib/ui/camera_page.dart
 */
const { computeHistogram, computeGrayHistogram } = require('../../utils/histogram.js');
const { drawHistogram } = require('../../utils/util.js');

Page({
  data: {
    error: '',
    ready: false,
    elapsedMs: '0.00',
  },

  _cameraCtx: null,
  _frameListener: null,
  _busy: false,
  _histCanvas: null,
  _histCtx: null,

  onReady() {
    this._initHistCanvas();
  },

  onCameraInit() {
    this._cameraCtx = wx.createCameraContext();
    this._frameListener = this._cameraCtx.onCameraFrame(this._onFrame.bind(this));
    this._frameListener.start();
    this.setData({ ready: true });
  },

  onCameraError(e) {
    this.setData({ error: e.detail.errMsg || '相机初始化失败' });
  },

  _initHistCanvas() {
    wx.createSelectorQuery()
      .select('#histCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res[0] || !res[0].node) return;
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        const dpr = wx.getSystemInfoSync().pixelRatio || 1;
        const w = res[0].width;
        const h = res[0].height;
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        ctx.scale(dpr, dpr);
        this._histCanvas = canvas;
        this._histCtx = ctx;
      });
  },

  _onFrame(frame) {
    if (this._busy) return;
    this._busy = true;
    try {
      const { width, height, data } = frame;
      const bytes = new Uint8Array(data);
      const pixels = width * height;
      let result;

      if (bytes.length === pixels * 4) {
        // RGBA 帧：走 RGB→灰度 路径
        result = computeHistogram(bytes, width, height);
      } else {
        // 灰度 / Y 平面：直接统计
        const rowStride = Math.floor(bytes.length / height);
        result = computeGrayHistogram(bytes, width, height, rowStride);
      }

      if (this._histCtx && this._histCanvas) {
        const dpr = wx.getSystemInfoSync().pixelRatio || 1;
        const cw = this._histCanvas.width / dpr;
        const ch = this._histCanvas.height / dpr;
        drawHistogram(this._histCtx, result.normalized, cw, ch);
      }

      this.setData({ elapsedMs: result.elapsedMs.toFixed(2) });
    } catch (e) {
      console.error('帧处理失败', e);
    } finally {
      this._busy = false;
    }
  },

  onUnload() {
    if (this._frameListener) {
      this._frameListener.stop();
      this._frameListener = null;
    }
  },
});
