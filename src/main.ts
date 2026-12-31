import type { Extension } from "@codemirror/state";
import { debounce, FuzzySuggestModal, normalizePath, Notice, Platform, Plugin, PluginSettingTab, Setting, type App, type WorkspaceLeaf } from "obsidian";
import { capitalsInEditor, markCapitals, unmarkCapitals } from "./capitals";
import { facesFor, snippet, toApplied, type Applied } from "./css";
import { FontBook } from "./fontbook";
import { findFace, type ExactFace, type Family } from "./fonts";
import { CLASS, measureTheme } from "./measure";
import { declare, resolve } from "./resolve";
import { MAIN, merge, sameContent, type Profiles } from "./profiles";
import { fileProfiles, repair, toFile, type Settings } from "./settings";
import { Store } from "./store";
import { EditorView, VIEW_TYPE } from "./view";

const RIBBON_TITLE = "Open live theme editor";
/** Which profile this device uses. It stays on the device, since the settings file syncs. */
const PROFILE_KEY = "live-theme-editor-profile";

export default class LiveThemeEditorPlugin extends Plugin {
  store!: Store;
  fonts!: FontBook;
  private faces = new Map<Document, Map<string, FontFace>>();
  /** Sentence case is in use, so notes need their capitals marked. */
  marking = false;
  private inEditor: Extension[] = [];
  private unloaded = false;
  private ribbonIcon: HTMLElement | null = null;
  private settingTab!: LiveThemeEditorSettingTab;
  /** The profiles as this device last read or saved them, to tell its own edits from another device's. */
  private base: Profiles = {};
  /** The theme is loaded and measured. */
  private ready = false;
  private saving: Promise<void> = Promise.resolve();
  private saveSoon = debounce(() => void this.save(), 400, true);

  async onload(): Promise<void> {
    const data = repair(await this.loadData());
    this.fonts = new FontBook(data.fonts);
    this.store = new Store(data, measureTheme(this.mainDocument), this.chosenProfile());
    this.base = this.store.snapshot().profiles;
    this.store.mode = this.currentMode();
    this.store.onChange = () => {
      this.apply();
      this.saveSoon();
      this.views((v) => v.update());
    };
    this.store.onProfile = (id) => {
      this.app.saveLocalStorage(PROFILE_KEY, id);
      this.settle();
      this.settingTab.refresh();
    };

    this.registerEditorExtension(this.inEditor);
    this.registerMarkdownPostProcessor((el) => { if (this.marking) markCapitals(el); }, 1000);
    this.registerView(VIEW_TYPE, (leaf) => new EditorView(leaf, this));
    this.updateRibbon();
    this.addCommand({ id: "open-editor", name: "Open editor", callback: () => void this.open(false) });
    this.addCommand({ id: "open-sidebar", name: "Open editor in the sidebar", callback: () => void this.open(true) });
    this.addCommand({ id: "toggle-original", name: "Show or hide the original theme", callback: () => this.setPaused(!this.store.data.paused) });
    this.addCommand({ id: "switch-profile", name: "Switch profile", callback: () => new ProfileSuggest(this.app, this).open() });
    this.addCommand({ id: "export-snippet", name: "Export as CSS snippet", callback: () => void this.exportSnippet() });
    this.settingTab = new LiveThemeEditorSettingTab(this.app, this);
    this.addSettingTab(this.settingTab);

    this.registerEvent(this.app.workspace.on("css-change", () => this.refreshTheme()));
    this.registerEvent(this.app.workspace.on("window-open", () => this.apply()));
    // Older versions of Obsidian style a new window again once it holds a note.
    this.registerEvent(this.app.workspace.on("layout-change", () => this.apply()));
    this.apply();
    this.app.workspace.onLayoutReady(() => {
      this.refreshTheme();
      this.ready = true;
      this.settle();
      // A phone or tablet checks which fonts it has. A computer shares its list the first time.
      if (Platform.isMobile || !this.store.data.catalog) void this.loadFonts();
    });
  }

  onunload(): void {
    this.unloaded = true;
    this.saveSoon.run();
    for (const body of this.bodies()) this.paint(body, { classes: [], vars: {} });
    this.setMarking(false);
    for (const [doc, faces] of this.faces) for (const face of faces.values()) doc.fonts.delete(face);
  }

  /** Settings can be a window of its own, and what is read through a window stops working once it closes. */
  private get mainDocument(): Document {
    return this.app.workspace.containerEl.ownerDocument;
  }

