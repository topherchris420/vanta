extends Node3D
## The ship is the local reference frame. The sea and horizon move around it.
## +X runs from port to starboard. -Z is the distance forward from the aft Boat Deck.

const SURFACE = preload("res://shaders/ship.gdshader")
const GLOW = preload("res://shaders/mote.gdshader")
const SEA = preload("res://shaders/ocean.gdshader")
const SKY = preload("res://shaders/sky.gdshader")
const SHADOW = preload("res://shaders/shadow.gdshader")
const SET = preload("res://geo/olympic.glb")
const ROLES = {
	"traveller":preload("res://geo/traveller.glb"),"steward":preload("res://geo/steward.glb"),
	"lady_pearl":preload("res://geo/lady_pearl.glb"),
	"bass": preload("res://geo/bass.glb"), "violin_lead":preload("res://geo/violin_lead.glb"),
	"cello_young":preload("res://geo/cello_young.glb"), "player":preload("res://geo/player.glb"),
	"concert":preload("res://geo/concert.glb"),
	"passenger": preload("res://geo/passenger.glb"), "lady": preload("res://geo/lady.glb"),
	"seaman": preload("res://geo/seaman.glb"), "lady_alt": preload("res://geo/lady_alt.glb"),
	"passenger_alt": preload("res://geo/passenger_alt.glb"), "cello": preload("res://geo/cello.glb"),
	"violin": preload("res://geo/violin.glb"), "violin_scarf": preload("res://geo/violin_scarf.glb")
}
const WHEEL = Vector3(3.77,1.20,-27.45)
const GATE = Vector3(4.55,1.10,-67.7)
const HUME = Vector3(5.72,1.43,-103.54)
const FALLS = Vector3(2.87,.57,-47.75)
const AIR = Vector3(3.93,.776,-28.27)
var visual: Node3D
var sea: MeshInstance3D
var sky: MeshInstance3D
var props := {}
var materials := {}
var scene_info: Dictionary
var blocks: Array[Rect2] = []
var people: Array = []
var runners := []
var band := []
var performing:=false
var studying:=false
var lamplight
var props_in_play:=[]
var guest_list:=[]
var trapped: Dictionary
var spray := []
var rescue_boats := []
var lights := []
var glows := {}
var breath=[]
var opaque_depths=[]
var bill: QuadMesh
var oval: PlaneMesh
var pupil: ShaderMaterial
var foot: ShaderMaterial
var ship_time := 0.
var grid := 1.
var last_grid := -1.
var rng := RandomNumberGenerator.new()
var loose := []
var blackout := 0.
var old_blackout := 0.
var scan := 0.
var old_scan:=0.
var wardrobe:=[]
var sparks:=[]
var lurch_at:=Vector3.ZERO
var sparktime:=-9.
var rng_effect:=RandomNumberGenerator.new()
var flash := 0.
var water_level := -18.
var slope := 0.
var list := 0.
var saved := false
var gate_man: Dictionary
var cloud_mat: ShaderMaterial
var fog_mat: ShaderMaterial
var pressure_mat: ShaderMaterial
var smoke := []
var clouds := []

