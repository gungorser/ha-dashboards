/*
 * gungors-floor-card — Home Assistant Lovelace card showing the floors of the Blender house model
 * (repository ha-floorplan: the page src/web/index.html and the render of each floor output/<floor>/,
 * deployed to /config/www/gungors_floor/ by deploy.ps1; the card opens index.html?floor=<floor>).
 *
 * The floor page draws; this card only connects it to Home Assistant. The page runs in an iframe and
 * has typed entities (light: RGBA, cover: 0-100, climate: "mode action current target", valve: 0/1) plus a time
 * and a sun input. The card feeds them from Home Assistant (time: the clock in Home Assistant's time zone, sun: sun.sun) and turns the page's
 * taps/holds into the actions set here in YAML. Nothing happens by default: an entity without
 * tap_action / hold_action does nothing on tap / hold.
 *
 * Floors: one card shows every floor in `floors`, the first one first; the floor button of the dock
 * goes on to the next floor on each press (after the last, back to the first). Each floor has its own
 * page entities. A single floor can still be given as `floor` + `entities`. The page holds every floor
 * of the list (index.html?floors=kat0,kat1): it loads them all once, a floor switch is a message to it
 * ({gf: "floor", floor}), not a new page.
 *
 * Loading: the page stays behind "loading..." until its images are in and the card's first inputs
 * have arrived (the card sends {gf: "fed"} after its first full feed); the dock appears when the page
 * reports {gf: "shown"}. No tap highlight anywhere in the card (mobile would flash it on every tap).
 *
 * Settings (1.53.0, moved in 1.53.1, a big trapezoid dock cell in 1.53.7): with a FloorplanNext page (its "ready" carries `settings: true`) the dock's screen gets a gear cell in its bottom right corner
 * bottom right, left of the cut cell. It opens a popup of the card (above the dock) with two tabs. "Ayarlar": the hour (an override of the clock until "şimdi"),
 * base light level ("taban ışık": a flat, shadowless light on every surface, {gf: "set-base", value 0-1 | null}),
 * sun / sky dome / interior sky multipliers ({gf: "set-gain", role, value}) and the camera options ({gf: "set-view", value: {rotate | top | diag | lock}},
 * {gf: "reset-view"}). The values are kept in this browser (localStorage `gungors-floor-settings`: view, gain, base, time) and sent
 * to the page on every "ready" (1.53.4); "Varsayılan" clears them. Mock covers are not kept (Home Assistant holds them). "Mock elemanlar": the page's mock covers ({gf: "get-state"} answers {gf: "state", view, roleGain, time, mocks: [{id, name, value}]}):
 * a slider sets the entity mapped to it (input_number / number) in Home Assistant, the HA button opens its more-info.
 * A page `light` entity may be mapped to a `switch.` (1.52.0): on = lit (white, full), off = dark; a tap toggles it (e.g. Sercan's desk plug).
 * Programs (1.50.0): per floor `programs: [{entity: switch.gungor_customizations_<name>, name, icon}]` (up to 4) are the buttons along
 * the dock's slanted edge (the sun / camera / vacuum mode buttons are gone; the screen always shows the floor's cameras). A tap toggles
 * the switch (on = the program runs, off = ends this run); the button turns yellow (white icon) while the switch is on.
 *
 * Layouts (1.54.0): one parametric UI. `ortho`: the angled dock in the picture's bottom-left corner (made for the ortho
 * render camera). `yatay` (the picture is wider than the card, space above and below): a taskbar along the bottom edge,
 * the floor cell and the wall-cut cell at its two ends opening UP, the buttons (programs, settings) between, the clock and
 * the family in the corners of the top edge. `dikey` (picture narrower, space left and right): the taskbar along the left
 * edge, the floor cell at its top and the cut cell at its bottom opening to the RIGHT, the clock top right and the family
 * bottom right. The picture is always centred and left clear: the bar and the corner panels use the empty strips (the
 * picture shrinks to keep them). The angled corner cell with the settings button exists only in `ortho`; the bars have a
 * round settings button. `auto` picks by aspect ratio (ortho only when picture and card ratio match within 2%). Choose by the
 * dashboard URL (`?layout=dikey`, wins), the settings popup ("Düzen", kept in this browser) or the card option `layout`.
 *
 * Inbox (1.51.0): `inbox: [{entity, label, icon, not_state | on_state, tap_action}]` (card level): messages in the dock's free corner, drawn like
 * text messages (icon + a word). An item shows while its entity's state is in `on_state`, or not in `not_state` (the
 * defaults of a missing entity: hidden); a tap runs its tap_action (e.g. a popup with the detail). Up to 3 show, the rest as "+N".
 *
 * Dock: bottom left, three straight edges: a horizontal top with the floor cell (opens the floors upwards as boxes, the
 * roof floor kat3 as a triangle on top), a slanted
 * edge along the render's axis with the buttons sun, cameras and vacuum, and a vertical right edge with the
 * wall cut cell (opens the cuts to the right); the cells are cut off by mitres. The rest is a screen with the mode's
 * rows, open to the picture's edges. The clock, date and place (room / camera) sit in a cell top left. Family photos (`family`):
 * a panel bottom right, three portrait cells (hidden in the sun mode, where the page draws its compass). The dock has
 * no heating mode (removed in 1.49.0): climates show only on the page and in the remote's side panel, with no link line.
 *
 * Cameras: the camera mode of the dock (the cctv button) shows the cameras of the floor shown (page type
 * camera, in the order of `entities`), one at a time; each press of the button (while the camera mode is
 * on) goes on to the next camera. The screen shows its name, state and motion (the entity's `motion`
 * binary sensor, optional); a tap / hold on the screen runs the camera's tap_action / hold_action, hovered
 * it glows with the camera and its link line on the page. The card asks the page for a link line from the screen
 * to the camera ({gf: "link", id, rect: the screen in page px, poly: the dock's outline in page px, so the line
 * comes out of the dock's edge}; {gf: "link", id: null} in the sun mode), drawn along the world axes and glowing
 * only while hovered. The camera mode is the dock's first mode.
 * Live view: `action: camera` (tap_action or hold_action of a camera) opens a popup with the camera's live
 * picture: once the camera streams, its frames (camera_proxy, one after the other), switching to its MJPEG
 * stream (camera_proxy_stream) once that draws (Home Assistant's HLS player stayed blank when opened before the
 * video was up; a Eufy camera that is not streaming gives no JPEG). If the camera is not streaming, the card first starts
 * it: `start` (a service, called with the camera's entity_id; e.g. eufy_security.start_p2p_livestream),
 * else camera.turn_on when the camera supports it; the picture shows once the camera is `streaming`
 * (up to 45 s). A start that fails is tried once more (a sleeping battery camera may miss the first one);
 * a second failure shows its error in the popup (no toast) and nothing is stopped. Closing the popup stops
 * a stream the card started (`stop`, else camera.turn_off). A camera whose stream runs over RTSP
 * (Eufy with RTSP on) needs start_rtsp_livestream / stop_rtsp_livestream, not the P2P ones.
 * A camera that is not streaming and has nothing to start (no `start`, no turn_on: e.g. the baby monitor's
 * Avent camera, which opens its stream when its picture is asked for) shows its picture at once, without
 * waiting for the `streaming` state. `action: camera` with an `entity` also works as the tap_action of a
 * family portrait (`tap_action: {action: camera, entity: camera.x, title: "..."}`).
 *
 * Decor: per floor `show` (YAML) shows or leaves out the decor parts of the floor's render (kat0 araba: the
 * car on the driveway), fixed (true / false) or following an entity (shown while it is "on"); the card sends
 * each to the page ({gf: "show", id, value: true|false}) with its other inputs, again when the entity
 * changes. A part left out of `show` keeps the render's default.
 *
 * Vacuum: the vacuum mode of the dock (the robot-vacuum button) shows the robot vacuums of the floor shown (page
 * type vacuum, in the order of `entities`), one at a time (each press goes on to the next): state, status, battery,
 * suction and the last cleaned area; a tap / hold on the screen runs the vacuum's tap_action / hold_action,
 * hovered it glows with the vacuum and its link line on the page (as in the camera mode).
 * Vacuum map: per floor `vacuum_map` (YAML), the map camera of a robot vacuum (Dreame / Xiaomi, e.g.
 * camera.xiaomi_robot_vacuum_x20_map). The card sends its picture to the page ({gf: "vacuum", src: the camera's
 * entity_picture, calib: its calibration_points, trim: the no-go zones in robot mm}), again whenever the map
 * changes; the page lays it on the floor under the furniture and walls, at `vacuum_opacity` (0-1, optional). Trimmed: the map's rooms named
 * "No go ..." (their x0 y0 x1 y1 box) and its no_go_areas. Unavailable: {gf: "vacuum", src: null}.
 * It shows while the floor's robot works; its button in the view menu shows or hides it until the robot next starts or ends.
 *
 * Qibla: in the sun mode of the dock the card asks the page for its qibla compass ({gf: "compass", value:
 * true}; false in the other modes), drawn by the page bottom right.
 *
 * Remote (TV remote, keyboard), only in kiosk mode (the page was opened with ?kiosk in its URL, as the TV's
 * Fully Kiosk does; elsewhere keys do nothing and nothing below shows): the arrow keys pick the entities of the floor shown by where they are on the
 * picture (the boxes of the page's "ready"; only entities with a tap or hold action), the one picked glows as if
 * hovered ({gf: "highlight", id}). OK / Enter: a short press is its tap, a long one (HOLD_MS) its hold. Left or
 * down with nothing further that way goes into the dock (at its button picked last, else the floor button): up / down walk its
 * buttons and its screen, OK presses them (the screen: tap / hold of the room, camera or vacuum shown, which
 * glows), right goes back to the house. Colour keys, one per corner of the picture (each corner's UI carries a
 * small triangle of its key's colour, kiosk only): red the dock (bottom left), green the clock (top left, nothing
 * to press: a white frame only), yellow the family panel (bottom right: left / right / up / down walk its
 * portraits, OK runs the portrait's tap_action, left past the first goes to the house), blue the side panel's
 * control (top right). The same key again takes the pick back to the house. The house pick starts at the entity picked last (back from a menu), else the floor's focus, else the middle; the dock's at its button picked last, else the floor button. OK on floor / cut opens its choices: up / down (floors) or left / right (cuts) walk them, OK picks, any other arrow closes. Back / Esc closes a popup, else leaves the dock, else drops the pick.
 * Side panel: the entity picked with the remote shows in the top-right corner of the picture (open to its top and right edges; its bottom-left corner cut
 * along the house's long axis): icon in its colour, name, floor, its state in plain words and, where it has one, a bar. A long OK moves
 * the control into the panel (its frame turns gold) instead of the hold action, for the types that have one:
 *   light    left / right brightness -/+ 10 % (below 10 %: off), OK on / off
 *   cover    left / right position -/+ 10 % (no position: close / open), OK open / close, stop while moving
 *            (page-only covers too)
 *   climate  shows the room temperature; left / right target -/+ its step, OK on (its first mode) / off
 *   valve    OK open / close;  vacuum: OK start / back to the dock;  camera and others: no control, state only
 * In the control: OK as above, up / down (or back, if the browser passes it on; Fully Kiosk keeps it for its
 * settings) give the control back to the house; 15 s without a key too, and 60 s drop the pick. Other types keep
 * their hold action, except more-info: from the remote it does nothing (Home Assistant's dialog could not be
 * closed without back). A popup of the card closes with OK or back; a confirmation window: left / right, OK presses.
 * Channel up / down (page up / down): the next floor. Nothing shows until a key is pressed; a touch or click
 * drops it. Keys in a text field or a Home Assistant dialog (more-info) are left to it.
 *
 * View menu (1.69.0): the button at the dock's end opens what changes how the house looks, one button per view (_views): the
 * wall cut, which opens its cuts across, and on a floor with a `vacuum_map` the robot's map, which goes on and off (purple while
 * on, with a dot on the menu's button). A floor with the wall cut alone opens the cuts at once. A new view is one more entry of _views.
 *
 * Wall cut: the cuts of the floor (none, front, all; the page's "ready" lists them). A press sends it to the page ({gf: "cut", mode}); the page shows that cut's
 * render of every floor (the plain one where a floor has none). The choice is kept in this browser
 * (localStorage); YAML `cut` is the first one. The lighting is the same in every cut.
 *
 *   type: custom:gungors-floor-card
 *   base: /local/gungors_floor/       # optional
 *   sun: sun.sun                      # required
 *   layout: auto                      # optional (1.54.0): auto | ortho | yatay | dikey (wide | tall): see "Layouts" below
 *   dock_radius: 370                  # optional: height (page px) of the control dock in the bottom-left corner
 *   family:                           # optional: portraits in a panel in the bottom-right corner (3 cells split
 *     - /local/family/sercan.svg      #   along the render's axes): left, middle, top; each image made for its
 *     - /local/family/oglum.svg       #   cell's box (FAM / famGeo); hidden in the sun mode (the compass is there)
 *     - /local/family/melike.svg
 *     # an entry can also be {image: path, tap_action: {...}}: a tap on that portrait runs the action
 *     # (the actions of the entities, e.g. perform-action script.telefon_caldir to ring that person's phone)
 *     # Any action can ask first: `confirmation: {text: "..."}` (or true: "Emin misin?") opens a window with
 *     # Vazgeç / Evet; the action runs only on Evet. Remote: left / right pick a button (Evet first), OK presses it.
 *   cut: front                        # optional: wall cut shown first: none, front (default: the outer walls
 *                                     #   facing the camera cut down) or all (every wall cut down)
 *   lighting:                         # optional: brightness of the house's world light (the page's
 *     default: 1                      #   settings.json values where left out): default = everywhere, also
 *                                     #   at night; a floor's rooms add to it while the sun is up
 *   colors:                           # optional: border colours per page entity type ("other": every type
 *     other: "#2ecc5a"                #   without its own); the page's defaults: cover blue, light yellow,
 *                                     #   climate red, other green
 *   floors:
 *     - floor: kat0                   # floor of the page (its render folder under base)
 *       focus: salon_light            # optional: the page entity the remote picks first on this floor
 *                                     #   (default: the one nearest the middle of the house)
 *       rooms:                        # optional: per room (a zone of the floor's render) while the sun is
 *         salon:                      #   up: default + sun + covers x how far its covers are open (their
 *           sun: 1                    #   mean); a room left out: sun 1, covers 2;
 *           covers: 2                 #   "other": what is in no room (rooms without covers, the outside),
 *         koridor0: {sun: 0.7, covers: 1.4}   #   default + its sun (3 if left out)
 *         other: {sun: 3}
 *       show:                         # optional: decor of the floor's render shown or left out, e.g. kat0
 *         araba: input_boolean.floorplan_araba   # araba: the car on the driveway: true / false, or an
 *                                     #   entity (shown while it is "on", e.g. an input_boolean on a
 *                                     #   settings view); left out of this map: the render's default (shown)
 *       vacuum_map: camera.xiaomi_robot_vacuum_x20_map   # optional: a robot vacuum's map camera, laid on
 *                                     #   the floor under its furniture (no-go zones trimmed)
 *       vacuum_opacity: 0.6           # optional: the map's opacity 0-1 (default: the page's, 0.6), or an
 *                                     #   entity whose state sets it live (e.g. an input_number 0-100 %)
 *       entities:                     # page entity -> Home Assistant entity (same domain as its type)
 *         salon_light:
 *           entity: light.salon_light
 *           name: Salon               # optional: name in the dock and the remote's panel
 *           gain: 2                   # optional (lights): brightness at full intensity, times the render's
 *           color: "#ff9800"          # optional: border colour of this entity on the page
 *           tap_action:
 *             action: toggle
 *           hold_action:
 *             action: more-info
 *         cop_kutulari:               # popup: a tap opens a window over the screen with any Lovelace card
 *           entity: sensor.afval_next #   (title optional; the window closes on its x, a tap beside it or Esc)
 *           tap_action:
 *             action: popup
 *             title: Bins
 *             card: {type: markdown, content: "..."}
 *         mutfak_blind: none          # background: no hover, no tap, the page's default (covers open)
 *         salon_blind:                # background that follows Home Assistant (e.g. a manual blind):
 *           entity: cover.salon_cover #   no hover, no border, no tap, like none, but the page shows the
 *           selectable: false         #   entity's state (a cover's position, a light's colour)
 *         mutfak_blind:               # a manual cover without a device: a position number 0-100
 *           entity: input_number.mutfak_cover_position   #   (input_number / number) set by hand,
 *           selectable: false         #   so the page follows the real blind
 *         garaj_door:                 # background with a fixed value instead of the page's default:
 *           entity: none              #   cover: position 0-100 (0 closed, 100 open)
 *           value: 0                  #   light: [r, g, b, intensity 0-1], e.g. [255, 255, 255, 0] = off
 *         bebek_climate:              # a climate (on the page and the remote's panel)
 *           entity: climate.bebek_thermostat
 *           name: Bebek
 * *           tap_action: {action: more-info}
 *         kapi_kamera:                # a camera: a camera of the camera mode
 *           entity: camera.doorbell
 *           name: Kapı
 *           motion: binary_sensor.doorbell_motion_detected   # optional: motion in the dock
 *           tap_action:               # live view popup; start / stop optional (default camera.turn_on / turn_off)
 *             action: camera
 *             start: eufy_security.start_p2p_livestream
 *             stop: eufy_security.stop_p2p_livestream
 *         dolap_kapi:                 # page-only cover (no Home Assistant entity, slider: true): a tap opens /
 *           entity: none              #   closes it; its position is kept in this browser
 *           slider: true              #   (value: the first position, 0 closed by default)
 *     - floor: kat1
 *       entities: ...
 *
 * Page entities left out of `entities` keep the page's defaults and are listed on the page (top right):
 * put them here or set them to none. Errors (unknown page entity, wrong domain, missing Home Assistant
 * entity) stop the card. A Home Assistant entity that is unavailable or unknown is reported to the page,
 * which draws its borders grey. A climate gets its hvac mode, hvac_action, current_temperature and
 * temperature (target), "-" where missing; the page paints the radiator by its state and writes the
 * temperatures. A valve (valve.*) gets 1 while open or opening, else 0; the page shows the watering
 * effect while it is 1. A cover also gets {gf: "move", id, value}: "opening" / "closing" while its state
 * is that, else null; the page draws arrows on it in the direction it moves. Page entities of other types map to that domain; they take no input, the page only
 * shows their border and reports taps.
 */
const VACUUM_WORKS = ["cleaning", "returning", "paused"];
const CARD_VERSION = "1.69.0";
const TYPES = { light: "light", cover: "cover" };     // page entity type -> Home Assistant domain (else the type itself)
const domainOf = (type) => TYPES[type] || type;
// a cover may also be a position number 0-100 (a manual cover without a device, set by hand)
const NUMBER_DOMAINS = ["input_number", "number"];
const isNumberEntity = (entity) => NUMBER_DOMAINS.includes(entity.split(".")[0]);
const numberPos = (st) => { const v = Number(st.state); return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0; };
const INPUTS = { light: 1, cover: 1, climate: 1, valve: 1 };     // page entity types that take a value
const isColor = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

