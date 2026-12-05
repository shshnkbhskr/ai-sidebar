const { Plugin, ItemView, PluginSettingTab, Setting, Notice, addIcon } = require("obsidian");

// For built-in providers, `code` is the physical key used to dismiss
// the pane while focus is INSIDE the web page. Set the same combo (Alt + key)
// in Settings > Hotkeys for when focus is in your notes.
const SERVICES = {
  claude:  { name: "Claude",  url: "https://claude.ai/new",  code: "Digit3", favicon: "https://claude.ai/favicon.ico" },
  chatgpt: { name: "ChatGPT", url: "https://chatgpt.com/",   code: "Digit4", favicon: "https://chatgpt.com/cdn/assets/startup-v2/optimized/assets/favicon-48x48.7d42b2e65f.png" },
};

const TOGGLE_MSG = "__AI_SIDEBAR_TOGGLE__";
const viewType = (id) => `ai-sidebar-${id}`;


const DEFAULT_ICON = "message-square";
const DEFAULT_SIDEBAR_WIDTH = 320;

function httpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url;
  } catch {
    return undefined;
  }
}

class ProviderSettings extends PluginSettingTab {
  display() {
    const { containerEl } = this;
    containerEl.empty();
    let name = "";
    let url = "";

    new Setting(containerEl)
      .setName("Provider name")
      .addText((input) => input.setPlaceholder("Perplexity").onChange((value) => { name = value; }));
    new Setting(containerEl)
      .setName("Website URL")
      .addText((input) => input.setPlaceholder("https://www.perplexity.ai/").onChange((value) => { url = value; }))
      .addButton((button) => button.setButtonText("Add provider").setCta().onClick(async () => {
        button.setDisabled(true);
        try {
          await this.plugin.addProvider(name, url);
          this.display();
        } catch (error) {
          new Notice(error.message);
          button.setDisabled(false);
        }
      }));

    for (const [id, provider] of this.plugin.providers) {
      const row = new Setting(containerEl).setName(provider.name).setDesc(provider.url);
      if (id.startsWith("custom-")) {
        row.addButton((button) => button.setButtonText("Remove").onClick(async () => {
          button.setDisabled(true);
          try {
            await this.plugin.removeProvider(id);
            this.display();
          } catch (error) {
            new Notice(error.message);
            button.setDisabled(false);
          }
        }));
      }
    }
  }
}

class AIView extends ItemView {
  constructor(leaf, plugin, id) {
    super(leaf);
    this.plugin = plugin;
    this.id = id;
    this.service = plugin.providers.get(id);
  }

  getViewType() { return viewType(this.id); }
  getDisplayText() { return this.service.name; }
  getIcon() { return this.plugin.favicons.has(this.id) ? viewType(this.id) : DEFAULT_ICON; }

  async onOpen() {
    const el = this.contentEl;
    el.empty();
    el.style.padding = "0";
    el.style.overflow = "hidden";

    const wv = el.createEl("webview", {
      attr: {
        src: this.service.url,
        partition: this.id.startsWith("custom-") ? "persist:ai-sidebar-" + this.id : "persist:ai-sidebar",
        allowpopups: "true",
      },
    });
    wv.style.width = "100%";
    wv.style.height = "100%";
    this.webview = wv;

    const providerHost = httpsUrl(this.service.url).hostname.replace(/^www\./, "");
    const loadFavicons = (favicons) => {
      const pageHost = httpsUrl(wv.getURL())?.hostname.replace(/^www\./, "");
      if (pageHost !== providerHost) return;
      for (const favicon of favicons) this.plugin.loadFavicon(this.id, favicon);
    };
    wv.addEventListener("page-favicon-updated", ({ favicons }) => loadFavicons(favicons));
    wv.addEventListener("dom-ready", () => {
      void wv.executeJavaScript(
        'Array.from(document.querySelectorAll("link[rel~=icon]"), (link) => link.href)'
      ).then(loadFavicons).catch(() => {});
    });

    if (!this.service.code) return;

    // A webview is a separate process, so Obsidian never sees keys pressed
    // inside it. Listen in the page and report back through the console.
    wv.addEventListener("dom-ready", () => {
      void wv.executeJavaScript(`
        window.addEventListener("keydown", (e) => {
          if (e.altKey && e.code === ${JSON.stringify(this.service.code)}) {
            e.preventDefault();
            console.log(${JSON.stringify(TOGGLE_MSG)});
          }
        }, true);
      `).catch(() => {});
    });
    wv.addEventListener("console-message", (e) => {
      if (e.message === TOGGLE_MSG) this.plugin.toggle(this.id);
    });
  }
}

