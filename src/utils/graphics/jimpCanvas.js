const { Jimp, loadFont } = require('jimp');
const fonts = require('jimp/fonts');

class JimpCanvas {
  constructor(width, height, bgColor = 0x00000000) {
    this.width = width;
    this.height = height;
    this.image = new Jimp({ width, height, color: bgColor });
  }

  getContext(type) {
    if (type !== '2d') throw new Error('Only 2d context is supported');
    return new JimpContext2D(this);
  }

  async toBuffer() {
    return await this.image.getBuffer('image/png');
  }
}

class JimpContext2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.image = canvas.image;
    this._fillStyle = 0xffffffff; // Hex RGBA
    this._strokeStyle = 0xffffffff;
    this._lineWidth = 1;
    this._font = null;
    this._globalAlpha = 1.0;
    this._currentPath = [];
  }

  set fillStyle(color) {
    this._fillStyle = parseColor(color);
  }

  set strokeStyle(color) {
    this._strokeStyle = parseColor(color);
  }

  set lineWidth(w) {
    this._lineWidth = w;
  }

  set globalAlpha(alpha) {
    this._globalAlpha = alpha;
  }

  set font(fontSpec) {
    this._font = fontSpec;
  }

  fillRect(x, y, w, h) {
    const color = applyAlpha(this._fillStyle, this._globalAlpha);
    const startX = Math.max(0, Math.round(x));
    const startY = Math.max(0, Math.round(y));
    const width = Math.min(this.canvas.width - startX, Math.round(w));
    const height = Math.min(this.canvas.height - startY, Math.round(h));

    if (width <= 0 || height <= 0) return;

    this.image.scan(startX, startY, width, height, (px, py, idx) => {
      this._setPixelWithAlpha(px, py, color);
    });
  }

  beginPath() {
    this._currentPath = [];
  }

  moveTo(x, y) {
    this._currentPath.push({ type: 'moveTo', x, y });
  }

  lineTo(x, y) {
    this._currentPath.push({ type: 'lineTo', x, y });
  }

  closePath() {
    this._currentPath.push({ type: 'closePath' });
  }

  stroke() {
    const color = applyAlpha(this._strokeStyle, this._globalAlpha);
    let startX = 0, startY = 0;
    let currX = 0, currY = 0;

    for (const cmd of this._currentPath) {
      if (cmd.type === 'moveTo') {
        startX = cmd.x;
        startY = cmd.y;
        currX = cmd.x;
        currY = cmd.y;
      } else if (cmd.type === 'lineTo') {
        this._drawLine(currX, currY, cmd.x, cmd.y, color, this._lineWidth);
        currX = cmd.x;
        currY = cmd.y;
      } else if (cmd.type === 'closePath') {
        this._drawLine(currX, currY, startX, startY, color, this._lineWidth);
        currX = startX;
        currY = startY;
      }
    }
  }

  fill() {
    const color = applyAlpha(this._fillStyle, this._globalAlpha);
    const polygon = [];
    let startX = 0, startY = 0;
    let currX = 0, currY = 0;

    for (const cmd of this._currentPath) {
      if (cmd.type === 'moveTo') {
        startX = cmd.x;
        startY = cmd.y;
        currX = cmd.x;
        currY = cmd.y;
        polygon.push({ x: currX, y: currY });
      } else if (cmd.type === 'lineTo') {
        currX = cmd.x;
        currY = cmd.y;
        polygon.push({ x: currX, y: currY });
      } else if (cmd.type === 'closePath') {
        polygon.push({ x: startX, y: startY });
      }
    }

    if (polygon.length < 3) return;

    // Bounding box
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    for (const p of polygon) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    minX = Math.max(0, Math.floor(minX));
    maxX = Math.min(this.canvas.width - 1, Math.ceil(maxX));
    minY = Math.max(0, Math.floor(minY));
    maxY = Math.min(this.canvas.height - 1, Math.ceil(maxY));

    for (let y = minY; y <= maxY; y++) {
      const nodeX = [];
      for (let i = 0; i < polygon.length; i++) {
        const p1 = polygon[i];
        const p2 = polygon[(i + 1) % polygon.length];
        if ((p1.y < y && p2.y >= y) || (p2.y < y && p1.y >= y)) {
          if (p2.y !== p1.y) {
            const x = p1.x + (y - p1.y) / (p2.y - p1.y) * (p2.x - p1.x);
            nodeX.push(x);
          }
        }
      }
      nodeX.sort((a, b) => a - b);
      for (let i = 0; i < nodeX.length; i += 2) {
        if (i + 1 >= nodeX.length) break;
        let xStart = Math.max(minX, Math.round(nodeX[i]));
        let xEnd = Math.min(maxX, Math.round(nodeX[i + 1]));
        for (let x = xStart; x <= xEnd; x++) {
          this._setPixelWithAlpha(x, y, color);
        }
      }
    }
  }

  _drawLine(x0, y0, x1, y1, color, thickness) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);

    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = (x0 < x1) ? 1 : -1;
    const sy = (y0 < y1) ? 1 : -1;
    let err = dx - dy;

    while (true) {
      const offset = Math.floor(thickness / 2);
      for (let ox = -offset; ox <= offset; ox++) {
        for (let oy = -offset; oy <= offset; oy++) {
          const px = x0 + ox;
          const py = y0 + oy;
          if (px >= 0 && px < this.canvas.width && py >= 0 && py < this.canvas.height) {
            this._setPixelWithAlpha(px, py, color);
          }
        }
      }

      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  _setPixelWithAlpha(x, y, color) {
    const existing = this.image.getPixelColor(x, y);
    const r1 = (color >> 24) & 0xff;
    const g1 = (color >> 16) & 0xff;
    const b1 = (color >> 8) & 0xff;
    const a1 = color & 0xff;

    if (a1 === 255) {
      this.image.setPixelColor(color, x, y);
      return;
    }
    if (a1 === 0) return;

    const r2 = (existing >> 24) & 0xff;
    const g2 = (existing >> 16) & 0xff;
    const b2 = (existing >> 8) & 0xff;
    const a2 = existing & 0xff;

    const alpha1 = a1 / 255;
    const alpha2 = (a2 / 255) * (1 - alpha1);
    const outAlpha = alpha1 + alpha2;

    if (outAlpha === 0) return;

    const rOut = Math.round((r1 * alpha1 + r2 * alpha2) / outAlpha);
    const gOut = Math.round((g1 * alpha1 + g2 * alpha2) / outAlpha);
    const bOut = Math.round((b1 * alpha1 + b2 * alpha2) / outAlpha);
    const aOut = Math.round(outAlpha * 255);

    const outColor = rgbaToInt(rOut, gOut, bOut, aOut);
    this.image.setPixelColor(outColor, x, y);
  }

  async drawImage(img, x, y, w, h) {
    let jimpImg;
    if (img instanceof JimpCanvas) {
      jimpImg = img.image;
    } else if (img && img.image) {
      jimpImg = img.image;
    } else {
      jimpImg = img;
    }

    if (w !== undefined && h !== undefined) {
      jimpImg = jimpImg.clone().resize({ w: Math.round(w), h: Math.round(h) });
    }

    if (this._globalAlpha < 1.0) {
      jimpImg = jimpImg.clone().opacity(this._globalAlpha);
    }

    this.image.composite(jimpImg, Math.round(x), Math.round(y));
  }

  async fillText(text, x, y) {
    let fontName = 'SANS_16_WHITE';
    let offset = 16;
    if (this._font) {
      const matches = this._font.match(/(\d+)px/);
      if (matches) {
        const size = parseInt(matches[1]);
        if (size <= 9) {
          fontName = 'SANS_8_WHITE';
          offset = 8;
        } else if (size <= 24) {
          fontName = 'SANS_16_WHITE';
          offset = 16;
        } else if (size <= 48) {
          fontName = 'SANS_32_WHITE';
          offset = 32;
        } else {
          fontName = 'SANS_64_WHITE';
          offset = 64;
        }
      }
    }

    const r = (this._fillStyle >> 24) & 0xff;
    const g = (this._fillStyle >> 16) & 0xff;
    const b = (this._fillStyle >> 8) & 0xff;
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    if (brightness < 128) {
      if (fontName === 'SANS_8_WHITE') fontName = 'SANS_8_BLACK';
      else if (fontName === 'SANS_16_WHITE') fontName = 'SANS_16_BLACK';
      else if (fontName === 'SANS_32_WHITE') fontName = 'SANS_32_BLACK';
      else fontName = 'SANS_64_BLACK';
    }

    const font = await loadFont(fonts[fontName] || fonts.SANS_16_WHITE);
    this.image.print({ font, x: Math.round(x), y: Math.round(y - offset), text });
  }
}

