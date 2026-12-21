extends RefCounted
## The same exterior set in a calm sea at its reference waterline.
## The gallery can be entered from the logbook without affecting a saved time.
const STOPS=[
	["The liner","About 269 metres from stern to bow. The four funnels lean aft.",
		"Here the ship sits level, so you can follow the line of the decks.",Vector3(14.,-1.,-75.),193.,.123,.231,51.],
	["The counter stern","The liner was registered at Liverpool. Look at the two lines of yellow paint.",
		"The letters stood 18 inches high for the ship’s name and 12 for the port.",Vector3(14.,-6.88,58.86),12.3,1.49,.079,46.],
	["Docking bridge","Look above the stern for a narrow raised platform.",
		"Telegraphs let the officers here communicate with the main bridge.",Vector3(14.,-4.28,47.),34.,1.035,.472,48.],
	["Boat station 16","The even-numbered boats were on the port side. Number 16 was aft.",
		"The curved davits swung the boats out. The ropes were called falls.",Vector3(.76,1.27,-10.6),12.6,-.48,.367,52.],
	["Second class","The aft entrance led to the second-class stairway.",
		"From here the letter travels forward, with the sea to your left.",Vector3(13.9,1.38,-8.4),21.,1.06,.507,55.],
	["The four funnels","The forward three carried boiler exhaust. The fourth helped ventilate the ship.",
		"Steel stays transferred the loads to the decks below.",Vector3(14.,10.3,-79.6),101.,.615,.394,53.],
	["Standard compass","A raised platform between the middle funnels carried the standard compass.",
		"Two parallel stairs linked it to the deck over the lounge.",Vector3(14.,4.32,-77.4),14.3,.68,.407,46.],
	["First-class entrance","Some accounts place the musicians near this entrance. Their exact positions",
		"are uncertain. The game stages the meeting outside, beneath the lamps.",Vector3(6.,1.97,-108.7),14.1,.61,.327,48.],
	["The officers’ quarters","Two collapsible lifeboats were stowed up on the roof. The bridge",
		"extended across the ship just ahead of these quarters.",Vector3(14.,1.98,-138.),37.,-.79,.555,48.],
	["The wireless aerial","Wires ran high between the two masts. The wireless operators sent",
		"distress calls from a room close to the first funnel.",Vector3(14.,19.,-128.),97.,-.94,.287,49.],
	["The forecastle","Anchor gear and heavy chain occupied the raised forward deck.",
		"It was about 125 feet long. From here, look back along the ship.",Vector3(14.,-5.27,-191.),35.,-1.24,.584,51.],
	["The port bow","Above the stockless anchor, the name follows the rise of the hull.",
		"The letters and the narrow stripe along the side were the same yellow.",Vector3(10.61,-9.09,-202.74),15.25,-.321,.104,49.]]
var index:=0
var angle:=0.
var elevation:=0.
var radius:=0.
var fade:=0.
var dragging:=false
var caller:="title"
var pointer:=-1

func start(g):
	caller=g.previous
	g.set_state("survey")
	g.mix.stop_everything()
	g.mix.one("wash",-31.,.83,null,true)
	g.mix.one("wind",-33.,.79,null,true)
	g.deck.study(true)
	g.flare=0.
	g.shock=0.
	g.portal=0.
	g.shake=0.
	g.deck.blackout=0.
	g.deck.scan=0.
	change(g,0)
	tick(g,.01)

func finish(g):
	g.deck.study(false)
	g.mix.stop_everything()
	g.set_state("log")
	g.previous=caller
	dragging=false
	pointer=-1

func change(g,i):
	index=posmod(i,STOPS.size())
	var q=STOPS[index]
	angle=q[5]
	elevation=q[6]
	radius=q[4]
	fade=0. if g.calm else .21
	dragging=false
	pointer=-1

func step(g,n):
	g.mix.one("paper",-18.,1.21)
	g.selection=0 if n==1 else 1
	change(g,index+n)

func orbit(offset:Vector2):
	angle-=offset.x*.005
	elevation=clampf(elevation+offset.y*.004,.014,1.413)

func zoom(amount):
	radius=clampf(radius*amount,STOPS[index][4]*.61,STOPS[index][4]*1.36)

