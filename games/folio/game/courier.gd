extends Node3D
## Camera-relative prop. Raise the letter with the signal or during the hand-off.
const LETTER=preload("res://geo/courier.glb")
const SURFACE=preload("res://shaders/courier.gdshader")
var finish:ShaderMaterial
var reach:=0.
var inspect:=0.
var ink:Label3D
var crest:Label3D

func _ready():
	var model=LETTER.instantiate()
	add_child(model)
	finish=ShaderMaterial.new()
	finish.shader=SURFACE
	finish.set_shader_parameter("speckle",preload("res://art/patina.png"))
	for face in model.find_children("*","MeshInstance3D",true,false):
		face.material_override=finish
		face.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		face.extra_cull_margin=.24
	ink=inscribe("John Law Hume",preload("res://fonts/ink.ttf"),.030,.00021,84)
	crest=inscribe("V E R S 3 D Y N A M I C S",preload("res://fonts/radio.ttf"),-.032,.000103,60)
	hide()

func inscribe(s,font,y,pixel,sz):
	var text=Label3D.new()
	text.text=s
	text.font=font
	text.font_size=sz
	text.pixel_size=pixel
	text.no_depth_test=true
	text.outline_size=0
	text.modulate=Color("3b251a")
	text.position=Vector3(0,y,.0019 if y>0 else -.0007)
	add_child(text)
	return text

func update_pose(g,dt):
	visible=g.state=="play" or (g.state=="pause" and g.before_log=="play")
	if not visible or g.state=="pause":return
	var s=0. if g.calm else 1.
	var t=g.time
	var wave=g.bounce
	var dash=clampf(g.player_speed.length()/4.,0.,1.)
	var catch=1. if g.grip else 0.
	var salute=g.give
	inspect=max(0.,inspect-dt)
	var first=smoothstep(.06,.68,g.cinema)*(1.-smoothstep(1.81,3.13,g.cinema))
	var move=1. if inspect>0. else 0.
	var action=1. if (g.action!="" and g.action!="john") or g.catching else 0.
	var raise=maxf(first,move)
	if g.action=="john":raise=maxf(raise,.54)
	var base=.0 if not g.touch else -.36
	var target=lerpf(base,1.,raise)-.21*catch-.27*action
	reach=lerpf(reach,target,minf(1.,dt*6.8))
	var sway=s*(.0031*sin(t*1.38)+.006*sin(wave)*dash+.0037*g.shake*sin(31.*t))
	var lift=s*(.0021*sin(t*1.48)+.0051*sin(wave*2.)*dash+.0043*g.shake*cos(34.*t))
	var ratio=clampf(get_viewport().size.aspect()/1.77778,.72,1.73)
	position=Vector3((.216-.091*reach)*ratio+sway,-.189+.106*reach+lift,-.318+.029*reach)
	rotation=Vector3(-.42+.194*reach+.36*lift,-.41+.142*reach+sway*2.3,.174-.037*reach+.88*sway)
	if salute>0.:
		position=position.lerp(Vector3(.054,-.042,-.419),smoothstep(.0,.92,salute))
		rotation.z+=salute*.17
	var dark=g.deck.blackout
	var lamp=(.73+.38*cos(g.where.y*.864))*g.deck.grid*(1.-dark*.9)
	finish.set_shader_parameter("lamp",lamp)
	finish.set_shader_parameter("echo",raise)
	ink.modulate=Color("342215")*(.78+.28*lamp)
	crest.modulate=Color("66432e")*(.78+.28*lamp)
