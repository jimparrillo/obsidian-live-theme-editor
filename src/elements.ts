/**
 * The one list of editable elements. It drives the panel, the live styles, the
 * specimen, and the exported snippet, so adding an element means adding one entry.
 */

export type Kind = "block" | "inline" | "color";

export interface ElementDef {
  id: string;
  name: string;
  group: string;
  kind: Kind;
  /** Markup that shows the element alone, outermost first: `tag.class[attr=value]`. */
  sample: string;
  /** Where type settings apply, in Reading view and in the editor. */
  font: string[];
  /** Where color applies, if that differs from `font`. */
  color?: string[];
  /** Obsidian variables that follow the color, so related parts match. */
  vars?: string[];
}

const READ = ".markdown-rendered";
const EDIT = ".markdown-source-view.mod-cm6";
const NOTE = [".markdown-preview-view", READ, `${EDIT} .cm-scroller`];

const heading = (n: number): ElementDef => ({
  id: `h${n}`,
  name: `Heading ${n}`,
  group: "Headings",
  kind: "block",
  sample: `h${n}`,
  font: [`${READ} h${n}`, `${EDIT} .HyperMD-header-${n}`, ...(n === 1 ? [".inline-title"] : [])],
  color: [`${READ} h${n}`, `${EDIT} .HyperMD-header-${n}`, `${EDIT} .cm-header-${n}`, ...(n === 1 ? [".inline-title"] : [])],
  vars: [`--h${n}-color`],
});

const colorOnly = (id: string, name: string, vars: string[], color: string[] = []): ElementDef => ({ id, name, group: "Theme colors", kind: "color", sample: "span", font: [], color, vars });

