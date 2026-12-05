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
    const data = await this.loadData();
    this.sidebarSides = { ...data?.sidebarSides };
    this.pendingSave = Promise.resolve();

    for (const id of Object.keys(SERVICES)) {
      this.registerView(viewType(id), (leaf) => new AIView(leaf, this, id));
      this.addCommand({
        id: `toggle-${id}`,
        name: `Toggle ${SERVICES[id].name} sidebar`,
        callback: () => this.toggle(id),
      });
    }
    const { workspace } = this.app;
    workspace.onLayoutReady(() => {
      const rememberSidebarSides = () => this.rememberSidebarSides();
      this.registerEvent(workspace.on("layout-change", rememberSidebarSides));
      rememberSidebarSides();
    });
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
    for (const id of Object.keys(SERVICES)) {
      const side = this.sidebarSide(workspace.getLeavesOfType(viewType(id))[0]);
      if (side && this.sidebarSides[id] !== side) {
        this.sidebarSides[id] = side;
        changed = true;
      }
    }

    if (changed) {
      this.pendingSave = this.pendingSave
        .then(() => this.saveData({ sidebarSides: { ...this.sidebarSides } }))
        .catch((error) => console.error("AI Sidebar could not save panel placement", error));
    }
  }

  async toggle(id) {
    const { workspace } = this.app;
    const type = viewType(id);
    let leaf = workspace.getLeavesOfType(type)[0];
    const side = this.sidebarSide(leaf);
    const sidebar = side === "left" ? workspace.leftSplit : workspace.rightSplit;

    if (side && !sidebar.collapsed && leaf.view.containerEl.isShown()) {
      sidebar.collapse();
      return;
    }

    if (!leaf) {
      leaf = this.sidebarSides[id] === "right"
        ? workspace.getRightLeaf(false)
        : workspace.getLeftLeaf(false);
      if (!leaf) return;
      await leaf.setViewState({ type, active: true });
    }

    await workspace.revealLeaf(leaf);
    this.rememberSidebarSides();
    setTimeout(() => leaf.view.webview?.focus(), 50);
  }
};
