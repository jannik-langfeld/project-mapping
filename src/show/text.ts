import { FONTS } from './look';

/** Platzhalter, die sich von selbst aktualisieren. */
export const TOKENS: { token: string; name: string }[] = [
  { token: '{uhr}', name: 'Uhrzeit' },
  { token: '{datum}', name: 'Datum' },
  { token: '{bis 20:00}', name: 'Countdown bis zu einer Uhrzeit' },
  { token: '{neujahr}', name: 'Countdown bis Neujahr' },
];

const two = (n: number): string => String(n).padStart(2, '0');
function rest(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const days = Math.floor(s / 86400);
  const [h, m] = [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60];
  if (days) return `${days} ${days === 1 ? 'Tag' : 'Tage'} ${two(h)}:${two(m)}:${two(s % 60)}`;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : s >= 60 ? `${m}:${two(s % 60)}` : String(s);
}

export function fill(text: string, now: Date): string {
  return text.replace(/\{(uhr|datum|neujahr|bis (\d{1,2}):(\d{2}))\}/gi, (_, what: string, h?: string, m?: string) => {
    const kind = what.toLowerCase();
    if (kind === 'uhr') return `${two(now.getHours())}:${two(now.getMinutes())}`;
    if (kind === 'datum') return now.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
    if (kind === 'neujahr') {
      if (now.getMonth() === 0 && now.getDate() === 1) return 'Frohes neues Jahr!';
      return rest(new Date(now.getFullYear() + 1, 0, 1).getTime() - now.getTime());
    }
    const goal = new Date(now);
    goal.setHours(Number(h), Number(m), 0, 0);
    // Eine Minute lang steht die Null, danach zählt es bis zum nächsten Tag.
    if (now.getTime() - goal.getTime() >= 60000) goal.setDate(goal.getDate() + 1);
    return rest(Math.max(0, goal.getTime() - now.getTime()));
  });
}

/** Zeichnet den Text für die Grafikkarte: Grün ist die Schrift, Rot der Schein drumherum. */
export function drawText(text: string, font: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const css = (px: number): string => (FONTS[font] ?? FONTS[0]).css.replace('{}', `${px}px`);
  const lines = text.split('\n').slice(0, 6);
  let size = 200;
  const measure = (): number => { ctx.font = css(size); return Math.max(1, ...lines.map((l) => ctx.measureText(l).width)); };
  // Lange Laufschriften bleiben unter der Größe, die jede Grafikkarte verträgt.
  let width = measure();
  if (width > 3900) { size *= 3900 / width; width = measure(); }
  const pad = size * 0.22;
  canvas.width = Math.ceil(width + pad * 2);
  canvas.height = Math.ceil(lines.length * size * 1.15 + pad * 2);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = css(size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalCompositeOperation = 'lighter';
  const write = (): void => lines.forEach((l, i) => ctx.fillText(l, canvas.width / 2, pad + (i + 0.55) * size * 1.15));
  ctx.shadowColor = '#f00';
  ctx.shadowBlur = size * 0.16;
  ctx.fillStyle = '#f00';
  write();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#0f0';
  write();
  return canvas;
}
