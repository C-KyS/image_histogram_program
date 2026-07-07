/**
 * util.js — 小程序工具函数
 * 对应 Flutter：
 *   histogram_painter.dart → drawHistogram
 *   home_page.dart 解码取像素 → loadImagePixels
 */

/** 百万像素格式化，如 "6.0" */
function formatMp(w, h) {
  return (w * h / 1e6).toFixed(1);
}

/**
 * 用 Canvas 2D 加载图片并读取 RGBA 像素（原图尺寸，与 Flutter 一致，不缩放）
 * @param {object} canvas 离屏 canvas 节点
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} src 本地临时路径或 /images/xxx.jpg
 */
function loadImagePixels(canvas, ctx, src) {
  return new Promise((resolve, reject) => {
    const img = canvas.createImage();
    img.onload = () => {
      const w = img.width;
      const h = img.height;

      canvas.width = w;
      canvas.height = h;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(img, 0, 0, w, h);

      const imageData = ctx.getImageData(0, 0, w, h);
      resolve({ rgba: imageData.data, w, h });
    };
    img.onerror = () => reject(new Error('图片加载失败'));
    img.src = src;
  });
}

/**
 * 将 RGBA 缓冲导出为临时图片路径（用于内置渐变图原图预览）
 * @param {object} canvas 离屏 canvas 节点
 * @param {Uint8ClampedArray} rgba
 * @param {number} w
 * @param {number} h
 * @param {number} maxEdge 导出时长边上限（仅影响预览图大小，不影响直方图计算）
 */
function rgbaToTempFilePath(canvas, rgba, w, h, maxEdge) {
  return new Promise((resolve, reject) => {
    let destW = w;
    let destH = h;
    const maxDim = Math.max(w, h);
    if (maxEdge && maxDim > maxEdge) {
      const scale = maxEdge / maxDim;
      destW = Math.round(w * scale);
      destH = Math.round(h * scale);
    }

    const ctx = canvas.getContext('2d');
    canvas.width = w;
    canvas.height = h;
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const imageData = ctx.createImageData(w, h);
    imageData.data.set(rgba);
    ctx.putImageData(imageData, 0, 0);

    wx.canvasToTempFilePath({
      canvas,
      x: 0,
      y: 0,
      width: w,
      height: h,
      destWidth: destW,
      destHeight: destH,
      fileType: 'jpg',
      quality: 0.92,
      success: (res) => resolve(res.tempFilePath),
      fail: (err) => reject(new Error(err.errMsg || '预览图导出失败')),
    });
  });
}

/**
 * 绘制 256×100 黑白直方图（对应 histogram_painter.dart）
 * @param {CanvasRenderingContext2D} ctx
 * @param {number[]} normalized 长度 256，值 0–100
 * @param {number} cw 画布宽
 * @param {number} ch 画布高
 */
function drawHistogram(ctx, normalized, cw, ch) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);

  if (!normalized || normalized.length !== 256) return;

  ctx.fillStyle = '#000000';
  const colW = cw / 256;

  for (let i = 0; i < 256; i++) {
    const barH = (normalized[i] / 100) * ch;
    if (barH <= 0) continue;
    ctx.fillRect(i * colW, ch - barH, colW + 1, barH);
  }
}

module.exports = {
  formatMp,
  loadImagePixels,
  rgbaToTempFilePath,
  drawHistogram,
};