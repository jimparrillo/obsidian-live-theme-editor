import { RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";
import { CAPITAL } from "./css";
import { capitals, lineCapitals } from "./letters";

const BLOCKS = "h1, h2, h3, h4, h5, h6, p, li, th, td, .callout-title-inner";
/** Text that isn't prose, or that is still being edited. */
const SKIP = `code, pre, svg, .math, mjx-container, .footnote-ref, .footnote-backref, .metadata-container, .cm-line, .${CAPITAL}`;

/** Wraps the letters that sentence case keeps large. The text itself stays the same. */
export function markCapitals(root: HTMLElement): void {
  for (const block of [...(root.matches(BLOCKS) ? [root] : []), ...root.findAll(BLOCKS)]) {
    if (block.closest(SKIP) || block.querySelector(`.${CAPITAL}`)) continue;
    const doc = block.ownerDocument;
    const walk = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const parts: { node: Text; from: number }[] = [];
    let text = "";
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const node = n as Text;
      if (node.parentElement?.closest(BLOCKS) !== block || node.parentElement.closest(SKIP)) continue;
      parts.push({ node, from: text.length });
      text += node.data;
    }
    // From the end, so earlier positions stay right as nodes split.
    for (const at of capitals(text).reverse()) {
      const part = parts.filter((p) => p.from <= at).pop();
      if (!part) continue;
      const letter = part.node.splitText(at - part.from);
      letter.splitText(1);
      const mark = doc.createElement("span");
      mark.className = CAPITAL;
      letter.replaceWith(mark);
      mark.append(letter);
    }
  }
}

export function unmarkCapitals(root: HTMLElement): void {
  for (const mark of root.findAll(`.${CAPITAL}`)) {
    if (mark.closest(".cm-line")) continue;
    const parent = mark.parentNode;
    mark.replaceWith(...mark.childNodes);
    parent?.normalize();
  }
}

const mark = Decoration.mark({ class: CAPITAL });

function find(view: EditorView): DecorationSet {
  const { doc } = view.state;
  const found = new RangeSetBuilder<Decoration>();
  let done = 0;
  for (const { from, to } of view.visibleRanges) {
    for (let n = Math.max(done + 1, doc.lineAt(from).number); n <= doc.lineAt(to).number; n++) {
      const line = doc.line(n);
      for (const at of lineCapitals(line.text, n > 1 ? doc.line(n - 1).text : "")) found.add(line.from + at, line.from + at + 1, mark);
      done = n;
    }
  }
  return found.finish();
}

/** Marks the same letters in the editor, for the lines on screen. */
export const capitalsInEditor: Extension = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = find(view);
    }
    update(change: ViewUpdate): void {
      if (change.docChanged || change.viewportChanged) this.decorations = find(change.view);
    }
  },
  { decorations: (plugin) => plugin.decorations }
);
