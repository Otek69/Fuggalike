class_name Portrait
## Procedural pixel portraits. Same algorithm and seeds as the web client, so a
## merchant looks the same in the browser and on a phone.

const M := 0xFFFFFFFF
const FEMALE := ["Anna", "Barbara", "Sibylla", "Regina", "Veronika", "Ursula", "Felicitas", "Magdalena"]
static var _cache := {}


static func _hash(s: String) -> int:
	var h := 2166136261
	for i in s.length():
		h = ((h ^ s.unicode_at(i)) * 16777619) & M
	return h


static func make(seed: String, name: String, age: int, px: int = 64) -> ImageTexture:
	var key := "%s|%s|%d|%d" % [seed, name, mini(9, age / 8), px]
	if _cache.has(key):
		return _cache[key]
	var st := [_hash(seed)]
	var r := func() -> float:
		var s: int = st[0]
		s = (((s ^ (s >> 15)) * 2246822507) & M) ^ (((s ^ (s >> 13)) * 3266489909) & M)
		st[0] = s
		return float(s) / 4294967296.0
	var female := FEMALE.has(name)
	var child := age < 14
	var old := age >= 50
	var W := 24
	var H := 28
	var img := Image.create(W, H, false, Image.FORMAT_RGBA8)
	var f := func(col: Color, a: int, b: int, w: int, h: int) -> void:
		for y in range(maxi(0, b), mini(H, b + h)):
			for x in range(maxi(0, a), mini(W, a + w)):
				if col.a >= 1.0:
					img.set_pixel(x, y, col)
				else:
					img.set_pixel(x, y, img.get_pixel(x, y).blend(col))
	var skins := ["#e8b98f", "#d9a378", "#c88d62", "#f0c9a2"]
	var hairs := ["#3a2416", "#6b4423", "#a0703a", "#1f1a16", "#8a5a2c"]
	var cloths := ["#7a2420", "#2a4670", "#2f5a2a", "#4a2a5a", "#1e1e24", "#6a4a20"]
	var bgs := ["#3c5a3a", "#5a2e2a", "#2e3e5a", "#5a4a2a"]
	var skin := Color(skins[int(r.call() * skins.size())])
	var hair: Color
	if old:
		hair = Color("#b8b0a4") if r.call() < 0.5 else Color("#8f877c")
	else:
		hair = Color(hairs[int(r.call() * hairs.size())])
	var cloth := Color(cloths[int(r.call() * cloths.size())])
	f.call(Color(bgs[int(r.call() * bgs.size())]), 0, 0, W, H)
	for i in 40:
		f.call(Color(0, 0, 0, 0.12), int(r.call() * W), int(r.call() * H), 1, 1)
	var top := 9 if child else 6
	var fw := 8 if child else 10
	var fx := (W - fw) / 2
	var fh := 9 if child else 11
	var lace := Color("#e9e2d0")
	f.call(cloth, 3, top + fh + 1, W - 6, H)
	f.call(Color(1, 1, 1, 0.12), 3, top + fh + 1, W - 6, 1)
	if female:
		f.call(lace, fx + 1, top + fh + 1, fw - 2, 3)
	else:
		f.call(lace, fx + 2, top + fh, fw - 4, 2)
		if r.call() < 0.5:
			f.call(Color("#c89a3a"), fx + 3, top + fh + 3, fw - 6, 1)
	if not female and not child and r.call() < 0.6:
		f.call(Color("#5a3a20"), 3, top + fh + 1, 3, H)
		f.call(Color("#5a3a20"), W - 6, top + fh + 1, 3, H)
	f.call(skin, fx + 3, top + fh - 1, fw - 6, 3)
	f.call(skin, fx, top, fw, fh)
	f.call(Color(0, 0, 0, 0.12), fx + fw - 2, top, 2, fh)
	f.call(Color("#1a120b"), fx + 2, top + 4, 2, 1)
	f.call(Color("#1a120b"), fx + fw - 4, top + 4, 2, 1)
	f.call(Color(0, 0, 0, 0.25), fx + fw / 2, top + 5, 1, 2)
	f.call(Color("#8a3a2a"), fx + 3, top + fh - 3, fw - 6, 1)
	if old:
		f.call(Color(0, 0, 0, 0.18), fx + 1, top + 2, fw - 2, 1)
		f.call(Color(0, 0, 0, 0.15), fx + 2, top + fh - 4, 1, 1)
	if female:
		f.call(hair, fx - 1, top - 1, fw + 2, 3)
		f.call(hair, fx - 2, top, 2, fh + 3)
		f.call(hair, fx + fw, top, 2, fh + 3)
		f.call(lace, fx - 2, top - 3, fw + 4, 3)
	else:
		f.call(hair, fx - 1, top - 1, fw + 2, 2)
		f.call(hair, fx - 1, top, 1, 5)
		f.call(hair, fx + fw, top, 1, 5)
		if not child and r.call() < 0.55:
			f.call(hair, fx, top + fh - 4, fw, 4)
			f.call(skin, fx + 3, top + fh - 4, fw - 6, 1)
			f.call(Color("#8a3a2a"), fx + 3, top + fh - 3, fw - 6, 1)
		var capc := Color("#1a1a1e") if r.call() < 0.5 else cloth
		if not child and r.call() < 0.8:
			f.call(capc, fx - 3, top - 3, fw + 6, 3)
			f.call(capc, fx - 1, top - 4, fw + 2, 1)
			f.call(Color(1, 1, 1, 0.15), fx - 3, top - 3, fw + 6, 1)
	img.resize(px, int(round(px * float(H) / W)), Image.INTERPOLATE_NEAREST)
	var tex := ImageTexture.create_from_image(img)
	_cache[key] = tex
	return tex