  private chosenProfile(): string {
    const id: unknown = this.app.loadLocalStorage(PROFILE_KEY);
    return typeof id === "string" ? id : MAIN;
  }

  /** Updates a profile from an older version, once the theme can be measured. */
  private settle(): void {
    if (this.ready && this.store.settle(this.fonts.families)) this.store.onChange();
  }

  currentMode(): "dark" | "light" {
    return this.mainDocument.body.hasClass("theme-light") ? "light" : "dark";
  }

  /** Re-reads the theme after it, the mode, or a snippet changes. */
  refreshTheme(): void {
    this.store.setTheme(measureTheme(this.mainDocument), this.currentMode());
    this.apply();
    this.views((v) => v.update());
  }

  /** Adds or removes the icon in the left sidebar to match the setting. */
  private updateRibbon(): void {
    const on = this.store.data.ribbon;
    if (on === !!this.ribbonIcon) return;
    if (on) {
      this.ribbonIcon = this.addRibbonIcon("type", RIBBON_TITLE, () => void this.open(false));
      return;
    }
    // Obsidian removes an icon only when its plugin unloads. Left in its list, a detached one would come back.
    const { leftRibbon } = this.app.workspace as unknown as { leftRibbon?: { removeRibbonAction?: (id: string) => void } };
    leftRibbon?.removeRibbonAction?.(`${this.manifest.id}:${RIBBON_TITLE}`);
    this.ribbonIcon?.detach();
    this.ribbonIcon = null;
  }

  setRibbon(on: boolean): void {
    this.store.data.ribbon = on;
    this.updateRibbon();
    this.saveSoon();
  }

  setPaused(paused: boolean): void {
    this.store.data.paused = paused;
    this.store.onChange();
  }

