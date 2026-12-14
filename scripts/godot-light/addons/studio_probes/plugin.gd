# Bakes the LightmapGI in studio.scn with the editor's own lightmapper and
# writes its probe set to $STUDIO_LIGHT/probes.json. Does nothing unless
# STUDIO_LIGHT is set, so opening the project by hand stays harmless.
@tool
extends EditorPlugin

func _enter_tree() -> void:
	if OS.get_environment("STUDIO_LIGHT").is_empty():
		return
	_bake.call_deferred()

func _find_button(node: Node, label: String) -> Button:
	if node is Button and (node as Button).text == label:
		return node
	for child in node.get_children():
		var found := _find_button(child, label)
		if found:
			return found
	return null

func _dialog_text(node: Node) -> String:
	if node is AcceptDialog and (node as AcceptDialog).visible:
		return (node as AcceptDialog).dialog_text
	for child in node.get_children():
		var text := _dialog_text(child)
		if not text.is_empty():
			return text
	return ""

func _file_dialog(node: Node) -> EditorFileDialog:
	if node is EditorFileDialog and (node as EditorFileDialog).visible:
		return node
	for child in node.get_children():
		var found := _file_dialog(child)
		if found:
			return found
	return null

func _bake() -> void:
	var out := OS.get_environment("STUDIO_LIGHT")
	for i in 30:
		await get_tree().process_frame
	EditorInterface.open_scene_from_path("res://studio.scn")
	for i in 10:
		await get_tree().process_frame
	var root := EditorInterface.get_edited_scene_root()
	var lightmap: LightmapGI = root.get_node("LightmapGI")
	lightmap.light_data = null
	EditorInterface.edit_node(lightmap)
	for i in 10:
		await get_tree().process_frame
	var button := _find_button(EditorInterface.get_base_control(), "Bake Lightmaps")
	if button == null:
		printerr("Bake Lightmaps button not found")
		get_tree().quit(1)
		return
	var started := Time.get_ticks_msec()
	button.pressed.emit()
	# The first bake of a scene asks where to save the lightmap data.
	await get_tree().process_frame
	var save := _file_dialog(EditorInterface.get_base_control())
	if save:
		save.hide()
		save.file_selected.emit("res://studio.lmbake")
	while lightmap.light_data == null and Time.get_ticks_msec() - started < 4 * 3600 * 1000:
		await get_tree().create_timer(1.0).timeout
		var message := _dialog_text(EditorInterface.get_base_control())
		if not message.is_empty():
			printerr("The editor reported: ", message)
			break
	if lightmap.light_data == null:
		printerr("The lightmap bake produced no data")
		get_tree().quit(1)
		return
	var probes: Dictionary = lightmap.light_data.get("probe_data")
	var points: PackedVector3Array = probes.get("points", PackedVector3Array())
	var sh: PackedColorArray = probes.get("sh", PackedColorArray())
	var flat_points := []
	for p in points:
		flat_points.append_array([p.x, p.y, p.z])
	var flat_sh := []
	for c in sh:
		flat_sh.append_array([c.r, c.g, c.b])
	var file := FileAccess.open(out.path_join("probes.json"), FileAccess.WRITE)
	file.store_string(JSON.stringify({
		"points": flat_points, "sh": flat_sh,
		"tetrahedra": Array(probes.get("tetrahedra", PackedInt32Array())),
		"seconds": (Time.get_ticks_msec() - started) / 1000.0,
	}))
	file.close()
	print("Wrote %d probes in %.0fs" % [points.size(), (Time.get_ticks_msec() - started) / 1000.0])
	get_tree().quit(0)
