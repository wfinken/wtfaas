// Link preview cards: a 1200×630 PNG with one answer on a flat colour.
// Drawn by hand, because the usual SVG-to-PNG libraries are megabytes of WebAssembly.
import fonts from './generated/card-font.json';
import { hash } from './pick';

const WIDTH = 1200, HEIGHT = 630, MARGIN = 64;
const INK = [0x13, 0x13, 0x13];
const SHADES = 16; // 4 bits per pixel: the background, the ink, and the blends that smooth the edges.
// The module colours from public/style.css.
const COLORS = ['#ffd32e', '#ff9fce', '#84c5ff', '#7ddf8f', '#c3b4ff', '#ff7d61', '#ffab40', '#67d9d3', '#d4e157'];

type Font = { unitsPerEm: number; glyphs: Record<string, [width: number, outline: string]>; kerning: Record<string, number> };
const { display, text, mono } = fonts as unknown as Record<'display' | 'text' | 'mono', Font>;

/** Random-looking, but fixed for a seed, so a page and its card agree. */
export const cardColor = (seed: string) => COLORS[hash(`${seed}:card`) % COLORS.length];

// --- Setting type -----------------------------------------------------------------------------

const lookup = <T>(record: Record<string, T>, key: string) => Object.hasOwn(record, key) ? record[key] : undefined;

/** Places each character, returning its outline and x position in pixels. */
function setLine(font: Font, line: string, size: number, tracking = 0) {
  const scale = size / font.unitsPerEm;
  const glyphs: { outline: string; x: number }[] = [];
  let x = 0, previous = '';
  for (const character of line) {
    const known = lookup(font.glyphs, character) ? character : '?';
    const [width, outline] = lookup(font.glyphs, known) ?? [0, ''];
    x += (lookup(font.kerning, previous + known) ?? 0) * scale;
    glyphs.push({ outline, x });
    x += width * scale + tracking * size;
    previous = known;
  }
  return { glyphs, width: x };
}

/** Widths scale with type size, so each line only needs measuring once, at size 1. */
function measurer() {
  const widths = new Map<string, number>();
  return (line: string, size: number) => {
    let width = widths.get(line);
    if (width === undefined) widths.set(line, width = setLine(display, line, 1, -.025).width);
    return width * size;
  };
}
type Measure = ReturnType<typeof measurer>;

function wrap(words: string[], size: number, maxWidth: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const word of words) {
    const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && measure(joined, size) <= maxWidth) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}

/** The largest type that fits, broken into lines of similar length. */
function fit(answer: string, maxWidth: number, maxHeight: number) {
  const words = answer.split(/\s+/).filter(Boolean);
  const measure = measurer();
  for (let size = 158; ; size -= 6) {
    const lines = wrap(words, size, maxWidth, measure);
    const fits = lines.length * size * .96 <= maxHeight && lines.every(line => measure(line, size) <= maxWidth);
    if (!fits && size > 40) continue;
    if (!fits) return { size, lines: lines.slice(0, Math.floor(maxHeight / (size * .96))) };
    let balanced = lines;
    for (let width = maxWidth - 40; width > 300; width -= 40) {
      const narrower = wrap(words, size, width, measure);
      if (narrower.length > lines.length || narrower.some(line => measure(line, size) > width)) break;
      balanced = narrower;
    }
    return { size, lines: balanced };
  }
}

// --- Drawing ----------------------------------------------------------------------------------

/**
 * Each pixel in `changes` stores how much the ink coverage changes there, so summing a row from left
 * to right gives smooth, filled shapes. `first` and `last` bound the inked part of each row.
 */
type Canvas = { changes: Float32Array; first: Int16Array; last: Int16Array };

/** Adds one edge of an outline to the canvas. */
function edge(canvas: Canvas, x0: number, y0: number, x1: number, y1: number) {
  if (y0 === y1) return;
  const direction = y0 < y1 ? 1 : -1;
  if (direction < 0) [x0, y0, x1, y1] = [x1, y1, x0, y0];
  const slope = (x1 - x0) / (y1 - y0);
  for (let row = Math.max(0, Math.floor(y0)); row < Math.min(HEIGHT, Math.ceil(y1)); row++) {
    const top = Math.max(row, y0), bottom = Math.min(row + 1, y1);
    const height = (bottom - top) * direction;
    const a = x0 + (top - y0) * slope, b = x0 + (bottom - y0) * slope;
    const left = Math.min(a, b), right = Math.max(a, b);
    const first = Math.floor(left), last = Math.max(first + 1, Math.ceil(right));
    if (first < 0 || last >= WIDTH) continue;
    if (first < canvas.first[row]) canvas.first[row] = first;
    if (last > canvas.last[row]) canvas.last[row] = last;
    // Coverage of each pixel the edge crosses, turned into differences between neighbours.
    let before = 0;
    for (let column = first; column <= last; column++) {
      const covered = height * filledBefore(left, right, column + 1);
      canvas.changes[row * WIDTH + column] += covered - before;
      before = covered;
    }
  }
}