func _ready():
	rng.seed = 1912
	scene_info=JSON.parse_string(FileAccess.get_file_as_string("res://geo/deck.json"))
	bill=QuadMesh.new()
	oval=PlaneMesh.new()
	oval.size=Vector2.ONE
	foot=make_shader(SHADOW,{"sprite":preload("res://art/shade.png")})
	visual=SET.instantiate()
	add_child(visual)
	for entry in scene_info.blocks:
		blocks.append(Rect2(entry[0],entry[1],entry[2]-entry[0],entry[3]-entry[1]).grow(.255))
	for node in visual.find_children("*","MeshInstance3D",true,false):
		if node.name in ["UpperWorks"]:opaque_depths.append(node)
		if node.name in ["Line","Wheel","Gate","Stand","Tender","LooseTrunk","Manometer"]:
			props[String(node.name)]=node
			node.visible=false
		if node.name in ["Gate","Gateposts","Line","Wheel","Trunks","SteamValve","Manometer","PersonalEffects"]:props_in_play.append(node)
		for i in range(node.mesh.get_surface_count()):
			var imported=node.mesh.surface_get_material(i)
			var key=String(imported.resource_name)
			if not materials.has(key):
				var kind=0
				match key:
					"boards": kind=1
					"teak","varnish","oak","cedar": kind=2
					"bronze","gold","brass","silver","copper": kind=3
					"opal","cabin":kind=4
					"flame":kind=5
					"glass":kind=6
					"paint","sheer":kind=8
				var col=Color.from_string(scene_info.palette.get(key,"ffffff"),Color.WHITE)
				materials[key]=finish(kind,Vector3(col.r,col.g,col.b))
			node.set_surface_override_material(i,materials[key])
	pupil=finish(7,Vector3.ONE)
	materials["people"]=pupil
	wardrobe.append(pupil)
	for c in [Vector3(.645,.813,1.24),Vector3(1.14,.719,.572),Vector3(.627,.68,.728),Vector3(.68,1.16,.877),Vector3(.916,.785,1.14)]:
		var m=pupil.duplicate()
		m.set_shader_parameter("dye",c)
		wardrobe.append(m)
		materials["cloth"+str(wardrobe.size())]=m
	for key in ["Wheel","Gate","Line","Manometer"]:
		props[key].show()
	props.Wheel.position=WHEEL
	props.Manometer.position=Vector3(3.859,1.824,-27.857)
	props.Gate.position=Vector3(.51,0,-67.7)
	props.Line.position=Vector3(FALLS.x,.01,FALLS.z)
	build_sea()
	build_lighting()
	build_people()
	build_debris()
	build_signs()
	if DisplayServer.get_name()!="headless":
		lamplight=preload("res://lamplight.gd").new()
		lamplight.setup(self)
	set_beginning()

func make_shader(shader,params):
	var m=ShaderMaterial.new()
	m.shader=shader
	for key in params:
		m.set_shader_parameter(key,params[key])
	return m

func finish(kind,col):
	return make_shader(SURFACE,{"kind":kind,"tint":col,
		"timber":preload("res://art/timber.png"),"aura":preload("res://art/deck_aura.png"),
		"stitch":preload("res://art/weave.png"),
		"metal":preload("res://art/patina.png"),"fixtures":preload("res://art/lamps.png")})

func instance(geometry,mat,where=Vector3.ZERO):
	var obj=MeshInstance3D.new()
	obj.mesh=geometry
	obj.material_override=mat
	obj.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	obj.position=where
	add_child(obj)
	return obj

func prop(key,where,heading=0.):
	var obj=props[key].duplicate()
	obj.transform=Transform3D(Basis(Vector3.UP,heading),where)
	add_child(obj)
	obj.visible=true
	return obj

func glow(tex,col):
	return make_shader(GLOW,{"sprite":tex,"tone":Vector4(col.r,col.g,col.b,col.a)})

func point(mat,pos,w,h):
	var b=instance(bill,mat,pos)
	b.scale=Vector3(w,h,1.)
	b.extra_cull_margin=max(w,h)
	return b

func build_sea():
	var plane=PlaneMesh.new()
	plane.size=Vector2(1350,1350)
	plane.subdivide_width=132
	plane.subdivide_depth=132
	sea=instance(plane,make_shader(SEA,{"ripples":preload("res://art/wash.png")}))
	var sphere=SphereMesh.new()
	sphere.radius=710
	sphere.height=1420
	sky=instance(sphere,make_shader(SKY,{"field":preload("res://art/stars.png"),"mist":preload("res://art/patina.png")}))
	for j in range(12):
		var loc=Vector3(-rng.randf_range(15,75),0,-rng.randf_range(-25,161))
		if j==1:loc=Vector3(-13,0,-92)
		var obj=prop("Tender",loc,rng.randf_range(-2.7,2.6))
		var halo=point(glow(preload("res://art/bloom.png"),Color(1.,.49,.16,.8)),loc,2.8,2.8)
		rescue_boats.append([obj,loc,halo])

