extends Control
## Ledger & Crown — Godot client. Builds the whole interface in code and talks to the
## same Node.js server as the web client, so phone and browser players share lobbies.

# ---------------------------------------------------------------- palette & theme
const C_TEXT := Color("#ecdcb6")
const C_DIM := Color("#b39d76")
const C_GOLD := Color("#e8b94c")
const C_GREEN := Color("#7fcf6a")
const C_RED := Color("#e0705e")
const C_PANEL := Color("#2a1d12")
const C_EDGE := Color("#120b06")
const C_WOOD := Color("#6e4627")
const C_PARCH := Color("#e9d3a0")
const C_INK := Color("#3a2414")

const TABS := [["town", "Augsburg"], ["market", "Market"], ["map", "Trade Map"], ["office", "Counting House"],
	["townhall", "Town Hall"], ["church", "Church"], ["home", "Home"], ["tavern", "Tavern"],
	["alley", "Back Alley"], ["standings", "Standings"]]
# Clickable areas on art/town.png in percent: tab, left, top, width, height, label
const HOTSPOTS := [["map", 0, 25, 12.2, 54, "City Gate"], ["church", 12.8, 0, 13.9, 79, "Church"],
	["townhall", 27.2, 13, 14.4, 66, "Town Hall"], ["market", 42.2, 55, 16.7, 24, "Market"],
	["office", 59.4, 35, 13.3, 44, "Counting House"], ["alley", 73, 43, 5, 36, "Back Alley"],
	["tavern", 78.3, 45, 11.7, 34, "Tavern"], ["home", 90.5, 40, 9.5, 39, "Home"]]
const GEO := {"augsburg": [10.9, 48.4], "venice": [12.3, 45.4], "antwerp": [4.4, 51.2], "lubeck": [10.7, 53.9], "lyon": [4.8, 45.8]}
const PORTRAIT_NAMES := ["Jakob", "Anna", "Ulrich", "Barbara", "Georg", "Regina", "Anton", "Sibylla"]

var font_px: FontFile
var font_body: FontFile
var font_bold: FontFile

# ---------------------------------------------------------------- state
var S := {}            # static game data from the server
var lobbies := []
var lobby = null
var game = null
var deadline := 0.0
var ready_ids := []
var tab := "town"
var ui := {"qty": {}, "cargo": {}, "buy": {}, "dest": "venice", "guards": 1}
var screen := ""
var autotest := OS.get_environment("LC_AUTOTEST") != ""

# ---------------------------------------------------------------- nodes
var root_box: Control
var toasts: VBoxContainer
var conn_bar: Label
var screens := {}
var game_title: Label
var content: VBoxContainer
var content_scroll: ScrollContainer
var stat_labels := {}
var end_btn: Button
var rivals_box: VBoxContainer
var log_label: RichTextLabel
var chat_labels := []
var nav_box: HFlowContainer
var lobby_list_box: VBoxContainer
var lobby_widgets := {}
var timer_label: Label
var events_label: Label


func _ready() -> void:
	font_px = load("res://fonts/PixelifySans.ttf")
	font_body = load("res://fonts/AlegreyaSans-Regular.ttf")
	font_bold = load("res://fonts/AlegreyaSans-Bold.ttf")
	theme = _make_theme()
	var bg := TextureRect.new()
	bg.texture = load("res://art/wood.png")
	bg.stretch_mode = TextureRect.STRETCH_TILE
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)
	root_box = Control.new()
	root_box.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(root_box)
	_build_connect()
	_build_browser()
	_build_lobby()
	_build_game()
	conn_bar = Label.new()
	conn_bar.text = "Reconnecting…"
	conn_bar.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	conn_bar.add_theme_stylebox_override("normal", _box(Color("#8a2a20"), Color("#8a2a20"), 0))
	conn_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	conn_bar.visible = false
	add_child(conn_bar)
	toasts = VBoxContainer.new()
	toasts.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	toasts.grow_vertical = Control.GROW_DIRECTION_BEGIN
	toasts.grow_horizontal = Control.GROW_DIRECTION_BOTH
	toasts.position.y -= 70
	toasts.custom_minimum_size.x = 520
	toasts.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(toasts)
	Net.message.connect(_on_message)
	Net.connection_changed.connect(func(ok: bool) -> void: conn_bar.visible = Net.active and not ok)
	_show("connect")
	if autotest:
		Net.open(OS.get_environment("LC_SERVER"), "Godot")


func _process(_d: float) -> void:
	if timer_label and game and game.get("status") == "playing" and deadline > 0:
		var s := maxi(0, int(ceil((deadline - Time.get_unix_time_from_system() * 1000.0) / 1000.0)))
		timer_label.text = "%d:%02d" % [s / 60, s % 60]


# ---------------------------------------------------------------- theme helpers
func _box(bg: Color, border: Color, bw: int = 3, pad: int = 8) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(bw)
	sb.set_corner_radius_all(3)
	sb.set_content_margin_all(pad)
	return sb


func _make_theme() -> Theme:
	var t := Theme.new()
	t.default_font = font_body
	t.default_font_size = 18
	for c in ["Label", "Button", "LineEdit", "OptionButton", "SpinBox", "CheckBox", "RichTextLabel"]:
		t.set_color("font_color", c, C_TEXT)
	t.set_color("default_color", "RichTextLabel", C_TEXT)
	var b := _box(Color("#6a4423"), C_EDGE, 2, 6)
	t.set_stylebox("normal", "Button", b)
	t.set_stylebox("hover", "Button", _box(Color("#7f562c"), C_GOLD, 2, 6))
	t.set_stylebox("pressed", "Button", _box(Color("#4a2e18"), C_EDGE, 2, 6))
	t.set_stylebox("disabled", "Button", _box(Color("#3a2716"), C_EDGE, 2, 6))
	t.set_stylebox("focus", "Button", _box(Color(0, 0, 0, 0), C_GOLD, 2, 6))
	t.set_color("font_color", "Button", C_PARCH)
	t.set_color("font_disabled_color", "Button", Color(C_PARCH, 0.4))
	t.set_font("font", "Button", font_px)
	var inp := _box(Color("#1a120b"), Color("#4a3420"), 2, 6)
	t.set_stylebox("normal", "LineEdit", inp)
	t.set_stylebox("focus", "LineEdit", _box(Color("#1a120b"), C_GOLD, 2, 6))
	t.set_stylebox("normal", "OptionButton", inp)
	t.set_stylebox("hover", "OptionButton", _box(Color("#1a120b"), C_GOLD, 2, 6))
	t.set_stylebox("pressed", "OptionButton", inp)
	t.set_stylebox("panel", "PanelContainer", _box(C_PANEL, C_WOOD, 5, 12))
	t.set_stylebox("normal", "RichTextLabel", _box(Color(0, 0, 0, 0.3), Color("#4a3420"), 1, 6))
	t.set_stylebox("panel", "PopupMenu", _box(C_PANEL, C_WOOD, 2, 4))
	t.set_constant("separation", "VBoxContainer", 6)
	t.set_constant("separation", "HBoxContainer", 8)
	t.set_constant("h_separation", "GridContainer", 10)
	t.set_constant("v_separation", "GridContainer", 4)
	return t


# ---------------------------------------------------------------- widget helpers
func lbl(text: String, size: int = 18, color: Color = C_TEXT, wrap: bool = true) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return l


func head(text: String) -> Label:
	var l := lbl(text, 20, C_GOLD, false)
	l.add_theme_font_override("font", font_px)
	return l


func ribbon(text: String) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", font_px)
	l.add_theme_font_size_override("font_size", 22)
	l.add_theme_color_override("font_color", C_INK)
	l.add_theme_stylebox_override("normal", _box(Color("#e4c98d"), C_EDGE, 2, 6))
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	l.custom_minimum_size.x = 260
	return l


func btn(text: String, cb: Callable, disabled: bool = false) -> Button:
	var b := Button.new()
	b.text = text
	b.disabled = disabled
	b.pressed.connect(cb)
	return b


func act_btn(text: String, kind: String, args = null, disabled: bool = false) -> Button:
	return btn(text, func() -> void:
		var a = args.call() if args is Callable else (args if args != null else {})
		Net.act(kind, a), disabled)


func panel(title: String = "") -> VBoxContainer:
	var p := PanelContainer.new()
	p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var v := VBoxContainer.new()
	p.add_child(v)
	if title != "":
		var h := head(title)
		h.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		v.add_child(h)
	v.set_meta("outer", p)
	return v


func outer(v: Control) -> Control:
	return v.get_meta("outer") if v.has_meta("outer") else v


func row(children: Array = []) -> HBoxContainer:
	var h := HBoxContainer.new()
	for c in children:
		h.add_child(outer(c))
	return h


func cols(children: Array) -> HBoxContainer:
	var h := row(children)
	h.add_theme_constant_override("separation", 12)
	for c in h.get_children():
		c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return h


