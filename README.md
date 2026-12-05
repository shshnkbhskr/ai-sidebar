# AI Sidebar

Open Claude or ChatGPT in a sidebar in Obsidian Desktop. Each panel starts on the left. Drag its tab to either sidebar and the plugin remembers that side for that service. Each side keeps its own last width from Obsidian. If a side has no recorded width, the plugin uses 320 px.

## Manual installation

1. Place `main.js`, `manifest.json`, and `styles.css` in `.obsidian/plugins/ai-sidebar/` inside your vault.
2. In Obsidian, open **Settings → Community plugins** and enable **AI Sidebar**.
3. Run **AI Sidebar: Toggle Claude sidebar** or **AI Sidebar: Toggle ChatGPT sidebar** from the command palette.

Assign a shortcut to each toggle command under **Settings → Hotkeys**. The same shortcuts work in Obsidian and inside a loaded provider page. Opening a panel keeps your focus in Obsidian. Click the page when you want to type into it. Sign in inside each panel as needed.

## Add a provider

Open **Settings → AI Sidebar**, select **+** next to **Providers**, enter a name and the provider's HTTPS website URL, and select **Add**. For example, use `https://www.perplexity.ai/` for Perplexity or `https://grok.com/` for xAI’s Grok. Select **Open** next to the provider in settings, or run its **Toggle [provider] sidebar** command from the command palette. Click inside the panel to interact with the website. Use the switch beside a provider to disable or re-enable it. Disabling closes its panel and pauses its shortcut. Remove a custom provider from the same settings screen.

Tabs use the favicon supplied by the provider’s website when it’s available. Custom providers discover it when their site loads. Favicons render at 112.5% of the medium theme icon size and switch between provider-supplied light and dark variants when available. **Favicon color** in the plugin settings follows the theme by default, with neutral and full-color overrides. Neutral favicons inherit the tab icon color from Obsidian.