module.exports = class AISidebarPlugin extends Plugin {
  async onload() {
    const data = await this.loadData();
    this.sidebarSides = { ...data?.sidebarSides };
    this.pendingSave = Promise.resolve();

    this.providers = new Map(Object.entries(SERVICES));
    this.favicons = new Map();
    for (const { id, name, url } of data?.providers ?? []) {
      if (/^custom-[\da-f-]+$/.test(id) && typeof name === "string" && httpsUrl(url)) {
        this.providers.set(id, { name, url });
      }
    }
    for (const [id, provider] of this.providers) this.registerProvider(id, provider);
    this.addSettingTab(new ProviderSettings(this.app, this));
    const { workspace } = this.app;
    workspace.onLayoutReady(() => {
      const rememberSidebarSides = () => this.rememberSidebarSides();
      this.registerEvent(workspace.on("layout-change", rememberSidebarSides));
      rememberSidebarSides();
    });
  }


  registerProvider(id, provider) {
    this.registerView(viewType(id), (leaf) => new AIView(leaf, this, id));
    this.addCommand({
      id: "toggle-" + id,
      name: "Toggle " + provider.name + " sidebar",
      callback: () => this.toggle(id),
    });
    if (provider.favicon) this.loadFavicon(id, provider.favicon);
  }

  async addProvider(name, address) {
    name = name.trim();
    const url = httpsUrl(address.trim());
    if (!name || !url) throw new Error("Enter a provider name and a valid HTTPS URL.");
    if ([...this.providers.values()].some((provider) =>
      provider.name.toLowerCase() === name.toLowerCase() || provider.url === url.href
    )) throw new Error("This provider name or URL is already in use.");

    const id = "custom-" + crypto.randomUUID();
    const provider = { name, url: url.href };
    this.providers.set(id, provider);
    try {
      await this.saveSettings();
    } catch (error) {
      this.providers.delete(id);
      throw error;
    }
    this.registerProvider(id, provider);
  }

  async removeProvider(id) {
    const provider = this.providers.get(id);
    if (!id.startsWith("custom-") || !provider) return;

    const side = this.sidebarSides[id];
    this.providers.delete(id);
    delete this.sidebarSides[id];
    try {
      await this.saveSettings();
    } catch (error) {
      this.providers.set(id, provider);
      if (side) this.sidebarSides[id] = side;
      throw error;
    }

    this.removeCommand("toggle-" + id);
    this.app.workspace.detachLeavesOfType(viewType(id));
    this.favicons.delete(id);
  }

  saveSettings() {
    const write = this.pendingSave.catch(() => {}).then(() => this.saveData({
      sidebarSides: { ...this.sidebarSides },
      providers: [...this.providers]
        .filter(([id]) => id.startsWith("custom-"))
        .map(([id, { name, url }]) => ({ id, name, url })),
    }));
    this.pendingSave = write;
    return write;
  }

  loadFavicon(id, address) {
    const url = httpsUrl(address);
    if (!url || !this.providers.has(id) || this.favicons.has(id)) return;

    const image = new Image();
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      if (!this.providers.has(id) || this.favicons.has(id)) return;
      // Obsidian uses a 24x24 viewBox. Render the favicon as an image so
      // SVGs from provider sites are never inserted as executable markup.
      const href = url.href.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
      addIcon(viewType(id), '<image width="24" height="24" href="' + href + '"/>');
      this.favicons.set(id, url.href);
      for (const leaf of this.app.workspace.getLeavesOfType(viewType(id))) leaf.updateHeader();
    };
    image.src = url.href;
  }

  sidebarSide(leaf) {
    const root = leaf?.getRoot();
    const { leftSplit, rightSplit } = this.app.workspace;
    if (root === leftSplit) return "left";
    if (root === rightSplit) return "right";
    return undefined;
  }

  rememberSidebarSides() {
    const { workspace } = this.app;
    let changed = false;
    for (const id of this.providers.keys()) {
      const side = this.sidebarSide(workspace.getLeavesOfType(viewType(id))[0]);
      if (side && this.sidebarSides[id] !== side) {
        this.sidebarSides[id] = side;
        changed = true;
      }
    }

    if (changed) {
      void this.saveSettings()
        .catch((error) => console.error("AI Sidebar could not save panel placement", error));
    }
  }

  async toggle(id) {
    if (!this.providers.has(id)) return;
    const { workspace } = this.app;
    const type = viewType(id);
    let leaf = workspace.getLeavesOfType(type)[0];
    const side = leaf ? this.sidebarSide(leaf) : (this.sidebarSides[id] ?? "left");
    const sidebar = side && (side === "left" ? workspace.leftSplit : workspace.rightSplit);

    if (leaf && sidebar && !sidebar.collapsed && leaf.view.containerEl.isShown()) {
      sidebar.collapse();
      return;
    }

    // Obsidian saves each sidebar's size with the workspace layout.
    if (sidebar && !(Number.isFinite(sidebar.size) && sidebar.size > 0)) {
      sidebar.setSize(DEFAULT_SIDEBAR_WIDTH);
      workspace.requestSaveLayout();
    }

    if (!leaf) {
      leaf = side === "right" ? workspace.getRightLeaf(false) : workspace.getLeftLeaf(false);
      if (!leaf) return;
      await leaf.setViewState({ type, active: true });
    }

    await workspace.revealLeaf(leaf);
    this.rememberSidebarSides();
    setTimeout(() => leaf.view.webview?.focus(), 50);
  }
};
