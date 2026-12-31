# Live Theme Editor

A live editor for the type and color of your notes. Pick an element from Obsidian's Markdown syntax, such as Heading 2, Internal link, or Callout title, and change its font, size, weight, italic, and color. A sample note beside the controls updates as you go, and so do your open notes.

Works with Obsidian 1.8.0 and later.

![The editor in a tab, with controls on the left and a sample note on the right](images/screenshot.png)

## Features

- **Every element on its own.** Six heading levels, body text, bold, italic, strikethrough, highlights, internal, external, and unresolved links, tags, quotes, callouts, lists, completed tasks, code, tables, and footnotes. Changing one element's color never assigns a color to another.
- **Every real font in a family.** Choose among the weights, widths (such as compact, condensed, and expanded), and versions (such as caption and display) that are installed. Members listed separately, such as "Askan ExtraLight" or "Futura Cond", are joined into one family.
- **Variable fonts.** A slider for each axis in the font, plus the font's named styles. Optical size stays automatic until you move it.
- **Letter case.** Small caps, all caps, title case, and sentence case for any element. Small caps combine with the others. Your notes' text never changes, only how it looks.
- **Color wheel.** Monochromatic, analogous, complementary, split complementary, triadic, tetradic, and square harmonies, with tints, tones, shades, and a contrast reading.
- **Saved swatches.** Keep up to 10 single colors and use them on any element. Open the color wheel and select **Save this color**. **Edit** removes swatches. Elements that use a removed swatch keep their color.
- **Palettes.** Save, rename, duplicate, copy as JSON, and import. Your theme's own colors are always there as a starting palette.
- **Suggested assignments.** Preview a palette across the whole note, then keep it or go back.
- **Device profiles.** Keep separate settings for your desktop, tablet, and phone, with names you choose.
- **Dark and light colors** are stored separately. The editor changes the mode Obsidian is in.

## Use

1. Run **Open editor** from the command palette, or select the type icon in the left sidebar. You can hide that icon in **Settings → Live Theme Editor**. **Open editor in the sidebar** puts it in the right sidebar.
2. Choose an element from the menu, or select it in the sample note.
3. Change it. The reset icon beside each setting returns that setting to your theme.

### What body text changes

Body text sets your paragraphs and the words inside them, such as links and bold. It also changes lists, quotes, and callouts, so they match. Headings, tables, footnotes, captions, and code blocks keep their own look.

To change which groups match, choose **Body text** and use the **Also change** buttons. Turning a group off leaves it looking as it does now. Turning one on makes it follow body text, except for anything you set on its elements yourself. Sizes you set there scale with body text. Each profile has its own choice.

**Show original** pauses your changes for comparison. **Export as CSS snippet**, in the editor's menu, writes `live-theme-editor.css` to your vault's snippets folder. Exporting again replaces that file. Sentence case is limited in a snippet: it works for headings, list items in Reading view, callout titles, and tables.

## Profiles for your devices

A size that reads well on a desktop can be too large on a phone, and a font on one device may be missing from another. Profiles let each device have settings of its own.

1. On the device that needs different settings, open the editor and select **Profile options** (the three dots beside **Profile**), then **New profile**.
2. Name it, and start from a copy of another profile or from the theme with no changes. That device switches to it right away.
3. Make your changes. To resize headings along with your paragraphs, choose **Body text** and turn on **Headings** under **Also change**.

Profiles sync with your settings, and each device remembers which one it uses. Changing a profile changes it on every device that uses it. Every profile shares your saved swatches, palettes, and the plugin's other options.

Switch from the **Profile** menu, the **Switch profile** command, or **Settings → Live Theme Editor**. The settings you had before making any profiles are in the first one, named Main. You can rename it but not delete it. When you update from a version before 0.7.0, restart Obsidian on every device so that all of them read the settings the same way.

## How it works with your theme

Live Theme Editor never edits your theme, its settings, or your notes. It adds classes and CSS variables to the app window and removes them when you pause or disable it. An element you haven't changed keeps its theme styling, or matches body text if it's in a group you chose to match.

