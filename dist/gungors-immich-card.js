// gungors-immich-card — browse the photos and videos of an Immich rule one by one (previous /
// next, image or video) with the rule's action buttons below. One card for every rule: the rule
// tabs, their lists and buttons come from gungors (websocket `gungors/immich_rules`, defined in
// ha-integrations `immich_ui.py`), the media through gungors' proxy (`/api/gungors/immich/<id>/...`,
// fetched with a signed path), so no Immich key reaches the browser.
// Two pages, one card: `page: rules` (default) shows a tile per rule (icon, name, how many photos wait, description) that opens the
// rule's own page; `page: rule` (a subview) browses the rule named by the URL's `?rule=<id>`.
// In this version the buttons write nothing: a press only shows what it will do.
// YAML: `type: custom:gungors-immich-card`, `page: rules | rule`, `rule_path: /<dashboard>/<rule view>`
// (rules page: where a tile goes; the rule id is appended as `?rule=`).
const VERSION = "0.4.0";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const CSS = `
:host{display:block}
ha-card{padding:12px;color:var(--primary-text-color)}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.tile{background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:12px;padding:14px;display:flex;align-items:center;gap:14px;cursor:pointer;font:inherit;color:var(--primary-text-color);text-align:left}
.tile:hover{background:var(--secondary-background-color)}
.tile .ico{width:36px;height:36px;border-radius:50%;background:var(--divider-color,rgba(127,127,127,.2));color:var(--state-inactive-color,var(--secondary-text-color));display:flex;align-items:center;justify-content:center;flex:none}
.tile .tx{display:flex;flex-direction:column;min-width:0}
.tile .nm{font-weight:500}
.tile .ds{font-size:.8rem;color:var(--secondary-text-color)}
.pick{display:flex;gap:8px;align-items:center;margin-bottom:8px}
select{flex:1;min-width:0;padding:8px 10px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;min-height:40px}
.stage{position:relative;background:#000;border-radius:8px;overflow:hidden;display:flex;align-items:center;justify-content:center;height:min(62vh,640px);min-height:240px}
.stage img,.stage video{max-width:100%;max-height:100%;object-fit:contain}
.msg{color:var(--secondary-text-color);padding:24px;text-align:center}
.stage .msg{color:#bbb}
.nav{display:flex;align-items:center;gap:8px;margin:8px 0}
.nav .mid{flex:1;text-align:center;font-size:.875rem;color:var(--secondary-text-color);min-width:0}
.nav .mid a{color:var(--primary-color);text-decoration:none}
.icon-btn{background:var(--secondary-background-color);border:0;width:48px;height:48px;border-radius:50%;color:var(--primary-text-color);cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none}
.icon-btn:disabled{opacity:.4;cursor:default}
.actions{display:flex;flex-wrap:wrap;gap:8px}
.btn{flex:1 1 120px;padding:10px 14px;border-radius:8px;border:1px solid var(--divider-color);background:none;color:var(--primary-text-color);font:inherit;cursor:pointer;min-height:44px;display:flex;align-items:center;justify-content:center;gap:6px}
.btn.primary{background:var(--primary-color);border-color:var(--primary-color);color:var(--text-primary-color,#fff)}
.btn.success{background:var(--success-color,#43a047);border-color:var(--success-color,#43a047);color:#fff}
.btn.danger{background:var(--error-color);border-color:var(--error-color);color:#fff}
.btn:disabled{opacity:.45;cursor:default}
.todo{margin-top:8px;padding:8px 10px;border-radius:6px;background:var(--secondary-background-color);font-size:.875rem;color:var(--secondary-text-color)}
.err{padding:8px 10px;margin:8px 0;border-radius:6px;border:1px solid var(--error-color);color:var(--error-color);font-size:.875rem}
button:focus-visible,select:focus-visible{outline:2px solid var(--primary-color);outline-offset:1px}
`;

class GungorsImmichCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._rules = null;
    this._counts = {};     // rule id -> photos it lists
    this._rule = null;     // rule id
    this._list = null;     // list id
    this._items = [];      // asset ids
    this._idx = 0;
    this._info = null;     // {type, date, name, link} of the current item
    this._src = null;      // signed media URL of the current item
    this._error = null;
    this._todo = null;
    this._loading = false;
    this._token = 0;       // drops answers of an earlier selection
  }

  setConfig(config) { this._config = config || {}; }
  getCardSize() { return 8; }
  static getStubConfig() { return {}; }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) { this._loadRules(); }
  }

  get _page() { return this._config?.page === "rule" ? "rule" : "rules"; }

  get _ruleObj() { return this._rules?.find((r) => r.id === this._rule); }

  async _loadRules() {
    try {
      this._rules = (await this._hass.callWS({ type: "gungors/immich_rules" })).rules;
      this._error = null;
      if (this._page === "rules") this._loadCounts();
      if (this._page === "rule") {
        const id = new URLSearchParams(location.search).get("rule");
        if (this._rules.some((r) => r.id === id)) await this._selectRule(id);
        else this._error = "Kural bulunamadı: " + (id || "?");
      }
    } catch (e) {
      this._error = e?.message || String(e);
    }
    this._render();
  }

  // one at a time: each count walks the rule's photos in Immich
  async _loadCounts() {
    for (const r of this._rules) {
      try { this._counts[r.id] = (await this._hass.callWS({ type: "gungors/immich_count", rule: r.id })).count; }
      catch (e) { this._counts[r.id] = null; }
      this._render();
    }
  }

  async _selectRule(id) {
    this._rule = id;
    this._todo = null;
    const lists = this._ruleObj?.lists || [];
    this._list = lists[0]?.id ?? null;
    await this._loadItems();
  }

  async _loadItems() {
    const token = ++this._token;
    this._items = []; this._idx = 0; this._info = null; this._src = null;
    if (this._list == null) { this._render(); return; }
    this._loading = true; this._render();
    try {
      const items = (await this._hass.callWS({ type: "gungors/immich_items", rule: this._rule, list: this._list })).items;
      if (token !== this._token) return;
      this._items = items; this._error = null;
    } catch (e) {
      if (token !== this._token) return;
      this._error = e?.message || String(e);
    }
    this._loading = false;
    await this._show(0);
  }

  async _show(idx) {
    const token = ++this._token;
    this._idx = idx; this._info = null; this._src = null; this._todo = null;
    const id = this._items[idx];
    this._render();
    if (!id) return;
    try {
      const info = await this._hass.callWS({ type: "gungors/immich_asset", id });
      const path = `/api/gungors/immich/${id}/${info.type === "video" ? "video" : "thumbnail"}`;
      const signed = await this._hass.callWS({ type: "auth/sign_path", path, expires: 3600 });
      if (token !== this._token) return;
      this._info = info; this._src = signed.path; this._error = null;
    } catch (e) {
      if (token !== this._token) return;
      this._error = e?.message || String(e);
    }
    this._render();
  }

  _stageHtml() {
    if (this._loading) return `<div class="msg">Yükleniyor…</div>`;
    if (this._list == null) return `<div class="msg">Bu kural için liste yok.</div>`;
    if (!this._items.length) return `<div class="msg">Bu listede fotoğraf yok.</div>`;
    if (!this._src) return `<div class="msg">${this._error ? "Gösterilemedi." : "Yükleniyor…"}</div>`;
    if (this._info?.type === "video") return `<video src="${esc(this._src)}" controls playsinline preload="metadata"></video>`;
    return `<img src="${esc(this._src)}" alt="">`;
  }

  _open(id) {
    const path = `${this._config.rule_path || "/gungors-dashboard/foto-kural"}?rule=${encodeURIComponent(id)}`;
    history.pushState(null, "", path);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  _renderRules() {
    const tiles = (this._rules || []).map((r) => `<button class="tile" data-open="${esc(r.id)}">
      <span class="ico"><ha-icon icon="${esc(r.icon)}"></ha-icon></span>
      <span class="tx"><span class="nm">${esc(r.name)}${this._counts[r.id] != null ? ` (${this._counts[r.id]})` : ""}</span>${r.description ? `<span class="ds">${esc(r.description)}</span>` : ""}</span></button>`).join("");
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card>
      ${this._error ? `<div class="err">${esc(this._error)}</div>` : ""}
      <div class="tiles">${tiles || `<div class="msg">${this._rules ? "Kural yok." : "Yükleniyor…"}</div>`}</div></ha-card>`;
    this.shadowRoot.querySelectorAll("[data-open]").forEach((el) => el.addEventListener("click", () => this._open(el.dataset.open)));
  }

  _render() {
    const h = this._hass;
    if (!h) return;
    if (this._page === "rules") { this._renderRules(); return; }
    const rule = this._ruleObj;
    const lists = rule?.lists || [];
    const n = this._items.length;
    const date = this._info?.date ? new Date(this._info.date).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" }) : "";
    const opts = lists.map((l) => `<option value="${esc(l.id)}" ${l.id === this._list ? "selected" : ""}>${esc(l.name)}</option>`).join("");
    const actions = (rule?.actions || []).map((a) => `<button class="btn ${esc(a.style)}" data-act="${esc(a.id)}" ${this._src ? "" : "disabled"}><ha-icon icon="${esc(a.icon)}"></ha-icon>${esc(a.name)}</button>`).join("");
    const todo = this._todo ? `<div class="todo">Yapılacak: <b>${esc(this._todo)}</b>. Bu sürümde düğmeler hiçbir şey yazmıyor.</div>` : "";
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card>
      ${lists.length > 1 ? `<div class="pick"><select data-list>${opts}</select></div>` : ""}
      ${this._error ? `<div class="err">${esc(this._error)}</div>` : ""}
      <div class="stage">${this._stageHtml()}</div>
      <div class="nav">
        <button class="icon-btn" data-nav="-1" aria-label="Önceki" ${this._idx > 0 ? "" : "disabled"}><ha-icon icon="mdi:chevron-left"></ha-icon></button>
        <div class="mid">${n ? `${this._idx + 1} / ${n}` : ""}${date ? ` · ${esc(date)}` : ""}${this._info?.link ? ` · <a href="${esc(this._info.link)}" target="_blank" rel="noopener">Immich'te aç</a>` : ""}</div>
        <button class="icon-btn" data-nav="1" aria-label="Sonraki" ${this._idx < n - 1 ? "" : "disabled"}><ha-icon icon="mdi:chevron-right"></ha-icon></button>
      </div>
      <div class="actions">${actions}</div>${todo}
    </ha-card>`;
    const root = this.shadowRoot;
    root.querySelector("[data-list]")?.addEventListener("change", (e) => { this._list = e.target.value; this._loadItems(); });
    root.querySelectorAll("[data-nav]").forEach((el) => el.addEventListener("click", () => this._show(this._idx + Number(el.dataset.nav))));
    root.querySelectorAll("[data-act]").forEach((el) => el.addEventListener("click", () => {
      this._todo = (rule.actions.find((a) => a.id === el.dataset.act) || {}).name; this._render();
    }));
  }
}

customElements.define("gungors-immich-card", GungorsImmichCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "gungors-immich-card", name: "Gungors Immich Card", description: "Immich kurallarının kutucukları ve fotoğraf ve videolarını tek tek gezer; kurala göre değişen düğmeler" });
console.info(`%c gungors-immich-card ${VERSION} `, "background:#03a9f4;color:#fff");