// dock buttons: display modes of the screen, and the floor button (goes to the next floor)
const DOCK_MODES = [
  { id: "sun", icon: "mdi:weather-sunny", title: "sun" },
  { id: "camera", icon: "mdi:cctv", title: "cameras" },
  { id: "vacuum", icon: "mdi:robot-vacuum", title: "vacuum" },
  { id: "floor", title: "next floor" },
  { id: "cut", title: "wall cut" },
];
// wall cut (the page's renders): icon and title of each
const CUTS = ["none", "front", "all"];
const CUT_ICON = { none: "mdi:wall", front: "mdi:box-cutter", all: "mdi:floor-plan" };
const VIEW_ICON = "mdi:layers-outline";          // the view menu's button
const CUT_TITLE = { none: "walls: no cut", front: "walls: front cut", all: "walls: all cut" };
// the remote's colour keys (KeyboardEvent.key; keyCode on TV browsers that give no key name)
const COLOUR_KEYS = { ColorF0Red: "red", ColorF1Green: "green", ColorF2Yellow: "yellow", ColorF3Blue: "blue" };
const COLOUR_CODES = { 403: "red", 404: "green", 405: "yellow", 406: "blue", 183: "red", 184: "green", 185: "yellow", 186: "blue" };
// the remote's walk through the dock (up = next): the screen, then round the edges from the bottom right
// the layouts (1.54.0): `bar` = a taskbar, `edge` the body edge it spans, `open` where the floor / cut choices open,
// `clock` / `avatar` the corners (opposite edge) of the clock and the family panel (t top, b bottom, l left, r right)
const LAYOUTS = {
  ortho: { bar: false },
  yatay: { bar: true, edge: "bottom", open: "up", clock: "tl", avatar: "tr" },
  dikey: { bar: true, edge: "left", open: "right", clock: "tr", avatar: "br" },
};
// three modes: auto (top-down, turned by the screen, the bars take the free side: side or top/bottom), ortho (45 degrees, angled dock), custom (ortho, finger rotation)
const LAYOUT_ALIAS = { auto: "auto", ortho: "ortho", custom: "custom", yatay: "auto", dikey: "auto", wide: "auto", horizontal: "auto", tall: "auto", vertical: "auto" };
const LAYOUT_LABEL = [["auto", "Otomatik"], ["ortho", "Ortho"], ["custom", "Özel (parmakla döner)"]];
const MODE_VIEW = { auto: { top: true, lock: true, diag: false, rotate: false }, ortho: { top: false, lock: false, diag: true, rotate: false }, custom: { top: false, lock: false, diag: true, rotate: true } };
const CUT_KEY = "gungors-floor-card.cut";
const savedCut = () => { try { return localStorage.getItem(CUT_KEY); } catch (e) { return null; } };
// position of a page-only cover (entity none + slider: true), kept per browser
const LOCAL_KEY = "gungors-floor-card.local.";
const savedLocal = (k) => { try { const v = localStorage.getItem(LOCAL_KEY + k); return v == null ? null : +v; } catch (e) { return null; } };
// popup window (action: popup): on document.body, so no transformed or clipping ancestor of the card
// can trap it; the theme's variables come from the document; z-index under HA's dialogs (8), so a
// more-info opened from the popup card shows above it
const POP_CSS = `
  .pop{position:fixed;inset:0;z-index:7;display:flex;align-items:center;justify-content:center;
       background:rgba(0,0,0,.55);-webkit-tap-highlight-color:transparent}
  .box{width:min(520px,calc(100vw - 24px));max-height:calc(100vh - 24px);display:flex;flex-direction:column;
       background:var(--card-background-color,#1c1c1c);color:var(--primary-text-color,#e1e1e1);
       border-radius:var(--ha-card-border-radius,12px);box-shadow:0 8px 30px rgba(0,0,0,.6);overflow:hidden}
  .head{display:flex;align-items:center;gap:8px;padding:10px 8px 6px 16px;font:500 18px Roboto,"Segoe UI",Arial,sans-serif}
  .head span{flex:1}
  .head button{width:40px;height:40px;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer;
               display:flex;align-items:center;justify-content:center}
  .head button:hover{background:rgba(127,127,127,.2)}
  .body{overflow-y:auto;padding:0 8px 8px}
  .msg{padding:24px 12px;text-align:center;opacity:.8;font:15px Roboto,"Segoe UI",Arial,sans-serif}
  .cam{display:block;width:100%;height:auto;border-radius:8px;background:#000}
  .ask{padding:8px 12px 20px;text-align:center;font:17px Roboto,"Segoe UI",Arial,sans-serif}
  .ask p{margin:4px 0 20px}
  .ask button{min-width:110px;margin:0 8px;padding:10px 18px;border:2px solid transparent;border-radius:22px;cursor:pointer;
              font:500 16px Roboto,"Segoe UI",Arial,sans-serif;background:rgba(127,127,127,.25);color:inherit;outline:none}
  .ask button.yes{background:var(--primary-color,#03a9f4);color:#fff}
  .tabs{display:flex;border-bottom:1px solid rgba(127,127,127,.3);margin:0 -8px 6px}
  .tabs button{flex:1;min-height:44px;border:0;background:none;color:inherit;opacity:.7;font:500 15px Roboto,"Segoe UI",Arial,sans-serif;cursor:pointer}
  .tabs button.on{opacity:1;box-shadow:inset 0 -2px var(--primary-color,#03a9f4)}
  .sr{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 6px;font:15px Roboto,"Segoe UI",Arial,sans-serif}
  .sr label{flex:1}
  .sr input[type=range]{flex:1.4;height:34px;margin:0}
  .sr input[type=checkbox]{width:22px;height:22px}
  .sr .v{min-width:44px;text-align:right;opacity:.7}
  .sr button,.sbtn{min-height:36px;padding:0 12px;border:1px solid rgba(127,127,127,.5);border-radius:9px;background:none;color:inherit;font:inherit;cursor:pointer}
  details.grp{border-top:1px solid rgba(127,127,127,.25);margin-top:4px}
  details.grp>summary{list-style:none;cursor:pointer;min-height:44px;display:flex;align-items:center;padding:0 6px;font:500 13px Roboto,"Segoe UI",Arial,sans-serif;letter-spacing:.05em;text-transform:uppercase;opacity:.8}
  details.grp>summary::after{content:"▸";margin-left:auto;transition:transform .15s}
  details.grp[open]>summary::after{transform:rotate(90deg)}
  .mockc{margin:4px 0}
  .sh{margin:10px 6px 2px;font:500 12px Roboto,"Segoe UI",Arial,sans-serif;letter-spacing:.05em;text-transform:uppercase;opacity:.6}
  .sn{margin:4px 6px;font-size:12px;opacity:.6}
  .dim{opacity:.4;pointer-events:none}
  .ask button.kf{border-color:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.6)}
`;

// icon of the floor button: the number in the floor's id (kat1 -> mdi:home-floor-1)
const rectCss = (r) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
const floorIcon = (id) => isRoof(id) ? "mdi:home-roof" : (() => { const m = /(\d+)/.exec(id); return m && +m[1] <= 3 ? "mdi:home-floor-" + m[1] : "mdi:layers"; })();
// the roof floor (kat3, the attic): its choice above the floor button is a triangle, the house's roof, not a box
const ROOF_FLOOR = 3;
function isRoof(id) { const m = /(\d+)/.exec(id); return !!m && +m[1] === ROOF_FLOOR; }
const ROOF_H = 84;

// border colour of a climate on the page (docs/page.md), unless YAML colours it
const CLIMATE_COLOR = "#e62823";
// border colour of a camera ("other" on the page), unless YAML colours it
const OTHER_COLOR = "#2ecc5a";
// how long the live view waits for a camera to start streaming
const STREAM_WAIT_MS = 45000;
// the dock, bottom left: three straight edges, a horizontal top (DOCK.top px long, the floor button), a slanted
// edge along the render's world Y axis (slope 0.707 as model.json camera y = [-24.27, -17.16] shows it; the mode
// buttons) and a vertical right edge (DOCK.side px long, the wall cut button). Its height is dock_radius.
const DOCK = { top: 120, side: 120, slope: Math.SQRT1_2, gap: 76, cellH: 95, cellW: 100 };
// the dock's screen: left / bottom offset and size in page px
const SCREEN = { pad: 14, list: 72, row: 32 };   // gap to the cells, list top, row height
// the clock, date and place shown (room / camera): a cell in the picture's top left corner (page px), open to the
// picture's edges, its bottom-right corner cut along the render's world X axis (from the right edge at cy, slope 0.707)
const HUD = { w: 176, h: 100, cy: 56 };
// the family photos: a panel in the picture's bottom-right corner (page px, FAM.h high), open to the picture's right and
// bottom edges: a vertical left edge (FAM.left long), a slanted edge along the render's world X axis (the house's front
// edge) and a horizontal top edge (FAM.top long). Two lines split it into three cells as Sercan drew them: from the
// slant at x = FAM.l steeply down to the bottom (FAM.ls px down per px right) and from the slant at x = FAM.u to the
// right edge (FAM.us down per px right). Cells: left, middle (the corner, largest), top; each shows one portrait
// (config family: [left, middle, top]), an image made for the cell's box (famGeo().cells[i].box).
// scale: the panel is drawn at this size, from the picture's bottom-right corner (geometry and images stay as designed)
const FAM = { h: 340, top: 100, left: 120, l: 115, u: 165, ls: 2, us: 0.35, scale: 0.5 };
const famGeo = () => {
  const H = FAM.h, dy = H - FAM.left, W = Math.round(FAM.top + dy / Math.SQRT1_2), sx = W - FAM.top;
  const sy = (x) => dy * (1 - x / sx);                                   // the slant through (0, dy) and (sx, 0)
  const l0 = [FAM.l, sy(FAM.l)], l1 = [FAM.l + (H - l0[1]) / FAM.ls, H];
  const u0 = [FAM.u, sy(FAM.u)], u1 = [W, u0[1] + (W - FAM.u) * FAM.us];
  const cells = [[[0, dy], l0, l1, [0, H]], [l0, u0, u1, [W, H], l1], [u0, [sx, 0], [W, 0], u1]].map((pts) => {
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), x = Math.min(...xs), y = Math.min(...ys);
    return { pts, box: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y } };
  });
  return { W, H, cells, edge: [[0, H], [0, dy], [sx, 0], [W, 0]], div: [[l0, l1], [u0, u1]] };
};
const HUD_PTS = [[0, 0], [HUD.w, 0], [HUD.w, HUD.cy], [HUD.w - (HUD.h - HUD.cy) / Math.SQRT1_2, HUD.h], [0, HUD.h]];
// the remote's side panel, top right: designed on a picture SIDE.ref px wide, scaled with the card. Its bottom-left
// corner is cut along the render's world Y axis (from the left edge at SIDE.y down to the bottom at SIDE.x), parallel
// to the house walls: model.json camera y = [-24.27, -17.16] px per metre, slope 17.16 / 24.27 = 0.707 (116 / 164). Plain CSS (no inset, no flex gap): TV browsers are old.
const SIDE = { ref: 1065, w: 295, h: 200, y: 84, x: 164 };
const BULB = "M12,2A7,7 0 0,0 5,9C5,11.38 6.19,13.47 8,14.74V17A1,1 0 0,0 9,18H15A1,1 0 0,0 16,17V14.74C17.81,13.47 19,11.38 19,9A7,7 0 0,0 12,2M9,21A1,1 0 0,0 10,22H14A1,1 0 0,0 15,21V20H9V21Z";
const SIDE_POLY = `0 0,100% 0,100% 100%,${SIDE.x}px 100%,0 ${SIDE.y}px`;
const SIDE_CSS = `
  .side{position:absolute;right:0;top:0;width:${SIDE.w}px;height:${SIDE.h}px;transform-origin:100% 0;pointer-events:none;
        font-family:"Segoe UI",Roboto,Arial,sans-serif;color:#e8f4ff;display:none;line-height:1.15}
  .side.on{display:block}
  .side .ck{position:absolute;top:0;right:0;width:0;height:0;border-style:solid;border-width:0 22px 22px 0;
            border-color:transparent #1e88e5 transparent transparent;filter:drop-shadow(0 0 4px rgba(0,0,0,.6))}
  .side .bg{position:absolute;left:0;top:0;width:100%;height:100%;-webkit-clip-path:polygon(${SIDE_POLY});clip-path:polygon(${SIDE_POLY});
            background:linear-gradient(160deg,rgba(13,59,133,.93),rgba(7,29,69,.95) 70%)}
  .side svg.edge{position:absolute;left:0;top:0;width:${SIDE.w}px;height:${SIDE.h}px;overflow:visible}
  .side .ico{position:absolute;left:16px;top:14px;width:50px;height:50px;border-radius:50%;text-align:center;
             background:radial-gradient(circle at 50% 45%,var(--lc) 0,var(--lc) 30%,rgba(255,200,90,.22) 60%,rgba(0,0,0,0) 72%)}
  .side .ico svg{width:32px;height:32px;margin-top:9px;fill:#fff8e6;filter:drop-shadow(0 0 7px var(--lc))}
  .side .ico ha-icon{--mdc-icon-size:32px;margin-top:9px;color:#fff8e6;filter:drop-shadow(0 0 7px var(--lc))}
  .side.off .ico{background:radial-gradient(circle,#24406e 0,#24406e 55%,rgba(0,0,0,0) 72%)}
  .side.off .ico svg{fill:#7f9ac4;filter:none}.side.off .ico ha-icon{color:#7f9ac4;filter:none}
  .side .name{position:absolute;left:76px;right:14px;top:16px;height:28px;font-size:22px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .side .sub{position:absolute;left:77px;right:14px;top:45px;height:14px;font-size:11px;color:#9fcfff;letter-spacing:.5px;text-transform:uppercase;white-space:nowrap;overflow:hidden}
  .side .w{position:absolute;right:16px;top:74px;width:200px;height:14px;text-align:right;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#ffd66b;white-space:nowrap;overflow:hidden}
  .side .v{position:absolute;right:16px;top:89px;width:160px;height:30px;text-align:right;font:bold 28px Consolas,"Courier New",monospace;line-height:30px;color:#7dff9a;text-shadow:0 0 10px rgba(125,255,154,.6);white-space:nowrap}
  .side.off .v{color:#6f93c2;text-shadow:none}
  .side .bar{position:absolute;left:92px;right:22px;top:131px;height:10px;border-radius:5px;background:#0a2a5e;border:1px solid #3b6fb0}
  .side .fill{position:absolute;left:0;top:0;bottom:0;width:var(--b);border-radius:5px;background:linear-gradient(90deg,rgba(0,0,0,.25),var(--lc));box-shadow:0 0 8px var(--lc)}
  .side .knob{position:absolute;top:50%;left:var(--b);width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px var(--lc),0 0 10px var(--lc)}
  .side.off .bar{opacity:.4}.side.off .fill,.side.off .knob{display:none}
  .side .arr{display:none;position:absolute;top:125px;font-size:16px;line-height:20px;color:#ffd66b;text-shadow:0 0 8px #ffd66b}
  .side.ctl .arr{display:block}
  .side .hint{position:absolute;right:14px;top:149px;width:170px;text-align:right;font-size:11px;line-height:13px;color:#cfe6ff}
  .side .hint div{white-space:nowrap;height:13px}
  .side .k{display:inline-block;padding:0 4px;margin-right:3px;border-radius:4px;border:1px solid #8cc4ff;background:#0d3b85;font-size:10px;line-height:11px;color:#fff}
`;
const CSS = `${SIDE_CSS}
  :host{display:block}
  ha-card{overflow:hidden;background:#3a3a3a;-webkit-tap-highlight-color:transparent;
          display:flex;align-items:center;justify-content:center}
  .wrap{position:relative;flex:none;width:100%;aspect-ratio:16 / 9}
  iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block}
  .err{padding:12px 16px;color:#ff8a80;font:14px sans-serif;white-space:pre-wrap}
  .dock{position:absolute;left:0;transform-origin:0 0;font:15px "Segoe UI",Roboto,Arial,sans-serif;color:#e8f4ff;
        user-select:none;-webkit-user-select:none;pointer-events:none;visibility:hidden}
  .dock.shown{visibility:visible}
  .disc,.rim{position:absolute;left:0;top:0;width:100%;height:100%}
  .disc{pointer-events:auto;
        background:radial-gradient(ellipse farthest-corner at 0% 100%,#071d45 0 40%,#0d3b85 52%,#1d6fd6 64%,#3b95f0 70%,#0b3a86 76%)}
  .rim{overflow:visible;pointer-events:none;filter:drop-shadow(0 0 10px rgba(90,180,255,.6))}
  .rim polygon{fill:none;stroke:#a8dcff;stroke-width:4;stroke-linejoin:round}
  .rim polygon.in{stroke:rgba(160,215,255,.35);stroke-width:2}
  .rim .div{fill:none;stroke:rgba(168,220,255,.75);stroke-width:2}
  .cell{position:absolute;box-sizing:border-box;margin:0;padding:0;border:0;border-radius:6px;background:transparent;color:#fff;
        cursor:pointer;outline:none;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;
        font:bold 13px "Segoe UI",Roboto,Arial,sans-serif;letter-spacing:.5px;text-transform:uppercase;text-shadow:0 1px 3px #000;
        transition:background .15s,box-shadow .15s}
  .cell ha-icon{--mdc-icon-size:38px;margin-bottom:4px;filter:drop-shadow(0 1px 1px rgba(0,0,0,.6))}
  .cell:hover,.cell.open{background:rgba(160,215,255,.16)}
  .cell.single{opacity:.5;cursor:default}
  .cell.floor{padding-right:22px}
  .cell.cut{padding-top:44px}
  .cell.kf{background:rgba(190,230,255,.34)}
  .cell.kf ha-icon{filter:drop-shadow(0 0 6px #fff)}
  .cell.opt.kf ha-icon{filter:none}
  .cell.opt{z-index:2;border:2px solid #a8dcff;border-radius:8px;background:linear-gradient(#1d6fd6,#0b3a86);
            box-shadow:0 4px 10px rgba(0,0,0,.55)}
  .cell.opt ha-icon{--mdc-icon-size:30px;margin-bottom:2px}
  .cell.opt.active{border-color:#ffd66b;color:#ffd66b}
  .cell.opt.kf{box-shadow:0 0 0 3px #fff,0 0 22px #fff}
  .cell.opt.roof{border:0;border-radius:0;background:none;box-shadow:none;justify-content:flex-end;padding-bottom:7px}
  .cell.opt.roof svg{position:absolute;left:0;top:0;width:100%;height:100%;z-index:-1;overflow:visible;filter:drop-shadow(0 4px 5px rgba(0,0,0,.55))}
  .cell.opt.roof polygon{fill:url(#gf-roof);stroke:#a8dcff;stroke-width:2;stroke-linejoin:round}
  .cell.opt.roof:hover polygon{fill:url(#gf-roof);filter:brightness(1.15)}
  .cell.opt.roof.active polygon{stroke:#ffd66b}
  .cell.opt.roof.kf{box-shadow:none}
  .cell.opt.roof.kf polygon{stroke:#fff;stroke-width:4}
  .cell.opt.roof.kf svg{filter:drop-shadow(0 0 10px #fff)}
  .btn{position:absolute;width:70px;height:70px;border-radius:50%;padding:0;cursor:pointer;outline:none;pointer-events:auto;
       border:3px solid #e6f5ff;color:#fff;display:flex;align-items:center;justify-content:center;
       background:radial-gradient(circle at 35% 28%,#e4f4ff 0 7%,#63b4ff 20%,#1a67d1 58%,#0a2f70 100%);
       box-shadow:0 4px 10px rgba(0,0,0,.55),0 0 12px rgba(120,200,255,.55);transition:transform .15s,box-shadow .15s}
  .btn ha-icon{--mdc-icon-size:34px;filter:drop-shadow(0 1px 1px rgba(0,0,0,.6))}
  .btn:hover{transform:scale(1.08)}
  .setcell{position:absolute;padding:0;margin:0;border:0;background:none;cursor:pointer;outline:none;pointer-events:auto;color:#fff}
  .setcell svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 3px 4px rgba(0,0,0,.5))}
  .setcell polygon{fill:url(#gf-set);stroke:#a8dcff;stroke-width:2;stroke-linejoin:round}
  .setcell:hover polygon{filter:brightness(1.2)}
  .setcell ha-icon{position:absolute;--mdc-icon-size:38px;filter:drop-shadow(0 1px 1px rgba(0,0,0,.6))}
  .btn.active{border-color:#ffe9a8;background:radial-gradient(circle at 35% 28%,#fff3c4 0 7%,#ffd24a 22%,#f5b800 60%,#c98f00 100%);
              box-shadow:0 4px 10px rgba(0,0,0,.55),0 0 20px rgba(255,214,107,.85)}
  .btn.single{opacity:.5;cursor:default}
  .btn.kf{transform:scale(1.12);border-color:#fff;box-shadow:0 0 0 3px #fff,0 0 26px #fff}
  .screen{position:absolute;box-sizing:border-box;padding:0;pointer-events:auto;background:linear-gradient(#051a40,#0a2c63)}
  .screen .sedge{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none}
  .screen .sedge polyline{fill:none;stroke:#5fb4ff;stroke-width:4;stroke-linejoin:round}
  .screen.act{cursor:pointer}
  .screen.act:hover .sedge polyline{stroke:var(--hc);filter:drop-shadow(0 0 6px var(--hc))}
  .screen.kf .sedge polyline{stroke:#fff;stroke-width:6}
  .inbox{position:absolute;left:14px;bottom:12px;width:250px;display:flex;flex-direction:column-reverse;align-items:flex-start;pointer-events:auto}
  .inbox .msg{display:flex;align-items:center;gap:8px;margin-top:5px;padding:5px 14px 5px 10px;border:0;border-radius:16px 16px 16px 4px;cursor:pointer;
              background:#e9f3ff;color:#0a2c63;font:600 15px "Segoe UI",Roboto,Arial,sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.45);outline:none}
  .inbox .msg ha-icon{--mdc-icon-size:20px;color:#1a67d1}
  .inbox .msg:active{background:#cfe5ff}
  .inbox .more{margin:4px 0 0 10px;font-size:13px;color:#9cc8ff}
  .screen .list{position:absolute;left:18px;right:8px;top:${SCREEN.list}px;bottom:14px}
  .screen .row{height:${SCREEN.row}px;font-size:17px}
  .screen .row .val{font-size:17px}
  .screen .row ha-icon{--mdc-icon-size:22px}
  .hud{position:absolute;box-sizing:border-box;padding:10px 0 0 16px;pointer-events:none;
       background:linear-gradient(135deg,#071d45 0%,#0d3b85 55%,#1d6fd6 100%)}
  .hud .sedge{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible}
  .hud .sedge polyline{fill:none;stroke:#a8dcff;stroke-width:4;stroke-linejoin:round}
  .hud span{display:block;position:relative}
  .hud .clock{font-size:34px;line-height:1}
  .hud .date{font-size:13px;margin-top:3px}
  .hud .title{font-size:13px;margin:4px 0 0}
  .fam{position:absolute;pointer-events:none}
  .fam.off{display:none}
  .fam .fc{position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;background:linear-gradient(#0d3b85,#071d45)}
  .fam img{position:absolute;display:block}
  .fam .fc.act{pointer-events:auto;cursor:pointer}
  .fam .fc.ring img{opacity:.55;-webkit-transition:opacity .15s;transition:opacity .15s}
  .fam svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;filter:drop-shadow(0 0 10px rgba(90,180,255,.6))}
  .fam polyline{fill:none;stroke:#a8dcff;stroke-width:4;stroke-linejoin:round}
  .fam path{fill:none;stroke:rgba(168,220,255,.8);stroke-width:3}
  .fam.kf .fc:not(.kf) img{opacity:.4}
  .fam.kf polyline{stroke:#fff;stroke-width:6}
  .hud.kf .sedge polyline{stroke:#fff;stroke-width:6}
  .ck{position:absolute;width:0;height:0;border-style:solid;pointer-events:none;filter:drop-shadow(0 0 4px rgba(0,0,0,.6))}
  .hud .ck{top:0;left:0;border-width:22px 22px 0 0;border-color:#43a047 transparent transparent transparent}
  .dock>.ck{bottom:0;left:0;border-width:22px 0 0 22px;border-color:transparent transparent transparent #e53935}
  .fam .ck{bottom:0;right:0;border-width:0 0 44px 44px;border-color:transparent transparent #fdd835 transparent}
  .clock{font:bold 26px "Consolas","Courier New",monospace;color:#7dff9a;text-shadow:0 0 8px rgba(125,255,154,.7)}
  .date{font-size:12px;color:#9fcfff}
  .title{font-size:12px;letter-spacing:1px;color:#ffd66b;margin:4px 0 2px;text-transform:uppercase}
  .list{flex:1;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#3b95f0 transparent}
  .row{display:flex;align-items:center;gap:6px;height:25px;padding:0 4px;border-radius:6px}
  .row.act{cursor:pointer}
  .row.act:hover{background:rgba(95,180,255,.18)}
  .row ha-icon{--mdc-icon-size:18px;color:#6f93c2;flex:none}
  .row.on ha-icon{color:#ffd66b;filter:drop-shadow(0 0 4px rgba(255,214,107,.8))}
  .row .lbl{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .row .val{font:14px "Consolas","Courier New",monospace;color:#7dff9a}
  .row input{width:74px;margin:0;accent-color:#ffd66b}
  /* layouts yatay / dikey (1.54.0): the dock covers the card (screen px), --T = the bar's thickness */
  .dock.bar{transform:none;font-size:13px}
  .tb{position:absolute;display:flex;align-items:center;box-sizing:border-box;pointer-events:auto;
      background:linear-gradient(#1d6fd6,#0b3a86);box-shadow:0 0 14px rgba(90,180,255,.5)}
  .dock.yatay .tb{left:0;right:0;bottom:0;height:var(--T);flex-direction:row;padding:0 8px;border-top:2px solid #a8dcff}
  .dock.dikey .tb{left:0;top:0;bottom:0;width:var(--T);flex-direction:column;padding:8px 0;border-right:2px solid #a8dcff}
  /* three cells, fixed proportions along the bar: floor 22 %, controls 56 %, cut 22 %; controls shrink to fit, nothing overlaps */
  .tb .mid{flex:0 0 56%;display:flex;align-items:center;justify-content:center;gap:6px;min-width:0;min-height:0;overflow:hidden}
  .dock.bar .mid .btn{flex:0 1 calc(var(--T) - 14px);min-width:0;min-height:0}
  .dock.yatay .mid .btn{height:auto;aspect-ratio:1;max-height:calc(var(--T) - 14px)}
  .dock.dikey .mid .btn{width:auto;aspect-ratio:1;max-width:calc(var(--T) - 14px)}
  .dock.bar .tb .end{flex:0 0 22%;display:flex;align-items:center;justify-content:center;min-width:0;min-height:0}
  .dock.yatay .tb .end:first-child{justify-content:flex-start}.dock.yatay .tb .end:last-child{justify-content:flex-end}
  .dock.dikey .tb .end:first-child{align-items:flex-start}.dock.dikey .tb .end:last-child{align-items:flex-end}
  .dock.dikey .tb .mid{flex-direction:column}
  .tb .end{position:relative}
  .dock.bar .cell{position:relative;left:auto;top:auto;width:calc(var(--T) - 14px);height:calc(var(--T) - 14px);border:2px solid #a8dcff;border-radius:8px;
                  background:linear-gradient(#1d6fd6,#0b3a86);padding:0}      /* the icon alone names the floor / the cut */
  .dock.bar .cell ha-icon{--mdc-icon-size:calc(var(--T) * .5);margin:0}
  .dock.bar .cell.floor{padding:0}
  .dock.bar .cell.open,.dock.bar .cell:hover{background:linear-gradient(#3b95f0,#1d6fd6)}
  .dock.bar .btn{position:relative;left:auto;top:auto;width:calc(var(--T) - 14px);height:calc(var(--T) - 14px);border-width:2px;flex:none}
  .dock.bar .btn ha-icon{--mdc-icon-size:calc(var(--T) * .44)}
  .flys{position:absolute;display:flex;gap:6px;z-index:5}
  .dock.yatay .flys{bottom:calc(100% + 8px);flex-direction:column-reverse}
  .dock.yatay .flys.f{left:0}
  .dock.dikey .flys{left:calc(100% + 8px);flex-direction:row}
  .dock.dikey .flys.f{top:0}
  .dock.bar .flys .cell{box-shadow:0 4px 10px rgba(0,0,0,.55)}
  .dock.bar .flys .cell.active{border-color:#ffd66b;color:#ffd66b}
  /* the view menu: --c steps away from its button, --r steps across (the choices of a view) */
  .dock.bar .flys.v{--w:calc(var(--T) - 14px);--h:calc(var(--T) - 14px);inset:0;display:block;pointer-events:none}
  .dock.bar .flys.v .cell{position:absolute;pointer-events:auto;width:var(--w);height:var(--h)}
  .dock.yatay .flys.v .cell{bottom:calc(100% + 8px + (var(--c) - 1) * (var(--h) + 6px));right:calc(var(--r) * (var(--w) + 6px))}
  .dock.dikey .flys.v .cell,.dock.iso .flys.v .cell{left:calc(100% + 8px + (var(--c) - 1) * (var(--w) + 6px));bottom:calc(var(--r) * (var(--h) + 6px));right:auto}
  .dock.bar .flys.v .cell.toggle.active{border-color:#b388ff;color:#e3d2ff;background:linear-gradient(#7446c8,#35206b)}
  .cell .dot{position:absolute;top:4%;right:4%;width:14%;aspect-ratio:1;border-radius:50%;background:#b388ff;border:1.5px solid #fff}
  .dock.iso .cell .dot{top:12%;right:5%}
  /* top / side bar (1.55.0): clock cell, a bridge with the expand button, family cell; the expanded panel holds the settings button and the messages */
  .hb{position:absolute;display:flex;align-items:center;box-sizing:border-box;pointer-events:auto;background:linear-gradient(#1d6fd6,#0b3a86);box-shadow:0 0 14px rgba(90,180,255,.5)}
  .dock.yatay .hb{left:0;right:0;top:0;height:var(--T);flex-direction:row;padding:0 8px;border-bottom:2px solid #a8dcff}
  .dock.dikey .hb{right:0;top:0;bottom:0;width:calc(var(--T) * 1.7);flex-direction:column;padding:8px 0;border-left:2px solid #a8dcff}
  .hb .bridge{flex:1;display:flex;align-items:center;justify-content:center;position:relative;min-width:0;min-height:0}
  .dock.yatay .hb .bridge:before{content:"";position:absolute;left:6px;right:6px;top:50%;height:4px;margin-top:-2px;border-radius:2px;background:#a8dcff;opacity:.55}
  .dock.dikey .hb .bridge:before{content:"";position:absolute;top:6px;bottom:6px;left:50%;width:4px;margin-left:-2px;border-radius:2px;background:#a8dcff;opacity:.55}
  .hb .xp{position:relative;width:calc(var(--T) - 14px);height:calc(var(--T) - 14px);border:2px solid #a8dcff;border-radius:50%;background:linear-gradient(#1d6fd6,#0b3a86);color:#fff;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center}
  .hb .xp ha-icon{--mdc-icon-size:calc(var(--T) * .5);transition:transform .15s}
  .hb .xp.on ha-icon{transform:rotate(180deg)}
  .dock.dikey .hb .xp ha-icon{transform:rotate(90deg)}
  .dock.dikey .hb .xp.on ha-icon{transform:rotate(-90deg)}
  .hb .hud,.hb .fam{position:relative;left:auto;top:auto;right:auto;bottom:auto;flex:none}
  .dock.bar .hud{width:auto;height:auto;min-width:0;padding:3px 10px;border:2px solid #a8dcff;border-radius:8px;-webkit-clip-path:none;clip-path:none;background:linear-gradient(#1d6fd6,#0b3a86);text-align:center}
  .dock.bar .hud .clock{font-size:calc(var(--T) * .42)}
  .dock.bar .hud .date{font-size:calc(var(--T) * .17);margin-top:0}
  .dock.bar .hud .title{display:none}
  .dock.bar .fam{display:flex;gap:6px;justify-content:center;align-items:center}
  .dock.dikey .fam{flex-direction:column}
  /* the clock cell and the family cell are the same size (three portraits wide), so the bridge between them and its button sit exactly in the middle */
  .dock.yatay .hb .hud,.dock.yatay .hb .fam{width:calc(var(--T) * 3 - 30px);min-width:calc(var(--T) * 3 - 30px)}
  .dock.dikey .hb .hud,.dock.dikey .hb .fam{height:calc(var(--T) * 3 - 30px);min-height:calc(var(--T) * 3 - 30px);justify-content:center}
  .dock.dikey .hb .hud{display:flex;flex-direction:column;justify-content:center}
  .dock.bar .fam .fc{position:relative;left:auto;top:auto;width:calc(var(--T) - 14px);height:calc(var(--T) - 14px);border-radius:50%;border:2px solid #a8dcff;box-sizing:border-box}
  .dock.bar .fam img{position:static;width:100%;height:100%;object-fit:cover;object-position:50% 20%}
  /* the expanded panel grows out of the bar (no gap): as wide as the bridge between the two cells, centred and symmetric */
  .xpanel{position:absolute;display:none;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:10px;box-sizing:border-box;pointer-events:auto;
          background:linear-gradient(#0b3a86,#051a40);border:2px solid #a8dcff;box-shadow:0 6px 16px rgba(0,0,0,.5);z-index:4}
  .xpanel.open{display:flex}
  .dock.yatay .xpanel{left:calc(8px + var(--T) * 3 - 30px);right:calc(8px + var(--T) * 3 - 30px);top:calc(var(--T) - 2px);border-top:0;border-radius:0 0 12px 12px;transform-origin:50% 0;animation:xpd .18s ease-out}
  .dock.dikey .xpanel{top:calc(8px + var(--T) * 3 - 30px);bottom:calc(8px + var(--T) * 3 - 30px);right:calc(var(--T) * 1.7 - 2px);border-right:0;border-radius:12px 0 0 12px;transform-origin:100% 50%;animation:xpr .18s ease-out;overflow:auto}
  @keyframes xpd{from{transform:scaleY(.05);opacity:.2}to{transform:none;opacity:1}}
  @keyframes xpr{from{transform:scaleX(.05);opacity:.2}to{transform:none;opacity:1}}
  .xpanel .inbox{position:static;display:flex;flex-direction:column}
  .xpanel .setbtn{position:relative;left:auto;top:auto;width:calc(var(--T) - 14px);height:calc(var(--T) - 14px);align-self:center;flex:none}
  /* ortho / custom (1.66.0): the old ortho layout in the auto bar's style: flat polygons (not rectangles) in the frame's corners, drawn by _isoFit:
     clock (upper left, lower right corner cut), floor / cut dock (lower left, slanted top edge, split in two taps), family (lower right, upper left corner cut) */
  .dock.iso .isosvg{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:visible;filter:drop-shadow(0 0 8px rgba(90,180,255,.5))}
  .dock.iso .tb,.dock.iso .hb{display:contents}
  .dock.iso .tb .mid{display:contents}
  .dock.iso .hb .bridge:before{display:none}
  .dock.iso .tb .mid .btn{position:absolute;flex:none}
  .dock.iso .tb .end{position:absolute;flex:none;display:block}
  .dock.iso .tb .end > .cell{position:absolute;left:0;top:0;width:100%;height:100%;border:0;border-radius:0;background:transparent;box-shadow:none;display:flex;flex-direction:column;
                           align-items:center;justify-content:center;text-align:center}      /* padding: _isoFit */
  .dock.iso .tb .end > .cell{white-space:nowrap}
  .dock.iso .tb .end > .cell.open,.dock.iso .tb .end > .cell:hover{background:rgba(160,215,255,.2)}
  .dock.iso .flys{left:0;right:auto;bottom:calc(100% + 8px)}
  .dock.iso .flys .cell{white-space:nowrap;flex:none;padding:0 4px}
  .dock.iso .flys.f .cell{width:var(--isowf,70px);min-width:0}
  .dock.iso .flys.v{--w:var(--isow,70px);--h:var(--isoh,38px)}
  .dock.iso .flys.v .cell{min-width:0;padding:0}
  .dock.iso .hb .bridge{position:absolute;flex:none;width:auto;height:auto}
  .dock.iso .hb .hud{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0;border:0;background:none;box-shadow:none}
  .dock.iso .hb .fam{position:absolute}
  .dock.iso .hb .hud,.dock.iso .hb .fam{min-width:0}      /* _isoFit sets the size: the bar's own minimum would push the content off centre */
  .dock.iso .xpanel{flex-direction:row;align-items:flex-start;justify-content:flex-start;gap:8px;padding:0;border:0;background:none;box-shadow:none;border-radius:0;animation:none;overflow:auto;transform:none}
  .xpanel .inbox{align-items:center}
  .xpanel .setbtn ha-icon{--mdc-icon-size:calc(var(--T) * .44)}
  .dock.bar .screen{display:none}
`;