  private views(use: (view: EditorView) => void): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) if (leaf.view instanceof EditorView) use(leaf.view);
  }

  /** Finds this device's fonts, and keeps the list that phones and tablets rely on up to date. */
  async loadFonts(): Promise<void> {
    const source = await this.fonts.load(this.mainDocument.defaultView ?? activeWindow, this.store.data.catalog);
    if (this.unloaded) return;
    this.apply();
    this.views((v) => v.update());
    if (source === "device") await this.shareFonts();
  }

  private async shareFonts(): Promise<void> {
    const catalog = await this.fonts.catalog();
    if (this.unloaded || JSON.stringify(catalog) === JSON.stringify(this.store.data.catalog)) return;
    this.store.data.catalog = catalog;
    this.saveSoon();
  }

  // ---- Styling ---------------------------------------------------------------

  apply(): void {
    const { store } = this;
    const applied = store.data.paused ? { classes: [], vars: {} } : toApplied(declare(store.effective(), store.theme, this.fonts.families, store.mode));
    const needed = facesFor(Object.values(applied.vars), this.fonts.families);
    for (const body of this.bodies()) {
      this.addFaces(body.ownerDocument, needed);
      this.paint(body, applied);
    }
    this.setMarking(Object.entries(applied.vars).some(([name, value]) => name.endsWith("-first-letter") && value === "uppercase"));
  }

  /** Finds or clears capitals in what is already open. Notes opened later are handled as they render. */
  private setMarking(on: boolean): void {
    if (on === this.marking) return;
    this.marking = on;
    for (const body of this.bodies()) for (const el of body.findAll(".markdown-rendered")) (on ? markCapitals : unmarkCapitals)(el);
    this.inEditor.splice(0, 1, ...(on ? [capitalsInEditor] : []));
    this.app.workspace.updateOptions();
  }

  /** Gives exact fonts a name that CSS can use, in each window. They stay until the plugin is turned off. */
  private addFaces(doc: Document, needed: ExactFace[]): void {
    const win = doc.defaultView;
    if (!win) return;
    const added = this.faces.get(doc) ?? new Map<string, FontFace>();
    this.faces.set(doc, added);
    for (const { css, src, weight, style } of needed) {
      const key = [css, src, weight, style].join("|");
      if (added.has(key)) continue;
      const face = new win.FontFace(css, src, { weight, style });
      doc.fonts.add(face);
      added.set(key, face);
    }
  }

  private bodies(): Set<HTMLElement> {
    const bodies = new Set([this.mainDocument.body]);
    this.app.workspace.iterateAllLeaves((leaf) => bodies.add(leaf.view.containerEl.ownerDocument.body));
    return bodies;
  }

  /** Touches only what changed, since this runs on every step of a drag. */
  private paint(body: HTMLElement, { classes, vars }: Applied): void {
    const wanted = new Set(classes);
    const stale = [...body.classList].filter((c) => c.startsWith(CLASS) && !wanted.has(c));
    if (stale.length) body.removeClasses(stale);
    for (const c of wanted) if (!body.hasClass(c)) body.addClass(c);
    const set = [...body.style].filter((name) => name.startsWith(`--${CLASS}`));
    for (const name of set) if (!(name in vars)) body.style.removeProperty(name);
    for (const [name, value] of Object.entries(vars)) if (body.style.getPropertyValue(name) !== value) body.style.setProperty(name, value);
  }

  // ---- Saving ----------------------------------------------------------------

  /** One save at a time, so each starts from what the one before it wrote. */
  private save(): Promise<void> {
    this.saving = this.saving.then(() => this.write()).catch((error) => console.error("Live Theme Editor could not save its settings", error));
    return this.saving;
  }

  /** Another device may have saved since this one last read the file, so its changes to other profiles are kept. */
  private async write(): Promise<void> {
    const raw: unknown = await this.loadData().catch(() => null);
    const mine = this.store.snapshot().profiles;
    const profiles = merge(mine, fileProfiles(raw, this.base), this.base);
    if (!sameContent(profiles, mine)) {
      this.store.adopt(profiles);
      if (!this.unloaded) {
        this.refreshTheme();
        this.settle();
      }
      this.settingTab.refresh();
    }
    const data = this.store.snapshot();
    data.fonts = this.fontsInUse(data);
    await this.saveData(toFile(data));
    this.base = data.profiles;
  }

  /** Fonts in every profile, since another device may use one that this device doesn't. */
  private fontsInUse(saved: Settings): Family[] {
    const { theme, mode } = this.store;
    const used = new Set<string>();
    for (const { elements } of Object.values(saved.profiles)) {
      const data = { ...saved, elements };
      for (const id of new Set(["body", ...Object.keys(elements)])) {
        if (!theme.base[id]) continue;
        const own = resolve(id, data, theme, this.fonts.families, mode).family;
        const themed = findFace(this.fonts.families, theme.base[id].family)?.family;
        for (const name of [own?.id ?? elements[id]?.f, themed?.id]) if (name) used.add(name);
      }
    }
    // A chosen font that this device lacks keeps its details for the devices that have it.
    return [...used].flatMap((name) => this.fonts.details(name) ?? []);
  }

  async onExternalSettingsChange(): Promise<void> {
    const raw: unknown = await this.loadData().catch(() => null);
    // A file caught halfway through syncing says nothing about what to change.
    if (!raw || typeof raw !== "object") return;
    const before = JSON.stringify(this.store.data.catalog);
    const file = fileProfiles(raw, this.base);
    const data = repair(raw);
    const complete = data.profiles;
    // Versions before saved swatches leave them out of the file.
    const swatches = this.store.data.colors;
    const dropped = !("colors" in raw) && swatches.length > 0;
    if (dropped) data.colors = swatches;
    data.profiles = merge(this.store.snapshot().profiles, file, this.base);
    // The store edits its settings in place, and the base must not follow.
    this.base = structuredClone(file);
    // Profiles this device still has to save: its latest edits, or ones an older version left out.
    if (dropped || !sameContent(data.profiles, complete)) this.saveSoon();
    this.store.replace(data, this.chosenProfile());
    this.settingTab.refresh();
    this.fonts.learn(this.store.data.fonts);
    this.updateRibbon();
    this.refreshTheme();
    this.settle();
    const { catalog } = this.store.data;
    // Another device can save settings from before the list existed, or bring a newer list.
    if (Platform.isMobile ? catalog && JSON.stringify(catalog) !== before : !catalog) await this.loadFonts();
  }

  // ---- Actions ---------------------------------------------------------------

  async open(sidebar: boolean): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE)[0] ?? null;
    if (!leaf) {
      // Beside the current note, so changes show on both sides. Phones have room for one pane.
      const beside = !Platform.isPhone && !!workspace.getActiveFile();
      leaf = sidebar ? workspace.getRightLeaf(false) : beside ? workspace.getLeaf("split") : workspace.getLeaf("tab");
      await leaf?.setViewState({ type: VIEW_TYPE, active: true });
    }
    if (leaf) await workspace.revealLeaf(leaf);
  }

  async exportSnippet(): Promise<void> {
    const { store } = this;
    if (!Object.keys(store.effective().elements).length) {
      new Notice("Nothing to export yet. Change an element first.");
      return;
    }
    const { adapter, configDir } = this.app.vault;
    const folder = normalizePath(`${configDir}/snippets`);
    try {
      if (!(await adapter.exists(folder))) await adapter.mkdir(folder);
      await adapter.write(`${folder}/live-theme-editor.css`, snippet(store.effective(), store.theme, this.fonts.families));
      new Notice("Saved live-theme-editor.css. Turn it on in Settings → Appearance → CSS snippets, then pause or disable this plugin.", 9000);
    } catch (error) {
      console.error("Live Theme Editor could not save the snippet", error);
      new Notice("Couldn't save the snippet. Check that the vault's snippets folder can be changed.");
    }
  }
}