/** Average share of the pixel ending at `x` that lies to the right of an edge spanning left to right. */
function filledBefore(left: number, right: number, x: number): number {
  const area = (at: number) => at <= left ? 0 : at >= right ? at - (left + right) / 2 : (at - left) ** 2 / (2 * (right - left));
  return area(x) - area(x - 1);
}

/** Draws an SVG-style outline made of M, L, H, V, Q, and Z. */
function drawOutline(canvas: Canvas, outline: string, originX: number, baseline: number, scale: number) {
  let x = 0, y = 0, startX = 0, startY = 0;
  const lineTo = (nextX: number, nextY: number) => {
    edge(canvas, originX + x * scale, baseline - y * scale, originX + nextX * scale, baseline - nextY * scale);
    x = nextX; y = nextY;
  };
  for (const [, command, list] of outline.matchAll(/([MLHVQZ])([^MLHVQZ]*)/g)) {
    const n = (list.match(/-?\d+/g) ?? []).map(Number);
    if (command === 'M') { [x, y] = n; [startX, startY] = n; n.splice(0, 2); }
    if (command === 'Z') lineTo(startX, startY);
    if (command === 'H') n.forEach(value => lineTo(value, y));
    if (command === 'V') n.forEach(value => lineTo(x, value));
    if (command === 'M' || command === 'L') for (let i = 0; i < n.length; i += 2) lineTo(n[i], n[i + 1]);
    if (command === 'Q') for (let i = 0; i < n.length; i += 4) {
      const [fromX, fromY, controlX, controlY, toX, toY] = [x, y, n[i], n[i + 1], n[i + 2], n[i + 3]];
      for (let step = 1; step <= 6; step++) {
        const t = step / 6, u = 1 - t;
        lineTo(u * u * fromX + 2 * u * t * controlX + t * t * toX, u * u * fromY + 2 * u * t * controlY + t * t * toY);
      }
    }
  }
}

function drawLine(canvas: Canvas, font: Font, line: string, size: number, baseline: number, tracking = 0) {
  for (const { outline, x } of setLine(font, line, size, tracking).glyphs) drawOutline(canvas, outline, MARGIN + x, baseline, size / font.unitsPerEm);
}

/** `request` is the path being answered, shown along the bottom. */
export async function drawCard(answer: string, request: string, color: string): Promise<Uint8Array<ArrayBuffer>> {
  const canvas: Canvas = {
    changes: new Float32Array(WIDTH * HEIGHT),
    first: new Int16Array(HEIGHT).fill(WIDTH),
    last: new Int16Array(HEIGHT).fill(-1),
  };
  drawLine(canvas, text, 'WTFaaS', 36, 96, -.03);

  const { size, lines } = fit(answer, WIDTH - MARGIN * 2, 350);
  const top = 314 - (lines.length * size * .94) / 2;
  lines.forEach((line, i) => drawLine(canvas, display, line, size, top + size * (.83 + i * .94), -.025));

  const command = `curl wtfaas.dev${request}`;
  drawLine(canvas, mono, command.length > 58 ? `${command.slice(0, 57)}…` : command, 30, 560);

  // Two pixels per byte, and each row starts with a zero meaning "no filter".
  const stride = WIDTH / 2 + 1;
  const pixels = new Uint8Array(stride * HEIGHT);
  for (let row = 0; row < HEIGHT; row++) {
    let ink = 0;
    for (let column = canvas.first[row]; column <= canvas.last[row]; column++) {
      ink += canvas.changes[row * WIDTH + column];
      const shade = Math.round(Math.min(1, Math.abs(ink)) * (SHADES - 1));
      if (shade) pixels[row * stride + 1 + (column >> 1)] |= column & 1 ? shade : shade << 4;
    }
  }
  return encodePng(pixels, color);
}

// --- PNG --------------------------------------------------------------------------------------

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of bytes.subarray(4, -4)) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
  view.setUint32(data.length + 8, ~crc >>> 0);
  return bytes;
}

async function encodePng(pixels: Uint8Array<ArrayBuffer>, color: string): Promise<Uint8Array<ArrayBuffer>> {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, WIDTH);
  view.setUint32(4, HEIGHT);
  header.set([4, 3], 8); // 4 bits per pixel, colours from a palette

  const background = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  const palette = Uint8Array.from({ length: SHADES * 3 }, (_, i) => {
    const amount = Math.floor(i / 3) / (SHADES - 1);
    return Math.round(background[i % 3] * (1 - amount) + INK[i % 3] * amount);
  });
  const compressed = await new Response(new Blob([pixels]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();

  const signature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
  const parts = [signature, chunk('IHDR', header), chunk('PLTE', palette), chunk('IDAT', new Uint8Array(compressed)), chunk('IEND', new Uint8Array())];
  return new Uint8Array(await new Blob(parts as Uint8Array<ArrayBuffer>[]).arrayBuffer());
}
