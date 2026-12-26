import qrcode from 'qrcode-generator';

let cached: { text: string; count: number; dark: (r: number, c: number) => boolean } | null = null;

export function drawQr(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void {
  if (cached?.text !== text) {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    cached = { text, count: qr.getModuleCount(), dark: (r, c) => qr.isDark(r, c) };
  }
  // Vier Kästchen weißer Rand gehören zum QR-Code, sonst erkennen ihn viele Kameras nicht.
  const n = cached.count + 8;
  const k = size / n;
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#000';
  for (let r = 0; r < cached.count; r++) {
    for (let c = 0; c < cached.count; c++) {
      if (cached.dark(r, c)) ctx.fillRect(x + (c + 4) * k, y + (r + 4) * k, k + 0.4, k + 0.4);
    }
  }
}
