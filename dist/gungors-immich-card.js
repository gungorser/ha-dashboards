// gungors-immich-card — browse the photos and videos of an Immich rule one by one: a title with the
// progress "(24/155)", the shown photo or video (previous / next), the rule's explanation and its
// buttons. The rules (title, explanation, buttons with their actions, which photos) are YAML in ha-configs
// `gungors/immich_rules.yaml`; gungors (ha-integrations `immich_ui.py`, websocket `gungors/immich_*`)
// serves them and applies a button's action, and serves the media through a proxy
// (`/api/gungors/immich/<id>/...`, fetched with a signed path): no Immich key reaches the browser.
// Two pages, one card: `page: rules` (default) shows a tile per rule (icon, name with how many photos
// wait, description) that opens the rule's own page; `page: rule` (a subview) shows the rule named by
// the URL's `?rule=<id>`.
// YAML: `type: custom:gungors-immich-card`, `page: rules | rule`, `rule_path: /<dashboard>/<rule view>`
// (rules page: where a tile goes; the rule id is appended as `?rule=`).
// A rule with `commit` (the face rule) is a session: a name chip writes or removes the person's tag at
// once, arrow keys / buttons walk the photos, Save commits the photos looked at (gungors adds the
// `committed` tag, which takes them off the list for good), Cancel forgets the session position.
// The place where the session stopped is shown again on the next visit.
const VERSION = "1.11.1";
// Video (and so the controls: play, seek, volume, speed, fullscreen) is Plyr (MIT, vendored in plyr/, loaded on the first video);
// the sprite is referenced by URL because an inline sprite is not visible inside a shadow root.
const PLYR = new URL("./plyr/", import.meta.url);
const PLYR_QUERY = new URL(import.meta.url).search;
let plyrLoad = null;
const loadPlyr = () => (plyrLoad ||= Promise.all([
  import(new URL("plyr.min.mjs" + PLYR_QUERY, PLYR).href),
  fetch(new URL("plyr.css" + PLYR_QUERY, PLYR)).then((r) => r.text()),
]).then(([m, css]) => ({ Plyr: m.default, css })));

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
.rulecard{display:flex;flex-direction:column;box-sizing:border-box;height:calc(100dvh - 120px);min-height:420px;overflow:hidden}
.rulecard>*{flex:none}
.rulecard>.stage{flex:1 1 0;min-height:0;height:auto}
.stage{position:relative;background:#000;border-radius:8px;overflow:hidden;display:flex;align-items:center;justify-content:center;height:min(62vh,640px);min-height:120px}
.stage img,.stage video{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain}
.msg{color:var(--secondary-text-color);padding:24px;text-align:center}
.stage .msg{color:#bbb}
.stage .owner{position:absolute;top:8px;left:8px;z-index:2;background:rgba(0,0,0,.55);color:#fff;font-size:12px;padding:2px 8px;border-radius:10px}
.nav{display:flex;align-items:center;gap:8px;margin:8px 0}
.nav .mid{flex:1;text-align:center;font-size:.875rem;color:var(--secondary-text-color);min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:1.4em}
.nav .mid a{color:var(--primary-color);text-decoration:none}
.icon-btn{background:var(--secondary-background-color);border:0;width:48px;height:48px;border-radius:50%;color:var(--primary-text-color);cursor:pointer;display:flex;align-items:center;justify-content:center;flex:none}
.icon-btn:disabled{opacity:.4;cursor:default}
.actions{display:flex;flex-wrap:nowrap;align-items:center;gap:8px}
.actions .btn{flex:1 1 0;min-width:0}
.btn{flex:1 1 120px;padding:10px 14px;border-radius:8px;border:1px solid var(--divider-color);background:none;color:var(--primary-text-color);font:inherit;cursor:pointer;min-height:44px;display:flex;align-items:center;justify-content:center;gap:6px}
.btn.primary{background:var(--primary-color);border-color:var(--primary-color);color:var(--text-primary-color,#fff)}
.btn.success{background:var(--success-color,#43a047);border-color:var(--success-color,#43a047);color:#fff}
.btn.danger{background:var(--error-color);border-color:var(--error-color);color:#fff}
.btn:disabled{opacity:.45;cursor:default}
.title{font-size:1.15rem;font-weight:500;margin:0 0 8px}
.expl{margin:8px 0;padding:8px 10px;border-radius:6px;background:var(--secondary-background-color);font-size:.9rem;color:var(--primary-text-color)}
.stage .plyr{position:absolute;top:0;left:0;right:0;bottom:0;width:100%;height:100%}
.stage .plyr video{max-height:100%}
.err{padding:8px 10px;margin:8px 0;border-radius:6px;border:1px solid var(--error-color);color:var(--error-color);font-size:.875rem}
.strip{display:flex;gap:4px;margin:8px 0;overflow-x:auto}
.strip button{flex:1 0 56px;min-width:56px;padding:0;border:2px solid transparent;border-radius:6px;background:#000;cursor:pointer;overflow:hidden;line-height:0}
.strip button.on{border-color:var(--primary-color)}
.strip img{width:100%;height:64px;object-fit:cover}
.titlerow{display:flex;align-items:center;justify-content:space-between;gap:8px}
.titlerow .title{margin:0}
.trash{background:none;border:0;color:var(--error-color);cursor:pointer;width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none}
.trash:disabled{opacity:.4;cursor:default}
.people{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0}
.people .trash{margin-left:auto}
.savebar{display:flex;gap:8px;margin-top:8px}
.savebar .btn{flex:1 1 0}
.note{font-size:.85rem;color:var(--secondary-text-color);margin:4px 0}
.chip{padding:8px 14px;border-radius:18px;border:1px solid var(--divider-color);background:none;color:var(--primary-text-color);font:inherit;cursor:pointer;min-height:40px}
.chip.on{background:var(--primary-color);border-color:var(--primary-color);color:var(--text-primary-color,#fff)}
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
    this._busy = false;
    this._player = null;
    this._plyr = null;
    this._loading = false;
    this._token = 0;       // drops answers of an earlier selection
  }

  connectedCallback() {
    this._keys ||= (e) => this._onKey(e);
    window.addEventListener("keydown", this._keys);
  }
  disconnectedCallback() { window.removeEventListener("keydown", this._keys); }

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
      if (this._page === "rule") {   // the menu shows no counts: only the opened page counts its photos
        const id = new URLSearchParams(location.search).get("rule");
        if (this._rules.some((r) => r.id === id)) { await this._selectRule(id); this._loadCounts(id); }
        else this._error = "Kural bulunamadı: " + (id || "?");
      }
    } catch (e) {
      this._error = e?.message || String(e);
    }
    this._render();
  }

  // one at a time: each count walks the rule's photos in Immich
  async _loadCounts(only) {
    for (const r of this._rules.filter((x) => !only || x.id === only)) {
      try {
        const c = await this._hass.callWS({ type: "gungors/immich_count", rule: r.id });
        const was = this._computing?.[r.id];
        (this._computing ||= {})[r.id] = !!c.computing;   // the queue of this rule is not computed yet (after a restart)
        if (was && !c.computing && this._rule === r.id) this._selectRule(r.id);   // the list is ready now
        this._counts[r.id] = c.computing ? null : c.count; (this._totals ||= {})[r.id] = c.total;
        if (c.computing) setTimeout(() => this._loadCounts(r.id), 5000);
      } catch (e) { this._counts[r.id] = null; }
      this._render();
    }
  }

  async _selectRule(id) {
    this._rule = id;
    // the page opens with "Yükleniyor…" while gungors makes the face queue again (at most ~10 s)
    this._loading = true; this._items = []; this._render();
    try { await this._hass.callWS({ type: "gungors/immich_refresh" }); } catch (e) { /* the queue it has */ }
        const lists = this._ruleObj?.lists || [];
    this._list = lists[0]?.id ?? null;
    await this._loadItems();
  }

  async _loadItems() {
    const token = ++this._token;
    let start = 0;
    this._items = []; this._idx = 0; this._done = 0; this._info = null; this._src = null;
    if (this._list == null) { this._render(); return; }
    this._loading = true; this._render();
    try {
      const res = await this._hass.callWS({ type: "gungors/immich_items", rule: this._rule, list: this._list });
      if (token !== this._token) return;
      this._items = res.items; this._error = null;
      start = Math.max(0, res.items.indexOf(res.position));   // an unfinished session: where it stopped
    } catch (e) {
      if (token !== this._token) return;
      this._error = e?.message || String(e);
    }
    this._loading = false;
    this._loadCounts(this._rule);   // the tile's number is the list's real size (and "computing" shows when it is not ready)
    await this._show(start);
  }

  async _show(idx) {
    const token = ++this._token;
    const keep = !!this._src && !!this._items[idx];   // the shown photo stays until the next one is ready (no blank flash)
    this._idx = idx; this._picked = new Set();
    const id = this._items[idx];
    this._switching = true;
    if (keep) { this._patchControls(); } else {
      this._info = null; this._src = null; this._poster = null; this._strip = null;
      this._render();
    }
    if (!id) { this._switching = false; this._render(); return; }
    try {
      const info = await this._hass.callWS({ type: "gungors/immich_asset", asset: id, ...(this._ruleObj?.commit ? { rule: this._rule } : {}) });
      const path = `/api/gungors/immich/${id}/${info.type === "video" ? "video" : "thumbnail"}`;
      const signed = await this._hass.callWS({ type: "auth/sign_path", path, expires: 3600 });
      let poster = null;
      if (info.type === "video") {
        poster = (await this._hass.callWS({ type: "auth/sign_path", path: `/api/gungors/immich/${id}/thumbnail`, expires: 3600 })).path;
      }
      if (token !== this._token) return;
      this._info = info; this._src = signed.path; this._poster = poster; this._strip = null; this._error = null;
      if (this._ruleObj?.commit) {
        this._picked = new Set(info.people || []);   // the names already on the photo
        this._hass.callWS({ type: "gungors/immich_visit", rule: this._rule, asset: id }).catch(() => {});   // the session stands here now
      }
      if (info.type === "video" && this._ruleObj?.scrubber === "strip") this._loadStrip(id, token);
    } catch (e) {
      if (token !== this._token) return;
      this._error = e?.message || String(e);
      this._info = null; this._src = null;
    }
    this._switching = false;
    this._render();
  }

  // person chips and button states only (a full render would rebuild the photo and make the page jump)
  _patchControls() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-person]").forEach((el) => el.classList.toggle("on", !!this._picked?.has(el.dataset.person)));
    const rule = this._ruleObj;
    const ready = this._src && !this._busy && !this._switching;
    (rule?.buttons || []).forEach((a) => {
      const el = [...root.querySelectorAll("[data-act]")].find((b) => b.dataset.act === a.id);
      if (el) el.disabled = !(ready && a.ready && !(a.needs_people && !this._picked?.size));
    });
    const del = root.querySelector('[data-act="_delete"]');
    if (del) del.disabled = !ready;
  }

  // the frame strip of a video (made by gungors on first use): [{t, src}]
  async _loadStrip(id, token) {
    try {
      const { times } = await this._hass.callWS({ type: "gungors/immich_strip", asset: id });
      const frames = await Promise.all(times.map(async (t, i) => ({
        t, src: (await this._hass.callWS({ type: "auth/sign_path", path: `/api/gungors/immich/${id}/frame${i}`, expires: 3600 })).path,
      })));
      if (token !== this._token) return;
      this._strip = frames;
    } catch (e) {
      if (token !== this._token) return;
      this._strip = [];   // no strip: the player's own bar stays
    }
    this._render();
  }

  _stripOn() { return this._ruleObj?.scrubber === "strip" && this._info?.type === "video"; }

  // a name chip: the tag is written (or taken off this photo) at once; the chip follows the answer
  async _togglePerson(p) {
    this._picked ||= new Set();
    if (!this._ruleObj?.commit) { this._picked.has(p) ? this._picked.delete(p) : this._picked.add(p); this._patchControls(); return; }
    const asset = this._items[this._idx];
    if (!asset || this._busy || this._switching) return;
    const on = !this._picked.has(p);
    this._busy = true; this._error = null;
    try {
      await this._hass.callWS({ type: "gungors/immich_person", rule: this._rule, asset, person: p, on });
      on ? this._picked.add(p) : this._picked.delete(p);
    } catch (e) { this._error = e?.message || String(e); }
    this._busy = false;
    this._patchControls();
  }

  async _save() {
    if (this._busy) return;
    this._busy = true; this._error = null; this._notice = null; this._render();
    try {
      const r = await this._hass.callWS({ type: "gungors/immich_commit", rule: this._rule });
      this._notice = r.failed ? `${r.written} / ${r.total} fotoğraf kaydedildi, ${r.failed} tanesi yazılamadı (oturumda kaldı).` : `${r.written} fotoğraf kaydedildi.`;
      this._busy = false;
      await this._loadItems();
    } catch (e) {
      this._busy = false;
      this._error = e?.message || String(e);
      this._render();
    }
  }

  async _cancel() {
    if (this._busy) return;
    this._busy = true; this._error = null; this._notice = null; this._render();
    try {
      await this._hass.callWS({ type: "gungors/immich_cancel", rule: this._rule });
      this._notice = "Oturum bırakıldı; isimler etiketlerde duruyor, fotoğraflar tekrar sorulur.";
      this._busy = false;
      await this._loadItems();
    } catch (e) {
      this._busy = false;
      this._error = e?.message || String(e);
      this._render();
    }
  }

  _onKey(e) {
    if (this._page !== "rule" || !this._ruleObj?.commit || !this.isConnected) return;
    if (e.target?.matches?.("input,textarea,select") || e.ctrlKey || e.metaKey || e.altKey) return;
    const to = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!to || this._busy) return;
    const next = this._idx + to;
    if (next < 0 || next >= this._items.length) return;
    e.preventDefault();
    this._show(next);
  }

  async _press(id) {
    const button = id === "_delete"
      ? (this._ruleObj?.delete ? { id, confirm: this._ruleObj.delete.confirm } : null)
      : this._ruleObj?.buttons.find((b) => b.id === id);
    const asset = this._items[this._idx];
    if (!button || !asset || this._busy || this._switching) return;
    if (button.confirm && !window.confirm(button.confirm)) return;
    this._busy = true; this._error = null; this._patchControls();
    try {
      await this._hass.callWS({ type: "gungors/immich_action", rule: this._rule, button: id, asset, ...(this._ruleObj?.people?.length ? { people: [...(this._picked || [])] } : {}) });
      this._done = (this._done || 0) + 1;   // the position counts the photos done in this visit: 2/675 after the first
      this._items.splice(this._idx, 1);   // done with it: the list shrinks, the next photo takes its place
      if (this._idx >= this._items.length) this._idx = Math.max(0, this._items.length - 1);
      this._counts[this._rule] = (this._counts[this._rule] ?? 1) - 1;
      this._busy = false;
      await this._show(this._idx);
    } catch (e) {
      this._busy = false;
      this._error = e?.message || String(e);
      this._render();
    }
  }

  // the strip frame the playback is in is outlined
  _markFrame() {
    if (!this._strip?.length || !this._plyr) return;
    const now = this._plyr.currentTime || 0;
    let on = 0;
    this._strip.forEach((f, i) => { if (f.t <= now + 0.25) on = i; });
    this.shadowRoot.querySelectorAll("[data-frame]").forEach((el) => el.classList.toggle("on", Number(el.dataset.frame) === on));
  }

  // the Plyr player of the shown video (the shadow DOM is rebuilt on every render)
  async _mountVideo() {
    this._plyr?.destroy?.(); this._plyr = null;
    const video = this.shadowRoot.querySelector("video");
    if (!video) return;
    const token = this._token;
    try {
      const { Plyr, css } = await loadPlyr();
      if (token !== this._token || !video.isConnected) return;
      if (!this.shadowRoot.querySelector("style[data-plyr]")) {
        const st = document.createElement("style"); st.dataset.plyr = "1"; st.textContent = css; this.shadowRoot.prepend(st);
      }
      this._plyr = new Plyr(video, { iconUrl: new URL("plyr.svg" + PLYR_QUERY, PLYR).href, loadSprite: false, blankVideo: "data:,", ratio: null, ...(this._stripOn() && this._strip?.length ? { controls: ["play", "current-time", "fullscreen"], muted: true } : this._stripOn() ? { controls: ["play", "progress", "current-time", "fullscreen"] } : {}), fullscreen: { enabled: true, container: null } });
      this._plyr.on("timeupdate", () => this._markFrame());
    } catch (e) { /* the native controls stay */ }
  }

  _stageHtml() {
    if (this._loading) return `<div class="msg">Yükleniyor…</div>`;
    if (this._list == null) return `<div class="msg">Bu kural için liste yok.</div>`;
    if (!this._items.length) return `<div class="msg">${this._computing?.[this._rule] ? "Liste hesaplanıyor…" : "Bu listede fotoğraf yok."}</div>`;
    if (!this._src) return `<div class="msg">${this._error ? "Gösterilemedi." : "Yükleniyor…"}</div>`;
    if (this._info?.type === "video") return `<video src="${esc(this._src)}" ${this._poster ? `poster="${esc(this._poster)}"` : ""} ${this._stripOn() ? "muted" : ""} controls playsinline preload="metadata"></video>`;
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
      <span class="tx"><span class="nm">${esc(r.name)}</span>${r.description ? `<span class="ds">${esc(r.description)}</span>` : ""}</span></button>`).join("");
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
    const who = this._info?.source || (this._info?.owner_name ? this._info.owner_name.charAt(0).toUpperCase() + this._info.owner_name.slice(1) : "");
    const date = this._info?.date ? new Date(this._info.date).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" }) : "";
    const opts = lists.map((l) => `<option value="${esc(l.id)}" ${l.id === this._list ? "selected" : ""}>${esc(l.name)}</option>`).join("");
    const actions = (rule?.buttons || []).map((a) => `<button class="btn ${esc(a.style)}" data-act="${esc(a.id)}" ${this._src && !this._busy && !this._switching && a.ready && !(a.needs_people && !this._picked?.size) ? "" : "disabled"}><ha-icon icon="${esc(a.icon)}"></ha-icon>${esc(a.text)}</button>`).join("");
    const trash = rule?.delete ? `<button class="trash" data-act="_delete" aria-label="Sil" ${this._src && !this._busy && !this._switching ? "" : "disabled"}><ha-icon icon="mdi:delete"></ha-icon></button>` : "";
    const people = (rule?.people || []).map((p) => `<button class="chip ${this._picked?.has(p) ? "on" : ""}" data-person="${esc(p)}">${esc(p)}</button>`).join("");
    const pending = this._counts[this._rule];
    const total = this._totals?.[this._rule];
    this._plyr?.destroy?.(); this._plyr = null;
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card class="rulecard">
      ${rule ? `<div class="titlerow"><div class="title">${esc(rule.title)}</div></div>` : ""}
      ${lists.length > 1 ? `<div class="pick"><select data-list>${opts}</select></div>` : ""}
      ${this._error ? `<div class="err">${esc(this._error)}</div>` : ""}
      <div class="stage">${who && this._src ? `<span class="owner">${esc(who)}</span>` : ""}${this._stageHtml()}</div>
      ${this._stripOn() && !this._strip ? `<div class="strip" style="height:64px"></div>` : ""}${this._stripOn() && this._strip?.length ? `<div class="strip">${this._strip.map((f, i) => `<button data-frame="${i}" aria-label="${Math.round(f.t)} sn"><img src="${esc(f.src)}" alt=""></button>`).join("")}</div>` : ""}
      <div class="nav">
        <button class="icon-btn" data-nav="-1" aria-label="Önceki" ${this._idx > 0 ? "" : "disabled"}><ha-icon icon="mdi:chevron-left"></ha-icon></button>
        <div class="mid">${n ? `${this._idx + 1 + (rule?.commit ? 0 : this._done || 0)} / ${n + (rule?.commit ? 0 : this._done || 0)}` : ""}${date ? ` · ${esc(date)}` : ""}${this._info?.link ? ` · <a href="${esc(this._info.link)}" target="_blank" rel="noopener">Immich'te aç</a>` : ""}</div>
        <button class="icon-btn" data-nav="1" aria-label="Sonraki" ${this._idx < n - 1 ? "" : "disabled"}><ha-icon icon="mdi:chevron-right"></ha-icon></button>
      </div>
      ${rule?.explanation ? `<div class="expl">${esc(rule.explanation)}</div>` : ""}
      ${people ? `<div class="people">${people}${trash}</div>` : ""}
      ${this._notice ? `<div class="note">${esc(this._notice)}</div>` : ""}
      ${actions || !people ? `<div class="actions">${actions}${people ? "" : trash}</div>` : ""}
      ${rule?.commit ? `<div class="savebar"><button class="btn" data-cancel ${this._busy ? "disabled" : ""}><ha-icon icon="mdi:close"></ha-icon>İptal</button><button class="btn primary" data-save ${this._busy ? "disabled" : ""}><ha-icon icon="mdi:content-save"></ha-icon>Kaydet</button></div>` : ""}
    </ha-card>`;
    const root = this.shadowRoot;
    root.querySelector("[data-list]")?.addEventListener("change", (e) => { this._list = e.target.value; this._loadItems(); });
    root.querySelectorAll("[data-nav]").forEach((el) => el.addEventListener("click", () => this._show(this._idx + Number(el.dataset.nav))));
    root.querySelectorAll("[data-frame]").forEach((el) => el.addEventListener("click", () => {
      const f = this._strip?.[Number(el.dataset.frame)];
      if (f && this._plyr) { this._plyr.currentTime = f.t; this._plyr.pause(); }
    }));
    root.querySelectorAll("[data-person]").forEach((el) => el.addEventListener("click", () => this._togglePerson(el.dataset.person)));
    root.querySelector("[data-save]")?.addEventListener("click", () => this._save());
    root.querySelector("[data-cancel]")?.addEventListener("click", () => this._cancel());
    root.querySelectorAll("[data-act]").forEach((el) => el.addEventListener("click", () => this._press(el.dataset.act)));
    this._fit();
    this._mountVideo();
  }

  // the card ends where the visible screen ends (header, status and navigation bars differ per device)
  _fit() {
    const card = this.shadowRoot.querySelector(".rulecard");
    if (!card) return;
    const size = () => {
      const top = card.getBoundingClientRect().top;
      const vh = window.visualViewport?.height || window.innerHeight;
      card.style.height = `${Math.max(420, Math.floor(vh - top - 24))}px`;
    };
    size();
    if (!this._onResize) {
      this._onResize = () => this.isConnected && this._fit();
      window.addEventListener("resize", this._onResize);
      window.visualViewport?.addEventListener("resize", this._onResize);
    }
  }
}

customElements.define("gungors-immich-card", GungorsImmichCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "gungors-immich-card", name: "Gungors Immich Card", description: "Immich kurallarının kutucukları ve fotoğraf ve videolarını tek tek gezer; kurala göre değişen düğmeler" });
console.info(`%c gungors-immich-card ${VERSION} `, "background:#03a9f4;color:#fff");
