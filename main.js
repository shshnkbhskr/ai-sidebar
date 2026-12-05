const { Plugin, ItemView } = require("obsidian");

// Edit these. `code` is the physical key (KeyboardEvent.code) used to dismiss
// the pane while focus is INSIDE the web page. Set the same combo (Alt + key)
// in Settings > Hotkeys for when focus is in your notes.
const SERVICES = {
  claude:  { name: "Claude",  url: "https://claude.ai/new",  code: "Digit3" },
  chatgpt: { name: "ChatGPT", url: "https://chatgpt.com/",   code: "Digit4" },
};

const TOGGLE_MSG = "__AI_SIDEBAR_TOGGLE__";
const viewType = (id) => `ai-sidebar-${id}`;

class AIView extends ItemView {
  constructor(leaf, plugin, id) {
    super(leaf);
    this.plugin = plugin;
    this.id = id;
    this.service = SERVICES[id];
  }

  getViewType() { return viewType(this.id); }
  getDisplayText() { return this.service.name; }
  getIcon() { return "message-square"; }

  async onOpen() {
    const el = this.contentEl;
    el.empty();
    el.style.padding = "0";
    el.style.overflow = "hidden";

    const wv = el.createEl("webview", {
      attr: {
        src: this.service.url,
        partition: "persist:ai-sidebar", // keeps you logged in between sessions
        allowpopups: "true",
      },
    });
    wv.style.width = "100%";
    wv.style.height = "100%";
    this.webview = wv;

    // A webview is a separate process, so Obsidian never sees keys pressed
    // inside it. Listen in the page and report back through the console.
    wv.addEventListener("dom-ready", () => {
      wv.executeJavaScript(`
        window.addEventListener("keydown", (e) => {
          if (e.altKey && e.code === ${JSON.stringify(this.service.code)}) {
            e.preventDefault();
            console.log(${JSON.stringify(TOGGLE_MSG)});
          }
        }, true);
      `);
    });
    wv.addEventListener("console-message", (e) => {
      if (e.message === TOGGLE_MSG) this.plugin.toggle(this.id);
    });
  }
}

module.exports = class AISidebarPlugin extends Plugin {
  async onload() {
    for (const id of Object.keys(SERVICES)) {
      this.registerView(viewType(id), (leaf) => new AIView(leaf, this, id));
      this.addCommand({
        id: `toggle-${id}`,
        name: `Toggle ${SERVICES[id].name} sidebar`,
        callback: () => this.toggle(id),
      });
    }
  }

  async toggle(id) {
    const { workspace } = this.app;
    const right = workspace.rightSplit;
    const type = viewType(id);
    let leaf = workspace.getLeavesOfType(type)[0];

    // Already visible: dismiss.
    if (leaf && !right.collapsed && leaf.view.containerEl.isShown()) {
      right.collapse();
      return;
    }

    // Otherwise open (creating the leaf the first time) and focus it.
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      await leaf.setViewState({ type, active: true });
    }
    await workspace.revealLeaf(leaf);
    setTimeout(() => leaf.view.webview?.focus(), 50);
  }
};