func build_lighting():
	glows.lamp=glow(preload("res://art/bloom.png"),Color(1.0,.64,.287,.454))
	glows.light=glow(preload("res://art/bloom.png"),Color(1.0,.66,.31,.26))
	glows.mist=glow(preload("res://art/mist.png"),Color(.9,.758,.52,.103))
	for l in scene_info.lamps:
		var p=Vector3(l[0],l[1],l[2])
		lights.append(point(glows.lamp,p+Vector3(-.129,0,.029),3.44,3.44))
		lights.append(point(glows.light,p+Vector3(-.14,0,.038),5.9,1.54))
		if p.x<14:lights.append(point(glows.mist,p-Vector3(.18,.63,0),4.71,4.07))
	pressure_mat=glow(preload("res://art/mist.png"),Color(.763,.894,1.,.18))
	cloud_mat=glow(preload("res://art/mist.png"),Color(.374,.462,.583,.116))
	fog_mat=glow(preload("res://art/mist.png"),Color(.415,.483,.567,.119))
	var breath_mat=glow(preload("res://art/mist.png"),Color(.717,.825,.918,.187))
	for i in range(14):
		var mist=point(breath_mat,Vector3.ZERO,.31,.28)
		mist.hide()
		breath.append(mist)
	var spark_mat=glow(preload("res://art/bloom.png"),Color(1.,.59,.224,1.41))
	rng_effect.seed=1713
	for i in range(55):
		var fleck=point(spark_mat,Vector3.ZERO,.21,.63)
		fleck.hide()
		sparks.append([fleck,Vector3(rng_effect.randf_range(-4.72,.31),rng_effect.randf_range(-2.41,2.81),rng_effect.randf_range(-1.70,1.43)),rng_effect.randf_range(.34,1.65),rng_effect.randf_range(.03,.64)])
	for i in 20:
		spray.append(point(pressure_mat,AIR,1.7,1.7))
	for i in 42:
		var p=Vector3(rng.randf_range(-5.3,7.9),rng.randf_range(.35,3.4),-rng.randf_range(1,147))
		clouds.append([point(cloud_mat,p,11.,3.21),p])
	for i in 30:
		var p=Vector3(14,21.21,-(62+(i%3)*35)+2.78)
		smoke.append([point(fog_mat,p,9.,6.),p])
	for i in 3:
		var p=Vector3(14,21.1,-(62+i*35)+2.78)
		point(cloud_mat,p,7.,5.)
	for i in 5:
		var p=Vector3(5.03,1.7,-106.3-i*1.8)
		point(glows.light,p,3.,4.)
	# Faint halos on the upper-deck elevation for the distant views.
	for j in range(35):
		point(glows.light,Vector3(-.24,-4.9,-2.-j*4.3),5.2,3.22)

func actor(role,x,s,angle,pose="fear",scale_mult=1.):
	var n=ROLES[role].instantiate()
	add_child(n)
	n.position=Vector3(x,.014,-s)
	n.rotation.y=deg_to_rad(angle)
	n.scale=Vector3.ONE*scale_mult
	for me in n.find_children("*","MeshInstance3D",true,false):
		me.material_override=pupil if pose=="play" or role in ["player","concert"] else wardrobe[people.size()%wardrobe.size()]
		me.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var anim=n.find_child("AnimationPlayer",true,false)
	if not anim:
		anim=n.find_children("*","AnimationPlayer",true,false).front()
	if anim and anim.has_animation(pose):
		anim.get_animation(pose).loop_mode=Animation.LOOP_LINEAR
		anim.play(pose)
		anim.speed_scale=rng.randf_range(.894,1.091)
		anim.seek(rng.randf_range(0.,anim.current_animation_length),true)
	var shade=instance(oval,foot,Vector3(x,.025,-s))
	shade.scale=Vector3(1.49,1.,1.154)
	var entry={"node":n,"player":anim,"shadow":shade,"origin":n.position,"angle":n.rotation.y,"pose":pose,"role":role}
	people.append(entry)
	return entry