func event(g,e):
	if e is InputEventJoypadButton and e.pressed:
		match e.button_index:
			JOY_BUTTON_LEFT_SHOULDER,JOY_BUTTON_DPAD_LEFT:step(g,-1)
			JOY_BUTTON_RIGHT_SHOULDER,JOY_BUTTON_DPAD_RIGHT,JOY_BUTTON_A:step(g,1)
			JOY_BUTTON_B,JOY_BUTTON_START:finish(g)
			JOY_BUTTON_Y:change(g,index)
	elif e is InputEventKey and e.pressed and not e.echo:
		match e.keycode:
			KEY_LEFT:step(g,-1)
			KEY_ENTER,KEY_KP_ENTER,KEY_RIGHT,KEY_SPACE:step(g,1)
			KEY_ESCAPE,KEY_BACKSPACE:finish(g)
			KEY_R:change(g,index)
			KEY_M:g.choose("mute")
	elif e is InputEventMouseMotion:
		if dragging:orbit(e.relative)
		else:g.hud.hover(e.position)
	elif e is InputEventMouseButton or e is InputEventScreenTouch:
		var screen=e is InputEventScreenTouch
		if screen:
			if pointer>=0 and e.index!=pointer:return
			pointer=e.index if e.pressed else -1
		else:
			if e.pressed and e.button_index==MOUSE_BUTTON_WHEEL_UP:zoom(.925)
			if e.pressed and e.button_index==MOUSE_BUTTON_WHEEL_DOWN:zoom(1.08)
			if e.button_index!=MOUSE_BUTTON_LEFT:return
		dragging=e.pressed
		if e.pressed:
			match g.hud.hit(e.position):
				"next":step(g,1)
				"prior":step(g,-1)
				"done":finish(g)
				"reset":change(g,index)
	elif e is InputEventScreenDrag and e.index==pointer:
		orbit(e.relative)
	elif e is InputEventMagnifyGesture:zoom(1./e.factor)

func tick(g,dt):
	var q=STOPS[index]
	angle+=(float(g.held(KEY_D))-float(g.held(KEY_A))+g.axis(JOY_AXIS_RIGHT_X))*dt*1.1
	elevation=clampf(elevation+(float(g.held(KEY_W))-float(g.held(KEY_S))-g.axis(JOY_AXIS_RIGHT_Y))*dt*.74,.014,1.41)
	zoom(1.+dt*(g.axis(JOY_AXIS_TRIGGER_LEFT)-g.axis(JOY_AXIS_TRIGGER_RIGHT)+float(g.held(KEY_DOWN))-float(g.held(KEY_UP)))*.73)
	var target:Vector3=q[3]
	var pos=target+radius*Vector3(-cos(angle)*cos(elevation),sin(elevation),sin(angle)*cos(elevation))
	g.deck.update_ship(dt,pos,.0,1.,1.,0.,0.)
	g.cam.position=pos
	g.cam.look_at(target,Vector3.UP)
	g.cam.rotate_object_local(Vector3.RIGHT,-.055)
	g.cam.fov=q[7]
	fade=maxf(0.,fade-dt)

func paint(h,g):
	var q=STOPS[index]
	var w=h.w
	var bottom=h.h
	h.gradient(0,0,w,146,h.at(h.DARK,.946),h.at(h.DARK,0.),true)
	h.gradient(0,bottom-288,w,288,h.at(h.DARK,0.),h.at(h.DARK,.966),true)
	h.rect(0,bottom-181,w,181,h.at(h.DARK,.75))
	h.hairline(58.,bottom-181.,w-58.,bottom-181.,h.at(h.GOLD,.59))
	h.info_brand(59.,60.,"VERS3DYNAMICS    /    SHIP SURVEY")
	h.caps("EXTERIOR MODEL     /     %02d     OF     %02d"%[index+1,STOPS.size()],w-57.,60.,17,h.GOLD,2.23,2)
	h.label(q[0],57.,bottom-113,47,h.IVORY,h.BOOK)
	h.label(q[1],59.,bottom-69,22,h.IVORY,h.RADIO)
	h.label(q[2],59.,bottom-36,22,h.IVORY,h.RADIO)
	h.button("prior","Previous",w-435.,bottom-154,148.,52.)
	h.button("next","Next",w-266.,bottom-154,209.,52.,true)
	h.button("reset","Reset view",w-435.,bottom-87.,148.,50.)
	h.button("done","Back to logbook",w-266.,bottom-87.,209.,50.)
	var controls="Drag to orbit    /    Wheel to zoom    /    Left and right to browse    /    Esc to return"
	if g.joy:controls="Right stick to orbit    /    Triggers to zoom    /    LB and RB to browse    /    B to return"
	if g.touch:controls="Drag to orbit    /    Tap Next to change stations"
	h.label(controls,w*.5,106.,18,h.MIST,h.RADIO,1,true)
	if fade>0.:h.rect(0,0,w,bottom,h.at(h.DARK,fade/.21))
