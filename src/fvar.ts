/** Reads the axes and named styles of a variable font straight from its file. */

export interface Axis {
  tag: string;
  name: string;
  min: number;
  def: number;
  max: number;
  hidden: boolean;
}

export interface Instance {
  name: string;
  at: Record<string, number>;
}

export interface Variations {
  axes: Axis[];
  instances: Instance[];
}

export function readVariations(buffer: ArrayBuffer): Variations | null {
  try {
    return parse(new DataView(buffer));
  } catch {
    return null; // Truncated or damaged file.
  }
}

const tagAt = (d: DataView, at: number) => String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));

function tablesOf(d: DataView): Map<string, number> {
  const start = tagAt(d, 0) === "ttcf" ? d.getUint32(12) : 0;
  const tables = new Map<string, number>();
  for (let i = 0; i < d.getUint16(start + 4); i++) tables.set(tagAt(d, start + 12 + i * 16), d.getUint32(start + 12 + i * 16 + 8));
  return tables;
}

/** Whether the font has small capitals drawn for it. */
export function hasSmallCaps(buffer: ArrayBuffer): boolean {
  try {
    const d = new DataView(buffer);
    const gsub = tablesOf(d).get("GSUB");
    if (gsub === undefined) return false;
    const list = gsub + d.getUint16(gsub + 6);
    for (let i = 0; i < d.getUint16(list); i++) if (tagAt(d, list + 2 + i * 6) === "smcp") return true;
  } catch {
    // Truncated or damaged file.
  }
  return false;
}

function parse(d: DataView): Variations | null {
  const tag = (at: number) => tagAt(d, at);
  const fixed = (at: number) => Math.round((d.getInt32(at) / 65536) * 1000) / 1000;
  const tables = tablesOf(d);
  const fvar = tables.get("fvar");
  if (fvar === undefined) return null;
  const names = readNames(d, tables.get("name"));

  const axesAt = fvar + d.getUint16(fvar + 4);
  const axisCount = d.getUint16(fvar + 8);
  const axisSize = d.getUint16(fvar + 10);
  const axes: Axis[] = [];
  for (let i = 0; i < axisCount; i++) {
    const at = axesAt + i * axisSize;
    axes.push({
      tag: tag(at),
      name: names.get(d.getUint16(at + 18)) ?? tag(at),
      min: fixed(at + 4),
      def: fixed(at + 8),
      max: fixed(at + 12),
      hidden: (d.getUint16(at + 16) & 1) === 1,
    });
  }
  const instances: Instance[] = [];
  const instancesAt = axesAt + axisCount * axisSize;
  for (let i = 0; i < d.getUint16(fvar + 12); i++) {
    const at = instancesAt + i * d.getUint16(fvar + 14);
    const name = names.get(d.getUint16(at));
    if (name) instances.push({ name, at: Object.fromEntries(axes.map((a, j) => [a.tag, fixed(at + 4 + j * 4)])) });
  }
  return axes.length ? { axes, instances } : null;
}

function readNames(d: DataView, table: number | undefined): Map<number, string> {
  const names = new Map<number, string>();
  if (table === undefined) return names;
  const text = table + d.getUint16(table + 4);
  for (let i = 0; i < d.getUint16(table + 2); i++) {
    const at = table + 6 + i * 12;
    const platform = d.getUint16(at);
    const english = platform === 3 && d.getUint16(at + 4) === 0x409;
    const id = d.getUint16(at + 6);
    if (platform === 1 ? names.has(id) : platform !== 0 && platform !== 3) continue;
    if (names.has(id) && !english) continue;
    const length = d.getUint16(at + 8);
    const from = text + d.getUint16(at + 10);
    let s = "";
    for (let j = 0; j < length; j += platform === 1 ? 1 : 2) s += String.fromCharCode(platform === 1 ? d.getUint8(from + j) : d.getUint16(from + j));
    names.set(id, s);
  }
  return names;
}
