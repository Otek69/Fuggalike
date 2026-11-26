extends Node
## Connection to the Ledger & Crown server. Speaks the same JSON protocol as the web client.

signal message(msg: Dictionary)
signal connection_changed(connected: bool)

const CFG_PATH := "user://settings.cfg"

var ws := WebSocketPeer.new()
var url := ""
var token := ""
var player_name := ""
var player_id := ""
var active := false
var _state := WebSocketPeer.STATE_CLOSED
var _retry_in := 0.0
var _backoff := 0.5
var cfg := ConfigFile.new()


func _ready() -> void:
	cfg.load(CFG_PATH)
	url = cfg.get_value("net", "url", "ws://127.0.0.1:3000")
	token = cfg.get_value("net", "token", "")
	player_name = cfg.get_value("net", "name", "")


func save_cfg() -> void:
	cfg.set_value("net", "url", url)
	cfg.set_value("net", "token", token)
	cfg.set_value("net", "name", player_name)
	cfg.save(CFG_PATH)


func open(server_url: String, name: String) -> void:
	url = server_url.strip_edges().trim_suffix("/")
	if not (url.begins_with("ws://") or url.begins_with("wss://")):
		url = "ws://" + url
	if name.strip_edges() != "":
		player_name = name.strip_edges()
	save_cfg()
	active = true
	_connect()


func _connect() -> void:
	ws = WebSocketPeer.new()
	ws.inbound_buffer_size = 1 << 20
	var q := "?token=%s&name=%s" % [token.uri_encode(), player_name.uri_encode()]
	var err := ws.connect_to_url(url + "/ws" + q)
	if err != OK:
		_retry_in = _backoff


func _process(delta: float) -> void:
	if not active:
		return
	ws.poll()
	var st := ws.get_ready_state()
	if st != _state:
		_state = st
		connection_changed.emit(st == WebSocketPeer.STATE_OPEN)
		if st == WebSocketPeer.STATE_OPEN:
			_backoff = 0.5
			send({"type": "hello", "name": player_name})
		elif st == WebSocketPeer.STATE_CLOSED:
			_retry_in = _backoff
			_backoff = min(8.0, _backoff * 2.0)
	if st == WebSocketPeer.STATE_OPEN:
		while ws.get_available_packet_count() > 0:
			var m = JSON.parse_string(ws.get_packet().get_string_from_utf8())
			if typeof(m) != TYPE_DICTIONARY:
				continue
			if m.get("type") == "welcome":
				token = m["token"]
				player_name = m["name"]
				player_id = m["playerId"]
				save_cfg()
			message.emit(m)
	elif st == WebSocketPeer.STATE_CLOSED and _retry_in > 0.0:
		_retry_in -= delta
		if _retry_in <= 0.0:
			_connect()


func is_open() -> bool:
	return ws.get_ready_state() == WebSocketPeer.STATE_OPEN


func send(d: Dictionary) -> void:
	if is_open():
		ws.send_text(JSON.stringify(d))


func act(kind: String, args: Dictionary = {}) -> void:
	send({"type": "action", "kind": kind, "args": args})