func spin(key: String, mn: float, mx: float, step: float, def: float, store = null) -> SpinBox:
	var s := SpinBox.new()
	s.min_value = mn
	s.max_value = mx
	s.step = step
	s.allow_greater = mx >= 999999
	var d: Dictionary = store if store != null else ui
	s.value = float(d.get(key, def))
	d[key] = s.value
	s.custom_minimum_size.x = 110
	s.value_changed.connect(func(v: float) -> void: d[key] = v)
	return s


func opt(key: String, items: Array, on_change: Callable = Callable()) -> OptionButton:
	var o := OptionButton.new()
	var sel := 0
	for i in items.size():
		o.add_item(str(items[i][1]), i)
		if str(items[i][0]) == str(ui.get(key, "")):
			sel = i
	if items.size():
		o.select(sel)
		ui[key] = items[sel][0]
	o.item_selected.connect(func(i: int) -> void:
		ui[key] = items[i][0]
		if on_change.is_valid():
			on_change.call())
	return o


func img(path: String, h: int = 0) -> TextureRect:
	var t := TextureRect.new()
	t.texture = load(path)
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	if h > 0:
		t.custom_minimum_size = Vector2(h * t.texture.get_width() / t.texture.get_height(), h)
	return t


func face(seed: String, name: String, age: int, px: int = 48) -> TextureRect:
	var t := TextureRect.new()
	t.texture = Portrait.make(seed, name, age, px)
	t.custom_minimum_size = t.texture.get_size()
	return t


func kv(pairs: Array) -> GridContainer:
	var g := GridContainer.new()
	g.columns = 2
	g.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for p in pairs:
		g.add_child(lbl(str(p[0]), 17, C_DIM))
		var v := lbl(str(p[1]), 17, p[2] if p.size() > 2 else C_TEXT)
		v.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		g.add_child(v)
	return g


func goods_icon(g: String) -> TextureRect:
	var t := img("res://art/good-%s.svg" % g)
	t.custom_minimum_size = Vector2(24, 24)
	return t


func fmt(n) -> String:
	var i := int(round(float(n)))
	var s := str(absi(i))
	var out := ""
	while s.length() > 3:
		out = "," + s.substr(s.length() - 3) + out
		s = s.substr(0, s.length() - 3)
	return ("-" if i < 0 else "") + s + out


func toast(text: String, err: bool = false) -> void:
	var l := lbl(text, 17, Color.WHITE if err else C_INK)
	l.add_theme_stylebox_override("normal", _box(Color("#8a2a20") if err else Color("#e4c98d"), C_EDGE, 2, 8))
	l.custom_minimum_size.x = 520
	toasts.add_child(l)
	while toasts.get_child_count() > 3:
		toasts.get_child(0).queue_free()
		toasts.remove_child(toasts.get_child(0))
	get_tree().create_timer(max(2.8, text.length() * 0.045)).timeout.connect(func() -> void:
		if is_instance_valid(l):
			l.queue_free())


func scrolled(child: Control) -> ScrollContainer:
	var s := ScrollContainer.new()
	s.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	s.size_flags_vertical = Control.SIZE_EXPAND_FILL
	s.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	child.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	s.add_child(child)
	return s


func clear(n: Node) -> void:
	for c in n.get_children():
		n.remove_child(c)
		c.queue_free()


func _show(name: String) -> void:
	screen = name
	for k in screens:
		screens[k].visible = k == name


func _screen(name: String) -> MarginContainer:
	var m := MarginContainer.new()
	m.set_anchors_preset(Control.PRESET_FULL_RECT)
	for side in ["left", "right", "top", "bottom"]:
		m.add_theme_constant_override("margin_" + side, 10)
	root_box.add_child(m)
	screens[name] = m
	return m


# ---------------------------------------------------------------- connect screen
func _build_connect() -> void:
	var m := _screen("connect")
	var v := VBoxContainer.new()
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	m.add_child(v)
	var pic := img("res://art/market.png", 300)
	v.add_child(pic)
	var title := ribbon("Ledger & Crown")
	title.add_theme_font_size_override("font_size", 34)
	v.add_child(title)
	var p := panel("Connect to a server")
	outer(p).size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	outer(p).custom_minimum_size.x = 560
	v.add_child(outer(p))
	var name_edit := LineEdit.new()
	name_edit.placeholder_text = "House name"
	name_edit.text = Net.player_name
	var url_edit := LineEdit.new()
	url_edit.placeholder_text = "ws://192.168.1.10:3000"
	url_edit.text = Net.url
	p.add_child(lbl("Your house name", 16, C_DIM))
	p.add_child(name_edit)
	p.add_child(lbl("Server address (the computer or host running `npm start`)", 16, C_DIM))
	p.add_child(url_edit)
	p.add_child(btn("Connect", func() -> void: Net.open(url_edit.text, name_edit.text)))


# ---------------------------------------------------------------- lobby browser
func _build_browser() -> void:
	var m := _screen("browser")
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 12)
	m.add_child(h)
	var left := panel("Open Lobbies")
	outer(left).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(outer(left))
	lobby_list_box = VBoxContainer.new()
	left.add_child(scrolled(lobby_list_box))
	var code := LineEdit.new()
	code.placeholder_text = "ABCDE"
	code.max_length = 5
	code.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.add_child(lbl("Join by code", 16, C_DIM))
	left.add_child(row([code, btn("Join", func() -> void: Net.send({"type": "joinLobby", "code": code.text.strip_edges()}))]))
	left.add_child(btn("Change server", func() -> void:
		Net.active = false
		Net.ws.close()
		_show("connect")))
	var right := panel("Found a Lobby")
	outer(right).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(outer(right))
	var nm := LineEdit.new()
	nm.placeholder_text = "My counting house"
	right.add_child(nm)
	var c := {"maxPlayers": 4.0, "years": 20.0, "turnSeconds": 90.0, "startGold": 2000.0}
	var g := GridContainer.new()
	g.columns = 2
	right.add_child(g)
	for item in [["Max houses", "maxPlayers", 1, 8, 1], ["Game length (years)", "years", 3, 60, 1], ["Seconds per month", "turnSeconds", 15, 600, 15], ["Starting gold", "startGold", 500, 10000, 500]]:
		g.add_child(lbl(item[0], 17, C_DIM))
		g.add_child(spin(item[1], item[2], item[3], item[4], c[item[1]], c))
	ui["diff"] = "normal"
	right.add_child(row([lbl("Difficulty", 17, C_DIM), opt("diff", [["easy", "Easy: passive AI"], ["normal", "Normal"], ["hard", "Hard: rich, scheming AI"]])]))
	var priv := CheckBox.new()
	priv.text = "Private (join by code only)"
	var amb := CheckBox.new()
	amb.text = "Secret ambitions"
	amb.button_pressed = true
	right.add_child(priv)
	right.add_child(amb)
	right.add_child(btn("Create lobby", func() -> void:
		Net.send({"type": "createLobby", "settings": {"name": nm.text, "maxPlayers": int(c.maxPlayers), "years": int(c.years),
			"turnSeconds": int(c.turnSeconds), "startGold": int(c.startGold), "private": priv.button_pressed,
			"difficulty": ui.diff, "ambitions": amb.button_pressed}})))
	right.add_child(lbl("Each turn is a month. Trade, build estates, send caravans, rise through society, and secure an heir. The first house to become Count Palatine wins.", 16, C_DIM))


func _render_lobby_list() -> void:
	clear(lobby_list_box)
	if lobbies.is_empty():
		lobby_list_box.add_child(lbl("No open lobbies yet. Create one!", 17, C_DIM))
	for l in lobbies:
		var info := lbl("%s\nHost %s · %d/%d houses · %d yrs · %s" % [l.name, l.host, l.players, l.max, l.years, l.get("difficulty", "normal")], 17)
		var id: String = l.id
		var b := btn("Join", func() -> void: Net.send({"type": "joinLobby", "id": id}), l.status != "waiting" or l.players >= l.max)
		lobby_list_box.add_child(row([info, b]))


# ---------------------------------------------------------------- lobby room
func _build_lobby() -> void:
	var m := _screen("lobby")
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 12)
	m.add_child(h)
	var left := panel("Lobby")
	outer(left).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(outer(left))
	lobby_widgets.title = left.get_child(0)
	lobby_widgets.settings = lbl("", 16, C_DIM)
	left.add_child(lobby_widgets.settings)
	left.add_child(head("Your portrait"))
	lobby_widgets.portraits = HFlowContainer.new()
	left.add_child(lobby_widgets.portraits)
	left.add_child(head("Houses"))
	lobby_widgets.members = VBoxContainer.new()
	left.add_child(lobby_widgets.members)
	lobby_widgets.buttons = HFlowContainer.new()
	left.add_child(lobby_widgets.buttons)
	var right := panel("Chat")
	outer(right).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(outer(right))
	right.add_child(_chat_box())


