import { MarkdownRenderer, type App, type Component } from "obsidian";
import { markCapitals } from "./capitals";
import { ELEMENTS, element, type ElementDef } from "./elements";
import { buildSample } from "./measure";

const NOTE = `# Reduction woodcut

One block, carved and printed in stages. **Each color removes the last chance to go back**, so the *order of colors* matters more than the drawing. ==Print the lightest color first==, and ~~trust memory~~ keep notes.[^1]

## Planning the colors

See [[Ink mixing chart]], [[Edition log]], and the museum's [print collection](https://www.metmuseum.org/art/collection). #printmaking #studio

> Work from light to dark, and from large shapes to small ones.

> [!tip] Registration
> Cut the corner stops before the first carving.

### Materials

- Shina plywood, 9 × 12 inches
- Oil-based relief ink
- [x] Sharpen the gouges
- [ ] Mix the yellow

#### Ink per layer

| Layer | Color | Sheets |
| --- | --- | --- |
| 1 | Yellow ochre | 24 |
| 2 | Red oxide | 22 |

##### Naming the scans

Save each proof as \`proof-01.tif\` and rename in batches.

\`\`\`js
for (const file of proofs) {
  rename(file, "woodcut"); // keeps the number
}
\`\`\`

###### Allowing for spoilage

$$sheets = edition \\times 1.2$$

---

[^1]: Sheet counts allow for spoilage at each layer.
`;

const PICTURE: [string, string][] = [
  ["#e3b04b", "M0 0h420v180H0z"],
  ["#f6e3b0", "M268 62a38 38 0 1 0 76 0a38 38 0 1 0-76 0"],
  ["#b5502f", "M0 110Q70 62 140 96T292 84 420 104V180H0z"],
  ["#33262b", "M0 148Q90 114 190 144T420 130V180H0z"],
];

/** Within one node, a narrower element wins: an unresolved link is also an internal link. */
const NARROW_FIRST = ["unres", "done", "foot", "ctitle", "ctext"];
const TARGETS = ELEMENTS.filter((e) => e.kind !== "color").sort((a, b) => rank(a) - rank(b));
function rank(e: ElementDef): number {
  const i = NARROW_FIRST.indexOf(e.id);
  return i >= 0 ? i : e.id === "body" ? 99 : 50;
}

export const usesImageCaptions = (app: App): boolean =>
  (app as App & { plugins?: { enabledPlugins?: Set<string> } }).plugins?.enabledPlugins?.has("image-captions") ?? false;

/** The live example. It uses Obsidian's own renderer, so it looks the way notes do. */
export class Specimen {
  readonly root: HTMLElement;
  private shown = "";
  private marked = "";

  constructor(parent: HTMLElement, private app: App, private owner: Component, private marking: () => boolean, pick: (id: string) => void) {
    this.root = parent.createDiv({ cls: "live-theme-editor-note markdown-preview-view markdown-rendered" });
    // Captured first, so sample links select their element and never open.
    for (const type of ["click", "auxclick"] as const)
      this.owner.registerDomEvent(this.root, type, (event) => {
        event.preventDefault();
        event.stopPropagation();
        const id = this.identify(event.target as Element);
        if (type === "click") pick(id);
      }, { capture: true });
    this.owner.registerDomEvent(this.root, "mouseover", (event) => event.stopPropagation(), { capture: true });
  }

  identify(from: Element): string {
    for (let node: Element | null = from; node && node !== this.root; node = node.parentElement) {
      const at = node;
      const def = TARGETS.find((e) => e.id !== "body" && e.font.some((s) => at.matches(s)));
      if (def) return def.id;
    }
    return "body";
  }

  /** Shows the whole note, or one element by itself. */
  async show(selected: string, single: boolean): Promise<void> {
    const alone = single && element(selected).kind !== "color";
    const key = alone ? selected : "note";
    if (key !== this.shown) {
      this.shown = key;
      this.root.empty();
      this.root.toggleClass("live-theme-editor-single", alone);
      if (alone) {
        buildSample(this.root, element(selected).sample).setText("Example of text");
        if (this.marking()) markCapitals(this.root);
      }
      else {
        await MarkdownRenderer.render(this.app, NOTE, this.root, "", this.owner);
        if (this.shown !== key) return;
        for (const a of this.root.findAll("a.internal-link")) a.toggleClass("is-unresolved", a.dataset.href === "Edition log");
        for (const box of this.root.findAll("input")) box.tabIndex = -1;
        if (usesImageCaptions(this.app)) this.addPicture();
      }
    }
    this.mark(selected);
  }

  private addPicture(): void {
    const figure = this.root.createEl("figure", { cls: "image-captions-figure" });
    const svg = figure.createSvg("svg", { attr: { viewBox: "0 0 420 180", width: "420", role: "img", "aria-label": "Printed landscape in four colors" } });
    for (const [fill, d] of PICTURE) svg.createSvg("path", { attr: { fill, d } });
    figure.createEl("figcaption", { cls: "image-captions-caption", text: "Second proof, four layers" });
  }

  private mark(selected: string): void {
    for (const n of this.root.findAll(".live-theme-editor-selected")) n.removeClass("live-theme-editor-selected");
    const def = element(selected);
    if (def.kind === "color") return;
    const nodes = selected === "body" ? this.root.findAll("p") : this.root.findAll(def.font.join(","));
    const chosen = nodes.filter((n) => this.identify(n) === selected);
    for (const n of chosen) n.addClass("live-theme-editor-selected");
    if (this.marked !== selected) chosen[0]?.scrollIntoView({ block: "nearest" });
    this.marked = selected;
  }
}