const HOLD_MS = 500;
const KEY_CTL_MS = 15000, KEY_IDLE_MS = 60000;
// kiosk mode (the TV): the dashboard opened with ?kiosk; the remote control and its side panel exist only there
const kioskUrl = () => /[?&]kiosk(?:[=&]|$)/.test(location.search);
let KIOSK = kioskUrl();
const pad = (n) => String(n).padStart(2, "0");
// "HH:MM" of a moment in Home Assistant's time zone (hass.config.time_zone), not the browser's
const hhmm = (d, tz) => {
  d = d instanceof Date ? d : new Date(d);
  if (isNaN(d)) return null;
  try { return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d); }
  catch (e) { return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
};

class GungorsFloorCard extends HTMLElement {
  // ------------------------------------------------------------------ config (checked before the page loads)
  setConfig(config) {
    const err = (m) => { throw new Error("gungors-floor-card: " + m); };
    if (typeof config.sun !== "string" || !config.sun.startsWith("sun.")) err("'sun' is required: a sun entity (sun.sun)");
    const list = config.floors != null ? config.floors : [{ floor: config.floor, entities: config.entities }];
    if (!Array.isArray(list) || !list.length) err("'floors' must be a list of {floor, entities}");
    const floors = list.map((f, n) => {
      if (!f || typeof f !== "object" || !f.floor) err(`floors[${n}]: 'floor' is required (e.g. kat0)`);
      const ents = f.entities == null ? {} : f.entities;
      if (typeof ents !== "object" || Array.isArray(ents)) err(`${f.floor}: 'entities' must be a map: page entity -> settings (or none)`);
      const map = new Map(), fixed = new Map(), local = new Map();
      for (const [id, e] of Object.entries(ents)) {
        if (e === "none") { map.set(id, null); continue; }
        if (e && typeof e === "object" && e.entity === "none" && e.slider === true) {   // page-only, opened / closed by a tap
          if (e.color != null && !isColor(e.color)) err(`${f.floor}.${id}: color must be "#rrggbb"`);
          local.set(id, e);
          continue;
        }
        if (e && typeof e === "object" && e.entity === "none") {
          if (e.value != null) fixed.set(id, e.value);
          map.set(id, null);
          continue;
        }
        if (!e || typeof e !== "object" || typeof e.entity !== "string" || !e.entity.includes("."))
          err(`${f.floor}.${id}: give 'entity' (a Home Assistant entity id, or none with an optional value)`);
        if (e.color != null && !isColor(e.color)) err(`${f.floor}.${id}: color must be "#rrggbb"`);
        if (e.selectable != null && typeof e.selectable !== "boolean") err(`${f.floor}.${id}: selectable must be true or false`);
        map.set(id, e);
      }
      const rooms = f.rooms == null ? null : f.rooms;
      if (rooms != null) {
        if (typeof rooms !== "object" || Array.isArray(rooms)) err(`${f.floor}: 'rooms' must be a map: room -> {sun, covers}`);
        for (const [r, v] of Object.entries(rooms)) {
          if (!v || typeof v !== "object") err(`${f.floor}.rooms.${r}: give {sun, covers} (numbers)`);
          for (const [k, x] of Object.entries(v))
            if (!["sun", "covers"].includes(k) || typeof x !== "number") err(`${f.floor}.rooms.${r}.${k}: sun and covers are numbers`);
        }
      }
      for (const [id, e] of map) for (const w of ["tap", "hold"]) {
        const a = e && e[w + "_action"];
        if (a && a.action === "popup" && (!a.card || typeof a.card !== "object" || !a.card.type))
          err(`${f.floor}.${id}.${w}_action: a popup needs 'card': a Lovelace card config with a type`);
        if (a && a.action === "camera") for (const k of ["start", "stop"])
          if (a[k] != null && !(typeof a[k] === "string" && /^\w+\.\w+$/.test(a[k])))
            err(`${f.floor}.${id}.${w}_action.${k}: a service (domain.service)`);
      }
      for (const [id, e] of map) if (e && e.gain != null && typeof e.gain !== "number") err(`${f.floor}.${id}: gain must be a number`);
      const show = f.show == null ? {} : f.show;
      if (typeof show !== "object" || Array.isArray(show)) err(`${f.floor}: 'show' must be a map: decor -> true / false`);
      for (const [d, v] of Object.entries(show))
        if (typeof v !== "boolean" && !(typeof v === "string" && /^\w+\.\w+$/.test(v)))
          err(`${f.floor}.show.${d}: true, false or an entity (shown while it is on)`);
      if (f.vacuum_map != null && !(typeof f.vacuum_map === "string" && f.vacuum_map.startsWith("camera.")))
        err(`${f.floor}.vacuum_map: a camera entity (the vacuum's map)`);
      if (f.vacuum_opacity != null && !(typeof f.vacuum_opacity === "number" && f.vacuum_opacity >= 0 && f.vacuum_opacity <= 1)
          && !(typeof f.vacuum_opacity === "string" && /^\w+\.\w+$/.test(f.vacuum_opacity)))
        err(`${f.floor}.vacuum_opacity: a number 0-1 or an entity (e.g. an input_number 0-100 %)`);
      if (f.focus != null && typeof f.focus !== "string") err(`${f.floor}.focus: a page entity (e.g. salon_light)`);
      const programs = f.programs == null ? [] : f.programs;
      if (!Array.isArray(programs) || programs.length > 4 || programs.some((q) => !q || typeof q !== "object"
          || typeof q.entity !== "string" || !q.entity.startsWith("switch.")))
        err(`${f.floor}.programs: a list of up to 4 {entity: switch.x, name, icon}`);
      return { floor: String(f.floor), focus: f.focus || null, programs, map, fixed, local, rooms, show, vacuum: f.vacuum_map || null,
               vacuumOpacity: f.vacuum_opacity != null ? f.vacuum_opacity : null };
    });
    const colors = config.colors == null ? {} : config.colors;
    if (typeof colors !== "object" || Array.isArray(colors)) err("'colors' must be a map: page entity type (or other) -> \"#rrggbb\"");
    for (const [t, c] of Object.entries(colors)) if (!isColor(c)) err(`colors.${t} must be "#rrggbb"`);
    const lighting = config.lighting == null ? {} : config.lighting;
    if (typeof lighting !== "object" || (lighting.default != null && typeof lighting.default !== "number"))
      err("'lighting' must be {default: a number}");
    if (config.cut != null && !CUTS.includes(config.cut)) err("'cut' must be none, front or all");
    if (config.family != null && (!Array.isArray(config.family) || config.family.length > 3
        || config.family.some((f) => typeof (f && typeof f === "object" ? f.image : f) !== "string"
          || (f && typeof f === "object" && f.tap_action != null && typeof f.tap_action !== "object"))))
      err("'family' must be a list of up to 3 images (left, middle, top): a path or {image: path, tap_action}");
    const inbox = config.inbox == null ? [] : config.inbox;
    if (!Array.isArray(inbox) || inbox.some((m) => !m || typeof m.entity !== "string" || !m.entity.includes(".") || typeof m.label !== "string"
        || (m.on_state == null) === (m.not_state == null) || (m.on_state != null && !Array.isArray(m.on_state))
        || (m.not_state != null && !Array.isArray(m.not_state))))
      err("'inbox' must be a list of {entity, label, icon, on_state: [..] or not_state: [..], tap_action}");
    this._config = { base: "/local/gungors_floor/", dock_radius: 370, cut: "front", ...config };
    if (!this._cut) this._cut = CUTS.includes(savedCut()) ? savedCut() : this._config.cut;
    if (!this._config.base.endsWith("/")) this._config.base += "/";
    this._floors = floors;
    this._fi = Math.min(this._fi || 0, floors.length - 1);
    this._useFloor();
    if (this._frame) this._load();
  }

  // the floor shown now: its page id, page entity -> settings (null for none), fixed values of none entities
  _useFloor() {
    const f = this._floors[this._fi];
    this._floor = f.floor;
    this._focus = f.focus;
    this._programs = f.programs;
    this._map = f.map;
    this._fixed = f.fixed;
    this._local = f.local;
    this._rooms = f.rooms;
    this._show = f.show;
    this._vacuum = f.vacuum;
    this._vacuumOpacity = f.vacuumOpacity;
  }

  // next wall cut of the floor's renders (the page's "ready" cuts); kept in this browser
  _nextCut() {
    if (!this._page) return;
    const cuts = this._page.cuts, i = cuts.indexOf(this._cut);
    if (cuts.length < 2) return;
    this._setCut(cuts[(i + 1) % cuts.length]);
  }

  _setCut(c) {
    if (!this._page || c === this._cut) { this._fly = null; if (this._page) this._buildDock(); return; }
    this._fly = null;
    this._cut = c;
    try { localStorage.setItem(CUT_KEY, this._cut); } catch (e) { /* private mode: this session only */ }
    this._post({ gf: "cut", mode: this._cut });
    this._buildDock();                        // the button's icon (the page answers "ready" if the picture changes)
  }

  _nextFloor() {
    if (this._floors.length < 2 || !this._page) return;
    this._setFloor((this._fi + 1) % this._floors.length);
  }

  _setFloor(i) {
    this._fly = null;
    if (!this._page) return;
    if (i === this._fi) { this._buildDock(); return; }
    this._fi = i;
    this._useFloor();
    this._cam = 0;
    this._listSig = null;
    this._page = null;                        // until the page's "ready" for the new floor
    this._sent = {};
    this._fed = false;
    this._post({ gf: "floor", floor: this._floor });
  }

  getCardSize() { return 9; }
  getGridOptions() { return { columns: "full", min_rows: 6 }; }

  set hass(hass) {
    this._hass = hass;
    if (this._mockCards) for (const c of this._mockCards) c.hass = hass;
    if (!this._root) this._build();
    this._feed();
    this._renderList(false);
    this._progState();
    this._renderInbox(false);
    if (this._pop && this._pop.update) this._pop.update();
    if (this._pop && this._pop.card) this._pop.card.hass = hass;
    this._sideRender();
  }

  connectedCallback() {
    if (this._root && !this._clockTimer) this._clockTimer = setInterval(() => this._feed(), 15000);
  }

  _tz() { return (this._hass && this._hass.config && this._hass.config.time_zone) || undefined; }

  disconnectedCallback() { clearInterval(this._clockTimer); this._clockTimer = null; this._closePopup(); }