func _chat_box() -> VBoxContainer:
	var v := VBoxContainer.new()
	v.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var r := RichTextLabel.new()
	r.bbcode_enabled = true
	r.scroll_following = true
	r.size_flags_vertical = Control.SIZE_EXPAND_FILL
	r.custom_minimum_size.y = 120
	chat_labels.append(r)
	v.add_child(r)
	var e := LineEdit.new()
	e.placeholder_text = "Say something…"
	e.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var send := func(_t = "") -> void:
		if e.text.strip_edges() != "":
			Net.send({"type": "chat", "text": e.text})
		e.text = ""
	e.text_submitted.connect(send)
	v.add_child(row([e, btn("Send", send)]))
	return v


func _render_chat() -> void:
	var txt := ""
	if lobby:
		for c in lobby.get("chat", []):
			if c.system:
				txt += "[i][color=#b39d76]%s[/color][/i]\n" % _esc(c.text)
			else:
				txt += "[b]%s:[/b] %s\n" % [_esc(c.from), _esc(c.text)]
	for r in chat_labels:
		r.text = txt


func _esc(s) -> String:
	return str(s).replace("[", "[lb]")


func _render_lobby() -> void:
	if lobby == null:
		return
	var host: bool = lobby.hostId == Net.player_id
	var st = lobby.settings
	lobby_widgets.title.text = lobby.name
	lobby_widgets.settings.text = "Code %s · %d years · %ds per month · %d fl · %s · up to %d houses" % [lobby.code, st.years, st.turnSeconds, st.startGold, st.difficulty, st.maxPlayers]
	clear(lobby_widgets.portraits)
	var mine = null
	for mb in lobby.members:
		if mb.id == Net.player_id:
			mine = mb
	for i in 8:
		var b := Button.new()
		b.icon = Portrait.make("%s:%d" % [Net.player_id, i], PORTRAIT_NAMES[i], 30, 40)
		if mine and int(mine.get("portrait", 0)) == i:
			b.add_theme_stylebox_override("normal", _box(C_GOLD, C_EDGE, 2, 3))
		var idx := i
		b.pressed.connect(func() -> void: Net.send({"type": "setPortrait", "portrait": idx}))
		lobby_widgets.portraits.add_child(b)
	clear(lobby_widgets.members)
	for mb in lobby.members:
		var tags := ""
		if mb.id == lobby.hostId: tags += " [host]"
		if mb.isBot: tags += " [AI]"
		if not mb.connected: tags += " [offline]"
		var ready_txt := "ready" if (mb.ready or mb.isBot or mb.id == lobby.hostId) else "not ready"
		var r := row([face("%s:%d" % [mb.id, int(mb.get("portrait", 0))], PORTRAIT_NAMES[int(mb.get("portrait", 0))], 30, 28), lbl(mb.name + tags, 18), lbl(ready_txt, 16, C_GREEN if ready_txt == "ready" else C_DIM, false)])
		if host and mb.id != Net.player_id:
			var mid: String = mb.id
			r.add_child(btn("✕", func() -> void: Net.send({"type": "kick", "memberId": mid})))
		lobby_widgets.members.add_child(r)
	clear(lobby_widgets.buttons)
	if lobby.status == "waiting":
		if host:
			lobby_widgets.buttons.add_child(btn("Add AI rival", func() -> void: Net.send({"type": "addBot"})))
			lobby_widgets.buttons.add_child(btn("Start game", func() -> void: Net.send({"type": "startGame"})))
		else:
			var is_ready: bool = mine != null and mine.ready
			lobby_widgets.buttons.add_child(btn("Not ready" if is_ready else "Ready", func() -> void: Net.send({"type": "setReady", "ready": not is_ready})))
	lobby_widgets.buttons.add_child(btn("Leave", func() -> void: Net.send({"type": "leaveLobby"})))
	_render_chat()


# ---------------------------------------------------------------- game screen
func _build_game() -> void:
	var m := _screen("game")
	var outer_v := VBoxContainer.new()
	m.add_child(outer_v)
	var h := HBoxContainer.new()
	h.size_flags_vertical = Control.SIZE_EXPAND_FILL
	h.add_theme_constant_override("separation", 10)
	outer_v.add_child(h)
	var main := panel()
	outer(main).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	outer(main).size_flags_stretch_ratio = 3.0
	h.add_child(outer(main))
	game_title = ribbon("Augsburg")
	main.add_child(game_title)
	content = VBoxContainer.new()
	content.add_theme_constant_override("separation", 10)
	content_scroll = scrolled(content)
	main.add_child(content_scroll)
	# right column
	var side := VBoxContainer.new()
	side.custom_minimum_size.x = 300
	side.size_flags_horizontal = Control.SIZE_FILL
	h.add_child(side)
	var stats := panel()
	side.add_child(outer(stats))
	var g := GridContainer.new()
	g.columns = 2
	stats.add_child(g)
	for k in [["date", "Date"], ["gold", "Gold"], ["title", "Rank"], ["prestige", "Prestige"], ["ware", "Warehouse"], ["timer", "Month ends"]]:
		var v := VBoxContainer.new()
		v.add_theme_constant_override("separation", 0)
		v.add_child(lbl(k[1].to_upper(), 12, C_DIM, false))
		var l := lbl("—", 17, C_GOLD if k[0] == "gold" else C_TEXT, false)
		v.add_child(l)
		v.custom_minimum_size.x = 130
		stat_labels[k[0]] = l
		g.add_child(v)
	timer_label = stat_labels.timer
	end_btn = btn("End month", func() -> void: Net.send({"type": "endTurn", "ready": not ready_ids.has(Net.player_id)}))
	end_btn.add_theme_stylebox_override("normal", _box(Color("#9b3a2e"), C_EDGE, 2, 8))
	stats.add_child(end_btn)
	events_label = lbl("", 15, Color.WHITE)
	events_label.add_theme_stylebox_override("normal", _box(Color("#8a2a20"), C_EDGE, 2, 4))
	events_label.visible = false
	side.add_child(events_label)
	var tabs := TabContainer.new()
	tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	tabs.add_theme_stylebox_override("panel", _box(C_PANEL, C_WOOD, 4, 8))
	side.add_child(tabs)
	rivals_box = VBoxContainer.new()
	var rs := scrolled(rivals_box)
	rs.name = "Houses"
	tabs.add_child(rs)
	log_label = RichTextLabel.new()
	log_label.bbcode_enabled = true
	log_label.name = "Messages"
	tabs.add_child(log_label)
	var chat := _chat_box()
	chat.name = "Chat"
	tabs.add_child(chat)
	# bottom navigation
	nav_box = HFlowContainer.new()
	nav_box.alignment = FlowContainer.ALIGNMENT_CENTER
	outer_v.add_child(nav_box)


func _go(t: String) -> void:
	tab = t
	_render_game(true)
	content_scroll.scroll_vertical = 0


func _render_game(force: bool = false) -> void:
	if game == null:
		return
	var me = game.me
	stat_labels.date.text = game.date
	stat_labels.gold.text = fmt(me.gold) + " fl" if me else "—"
	stat_labels.prestige.text = fmt(me.prestige) if me else "—"
	stat_labels.title.text = (me.titleName + (" · Mayor" if me.mayor else "")) if me else "—"
	if me:
		var inv := 0
		for g in me.warehouse:
			inv += int(me.warehouse[g])
		stat_labels.ware.text = "%d/%d" % [inv, me.capacity]
	var am_ready := ready_ids.has(Net.player_id)
	end_btn.text = "Game over" if game.status != "playing" else ("Waiting… (undo)" if am_ready else "End month")
	end_btn.disabled = game.status != "playing" or (me != null and me.eliminated)
	var ev := []
	for e in game.events:
		var names := {"plague": "☠ Plague", "war": "⚔ War", "bandits": "Robber knights"}
		if names.has(e.kind):
			ev.append("%s (%d mo.)" % [names[e.kind], e.left])
	events_label.text = "  ".join(ev)
	events_label.visible = not ev.is_empty()
	# nav
	clear(nav_box)
	for t in TABS:
		var b := btn(t[1], _go.bind(t[0]))
		if t[0] == tab:
			b.add_theme_stylebox_override("normal", _box(Color("#e4c98d"), C_EDGE, 2, 6))
			b.add_theme_color_override("font_color", C_INK)
		nav_box.add_child(b)
	for t in TABS:
		if t[0] == tab:
			game_title.text = t[1]
	_render_rivals()
	_render_log()
	_render_chat()
	var focus := get_viewport().gui_get_focus_owner()
	var editing := focus != null and content.is_ancestor_of(focus) and (focus is LineEdit or focus is SpinBox)
	if force or not editing:
		var sc := content_scroll.scroll_vertical
		clear(content)
		_banners()
		match tab:
			"town": _room_town()
			"market": _room_market()
			"map": _room_map()
			"office": _room_office()
			"townhall": _room_townhall()
			"church": _room_church()
			"home": _room_home()
			"tavern": _room_tavern()
			"alley": _room_alley()
			_: _room_standings()
		if not force:
			await get_tree().process_frame
			content_scroll.scroll_vertical = sc