func build_people():
	for row in [["steward",1.92,7,-32],["lady",5.1,10.8,72],["traveller",1.47,12,164],
		["lady_alt",4.36,16.5,85],["passenger_alt",4.28,18.74,143],["lady_pearl",.86,23.76,37],["seaman",1.13,26,-148],
		["lady",2.073,31,175],["passenger",6.1,35.17,22],["steward",1.46,40,81],
		["passenger_alt",7.02,46,95],["lady_alt",4.1,48.14,125],["lady",.65,50,13],
		["traveller",1.04,56,94],["seaman",4.18,55.1,-41],["lady_alt",.81,60.32,198],
		["lady_pearl",4.44,64.47,119],["lady_alt",4.4,71.5,66],["passenger_alt",1.07,76.2,115],
		["steward",.8,80,75],["passenger",4.18,86.8,159],["lady_pearl",.8,84.8,81],["traveller",1.14,93,64],
		["lady_alt",.93,94.22,29],["seaman",4.87,98.6,166],["lady",.92,99,63],
		["passenger_alt",1.21,107.,-70],["lady",3.73,110.3,203],["lady_pearl",3.87,108.83,119],
		["seaman",2.25,118.97,215],["passenger",1.92,117.64,-24],["passenger_alt",2.7,119.4,56],
		["steward",2.82,125,197],["lady",1.65,125,186],["passenger",2.57,126.4,182],
		["passenger_alt",3.39,127,196],["passenger_alt",1.7,132,-60],["seaman",3.37,138.2,26]]:
		actor(row[0],row[1],row[2],row[3],"fear",rng.randf_range(.916,1.047))
	trapped=actor("passenger",FALLS.x,-FALLS.z,157.)
	gate_man=actor("seaman",1.12,68.9,209.)
	for line in [["violin_scarf",HUME.x,-HUME.z,144],["violin",7.25,103.43,104],["violin_lead",4.43,105.12,154],["cello",8.72,104.34,103],["cello_young",6.13,105.04,158],["bass",8.83,102.22,128]]:
		var a=actor(line[0],line[1],line[2],line[3],"play")
		band.append(a)
		var front=a.node.transform.basis*Vector3(0,0,-.876)
		if band.size() in [2,3,4]:
			var stand=prop("Stand",a.node.position+front,a.node.rotation.y+PI)
			props_in_play.append(stand)
			stand.scale.y=.843 if band.size()!=4 else .732
			if band.size()==2:stand.position.x+=.47
	# Two more musicians carry their folios. There was no deck piano.
	guest_list.append(actor("player",9.23,101.36,38.,"fear",.976))
	guest_list.append(actor("concert",7.66,105.04,132.,"fear",1.023))
	for row in [["lady_pearl",2.73,19,1,1.95],["passenger",3.21,13,2,2.29],["passenger_alt",3.18,27,1,2.1],
		["lady",3.17,46,30,1.86],["seaman",3.67,52,36,2.38],["lady_alt",3.69,63,48,1.92],
		["steward",2.81,66,47,2.26],["passenger_alt",2.98,88,69,2.041],["lady_pearl",2.57,80,69,1.77],
		["lady",3.07,99,77,2.02],["seaman",2.47,102.2,91,2.35],["traveller",2.62,122,101.5,2.21]]:
		var run=actor(row[0],row[1],row[2],180.,"run")
		run.speed=row[4]
		run.limit=row[3]
		run.progress=rng.randf()
		runners.append(run)

func build_debris():
	for i in range(5):
		var item=prop("LooseTrunk",Vector3.ZERO)
		var shadow=instance(oval,foot)
		shadow.scale=Vector3(2.14,1.,1.72)
		# Resting positions and clearance to the rail when the luggage slides.
		loose.append([item,shadow,[12.94,33.94,49.25,71.91,89.73][i],-10.,
			[4.25,4.57,5.39,4.45,4.42][i],[2.58,5.47,3.26,4.97,3.47][i],i])
		item.hide()
		shadow.hide()

