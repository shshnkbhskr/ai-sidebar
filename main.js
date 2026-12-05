const { Plugin, ItemView, PluginSettingTab, Setting, SettingGroup, ExtraButtonComponent, Notice, addIcon, removeIcon, Platform } = require("obsidian");

const SERVICES = {
  claude:  { name: "Claude",  url: "https://claude.ai/new",  favicon: "https://claude.ai/favicon.ico" },
  chatgpt: { name: "ChatGPT", url: "https://chatgpt.com/",   favicon: "https://chatgpt.com/cdn/assets/startup-v2/optimized/assets/favicon-48x48.7d42b2e65f.png" },
};

const viewType = (id) => `ai-sidebar-${id}`;


const DEFAULT_ICON = "message-square";
const PERPLEXITY_FAVICON = "https://www.perplexity.ai/favicon.svg";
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
    const section = (heading, addAction) => {
      let headerControls;
      let addRow;
      if (SettingGroup) {
        const group = new SettingGroup(containerEl).setHeading(heading);
        headerControls = containerEl.lastElementChild.querySelector(
          ".setting-item-heading .setting-item-control"
        );
        addRow = () => {
          let row;
          group.addSetting((setting) => { row = setting; });
          return row;
        };
      } else {
        headerControls = new Setting(containerEl).setName(heading).setHeading().controlEl;
        addRow = () => new Setting(containerEl);
      }

      if (addAction && headerControls) {
        const button = new ExtraButtonComponent(headerControls)
          .setIcon("plus")
          .setTooltip("Add provider");
        button.extraSettingsEl.setAttribute("aria-label", "Add provider");
        button.extraSettingsEl.setAttribute("aria-expanded", "false");
        button.onClick(() => addAction(button.extraSettingsEl));
      }
      return addRow;
    };
    const appearanceRow = section("Appearance");
    let draft;
    const providerRow = section("Providers", (trigger) => {
      if (!draft) {
        draft = this.addProviderDraft(providerRow(), () => {
          draft.row.remove();
          draft = undefined;
          trigger.setAttribute("aria-expanded", "false");
          trigger.focus();
        });
        trigger.setAttribute("aria-expanded", "true");
      }
      draft.input.focus();
    });

    appearanceRow()
      .setName("Favicon color")
      .setDesc("Follow native tab icons or choose a color style.")
      .addDropdown((dropdown) => dropdown
        .addOption("auto", "Follow theme")
        .addOption("neutral", "Neutral")
        .addOption("color", "Full color")
        .setValue(this.plugin.iconStyle)
        .onChange(async (style) => {
          this.plugin.iconStyle = style;
          this.plugin.refreshIconStyle();
          try {
            await this.plugin.saveSettings();
          } catch (error) {
            new Notice(error.message);
          }
        }));

    for (const [id, provider] of this.plugin.providers) {
      const enabled = this.plugin.isProviderEnabled(id);
      let openButton;
      const row = providerRow()
        .setClass("ai-sidebar-provider-setting")
        .setName(provider.name)
        .setDesc("Command: AI Sidebar: Toggle " + provider.name + " sidebar")
        .addButton((button) => {
          openButton = button.setButtonText("Open").onClick(() => {
            this.app.setting.close();
            void this.plugin.toggle(id, true);
          });
          openButton.buttonEl.hidden = !enabled;
        });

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

      row.addToggle((toggle) => toggle
        .setTooltip("Enable " + provider.name)
        .setValue(enabled)
        .onChange(async (value) => {
          toggle.setDisabled(true);
          openButton.buttonEl.hidden = !value;
          openButton.setDisabled(true);
          try {
            await this.plugin.setProviderEnabled(id, value);
          } catch (error) {
            toggle.setValue(this.plugin.isProviderEnabled(id));
            new Notice(error.message);
          } finally {
            openButton.buttonEl.hidden = !this.plugin.isProviderEnabled(id);
            openButton.setDisabled(false);
            toggle.setDisabled(false);
          }
        }));
    }
  }

  addProviderDraft(setting, cancel) {
    setting.setClass("ai-sidebar-provider-draft");
    const form = setting.controlEl.createEl("form");
    const name = form.createEl("input", {
      attr: { type: "text", "aria-label": "Provider name", placeholder: "Provider name", required: "" },
    });
    const url = form.createEl("input", {
      attr: { type: "url", "aria-label": "Website URL", placeholder: "https://example.com/", required: "" },
    });
    const add = form.createEl("button", { cls: "mod-cta", text: "Add", attr: { type: "submit" } });
    const cancelButton = form.createEl("button", { text: "Cancel", attr: { type: "button" } });
    const error = form.createDiv({ cls: "ai-sidebar-provider-error", attr: { role: "alert" } });
    cancelButton.addEventListener("click", cancel);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (add.disabled) return;

      add.disabled = cancelButton.disabled = true;
      error.empty();
      try {
        await this.plugin.addProvider(name.value, url.value);
        this.display();
        this.containerEl.querySelector(".ai-sidebar-provider-setting:last-child button")?.focus();
      } catch (failure) {
        error.setText(failure.message);
        add.disabled = cancelButton.disabled = false;
      }
    });

    return { row: setting.settingEl, input: name };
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
  getIcon() { return this.plugin.favicons.get(this.id)?.iconName ?? DEFAULT_ICON; }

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
    const isProviderPage = () =>
      httpsUrl(wv.getURL())?.hostname.replace(/^www\./, "") === providerHost;
    wv.addEventListener("page-favicon-updated", ({ favicons }) => {
      if (!isProviderPage()) return;
      for (const favicon of favicons) this.plugin.loadFavicon(this.id, favicon);
    });
    wv.addEventListener("dom-ready", () => {
      void wv.executeJavaScript(
        'Array.from(document.querySelectorAll("link[rel~=icon]"), (link) => ({href: link.href, media: link.media}))'
      ).then((icons) => {
        if (!isProviderPage()) return;
        for (const { href, media } of icons) {
          const mode = media.match(/prefers-color-scheme:\s*(dark|light)/i)?.[1].toLowerCase();
          this.plugin.loadFavicon(this.id, href, mode ?? "default", mode ? 2 : 1);
        }
      }).catch(() => {});
    });


    // Keep the embedded page in sync with Obsidian's shortcuts whenever it
    // loads or receives focus. An isolated webview cannot use Obsidian's scope.
    const shortcutChannel = "ai-sidebar:" + crypto.randomUUID() + ":";
    const syncShortcuts = () => {
      const hotkeys = this.plugin.providerHotkeys();
      void wv.executeJavaScript(`
        (() => {
          const channel = ${JSON.stringify(shortcutChannel)};
          window.__aiSidebarHotkeyController?.abort();
          const controller = new AbortController();
          window.__aiSidebarHotkeyController = controller;
          const hotkeys = ${JSON.stringify(hotkeys)};
          window.addEventListener("keydown", (event) => {
            if (event.isComposing) return;
            const key = event.key.toLowerCase();
            const digit = /^Digit([0-9])$/.exec(event.code)?.[1];
            const match = hotkeys.find((binding) =>
              (binding.key === key || binding.key === digit) &&
              binding.alt === event.altKey && binding.ctrl === event.ctrlKey &&
              binding.meta === event.metaKey && binding.shift === event.shiftKey
            );
            if (!match) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!event.repeat) console.log(channel + match.id);
          }, { capture: true, signal: controller.signal });
        })();
      `).catch(() => {});
    };
    this.syncShortcuts = syncShortcuts;
    wv.addEventListener("dom-ready", syncShortcuts);
    wv.addEventListener("focus", syncShortcuts);
    wv.addEventListener("console-message", ({ message }) => {
      if (typeof message !== "string" || !message.startsWith(shortcutChannel)) return;
      const id = message.slice(shortcutChannel.length);
      if (this.plugin.providers.has(id)) void this.plugin.toggle(id);
    });

  }
}