func _render_rivals() -> void:
	clear(rivals_box)
	var i := 0
	for r in game.rankings:
		i += 1
		var p = _rival(r.id)
		var tags := ""
		if p.isBot: tags += " · AI"
		if p.mayor: tags += " · Mayor"
		if p.eliminated: tags += " · " + str(p.eliminatedReason)
		elif ready_ids.has(p.id) and not p.isBot: tags += " · ✓"
		var info := VBoxContainer.new()
		info.add_theme_constant_override("separation", 0)
		info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		info.add_child(lbl("%d. %s%s" % [i, p.name, tags], 16, Color("#a9cdf0") if p.id == Net.player_id else C_TEXT))
		info.add_child(lbl("%s · %s, %d" % [p.titleName, p.head.name, p.head.age], 13, C_DIM))
		rivals_box.add_child(row([face("%s:%d" % [p.id, int(p.get("portrait", 0))], p.head.name, int(p.head.age), 30), info, lbl(fmt(r.score), 16, C_GOLD, false)]))


func _render_log() -> void:
	var txt := ""
	var lines: Array = game.log.duplicate()
	lines.reverse()
	for l in lines:
		var col := "#a9cdf0" if l.to != null else "#ecdcb6"
		txt += "[color=#b39d76][font_size=12]%s[/font_size][/color] [color=%s]%s[/color]\n" % [l.date, col, _esc(l.text)]
	log_label.text = txt


func _rival(id):
	for r in game.rivals:
		if r.id == id:
			return r
	return null


func _rivals_of() -> Array:
	var out := []
	for r in game.rivals:
		if r.id != Net.player_id and not r.eliminated:
			out.append(r)
	return out


func _rival_items(list: Array) -> Array:
	var out := []
	for r in list:
		out.append([r.id, r.name])
	return out


func add(c: Control) -> void:
	content.add_child(outer(c))


func scene_with(path: String, side: Control = null) -> void:
	var pic := img(path)
	pic.custom_minimum_size.y = 300
	pic.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if side:
		outer(side).custom_minimum_size.x = 300
		outer(side).size_flags_horizontal = Control.SIZE_FILL
		add(row([pic, side]))
	else:
		add(pic)


# ---------------------------------------------------------------- banners (court, duel, letters)
func _banners() -> void:
	var me = game.me
	if me == null:
		return
	if me.eliminated:
		var p := panel("Your house has fallen")
		p.add_child(lbl("House %s %s. You can still follow the game and chat." % [me.name, me.eliminatedReason]))
		add(p)
	if me.trial != null:
		var tr = me.trial
		var p := panel("⚖ Summons to court")
		p.add_child(lbl("You stand accused of %s. If convicted: a fine of up to %s fl and −%d prestige. If you do nothing, you'll be tried in your absence." % [tr.crime, fmt(tr.fine), int(tr.prestige)]))
		var chance := int((0.3 + min(0.3, float(me.prestige) / 2000.0)) * 100)
		p.add_child(row([act_btn("Bribe the judge (%s fl)" % fmt(float(tr.fine) * 0.6), "trialBribe"), act_btn("Plead (%d%%)" % chance, "trialPlead"), act_btn("Accept verdict", "trialAccept")]))
		add(p)
	if me.duel != null:
		var p := panel("⚔ A challenge!")
		p.add_child(lbl("%s challenges you to a duel with %s. Refusing costs 25 prestige; the winner gains 40. The loser may die. Aggressive beats balanced, balanced beats defensive, defensive beats aggressive." % [me.duel.fromName, S.WEAPONS[me.duel.weapon].name]))
		var r := row()
		for st in S.STANCES:
			r.add_child(act_btn("Fight (%s)" % st, "answerDuel", {"accept": true, "stance": st}))
		r.add_child(act_btn("Refuse", "answerDuel", {"accept": false}))
		p.add_child(r)
		add(p)
	if me.letters.size() and tab != "office":
		var p := panel()
		p.add_child(row([lbl("✉ You have %d unanswered letter(s)." % me.letters.size()), btn("Read", _go.bind("office"))]))
		add(p)


# ---------------------------------------------------------------- rooms
func _room_town() -> void:
	var me = game.me
	var arc := AspectRatioContainer.new()
	arc.ratio = 1.8
	arc.custom_minimum_size.y = 380
	arc.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var holder := Control.new()
	arc.add_child(holder)
	var pic := TextureRect.new()
	pic.texture = load("res://art/town.png")
	pic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	pic.stretch_mode = TextureRect.STRETCH_SCALE
	pic.set_anchors_preset(Control.PRESET_FULL_RECT)
	holder.add_child(pic)
	for hs in HOTSPOTS:
		var b := Button.new()
		b.text = hs[5]
		b.add_theme_font_size_override("font_size", 13)
		b.add_theme_stylebox_override("normal", _box(Color(0, 0, 0, 0), Color(0, 0, 0, 0), 0, 2))
		b.add_theme_stylebox_override("hover", _box(Color(0.9, 0.72, 0.3, 0.15), C_GOLD, 2, 2))
		b.add_theme_stylebox_override("pressed", _box(Color(0.9, 0.72, 0.3, 0.3), C_GOLD, 2, 2))
		b.add_theme_color_override("font_color", C_INK)
		b.add_theme_color_override("font_hover_color", C_INK)
		b.vertical_icon_alignment = VERTICAL_ALIGNMENT_TOP
		b.anchor_left = hs[1] / 100.0
		b.anchor_top = hs[2] / 100.0
		b.anchor_right = (hs[1] + hs[3]) / 100.0
		b.anchor_bottom = (hs[2] + hs[4]) / 100.0
		var tag := Label.new()
		tag.text = hs[5]
		tag.add_theme_font_override("font", font_px)
		tag.add_theme_font_size_override("font_size", 13)
		tag.add_theme_color_override("font_color", C_INK)
		tag.add_theme_stylebox_override("normal", _box(Color("#e4c98d"), C_EDGE, 2, 2))
		tag.set_anchors_preset(Control.PRESET_CENTER_TOP)
		tag.grow_horizontal = Control.GROW_DIRECTION_BOTH
		tag.mouse_filter = Control.MOUSE_FILTER_IGNORE
		b.text = ""
		b.add_child(tag)
		b.pressed.connect(_go.bind(hs[0]))
		holder.add_child(b)
	add(arc)
	var tips := []
	if me.buildings.is_empty(): tips.append("Visit the Counting House to build your first estate.")
	if not me.character.married: tips.append("Without an heir, your house dies with you. Look for a spouse in the Tavern.")
	if game.month == 11 and me.title >= 1: tips.append("It is December: the city offices are being auctioned in the Town Hall.")
	if me.sin >= 5: tips.append("Your sins weigh on you. Confess in the Church.")
	var nt = S.TITLES[int(me.title) + 1] if int(me.title) + 1 < S.TITLES.size() else null
	if nt and me.prestige >= nt.prestige: tips.append("You have enough prestige to become %s. Go to the Town Hall." % nt.name)
	var a := panel("Steward's advice")
	a.add_child(lbl("\n".join(tips.map(func(t): return "• " + t)) if tips.size() else "Your affairs are in order, my lord.", 17))
	var offs := []
	for o in me.offices: offs.append(S.OFFICES[o].name)
	var b2 := panel(me.name)
	b2.add_child(kv([["Head of house", "%s, %d" % [me.character.name, me.character.age]], ["Estates", me.buildings.size()], ["Caravans", "%d/3" % me.caravans.size()], ["Net worth", fmt(me.netWorth) + " fl"], ["Score", fmt(me.score)], ["Offices", ", ".join(offs) if offs.size() else "none"]]))
	add(cols([a, b2]))


func _room_market() -> void:
	var me = game.me
	var mk = game.markets[S.HOME]
	var wh := panel("Your Warehouse")
	for g in S.GOODS:
		wh.add_child(row([goods_icon(g), lbl(S.GOODS[g].name, 17), lbl(str(int(me.warehouse[g])), 17, C_TEXT, false)]))
	scene_with("res://art/market.png", wh)
	var p := panel("Augsburg Market")
	var grid := GridContainer.new()
	grid.columns = 6
	p.add_child(grid)
	for hd in ["Good", "Buy", "Sell", "Yours", "Qty", ""]:
		grid.add_child(lbl(hd, 15, C_GOLD, false))
	for g in S.GOODS:
		var e = mk[g]
		grid.add_child(row([goods_icon(g), lbl(S.GOODS[g].name, 17, C_TEXT, false)]))
		grid.add_child(lbl("%.1f" % e.buy, 17, C_TEXT, false))
		grid.add_child(lbl("%.1f" % e.sell, 17, C_TEXT, false))
		grid.add_child(lbl(str(int(me.warehouse[g])), 17, C_TEXT, false))
		grid.add_child(spin(g, 0, 999999, 1, 0, ui.qty))
		var gg: String = g
		grid.add_child(row([act_btn("Buy", "buy", func(): return {"good": gg, "qty": int(ui.qty[gg])}),
			act_btn("Sell", "sell", func(): return {"good": gg, "qty": int(ui.qty[gg])}),
			act_btn("All", "sell", {"good": gg, "qty": int(me.warehouse[g])}, int(me.warehouse[g]) == 0)]))
	add(p)