func build_signs():
	for tag in scene_info.points:
		var sign=Label3D.new()
		add_child(sign)
		sign.position=Vector3(tag[1]-.424,1.54,tag[3]+.145)
		sign.text="Nº  "+tag[0].trim_prefix("station")
		sign.font=preload("res://fonts/radio.ttf")
		sign.font_size=52
		sign.modulate=Color("efdbc0")
		sign.outline_modulate=Color("171921")
		sign.outline_size=11
		sign.pixel_size=.0021
		sign.visibility_range_end=18.
		sign.rotation.y=.14
		var pl=BoxMesh.new()
		pl.size=Vector3(.556,.243,.041)
		var backing=instance(pl,materials["iron"],sign.position-Vector3(.003,0,.029))
		backing.rotation.y=.14

func set_beginning():
	performing=false
	saved=false
	blackout=0.
	scan=0.
	sparktime=-9.
	flash=0.
	last_grid=-1.
	ship_time=0.
	for entry in people:
		entry.node.position=entry.origin
		entry.node.rotation.y=entry.angle
		if entry.player:
			entry.player.play(entry.pose)
			if entry in band:entry.player.speed_scale=.926+band.find(entry)*.018
	for row in loose:
		row[3]=-10.
		row[0].hide()
		row[1].hide()
	props.Line.show()
	props.Gate.rotation.y=0.

func score_hymn(t):
	# Entrances follow the lead-in, lower-strings response and central lift.
	performing=true
	for i in band.size():
		var row=band[i]
		var start=[0.,1.76,28.77,1.76,14.65,10.61][i]
		var end=42.1 if i==2 else 58.38
		var active=t>=start and t<end
		var clip="play" if active else "idle"
		if row.player.current_animation!=clip:
			row.player.play(clip,.26)
			if active:row.player.seek(.13*i,true)
		row.player.speed_scale=(.553+.059*sin(t*.38+i*.18)) if active else .84
	for entry in band:
		entry.node.rotation.y=lerp_angle(entry.node.rotation.y,entry.angle,min(1.,t*.043))

func set_band(clip):
	for entry in band:
		entry.player.get_animation(clip).loop_mode=Animation.LOOP_LINEAR
		entry.player.play(clip,.32)

func free_man():
	saved=true
	props.Line.hide()
	trapped.node.rotation.y=PI
	trapped.player.get_animation("run").loop_mode=Animation.LOOP_LINEAR
	trapped.player.play("run",.18)


func study(on):
	studying=on
	for obj in props_in_play:obj.visible=not on
	for m in materials.values():m.set_shader_parameter("study",1. if on else 0.)
	for layer in [sea,sky]:
		layer.material_override.set_shader_parameter("study",1. if on else 0.)
	last_grid=-1.
	sparktime=-10.
	for row in loose:row[3]=-10.

func sea_height(p:Vector3):
	return water_level+(p.x-14.)*(-list)+(-p.z-88.)*slope