export const ELEMENTS: ElementDef[] = [
  ...[1, 2, 3, 4, 5, 6].map(heading),
  { id: "body", name: "Body text", group: "Text", kind: "block", sample: "p", font: NOTE },
  { id: "bold", name: "Bold", group: "Text", kind: "inline", sample: "p>strong", font: [`${READ} strong`, `${READ} b`, `${EDIT} .cm-strong`], vars: ["--bold-color"] },
  { id: "italic", name: "Italic", group: "Text", kind: "inline", sample: "p>em", font: [`${READ} em`, `${READ} i`, `${EDIT} .cm-em`], vars: ["--italic-color"] },
  { id: "strike", name: "Strikethrough", group: "Text", kind: "inline", sample: "p>del", font: [`${READ} del`, `${EDIT} .cm-strikethrough`] },
  { id: "mark", name: "Highlight", group: "Text", kind: "inline", sample: "p>mark", font: [`${READ} mark`, `${EDIT} .cm-highlight`] },
  {
    id: "link", name: "Internal link", group: "Links and tags", kind: "inline", sample: "p>a.internal-link",
    font: [`${READ} .internal-link`, `${EDIT} .cm-hmd-internal-link`],
    color: [`${READ} .internal-link:not(.is-unresolved)`, `${EDIT} .cm-hmd-internal-link`],
    vars: ["--link-color", "--link-color-hover"],
  },
  {
    id: "ext", name: "External link", group: "Links and tags", kind: "inline", sample: "p>a.external-link",
    font: [`${READ} .external-link`, `${EDIT} .cm-link`],
    color: [`${READ} .external-link`, `${EDIT} .cm-link`, `${EDIT} .cm-link .cm-underline`, `${EDIT} .cm-url .cm-underline`],
    vars: ["--link-external-color", "--link-external-color-hover"],
  },
  {
    id: "unres", name: "Unresolved link", group: "Links and tags", kind: "inline", sample: "p>a.internal-link.is-unresolved",
    font: [`${READ} .internal-link.is-unresolved`, `${EDIT} .is-unresolved`],
    color: [`${READ} .internal-link.is-unresolved`, `${EDIT} .is-unresolved`, `${EDIT} .is-unresolved .cm-underline`],
    vars: ["--link-unresolved-color"],
  },
  { id: "tag", name: "Tag", group: "Links and tags", kind: "inline", sample: "p>a.tag", font: [`${READ} a.tag`, `${EDIT} .cm-hashtag`], vars: ["--tag-color", "--tag-color-hover"] },
  {
    id: "quote", name: "Quote", group: "Blocks", kind: "block", sample: "blockquote>p",
    font: [`${READ} blockquote`, `${EDIT} .HyperMD-quote`],
    color: [`${READ} blockquote`, `${EDIT} .HyperMD-quote`, `${EDIT} span.cm-quote`],
  },
  { id: "ctitle", name: "Callout title", group: "Blocks", kind: "block", sample: "div.callout[data-callout=note]>div.callout-title>div.callout-title-inner", font: [`${READ} .callout-title-inner`] },
  { id: "ctext", name: "Callout text", group: "Blocks", kind: "block", sample: "div.callout[data-callout=note]>div.callout-content>p", font: [`${READ} .callout-content`] },
  { id: "list", name: "List item", group: "Blocks", kind: "block", sample: "ul>li", font: [`${READ} li`, `${EDIT} .HyperMD-list-line`] },
  {
    id: "done", name: "Completed task", group: "Blocks", kind: "block", sample: "ul.contains-task-list>li.task-list-item.is-checked[data-task=x]",
    font: [`${READ} li.task-list-item[data-task="x"]`, `${READ} li.task-list-item[data-task="X"]`, `${EDIT} .HyperMD-task-line[data-task="x"]`, `${EDIT} .HyperMD-task-line[data-task="X"]`],
    color: [
      `${READ} li.task-list-item[data-task="x"]`, `${READ} li.task-list-item[data-task="X"]`, `${READ} li.task-list-item[data-task="x"] > p`,
      `${EDIT} .HyperMD-task-line[data-task="x"]`, `${EDIT} .HyperMD-task-line[data-task="X"]`,
    ],
    vars: ["--checklist-done-color"],
  },
  { id: "code", name: "Inline code", group: "Code", kind: "inline", sample: "p>code", font: [`${READ} :not(pre) > code`, `${EDIT} .cm-inline-code`] },
  { id: "pre", name: "Code block", group: "Code", kind: "block", sample: "pre>code", font: [`${READ} pre > code`, `${EDIT} .cm-line.HyperMD-codeblock`] },
  { id: "math", name: "Math", group: "Code", kind: "color", sample: "span.math", font: [], color: [`${READ} .math`, `${EDIT} mjx-container`] },
  { id: "th", name: "Table header", group: "Tables and notes", kind: "block", sample: "table>thead>tr>th", font: [`${READ} th`], vars: ["--table-header-color"] },
  { id: "td", name: "Table cell", group: "Tables and notes", kind: "block", sample: "table>tbody>tr>td", font: [`${READ} td`] },
  { id: "foot", name: "Footnote", group: "Tables and notes", kind: "block", sample: "section.footnotes>ol>li", font: [`${READ} .footnotes li`, `${EDIT} .cm-line.HyperMD-footnote`] },
  { id: "cap", name: "Image caption", group: "Tables and notes", kind: "block", sample: "figure.image-captions-figure>figcaption.image-captions-caption", font: [".image-captions-figure .image-captions-caption"] },
  colorOnly("bg", "Page background", ["--background-primary"]),
  colorOnly("bg2", "Sidebar background", ["--background-secondary"]),
  colorOnly("muted", "Muted text", ["--text-muted"]),
  colorOnly("accent", "Accent", ["--interactive-accent"]),
  colorOnly("markbg", "Highlight background", ["--text-highlight-bg"]),
  colorOnly("marker", "List markers", ["--list-marker-color"], [`${READ} li::marker`, `${READ} .list-number`, `${EDIT} .cm-formatting-list`, `${EDIT} .cm-formatting-list .list-number`]),
  colorOnly("quoteline", "Quote border", ["--blockquote-border-color"]),
  colorOnly("hr", "Divider line", ["--hr-color"]),
];

/** Groups that can match body text. Text inside a sentence always matches the words around it. */
export const FOLLOWERS = [
  { id: "headings", name: "Headings", ids: ["h1", "h2", "h3", "h4", "h5", "h6"] },
  { id: "blocks", name: "Lists, quotes, and callouts", ids: ["list", "done", "quote", "ctitle", "ctext"] },
  { id: "notes", name: "Tables, footnotes, and captions", ids: ["th", "td", "foot", "cap"] },
  { id: "code", name: "Code blocks", ids: ["pre"] },
];
/** Lists and quotes read as part of the text, so they match it unless someone says otherwise. */
export const FOLLOW_DEFAULT = "blocks";
/** Settings from before the choice existed, when everything matched. A device replaces it once it uses them. */
export const FOLLOW_OLD = "all";
const groupOf = new Map(FOLLOWERS.flatMap((g) => g.ids.map((id) => [id, g.id] as const)));

/** Whether changes to body text reach an element. `chosen` lists the groups they reach. */
export function followsBody(id: string, chosen = FOLLOW_DEFAULT): boolean {
  const group = groupOf.get(id);
  return !group || chosen === FOLLOW_OLD || chosen.split(",").includes(group);
}

const byId = new Map(ELEMENTS.map((e) => [e.id, e]));
export const isElement = (id: string) => byId.has(id);
export function element(id: string): ElementDef {
  const e = byId.get(id);
  if (!e) throw new Error(`Unknown element: ${id}`);
  return e;
}
