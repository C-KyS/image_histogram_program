/**
 * pages/index/index.js — 主页逻辑
 * 对应 Flutter：lib/ui/home_page.dart
 */
const { computeHistogram, makeSyntheticRgba, compareImplementations } = require('../../utils/histogram.js');
const { formatMp, loadImagePixels, rgbaToTempFilePath, drawHistogram } = require('../../utils/util.js');

const SYNTH_W = 3000;
const PREVIEW_MAX_EDGE = 1200; // 仅预览缩略图，直方图仍用原图尺寸
const SYNTH_H = 2000;
const SAMPLE_PATH = '/images/sample_photo.jpg';

Page({
  data: {
    previewSrc: '',
    previewHint: '尚未选择图像',
    processing: false,
    comparing: false,
    comparison: null,
    error: '',
    imgW: 0,
    imgH: 0,
    mp: '0.0',
    elapsedMs: '0.00',
    pass: false,
    hasResult: false,
  },

  _offscreen: null,
  _offCtx: null,
  _histCanvas: null,
  _histCtx: null,
  _normalized: null,

  onReady() {
    this._initOffscreen();
  },

  /** 初始化离屏 Canvas（始终存在于 DOM） */
  _initOffscreen() {
    wx.createSelectorQuery()
      .select('#offscreen')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res[0]) return;
        const canvas = res[0].node;
        this._offscreen = canvas;
        this._offCtx = canvas.getContext('2d');
      });
  },

  /** 懒加载直方图 Canvas（在 wx:if 渲染后调用） */
  _ensureHistCanvas() {
    return new Promise((resolve) => {
      if (this._histCtx && this._histCanvas) return resolve(true);
      wx.createSelectorQuery()
        .select('#histCanvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res[0] || !res[0].node) return resolve(false);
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
          resolve(true);
        });
    });
  },

  /** 绘制直方图到可见 Canvas */
  _drawHistogram(normalized) {
    this._ensureHistCanvas().then((ok) => {
      if (!ok || !this._histCtx || !this._histCanvas) return;
      const dpr = wx.getSystemInfoSync().pixelRatio || 1;
      const cw = this._histCanvas.width / dpr;
      const ch = this._histCanvas.height / dpr;
      drawHistogram(this._histCtx, normalized, cw, ch);
    });
  },

  /** 统一：算完直方图后更新界面 */
  _showResult({ normalized, elapsedMs, w, h, previewSrc, previewHint }) {
    this._normalized = normalized;
    const pass = elapsedMs <= 300;

    // 重置 hist canvas 引用（wx:if 销毁后需重新绑定）
    this._histCanvas = null;
    this._histCtx = null;

    this.setData({
      previewSrc: previewSrc || '',
      previewHint: previewHint || '',
      processing: false,
      error: '',
      imgW: w,
      imgH: h,
      mp: formatMp(w, h),
      elapsedMs: elapsedMs.toFixed(2),
      pass,
      hasResult: true,
    }, () => {
      this._drawHistogram(normalized);
    });
  },

  _setProcessing(on) {
    this.setData({ processing: on, error: '' });
  },

  _fail(msg) {
    this.setData({ processing: false, error: String(msg) });
  },

  _ensureOffscreen() {
    return new Promise((resolve, reject) => {
      let n = 0;
      const tick = () => {
        if (this._offscreen && this._offCtx) return resolve();
        if (++n > 40) return reject(new Error('Canvas 初始化超时，请重新编译'));
        setTimeout(tick, 50);
      };
      tick();
    });
  },

  async _computeFromPath(path, previewSrc, previewHint) {
    try {
      this._setProcessing(true);
      await this._ensureOffscreen();
      const { rgba, w, h } = await loadImagePixels(
        this._offscreen, this._offCtx, path
      );
      const result = computeHistogram(rgba, w, h);
      this._showResult({
        normalized: result.normalized,
        elapsedMs: result.elapsedMs,
        w, h,
        previewSrc,
        previewHint,
      });
    } catch (e) {
      this._fail(e.message || e);
    }
  },

  onPickAlbum() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album'],
      success: (res) => {
        const path = res.tempFiles[0].tempFilePath;
        this._computeFromPath(path, path, '');
      },
      fail: () => {},
    });
  },

  onPickCamera() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['camera'],
      success: (res) => {
        const path = res.tempFiles[0].tempFilePath;
        this._computeFromPath(path, path, '');
      },
      fail: () => {},
    });
  },

  async onSynthetic() {
    try {
      this._setProcessing(true);
      await this._ensureOffscreen();
      await new Promise((r) => setTimeout(r, 16));

      const rgba = makeSyntheticRgba(SYNTH_W, SYNTH_H);
      const result = computeHistogram(rgba, SYNTH_W, SYNTH_H);
      const previewSrc = await rgbaToTempFilePath(
        this._offscreen, rgba, SYNTH_W, SYNTH_H, PREVIEW_MAX_EDGE
      );

      this._showResult({
        normalized: result.normalized,
        elapsedMs: result.elapsedMs,
        w: SYNTH_W,
        h: SYNTH_H,
        previewSrc,
        previewHint: '',
      });
    } catch (e) {
      this._fail(e.message || e);
    }
  },

  onAssetSample() {
    this._computeFromPath(SAMPLE_PATH, SAMPLE_PATH, '');
  },

  /** 三实现性能对比 — 对应 home_page.dart _runComparison */
  async onComparison() {
    try {
      this.setData({ comparing: true, comparison: null, error: '' });
      await new Promise((r) => setTimeout(r, 16));

      const rgba = makeSyntheticRgba(SYNTH_W, SYNTH_H);
      const raw = compareImplementations(rgba, SYNTH_W, SYNTH_H);
      const comparison = raw.map((r) => ({
        name: r.name,
        elapsedStr: r.elapsedMs.toFixed(2),
        speedupStr: r.speedup.toFixed(2),
        precision: r.mismatchBins === 0 ? '精确' : `±1×${r.mismatchBins}`,
      }));

      this.setData({ comparing: false, comparison });
    } catch (e) {
      this.setData({ comparing: false, error: String(e.message || e) });
    }
  },

  /** 跳转实时相机直方图页 — 对应 CameraHistogramPage */
  onOpenCamera() {
    wx.navigateTo({ url: '/pages/camera/camera' });
  },
});