class MapOverlay extends Control:
	var main
	func _proj(c: Array) -> Vector2:
		return Vector2((c[0] + 6.0) / 26.0 * size.x, (56.0 - c[1]) / 20.0 * size.y)
	func _route(k: String) -> Array:
		var h := _proj(main.GEO.augsburg)
		var p := _proj(main.GEO[k])
		var mid := (h + p) / 2.0 + Vector2((p.y - h.y) * 0.15, -(p.x - h.x) * 0.15)
		return [h, mid, p]
	func _bez(r: Array, t: float) -> Vector2:
		return (1 - t) * (1 - t) * r[0] + 2 * (1 - t) * t * r[1] + t * t * r[2]
	func _draw() -> void:
		for k in main.GEO:
			if k == "augsburg":
				continue
			var r := _route(k)
			var pts := PackedVector2Array()
			for i in 21:
				pts.append(_bez(r, i / 20.0))
			draw_polyline(pts, Color("#9b2c1f") if k == main.ui.dest else Color("#6b4423"), 3.0 if k == main.ui.dest else 1.5)
		for cv in main.game.me.caravans:
			var d: float = main.S.CITIES[cv.dest].dist
			var t: float = 1.0 - float(cv.turnsLeft) / d
			if cv.phase == "back":
				t = 1.0 - t
			var pos := _bez(_route(cv.dest), clampf(t, 0.08, 0.92))
			draw_rect(Rect2(pos - Vector2(8, 6), Vector2(16, 10)), Color("#f0e2c0"))
			draw_rect(Rect2(pos - Vector2(8, 6), Vector2(16, 10)), Color("#22180f"), false, 1.5)
			draw_circle(pos + Vector2(-5, 6), 2.5, Color("#22180f"))
			draw_circle(pos + Vector2(5, 6), 2.5, Color("#22180f"))
		for k in main.GEO:
			var p := _proj(main.GEO[k])
			var col := Color("#e8b94c") if k == "augsburg" else (Color("#9b2c1f") if k == main.ui.dest else Color("#2a4670"))
			draw_rect(Rect2(p - Vector2(7, 7), Vector2(14, 14)), col)
			draw_rect(Rect2(p - Vector2(7, 7), Vector2(14, 14)), Color("#22180f"), false, 2.0)
			var nm: String = main.S.CITIES[k].name
			draw_string_outline(main.font_px, p + Vector2(11, 6), nm, HORIZONTAL_ALIGNMENT_LEFT, -1, 18, 5, Color("#e9d3a0"))
			draw_string(main.font_px, p + Vector2(11, 6), nm, HORIZONTAL_ALIGNMENT_LEFT, -1, 18, Color("#2a1a0e"))
	func _gui_input(ev: InputEvent) -> void:
		if ev is InputEventMouseButton and ev.pressed:
			for k in main.GEO:
				if k != "augsburg" and _proj(main.GEO[k]).distance_to(ev.position) < 26:
					main.ui.dest = k
					main._render_game(true)


func _room_map() -> void:
	var me = game.me
	var dest: String = ui.dest
	var left := panel(S.CITIES[dest].name)
	left.add_child(lbl("%d months away. Sell prices there:" % S.CITIES[dest].dist, 15, C_DIM))
	for g in S.GOODS:
		var v: float = game.markets[dest][g].sell / max(0.1, game.markets[S.HOME][g].sell)
		left.add_child(row([goods_icon(g), lbl(S.GOODS[g].name, 16), lbl("%.1f" % game.markets[dest][g].sell, 16, C_GREEN if v > 1.15 else (C_RED if v < 0.87 else C_TEXT), false)]))
	var arc := AspectRatioContainer.new()
	arc.ratio = 4.0 / 3.0
	arc.custom_minimum_size = Vector2(420, 330)
	arc.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var holder := Control.new()
	arc.add_child(holder)
	var pic := TextureRect.new()
	pic.texture = load("res://art/map.png")
	pic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	pic.stretch_mode = TextureRect.STRETCH_SCALE
	pic.set_anchors_preset(Control.PRESET_FULL_RECT)
	holder.add_child(pic)
	var ov := MapOverlay.new()
	ov.main = self
	ov.set_anchors_preset(Control.PRESET_FULL_RECT)
	holder.add_child(ov)
	var right := panel("Caravans (%d/3)" % me.caravans.size())
	for cv in me.caravans:
		right.add_child(lbl("%s %s %d mo." % [S.CITIES[cv.dest].name, "→" if cv.phase == "out" else "←", cv.turnsLeft], 16))
	if me.caravans.is_empty():
		right.add_child(lbl("None on the road.", 16, C_DIM))
	right.add_child(lbl("Tap a city on the map to choose a destination.", 14, C_DIM))
	outer(left).custom_minimum_size.x = 220
	outer(right).custom_minimum_size.x = 220
	add(row([left, arc, right]))
	var f := panel("Outfit a caravan to " + S.CITIES[dest].name)
	var dests := []
	for c in S.CITIES:
		if c != S.HOME:
			dests.append([c, "%s (%d months each way)" % [S.CITIES[c].name, S.CITIES[c].dist]])
	f.add_child(row([lbl("Destination", 16, C_DIM, false), opt("dest", dests, func(): _render_game(true)), lbl("Guards (40 fl each)", 16, C_DIM, false), spin("guards", 0, 5, 1, 1)]))
	var grid := GridContainer.new()
	grid.columns = 6
	f.add_child(grid)
	for hd in ["Good", "Have", "Sells there", "Send", "Costs there", "Bring back"]:
		grid.add_child(lbl(hd, 15, C_GOLD, false))
	for g in S.GOODS:
		grid.add_child(row([goods_icon(g), lbl(S.GOODS[g].name, 16, C_TEXT, false)]))
		grid.add_child(lbl(str(int(me.warehouse[g])), 16, C_TEXT, false))
		grid.add_child(lbl("%.1f" % game.markets[dest][g].sell, 16, C_TEXT, false))
		grid.add_child(spin(g, 0, max(0, int(me.warehouse[g])), 1, 0, ui.cargo))
		grid.add_child(lbl("%.1f" % game.markets[dest][g].buy, 16, C_TEXT, false))
		grid.add_child(spin(g, 0, 200, 1, 0, ui.buy))
	f.add_child(lbl("Cargo is sold on arrival; return goods are paid for then. Up to 200 units. Hiring costs 100 fl plus guards.", 15, C_DIM))
	f.add_child(btn("Send caravan", func() -> void:
		var cargo := {}
		var buy := {}
		for g in ui.cargo: cargo[g] = int(ui.cargo[g])
		for g in ui.buy: buy[g] = int(ui.buy[g])
		Net.act("sendCaravan", {"dest": ui.dest, "guards": int(ui.guards), "cargo": cargo, "buy": buy})
		ui.cargo = {}
		ui.buy = {}, me.caravans.size() >= 3))
	add(f)


func _bdesc(t: String, level: int = 1) -> String:
	var d = S.BUILDINGS[t]
	var mult := 1.0 + 0.6 * (level - 1)
	var ins := []
	var outs := []
	for g in d.get("in", {}): ins.append("%d %s" % [round(d["in"][g] * mult), S.GOODS[g].name])
	for g in d.out: outs.append("%d %s" % [floor(d.out[g] * mult), S.GOODS[g].name])
	return ("%s → " % ", ".join(ins) if ins.size() else "") + ", ".join(outs) + "/mo · wages %d" % (int(d.wage) * level)