  // The card takes the screen below its top (a panel view: below the header); the picture keeps its
  // aspect ratio, grows until it meets the first edge of that area and stays centred in it (landscape
  // phone: full height, space left and right; portrait: full width, space above and below).
  _fit() {
    if (!this._card) return;
    const top = this.getBoundingClientRect().top + window.scrollY;
    const H = Math.max(200, Math.floor(this._vh() - Math.max(0, top) - this._bottomReserve()));
    const W = this.clientWidth || this._card.clientWidth;
    if (!W) return;
    const T = Math.max(52, Math.min(84, Math.round(Math.min(W, H) * 0.12)));
    const lay = this._layoutFor(W, H);
    const auto = this._layoutPref().v === "auto";
    // auto: the picture frame is the free area (the bar takes T on one axis, the clock/family strip the same on the other), the canvas fills it and the floor is fitted inside;
    // ortho / custom: the render's frame (aspect of the render), the canvas fills it
    let w, h = null;
    if (auto) { if (lay === "yatay") { w = W; h = H - 2 * T; } else { w = W - 2 * Math.round(T * 1.7); h = H; } }
    else { w = W; h = H; }       // ortho / custom: the whole card is the frame and the canvas fills it (the tilted bar lies over the picture)
    this._T = T; this._cw = W; this._ch = H;
    this._card.style.height = H + "px";
    this._wrap.style.width = Math.max(80, w) + "px";
    this._wrap.style.height = h == null ? "" : Math.max(80, h) + "px";
    const orient = W > H ? "landscape" : "portrait";
    if (orient !== this._orientSent) { this._orientSent = orient; this._post({ gf: "set-orient", value: orient }); }
    if (lay !== this._lay) { this._lay = lay; if (this._page) this._buildDock(); }
    this._fitDock();
  }

  // visible height: the smallest of the window, the visual viewport and the document (an Android system bar or a mobile
  // address bar must not push the card below the fold, which made the page scroll)
  _vh() {
    const vv = window.visualViewport, de = document.documentElement;
    return Math.min(window.innerHeight, vv ? vv.height + vv.offsetTop : 1e9, de && de.clientHeight ? de.clientHeight : 1e9);
  }

  // space kept free at the bottom: the system gesture/nav bar (safe-area inset, or the user's "alt boşluk" setting when larger)
  _bottomReserve() {
    if (!this._probe) {
      this._probe = document.createElement("div");
      this._probe.style.cssText = "position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom,0px);pointer-events:none;visibility:hidden";
      this._root.appendChild(this._probe);
    }
    const inset = this._probe.getBoundingClientRect().height || 0;
    const user = Number(this._saved().bottom) || 0;
    return Math.max(inset, user);
  }

  // the layout asked for: the dashboard URL (?layout=), else the settings popup's choice, else the card option; "auto" or none = auto
  _layoutPref() {
    let u = null;
    try { u = new URLSearchParams(location.search).get("layout"); } catch (e) { /* no URL */ }
    const pick = (v) => (typeof v === "string" && LAYOUT_ALIAS[v.toLowerCase()]) || null;
    const url = pick(u);
    if (url) return { v: url, url: true };
    return { v: pick(this._saved().layout) || pick(this._config && this._config.layout) || "auto", url: false };
  }

  _layoutFor(W, H) {
    if (this._layoutPref().v !== "auto") return "yatay";      // ortho / custom: the same bar layout, tilted onto the floor axes (see _fitDock)
    return W < H ? "yatay" : "dikey";       // portrait: bars above / below; landscape: bars at the sides
  }

  // the camera of the mode (the page keeps no camera options of its own any more)
  _applyMode() {
    this._ext = null;
    this._post({ gf: "set-view", value: { ...MODE_VIEW[this._layoutPref().v] } });
  }

  _relayout() { this._lay = ""; this._fit(); }

  // ------------------------------------------------------------------ page
  _build() {
    this._root = this.attachShadow({ mode: "open" });
    this._root.innerHTML = `<style>${CSS}</style>
      <ha-card><div class="err" hidden></div><div class="wrap"><iframe title="floor"></iframe><div class="dock"></div><div class="side"></div></div></ha-card>`;
    this._wrap = this._root.querySelector(".wrap");
    this._frame = this._root.querySelector("iframe");
    this._dock = this._root.querySelector(".dock");
    this._side = this._root.querySelector(".side");
    this._errBox = this._root.querySelector(".err");
    this._onMessage = (e) => { if (e.source === this._frame.contentWindow) this._message(e.data); };
    window.addEventListener("message", this._onMessage);
    this._card = this._root.querySelector("ha-card");
    this._ratio = 16 / 9;
    this._lay = "ortho";
    this._onResize = () => this._fit();
    window.addEventListener("resize", this._onResize);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", this._onResize);
    const ro = new ResizeObserver(() => this._fit());      // the host was inline (no size to observe): the sidebar opening or closing changed the width without a window resize
    ro.observe(this); ro.observe(this._card);
    new ResizeObserver(() => this._fitDock()).observe(this._wrap);
    requestAnimationFrame(() => this._fit());
    // remote: keys of this document and of the page's (focus may be in the iframe); a touch or click drops the pick
    const kd = (e) => this._key(e, true), ku = (e) => this._key(e, false), pd = (e) => this._keyDrop(e);
    const listen = (w) => { w.addEventListener("keydown", kd); w.addEventListener("keyup", ku); w.addEventListener("pointerdown", pd, true); };
    listen(window);
    this._frame.addEventListener("load", () => { try { listen(this._frame.contentWindow); } catch (e) { /* not the same origin */ } });
    this._load();
  }

  _load() {
    this._page = null;
    this._sent = {};
    this._fed = false;                        // first full feed not sent yet
    this._dock.classList.remove("shown");     // the dock waits for the page's "shown"
    const floors = this._floors.map((f) => encodeURIComponent(f.floor)).join(",");
    this._frame.src = this._config.base + "index.html?floors=" + floors + "&floor=" + encodeURIComponent(this._floor) +
      "&cut=" + encodeURIComponent(this._cut) + "&sky=1&t=" + Date.now();
  }

  // the dock's program buttons
  _progList() {
    return this._programs || [];
  }

  // saved settings (this browser): {view:{rotate,top,diag,lock}, gain:{sun,sky,indoor}, base, time}
  _saved() { try { return JSON.parse(localStorage.getItem("gungors-floor-settings")) || {}; } catch (e) { return {}; } }
  _save(fn) { try { const o = this._saved(); fn(o); localStorage.setItem("gungors-floor-settings", JSON.stringify(o)); } catch (e) { /* storage off */ } }
  _applySaved() {
    const o = this._saved(), num = (x) => typeof x === "number" && isFinite(x);
    this._applyMode();
    const lim = { sun: [0, 3], sky: [0, 3], indoor: [3, 10] };
    for (const r in lim) if (o.gain && num(o.gain[r])) this._post({ gf: "set-gain", role: r, value: Math.min(lim[r][1], Math.max(lim[r][0], o.gain[r])) });
    this._applySquares();
    this._applyCutgroup();
    if (num(o.base)) this._post({ gf: "set-base", value: Math.min(0.1, Math.max(0, o.base)) });
    if (num(o.time)) { this._timeOv = Math.min(24, Math.max(0, o.time)); this._post({ gf: "set", id: "time", value: String(Math.floor(this._timeOv)).padStart(2, "0") + ":" + String(Math.round((this._timeOv % 1) * 60) % 60).padStart(2, "0") }); }
  }
  // touch squares on small items: {min: draw other items only below this size (m; 0 = never), side: side of every square (m), alpha: fill}
  _squares() { const q = this._saved().sq || {}, n = (x, d) => (typeof x === "number" && isFinite(x) ? x : d); return { min: n(q.min, 0.5), side: n(q.side, 0.4), alpha: n(q.alpha, 0.32), border: q.border !== false }; }
  _applySquares() { this._post({ gf: "set-squares", ...this._squares() }); }
  _applyCutgroup() {
    const c = this._saved().cutgroup || {};
    this._post({ gf: "set-cutgroup", door: c.door || "none", wardrobe: c.wardrobe || "none" });
  }
  _resetSettings() {
    try { localStorage.removeItem("gungors-floor-settings"); } catch (e) { /* */ }
    this._post({ gf: "reset-view" });
    this._applyMode();
    this._post({ gf: "set-gain", role: "sun", value: 1 }); this._post({ gf: "set-gain", role: "sky", value: 3 }); this._post({ gf: "set-gain", role: "indoor", value: 3 });
    this._post({ gf: "set-base", value: null });
    this._post({ gf: "set-cutgroup", door: "none", wardrobe: "none" });
    this._applySquares();
    this._timeOv = null; this._sent.time = null; this._feed();
    this._post({ gf: "get-state" });
    this._relayout();
  }

  _post(msg) { if (this._frame && this._frame.contentWindow) this._frame.contentWindow.postMessage(msg, "*"); }

  _message(d) {
    if (!d || typeof d.gf !== "string") return;
    if (d.gf === "ready") {
      if (d.floor != null && d.floor !== this._floor) {
        // another floor: a page still loading from the floor before, or the page reopened on the floor of
        // its URL (the browser reloads the iframe when the view comes back): ask it for this card's floor
        this._post({ gf: "floor", floor: this._floor });
        return;
      }
      this._page = { W: d.W, H: d.H, settings: !!d.settings, entities: new Map(d.entities.map((e) => [e.id, e.type])),
                     cuts: Array.isArray(d.cuts) ? d.cuts : ["none"],
                     centres: new Map(d.entities.filter((e) => Array.isArray(e.box) && e.box[2] > e.box[0]).map((e) => {
                       const b = e.box, [sx, sy] = e.shift || [0, 0];
                       return [e.id, [(b[0] + b[2]) / 2 + sx, (b[1] + b[3]) / 2 + sy]];
                     })) };
      if (d.cut == null && this._cut !== "none") this._post({ gf: "cut", mode: this._cut });   // an older page
      this._sent = {};
      this._fed = false;
      this._linkSent = null;                  // a reloaded page has no link: send it again
      this._wrap.style.aspectRatio = d.W + " / " + d.H;
      this._ratio = d.W / d.H;
      this._orientSent = null;
      this._fit();
      this._hlSent = null;                    // a new page or floor glows nothing yet
      if (this._kz === "house" && !this._navigable().includes(this._kid)) this._kz = null;   // another floor
      this._buildDock();
      this._feed();
      if (d.settings) this._applySaved();
    } else if (d.gf === "extent") {            // the floor's shape on screen (free camera): the auto mode sizes its bars from it
      if (d.ratio > 0 && Math.abs(d.ratio / (this._ext || 1) - 1) > 0.01) { this._ext = d.ratio; if (this._layoutPref().v === "auto") this._relayout(); }
    } else if (d.gf === "state") {
      this._pstate = d;                       // answer to get-state: the settings popup shows it
      if (this._settingsRender) this._settingsRender();
    } else if (d.gf === "shown") {
      this._dock.classList.add("shown");
    } else if (d.gf === "tap" || d.gf === "hold") {
      this._run(d.id, d.gf);
    } else if (d.gf === "phase") {
      this._phase = d.phase;
      this._renderList(false);
    }
  }

  // configuration against the page and Home Assistant; null if all is well
  _errors() {
    const out = [], hass = this._hass, page = this._page;
    if (!hass.states[this._config.sun]) out.push(`sun: ${this._config.sun} is not in Home Assistant`);
    for (const [d, v] of Object.entries(this._show || {}))
      if (typeof v === "string" && !hass.states[v]) out.push(`show.${d}: ${v} is not in Home Assistant`);
    if (this._vacuum && !hass.states[this._vacuum]) out.push(`vacuum_map: ${this._vacuum} is not in Home Assistant`);
    for (const [id, e] of this._map) {
      const type = page.entities.get(id);
      if (!type) { out.push(`${id}: not an entity of the ${this._floor} page`); continue; }
      if (!e) {
        if (!this._fixed.has(id)) continue;
        const v = this._fixed.get(id);
        if (type === "cover" && !(Number.isInteger(v) && v >= 0 && v <= 100))
          out.push(`${id}: value of a cover is a position 0-100 (0 closed, 100 open), not ${JSON.stringify(v)}`);
        else if (type === "light" && !(Array.isArray(v) && v.length === 4 && v.every(Number.isFinite)
                                       && v.slice(0, 3).every((x) => x >= 0 && x <= 255) && v[3] >= 0 && v[3] <= 1))
          out.push(`${id}: value of a light is [r, g, b, intensity 0-1], not ${JSON.stringify(v)}`);
        else if (type === "valve" && v !== 0 && v !== 1)
          out.push(`${id}: value of a valve is 0 (closed) or 1 (open), not ${JSON.stringify(v)}`);
        else if (type === "climate" && !(typeof v === "string" && v.trim().split(/\s+/).length === 4))
          out.push(`${id}: value of a climate is "mode action current target" ("-" where unknown), not ${JSON.stringify(v)}`);
        else if (!INPUTS[type]) out.push(`${id}: a ${type} entity takes no value`);
        continue;
      }
      const domain = e.entity.split(".")[0];
      if (domainOf(type) !== domain && !(type === "cover" && NUMBER_DOMAINS.includes(domain)) && !(type === "light" && domain === "switch")) out.push(`${id}: a ${type} entity, ${e.entity} is a ${domain}`);
      else if (!hass.states[e.entity]) out.push(`${id}: ${e.entity} is not in Home Assistant (set it to none)`);
      if (e.humidity != null && (type !== "climate" || typeof e.humidity !== "string" || !hass.states[e.humidity]))
        out.push(`${id}: humidity is a sensor in Home Assistant, for a climate only (${e.humidity})`);
      if (e.motion != null && (type !== "camera" || typeof e.motion !== "string" || !hass.states[e.motion]))
        out.push(`${id}: motion is a binary sensor in Home Assistant, for a camera only (${e.motion})`);
    }
    for (const [id, e] of this._local) {
      const type = page.entities.get(id);
      if (!type) out.push(`${id}: not an entity of the ${this._floor} page`);
      else if (type !== "cover") out.push(`${id}: only a cover can be page-only (entity none with slider), not a ${type}`);
      else if (e.value != null && !(Number.isInteger(e.value) && e.value >= 0 && e.value <= 100))
        out.push(`${id}: value of a cover is a position 0-100 (0 closed, 100 open), not ${JSON.stringify(e.value)}`);
    }
    return out.length ? out : null;
  }

  _showErrors(list) {
    this._errBox.hidden = !list;
    this._wrap.hidden = !!list;
    if (list) this._errBox.textContent = "gungors-floor-card (" + this._floor + "):\n" + list.join("\n");
  }

  // Home Assistant state -> page inputs (only what changed is sent)
  _feed() {
    if (!this._page || !this._hass) return;
    const errors = this._errors();
    this._showErrors(errors);
    if (errors) return;
    const send = (id, msg) => {
      const key = JSON.stringify(msg);
      if (this._sent[id] === key) return;
      this._sent[id] = key;
      this._post(msg);
    };
    const tz = this._tz();
    if (this._timeOv == null) send("time", { gf: "set", id: "time", value: hhmm(new Date(), tz) });      // Home Assistant's local time
    const sa = this._hass.states[this._config.sun].attributes;
    const rise = sa.next_rising && hhmm(sa.next_rising, tz), set = sa.next_setting && hhmm(sa.next_setting, tz);
    if (rise && set) send("sun", { gf: "set", id: "sun", value: rise + " " + set });
    for (const [t, c] of Object.entries(this._config.colors || {})) send("color:" + t, { gf: "color", type: t, value: c });
    // lighting from this YAML over the page's settings.json: default, the floor's rooms, light gains
    const light = {}, def = (this._config.lighting || {}).default, gain = {};
    if (def != null) light.default = def;
    if (this._rooms) light.rooms = this._rooms;
    for (const [id, e] of this._map) if (e && e.gain != null) gain[id] = e.gain;
    if (Object.keys(gain).length) light.gain = gain;
    if (Object.keys(light).length) send("settings", { gf: "settings", value: light });
    for (const [d, v] of Object.entries(this._show || {}))   // decor: fixed, or while its entity is on
      send("show:" + d, { gf: "show", id: d, value: typeof v === "boolean" ? v : this._hass.states[v].state === "on" });
    if (this._vacuum)                                 // the vacuum map: when the settings say so
      send("vacuum", this._vacuumMapShown() ? this._vacuumMsg(this._hass.states[this._vacuum]) : { gf: "vacuum", src: null });
    for (const [id, e] of this._map) {
      if (!e) {                                       // none: its fixed value (if any), then background
        if (this._fixed.has(id)) send("value:" + id, { gf: "set", id, value: this._fixed.get(id) });
        send(id, { gf: "static", id });
        continue;
      }
      if (e.selectable === false) send("static:" + id, { gf: "static", id });   // background, but fed from Home Assistant
      else {
        if (e.color) send("color:" + id, { gf: "color", id, value: e.color });
        const state = this._hass.states[e.entity].state;
        send("available:" + id, { gf: "available", id, value: state !== "unavailable" && state !== "unknown" });
      }
      if (!INPUTS[this._page.entities.get(id)]) continue;   // other types take no input
      const v = this._value(id, e);
      if (v != null) send(id, { gf: "set", id, value: v });
      if (this._page.entities.get(id) === "cover") {      // moving: the page draws arrows on it
        const st = this._hass.states[e.entity].state;
        send("move:" + id, { gf: "move", id, value: st === "opening" || st === "closing" ? st : null });
      }
    }
    // lamps of the other floors: their light leaks into this floor (stairwell), the page needs their state under the lamp's page id
    this._floors.forEach((f, i) => {
      if (i === this._fi) return;
      for (const [id, e] of f.map) {
        const st = e && e.entity && e.entity.startsWith("light.") && this._hass.states[e.entity];
        if (!st) continue;
        const rgb = (st.attributes.rgb_color || [255, 255, 255]).slice(0, 3), b = st.attributes.brightness;
        send("leak:" + f.floor + ":" + id, { gf: "set", id, value: rgb.concat(st.state !== "on" ? 0 : b != null ? Math.round(b / 2.55) / 100 : 1) });
      }
    });
    for (const [id, e] of this._local) {                // page-only covers: their position from this browser
      if (e.color) send("color:" + id, { gf: "color", id, value: e.color });
      send("available:" + id, { gf: "available", id, value: true });
      send(id, { gf: "set", id, value: this._localValue(id) });
    }
    if (!this._fed) { this._fed = true; this._post({ gf: "fed" }); }   // first inputs are in: the page may show itself
    this._clock();
  }

  // the vacuum map shows while the floor's robot works; a press on its button holds until the robot next starts or ends
  _vacuumBusy() {
    return this._vacuums().some(({ e }) => VACUUM_WORKS.includes(this._hass.states[e.entity].state));
  }
  _vacuumMapShown() {
    const busy = this._vacuumBusy();
    if (this._vacuumPick && this._vacuumPick.busy !== busy) this._vacuumPick = null;
    return this._vacuumPick ? this._vacuumPick.on : busy;
  }
  _toggleVacuumMap() {
    this._vacuumPick = { on: !this._vacuumMapShown(), busy: this._vacuumBusy() };
    this._feed();
    this._buildDock();
  }

  // The map camera works its calibration out only when its picture is asked for (after a restart of Home Assistant it has
  // none): ask once per picture address, the state then comes with it.
  _wakeVacuumMap(picture) {
    if (this._vacuumWoken === picture) return;
    this._vacuumWoken = picture;
    fetch(picture).catch(() => { this._vacuumWoken = null; });
  }

  // the vacuum's map for the page: its picture, robot mm <-> map px, the no-go zones (robot mm) to cut out
  _vacuumMsg(st) {
    const a = st.attributes || {}, cal = a.calibration_points;
    if (st.state === "unavailable" || !a.entity_picture) return { gf: "vacuum", src: null };
    if (!Array.isArray(cal) || cal.length !== 3) { this._wakeVacuumMap(a.entity_picture); return { gf: "vacuum", src: null }; }
    const trim = [];
    for (const r of Object.values(a.rooms || {}))
      if (r && /^no ?go/i.test(String(r.custom_name || r.name || "")) && [r.x0, r.y0, r.x1, r.y1].every(Number.isFinite))
        trim.push([[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]]);
    for (const z of a.no_go_areas || [])
      if (z && [z.x0, z.y0, z.x1, z.y1, z.x2, z.y2, z.x3, z.y3].every(Number.isFinite))
        trim.push([[z.x0, z.y0], [z.x1, z.y1], [z.x2, z.y2], [z.x3, z.y3]]);
    const msg = { gf: "vacuum", src: a.entity_picture, calib: cal.map((c) => ({ vacuum: c.vacuum, map: c.map })), trim };
    const op = this._opacity();
    if (op != null) msg.opacity = op;
    return msg;
  }

  // the vacuum map's opacity 0-1: a number, or an entity's state (a % unit or a value over 1: 0-100)
  _opacity() {
    const o = this._vacuumOpacity;
    if (typeof o !== "string") return o;
    const st = this._hass.states[o], v = st ? parseFloat(st.state) : NaN;
    if (!Number.isFinite(v)) return null;
    const pct = (st.attributes || {}).unit_of_measurement === "%" || v > 1;
    return Math.min(1, Math.max(0, pct ? v / 100 : v));
  }

  // page-only cover: last position set in this browser, else its YAML value, else closed
  _localValue(id) {
    const k = this._floor + "." + id, mem = (this._lv || {})[k], v = mem != null ? mem : savedLocal(k);
    if (v != null && Number.isFinite(v)) return Math.max(0, Math.min(100, Math.round(v)));
    const e = this._local.get(id);
    return e.value != null ? e.value : 0;
  }

  _setLocal(id, pct) {
    const k = this._floor + "." + id;
    (this._lv = this._lv || {})[k] = pct;             // this session; the browser keeps it too where it can
    try { localStorage.setItem(LOCAL_KEY + k, String(pct)); } catch (e) { /* private mode: this session only */ }
    this._feed();
    this._renderList(true);
  }

  _value(id, e) {
    const st = this._hass.states[e.entity], type = this._page.entities.get(id);
    if (type === "light") {
      const rgb = (st.attributes.rgb_color || [255, 255, 255]).slice(0, 3);
      if (st.state !== "on") return rgb.concat(0);
      const b = st.attributes.brightness;
      return rgb.concat(b != null ? Math.round(b / 2.55) / 100 : 1);
    }
    if (type === "climate") {
      const a = st.attributes, n = (x) => (x == null || !Number.isFinite(Number(x)) ? "-" : Number(x));
      return [a.is_off === true ? "off" : st.state || "-", a.is_off === true ? "idle" : a.hvac_action || "-", n(a.current_temperature), n(a.temperature)].join(" ");
    }
    if (type === "valve") return st.state === "open" || st.state === "opening" ? 1 : 0;
    if (isNumberEntity(e.entity)) return numberPos(st);
    const pos = st.attributes.current_position;
    return pos != null ? pos : st.state === "closed" ? 0 : 100;
  }

