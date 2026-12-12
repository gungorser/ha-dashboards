// gungors-immich-card — browse the photos and videos of an Immich rule one by one (previous /
// next, image or video) with the rule's action buttons below. One card for every rule: the rule
// tabs, their lists and buttons come from gungors (websocket `gungors/immich_rules`, defined in
// ha-integrations `immich_ui.py`), the media through gungors' proxy (`/api/gungors/immich/<id>/...`,
// fetched with a signed path), so no Immich key reaches the browser.
// In this version the buttons write nothing: a press only shows what it will do.
// YAML: `type: custom:gungors-immich-card` (no options).
const VERSION = "0.1.0";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const CSS = `
:host{display:block}
ha-card{padding:12px;color:var(--primary-text-color)}
.tabs{display:flex;gap:2px;border-bottom:1px solid var(--divider-color);margin-bottom:8px}
.tab{background:none;border:0;border-bottom:2px solid transparent;padding:8px 14px;color:var(--secondary-text-color);font:inherit;cursor:pointer;display:flex;align-items:center;gap:6px}
.tab.on{color:var(--primary-color);border-bottom-color:var(--primary-color);font-weight:500}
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
.btn.danger{border-color:var(--error-color);color:var(--error-color)}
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

  get _ruleObj() { return this._rules?.find((r) => r.id === this._rule); }

  async _loadRules() {
    try {
      this._rules = (await this._hass.callWS({ type: "gungors/immich_rules" })).rules;
      this._error = null;
      if (this._rules.length) await this._selectRule(this._rules[0].id);
    } catch (e) {
      this._error = e?.message || String(e);
    }
    this._render();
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

  _render() {
    const h = this._hass;
    if (!h) return;
    const rules = this._rules || [];
    const rule = this._ruleObj;
    const lists = rule?.lists || [];
    const n = this._items.length;
    const date = this._info?.date ? new Date(this._info.date).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" }) : "";
    const tabs = rules.map((r) => `<button class="tab ${r.id === this._rule ? "on" : ""}" data-rule="${esc(r.id)}"><ha-icon icon="${esc(r.icon)}"></ha-icon>${esc(r.name)}</button>`).join("");
    const opts = lists.map((l) => `<option value="${esc(l.id)}" ${l.id === this._list ? "selected" : ""}>${esc(l.name)}</option>`).join("");
    const actions = (rule?.actions || []).map((a) => `<button class="btn ${esc(a.style)}" data-act="${esc(a.id)}" ${this._src ? "" : "disabled"}><ha-icon icon="${esc(a.icon)}"></ha-icon>${esc(a.name)}</button>`).join("");
    const todo = this._todo ? `<div class="todo">Yapılacak: <b>${esc(this._todo)}</b>. Bu sürümde düğmeler hiçbir şey yazmıyor.</div>` : "";
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card>
      <div class="tabs">${tabs}</div>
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
    root.querySelectorAll("[data-rule]").forEach((el) => el.addEventListener("click", () => this._selectRule(el.dataset.rule)));
    root.querySelector("[data-list]")?.addEventListener("change", (e) => { this._list = e.target.value; this._loadItems(); });
    root.querySelectorAll("[data-nav]").forEach((el) => el.addEventListener("click", () => this._show(this._idx + Number(el.dataset.nav))));
    root.querySelectorAll("[data-act]").forEach((el) => el.addEventListener("click", () => {
      this._todo = (rule.actions.find((a) => a.id === el.dataset.act) || {}).name; this._render();
    }));
  }
}

customElements.define("gungors-immich-card", GungorsImmichCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "gungors-immich-card", name: "Gungors Immich Card", description: "Immich kurallarının fotoğraf ve videolarını tek tek gezer; kurala göre değişen düğmeler" });
console.info(`%c gungors-immich-card ${VERSION} `, "background:#03a9f4;color:#fff");
