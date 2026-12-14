# Rebuild the exported studio as a Godot scene for the LightmapGI bake.
# godot --headless --path scripts/godot-light --script build.gd -- <export folder>
# Reads scene.json, mesh.bin and sky.bin written by exportStudioLight.cjs and
# bakeStudioLight.py. Three.js and Godot share axes (Y up, right-handed), so
# positions copy across unchanged.
extends SceneTree

const REACH := 6.0  # metres of terrace and trees kept around the studio

func _init() -> void:
	var folder: String = OS.get_cmdline_user_args()[0]
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(folder.path_join("scene.json")))
	var raw := FileAccess.get_file_as_bytes(folder.path_join("mesh.bin")).to_float32_array()
	var bounds: Dictionary = data.studio.bounds
	var keep := AABB(Vector3(bounds.x[0] - REACH, -1.0, bounds.z[0] - REACH),
		Vector3(bounds.x[1] - bounds.x[0] + 2 * REACH, data.studio.height + 4.0, bounds.z[1] - bounds.z[0] + 2 * REACH))

	var root := Node3D.new()
	root.name = "Studio"
	var materials: Array[StandardMaterial3D] = []
	for spec in data.materials:
		var material := StandardMaterial3D.new()
		var albedo: Array = spec.albedo
		material.albedo_color = Color(minf(albedo[0], .92), minf(albedo[1], .92), minf(albedo[2], .92))
		material.roughness = maxf(spec.roughness, .3)
		material.metallic = spec.metalness
		materials.append(material)

	var offset := 0
	var kept := 0
	var triangles := 0
	for index in data.meshes.size():
		var record: Dictionary = data.meshes[index]
		var count: int = record.vertices
		var start := offset
		offset += count * 8
		var points := PackedVector3Array()
		var normals := PackedVector3Array()
		points.resize(count)
		normals.resize(count)
		var box := AABB()
		for i in count:
			var o := start + i * 8
			points[i] = Vector3(raw[o], raw[o + 1], raw[o + 2])
			normals[i] = Vector3(raw[o + 3], raw[o + 4], raw[o + 5])
			box = AABB(points[i], Vector3.ZERO) if i == 0 else box.expand(points[i])
		if not keep.intersects(box) or count < 3:
			continue
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = points
		arrays[Mesh.ARRAY_NORMAL] = normals
		var mesh := ArrayMesh.new()
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		mesh.surface_set_material(0, materials[int(record.material)])
		# Coarse texels are enough: the probes, not these maps, are the product.
		if mesh.lightmap_unwrap(Transform3D.IDENTITY, 0.12) != OK:
			push_warning("Skipped mesh %d: no lightmap UVs" % index)
			continue
		var instance := MeshInstance3D.new()
		instance.name = "m%d" % index
		instance.mesh = mesh
		instance.gi_mode = GeometryInstance3D.GI_MODE_STATIC
		root.add_child(instance)
		instance.owner = root
		kept += 1
		triangles += count / 3

	# Only the sun's bounce is baked; its direct light stays real-time.
	for spec in data.lights:
		if spec.type != "DirectionalLight":
			continue
		var sun := DirectionalLight3D.new()
		sun.name = "Sun"
		var color: Array = spec.color
		sun.light_color = Color(color[0], color[1], color[2])
		# Godot light energy 1 delivers an irradiance of pi; sky radiance maps 1:1.
		sun.light_energy = spec.intensity / PI
		sun.light_bake_mode = Light3D.BAKE_DYNAMIC
		sun.shadow_enabled = true
		var from := Vector3(spec.position[0], spec.position[1], spec.position[2])
		var to := Vector3(spec.target[0], spec.target[1], spec.target[2])
		root.add_child(sun)
		sun.owner = root
		sun.look_at_from_position(from, to, Vector3.UP)

	# The photographed lakeshore, laid out in Godot's panorama convention by
	# bakeStudioLight.py at the same radiance Cycles uses.
	var sky_bytes := FileAccess.get_file_as_bytes(folder.path_join("sky-godot.bin"))
	var sky_image := Image.create_from_data(1024, 512, false, Image.FORMAT_RGBF, sky_bytes)
	var panorama := PanoramaSkyMaterial.new()
	panorama.panorama = ImageTexture.create_from_image(sky_image)
	panorama.energy_multiplier = 1.0
	var sky := Sky.new()
	sky.sky_material = panorama

	var lightmap := LightmapGI.new()
	lightmap.name = "LightmapGI"
	lightmap.quality = LightmapGI.BAKE_QUALITY_MEDIUM
	lightmap.bounces = 4
	lightmap.interior = false
	lightmap.use_denoiser = true
	lightmap.directional = false
	lightmap.texel_scale = 1.0
	lightmap.max_texture_size = 8192
	# The scene's own environment: the custom-sky mode bakes no sky light
	# when the editor runs without a visible viewport.
	lightmap.environment_mode = LightmapGI.ENVIRONMENT_MODE_SCENE
	var environment := Environment.new()
	environment.background_mode = Environment.BG_SKY
	environment.sky = sky
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	environment.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var world := WorldEnvironment.new()
	world.name = "WorldEnvironment"
	world.environment = environment
	root.add_child(world)
	world.owner = root
	lightmap.generate_probes_subdiv = LightmapGI.GENERATE_PROBES_SUBDIV_16
	root.add_child(lightmap)
	lightmap.owner = root

	var packed := PackedScene.new()
	packed.pack(root)
	var error := ResourceSaver.save(packed, "res://studio.scn", ResourceSaver.FLAG_COMPRESS)
	root.free()
	print("Built %d meshes, %d triangles; saved with code %d" % [kept, triangles, error])
	quit(error)
