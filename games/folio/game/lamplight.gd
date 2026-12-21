extends Node2D
## Draw a small shadow map for the occupied part of the port promenade.
## Each pose is projected twice, from the two strongest local fixtures.
const BONES=["foot.L","foot.R","shin.L","shin.R","thigh.L","thigh.R","hips","head",
	"arm.L","arm.R","sleeve.L","sleeve.R","hand.L","hand.R","eyes"]
const SCALE=26.
const WIDTH=12
const LENGTH=36
var source
var patch:SubViewport
var row_min=0.
var lights=[]
var actors=[]
var cam:Vector3
var on:=false

func setup(deck):
	source=deck
	patch=SubViewport.new()
	patch.size=Vector2i(int(WIDTH*SCALE),int(LENGTH*SCALE))
	patch.disable_3d=true
	patch.render_target_update_mode=SubViewport.UPDATE_DISABLED
	deck.add_child(patch)
	patch.add_child(self)
	for light in deck.scene_info.lamps:
		if light[0]<13.9:lights.append(Vector3(light[0],light[1],light[2]))
	for entry in deck.people:
		var skeleton:Skeleton3D=entry.node.find_children("*","Skeleton3D",true,false).front()
		var joints=PackedInt32Array()
		for id in BONES:joints.append(skeleton.find_bone(id))
		actors.append([entry.node,skeleton,joints,entry.role.begins_with("lady"),entry.role.begins_with("cello")])
	deck.materials.boards.set_shader_parameter("cast_map",patch.get_texture())

func refresh(eye:Vector3):
	cam=eye
	var active=not source.studying and not source.get_parent().low_quality and cam.x>=-11. and cam.x<=18. and cam.y<9.
	if on!=active:
		on=active
		source.materials.boards.set_shader_parameter("cast_strength",1. if on else 0.)
	if not active:return
	row_min=clampf(floor(-eye.z)-17.,-1.,117.)
	source.materials.boards.set_shader_parameter("cast_start",row_min)
	patch.render_target_update_mode=SubViewport.UPDATE_ONCE
	queue_redraw()

func project(bones:PackedVector3Array,light:Vector3,alpha:float,skirt:bool,seated:bool):
	var uv=PackedVector2Array()
	for v in bones:
		var height=clampf(v.y,0.,1.81)
		var point=v+(v-light)*minf(1.39,height/(maxf(.48,light.y-height)+.49))
		uv.append(Vector2(point.x,-point.z-row_min)*SCALE)
	var ink=Color(alpha,alpha,alpha)
	var tip=Color(.68*alpha,.68*alpha,.68*alpha)
	for j in 2:
		strip(uv[j],uv[j+2],ink,(.28 if skirt else .144)*SCALE)
		strip(uv[j+2],uv[j+4],ink,(.257 if skirt else .17)*SCALE)
		dot_shape(uv[j],.103*SCALE,ink)
		dot_shape(uv[j+2],.078*SCALE,ink)
		strip(uv[j+8],uv[j+10],tip,.166*SCALE)
		strip(uv[j+10],uv[j+12],tip,.132*SCALE)
		dot_shape(uv[j+10],.082*SCALE,tip)
		dot_shape(uv[j+12],.071*SCALE,tip)
	strip(uv[4],uv[5],ink,.208*SCALE)
	strip(uv[6],uv[7],ink,.39*SCALE)
	strip(uv[8],uv[9],ink,.21*SCALE)
	strip(uv[7],uv[14],tip,.203*SCALE)
	dot_shape(uv[14],.154*SCALE,tip)
	if seated:dot_shape(uv[6],.415*SCALE,ink)

