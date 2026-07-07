/**
 * histogram.js — 灰度直方图计算核心
 * 对应 Flutter/C++ 项目：native/histogram.cpp（三种实现 + 对比）
 *
 * 口径（必须与 Flutter 一致）：
 *   gray = round(R×0.299 + G×0.587 + B×0.114)
 *   out[i] = round(count[i] / max × 100)，max==0 时全 0
 *   耗时只计「统计 + 归一化」，不含解码/绘制
 */

const HIST_IMPL_SCALAR_ST = 0;
const HIST_IMPL_SCALAR_MT = 1;
const HIST_IMPL_NEON_MT = 2;

/** 单像素灰度化，与 C++ gray_of() 一致 */
function grayOf(r, g, b) {
  let gray = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
  if (gray > 255) gray = 255;
  if (gray < 0) gray = 0;
  return gray;
}

/** float32 灰度化（模拟 NEON，个别 bin 可能有 ±1 舍入差） */
function grayOfFloat32(r, g, b) {
  const gray = Math.fround(r) * 0.299 + Math.fround(g) * 0.587 + Math.fround(b) * 0.114;
  let gi = Math.round(gray);
  if (gi > 255) gi = 255;
  if (gi < 0) gi = 0;
  return gi;
}

function normalizeHist(hist) {
  let max = 0;
  for (let i = 0; i < 256; i++) {
    if (hist[i] > max) max = hist[i];
  }
  const out = new Array(256).fill(0);
  if (max > 0) {
    // 与 C++ (count*100 + max/2) / max 整数除法一致
    for (let i = 0; i < 256; i++) {
      out[i] = Math.floor((hist[i] * 100 + max / 2) / max);
    }
  }
  return out;
}

/** 标量：对 [rowBegin, rowEnd) 行区间统计局部直方图 */
function accumulateScalar(rgba, w, rowBegin, rowEnd, hist, useFloat32) {
  hist.fill(0);
  const grayFn = useFloat32 ? grayOfFloat32 : grayOf;
  for (let y = rowBegin; y < rowEnd; y++) {
    let o = y * w * 4;
    for (let x = 0; x < w; x++) {
      hist[grayFn(rgba[o], rgba[o + 1], rgba[o + 2])]++;
      o += 4;
    }
  }
}

/** 分块多线程结构（JS 单线程顺序执行各块后归并，算法与 C++ 一致） */
function accumulateParallel(rgba, w, h, useFloat32) {
  let numChunks = 4;
  const minRows = 64;
  if (h < numChunks * minRows) {
    numChunks = Math.max(1, Math.floor(h / minRows));
  }
  if (numChunks < 1) numChunks = 1;

  const merged = new Uint32Array(256);
  for (let t = 0; t < numChunks; t++) {
    const rowBegin = Math.floor(t * h / numChunks);
    const rowEnd = Math.floor((t + 1) * h / numChunks);
    const local = new Uint32Array(256);
    accumulateScalar(rgba, w, rowBegin, rowEnd, local, useFloat32);
    for (let i = 0; i < 256; i++) merged[i] += local[i];
  }
  return merged;
}

/**
 * 指定实现计算 RGBA 灰度直方图
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @param {number} w
 * @param {number} h
 * @param {number} impl HIST_IMPL_*
 */
function computeHistogramImpl(rgba, w, h, impl) {
  const t0 = Date.now();
  let hist;
  if (impl === HIST_IMPL_SCALAR_ST) {
    hist = new Uint32Array(256);
    accumulateScalar(rgba, w, 0, h, hist, false);
  } else {
    hist = accumulateParallel(rgba, w, h, impl === HIST_IMPL_NEON_MT);
  }
  return { normalized: normalizeHist(hist), elapsedMs: Date.now() - t0 };
}

/**
 * 计算 RGBA 灰度直方图（默认多线程标量实现）
 */
function computeHistogram(rgba, w, h) {
  return computeHistogramImpl(rgba, w, h, HIST_IMPL_SCALAR_MT);
}

/**
 * 对灰度平面（相机 Y 通道）直接计算直方图
 * @param {Uint8Array|Uint8ClampedArray} gray
 * @param {number} w
 * @param {number} h
 * @param {number} rowStride 每行字节数（含 padding）
 */
function computeGrayHistogram(gray, w, h, rowStride) {
  const t0 = Date.now();
  if (rowStride < w) rowStride = w;
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    const row = y * rowStride;
    for (let x = 0; x < w; x++) {
      hist[gray[row + x]]++;
    }
  }
  return { normalized: normalizeHist(hist), elapsedMs: Date.now() - t0 };
}

/**
 * 三实现性能对比（内置渐变图 3000×2000）
 * 每种跑 5 次取最小耗时；精度以多线程标量为基准
 */
function compareImplementations(rgba, w, h) {
  const impls = [HIST_IMPL_SCALAR_ST, HIST_IMPL_SCALAR_MT, HIST_IMPL_NEON_MT];
  const names = ['单线程标量', '多线程标量', 'NEON 多线程'];

  const ref = computeHistogramImpl(rgba, w, h, HIST_IMPL_SCALAR_MT).normalized;
  let baseMs = 0;
  const results = [];

  for (let i = 0; i < impls.length; i++) {
    computeHistogramImpl(rgba, w, h, impls[i]); // 预热
    let best = Infinity;
    let bestOut = ref;
    for (let r = 0; r < 5; r++) {
      const res = computeHistogramImpl(rgba, w, h, impls[i]);
      if (res.elapsedMs < best) {
        best = res.elapsedMs;
        bestOut = res.normalized;
      }
    }
    if (i === 0) baseMs = best;
    let mism = 0;
    for (let j = 0; j < 256; j++) {
      if (bestOut[j] !== ref[j]) mism++;
    }
    results.push({
      name: names[i],
      elapsedMs: best,
      speedup: baseMs / best,
      mismatchBins: mism,
    });
  }
  return results;
}

/**
 * 合成 3000×2000 渐变测试图（与 home_page.dart _makeSyntheticRgba 一致）
 */
function makeSyntheticRgba(w, h) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  let idx = 0;
  const denom = w > 1 ? w - 1 : 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const base = Math.floor((x * 255) / denom);
      rgba[idx++] = base;
      rgba[idx++] = (base + y) & 0xff;
      rgba[idx++] = 255 - base;
      rgba[idx++] = 255;
    }
  }
  return rgba;
}

module.exports = {
  HIST_IMPL_SCALAR_ST,
  HIST_IMPL_SCALAR_MT,
  HIST_IMPL_NEON_MT,
  grayOf,
  computeHistogram,
  computeHistogramImpl,
  computeGrayHistogram,
  compareImplementations,
  makeSyntheticRgba,
};