function rgbaToInt(r, g, b, a) {
  return ((r & 0xff) << 24 >>> 0) + ((g & 0xff) << 16) + ((b & 0xff) << 8) + (a & 0xff);
}

function parseColor(color) {
  if (typeof color === 'number') return color;
  color = color.trim().toLowerCase();
  if (color.startsWith('#')) {
    let hex = color.substring(1);
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2] + 'ff';
    } else if (hex.length === 6) {
      hex = hex + 'ff';
    }
    return parseInt(hex, 16);
  }
  if (color.startsWith('rgba')) {
    const parts = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)/);
    if (parts) {
      const r = parseInt(parts[1]);
      const g = parseInt(parts[2]);
      const b = parseInt(parts[3]);
      const a = Math.round(parseFloat(parts[4]) * 255);
      return rgbaToInt(r, g, b, a);
    }
  }
  if (color.startsWith('rgb')) {
    const parts = color.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/);
    if (parts) {
      const r = parseInt(parts[1]);
      const g = parseInt(parts[2]);
      const b = parseInt(parts[3]);
      return rgbaToInt(r, g, b, 255);
    }
  }
  const colors = {
    black: 0x000000ff,
    white: 0xffffffff,
    red: 0xff0000ff,
    green: 0x00ff00ff,
    blue: 0x0000ffff,
    yellow: 0xffff00ff,
    gray: 0x808080ff,
    grey: 0x808080ff
  };
  return colors[color] || 0xffffffff;
}

function applyAlpha(color, alpha) {
  if (alpha === 1.0) return color;
  const r = (color >> 24) & 0xff;
  const g = (color >> 16) & 0xff;
  const b = (color >> 8) & 0xff;
  const a = color & 0xff;
  const newA = Math.round(a * alpha);
  return rgbaToInt(r, g, b, newA);
}

module.exports = {
  createCanvas: (w, h) => new JimpCanvas(w, h),
  loadImage: async (src) => await Jimp.read(src)
};
