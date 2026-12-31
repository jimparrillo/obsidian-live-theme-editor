/** Color math for the wheel. Colors are lowercase six-digit hex strings. */

export type Harmony = "none" | "mono" | "analogous" | "complementary" | "split" | "triadic" | "tetradic" | "square";

export const HARMONIES: Record<Harmony, { name: string; hues: number[] }> = {
  none: { name: "None", hues: [0] },
  mono: { name: "Monochromatic", hues: [0] },
  analogous: { name: "Analogous", hues: [0, -30, 30] },
  complementary: { name: "Complementary", hues: [0, 180] },
  split: { name: "Split complementary", hues: [0, 150, 210] },
  triadic: { name: "Triadic", hues: [0, 120, 240] },
  tetradic: { name: "Tetradic", hues: [0, 60, 180, 240] },
  square: { name: "Square", hues: [0, 90, 180, 270] },
};

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const hex2 = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0");
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function parseHex(text: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const digits = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${digits.toLowerCase()}`;
}

export function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const light = l / 100;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return hex2(255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function hexToHsl(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d ? (100 * d) / (1 - Math.abs(2 * l - 1)) : 0, l * 100];
}

export function mix(a: string, b: string, amount: number): string {
  const to = rgb(b);
  return `#${rgb(a).map((v, i) => hex2(v + (to[i] - v) * amount)).join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Shifts lightness, keeping the hue, until the color reads as text on the page. */
export function readable(color: string, page: string): string {
  const [h, s, start] = hexToHsl(color);
  const step = luminance(page) < 0.18 ? 1 : -1;
  let l = start;
  while (contrast(hslToHex(h, s, l), page) < 4.5 && l > 0 && l < 100) l = clamp(l + step, 0, 100);
  return hslToHex(h, s, l);
}

export function harmonyColors({ h, s, l, harmony }: { h: number; s: number; l: number; harmony: Harmony }): string[] {
  if (harmony === "mono") {
    const steps: [number, number][] = [[s, l], [s * 0.55, l], [s, Math.min(92, l + 18)], [s * 0.8, Math.max(12, l - 20)], [s * 0.3, Math.min(94, l + 26)]];
    return steps.map(([sat, light]) => hslToHex(h, sat, light));
  }
  return HARMONIES[harmony].hues.map((offset) => hslToHex((h + offset + 360) % 360, s, l));
}
