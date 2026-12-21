extends RefCounted
## Curated centreline for gold deck markers and optional one-switch navigation.
## Use the closest clear leg to rejoin the route after moving aside.
const COURSE=[
	Vector2(2.79,3.28),Vector2(2.53,12.9),Vector2(3.61,16.9),Vector2(3.58,19.94),
	Vector2(2.41,22.86),Vector2(2.35,25.23),Vector2(3.05,26.86),Vector2(2.78,31.4),
	Vector2(3.58,34.47),Vector2(3.52,38.2),Vector2(2.64,43.29),Vector2(2.72,46.25),
	Vector2(3.63,47.13),Vector2(3.68,51.2),Vector2(3.86,54.9),Vector2(3.12,57.31),
	Vector2(2.125,61.96),Vector2(2.14,64.2),Vector2(3.91,66.8),Vector2(2.97,69.48),
	Vector2(3.41,73.62),Vector2(3.44,77.88),Vector2(2.32,81.1),Vector2(2.21,84.45),
	Vector2(3.86,88.41),Vector2(3.89,91.29),Vector2(2.67,96.03),Vector2(2.69,98.92),
	Vector2(4.1,100.63),Vector2(4.84,102.31)]
var step:=1
var held_for:=0.
var tapping:=false
var path:=PackedVector2Array()
var fallback:=PackedVector2Array()
var stuck:=0.
var previous:=Vector2.ZERO
var map:AStarGrid2D
var enabled:=false

func reset():
	step=1
	held_for=0.
	tapping=false
	stuck=0.
	enabled=false
	previous=Vector2.ZERO
	fallback.clear()
	path.clear()

func rejoin(g):
	# A small 20 cm grid only builds when the player needs a detour.
	if not map:
		map=AStarGrid2D.new()
		map.region=Rect2i(0,0,52,586)
		map.cell_size=Vector2(.2,.2)
		map.diagonal_mode=AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
		map.update()
		for y in range(586):
			for x in range(52):
				if x<3 or x>50 or y<7 or y>584:map.set_point_solid(Vector2i(x,y))
		for box in g.deck.blocks:
			var pos:Vector2i=Vector2i((box.position*5.).floor())
			var end:Vector2i=Vector2i((box.end*5.).ceil())
			map.fill_solid_region(Rect2i(pos,end-pos+Vector2i.ONE).intersection(map.region))
	fallback.clear()
	var first=Vector2i((g.where*5.).round())
	var nearest=first
	var closest=99.
	for x in range(-5,6):
		for y in range(-5,6):
			var tile=first+Vector2i(x,y)
			if not map.is_in_boundsv(tile) or map.is_point_solid(tile):continue
			var d=map.get_point_position(tile).distance_to(g.where)
			if d<closest:
				nearest=tile
				closest=d
	var last=Vector2i((COURSE[step]*5.).round())
	if map.is_in_boundsv(last):
		fallback=map.get_point_path(nearest,last,true)
	stuck=-.29

func track(g):
	var end=6 if g.pressure<1. else (18 if g.gate<1. else COURSE.size()-1)
	if g.action=="line":end=11
	step=clampi(step,1,end)
	while step>1 and COURSE[step-1].y>g.where.y+.43:step-=1
	while step<end and (COURSE[step].y<g.where.y-.13 or COURSE[step].distance_to(g.where)<.35):
		step+=1
	while not fallback.is_empty() and fallback[0].distance_to(g.where)<.217:
		fallback.remove_at(0)
	path.clear()
	path.append(g.where)
	path.append_array(fallback)
	var last=g.where
	var length=0.
	for j in range(step,end+1):
		length+=last.distance_to(COURSE[j])
		path.append(COURSE[j])
		if length>14.:break
		last=COURSE[j]
	if length<=14.:path.append(Vector2(g.destination.x,-g.destination.z))

func sample(at):
	if path.is_empty():return Vector2.ZERO
	for k in range(1,path.size()):
		var a=path[k-1]
		var b=path[k]
		var length=a.distance_to(b)
		if at<length:return a.lerp(b,at/max(.0001,length))
		at-=length
	return path[-1]

func guide(g,dt):
	var pressed=g.free_pass and (tapping or g.held(KEY_Q) or g.pad(JOY_BUTTON_Y))
	held_for=held_for+dt if pressed else 0.
	enabled=held_for>.24
	if not enabled:
		stuck=0.
		fallback.clear()
		return Vector2.ZERO
	track(g)
	g.assist=maxf(.19,g.assist)
	var dest=path[1]
	var target=sample(6.)
	var close=g.meters<5.6
	if close:target=Vector2(g.destination.x,-g.destination.z)
	var heading=-atan2(target.x-g.where.x,target.y-g.where.y)
	g.heading=lerp_angle(g.heading,heading,minf(1.,dt*4.2))
	var pitch=atan2(g.destination.y-1.6,maxf(1.54,g.meters)) if close else -.053
	g.pitch=lerpf(g.pitch,pitch,minf(1.,dt*3.9))
	if g.action!="":
		stuck=0.
		return Vector2.ZERO
	if previous.distance_to(g.where)<.414*dt:stuck+=dt
	else:stuck=maxf(0.,stuck-dt*2.5)
	previous=g.where
	if stuck>.75:rejoin(g)
	if dest.distance_to(g.where)<.38 and step in [6,18,29]:
		dest=Vector2(g.destination.x,-g.destination.z)
	return (dest-g.where).normalized().rotated(-g.heading)