func silhouette(origin:Vector3,pose:PackedVector3Array,skirt=false,seated=false):
	var a=1e5
	var b=1e5
	var l1:=Vector3.ZERO
	var l2:=Vector3.ZERO
	for l in lights:
		var d:float=origin.distance_squared_to(l)
		if d<a:
			l2=l1
			b=a
			l1=l
			a=d
		elif d<b:
			b=d
			l2=l
	var fade=1.-smoothstep(11.,16.,abs(-origin.z-row_min-18.))
	var weight=clampf(1.57/(.49+sqrt(a))+.34,.29,.98)*fade
	if a>81. or weight<.04:return
	var ratio=a/maxf(b,.05)
	if ratio>.12:project(pose,l2,weight*ratio*.73,skirt,seated)
	project(pose,l1,weight*(1.-ratio*.27),skirt,seated)

# One command buffer for the whole deck. No per-bone draw calls.
var vertices=PackedVector2Array()
var colors=PackedColorArray()
var indices=PackedInt32Array()
var corner=PackedVector2Array([Vector2(1.,0.),Vector2(.707,.707),Vector2(0.,1.),Vector2(-.707,.707),
		Vector2(-1.,0.),Vector2(-.707,-.707),Vector2(0.,-1.),Vector2(.707,-.707)])

func strip(a:Vector2,b:Vector2,c:Color,w:float):
	var k=vertices.size()
	var axis:Vector2=(b-a).normalized()
	var n=Vector2(axis.y,-axis.x)*(w*.5)
	a-=axis*(w*.165)
	b+=axis*(w*.165)
	vertices.append(a-n)
	vertices.append(a+n)
	vertices.append(b-n)
	vertices.append(b+n)
	colors.append(c)
	colors.append(c)
	colors.append(c)
	colors.append(c)
	indices.append_array(PackedInt32Array([k,k+1,k+2,k+2,k+1,k+3]))

func dot_shape(a:Vector2,w:float,c:Color):
	var k=vertices.size()
	for p in corner:
		vertices.append(a+w*p)
		colors.append(c)
	for i in range(1,7):
		indices.append(k)
		indices.append(k+i)
		indices.append(k+i+1)

func _draw():
	vertices.clear()
	colors.clear()
	indices.clear()
	draw_cast()
	if not indices.is_empty():
		RenderingServer.canvas_item_add_triangle_array(get_canvas_item(),indices,vertices,colors)

func draw_cast():
	draw_rect(Rect2(0,0,SCALE*WIDTH,SCALE*LENGTH),Color.BLACK)
	if not on:return
	for e in actors:
		if not e[0].visible:continue
		var p:Vector3=e[0].position
		if abs(-p.z-row_min-18.)>16.:continue
		var pose=PackedVector3Array()
		var skeleton:Skeleton3D=e[1]
		var bind=skeleton.global_transform
		for i in e[2]:
			pose.append(bind*skeleton.get_bone_global_pose(i).origin)
		silhouette(p,pose,e[3],e[4])
	# Your own shadow has a gait, shoulders and the arm carrying the letter.
	var g=source.get_parent()
	if g.state!="play":return
	var base=Vector3(cam.x,0.,cam.z)
	var lift=cam.y-1.62
	var stride=sin(g.bounce)*minf(.39,g.player_speed.length()*.129)
	var root=Transform3D(Basis(Vector3.UP,g.heading),base)
	var frame=PackedVector3Array([Vector3(-.13,.05,stride),Vector3(.13,.05,-stride),
		Vector3(-.107,.5,.54*stride-.08),Vector3(.107,.5,-.54*stride-.08),
		Vector3(-.09,.89,0),Vector3(.09,.89,0),Vector3(0,.91,0),Vector3(0,1.48+lift,0),
		Vector3(-.18,1.43+lift,0),Vector3(.18,1.43+lift,0),Vector3(-.23,1.16+lift,-stride*.47),
		Vector3(.23,1.1+lift,-.1),Vector3(-.21,1.+lift,-.21-stride*.79),
		Vector3(.23,1.26+lift,-.39),Vector3(0,cam.y,-.057)])
	silhouette(base,root*frame)