func _room_office() -> void:
	var me = game.me
	var rep = me.report
	var wh := panel("Warehouse")
	for g in S.GOODS:
		wh.add_child(row([goods_icon(g), lbl(S.GOODS[g].name, 16), lbl(str(int(me.warehouse[g])), 16, C_TEXT, false)]))
	wh.add_child(act_btn("Expand +300 (%s fl)" % fmt(600 * me.warehouseLevel), "expandWarehouse", {}, me.gold < 600 * me.warehouseLevel))
	var fin := panel("Financials")
	var pairs := [["Cash", fmt(me.gold)], ["Last month", ("+" if me.lastDelta >= 0 else "") + fmt(me.lastDelta), C_GREEN if me.lastDelta >= 0 else C_RED], ["Wages", "−" + fmt(rep.wages)], ["Debt", fmt(me.debt)], ["Net worth", fmt(me.netWorth)]]
	for g in rep.made: pairs.append([S.GOODS[g].name + " made", "+%d" % rep.made[g]])
	fin.add_child(kv(pairs))
	ui["wage"] = me.wageLevel
	fin.add_child(head("Wage policy"))
	fin.add_child(opt("wage", [[0.8, "Low: 85% output, strikes"], [1.0, "Fair"], [1.25, "Generous: 112% output"]], func(): Net.act("setWageLevel", {"level": float(ui.wage)})))
	fin.add_child(head("Bank"))
	fin.add_child(lbl("1.5%% a month · limit %s" % fmt(me.creditLimit), 14, C_DIM))
	fin.add_child(row([spin("borrow", 0, 999999, 100, 500), act_btn("Borrow", "borrow", func(): return {"amount": int(ui.borrow)})]))
	fin.add_child(row([spin("repay", 0, 999999, 100, me.debt), act_btn("Repay", "repay", func(): return {"amount": int(ui.repay)}, me.debt == 0)]))
	fin.add_child(lbl("Saved automatically every month.", 13, C_DIM))
	outer(wh).custom_minimum_size.x = 200
	var pic := img("res://art/office.png")
	pic.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pic.custom_minimum_size.y = 260
	outer(fin).custom_minimum_size.x = 260
	add(row([wh, pic, fin]))
	var lt := panel("✉ Letters")
	if me.letters.is_empty():
		lt.add_child(lbl("No letters this month.", 16, C_DIM))
	for l in me.letters:
		lt.add_child(lbl("From %s: “%s”" % [l.from, l.text], 17))
		var r := row()
		for i in l.options.size():
			r.add_child(act_btn(l.options[i], "answerLetter", {"letterId": int(l.id), "option": i}))
		lt.add_child(r)
	add(lt)
	var est := panel("Your Estates (%d/%d)" % [me.buildings.size(), S.MAX_BUILDINGS])
	var fl := HFlowContainer.new()
	est.add_child(fl)
	if me.buildingsFull.is_empty():
		est.add_child(lbl("You own no estates yet. Build one below.", 16, C_DIM))
	for b in me.buildingsFull:
		var card := panel()
		outer(card).custom_minimum_size.x = 230
		card.add_child(img("res://art/bld-%s.png" % b.type, 110))
		card.add_child(head("%s %s" % [S.BUILDINGS[b.type].name, "★".repeat(int(b.level))]))
		card.add_child(lbl(_bdesc(b.type, int(b.level)), 14, C_DIM))
		if b.damaged > 0:
			card.add_child(lbl("Burnt! Out of action for %d mo." % b.damaged, 15, C_RED))
		var sl := HSlider.new()
		sl.min_value = 0
		sl.max_value = b.cap
		sl.step = 1
		sl.value = b.workers
		sl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var bid := int(b.id)
		sl.drag_ended.connect(func(_c): Net.act("setWorkers", {"buildingId": bid, "workers": int(sl.value)}))
		card.add_child(row([lbl("Workers %d/%d" % [b.workers, b.cap], 14, C_TEXT, false), sl]))
		var up := int(round(S.BUILDINGS[b.type].cost * b.level * 0.8))
		var r := row()
		if b.level < S.MAX_LEVEL:
			r.add_child(act_btn("Expand %s" % fmt(up), "upgrade", {"buildingId": bid}, me.gold < up))
		r.add_child(act_btn("Sell", "demolish", {"buildingId": bid}))
		card.add_child(r)
		fl.add_child(outer(card))
	add(est)
	var shop := panel("Build")
	var fl2 := HFlowContainer.new()
	shop.add_child(fl2)
	for t in S.BUILDINGS:
		var card := panel()
		outer(card).custom_minimum_size.x = 230
		card.add_child(img("res://art/bld-%s.png" % t, 110))
		card.add_child(head(S.BUILDINGS[t].name))
		card.add_child(lbl(_bdesc(t), 14, C_DIM))
		card.add_child(act_btn("Build %s" % fmt(S.BUILDINGS[t].cost), "build", {"type": t}, me.gold < S.BUILDINGS[t].cost or me.buildings.size() >= S.MAX_BUILDINGS))
		fl2.add_child(outer(card))
	add(shop)


func _room_townhall() -> void:
	var me = game.me
	var dec: bool = int(game.month) == 11
	var c := panel("Council")
	var mayor = _rival(game.mayorId) if game.mayorId != null else null
	c.add_child(kv([["Mayor", mayor.name if mayor else "none"], ["Tax rate", "%d%%" % round(game.taxRate * 100)], ["Your rank", me.titleName]]))
	c.add_child(lbl("Each January the council elects the Mayor from Councilors and above. Votes go by prestige, and by gold quietly given.", 14, C_DIM))
	if game.mayorId == Net.player_id:
		c.add_child(row([spin("tax", 2, 10, 1, round(game.taxRate * 100)), act_btn("Set tax %", "setTax", func(): return {"rate": float(ui.tax) / 100.0})]))
	if int(me.title) >= 2:
		c.add_child(lbl("Bribe councilors (%s fl spent this year)" % fmt(me.electionBribes), 15, C_DIM))
		c.add_child(row([spin("bribe", 100, 999999, 100, 300), act_btn("Bribe", "bribeCouncil", func(): return {"amount": int(ui.bribe)})]))
	scene_with("res://art/hall.png", c)
	var o := panel("City Offices")
	o.add_child(lbl("Sold each December by sealed bid and held for a year.", 15, C_DIM))
	for k in S.OFFICES:
		var off = S.OFFICES[k]
		var holder = game.offices[k]
		var r := row([lbl("%s: %s\nHolder: %s" % [off.name, off.desc, holder.holderName if holder else "vacant"], 16)])
		if dec and int(me.title) >= int(off.minTitle):
			var key: String = "bid_" + k
			var kk: String = k
			r.add_child(spin(key, 200, 999999, 100, float(me.bids.get(k, 500))))
			r.add_child(act_btn("Raise bid" if me.bids.has(k) else "Bid", "bidOffice", func(): return {"office": kk, "amount": int(ui[key])}))
		else:
			r.add_child(lbl("Auction in December" if not dec else "Guild Master or higher", 14, C_DIM, false))
		o.add_child(r)
	add(o)
	var t := panel("Titles")
	for i in S.TITLES.size():
		var ti = S.TITLES[i]
		t.add_child(row([lbl(("✔ " if i <= int(me.title) else "· ") + ti.name, 16, C_GREEN if i == int(me.title) else (C_TEXT if i < int(me.title) else C_DIM)), lbl("%s pr · %s fl" % [fmt(ti.prestige), fmt(ti.cost)], 15, C_DIM, false)]))
	if int(me.title) + 1 < S.TITLES.size():
		var nx = S.TITLES[int(me.title) + 1]
		t.add_child(act_btn("Purchase " + nx.name, "buyTitle", {}, me.prestige < nx.prestige or me.gold < nx.cost))
	var e := panel("Imperial Loans")
	e.add_child(lbl("Lend to the Emperor: +1 prestige per 100 fl. He promises 20% after 12 months, if he pays.", 15, C_DIM))
	if me.emperorLoan:
		e.add_child(lbl("Outstanding: %s fl" % fmt(me.emperorLoan.amount)))
	else:
		e.add_child(row([spin("emperor", 1000, 999999, 500, 1000), act_btn("Lend", "lendEmperor", func(): return {"amount": int(ui.emperor)})]))
	add(cols([t, e]))