class ProfileSuggest extends FuzzySuggestModal<string> {
  constructor(app: App, private plugin: LiveThemeEditorPlugin) {
    super(app);
    this.setPlaceholder("Choose a profile for this device");
  }

  getItems(): string[] { return Object.keys(this.plugin.store.data.profiles); }
  getItemText(id: string): string { return this.plugin.store.data.profiles[id].name; }
  onChooseItem(id: string): void { this.plugin.store.useProfile(id); }
}

class LiveThemeEditorSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: LiveThemeEditorPlugin) {
    super(app, plugin);
  }

  /** Shows a profile chosen or changed elsewhere, and keeps settings search current. */
  refresh(): void {
    // Obsidian 1.13 and later draw the page from getSettingDefinitions(). Earlier versions use display().
    const { update } = this as { update?: () => void };
    if (update) update.call(this);
    else if (this.containerEl.isConnected && this.containerEl.childElementCount) this.display();
  }

  getSettingDefinitions(): { name: string; desc: string; render: (setting: Setting) => void }[] {
    return this.rows().map(({ name, desc, control }) => ({ name, desc, render: (setting) => void control(setting) }));
  }

  display(): void {
    this.containerEl.empty();
    for (const { name, desc, control } of this.rows()) control(new Setting(this.containerEl).setName(name).setDesc(desc));
  }

  private rows(): { name: string; desc: string; control: (setting: Setting) => Setting }[] {
    const { plugin } = this;
    const { store } = plugin;
    return [
      {
        name: "Live theme editor",
        desc: "Edit type and color for each element, with a live example.",
        control: (s) => s.addButton((b) => b.setButtonText("Open editor").setCta().onClick(() => void plugin.open(false))),
      },
      {
        name: "Show icon in the left sidebar",
        desc: "You can still open the editor from the command palette or from here.",
        control: (s) => s.addToggle((t) => t.setValue(store.data.ribbon).onChange((v) => plugin.setRibbon(v))),
      },
      {
        name: "Profile on this device",
        desc: "Profiles sync. Each device remembers its own choice.",
        control: (s) =>
          s.addDropdown((d) => {
            for (const [id, { name }] of Object.entries(store.data.profiles)) d.addOption(id, name);
            d.setValue(store.profile).onChange((id) => store.useProfile(id));
          }),
      },
      {
        name: "Show the original theme",
        desc: "Pauses your changes without losing them.",
        control: (s) => s.addToggle((t) => t.setValue(store.data.paused).onChange((v) => plugin.setPaused(v))),
      },
      {
        name: "Allow imitation bold and italic",
        desc: "When a font you choose lacks a true bold or italic, let the app thicken or slant the regular one.",
        control: (s) =>
          s.addToggle((t) =>
            t.setValue(store.data.allowSynthetic).onChange((v) => {
              store.data.allowSynthetic = v;
              store.onChange();
            })
          ),
      },
      {
        name: "Export as CSS snippet",
        desc: "Keeps your look without this plugin. The fonts must be installed wherever you use it.",
        control: (s) => s.addButton((b) => b.setButtonText("Export").onClick(() => void plugin.exportSnippet())),
      },
      {
        name: `Reset every element in ${store.profileName}`,
        desc: "Returns to the theme. Saved palettes stay, and undo in the editor brings your changes back.",
        control: (s) =>
          s.addButton((b) => {
            b.setButtonText("Reset").onClick(() => {
              store.resetAll();
              new Notice("Every element matches the theme again.");
            });
            b.buttonEl.addClass("mod-warning");
          }),
      },
    ];
  }
}