  // ------------------------------------------------------------------ tap / hold -> the actions in YAML
  _run(id, which) {
    if (this._local.has(id)) {                        // page-only cover: a tap opens or closes it
      if (which === "tap") this._setLocal(id, this._localValue(id) > 0 ? 0 : 100);
      return;
    }
    const e = this._map.get(id);
    if (!e || e.selectable === false) return;         // not mapped (the page toggles it itself), none or not selectable
    const act = e[which + "_action"];
    if (!act || act.action === "none") return;
    if (navigator.vibrate) navigator.vibrate(which === "hold" ? 50 : 10);
    this._act(act, e);
  }

  // one action of YAML (an entity's tap / hold, a family portrait's tap); e: the entity it belongs to ({} for none)
  _act(act, e) {
    if (act.confirmation) {                           // ask first: the action runs only on Evet
      const c = act.confirmation, { confirmation, ...rest } = act;
      this._openConfirm(typeof c === "object" && c.text ? c.text : "Emin misin?", () => this._act(rest, e));
      return;
    }
    const fire = (type, detail) => this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
    switch (act.action) {
      case "toggle":
        this._hass.callService("homeassistant", "toggle", { entity_id: act.entity || e.entity });
        break;
      case "more-info":
        fire("hass-more-info", { entityId: act.entity || e.entity });
        break;
      case "perform-action":
      case "call-service": {
        const [domain, service] = (act.perform_action || act.service).split(".");
        this._hass.callService(domain, service, act.data || act.service_data || {}, act.target);
        break;
      }
      case "navigate":
        history.pushState(null, "", act.navigation_path);
        fire("location-changed", { replace: false });
        break;
      case "url":
        window.open(act.url_path, "_blank");
        break;
      case "popup":
        this._openPopup(act);
        break;
      case "camera":
        this._openCamera(act.entity || e.entity, act, act.title || e.name);
        break;
      default:
        console.warn("gungors-floor-card: unknown action " + act.action);
    }
  }

  // popup: a window over the screen holding the Lovelace card of the action
  async _openPopup(act) {
    this._closePopup();
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${POP_CSS}</style><div class="pop"><div class="box">
      <div class="head"><span></span><button title="close"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="body"></div></div></div>`;
    root.querySelector(".head span").textContent = act.title || "";
    const pop = { host, card: null, onKey: (e) => { if (e.key === "Escape") this._closePopup(); }, onClose: act.onClose };
    root.querySelector("button").addEventListener("click", () => this._closePopup());
    // a tap beside the window closes it, but only one that also started there: the click that ends the
    // tap opening the popup (the dock's screen acts on pointerup) lands on this backdrop and must not close it
    const back = root.querySelector(".pop");
    let downOnBack = false;
    let upOnBack = false;
    back.addEventListener("pointerdown", (e) => { downOnBack = e.target === e.currentTarget; upOnBack = false; });
    back.addEventListener("pointerup", (e) => { upOnBack = e.target === e.currentTarget; });
    back.addEventListener("click", (e) => { if (e.target === e.currentTarget && downOnBack && upOnBack) this._closePopup(); downOnBack = false; upOnBack = false; });
    window.addEventListener("keydown", pop.onKey);
    document.body.appendChild(host);
    this._pop = pop;
    if (act.render) { act.render(root.querySelector(".body"), pop); return; }
    if (act.camera) { this._cameraBody(pop, root.querySelector(".body"), act.camera, !!act.direct); return; }
    try {
      const helpers = await window.loadCardHelpers();
      if (this._pop !== pop) return;                  // closed while the helpers loaded
      pop.card = helpers.createCardElement(act.card);
      pop.card.hass = this._hass;
      root.querySelector(".body").appendChild(pop.card);
    } catch (e) {
      root.querySelector(".body").textContent = "popup card failed: " + e.message;
    }
  }

  // FloorplanNext settings (the page answers get-state; changes go to the page as set-view / set-gain / set, mock covers to Home Assistant)
  _openSettings() {
    this._post({ gf: "get-state" });
    let tab = "ayar";
    this._openPopup({ title: "Ayarlar", onClose: () => { this._settingsRender = null; },
      render: (body) => {
        const el = (tag, props = {}, kids = []) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
        const row = (label, ...ctl) => el("div", { className: "sr" }, [el("label", { textContent: label }), ...ctl]);
        const range = (min, max, step, val, fn, fmt) => {
          const r = el("input", { type: "range", min, max, step, value: val }), v = el("span", { className: "v", textContent: fmt(Number(val)) });
          r.oninput = () => { v.textContent = fmt(Number(r.value)); fn(Number(r.value)); };
          return [r, v];
        };
        const draw = () => {
          const S = this._pstate;
          const tabs = el("div", { className: "tabs" }, [["ayar", "Ayarlar"], ["mock", "Mock elemanlar"]].map(([k, t]) =>
            el("button", { textContent: t, className: tab === k ? "on" : "", onclick: () => { tab = k; draw(); } })));
          const out = [tabs];
          if (!S) out.push(el("div", { className: "msg", textContent: "…" }));
          else if (tab === "mock") {
            if (!S.mocks.length) out.push(el("div", { className: "msg", textContent: "Bu katta mock eleman yok." }));
            for (const m of S.mocks) {
              const e = this._map.get(m.id), ha = e && e.entity;
              if (!ha) {                                   // no Home Assistant entity: the page's own slider
                const [r, v] = range(0, 100, 1, m.value, (x) => this._post({ gf: "set", id: m.id, value: x }), (x) => Math.round(x) + "%");
                out.push(row(m.name, r, v)); continue;
              }
              // the entity's own Home Assistant card (tile with its slider; a hold opens the details)
              const holder = el("div", { className: "mockc" });
              // the popup lives on document.body, outside Home Assistant's element tree: its more-info events never reach the
              // dialog manager, so pass them on from the card itself
              holder.addEventListener("hass-more-info", (ev) => {
                ev.stopPropagation();
                this.dispatchEvent(new CustomEvent("hass-more-info", { detail: ev.detail, bubbles: true, composed: true }));
              });
              out.push(holder);
              window.loadCardHelpers().then((h) => {
                const dom = ha.split(".")[0];
                const card = h.createCardElement({ type: "tile", entity: ha, name: m.name, hide_state: false,
                  tap_action: { action: "more-info" }, hold_action: { action: "more-info" },
                  features: NUMBER_DOMAINS.includes(dom) ? [{ type: "numeric-input", style: "slider" }] : dom === "cover" ? [{ type: "cover-position" }] : [] });
                card.hass = this._hass; holder.appendChild(card);
                this._mockCards = (this._mockCards || []).filter((c) => c.isConnected).concat(card);
              }).catch(() => { holder.textContent = m.name + " (" + ha + ")"; });
            }
          } else {
            const gain = (label, role, min, max, step, fmt) => row(label, ...range(min, max, step, Math.min(max, Math.max(min, S.roleGain[role])), (x) => { this._save((o) => { (o.gain = o.gain || {})[role] = x; }); this._post({ gf: "set-gain", role, value: x }); }, fmt));
            const hh = this._timeOv != null ? this._timeOv : (S.time != null ? S.time : new Date().getHours() + new Date().getMinutes() / 60);
            const fmtH = (h) => String(Math.floor(h)).padStart(2, "0") + ":" + String(Math.round((h % 1) * 60) % 60).padStart(2, "0");
            out.push(el("div", { className: "sh", textContent: "Işık" }));
            out.push(row("taban ışık", ...range(0, 0.1, 0.002, Math.min(0.1, S.base != null ? S.base : 0.05), (x) => { this._save((o) => { o.base = x; }); this._post({ gf: "set-base", value: x }); }, (x) => x.toFixed(3))));
            out.push(row("saat", ...range(0, 24, 0.25, hh, (h) => { this._timeOv = h; this._save((o) => { o.time = h; }); this._post({ gf: "set", id: "time", value: fmtH(h) }); }, fmtH)));
            out.push(row("saat: şimdiki zaman", el("button", { textContent: "şimdi", onclick: () => { this._timeOv = null; this._save((o) => { delete o.time; }); this._sent.time = null; this._feed(); if (this._pstate) this._pstate.time = null; this._post({ gf: "get-state" }); draw(); } })));
            out.push(gain("güneş", "sun", 0, 3, 0.05, (x) => x.toFixed(2)), gain("kubbe", "sky", 0, 3, 0.05, (x) => x.toFixed(2)), gain("iç gün", "indoor", 3, 10, 0.1, (x) => x.toFixed(1)));
            out.push(el("div", { className: "sh", textContent: "Düzen" }));
            const pref = this._layoutPref(), sel = el("select", {}, LAYOUT_LABEL.map(([v, t]) => el("option", { value: v, textContent: t, selected: pref.v === v })));
            sel.disabled = pref.url;
            sel.onchange = () => { this._save((o) => { o.layout = sel.value; }); this._applyMode(); this._relayout(); };
            out.push(row("arayüz düzeni", sel));
            out.push(row("alt boşluk (telefon çubuğu)", ...range(0, 120, 4, Number(this._saved().bottom) || 0, (x) => { this._save((o) => { o.bottom = x; }); this._fit(); }, (x) => Math.round(x) + "px")));
            if (pref.url) out.push(el("div", { className: "sn", textContent: "Adres çubuğundaki ?layout= ayarı geçerli: " + pref.v }));
            out.push(el("div", { className: "sh", textContent: "Kesik modu" }));
            const cgSel = (label, key) => {
              const sel = el("select", {}, [["none", "olduğu gibi"], ["cut", "kes"], ["ghost", "saydam"]].map(([v, t]) =>
                el("option", { value: v, textContent: t, selected: ((this._saved().cutgroup || {})[key] || "none") === v })));
              sel.onchange = () => { this._save((o) => { (o.cutgroup = o.cutgroup || {})[key] = sel.value; }); this._applyCutgroup(); };
              return row(label, sel);
            };
            out.push(cgSel("kapılar", "door"), cgSel("gardıroplar", "wardrobe"));
            out.push(el("div", { className: "sn", textContent: "Duvar kesiği (ön kesik / hepsi) açıkken geçerli." }));
            const portraits = this._phonePortraits();
            if (portraits.length) {
              out.push(el("div", { className: "sh", textContent: "Telefonlar" }));
              const svcs = this._phoneServices();
              for (const [i, f] of portraits) {
                const yamlSvc = f.tap_action.data.variables.notify, cur = (this._saved().phones || {})[i] || yamlSvc;
                const name = /sercan/i.test(f.image) ? "Sercan" : /melike/i.test(f.image) ? "Melike" : "Portre " + (i + 1);
                const opts = Array.from(new Set([yamlSvc, cur, ...svcs]));
                const sel = el("select", {}, opts.map((v) => el("option", { value: v, textContent: v.replace(/^notify\.mobile_app_/, ""), selected: v === cur })));
                sel.onchange = () => { this._save((o) => { (o.phones = o.phones || {})[i] = sel.value; }); };
                out.push(row(name + " telefonu (portreye dokununca çalar)", sel));
              }
            }
            out.push(el("div", { className: "sh", textContent: "Dokunma kareleri" }));
            const sqRow = (label, key, min, max, step, fmt) => row(label, ...range(min, max, step, Math.min(max, Math.max(min, this._squares()[key])), (x) => { this._save((o) => { (o.sq = o.sq || {})[key] = x; }); this._applySquares(); }, fmt));
            out.push(sqRow("çiz: diğer nesneler bundan küçükse (0 = hiç)", "min", 0, 3, 0.05, (x) => x <= 0 ? "hiç" : x.toFixed(2) + " m"), sqRow("kare boyutu (hepsi aynı)", "side", 0.1, 1.5, 0.05, (x) => x.toFixed(2) + " m"), sqRow("kare saydamlığı (dolgu)", "alpha", 0, 1, 0.02, (x) => Math.round(x * 100) + "%"));
            const bd = el("input", { type: "checkbox", checked: this._squares().border });
            bd.onchange = () => { this._save((o) => { (o.sq = o.sq || {}).border = bd.checked; }); this._applySquares(); };
            out.push(row("kare sınırı (kapalıysa dolgu ve dokunma alanı yine aynı)", bd));
            out.push(el("div", { className: "sn", textContent: "Işık ve kamera hep çizilir; renk alana göre (ışık sarı, kamera yeşil). Büyük nesneler (çöp kutusu) zaten tıklanabilir." }));
            out.push(el("button", { className: "sbtn", textContent: "Varsayılan (tüm ayarlar)", onclick: () => this._resetSettings() }));
          }
          if (tab === "ayar" && S) {
            // group: every ".sh" header starts a collapsible section (the first one stays open; the open state is kept while the popup lives)
            const grouped = [out[0]]; let cur = null;
            this._grpOpen = this._grpOpen || { "Işık": true };
            for (const n of out.slice(1)) {
              if (n.className === "sh") {
                cur = el("details", { className: "grp", open: !!this._grpOpen[n.textContent] }, [el("summary", { textContent: n.textContent })]);
                const key = n.textContent; cur.addEventListener("toggle", () => { this._grpOpen[key] = cur.open; });
                grouped.push(cur);
              } else (cur || { append: (x) => grouped.push(x) }).append(n);
            }
            body.replaceChildren(...grouped); return;
          }
          body.replaceChildren(...out);
        };
        this._settingsRender = draw;
        draw();
      } });
  }

  // a confirmation window: text, Vazgeç and Evet (focused for the remote's OK); yes() runs on Evet
  _openConfirm(text, yes) {
    this._closePopup();
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${POP_CSS}</style><div class="pop"><div class="box" style="width:min(380px,calc(100vw - 24px))">
      <div class="head"><span></span></div><div class="ask"><p></p><button class="no">Vazgeç</button><button class="yes kf">Evet</button></div></div></div>`;
    root.querySelector(".ask p").textContent = text;
    const btns = [root.querySelector(".no"), root.querySelector(".yes")];
    const pop = { host, card: null, confirm: { i: 1, btns, yes },
                  onKey: (ev) => { if (ev.key === "Escape" && !KIOSK) this._closePopup(); } };
    btns[0].addEventListener("click", () => this._closePopup());
    btns[1].addEventListener("click", () => { this._closePopup(); yes(); });
    const back = root.querySelector(".pop");
    let downOnBack = false;                           // as in _openPopup: only a tap that started beside the window
    back.addEventListener("pointerdown", (ev) => { downOnBack = ev.target === ev.currentTarget; });
    back.addEventListener("click", (ev) => { if (ev.target === ev.currentTarget && downOnBack) this._closePopup(); downOnBack = false; });
    window.addEventListener("keydown", pop.onKey);
    document.body.appendChild(host);
    this._pop = pop;
  }

  _closePopup() {
    if (!this._pop) return;
    const pop = this._pop;
    window.removeEventListener("keydown", pop.onKey);
    clearTimeout(pop.timer);
    if (pop.drop) pop.drop();
    pop.host.remove();
    this._pop = null;
    if (pop.onClose) pop.onClose();
  }

  // live view of a camera: start its stream if it is not streaming, show it in a popup once it streams,
  // stop it again when the popup closes (only a stream this card started)
  _openCamera(entity, act, title) {
    const st = this._hass.states[entity];
    if (!st) return;
    // over the websocket, not hass.callService: a failure goes to the popup, not to a toast
    const call = (svc) => { const [d, s] = svc.split(".");
      return this._hass.callWS({ type: "call_service", domain: d, service: s, target: { entity_id: entity } }); };
    let start = null, stop = null;
    if (st.state !== "streaming") {
      const onOff = (st.attributes.supported_features || 0) & 1;    // CameraEntityFeature.ON_OFF
      start = act.start || (onOff ? "camera.turn_on" : null);
      if (start) stop = act.stop || (onOff ? "camera.turn_off" : null);
    }
    // stop only a stream that started: a failed start leaves nothing running (stopping it would fail too)
    let started = false;
    this._openPopup({ title: title || st.attributes.friendly_name || entity, camera: entity,
                      direct: !start && st.state !== "streaming",       // nothing to start: ask for the picture at once
                      onClose: stop ? () => { if (started) call(stop).catch(() => {}); } : null });
    const pop = this._pop;
    // a sleeping battery camera may miss the first start (Eufy gives up after 15 s): try once more
    const ok = () => { started = true; if (stop && this._pop !== pop) call(stop).catch(() => {}); };
    const bad = (e) => { if (this._pop === pop && pop.fail) pop.fail("the stream could not start" + (e && e.message ? ": " + e.message : "")); };
    if (start) call(start).then(ok, () => {
      if (this._pop !== pop) return;
      if (pop.retry) pop.retry();
      call(start).then(ok, bad);
    });
  }

  // popup body of a live view: a message until the camera streams, then its live picture
  _cameraBody(pop, body, entity, direct) {
    const msg = (t) => { body.innerHTML = `<div class="msg"></div>`; body.firstChild.textContent = t; };
    msg("starting the stream...");
    // camera_proxy / camera_proxy_stream of the camera, with its access token (it changes every few minutes)
    const api = (path) => {
      const s = this._hass.states[entity], m = s && /[?&]token=([^&]+)/.exec(s.attributes.entity_picture || "");
      const u = `/api/${path}/${entity}` + (m ? "?token=" + m[1] : "");
      const url = this._hass.hassUrl ? this._hass.hassUrl(u) : u;
      return url + (url.includes("?") ? "&" : "?") + "t=" + Date.now();      // never a cached answer
    };
    // The camera's video reaches its video server (Eufy: go2rtc) only seconds after the camera turns
    // "streaming", so Home Assistant's HLS player opened then stays blank. The picture is built from what
    // works once the video is there instead: camera_proxy frames (a Eufy camera that is not streaming gives an
    // encrypted thumbnail, not a JPEG), fetched one after the other. Next to them the MJPEG stream
    // (camera_proxy_stream) is opened hidden; once it draws a frame it replaces the frames.
    const frame = async () => {
      const r = await fetch(api("camera_proxy"), { cache: "no-store" });
      if (!r.ok) return null;
      const blob = await r.blob(), head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
      return head[0] === 0xff && head[1] === 0xd8 ? blob : null;
    };
    const streaming = () => { const s = this._hass.states[entity]; return !!s && (direct || s.state === "streaming"); };
    const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const show = async () => {
      pop.update = null;
      clearTimeout(pop.timer);
      msg("connecting to the camera...");
      const end = Date.now() + STREAM_WAIT_MS;
      let blob = null;
      while (this._pop === pop && streaming() && Date.now() < end && !blob) {
        try { blob = await frame(); } catch (e) { /* not ready yet */ }
        if (!blob) await sleep(1000);
      }
      if (this._pop !== pop) return;
      if (!blob) { msg(streaming() ? "no picture from the camera" : "the camera stopped streaming"); return; }
      body.innerHTML = `<img class="cam" alt=""><img class="cam" alt="" hidden>`;
      const [still, live] = body.querySelectorAll("img");
      let url = URL.createObjectURL(blob), isLive = false;
      still.src = url;
      pop.drop = () => { live.removeAttribute("src"); URL.revokeObjectURL(url); };
      // MJPEG: an <img> fires no load event per frame, so watch for its first frame (naturalWidth)
      let tries = 0;
      const open = () => {
        if (this._pop !== pop || isLive || ++tries > 5) return;
        live.src = api("camera_proxy_stream");
        const t0 = Date.now(), seen = () => {
          if (this._pop !== pop || isLive) return;
          if (live.naturalWidth > 0) { isLive = true; live.hidden = false; still.remove(); return; }
          if (Date.now() - t0 < 8000) setTimeout(seen, 250);
          else { live.removeAttribute("src"); setTimeout(open, 1000); }
        };
        seen();
      };
      live.onerror = () => { if (this._pop === pop && !isLive) { live.removeAttribute("src"); setTimeout(open, 2000); } };
      open();
      // frames until the stream draws, or the camera stops streaming
      while (this._pop === pop && !isLive && streaming()) {
        let next = null;
        try { next = await frame(); } catch (e) { /* skip this frame */ }
        if (this._pop !== pop || isLive) break;
        if (next) { URL.revokeObjectURL(url); url = URL.createObjectURL(next); still.src = url; }
        else await sleep(1000);
      }
      if (this._pop === pop && !isLive && !streaming()) msg("the camera stopped streaming");
    };
    pop.update = () => { const s = this._hass.states[entity]; if (s && (direct || s.state === "streaming")) show(); };
    pop.fail = (t) => { pop.update = null; clearTimeout(pop.timer); msg(t); };
    const wait = () => setTimeout(() => {
      if (this._pop !== pop || !pop.update) return;
      pop.update = null;
      msg("the camera did not start streaming");
    }, STREAM_WAIT_MS);
    pop.timer = wait();
    pop.retry = () => { clearTimeout(pop.timer); msg("waking the camera, trying again..."); pop.timer = wait(); };
    pop.update();
  }

