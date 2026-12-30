import qrcode from 'qrcode-generator';

let cached: { text: string; count: number; dots: Path2D } | null = null;

export function drawQr(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void {
  if (cached?.text !== text) {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    // Alle Kästchen in einer Form: einmal füllen statt hunderte Male je Bild.
    const dots = new Path2D();
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) dots.rect(c + 4, r + 4, 1.03, 1.03);
    cached = { text, count, dots };
  }
  // Vier Kästchen weißer Rand gehören zum QR-Code, sonst erkennen ihn viele Kameras nicht.
  const n = cached.count + 8;
  const k = size / n;
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#000';
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fill(cached.dots);
  ctx.restore();
}