func _room_church() -> void:
	var me = game.me
	var p := panel("The Parish")
	p.add_child(lbl("Alms, once a month. Lifetime alms: %s fl" % fmt(me.totalDonated), 15, C_DIM))
	p.add_child(row([spin("donate", 50, 999999, 50, 200), act_btn("Donate", "donate", func(): return {"amount": int(ui.donate)}, not me.canDonate)]))
	var sin := int(me.sin)
	var st := "Clean" if sin == 0 else ("Troubled" if sin < 5 else ("Heavy" if sin < 8 else "Damned"))
	p.add_child(lbl("Conscience: %s (%d)" % [st, sin], 16, C_RED if sin >= 5 else C_TEXT))
	p.add_child(act_btn("Confess (%d fl)" % (30 * sin), "confess", {}, sin == 0))
	p.add_child(lbl("Family chapel: 6000 fl, +120 prestige, +3 a month", 15, C_DIM))
	p.add_child(lbl("Consecrated", 16, C_GREEN) if me.chapel else act_btn("Endow chapel", "buildChapel"))
	scene_with("res://art/church.png", p)
	var r := panel("Church Ranks")
	for i in S.CHURCH_RANKS.size():
		var cr = S.CHURCH_RANKS[i]
		r.add_child(row([lbl(("✔ " if i <= int(me.churchRank) else "· ") + cr.name, 16, C_GREEN if i == int(me.churchRank) else C_TEXT), lbl("alms %s · fee %s · +%s/mo" % [fmt(cr.get("donated", 0)), fmt(cr.get("fee", 0)), cr.get("monthly", 0)] if i > 0 else "", 14, C_DIM, false)]))
	if int(me.churchRank) + 1 < S.CHURCH_RANKS.size():
		r.add_child(act_btn("Apply: " + S.CHURCH_RANKS[int(me.churchRank) + 1].name, "churchRank"))
	var w := panel("Weddings")
	var any := false
	for i in me.character.children.size():
		var k = me.character.children[i]
		if int(k.age) >= 16 and not k.get("married", false):
			any = true
			w.add_child(row([lbl("%s (%d)" % [k.name, k.age], 16), act_btn("Arrange match (%s fl)" % fmt(400 + int(me.title) * 400), "arrangeMatch", {"child": i})]))
	if not any:
		w.add_child(lbl("No unmarried children of age 16 or older.", 15, C_DIM))
	add(cols([r, w]))


func _room_home() -> void:
	var me = game.me
	var c = me.character
	scene_with("res://art/home.png")
	var fam := panel("House %s, generation %d" % [me.name, me.dynasty])
	var g1 := HBoxContainer.new()
	g1.alignment = BoxContainer.ALIGNMENT_CENTER
	var head_box := VBoxContainer.new()
	head_box.add_child(face("%s:%d" % [me.id, int(me.portrait)], c.name, int(c.age), 64))
	head_box.add_child(lbl("%s, %d (head)" % [c.name, c.age], 16, C_TEXT, false))
	g1.add_child(head_box)
	if c.married:
		var sp := VBoxContainer.new()
		var sn: String = c.get("spouseName", "") if c.get("spouseName", "") else "Spouse"
		sp.add_child(face(me.id + "sp", sn, int(c.spouseAge), 64))
		sp.add_child(lbl("%s, %d" % [sn, c.spouseAge], 16, C_TEXT, false))
		g1.add_child(sp)
	fam.add_child(g1)
	if c.children.size():
		var g2 := HFlowContainer.new()
		g2.alignment = FlowContainer.ALIGNMENT_CENTER
		for i in c.children.size():
			var k = c.children[i]
			var kb := VBoxContainer.new()
			kb.add_child(face(me.id + "k" + str(i), k.name, int(k.age), 44))
			kb.add_child(lbl("%s, %d%s" % [k.name, k.age, " 💍" if k.get("married", false) else ""], 14, C_TEXT, false))
			g2.add_child(kb)
		fam.add_child(g2)
	if not c.married:
		fam.add_child(lbl("You are unmarried. Look for a match in the Tavern.", 15, C_DIM))
	add(fam)
	var amb := panel("Study: Ambitions & Lineage")
	if me.ambitions.is_empty():
		amb.add_child(lbl("Ambitions are off in this game.", 15, C_DIM))
	for a in me.ambitions:
		amb.add_child(lbl(("✔ " if a.done else "☐ ") + a.text + ("" if a.done else "  (+80 prestige)"), 16, C_GREEN if a.done else C_TEXT))
	if me.lineage.is_empty():
		amb.add_child(lbl("You are the founder of your house.", 15, C_DIM))
	for l in me.lineage:
		amb.add_child(lbl("Gen %d: %s died %s, aged %d, in %d" % [l.gen, l.name, l.cause, l.died, l.year], 15))
	var st = me.stats
	var visited := []
	for k in st.visited: visited.append(S.CITIES[k].name)
	var led := panel("Ledgers")
	var pairs := []
	for g in st.produced: pairs.append([S.GOODS[g].name + " produced", fmt(st.produced[g])])
	pairs.append_array([["Market sales", fmt(st.sold) + " fl"], ["Market purchases", fmt(st.bought) + " fl"], ["Caravans sent", st.caravans], ["Cities traded with", ", ".join(visited) if visited.size() else "none"], ["Schemes", st.crimes], ["Duels won/lost", "%d/%d" % [st.duelsWon, st.duelsLost]], ["Letters answered", st.lettersAnswered], ["Highest net worth", fmt(st.maxWorth) + " fl"]])
	led.add_child(kv(pairs))
	add(cols([amb, led]))


func _room_tavern() -> void:
	var me = game.me
	var rv := _rivals_of()
	var p := panel("The Golden Tankard")
	p.add_child(lbl("Stand the house a round: 80 fl, +4 prestige", 15, C_DIM))
	p.add_child(act_btn("Buy a round", "drinks", {}, not me.canDrinks))
	p.add_child(lbl("Festival: 400 fl, 30 grain, 15 wine → +%d prestige%s" % [25 + int(me.title) * 5, " (ready in %d mo.)" % me.festivalIn if me.festivalIn > 0 else ""], 15, C_DIM))
	p.add_child(act_btn("Host a festival", "festival", {}, me.festivalIn > 0))
	if rv.size():
		p.add_child(lbl("Rumours about a rival (40 fl)", 15, C_DIM))
		p.add_child(row([opt("ruTarget", _rival_items(rv)), act_btn("Listen", "rumours", func(): return {"targetId": ui.ruTarget})]))
	scene_with("res://art/tavern.png", p)
	var court := panel("Courtship")
	if me.character.married:
		court.add_child(lbl("You are married to %s." % me.character.get("spouseName", "your spouse"), 16, C_DIM))
	else:
		court.add_child(lbl("New suitors appear every month.", 15, C_DIM))
		for i in me.suitors.size():
			var s = me.suitors[i]
			var info := lbl("%s, %d, %s\nWedding %d fl%s · +%d prestige%s" % [s.name, s.age, s.desc, s.cost, (" · dowry +%d" % s.dowry) if s.dowry > 0 else "", s.prestige, (" · needs " + S.TITLES[int(s.minTitle)].name) if s.minTitle > 0 else ""], 15)
			court.add_child(row([face("suitor%d%d" % [int(game.turn), i], s.name, int(s.age), 40), info, act_btn("Propose", "marry", {"suitor": i}, int(me.title) < int(s.minTitle))]))
	var duel := panel("Affairs of Honour")
	if me.myChallenge != null:
		duel.add_child(lbl("Your challenge to %s awaits an answer." % me.myChallenge, 16))
	elif rv.size():
		duel.add_child(lbl("Challenge a rival head of house. Refusing costs them 25 prestige; the winner gains 40, and the loser may die.", 14, C_DIM))
		duel.add_child(row([lbl("Rival", 15, C_DIM, false), opt("duTarget", _rival_items(rv))]))
		duel.add_child(row([lbl("Weapons", 15, C_DIM, false), opt("duWeapon", [["sword", "Swords (6% fatal)"], ["pistol", "Pistols (15% fatal)"]])]))
		var stances := []
		for st in S.STANCES: stances.append([st, st])
		duel.add_child(row([lbl("Stance", 15, C_DIM, false), opt("duStance", stances)]))
		duel.add_child(act_btn("Throw down the gauntlet", "challenge", func(): return {"targetId": ui.duTarget, "weapon": ui.duWeapon, "stance": ui.duStance}))
	add(cols([court, duel]))