  // ------------------------------------------------------------------ dock (quarter-disc control panel, bottom left)
  _buildDock() {
    // see DOCK: the floor button on the top edge, the cut button on the right edge, the modes along the slanted
    // edge (sun lowest), each 46 px inside its edge; floor and cut open their choices (up / right) when pressed
    if (this._lay && this._lay !== "ortho") { this._buildBar(); return; }
    const R = this._config.dock_radius, d = this._dock, H = this._page.H, g = this._dockGeo();
    d.classList.remove("bar", "yatay", "dikey"); d.style.left = "";
    this._mode = "camera";                      // the screen shows the floor's cameras; the mode buttons are gone (1.50.0)
    const progs = this._progList().map((q, i) => {
      const c = g.prog[i], on = this._hass && this._hass.states[q.entity] && this._hass.states[q.entity].state === "on";
      const nm = q.name || q.entity;
      return `<button class="btn prog${on ? " active" : ""}" data-mode="prog${i}" title="${nm}"
                style="left:${c[0] - 35}px;top:${c[1] - 35}px"><ha-icon icon="${q.icon || "mdi:play-circle"}"></ha-icon></button>`;
    }).join("");
    const btns = progs + DOCK_MODES.filter((m) => m.id === "floor" || m.id === "cut").map((m) => {
      const c = g.at[m.id];
      const isFloor = m.id === "floor", isCut = m.id === "cut";
      const single = isFloor ? this._floors.length < 2 : isCut ? this._page.cuts.length < 2
        : m.id === "camera" ? !this._cameras().length
        : m.id === "vacuum" && !this._vacuums().length;
      const icon = isFloor ? floorIcon(this._floor) : isCut ? CUT_ICON[this._cut] : m.icon;
      const title = isFloor ? this._floor + (single ? "" : " (next floor)") : isCut ? CUT_TITLE[this._cut]
        : m.id === "camera" ? "cameras" + (single ? ": none on this floor" : " (next camera)")
        : m.id === "vacuum" ? "vacuum" + (single ? ": none on this floor" : " (map)") : m.title;
      if (isFloor || isCut) {                                     // a cell in its corner, its choice in words
        const r = g.cell[m.id];
        const poly = r.pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",");
        return `<button class="cell ${m.id}${single ? " single" : ""}${this._fly === m.id ? " open" : ""}" data-mode="${m.id}" title="${title}"
                  style="${rectCss(r)};-webkit-clip-path:polygon(${poly});clip-path:polygon(${poly})"><ha-icon icon="${icon}"></ha-icon></button>`;
      }
      return `<button class="btn${single ? " single" : ""}" data-mode="${m.id}" title="${title}"
                style="left:${c[0] - 35}px;top:${c[1] - 35}px"><ha-icon icon="${icon}"></ha-icon></button>`;
    }).join("");
    const roofSvg = (r) => `<svg viewBox="0 0 ${r.w} ${r.h}" preserveAspectRatio="none"><defs><linearGradient id="gf-roof" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1d6fd6"/><stop offset="1" stop-color="#0b3a86"/></linearGradient></defs>
        <polygon points="1,${r.h - 1} ${r.w / 2},1 ${r.w - 1},${r.h - 1}"/></svg>`;
    const opts = this._flyOpts().map((o, i) => `<button class="cell opt${o.on ? " active" : ""}${o.roof ? " roof" : ""}" data-opt="${i}" title="${o.title}"
                style="${rectCss(o.r)}">${o.roof ? roofSvg(o.r) : ""}<ha-icon icon="${o.icon}"></ha-icon></button>`).join("");
    const fc = g.cell.floor, cc = g.cell.cut;
    // FloorplanNext settings: a right trapezoid in the screen's bottom right corner (1.53.7, inset in the screen outline in 1.53.8): its top side runs
    // parallel to the screen's slanted edge, a margin below it, its right side is at the screen's edge
    // (left of the cut cell), its bottom on the dock's bottom edge; the gear sits in its middle
    let gear = "";
    if (this._page && this._page.settings) {
      // inside the screen's outline by a margin: its slanted edge from (xa, y) down at DOCK.slope, its right edge at sw, its bottom at R
      const sc = g.screen, m = 8, topY = (x) => sc.y + Math.max(0, x - sc.xa) * sc.slope + m * 1.25;
      const xr = sc.x + sc.w - m, xl = Math.max(sc.x + m, xr - DOCK.cellW), yl = Math.min(R - 60, topY(xl)), yr = Math.min(R - 40, topY(xr));
      const w = Math.round(xr - xl), h = Math.round(R - yl), t = Math.round(yr - yl);
      const ix = Math.round(w / 2 - 19), iy = Math.round((t / 2 + h) / 2 - 19);
      gear = `<button class="setcell" title="Ayarlar" style="left:${Math.round(xl)}px;top:${Math.round(yl)}px;width:${w}px;height:${h}px"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><defs>
        <linearGradient id="gf-set" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d6fd6"/><stop offset="1" stop-color="#0b3a86"/></linearGradient></defs>
        <polygon points="1,1 ${w - 1},${t + 1} ${w - 1},${h - 1} 1,${h - 1}"/></svg><ha-icon icon="mdi:cog" style="left:${ix}px;top:${iy}px"></ha-icon></button>`;
    }
    const P = (r, i) => `${(r.x + r.pts[i][0]).toFixed(1)},${(r.y + r.pts[i][1]).toFixed(1)}`;
    const lines = `<path class="div" d="M${P(fc, 1)}L${P(fc, 2)}L${P(fc, 3)}M${P(cc, 0)}L${P(cc, 3)}L${P(cc, 2)}"/>`;
    const pts = (k) => g.poly.map(([x, y]) => `${(x * k).toFixed(1)},${(R - (R - y) * k).toFixed(1)}`).join(" ");
    d.style.width = g.W + "px"; d.style.height = R + "px";
    d.style.top = ((H - R) / H * 100) + "%";
    const hudClip = HUD_PTS.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",");
    const hudEdge = HUD_PTS.slice(1).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");   // no top / left line
    const clip = g.poly.map(([x, y]) => `${x}px ${y}px`).join(",");
    const ck = (KIOSK || (KIOSK = kioskUrl())) ? '<div class="ck"></div>' : "";   // the colour key's corner mark
    d.innerHTML = `<div class="disc" style="-webkit-clip-path:polygon(${clip});clip-path:polygon(${clip})"></div>
      <svg class="rim" viewBox="0 0 ${g.W} ${R}"><polygon points="${pts(1)}"/>${lines}</svg>${btns}${opts}
      <style>${g.rows}</style>
      <div class="screen" style="${rectCss(g.screen)};-webkit-clip-path:polygon(${g.screen.clip});clip-path:polygon(${g.screen.clip})">
        <svg class="sedge" viewBox="0 0 ${g.screen.w} ${g.screen.h}"><polyline points="${g.screen.edge}"/></svg><div class="list"></div></div>
      <div class="inbox"></div>${gear}
      <div class="hud" style="top:${R - H}px;left:0;width:${HUD.w}px;height:${HUD.h}px;-webkit-clip-path:polygon(${hudClip});clip-path:polygon(${hudClip})">
        <svg class="sedge" viewBox="0 0 ${HUD.w} ${HUD.h}"><polyline points="${hudEdge}"/></svg>
        <span class="clock"></span><span class="date"></span><span class="title"></span>${ck}</div>${this._famHtml(R)}${ck}`;
    this._wireDock(d);
    this._dockDone(d);
  }

  // the clicks of the dock's buttons (both layouts)
  _wireDock(d) {
    const gb = d.querySelector(".setcell, .setbtn");
    if (gb) gb.addEventListener("click", () => this._openSettings());
    d.querySelectorAll(".opt").forEach((b) => b.addEventListener("click", () => this._flyPick(+b.dataset.opt)));
    d.querySelectorAll(".fam .fc.act").forEach((c) => c.addEventListener("click", () => this._famTap(c)));
    d.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
      const fm = b.dataset.mode;
      if (fm.startsWith("prog")) {                                            // a program: its switch on = start, off = end this run
        const q = this._progList()[+fm.slice(4)];
        if (q && this._hass) this._hass.callService("switch", "toggle", { entity_id: q.entity });
        return;
      }
      if (fm === "floor" || fm === "cut" || fm === "view") {                  // open / close its choices
        if (b.classList.contains("single")) return;   // one floor / one cut: nothing to choose
        this._fly = this._fly === fm ? null : fm;
        this._viewOpen = null;                        // the view menu starts with its views alone
        const opts = this._flyOpts();
        this._flyI = opts.some((o) => o.toggle) ? 0 : Math.max(0, opts.findIndex((o) => o.on));   // the remote starts at what is chosen, among views at the first
        this._buildDock();
      }
    }));
  }

  // layouts yatay / dikey: one taskbar (floor cell, buttons, cut cell), the clock and the family in the far corners
  _buildBar() {
    const d = this._dock, lay = this._lay;
    d.classList.remove("yatay", "dikey"); d.classList.add("bar", lay);
    d.classList.toggle("iso", this._layoutPref().v !== "auto");
    d.style.top = ""; d.style.left = "";
    this._mode = "camera";
    const on = (id) => this._hass && this._hass.states[id] && this._hass.states[id].state === "on";
    const progs = this._progList().map((q, i) => `<button class="btn prog${on(q.entity) ? " active" : ""}" data-mode="prog${i}" title="${q.name || q.entity}">
        <ha-icon icon="${q.icon || "mdi:play-circle"}"></ha-icon></button>`).join("");
    const gear = this._page.settings ? '<button class="btn setbtn" title="Ayarlar"><ha-icon icon="mdi:cog"></ha-icon></button>' : "";
    const cell = (id) => {
      const isFloor = id === "floor";
      const single = isFloor ? this._floors.length < 2 : !this._views().length;
      const icon = isFloor ? floorIcon(this._floor) : VIEW_ICON;
      const title = isFloor ? this._floor + (single ? "" : " (next floor)") : "Görünüm";
      const opts = this._fly === id ? this._flyOpts().map((o, i) => `<button class="cell opt${o.on ? " active" : ""}${o.toggle ? " toggle" : ""}${o.open ? " open" : ""}"
          data-opt="${i}" title="${o.title}"${isFloor ? "" : ` style="--c:${o.at[0]};--r:${o.at[1]}"`}><ha-icon icon="${o.icon}"></ha-icon></button>`).join("") : "";
      const dot = !isFloor && this._views().some((v) => v.toggle && v.on) ? '<i class="dot"></i>' : "";
      return `<div class="end">${opts ? `<div class="flys ${isFloor ? "f" : "v"}">${opts}</div>` : ""}<button class="cell ${id}${single ? " single" : ""}${this._fly === id ? " open" : ""}"
          data-mode="${id}" title="${title}"><ha-icon icon="${icon}"></ha-icon>${dot}</button></div>`;
    };
    const imgs = (this._config.family || []).map((f) => (f && typeof f === "object" ? f.image : f));
    const fam = imgs.some((x) => x) ? `<div class="fam">${imgs.slice(0, 3).map((im, i) => im
      ? `<div class="fc${this._famAct(i) ? " act" : ""}" data-fam="${i}"><img src="${im}" alt=""></div>` : "").join("")}</div>` : '<div class="fam"></div>';      // without portraits the cell is still there (empty), so the bridge stays centred
    d.innerHTML = `${d.classList.contains("iso") ? '<svg class="isosvg"></svg>' : ""}<div class="tb">${cell("floor")}<div class="mid">${progs}</div>${cell("view")}</div>
      <div class="hb"><div class="hud"><span class="clock"></span><span class="date"></span><span class="title"></span></div>
        <div class="bridge"><button class="xp" title="Menü"><ha-icon icon="mdi:chevron-down"></ha-icon></button></div>${fam}</div>
      <div class="xpanel${this._xp ? " open" : ""}">${gear}<div class="inbox"></div></div>
      <div class="screen"><div class="list"></div></div>`;
    d.querySelector(".xp").addEventListener("click", () => { this._xp = !this._xp; d.querySelector(".xpanel").classList.toggle("open", this._xp); d.querySelector(".xp").classList.toggle("on", this._xp); });
    d.querySelector(".xp").classList.toggle("on", !!this._xp);
    this._wireDock(d);
    this._dockDone(d);
  }

  // after a dock (re)build, both layouts: the screen's hover / tap / hold, the clock, the list, the inbox
  _dockDone(d) {
    // the screen in the camera / vacuum mode: the camera's / vacuum's tap / hold actions, hover highlights it on the page
    const scr = d.querySelector(".screen"), room = () => this._selected();
    let timer = null, held = false;
    scr.addEventListener("mouseenter", () => { const r = room(); if (r) this._post({ gf: "highlight", id: r.id }); });
    scr.addEventListener("mouseleave", () => { clearTimeout(timer); this._post({ gf: "highlight", id: null }); });
    scr.addEventListener("pointerdown", () => {
      held = false;
      const r = room();
      if (r) timer = setTimeout(() => { held = true; this._run(r.id, "hold"); }, HOLD_MS);
    });
    scr.addEventListener("pointerup", () => { clearTimeout(timer); const r = room(); if (r && !held) this._run(r.id, "tap"); });
    scr.addEventListener("contextmenu", (ev) => { if (room()) ev.preventDefault(); });
    clearInterval(this._clockTimer);
    this._clockTimer = setInterval(() => this._feed(), 15000);          // the clock moves on without state changes
    this._clock();
    this._renderList(true);
    this._renderInbox(true);
    this._compass();
    this._fitDock();
    this._keyApply();
  }

  // the inbox: the messages whose entity is in the state asked for, newest (last in the YAML) at the top
  _inboxItems() {
    const st = (this._hass && this._hass.states) || {};
    return (this._config.inbox || []).filter((m) => {
      const e = st[m.entity];
      if (!e) return false;
      return m.on_state ? m.on_state.map(String).includes(e.state) : !m.not_state.map(String).includes(e.state);
    });
  }
  _renderInbox(force) {
    const box = this._dock && this._dock.querySelector(".inbox");
    if (!box || !this._hass) return;
    const all = this._inboxItems(), shown = all.slice(0, 3), more = all.length - shown.length;
    const sig = shown.map((m) => m.entity + m.label).join("|") + more;
    if (!force && sig === this._inboxSig) return;
    this._inboxSig = sig;
    const idx = (m) => this._config.inbox.indexOf(m);
    box.innerHTML = shown.map((m) => `<button class="msg" data-m="${idx(m)}"><ha-icon icon="${m.icon || "mdi:message-text"}"></ha-icon><b>${m.label}</b></button>`).join("")
      + (more > 0 ? `<span class="more">+${more}</span>` : "");
    box.querySelectorAll(".msg").forEach((b) => b.addEventListener("click", () => {
      const m = this._config.inbox[+b.dataset.m];
      if (m && m.tap_action) this._act(m.tap_action, { entity: m.entity });
    }));
  }

  // the program buttons light up while their switch is on
  _progState() {
    if (!this._dock || !this._hass) return;
    this._progList().forEach((q, i) => {
      const b = this._dock.querySelector(`[data-mode="prog${i}"]`), st = this._hass.states[q.entity];
      if (b) b.classList.toggle("active", !!st && st.state === "on");
    });
    const dot = !!this._dock.querySelector(".cell.view .dot"), on = this._views().some((v) => v.toggle && v.on);
    if (this._page && this._dock.querySelector(".cell.view") && dot !== on) this._buildDock();      // the robot started or ended
  }

  // the dock's outline (dock px, top left origin) and its buttons' centres
  _dockGeo() {
    const R = this._config.dock_radius, dy = R - DOCK.side, dx = dy / DOCK.slope, W = Math.round(DOCK.top + dx);
    const L = Math.hypot(dx, dy), u = [dx / L, dy / L], n = [-u[1], u[0]], at = {};
    const np = this._progList().length;
    const prog = this._progList().map((q, k) => {   // the floor's programs: evenly along the slanted edge, centred on it
      const t = L / 2 - 10 + (k - (np - 1) / 2) * DOCK.gap;     // a group in the middle of the edge, clear of the cells
      return [DOCK.top + u[0] * t + n[0] * 46, u[1] * t + n[1] * 46];
    });
    // the corner cells: bands along the top and the right edge (DOCK.cellH / cellW deep), cut off from the slanted
    // edge by mitres (the lines halving the corners' angles), like the corners of a frame; pts: in the cell's box
    const off = (b, s) => [DOCK.top + n[0] * b + u[0] * s, n[1] * b + u[1] * s];   // inside the slanted edge by b
    const mt = off(DOCK.cellH, DOCK.cellH * (1 - n[1]) / u[1]);                     // top mitre's inner end (y = cellH)
    const mx = W - DOCK.cellW, mb = off(DOCK.cellW, (mx - DOCK.top - n[0] * DOCK.cellW) / u[0]);  // right mitre's (x = mx)
    const cell = {
      floor: { x: 0, y: 0, w: DOCK.top, h: DOCK.cellH, pts: [[0, 0], [DOCK.top, 0], [mt[0], DOCK.cellH], [0, DOCK.cellH]] },
      cut: { x: mx, y: dy, w: DOCK.cellW, h: R - dy, pts: [[DOCK.cellW, 0], [DOCK.cellW, R - dy], [0, R - dy], [0, mb[1] - dy]] },
    };
    // the screen: all the room left, under the floor cell, beside the cut cell (SCREEN.pad apart), open to the
    // picture's left and bottom edges; its slanted edge (parallel to the dock's) runs from under the floor cell's
    // inner corner to beside the cut cell's, so the corners line up; its list rows end at that slant (row k: rm[k])
    const p = SCREEN.pad, sx = 0, sw = mx - p, ya = mb[1] - (sw - mt[0]) * DOCK.slope, sy = ya, sh = R - sy;
    const slantX = (y) => mt[0] + (y - sy) / DOCK.slope;
    const xa = mt[0], yb = mb[1];
    const sp = [[0, 0], [xa - sx, 0], [sw, Math.max(0, yb - sy)], [sw, sh], [0, sh]];
    let rows = "";
    for (let k = 0; k < 10; k++) {
      const rm = Math.max(0, Math.ceil(sx + sw - 8 - (slantX(sy + SCREEN.list + k * SCREEN.row) - 10)));
      if (rm) rows += `.list .row:nth-child(${k + 1}){margin-right:${rm}px}`;
    }
    const screen = { x: sx, y: sy, w: sw, h: sh, clip: sp.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(","),
      edge: sp.slice(0, 4).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "), xa, slope: DOCK.slope };   // no left / bottom line
    return { W, at, prog, cell, screen, rows, poly: [[0, 0], [DOCK.top, 0], [W, dy], [W, R], [0, R]] };
  }

  // the choices of the open floor / cut button: floors upwards from the floor button, cuts rightwards from the cut button
  _flyOpts() {
    if (!this._fly || !this._page) return [];
    if (this._fly === "view") return this._viewOpts();
    const g = this._dockGeo();
    if (this._fly === "floor") return this._floors.map((f, i) => {
      const roof = isRoof(f.floor), h = roof ? ROOF_H : 56;   // the roof: a taller triangle on the boxes below it
      return { v: i, on: i === this._fi, icon: floorIcon(f.floor), roof,
        title: f.floor, r: { x: 0, y: -i * 62 - 6 - h, w: DOCK.top, h } };
    });
    return this._page.cuts.map((c, i) => ({ v: c, on: c === this._cut, icon: CUT_ICON[c],
      title: CUT_TITLE[c], r: { x: g.W + 8 + i * 108, y: g.cell.cut.y, w: DOCK.cellW, h: DOCK.side } }));
  }

  // what changes how the house looks: views with choices (one of them is on) and views that go on and off
  _views() {
    if (!this._page) return [];
    const views = [];
    if (this._page.cuts.length > 1) views.push({ id: "cut", icon: CUT_ICON[this._cut], title: "Duvar kesiği",
      choices: this._page.cuts.map((c) => ({ icon: CUT_ICON[c], title: CUT_TITLE[c], on: c === this._cut, run: () => this._setCut(c) })) });
    if (this._vacuum) views.push({ id: "vacuum", icon: "mdi:robot-vacuum", title: "Robot haritası", toggle: true,
      on: this._vacuumMapShown(), run: () => this._toggleVacuumMap() });
    return views;
  }

  // the view menu's buttons with their places [steps away from the menu's button, steps across]: the views in a row, the
  // choices of the open one across it. A view that is alone shows its choices at once.
  _viewOpts() {
    const views = this._views();
    if (views.length === 1 && views[0].choices) return views[0].choices.map((c, i) => ({ ...c, at: [i + 1, 0] }));
    const row = views.map((v, i) => ({ ...v, at: [i + 1, 0], open: v.id === this._viewOpen,
      run: v.run || (() => { this._viewOpen = this._viewOpen === v.id ? null : v.id; this._buildDock(); }) }));
    return row.concat(views.flatMap((v, i) => v.choices && v.id === this._viewOpen ? v.choices.map((c, k) => ({ ...c, at: [i + 1, k + 1] })) : []));
  }

  // the remote in the view menu: the nearest button that way; -1: back over the menu's button; null: nothing there
  _viewStep([dx, dy]) {
    const opts = this._viewOpts(), from = opts[this._flyI].at, upwards = this._lay === "yatay" && !this._dock.classList.contains("iso");
    const [away, across] = upwards ? [-dy, -dx] : [dx, -dy];
    let best = null, least = Infinity;
    opts.forEach(({ at }, i) => {
      const a = at[0] - from[0], c = at[1] - from[1], along = a * away + c * across, aside = Math.abs(a * across) + Math.abs(c * away);
      if (along > 0 && along + 3 * aside < least) { best = i; least = along + 3 * aside; }
    });
    return best === null && (away < 0 || across < 0) ? -1 : best;
  }

  _flyPick(i) {
    const o = this._flyOpts()[i];
    if (!o) return;
    if (o.run) { o.run(); return; }
    if (this._fly === "floor") this._setFloor(o.v); else this._setCut(o.v);
  }

  // ------------------------------------------------------------------ remote (TV remote, keyboard)
  _key(ev, down) {
    if (!this.isConnected || !this._page || !this._hass) return;
    if (!KIOSK && !(KIOSK = kioskUrl())) return;    // not the kiosk: the remote is off
    const k = ev.key, back = k === "Escape" || k === "GoBack" || k === "BrowserBack";
    if (this._pop && this._pop.confirm) {             // a confirmation: left / right pick a button, OK presses it, back cancels
      const c = this._pop.confirm, okKey = k === "Enter" || k === " " || k === "Select";
      const side = k === "ArrowLeft" ? 0 : k === "ArrowRight" ? 1 : null;
      if (!(okKey || back || side != null || k === "ArrowUp" || k === "ArrowDown")) return;
      ev.preventDefault();
      if (!down || ev.repeat) return;
      if (back) this._closePopup();
      else if (okKey) c.btns[c.i].click();
      else if (side != null) { c.i = side; c.btns.forEach((b, j) => b.classList.toggle("kf", j === side)); }
      return;
    }
    if (this._pop) {                                  // a popup is open: back or OK closes it, other keys are its own
      const okKey = k === "Enter" || k === " " || k === "Select";
      if (down && !ev.repeat && (back || okKey)) { ev.preventDefault(); this._closePopup(); }
      return;
    }
    const path = ev.composedPath ? ev.composedPath() : [];
    if (path.some((n) => n && n.tagName && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || /DIALOG/.test(n.tagName) || n.isContentEditable)))
      return;                                         // a text field or a Home Assistant dialog has the keys
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    const colour = COLOUR_KEYS[k] || COLOUR_CODES[ev.keyCode];
    if (colour) {                                     // red: the dock, green: the clock, yellow: the family, blue: the side panel
      ev.preventDefault();
      if (down && !ev.repeat) this._keyFocus(colour);
      return;
    }
    const ok = k === "Enter" || k === " " || k === "Select";
    if (this._kCtl) {                                 // the side panel has the control
      if (!(dir || ok || back)) return;
      ev.preventDefault();
      if (!down || (ev.repeat && !dir)) return;
      if (back || dir && dir[1]) this._kCtl = false;  // back (Fully may keep it) or up / down: control back to the house
      else if (ok) this._sideToggle();
      else if (dir[0]) this._sideStep(dir[0]);
      this._keyApply();
      return;
    }
    const floorKey = k === "ChannelUp" || k === "ChannelDown" || k === "PageUp" || k === "PageDown";
    if (!down && ok && this._kFlyUp) { ev.preventDefault(); this._kFlyUp = false; return; }   // the OK that picked a choice
    if (down && this._fly && this._kz === "dock" && (dir || ok || back)) {   // floor / cut choices open: walk them, OK picks
      ev.preventDefault();
      if (ev.repeat && !dir) return;
      if (this._fly === "view" && dir) {
        const to = this._viewStep(dir);
        if (to === -1) this._fly = null;
        else if (to !== null) this._flyI = to;
        this._buildDock();
        return;
      }
      const n = this._flyOpts().length, step = !dir ? 0 : this._fly === "floor" ? -dir[1] : dir[0];
      if (ok) { this._kFlyUp = true; this._flyPick(this._flyI); }
      else if (back || !step || this._flyI + step < 0) this._fly = null;   // back, across or before the first: closed
      else this._flyI = Math.min(n - 1, this._flyI + step);
      this._buildDock();
      return;
    }
    if (!down) {                                      // key up: only OK's, a tap unless it became a hold
      const p = this._kPress;
      if (ok && p) { ev.preventDefault(); this._kPress = null; clearTimeout(p.timer); if (!p.held) this._keyAct(p, "tap"); }
      return;
    }
    if (back) {                                       // back: out of the dock, else drop the pick; nothing picked: not ours
      if (!this._kz) return;
      ev.preventDefault();
      this._kz = this._kz !== "house" && this._navigable().includes(this._kid) ? "house" : null;
      this._keyApply();
      return;
    }
    if (!dir && !ok && !floorKey) return;
    ev.preventDefault();
    if (ev.repeat && !dir) return;                    // a held OK: one press (its hold runs from the timer)
    if (floorKey) { this._nextFloor(); return; }
    if (ok) {
      const t = this._keyTarget();
      if (!t) return;
      const p = { ...t, held: false };
      if (t.id) p.timer = setTimeout(() => { p.held = true; this._keyAct(p, "hold"); }, HOLD_MS);
      this._kPress = p;
      return;
    }
    const nav = this._navigable();
    if (this._kz === "fam") {                         // the family panel: walk its portraits (left, middle, top)
      const cells = this._famCells(), i = cells.indexOf(this._kf), step = dir[0] || -dir[1];
      if (i + step >= 0 && i + step < cells.length) this._kf = cells[i + step];
      else if (step < 0) { this._keyHome(nav); if (!nav.length) this._kz = null; }   // before the first: the house
    } else if (this._kz === "dock") {
      const items = this._dockKeys(), i = Math.max(0, items.indexOf(this._kd));
      if (dir[1]) this._kd = items[Math.min(items.length - 1, Math.max(0, i - dir[1]))];   // up: round the edges, up
      else if (dir[0] > 0 && nav.length) {                                                // right: back to the house
        this._kz = "house";
        this._kid = this._keyStart(nav);
      }
    } else if (this._kz !== "house" || !nav.includes(this._kid)) {   // the first arrow: the house pick (_keyStart)
      if (nav.length) { this._kz = "house"; this._kid = this._keyStart(nav); }
      else { this._kz = "dock"; this._kd = this._keyDockStart(); }
    } else {
      const next = this._keyStep(nav, this._kid, dir);
      if (next) this._kid = next;
      else if (dir[0] < 0 || dir[1] > 0) { this._kz = "dock"; this._kd = this._keyDockStart(); }   // left / down past the house: the dock
    }
    this._keyApply();
  }

  // entities the remote can pick on the floor shown: on the picture, with a tap or hold action (page-only covers too)
  _navigable() {
    const out = [];
    if (!this._page || !this._page.centres || !this._hass) return out;
    for (const id of this._page.centres.keys()) {
      if (this._local.has(id)) { out.push(id); continue; }
      const e = this._map.get(id);
      if (!e || e.selectable === false || !this._hass.states[e.entity]) continue;
      if ([e.tap_action, e.hold_action].some((a) => a && a.action && a.action !== "none")) out.push(id);
    }
    return out;
  }

  // the entity nearest the middle of all of them, or the bottom-left corner (coming back from the dock)
  _keyNearest(nav, where) {
    const c = nav.map((id) => this._page.centres.get(id)), xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
    const t = where === "corner" ? [Math.min(...xs), Math.max(...ys)]
      : [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    let best = nav[0], bd = Infinity;
    nav.forEach((id, n) => { const d = Math.hypot(c[n][0] - t[0], c[n][1] - t[1]); if (d < bd) { bd = d; best = id; } });
    return best;
  }

  // the next entity in a direction: ahead of the one picked (within about 70 degrees), near and close to the line
  _keyStep(nav, from, dir) {
    const [cx, cy] = this._page.centres.get(from);
    let best = null, bs = Infinity;
    for (const id of nav) {
      if (id === from) continue;
      const [x, y] = this._page.centres.get(id), vx = x - cx, vy = y - cy;
      const along = vx * dir[0] + vy * dir[1], side = Math.abs(vx * dir[1] - vy * dir[0]);
      if (along <= 0 || side > along * 3) continue;
      const sc = along + 2 * side;
      if (sc < bs) { bs = sc; best = id; }
    }
    return best;
  }

  // what OK acts on: the entity picked, the dock screen's room / camera / vacuum, or a dock button
  _keyTarget() {
    if (this._kz === "house") return this._kid ? { id: this._kid } : null;
    if (this._kz === "fam") return this._famAct(this._kf) ? { fam: this._kf } : null;
    if (this._kz !== "dock") return null;
    if (this._kd === "screen") { const r = this._selected(); return r ? { id: r.id } : null; }
    return { mode: this._kd };
  }

  _keyAct(p, which) {
    if (p.id && which === "hold" && this._kz === "house") {   // a long OK: the side panel's control, where the type has one
      const i = this._sideCtl();
      if (i && i.ctl) { this._kCtl = true; this._keyApply(); return; }
    }
    const e = p.id && this._map.get(p.id), act = e && e[which + "_action"];
    if (act && act.action === "more-info") return;    // Home Assistant's dialog: the remote could not close it (Fully keeps back)
    if (p.fam != null) {                              // a family portrait: its tap action, short or long OK
      const c = this._dock.querySelector(`.fam .fc[data-fam="${p.fam}"]`);
      if (c) this._famTap(c);
    } else if (p.id) this._run(p.id, which);
    else {
      const b = this._dock.querySelector(`[data-mode="${p.mode}"]`);
      if (b) b.click();
    }
    this._keyApply();
  }

  // a colour key: move the remote's focus to its corner (red the dock, green the clock, yellow the family panel,
  // blue the side panel's control); the same key again: back to the house, where its pick was
  _keyFocus(colour) {
    const nav = this._navigable();
    clearTimeout(this._kPress && this._kPress.timer);
    this._kPress = null;
    if (this._fly) { this._fly = null; this._buildDock(); }
    const here = { red: this._kz === "dock", green: this._kz === "hud", yellow: this._kz === "fam", blue: !!this._kCtl }[colour];
    this._kCtl = false;
    const fam = colour === "yellow" && this._famCells();
    if (here || (fam && !fam.length)) this._keyHome(nav);   // again (or no family shown): the house
    else if (colour === "red") { this._kz = "dock"; this._kd = this._keyDockStart(); }
    else if (colour === "green") this._kz = "hud";
    else if (fam) { this._kz = "fam"; if (!fam.includes(this._kf)) this._kf = fam.filter((i) => this._famAct(i)).concat(fam)[0]; }
    else {
      this._keyHome(nav);
      this._keyApply();                               // the panel follows the pick before its control is taken
      this._kCtl = this._kz === "house" && !!(this._sideCtl() || {}).ctl;
    }
    this._keyApply();
  }

  // the pick into the house (see _keyStart); nothing to pick: no pick
  _keyHome(nav) {
    if (!nav.length) { this._kz = null; return; }
    this._kz = "house";
    this._kid = this._keyStart(nav);
  }

  // where the house pick starts: the entity picked last (back from a menu), else the floor's focus, else the middle
  _keyStart(nav) {
    if (nav.includes(this._kid)) return this._kid;
    if (this._focus && nav.includes(this._focus)) return this._focus;
    return this._keyNearest(nav, "middle");
  }

  // where the dock pick starts: its button picked last, else the floor button
  _keyDockStart() {
    return this._dockKeys().includes(this._kd) ? this._kd : "floor";
  }
  // the remote's walk through the dock: the screen, the cut cell, the program buttons (lowest first), the floor cell
  _dockKeys() {
    return ["screen", "view", ...this._progList().map((q, i) => "prog" + i).reverse(), "floor"];
  }

  // the family portraits shown (indices of famGeo's cells), none while the panel is hidden (sun mode)
  _famCells() {
    if (this._mode === "sun") return [];
    return (this._config.family || []).map((f, i) => (f ? i : -1)).filter((i) => i >= 0).slice(0, 3);
  }

  // e: the pointerdown; one on a floor / cut choice or on the floor / cut cell leaves the choices to its click
  // (a rebuild here would remove the pressed button before its click)
  _keyDrop(e) {
    const path = e && e.composedPath ? e.composedPath() : [];
    const own = path.some((n) => n.classList && (n.classList.contains("opt")
      || (n.dataset && ["floor", "cut", "view"].includes(n.dataset.mode))));
    if (this._fly && !own) { this._fly = null; if (this._page) this._buildDock(); }
    if (!this._kz) return;
    this._kz = null;
    this._kCtl = false;
    this._keyApply();
  }

  // the pick shown: a white ring on the dock's button / screen, a glow on the page (the entity, or the screen's room)
  _keyApply() {
    if (!this._dock) return;
    // idle: the panel's control ends after KEY_CTL_MS, the pick after KEY_IDLE_MS without a key (the TV goes back to just showing)
    clearTimeout(this._kIdle);
    if (this._kz) this._kIdle = setTimeout(() => {
      if (this._kCtl) { this._kCtl = false; this._keyApply(); } else this._keyDrop();
    }, this._kCtl ? KEY_CTL_MS : KEY_IDLE_MS);
    if (this._kz !== "house" || this._kCtl && !(this._sideCtl() || {}).ctl) this._kCtl = false;
    if (this._kid !== this._sideId) { this._kCtl = false; this._sideId = this._kid; this._sidePending = null; }
    this._sideRender();
    const fly = this._fly && this._kz === "dock";
    this._dock.querySelectorAll("[data-mode], .screen").forEach((el) =>
      el.classList.toggle("kf", this._kz === "dock" && !fly && (el.dataset.mode || "screen") === this._kd));
    this._dock.querySelectorAll(".opt").forEach((el) => el.classList.toggle("kf", fly && +el.dataset.opt === this._flyI));
    const hud = this._dock.querySelector(".hud"), fam = this._dock.querySelector(".fam");
    if (hud) hud.classList.toggle("kf", this._kz === "hud");
    if (fam) {
      fam.classList.toggle("kf", this._kz === "fam");
      fam.querySelectorAll(".fc").forEach((c) => c.classList.toggle("kf", this._kz === "fam" && +c.dataset.fam === this._kf));
    }
    let hl = null;
    if (this._kz === "house") hl = this._kid;
    else if (this._kz === "dock" && this._kd === "screen") { const r = this._selected(); hl = r ? r.id : null; }
    if (hl === (this._hlSent || null)) return;
    this._hlSent = hl;
    this._post({ gf: "highlight", id: hl });
  }

  // ------------------------------------------------------------------ side panel (the entity picked with the remote)
  // the entity picked in the house: {id, type, e (YAML), st (state; null for a page-only cover)}, else null
  _sideItem() {
    if (this._kz !== "house" || !this._kid || !this._page || !this._hass) return null;
    const id = this._kid, type = this._page.entities.get(id);
    if (this._local.has(id)) return { id, type: "cover", e: this._local.get(id), st: null };
    const e = this._map.get(id), st = e && this._hass.states[e.entity];
    return st ? { id, type, e, st } : null;
  }

  // what the panel shows and what its control does, per type; human words, no technical attributes
  _sideInfo(it) {
    const { id, type, e, st } = it, a = st ? st.attributes : {}, hass = this._hass;
    const na = st && (st.state === "unavailable" || st.state === "unknown");
    const pend = this._sidePending && Date.now() - this._sidePending.t < 4000 ? this._sidePending.v : null;
    const call = (d, s, data) => hass.callService(d, s, { entity_id: e.entity, ...data });
    const pct = (v) => "%" + Math.round(v);
    const info = { kind: "cihaz", icon: "mdi:information-outline", color: OTHER_COLOR, on: !na, word: na ? "ulaşılamıyor" : st ? st.state : "", value: "", bar: null };
    if (type === "light") {
      const sw = e.entity.startsWith("switch.");     // a switch on a light page entity (a desk: a plug): on / off, no dimming
      const dims = !sw && (!Array.isArray(a.supported_color_modes) || a.supported_color_modes.some((m) => m !== "onoff"));
      const own = st.state === "on" ? (a.brightness == null ? 100 : Math.round(a.brightness / 2.55)) : 0;
      if (pend != null && (pend === 0 ? st.state === "off" : st.state === "on" && Math.abs(own - pend) <= 1)) this._sidePending = null;
      const v = na ? 0 : pend != null ? pend : own, rgb = Array.isArray(a.rgb_color) ? a.rgb_color : null;
      return { kind: "lamba", svg: BULB, color: rgb ? `rgb(${rgb.join(",")})` : "#ffc35a", on: v > 0, word: na ? "ulaşılamıyor" : v > 0 ? "açık" : "kapalı",
        value: v > 0 && dims ? pct(v) : "—", bar: dims ? v : null, adj: "parlaklık", okWord: "aç/kapa", ctl: !na,
        step: dims ? (d) => { const n = Math.max(0, Math.min(100, Math.round((v + d * 10) / 10) * 10)); if (n === v) return;
          this._sidePending = { v: n, t: Date.now() }; n ? call("light", "turn_on", { brightness_pct: n }) : call("light", "turn_off"); } : null,
        ok: () => { this._sidePending = null; call(sw ? "switch" : "light", st.state === "on" ? "turn_off" : "turn_on"); } };
    }
    if (type === "cover") {
      const local = !st, num = !local && isNumberEntity(e.entity);
      const own = local ? this._localValue(id) : num ? numberPos(st) : a.current_position != null ? a.current_position : st.state === "closed" ? 0 : 100;
      if (pend != null && Math.abs(own - pend) <= 1) this._sidePending = null;
      const v = na ? 0 : pend != null ? pend : own, moving = st && (st.state === "opening" || st.state === "closing");
      const hasPos = local || num || a.current_position != null;
      const set = (n) => { this._sidePending = { v: n, t: Date.now() };
        if (local) this._setLocal(id, n); else if (num) call(e.entity.split(".")[0], "set_value", { value: n }); else if (hasPos) call("cover", "set_cover_position", { position: n }); else call("cover", n ? "open_cover" : "close_cover"); };
      return { kind: local ? "kapı" : "perde", icon: v > 0 ? "mdi:window-shutter-open" : "mdi:window-shutter", color: "#5fb4ff", on: v > 0,
        word: na ? "ulaşılamıyor" : moving ? (st.state === "opening" ? "açılıyor" : "kapanıyor") : v >= 100 ? "açık" : v <= 0 ? "kapalı" : "kısmen açık",
        value: na ? "—" : pct(v), bar: v, adj: "pozisyon", okWord: moving ? "dur" : v > 0 ? "kapat" : "aç", ctl: !na,
        step: (d) => { const n = hasPos ? Math.max(0, Math.min(100, Math.round((v + d * 10) / 10) * 10)) : d > 0 ? 100 : 0; if (n !== v) set(n); },
        ok: () => { if (moving) call("cover", "stop_cover"); else set(v > 0 ? 0 : 100); } };
    }
    if (type === "climate") {
      const cur = Number(a.current_temperature), lo = Number(a.min_temp) || 5, hi = Number(a.max_temp) || 30, step = Number(a.target_temp_step) || 0.5;
      const own = Number(a.temperature);
      if (pend != null && Math.abs(own - pend) < step / 2) this._sidePending = null;
      const t = pend != null ? pend : own, off = st.state === "off" || a.is_off === true, heating = !off && a.hvac_action === "heating";
      const deg = (x) => (Number.isFinite(x) ? (Math.round(x * 10) / 10).toFixed(1) + "°" : "—");
      const modes = Array.isArray(a.hvac_modes) ? a.hvac_modes : ["heat", "off"];
      return { kind: "ısıtma", icon: heating ? "mdi:radiator" : off ? "mdi:radiator-off" : "mdi:radiator", color: heating ? "#ff7a45" : CLIMATE_COLOR, on: !na && !off,
        word: na ? "ulaşılamıyor" : off ? "kapalı" : (heating ? "ısıtıyor" : "bekliyor") + (Number.isFinite(t) ? " · hedef " + deg(t) : ""),
        value: deg(cur), bar: !off && Number.isFinite(t) ? Math.max(0, Math.min(100, (t - lo) / (hi - lo) * 100)) : null,
        adj: "hedef ±" + step, okWord: off ? "aç" : "kapat", ctl: !na,
        step: off || !Number.isFinite(t) ? null : (d) => { const n = Math.max(lo, Math.min(hi, Math.round((t + d * step) / step) * step));
          if (n === t) return; this._sidePending = { v: n, t: Date.now() }; call("climate", "set_temperature", { temperature: n }); },
        ok: () => { this._sidePending = null; call("climate", "set_hvac_mode", { hvac_mode: off ? (modes.find((m) => m !== "off") || "heat") : "off" }); } };
    }
    if (type === "valve") {
      const open = st.state === "open" || st.state === "opening";
      return { kind: "sulama", icon: open ? "mdi:sprinkler-variant" : "mdi:sprinkler", color: "#4fc3f7", on: open,
        word: na ? "ulaşılamıyor" : open ? "sulanıyor" : "kapalı", value: "", bar: null, okWord: open ? "kapat" : "aç", ctl: !na,
        ok: () => call("valve", open ? "close_valve" : "open_valve") };
    }
    if (type === "camera") {
      const ms = e.motion && hass.states[e.motion], live = st.state === "streaming";
      return { kind: "kamera", icon: "mdi:cctv", color: OTHER_COLOR, on: !na,
        word: na ? "ulaşılamıyor" : ms && ms.state === "on" ? "hareket var" : live ? "canlı" : "hazır", value: "", bar: null };
    }
    if (type === "vacuum") {
      const W = { cleaning: "temizliyor", docked: "şarjda", returning: "eve dönüyor", paused: "duraklatıldı", idle: "bekliyor", error: "hata" };
      const busy = st.state === "cleaning" || st.state === "returning";
      return { kind: "süpürge", icon: "mdi:robot-vacuum", color: "#b388ff", on: busy, word: na ? "ulaşılamıyor" : W[st.state] || st.state, value: "", bar: null,
        okWord: st.state === "cleaning" ? "eve gönder" : "başlat", ctl: !na,
        ok: () => call("vacuum", st.state === "cleaning" ? "return_to_base" : "start") };
    }
    if (!na) {                                        // anything else: its state as Home Assistant words it, with its unit
      const u = a.unit_of_measurement;
      info.word = "durum";
      info.value = st.state + (u ? " " + u : "");
      if (info.value.length > 10) { info.word = st.state; info.value = ""; }
    }
    return info;
  }

  // a name for people: the YAML name, else Home Assistant's, else the page id; snake_case ids lose their type and get a capital
  _sideName(it) {
    let n = (it.e && it.e.name) || (it.st && it.st.attributes.friendly_name) || it.id;
    if (/_/.test(n) && !/\s/.test(n)) {
      n = n.replace(/_(light|lamp|cover|blind|climate|thermostat|camera|kamera|valve|vacuum)$/i, "").replace(/_/g, " ");
      n = n.charAt(0).toLocaleUpperCase("tr-TR") + n.slice(1);
    }
    return n;
  }

  _sideCtl() { const it = this._sideItem(); return it ? this._sideInfo(it) : null; }

  _sideStep(d) { const i = this._sideCtl(); if (i && i.ctl && i.step) i.step(d); }

  _sideToggle() { const i = this._sideCtl(); if (i && i.ctl && i.ok) i.ok(); }

  _sideRender() {
    const el = this._side;
    if (!el) return;
    const it = this._hass && this._sideItem();
    if (!it) { el.classList.remove("on"); this._sideSig = null; return; }
    const i = this._sideInfo(it), name = this._sideName(it), ctl = !!this._kCtl && !!i.ctl;
    const fl = /^kat(\d+)$/i.test(this._floor) ? "Kat " + this._floor.slice(3) : this._floor;
    const color = (it.e && it.e.color) || i.color;
    const sig = JSON.stringify([it.id, name, fl, i.kind, i.icon, i.svg ? 1 : 0, color, i.on, i.word, i.value, i.bar, ctl, i.adj, i.okWord, !!i.step]);
    el.classList.add("on");
    if (sig === this._sideSig) return;
    this._sideSig = sig;
    el.classList.toggle("off", !i.on);
    el.classList.toggle("ctl", ctl);
    el.style.setProperty("--lc", color);
    el.style.setProperty("--b", (i.bar || 0) + "%");
    const stroke = ctl ? "#ffd66b" : "#a8dcff", W = SIDE.w, H = SIDE.h;
    const k = (t) => `<span class="k">${t}</span>`;
    const hint = ctl
      ? (i.step ? `<div>${k("◀")}${k("▶")}${i.adj}</div>` : "") + (i.ok ? `<div>${k("OK")}${i.okWord}</div>` : "") + `<div>${k("▲")}${k("▼")}bitir</div>`
      : (this._sideTapWord(it) ? `<div>${k("OK")}${this._sideTapWord(it)}</div>` : "") + (i.ctl ? `<div>uzun ${k("OK")}kontrol</div>` : "");
    el.innerHTML = `<div class="bg"></div>
      <svg class="edge" viewBox="0 0 ${W} ${H}"><polyline points="1.5,0 1.5,${SIDE.y} ${SIDE.x},${H - 1.5} ${W},${H - 1.5}"
        fill="none" stroke="${stroke}" stroke-width="${ctl ? 3 : 2}" style="filter:drop-shadow(0 0 ${ctl ? 9 : 5}px ${stroke})"/></svg>
      <div class="ico">${i.svg ? `<svg viewBox="0 0 24 24"><path d="${i.svg}"/></svg>` : `<ha-icon icon="${i.icon}"></ha-icon>`}</div>
      <div class="name"></div><div class="sub">${fl} · ${i.kind}</div>
      <div class="w">${i.word}</div><div class="v">${i.value}</div>
      ${i.bar != null ? `<div class="bar"><div class="fill"></div><div class="knob"></div></div>
      <div class="arr" style="left:76px">◀</div><div class="arr" style="right:4px">▶</div>` : ""}
      <div class="hint">${hint}</div><div class="ck"></div>`;
    el.querySelector(".name").textContent = name;
  }

  // what a short OK does on the entity picked (its tap action), in words
  _sideTapWord(it) {
    if (!it.st) return "aç/kapa";
    const a = it.e.tap_action && it.e.tap_action.action;
    return a === "toggle" ? "aç/kapa" : a === "camera" ? "canlı izle" : a === "popup" ? "göster" : a && a !== "more-info" && a !== "none" ? "çalıştır" : "";
  }

  // cameras of the camera mode: the floor's page cameras mapped to Home Assistant, in the order of the YAML
  _cameras() {
    if (!this._page || !this._hass) return [];
    const out = [];
    for (const [id, e] of this._map)
      if (e && e.selectable !== false && this._page.entities.get(id) === "camera" && this._hass.states[e.entity]) out.push({ id, e });
    return out;
  }

  // the camera the camera mode shows now (null: the floor has none)
  _camera() {
    const list = this._cameras();
    if (!list.length) return null;
    if (!(this._cam < list.length)) this._cam = 0;
    return list[this._cam];
  }

  // robot vacuums of the vacuum mode: the floor's page vacuums mapped to Home Assistant, in the order of the YAML
  _vacuums() {
    if (!this._page || !this._hass) return [];
    const out = [];
    for (const [id, e] of this._map)
      if (e && e.selectable !== false && this._page.entities.get(id) === "vacuum" && this._hass.states[e.entity]) out.push({ id, e });
    return out;
  }

  // the vacuum the vacuum mode shows now (null: the floor has none)
  _vacuumSel() {
    const list = this._vacuums();
    if (!list.length) return null;
    if (!(this._vac < list.length)) this._vac = 0;
    return list[this._vac];
  }

  // the entity the screen stands for: the camera (camera) or the vacuum (vacuum mode), else null
  _selected() {
    if (this._mode === "camera") return null;      // 1.51.0: the dock's screen shows the inbox, no camera rows and no link line
    return this._mode === "camera" ? this._camera()
      : this._mode === "vacuum" ? this._vacuumSel() : null;
  }

  // the page's link line from the screen to the room / camera shown, else none
  _link() {
    const r = this._selected(), H = this._page.H;
    const g = this._dockGeo(), S = g.screen, R = this._config.dock_radius;
    const rect = [S.x, H - R + S.y, S.x + S.w, H - R + S.y + S.h];
    // the screen lies inside the dock, so the line leaves from the dock's outline (its edges inside the picture)
    const poly = g.poly.map(([x, y]) => [Math.round(x * 10) / 10, Math.round((H - R + y) * 10) / 10]);
    const msg = r ? { gf: "link", id: r.id, rect, poly } : { gf: "link", id: null };
    const key = JSON.stringify(msg);
    if (key === this._linkSent) return;
    this._linkSent = key;
    this._post(msg);
  }

  // the page's qibla compass (bottom right) shows while the sun mode is on
  // the family panel bottom right (config family); hidden in the sun mode, where the page draws its compass there
  _famHtml(R) {
    const imgs = (this._config.family || []).map((f) => (f && typeof f === "object" ? f.image : f));
    if (!imgs.length) return "";
    const g = famGeo(), P = (q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`;
    const cells = g.cells.map((c, i) => {
      if (!imgs[i]) return "";
      const clip = c.pts.map((q) => `${q[0].toFixed(1)}px ${q[1].toFixed(1)}px`).join(",");
      const act = this._famAct(i) ? " act" : "";
      return `<div class="fc${act}" data-fam="${i}" style="-webkit-clip-path:polygon(${clip});clip-path:polygon(${clip})"><img src="${imgs[i]}" alt=""
                style="${rectCss({ x: c.box.x.toFixed(1), y: c.box.y.toFixed(1), w: c.box.w.toFixed(1), h: c.box.h.toFixed(1) })}"></div>`;
    }).join("");
    return `<div class="fam${this._mode === "sun" ? " off" : ""}" style="left:${this._page.W - g.W}px;top:${R - g.H}px;width:${g.W}px;height:${g.H}px;-webkit-transform:scale(${FAM.scale});transform:scale(${FAM.scale});-webkit-transform-origin:100% 100%;transform-origin:100% 100%">${cells}
      <svg viewBox="0 0 ${g.W} ${g.H}"><polyline points="${g.edge.map(P).join(" ")}"/><path d="${g.div.map(([a, b]) => `M${P(a)}L${P(b)}`).join("")}"/></svg>${KIOSK ? '<div class="ck"></div>' : ""}</div>`;
  }

  _famAct(i) {
    const f = (this._config.family || [])[i], a = f && typeof f === "object" && f.tap_action;
    if (!(a && a.action && a.action !== "none")) return null;
    const ph = (this._saved().phones || {})[i];          // settings: which phone this portrait rings (replaces the YAML's notify target)
    if (ph && a.data && a.data.variables && a.data.variables.notify) return { ...a, data: { ...a.data, variables: { ...a.data.variables, notify: ph } } };
    return a;
  }

  // the phones a portrait can ring: the companion apps' notify services; the portraits that ring a phone (YAML: data.variables.notify)
  _phonePortraits() {
    return (this._config.family || []).map((f, i) => [i, f]).filter(([, f]) => f && typeof f === "object" && f.tap_action && f.tap_action.data && f.tap_action.data.variables && f.tap_action.data.variables.notify);
  }
  _phoneServices() {
    const n = (this._hass && this._hass.services && this._hass.services.notify) || {};
    return Object.keys(n).filter((k) => /^mobile_app_/.test(k)).sort().map((k) => "notify." + k);
  }

  // a tap on a family portrait: its tap_action; the portrait dims for a moment as feedback
  _famTap(cell) {
    const act = this._famAct(+cell.dataset.fam);
    if (!act || !this._hass) return;
    if (navigator.vibrate) navigator.vibrate(10);
    cell.classList.add("ring");
    setTimeout(() => cell.classList.remove("ring"), 600);
    this._act(act, {});
  }

  _compass() {
    const f = this._dock && this._dock.querySelector(".fam");
    if (f) f.classList.toggle("off", this._mode === "sun");
    this._post({ gf: "compass", value: this._mode === "sun" });
  }

  _fitDock() {
    if (!this._page) return;
    const d = this._dock;
    // the one bar layout (top bar: clock, expand button, family; bottom bar: floor, cut): auto shows it flat over the card; ortho / custom lay the same
    // box on the floor axes (shear 0.707, as the render's floor edges), in the lower left of the frame
    if (this._lay && this._lay !== "ortho") {
      d.style.setProperty("--T", (this._T || 56) + "px");
        d.style.left = -(((this._cw || 0) - this._wrap.clientWidth) / 2) + "px";
        d.style.top = -(((this._ch || 0) - this._wrap.clientHeight) / 2) + "px";
        d.style.width = (this._cw || 0) + "px"; d.style.height = (this._ch || 0) + "px";
        d.style.transform = "none";
      if (d.classList.contains("iso")) this._isoFit(this._cw || 0, this._ch || 0);
    } else d.style.transform = `scale(${this._wrap.clientWidth / this._page.W})`;
    this._side.style.transform = `scale(${this._wrap.clientWidth / SIDE.ref})`;
  }

  // ortho / custom dock (1.67.0): flat polygons on the card's corners (W x H px), one slope (the floor edge, 0.707) for every slanted edge:
  // clock (upper left, its flat bottom edge ends where the dock's flat top ends), dock = KAT end + band (program buttons) + ÖN KESİK end box,
  // family (lower right, its left edge rises to the level of the ÖN KESİK box top, then slants up).
  // The dock is one bar bent twice: outside its border it is --T thick everywhere (KAT end, band, ÖN KESİK end), as the auto bar, and
  // each bend is cut on its bisector. What a cell holds is centred on the cell's own shape (its centroid), not on the box around it
  _isoFit(W, H) {
    const d = this._dock, svg = d.querySelector(".isosvg");
    if (!svg || !W || !H) return;
    const s = (this._T || 56) / 52, k = Math.tan(Math.PI / 6), m = 6;      // every slanted edge of the bent panel: 30 degrees
    const line = 3, t = (this._T || 56) - line;      // border width; the bar's thickness between the middles of its two borders
    const cw = 150 * s, ch = 58 * s, a = 55 * s;      // a: the KAT end's upper edge, so that its button is about as wide as it is high; the clock above ends with it
    const bot = H - m, fx = W - m - cw;
    const dw = Math.min(a + 160 * s, fx - 2 * m - 6), xr = m + dw;
    const top = bot - ((xr - m - a) * k + ch), xa = m + a - t * Math.tan(Math.PI / 12), xl = xr - t;      // inner corners of the two bends
    const upper = (x) => top + (x - m - a) * k, lower = (x) => top + t + (x - xa) * k;
    const P = (pts) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const ax = m + a, crise = 32 * s, crun = crise / k, rx = ax + crun;
    const clock = [[m, m], [rx, m], [rx, m + ch - crise], [ax, m + ch], [m, m + ch]];
    const frise = 26 * s, frun = frise / k, fl = bot - ch, ft = fl - frise;
    const fam = [[fx, bot], [fx, fl], [fx + frun, ft], [W - m, ft], [W - m, bot]];
    const kat = [[m, top], [m + a, top], [xa, top + t], [m, top + t]];
    const box = [[xl, lower(xl)], [xr, upper(xr)], [xr, bot], [xl, bot]];
    const bar = [[m, top], [m + a, top], [xr, upper(xr)], [xr, bot], [xl, bot], [xl, lower(xl)], [xa, top + t], [m, top + t]];
    const inner = [[m, top + t], [xa, top + t], [xl, lower(xl)], [xl, bot], [m, bot]];       // starts exactly where the bar ends (same edge)
    // inner buttons: the end pieces inset by 7 px (convex quads), like the auto bar's buttons inside the bar
    const inset = (poly, dd) => { const D = Array.isArray(dd) ? dd : poly.map(() => dd); return inset1(poly, D); };
    const inset1 = (poly, D) => { const n = poly.length, ar = poly.reduce((t, [x, y], q) => t + x * poly[(q + 1) % n][1] - poly[(q + 1) % n][0] * y, 0), sg = ar > 0 ? 1 : -1;
      const ln = poly.map(([x1, y1], q) => { const [x2, y2] = poly[(q + 1) % n], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy); return [x1 - dy / L * sg * D[q], y1 + dx / L * sg * D[q], dx, dy]; });
      return ln.map((l, q) => { const pl = ln[(q + n - 1) % n], den = pl[2] * l[3] - pl[3] * l[2], t = ((l[0] - pl[0]) * l[3] - (l[1] - pl[1]) * l[2]) / den; return [pl[0] + pl[2] * t, pl[1] + pl[3] * t]; }); };
    // the edge of each inner button that faces the band (KAT: right face, ÖN KESİK: top) runs right under the panel's own border, up to its corners; the other sides keep the 7 px inset
    const katB = inset(kat, [7 * s, 3 * s, 7 * s, 7 * s]), boxB = inset(box, [3 * s, 7 * s, 7 * s, 7 * s]);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = `<defs><linearGradient id="gfi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d6fd6"/><stop offset="1" stop-color="#0b3a86"/></linearGradient></defs>
      <polygon points="${P(inner)}" fill="#051a40" stroke="#a8dcff" stroke-width="${line}" stroke-linejoin="round"/>
      <g stroke="#a8dcff" stroke-width="${line}" stroke-linejoin="round" fill="url(#gfi)"><polygon points="${P(clock)}"/><polygon points="${P(fam)}"/><polygon points="${P(bar)}"/></g>
      <g stroke="#a8dcff" stroke-width="2" stroke-linejoin="round" fill="url(#gfi)"><polygon points="${P(katB)}"/><polygon points="${P(boxB)}"/></g>`;
    const put = (el, x, y, w, h) => { el.style.left = x + "px"; el.style.top = y + "px"; el.style.width = w + "px"; el.style.height = h + "px"; };
    const hud = d.querySelector(".hb .hud"), fm = d.querySelector(".hb .fam");
    const centroid = (poly) => { let A = 0, X = 0, Y = 0;
      poly.forEach(([x1, y1], q) => { const [x2, y2] = poly[(q + 1) % poly.length], c = x1 * y2 - x2 * y1; A += c; X += (x1 + x2) * c; Y += (y1 + y2) * c; });
      return [X / (3 * A), Y / (3 * A)]; };
    const putMid = (el, poly, w, h) => { const [cx, cy] = centroid(poly); put(el, cx - w / 2, cy - h / 2, w, h); };
    if (hud) putMid(hud, clock, ax - m, ch);
    if (fm) putMid(fm, fam, cw - 2 * line, ch);
    const tap = (id, poly) => {
      const cell = d.querySelector(`.tb .cell.${id}`), end = cell && cell.parentElement;
      if (!end) return;
      const x0 = Math.min(...poly.map((q) => q[0])), y0 = Math.min(...poly.map((q) => q[1])), x1 = Math.max(...poly.map((q) => q[0])), y1 = Math.max(...poly.map((q) => q[1]));
      put(end, x0, y0, x1 - x0, y1 - y0);
      const c = poly.map(([x, y]) => `${(x - x0).toFixed(1)}px ${(y - y0).toFixed(1)}px`).join(",");
      cell.style.webkitClipPath = cell.style.clipPath = `polygon(${c})`;
      const [cx, cy] = centroid(poly), px = 2 * cx - x0 - x1, py = 2 * cy - y0 - y1;      // padding on the wider side moves the content's middle to the shape's centroid
      cell.style.padding = [Math.max(0, py), Math.max(0, -px), Math.max(0, -py), Math.max(0, px)].map((v) => v.toFixed(1) + "px").join(" ");
    };
    tap("floor", katB); tap("view", boxB);
    const bb = (poly) => ({ x0: Math.min(...poly.map((q) => q[0])), x1: Math.max(...poly.map((q) => q[0])), y0: Math.min(...poly.map((q) => q[1])), y1: Math.max(...poly.map((q) => q[1])) });
    const kb = bb(katB), cb = bb(boxB);
    d.style.setProperty("--isowf", (kb.x1 - kb.x0) + "px");      // the floor options are as wide as, and left-aligned with, the KAT inner button
    d.style.setProperty("--isoh", (cb.y1 - cb.y0) + "px");       // the cut options are as tall as, and bottom-aligned with, the ÖN KESİK inner button
    d.style.setProperty("--isow", (cb.x1 - cb.x0) + "px");       // and as wide
    // the dark cell under the band is the expansion area: its button in the lower left corner, the panel (settings, inbox) inside the cell above it
    const br = d.querySelector(".hb .bridge"), xp = d.querySelector(".xpanel"), bw = (this._T || 56) - 14;
    if (br) { br.style.left = (m + 6 * s) + "px"; br.style.top = (bot - 6 * s - bw) + "px"; }
    if (xp) { const y0 = top + t + 14 * s; put(xp, m + 8 * s, y0, xa + 90 * s - m, Math.max(20, bot - 6 * s - bw - 6 * s - y0)); xp.style.right = "auto"; xp.style.bottom = "auto"; }
    // the program buttons share the band's centre line evenly, from the middle of one bend to the middle of the other, and shrink when they would touch
    const bs = d.querySelectorAll(".tb .mid .btn");
    if (bs.length) {
      const p = [(ax + xa) / 2, top + t / 2], q = [(xr + xl) / 2, (upper(xr) + lower(xl)) / 2], n = bs.length;
      const D = Math.min(32 * s, Math.hypot(q[0] - p[0], q[1] - p[1]) / n - 4);
      bs.forEach((b, i) => { const f = (i + 0.5) / n; put(b, p[0] + (q[0] - p[0]) * f - D / 2, p[1] + (q[1] - p[1]) * f - D / 2, D, D);
        b.firstElementChild.style.setProperty("--mdc-icon-size", D * 0.7 + "px"); });
    }
  }

  _clock() {
    const d = this._dock, c = d.querySelector(".clock");
    if (!c || !this._hass) return;
    const tz = this._tz(), now = new Date();
    c.textContent = hhmm(now, tz);
    let date;
    try { date = now.toLocaleDateString("tr-TR", { timeZone: tz, day: "numeric", month: "short", weekday: "short" }); }
    catch (e) { date = now.toLocaleDateString("tr-TR", { day: "numeric", month: "short", weekday: "short" }); }
    d.querySelector(".date").textContent = date;
  }

  // rows of the active mode; rebuilt when the mode or a listed state changes
  _renderList(force) {
    const d = this._dock, list = d.querySelector(".list");
    if (!list || !this._hass || !this._page) return;
    const mode = this._mode, hass = this._hass;
    let rows = [], title = DOCK_MODES.find((m) => m.id === mode).title, room = null;
    if (mode === "camera") {
      room = this._camera();
      const n = this._cameras().length;
      if (!room) rows = [{ icon: "mdi:cctv-off", label: "no cameras", value: "" }];
      else {
        const { id, e } = room, st = hass.states[e.entity], ms = e.motion && hass.states[e.motion];
        const live = st.state === "streaming";
        title = (e.name || id) + (n > 1 ? " " + (this._cam + 1) + "/" + n : "");
        rows = [{ icon: live ? "mdi:cctv" : "mdi:cctv-off", on: live, label: "state", value: st.state }];
        if (ms) rows.push({ icon: ms.state === "on" ? "mdi:motion-sensor" : "mdi:motion-sensor-off", on: ms.state === "on",
                            label: "motion", value: ms.state === "on" ? "yes" : "no" });
        const act = e.tap_action && e.tap_action.action;
        if (act && act !== "none") rows.push({ icon: "mdi:gesture-tap", label: "tap", value: act === "camera" ? "live" : act });
      }
    } else if (mode === "vacuum") {
      room = this._vacuumSel();
      const n = this._vacuums().length;
      if (!room) rows = [{ icon: "mdi:robot-vacuum-off", label: "no vacuum", value: "" }];
      else {
        const { id, e } = room, st = hass.states[e.entity], a = st.attributes;
        const busy = st.state === "cleaning" || st.state === "returning";
        const area = a["vacuum_extend.cleaning_area"];
        title = (e.name || id) + (n > 1 ? " " + (this._vac + 1) + "/" + n : "");
        rows = [{ icon: busy ? "mdi:robot-vacuum" : "mdi:robot-vacuum-off", on: busy, label: "state", value: st.state },
                { icon: "mdi:information-outline", label: "status", value: a["vacuum.status_desc"] || a.status || "-" },
                { icon: "mdi:battery", label: "battery", value: a.battery_level != null ? a.battery_level + "%" : "-" },
                { icon: "mdi:fan", label: "suction", value: a.fan_speed || "-" }];
        if (area != null) rows.push({ icon: "mdi:texture-box", label: "last area", value: area + " m²" });
      }
    } else {
      const s = hass.states[this._config.sun], a = s ? s.attributes : {};
      const t = (v) => (v && hhmm(v, this._tz())) || "-";
      rows = [{ icon: s && s.state === "above_horizon" ? "mdi:weather-sunny" : "mdi:weather-night", on: s && s.state === "above_horizon",
                label: "sun", value: s ? (s.state === "above_horizon" ? "up" : "down") : "-" },
              { icon: "mdi:angle-acute", label: "elevation", value: a.elevation != null ? Math.round(a.elevation) + "°" : "-" },
              { icon: "mdi:weather-sunset-down", label: "sunset", value: t(a.next_setting) },
              { icon: "mdi:weather-sunset-up", label: "sunrise", value: t(a.next_rising) },
              { icon: this._phase === "gece" ? "mdi:post-lamp" : "mdi:sun-clock", on: true, label: "picture", value: this._phase || "-" }];
    }
    if (mode === "camera") { rows = []; room = null; title = ""; }   // 1.51.0: only the inbox is on the screen
    this._link();
    const sig = title + JSON.stringify(rows.map((r) => [r.label, r.value, r.on]));
    if (!force && sig === this._listSig) return;
    this._listSig = sig;
    this._progState();
    d.querySelector(".screen").classList.toggle("act", !!room);
    d.querySelector(".screen").title = room ? room.e.entity : "";
    // hovered, the screen glows in the room's border colour, together with the room and its link on the page
    const cols = this._config.colors || {};
    if (room) d.querySelector(".screen").style.setProperty("--hc", room.e.color
      || (mode === "camera" ? cols.camera || cols.other || OTHER_COLOR
        : cols.vacuum || cols.other || OTHER_COLOR));
    d.querySelector(".title").textContent = title;
    list.innerHTML = rows.map((r) => `<div class="row${r.on ? " on" : ""}">
        <ha-icon icon="${r.icon}"></ha-icon><span class="lbl">${r.label}</span><span class="val">${r.value}</span></div>`).join("");
  }
}

customElements.define("gungors-floor-card", GungorsFloorCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "gungors-floor-card", name: "Gungor floor view", description: "Live-lit 3D view of the floors (Blender renders, ha-floorplan page)" });