func update_ship(dt,cam,progress,pressure,gate,shake,ending):
	ship_time+=dt
	var t=ship_time
	# The playable promenade completely covers the decks beneath the camera.
	var on_deck=get_parent().state=="play" and cam.x>.35 and cam.x<11.
	for node in opaque_depths:node.visible=not on_deck
	list=.037+progress*.031+.005*sin(t*.48)
	slope=.046+.102*progress+.004*cos(t*.51)
	water_level=-10.9+5.09*progress
	if studying:
		list=0.
		slope=0.
		water_level=-18.2
	sea.position=Vector3(14,water_level,-88)
	sea.rotation=Vector3(atan(slope),0,-atan(list))
	sky.position=cam
	sky.material_override.set_shader_parameter("up",sea.transform.basis.y)
	sea.material_override.set_shader_parameter("up",sea.transform.basis.y)
	for k in range(rescue_boats.size()):
		var row=rescue_boats[k]
		row[0].visible=not studying
		row[2].visible=not studying
		var pos:Vector3=row[1]
		pos.y=sea_height(pos)+.076*sin(t*1.32+k)
		row[0].position=pos
		row[0].rotation.z=.028*sin(t*1.368+k)
		row[2].position=pos+row[0].transform.basis*Vector3(.03,1.01,-3.64)
	var brownout=not studying and sin(t*1.2)+sin(t*2.72)>.0 and fmod(t+3,18.)<1.0 and ending<.01
	grid=(.72+.11*sin(t*14.) if brownout else 1.)*(1.-.36*shake)*(1.-ending*.61)
	if abs(grid-last_grid)>.012 or flash>.0 or abs(old_blackout-blackout)>.002 or old_scan!=scan:
		old_blackout=blackout
		old_scan=scan
		for mat in glows.values():mat.set_shader_parameter("surge",blackout)
		last_grid=grid
		for mat in materials.values():
			mat.set_shader_parameter("grid",grid)
			mat.set_shader_parameter("surge",blackout)
			mat.set_shader_parameter("scan",scan)
			mat.set_shader_parameter("flash",flash)
		for mat in [sea.material_override,sky.material_override]:mat.set_shader_parameter("flash",flash)
		sea.material_override.set_shader_parameter("grid",grid)
		glows.lamp.set_shader_parameter("scale_fac",.52+grid*.48)
	props.Wheel.rotation.x=pressure*13.2
	props.Manometer.rotation.x=lerpf(1.94,-2.13,pressure)+(.033*sin(t*29.)+.021*cos(t*19.))*(1.-pressure)
	props.Gate.rotation.y=gate*1.51
	var age=t-sparktime
	for part in sparks:
		var span:float=part[2]
		var n=part[0]
		var life=age-part[3]
		n.visible=life>0. and life<span
		if n.visible:
			n.position=lurch_at+part[1]*life+Vector3(0,-4.87*life*life,0)
			n.scale=Vector3(.125,.246+.63*life,1.)*(1.-life/span)
			if n.position.y<.025:n.hide()
	for i in range(spray.size()):
		var n=spray[i]
		n.visible=pressure<.998 and abs(cam.z+28.)<33.
		if n.visible:
			var f=fmod(t*(1.35+(i%3)*.129)+i*.337,1.)*(1.-pressure*.88)
			n.position=AIR+Vector3(-5.1*f,1.54*f*f+sin(8.*f+i)*.23*f,.5*sin(9.2*f+i*2.18)*f)
			n.scale=Vector3(1.63+f*2.46,1.81+2.29*f,1.)
	for i in range(smoke.size()):
		var row=smoke[i]
		var f=fmod(t*.053+i*.37,1.)
		row[0].position=row[1]+Vector3(-7.3*f+sin(t*.21+i),f*9.7,5.3*f)
		row[0].scale=Vector3(5+f*14.,5+f*6.,1.)
	for i in range(clouds.size()):
		var row=clouds[i]
		row[0].visible=abs(row[1].z-cam.z)<56.
		if row[0].visible:row[0].position=row[1]+Vector3(1.72*sin(i+t*.417),.18*sin(i+t*.71),.9*cos(t*.32+i))
	for row in runners:
		var s0:float=-row.origin.z
		var length:float=s0-row.limit
		var q=fmod(t*row.speed+length*row.progress,length+5.)
		var s=s0-q
		var ox:float=row.origin.x+.147*sin(t*1.81+row.limit)
		for box in blocks:
			if box.position.y>s+1.4 or box.end.y<s-1.4 or box.position.x>ox+.3 or box.end.x<ox-.3: continue
			var weight=smoothstep(1.4,0.,max(0.,max(box.position.y-s,s-box.end.y)))
			ox=lerpf(ox,box.position.x-.18 if ox<box.get_center().x else box.end.x+.18,weight)
		row.node.position=Vector3(ox,.014,-s)
		row.in_range=q<length and not (s>96. and progress>.86)
		if abs(s-47.75)<2.35 and not saved:
			row.node.position.x+=1.86*(1.-smoothstep(.72,2.35,abs(s-47.75)))
	if saved:
		trapped.node.position.z+=2.15*dt
		trapped.node.position.x=move_toward(trapped.node.position.x,3.84,dt*1.61)
		trapped.in_range=trapped.node.position.z< -34.
	else:trapped.in_range=true
	var vapor_index=0
	var close_air=not (studying or get_parent().low_quality or get_parent().calm)
	for row in people:
		var d:float=row.node.position.distance_squared_to(cam)
		var on:bool=not studying and d<(6200. if performing or cam.x<0. else 2040.) and row.get("in_range",true) and sea_height(row.node.position)<.036
		if row.node.visible!=on:
			row.node.visible=on
			row.player.active=on
		row.shadow.visible=on and d<785.
		if row.shadow.visible:row.shadow.position=row.node.position+Vector3.UP*.012
		if on and close_air and d<83. and vapor_index<breath.size():
			var delay:float=3.49 if row.pose=="run" else 4.38
			var puff=fposmod(t+.82*row.origin.z+2.73*row.origin.x,delay)
			if puff<1.23:
				var n=breath[vapor_index]
				var yaw:Basis=row.node.transform.basis
				var low:float=.37 if row.role.begins_with("cello") else .0
				n.position=row.node.position+yaw*Vector3(.028*sin(4.*puff),1.545-low+.22*puff,-.185-.296*sqrt(puff))
				var scale_mult=.17+.32*puff
				n.scale=Vector3(scale_mult,scale_mult*.718,1.)
				n.visible=true
				vapor_index+=1
		if on and not performing and row.role=="violin_scarf" and d<11.:
			var vec:Vector3=cam-row.node.position
			row.node.rotation.y=lerp_angle(row.node.rotation.y,atan2(-vec.x,-vec.z),min(1.,dt*2.))
	for j in range(vapor_index,breath.size()):breath[j].hide()
	for row in loose:
		var d=row[2]+cam.z
		if not studying and row[3]<0. and d<4. and d>1.:row[3]=t
		var life:float=t-row[3] if row[3]>=0. else 0.
		row[0].visible=not studying and abs(d)<41.
		row[1].visible=row[0].visible and abs(d)<26.
		if row[0].visible:
			var phase=clampf(life/2.65,0.,1.)
			var f=phase*phase*(1.795-.795*phase)
			var tilt=sin(phase*PI)
			var yaw=lerpf(.04*row[6]-.09,1.545+.061*sin(row[6]),f)
			var edge=maxf(0.,life-2.65)
			var rebound=sin(minf(edge*8.2,PI))*.145
			row[0].position=Vector3(lerpf(row[4],.546,f)+rebound,
				.018+tilt*abs(sin(life*4.1))*.092,-row[2]-f*row[5])
			row[0].rotation=Vector3(.04*sin(life*7)*tilt,yaw,.073*cos(life*5.7)*tilt+rebound*.61)
			row[1].position=Vector3(row[0].position.x,.041,row[0].position.z)
			row[1].rotation.y=yaw
	if lamplight:lamplight.refresh(cam)