module.exports = class AISidebarPlugin extends Plugin {
  async onload() {
    const data = await this.loadData();
    this.sidebarSides = { ...data?.sidebarSides };
    this.pendingSave = Promise.resolve();
    this.pendingToggle = Promise.resolve();

    this.providers = new Map(Object.entries(SERVICES));
    this.disabledProviders = new Set(Array.isArray(data?.disabledProviders) ? data.disabledProviders : []);
    this.favicons = new Map();
    this.iconStyle = ["neutral", "color"].includes(data?.iconStyle) ? data.iconStyle : "auto";
    for (const { id, name, url } of data?.providers ?? []) {
      if (/^custom-[\da-f-]+$/.test(id) && typeof name === "string" && httpsUrl(url)) {
        this.providers.set(id, { name, url });
      }
    }
    for (const [id, provider] of this.providers) this.registerProvider(id, provider);
    this.addSettingTab(new ProviderSettings(this.app, this));
    const { workspace } = this.app;
    this.registerEvent(workspace.on("css-change", () => this.refreshIconStyle()));
    workspace.onLayoutReady(() => {
      for (const id of this.disabledProviders) workspace.detachLeavesOfType(viewType(id));
      const rememberSidebarSides = () => this.rememberSidebarSides();
      this.registerEvent(workspace.on("layout-change", rememberSidebarSides));
      rememberSidebarSides();
      this.refreshIconStyle();
    });
  }


  registerProvider(id, provider) {
    this.registerView(viewType(id), (leaf) => new AIView(leaf, this, id));
    this.addCommand({
      id: "toggle-" + id,
      name: "Toggle " + provider.name + " sidebar",
      checkCallback: (checking) => {
        if (!this.isProviderEnabled(id)) return false;
        if (!checking) void this.toggle(id);
        return true;
      },
    });
    if (provider.favicon) this.loadFavicon(id, provider.favicon, "default", 2);
    if (httpsUrl(provider.url)?.hostname.replace(/^www\./, "") === "perplexity.ai") {
      this.loadFavicon(id, PERPLEXITY_FAVICON, "default", 3);
    }
  }

  isProviderEnabled(id) {
    return this.providers.has(id) && !this.disabledProviders.has(id);
  }

  async setProviderEnabled(id, enabled) {
    if (!this.providers.has(id) || this.isProviderEnabled(id) === enabled) return;

    if (enabled) this.disabledProviders.delete(id);
    else this.disabledProviders.add(id);
    try {
      await this.saveSettings();
    } catch (error) {
      if (enabled) this.disabledProviders.add(id);
      else this.disabledProviders.delete(id);
      throw error;
    }

    await this.pendingToggle;
    const { workspace } = this.app;
    if (!this.isProviderEnabled(id)) workspace.detachLeavesOfType(viewType(id));
    for (const providerId of this.providers.keys()) {
      for (const leaf of workspace.getLeavesOfType(viewType(providerId))) {
        leaf.view.syncShortcuts?.();
      }
    }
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
    const wasDisabled = this.disabledProviders.delete(id);
    this.providers.delete(id);
    delete this.sidebarSides[id];
    try {
      await this.saveSettings();
    } catch (error) {
      this.providers.set(id, provider);
      if (side) this.sidebarSides[id] = side;
      if (wasDisabled) this.disabledProviders.add(id);
      throw error;
    }

    this.removeCommand("toggle-" + id);
    this.app.workspace.detachLeavesOfType(viewType(id));
    const iconName = this.favicons.get(id)?.iconName;
    if (iconName) removeIcon(iconName);
    this.favicons.delete(id);
  }

  saveSettings() {
    const write = this.pendingSave.catch(() => {}).then(() => this.saveData({
      sidebarSides: { ...this.sidebarSides },
      iconStyle: this.iconStyle,
      disabledProviders: [...this.disabledProviders],
      providers: [...this.providers]
        .filter(([id]) => id.startsWith("custom-"))
        .map(([id, { name, url }]) => ({ id, name, url })),
    }));
    this.pendingSave = write;
    return write;
  }


  refreshIconStyle() {
    const icons = document.querySelectorAll(
      '.workspace-tab-header:not(.is-active) .workspace-tab-header-inner-icon svg:not([class*="ai-sidebar-"])'
    );
    const colors = new Set();
    let hasColor = false;
    for (const icon of icons) {
      for (const shape of icon.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse")) {
        const { stroke, fill } = getComputedStyle(shape);
        for (const color of [stroke, fill]) {
          const channels = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/)?.slice(1).map(Number);
          if (!channels) continue;
          colors.add(channels.join(","));
          if (Math.max(...channels) - Math.min(...channels) > 20) hasColor = true;
        }
      }
    }
    const colored = this.iconStyle === "color" ||
      (this.iconStyle === "auto" && hasColor && colors.size > 1);
    document.body.classList.toggle("ai-sidebar-colored-icons", colored);
  }

  loadFavicon(id, address, variant = "default", priority = 0) {
    const url = httpsUrl(address);
    if (!url || !this.providers.has(id)) return;

    let icons = this.favicons.get(id);
    if ((icons?.[variant]?.priority ?? -1) >= priority) return;

    const image = new Image();
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      if (!this.providers.has(id)) return;
      icons = this.favicons.get(id) ?? {};
      if ((icons[variant]?.priority ?? -1) >= priority) return;
      icons[variant] = { url: url.href, priority };
      this.favicons.set(id, icons);

      // Obsidian wraps addIcon markup in a 100×100 viewBox and normally sizes the
      // outer SVG using the theme's native icon dimensions.
      // Obsidian skips re-rendering when the icon name has not changed.
      const previousIcon = icons.iconName;
      icons.iconName = viewType(id) + "-" + crypto.randomUUID();
      const filterId = icons.iconName + "-tint";
      const tintFilter = (id, mask = "") =>
        '<filter id="' + id + '" x="0" y="0" width="100%" height="100%">' + mask +
        '<feFlood flood-color="currentColor"/><feComposite in2="' +
        (mask ? "logo" : "SourceAlpha") + '" operator="in"/></filter>';
      // Perplexity's official SVG has a light mark on a dark backing.
      // Use the mark's luminance as the mask so the backing does not fill in.
      const markFilterId = filterId + "-mark";
      const markMask = '<feColorMatrix in="SourceGraphic" type="luminanceToAlpha"/>' +
        '<feComposite in2="SourceAlpha" operator="in" result="logo"/>';
      const filter = '<defs>' + tintFilter(filterId) + tintFilter(markFilterId, markMask) + '</defs>';
      const markup = filter + ["light", "dark"].map((mode) => {
        const icon = icons[mode] ?? icons.default ?? icons[mode === "dark" ? "light" : "dark"];
        const href = icon.url.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
        return '<image class="ai-sidebar-favicon ai-sidebar-favicon-' + mode +
          '" x="0" y="0" width="100" height="100" href="' + href +
          '" filter="url(#' + (icon.url === PERPLEXITY_FAVICON ? markFilterId : filterId) + ')"/>';
      }).join("");
      addIcon(icons.iconName, markup);
      for (const leaf of this.app.workspace.getLeavesOfType(viewType(id))) leaf.updateHeader();
      if (previousIcon) removeIcon(previousIcon);
    };
    image.src = url.href;
  }

  onunload() {
    document.body.classList.remove("ai-sidebar-colored-icons");
    for (const { iconName } of this.favicons.values()) removeIcon(iconName);
    this.providers.clear();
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


  providerHotkeys() {
    const { hotkeyManager } = this.app;
    return [...this.providers.keys()].filter((id) => this.isProviderEnabled(id)).flatMap((id) => {
      const command = this.manifest.id + ":toggle-" + id;
      const bindings = hotkeyManager.getHotkeys(command) ?? hotkeyManager.getDefaultHotkeys(command) ?? [];
      return bindings.map(({ key, modifiers }) => ({
        id,
        key: key.toLowerCase(),
        alt: modifiers.includes("Alt"),
        ctrl: modifiers.includes("Ctrl") || (!Platform.isMacOS && modifiers.includes("Mod")),
        meta: modifiers.includes("Meta") || (Platform.isMacOS && modifiers.includes("Mod")),
        shift: modifiers.includes("Shift"),
      }));
    });
  }

  toggle(id, openOnly = false) {
    // A second press can arrive while Obsidian is still creating the leaf.
    // Apply toggles in order so it closes the first leaf instead of opening another.
    this.pendingToggle = this.pendingToggle.then(() => this.togglePanel(id, openOnly))
      .catch((error) => console.error("AI Sidebar could not toggle the panel", error));
    return this.pendingToggle;
  }

  async togglePanel(id, openOnly) {
    if (!this.isProviderEnabled(id)) return;
    const { workspace } = this.app;
    const type = viewType(id);
    let leaf = workspace.getLeavesOfType(type)[0];
    const side = leaf ? this.sidebarSide(leaf) : (this.sidebarSides[id] ?? "left");
    const sidebar = side && (side === "left" ? workspace.leftSplit : workspace.rightSplit);

    if (leaf && sidebar && !sidebar.collapsed && leaf.view.containerEl.isShown()) {
      if (openOnly) return;
      if (leaf.view.webview === leaf.view.containerEl.ownerDocument.activeElement) {
        leaf.view.webview.blur();
      }
      sidebar.collapse();
      return;
    }

    // Obsidian saves each sidebar's size with the workspace layout.
    if (sidebar && !(Number.isFinite(sidebar.size) && sidebar.size > 0)) {
      sidebar.setSize(DEFAULT_SIDEBAR_WIDTH);
      workspace.requestSaveLayout();
    }

    const isNewPanel = !leaf;
    if (isNewPanel) {
      leaf = side === "right" ? workspace.getRightLeaf(false) : workspace.getLeftLeaf(false);
      if (!leaf) return;
      await leaf.setViewState({ type });
    }

    await workspace.revealLeaf(leaf);
    this.rememberSidebarSides();
    if (isNewPanel && id.startsWith("custom-")) {
      new Notice(this.providers.get(id).name + " opened in the " + side + " sidebar. Click inside the panel to use it.");
    }
  }
};
