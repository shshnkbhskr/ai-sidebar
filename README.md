# AI Sidebar

Open Claude or ChatGPT in a sidebar in Obsidian Desktop. Each panel starts on the left. Drag its tab to either sidebar and the plugin remembers that side for that service. Each side keeps its own last width from Obsidian. If a side has no recorded width, the plugin uses 320 px.

## Manual installation

1. Place `main.js`, `manifest.json`, and `styles.css` in `.obsidian/plugins/ai-sidebar/` inside your vault.
2. In Obsidian, open **Settings → Community plugins** and enable **AI Sidebar**.
3. Run **AI Sidebar: Toggle Claude sidebar** or **AI Sidebar: Toggle ChatGPT sidebar** from the command palette.

To toggle from the keyboard, assign `Alt+3` to Claude and `Alt+4` to ChatGPT in **Settings → Hotkeys**. These are the shortcuts the embedded pages listen for while they have focus. Sign in to each service inside its panel as needed.

## Add a provider

Open **Settings → AI Sidebar**, enter a name and the provider's HTTPS website URL, and select **Add provider**. For example, use `https://www.perplexity.ai/` for Perplexity or `https://grok.com/` for xAI’s Grok. Use the new **Toggle [provider] sidebar** command to open its panel. Remove a custom provider from the same settings screen.

Tabs use the favicon supplied by the provider’s website when it’s available. Custom providers discover it when their site loads. Favicons render at 112.5% of the medium theme icon size and switch between provider-supplied light and dark variants when available. **Favicon color** in the plugin settings follows the theme by default, with neutral and full-color overrides. You can assign custom commands a shortcut under **Settings → Hotkeys** for use while Obsidian has focus.