func collide(p:Vector2,pressure:float,gate:float):
	p.x=clampf(p.x,.47,10.18)
	p.y=clampf(p.y,1.25,116.9)
	if pressure<.998:p.y=min(p.y,27.86)
	if gate<.997:p.y=min(p.y,67.21)
	for b in blocks:
		if not b.has_point(p): continue
		var l=p.x-b.position.x
		var r=b.end.x-p.x
		var a=p.y-b.position.y
		var f=b.end.y-p.y
		var m=min(l,r,a,f)
		if m==l:p.x=b.position.x-.002
		elif m==r:p.x=b.end.x+.002
		elif m==a:p.y=b.position.y-.002
		else:p.y=b.end.y+.002
	return p

func move_player(from:Vector2,by:Vector2,pressure:float,gate:float):
	var steps=max(1,ceili(by.length()/.109))
	var p=from
	for _k in range(steps):
		p=collide(p+by/steps,pressure,gate)
	var v=Vector3(p.x,0,-p.y)
	for row in people:
		if not row.node.visible:continue
		var q:Vector3=v-row.node.position
		q.y=0.
		var gap=.595 if row in band else .412
		if q.length_squared()<gap*gap and q.length_squared()>.0001:
			p+=Vector2(q.x,-q.z).normalized()*(gap-q.length())
			v=Vector3(p.x,0,-p.y)
	return collide(p,pressure,gate)
