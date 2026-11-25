/*
 * Glyph atlas + low-level renderer.
 * Every (character, color) pair is rendered once into an off-screen sprite
 * sheet; afterwards drawing a character is a single drawImage call, which is
 * far cheaper than fillText when thousands of characters move every frame.
 */
(function (B) {
  var PAGE = 1024;

  function Glyphs(cw, ch, family) {
    this.cw = cw;
    this.ch = ch;
    // As large as the cell allows (monospace advance is ~0.6em) for a dense, textured look.
    this.font = '700 ' + Math.max(4, Math.min(ch * 1.0, cw / 0.6 * 1.04)).toFixed(1) + 'px ' + family;
    this.baseline = Math.round(ch * 0.8);
    this.perRow = Math.floor(PAGE / cw);
    this.perPage = this.perRow * Math.floor(PAGE / ch);
    this.pages = [];
    this.map = new Map();
    this.count = 0;
  }

  Glyphs.prototype._page = function (n) {
    while (this.pages.length <= n) {
      var c = document.createElement('canvas');
      c.width = PAGE;
      c.height = PAGE;
      var x = c.getContext('2d');
      x.font = this.font;
      x.textAlign = 'center';
      x.textBaseline = 'alphabetic';
      this.pages.push({ c: c, x: x });
    }
    return this.pages[n];
  };

  Glyphs.prototype.get = function (chr, color) {
    var key = color + chr;
    var s = this.map.get(key);
    if (s) return s;
    var n = this.count++;
    var pg = this._page(Math.floor(n / this.perPage));
    var k = n % this.perPage;
    var sx = (k % this.perRow) * this.cw;
    var sy = Math.floor(k / this.perRow) * this.ch;
    var x = pg.x;
    x.save();
    x.beginPath();
    x.rect(sx, sy, this.cw, this.ch);
    x.clip();
    x.fillStyle = color;
    x.fillText(chr, sx + this.cw / 2, sy + this.baseline);
    x.restore();
    s = { img: pg.c, sx: sx, sy: sy };
    this.map.set(key, s);
    return s;
  };

  /* Renderer: owns the visible canvas context and the character grid. */
  function Renderer(ctx, G, glyphs) {
    this.ctx = ctx;
    this.G = G;
    this.glyphs = glyphs;
  }

  Renderer.prototype.cellX = function (i) { return this.G.gx0 + (i % this.G.cols) * this.G.cw; };
  Renderer.prototype.cellY = function (i) { return this.G.gy0 + Math.floor(i / this.G.cols) * this.G.ch; };

  Renderer.prototype.clearAll = function () {
    var c = this.ctx;
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, this.G.W, this.G.H);
  };

  Renderer.prototype.clearCell = function (x, y) {
    var c = this.ctx;
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(x, y, this.G.cw, this.G.ch);
  };

  // `target` lets callers draw into an offscreen cache instead of the screen.
  Renderer.prototype.glyph = function (chr, color, x, y, a, target) {
    if (a <= 0.01) return;
    var s = this.glyphs.get(chr, color);
    var G = this.G, c = target || this.ctx;
    c.globalAlpha = a > 1 ? 1 : a;
    c.drawImage(s.img, s.sx, s.sy, G.cw, G.ch, x, y, G.cw, G.ch);
  };

  // Solid terminal block cursor.
  Renderer.prototype.block = function (color, x, y, a) {
    var c = this.ctx, G = this.G;
    c.globalAlpha = a > 1 ? 1 : a;
    c.fillStyle = color;
    var inset = Math.max(1, Math.round(G.ch * 0.08));
    c.fillRect(x, y + inset, G.cw, G.ch - inset * 2);
  };

  B.Glyphs = Glyphs;
  B.Renderer = Renderer;
})(window.Bloom);