- Some themes color links with the accent. In those, changing Accent also moves the links you haven't set.
- Obsidian has no image caption element. The Image caption entry appears when the Image Captions plugin is on.
- Fonts come from your device. If a device lacks a font you chose, you see the theme's font there, and the editor says which one is missing. Your choice is kept. To use a different font on that device, give it [a profile](#profiles-for-your-devices).
- Phones and tablets need fonts of their own. See [Fonts on iPhone and iPad](#fonts-on-iphone-and-ipad).

## Fonts on iPhone and iPad

**Fonts don't travel between devices.** Installing a font on your Mac, or syncing your vault, doesn't put the font on your iPhone or iPad. This plugin syncs the *names* of your fonts and the choices you make, never the font files. Each device needs its own copy, and your font's license has to allow that.

**iOS doesn't let plugins list its fonts.** So the plugin on your computer saves its font list with your settings. Your iPhone or iPad then checks each name and shows only the fonts it has, with their widths and weights.

### Set it up

1. Install the fonts on your iPhone or iPad. They come from an app: get one that contains fonts, open it, and install them from there. See Apple's [Install and manage fonts on iPad](https://support.apple.com/guide/ipad/install-and-manage-fonts-ipad952422ba/ipados).
2. For your own font files, use a font installer app, or a configuration profile, which is how organizations do it. Apple documents the [Fonts payload](https://support.apple.com/guide/deployment/depeba084b8/web), which takes TrueType and OpenType fonts. 9to5Mac [walks through both routes](https://9to5mac.com/2019/06/12/ios-13-how-to-use-custom-fonts-on-iphone-and-ipad/). Only install profiles from a source you trust.
3. Check that the font appears in **Settings → General → Fonts**. Fonts installed with a profile may be listed with the profile instead.
4. Open the vault in Obsidian on your computer with this plugin on, and let it sync.
5. Quit and reopen Obsidian on your iPhone or iPad.

If you use Obsidian Sync, turn on **Active community plugin list** and **Installed community plugin list** on each device, because those choices don't sync. See [Sync settings](https://obsidian.md/help/sync/settings).

### If something looks wrong

| What you see | What to try |
| --- | --- |
| A message about opening the vault on your computer | The font list hasn't arrived. Repeat steps 4 and 5, and check your sync settings. |
| A font is missing from the menu | Make sure it's installed on this device, then quit and reopen Obsidian. For a font your computer doesn't have, choose **Another font…** and type its name. Its weights and widths won't be listed. |
| The font is installed, but text still uses the theme's font | Some fonts work in Apple's apps but not in others. Apple's web engine has an [open report](https://bugs.webkit.org/show_bug.cgi?id=200627) about this, and there's an [Obsidian forum report](https://forum.obsidian.md/t/trouble-using-3rd-party-fonts-on-ios/102974) too. Try installing the font another way, or keep its file in your vault with a plugin such as [Custom Font Loader](https://github.com/pourmand1376/obsidian-custom-font). |
| Some weights or widths are missing | Each one is a separate font file unless the font is variable. Install the missing files on this device. |
| Obsidian quits while you type | People reported this in 2024 with [custom fonts on iOS](https://forum.obsidian.md/t/ios-mobile-app-crashes-on-title-editing-custom-font/83859), and the thread doesn't confirm a fix. Update iOS and Obsidian, then try a non-variable version of the font or go back to the default. |

## Privacy and access

- **Installed fonts.** On desktop, the plugin reads the names of the fonts on your computer, which are outside your vault, to fill the font menu. It opens a font's file only to find out whether the font is variable and which axes it has. Your settings store the names of those fonts and any variable axes, never the font files, so that your phone or tablet can use the list. Nothing is sent anywhere except by whatever syncs your vault.
- **Network.** Live Theme Editor makes no network requests and collects no data.
- **Your vault.** It writes its own settings and, when you ask for it, the exported CSS snippet.

## Install by hand

Copy `main.js`, `manifest.json`, and `styles.css` into `<vault>/.obsidian/plugins/live-theme-editor/`, then turn on Live Theme Editor in **Settings → Community plugins**.

## Develop

```bash
npm install
npm run dev     # rebuild on change
npm test
npm run lint
npm run build   # type-check and production bundle
```

`src/elements.ts` lists every editable element. The panel, live styles, sample note, and exported snippet all read from it. `styles.css` is generated by the build, so edit `src/panel.css` or `src/css.ts` instead.

## License

[MIT](LICENSE)