func _room_alley() -> void:
	var me = game.me
	var rv := _rivals_of()
	var can_scheme: bool = me.canIntrigue
	var p := panel("Protection")
	p.add_child(lbl("Watchmen (30 fl a month) make arson and burglary against you far less likely to succeed.", 15, C_DIM))
	p.add_child(act_btn("Dismiss watchmen" if me.watchmen else "Hire watchmen", "toggleWatchmen"))
	p.add_child(lbl("One scheme a month. Caught agents land you in court." + ("" if can_scheme else " You have already schemed this month."), 14, C_DIM))
	scene_with("res://art/alley.png", p)
	if rv.is_empty():
		var n := panel()
		n.add_child(lbl("No rivals to scheme against.", 16, C_DIM))
		add(n)
		return
	var spy := panel("Spies")
	if me.spy != null:
		spy.add_child(lbl("Your spy watches %s (%d months left). Reports arrive in your messages." % [me.spy.target, me.spy.monthsLeft], 16))
		for e in me.spy.evidence:
			spy.add_child(row([lbl("%s against %s" % [e.crime, e.victim], 15), lbl("used", 14, C_DIM, false) if e.used else act_btn("Press charges (100 fl)", "pressCharges", {"index": int(e.i)})]))
		spy.add_child(act_btn("Recall spy", "recallSpy"))
	else:
		spy.add_child(lbl("300 fl: a clerk reports on a rival for 6 months and records their schemes as evidence.", 14, C_DIM))
		spy.add_child(row([opt("spTarget", _rival_items(rv)), act_btn("Plant a spy", "hireSpy", func(): return {"targetId": ui.spTarget})]))
	var band := panel("Robber Band: %d men" % me.brigands)
	band.add_child(lbl("60 fl to recruit each man; 25 fl a month upkeep. The watch may break the band up and name you.", 14, C_DIM))
	var r := row([spin("brig", 1, 10, 1, 3), act_btn("Recruit", "hireBrigands", func(): return {"count": int(ui.brig)})])
	if me.brigands > 0:
		r.add_child(act_btn("Disband", "dismissBrigands"))
	band.add_child(r)
	var am := []
	for x in rv: am.append([x.id, "%s (%d on the road)" % [x.name, x.caravans]])
	band.add_child(lbl("Ambush a caravan (2+ men)", 15, C_DIM))
	band.add_child(row([opt("amTarget", am), act_btn("Ambush", "ambush", func(): return {"targetId": ui.amTarget}, me.brigands < 2 or not can_scheme)]))
	band.add_child(lbl("Raid a warehouse (3+ men)", 15, C_DIM))
	band.add_child(row([opt("rdTarget", _rival_items(rv)), act_btn("Raid", "raid", func(): return {"targetId": ui.rdTarget}, me.brigands < 3 or not can_scheme)]))
	add(cols([spy, band]))
	var ar := panel("Arson (400 fl)")
	var on_rival := func(): _render_game(true)
	ar.add_child(row([lbl("Rival", 15, C_DIM, false), opt("sabTarget", _rival_items(rv), on_rival)]))
	var target = _rival(ui.sabTarget)
	var blds := []
	if target:
		for b in target.buildings:
			blds.append([int(b.id), "%s %s%s" % [S.BUILDINGS[b.type].name, "★".repeat(int(b.level)), " (burnt)" if b.damaged > 0 else ""]])
	if blds.size():
		ar.add_child(row([lbl("Building", 15, C_DIM, false), opt("sabBuilding", blds)]))
	ar.add_child(act_btn("Hire arsonists", "sabotage", func(): return {"targetId": ui.sabTarget, "buildingId": int(ui.get("sabBuilding", 0))}, blds.is_empty() or not can_scheme))
	var sl := panel("Slander (250 fl)")
	sl.add_child(row([opt("slTarget", _rival_items(rv)), act_btn("Spread rumours", "slander", func(): return {"targetId": ui.slTarget}, not can_scheme)]))
	add(cols([ar, sl]))


class Chart extends Control:
	var series := []
	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Color(0, 0, 0, 0.3))
		var lo := 0.0
		var hi := 1.0
		for s in series:
			for v in s.values:
				lo = min(lo, v)
				hi = max(hi, v)
		for s in series:
			var pts := PackedVector2Array()
			var n: int = s.values.size()
			for i in n:
				pts.append(Vector2(10 + (size.x - 20) * i / max(1, n - 1), size.y - 10 - (size.y - 20) * (s.values[i] - lo) / (hi - lo)))
			if pts.size() > 1:
				draw_polyline(pts, s.color, 3.0 if s.me else 1.6)


func _room_standings() -> void:
	var cols_ := [Color("#e0705e"), Color("#5c8fc4"), Color("#7fcf6a"), Color("#e8b94c"), Color("#c08a5a"), Color("#b48ad0"), Color("#5ac0c0"), Color("#cccccc")]
	var ch := Chart.new()
	ch.custom_minimum_size.y = 220
	var legend := []
	var i := 0
	for r in game.rivals:
		var vals := []
		for v in r.worthHistory: vals.append(float(v))
		ch.series.append({"values": vals, "color": cols_[i % cols_.size()], "me": r.id == Net.player_id})
		legend.append("[color=#%s]■[/color] %s" % [cols_[i % cols_.size()].to_html(false), _esc(r.name)])
		i += 1
	var p := panel("Net worth over the last 5 years")
	p.add_child(ch)
	var lg := RichTextLabel.new()
	lg.bbcode_enabled = true
	lg.fit_content = true
	lg.text = "   ".join(legend)
	p.add_child(lg)
	add(p)
	var t := panel("Standings")
	t.add_child(lbl("Score = net worth + 15 × prestige + 2000 × rank. The game ends in %d, or when a house becomes Count Palatine." % game.endYear, 15, C_DIM))
	var k := 0
	for r in game.rankings:
		k += 1
		var pl = _rival(r.id)
		t.add_child(row([lbl(str(k), 16, C_DIM, false), face("%s:%d" % [pl.id, int(pl.get("portrait", 0))], pl.head.name, int(pl.head.age), 26), lbl("%s · %s" % [pl.name, pl.titleName], 16), lbl("%s fl · %s pr · %s" % [fmt(pl.netWorth), fmt(pl.prestige), fmt(r.score)], 16, C_GOLD, false)]))
	add(t)


# ---------------------------------------------------------------- messages
func _on_message(m: Dictionary) -> void:
	match m.type:
		"welcome":
			S = m.static
			if screen == "connect":
				_show("browser")
			if autotest and lobby == null and _at_stage == 0:
				Net.send({"type": "createLobby", "settings": {"name": "Godot test", "difficulty": "hard"}})
		"lobbies":
			lobbies = m.lobbies
			_render_lobby_list()
			if lobby == null and game == null:
				_show("browser")
		"lobby":
			lobby = m.lobby
			if lobby == null:
				game = null
				_show("browser")
			else:
				_render_lobby()
				if lobby.status == "waiting":
					_show("lobby")
				if autotest:
					_autotest_lobby()
		"chat":
			if lobby:
				lobby.chat.append(m.entry)
				_render_chat()
		"game":
			var prev_turn = game.turn if game else null
			var had_trial: bool = game != null and game.me != null and game.me.trial != null
			var had_duel: bool = game != null and game.me != null and game.me.duel != null
			game = m.state
			deadline = float(m.deadline) if m.deadline != null else 0.0
			ready_ids = m.readyIds
			_show("game")
			_render_game(prev_turn == null or prev_turn != game.turn)
			if prev_turn != null and prev_turn != game.turn:
				toast("A new month: " + game.date)
			if game.me and game.me.trial != null and not had_trial:
				toast("You are summoned to court!", true)
			if game.me and game.me.duel != null and not had_duel:
				toast("%s challenges you to a duel!" % game.me.duel.fromName, true)
			if game.status == "finished" and prev_turn != null and prev_turn != game.turn:
				_show_end()
			if autotest:
				_autotest_game()
		"actionResult":
			toast(m.message if m.ok else m.error, not m.ok)
			if autotest:
				print("ACTION ", "ok " if m.ok else "err ", m.message if m.ok else m.error)
		"error":
			toast(m.error, true)
			if autotest:
				print("ERROR ", m.error)


func _show_end() -> void:
	var w = _rival(game.winnerId)
	var d := AcceptDialog.new()
	d.title = "The age has ended"
	var txt := ("Your house triumphs!\n\n" if w and w.id == Net.player_id else "") + ("House %s is the greatest of its age.\n\n" % w.name if w else "")
	var i := 0
	for r in game.rankings:
		i += 1
		txt += "%d. %s — %s\n" % [i, r.name, fmt(r.score)]
	d.dialog_text = txt
	add_child(d)
	d.popup_centered()


# ---------------------------------------------------------------- automated smoke test (LC_AUTOTEST=1)
var _at_stage := 0
func _autotest_lobby() -> void:
	if _at_stage == 0 and screen == "lobby" and lobby.members.size() == 1:
		_at_stage = 1
		Net.send({"type": "addBot"})
	elif _at_stage == 1 and lobby.members.size() == 2:
		_at_stage = 2
		Net.send({"type": "startGame"})


func _autotest_game() -> void:
	if _at_stage == 2:
		_at_stage = 3
		Net.act("build", {"type": "farm"})
		Net.act("buy", {"good": "grain", "qty": 30})
		Net.act("marry", {"suitor": 0})
		Net.act("hireBrigands", {"count": 2})
		Net.act("challenge", {"targetId": _rivals_of()[0].id, "weapon": "sword", "stance": "balanced"})
		await get_tree().create_timer(0.5).timeout
		var shots := OS.get_environment("LC_SHOTS")
		for t in TABS:
			tab = t[0]
			_render_game(true)
			print("RENDERED ", t[0], " children=", content.get_child_count())
			if shots != "":
				for i in 4:
					await get_tree().process_frame
				get_viewport().get_texture().get_image().save_png("%s/%s.png" % [shots, t[0]])
		Net.send({"type": "endTurn"})
	elif _at_stage == 3 and int(game.turn) >= 1:
		_at_stage = 4
		print("TURN ", game.turn, " DATE ", game.date, " GOLD ", game.me.gold, " BUILDINGS ", game.me.buildings.size())
		await get_tree().create_timer(0.3).timeout
		get_tree().quit(0)
