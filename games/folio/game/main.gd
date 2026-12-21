extends Node3D
## A Name in October • Vers3Dynamics
const Deck=preload("res://world.gd")
const Audio=preload("res://soundscape.gd")
const Hud=preload("res://hud.gd")
const Courier=preload("res://courier.gd")
var courier
var passage=preload("res://passage.gd").new()
var survey=preload("res://survey.gd").new()
const RUN_TIME=112.
const LAST_CALL=49.
const LETTER="John,\n\nOn the eighth of October, Mary will have\na daughter. Johnann Law Hume Costin.\n\nLook at the first four letters. Every time\nshe signs her name, she’ll write yours.\n\nWe built a room at our lab that rings\nwith five notes. We left the sixth for you.\n\nPlay it for her. We’ll carry it home.\n\nThe night shift at Vers3Dynamics"
var deck
var cam: Camera3D
var mix
var hud
var grade
var state := "title"
var previous := "title"
var before_log := "title"
var selection := 0
var cinema := 0.
var elapsed := 0.
var left := RUN_TIME
var time := 0.
var where := Vector2(2.7,3.4)
var player_speed := Vector2.ZERO
var heading := -.09
var pitch := .017
var footsteps := 0.
var bounce := 0.
var pressure := 0.
var gate := 0.
var line := 0.
var give := 0.
var hold := 0.
var shock := 0.
var shake := 0.
var warning := 0.
var notice := ""
var notice_time := 0.
var dialogue := ""
var subtitle_time := 0.
var action := ""
var prompt := ""
var destination := Vector3.ZERO
var objective := ""
var meters := 0.
var assist := 0.
var stamina := 1.
var grip := false
var total_damage := 0.
var fatigue := false
var sidestep := Vector2.ZERO
var milestones := {}
var free_pass := false
var urgent := false
var captions := true
var calm := false
var joy := false
var touch := false
var tap_move := Vector2.ZERO
var touching := {}
var sticks := {}
var using_touch := false
var tap_sprint := false
var touch_brace := false
var mouse_look := false
var portal := 0.
var flare := 0.
var dev := false
var pad_repeat := 0.
var best_time := 0.
var blackout_time:=-10.
var tones=[-1.,-1.,-1.,-1.,-1.,-1.]
var chord_sequence:=""
var reply_time:=-1.
var chord_index:=0
var scene_progress := 0.
var gear_step := 0
var meter := 0.
var catching := false
var gear_wait := 0.
var gate_push := false
var harm_wait := 0.
var low_quality := false
var cut_time := 0.
var last_touch := 0.
var closed := false
var hold_mode := false
var gamepad := -1
var arrow_hold := 0.
var moisture := 0.
var chapter := 0

func _ready():
	cam=Camera3D.new()
	cam.near=.044
	cam.far=880.
	cam.fov=66.
	add_child(cam)
	cam.current=true
	courier=Courier.new()
	cam.add_child(courier)
	deck=Deck.new()
	add_child(deck)
	mix=Audio.new()
	add_child(mix)
	var canvas=CanvasLayer.new()
	add_child(canvas)
	grade=ColorRect.new()
	grade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	grade.mouse_filter=Control.MOUSE_FILTER_IGNORE
	grade.material=ShaderMaterial.new()
	grade.material.shader=preload("res://shaders/grade.gdshader")
	grade.material.set_shader_parameter("veil",preload("res://art/patina.png"))
	canvas.add_child(grade)
	hud=Hud.new()
	hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hud.mouse_filter=Control.MOUSE_FILTER_IGNORE
	hud.game=self
	canvas.add_child(hud)
	touch=DisplayServer.is_touchscreen_available() and (OS.has_feature("mobile") or DisplayServer.screen_get_size().x<1100)
	if OS.has_feature("web"):
		touch=bool(JavaScriptBridge.eval("matchMedia('(pointer:coarse)').matches"))
		calm=bool(JavaScriptBridge.eval("matchMedia('(prefers-reduced-motion:reduce)').matches"))
		if touch:quality(true)
		JavaScriptBridge.eval("if (window.vantaReady) window.vantaReady()")
	dev=OS.is_debug_build() and "--review" in OS.get_cmdline_user_args()
	get_viewport().size_changed.connect(limit_pixels)
	read_save()
	limit_pixels()
	set_state("title")
	reset_run()


func quality(on):
	low_quality=on
	grade.material.set_shader_parameter("cinema",.0 if on else 1.)
	limit_pixels()
	get_viewport().msaa_3d=Viewport.MSAA_DISABLED if on else Viewport.MSAA_2X

func limit_pixels():
	# Leave text at panel resolution. Cap only the 3D buffer on HiDPI browsers.
	var view=get_viewport()
	var scale_factor=.72 if low_quality else 1.
	if OS.has_feature("web"):
		var pixels=Vector2(view.size).x*Vector2(view.size).y
		var budget=1179648. if low_quality else 2304000.
		scale_factor=minf(scale_factor,sqrt(budget/maxf(pixels,1.)))
	view.scaling_3d_scale=maxf(.25,scale_factor)

func read_save():
	var f=ConfigFile.new()
	if f.load("user://october.cfg")==OK:
		best_time=f.get_value("log","best",0.)
		mix.muted=f.get_value("options","muted",false)
		mix.set_loudness(.84)
		calm=f.get_value("options","calm",calm)
		captions=f.get_value("options","captions",true)
		free_pass=f.get_value("options","free_pass",false)
		urgent=not free_pass and f.get_value("options","urgent",false)
		quality(f.get_value("options","low",low_quality))

func save_options():
	var f=ConfigFile.new()
	f.set_value("log","best",best_time)
	f.set_value("options","muted",mix.muted)
	f.set_value("options","calm",calm)
	f.set_value("options","captions",captions)
	f.set_value("options","free_pass",free_pass)
	f.set_value("options","urgent",urgent)
	f.set_value("options","low",low_quality)
	if not dev:f.save("user://october.cfg")

func reset_run():
	where=Vector2(2.79,3.28)
	heading=-.083
	pitch=.013
	milestones.clear()
	left=LAST_CALL if urgent else RUN_TIME
	elapsed=0.
	chapter=0
	scene_progress=0.
	bounce=0.
	footsteps=0.
	stamina=1.
	moisture=0.
	total_damage=0.
	pressure=0.
	gate=0.
	gear_step=0
	gate_push=false
	catching=false
	gear_wait=0.
	line=0.
	give=0.
	hold=0.
	shake=0.
	shock=0.
	warning=0.
	notice_time=0.
	subtitle_time=0.
	assist=0.
	harm_wait=0.
	fatigue=false
	portal=0.
	blackout_time=-10.
	arrow_hold=0.
	grip=false
	flare=0.
	player_speed=Vector2.ZERO
	sidestep=Vector2.ZERO
	passage.reset()
	courier.inspect=0.
	courier.reach=0.
	deck.set_beginning()
	aim()
	update_goal()

func capture_pointer(gesture=false):
	if dev or touch or joy or Input.mouse_mode==Input.MOUSE_MODE_CAPTURED:return
	# The full fly-in outlasts a browser's initial user activation.
	if OS.has_feature("web"):
		if not gesture:return
		if not JavaScriptBridge.eval("!!document.getElementById('canvas').requestPointerLock && (!navigator.userActivation || navigator.userActivation.isActive)"):return
	Input.mouse_mode=Input.MOUSE_MODE_CAPTURED

func set_state(next):
	previous=state
	state=next
	cinema=0.
	selection=0
	using_touch=false
	tap_move=Vector2.ZERO
	tap_sprint=false
	touch_brace=false
	sticks.clear()
	touching.clear()
	passage.tapping=false
	passage.held_for=0.
	hold_mode=false
	mouse_look=false
	if state!="play":deck.scan=0.
	if state!="play" or touch or dev:
		Input.mouse_mode=Input.MOUSE_MODE_VISIBLE
	else:
		capture_pointer()
	deck.visible=not state in ["title","log","letter","return","lost"]
	grade.visible=deck.visible
	if hud:hud.hits.clear()
	if state=="title":
		mix.stop_everything()
		notice_time=0.
		subtitle_time=0.
	if state=="pause":mix.pause_mix(true)
	deck.process_mode=Node.PROCESS_MODE_DISABLED if state=="pause" or not deck.visible else Node.PROCESS_MODE_INHERIT
	if state in ["letter","return","lost"]:save_options()

func mark(name):
	if milestones.has(name):return false
	milestones[name]=true
	return true

func message(s,dur=2.5):
	notice=s
	notice_time=dur

func speak(name,words,dur):
	mix.say(name)
	dialogue=words
	subtitle_time=dur

func begin_run():
	mix.stop_everything()
	reset_run()
	set_state("brief")
	mix.ocean()
	mix.one("crossing",-3.)
	cam.fov=51.
	brief_shot(0.)

func go():
	set_state("play")
	mix.voice.stop()
	mix.silence("wireless")
	mix.one("shift",-9.,1.24)
	mix.one("calls",-10.,1.02,Vector3(.44,1.,-8.47))
	portal=.88
	assist=5.8
	subtitle_time=0.
	aim()
	var button="Find" if touch else ("Y" if joy else "Q")
	message("Hold "+button+" to follow the signal, or walk freely" if free_pass else "PORT SIDE    /    Go forward with the sea on your left",5.)

func haptic(light:float,heavy:float,duration:float):
	if joy and not dev and not calm and gamepad in Input.get_connected_joypads():
		Input.start_joy_vibration(gamepad,light,heavy,duration)

func pause_game():
	if state in ["play","brief","hymn"]:
		before_log=state
		cut_time=cinema
		if joy and not dev and gamepad in Input.get_connected_joypads():Input.stop_joy_vibration(gamepad)
		set_state("pause")

func resume_game():
	set_state(before_log)
	cinema=cut_time
	mix.pause_mix(false)

func deliver():
	give=1.
	haptic(.143,.059,.194)
	set_state("letter")
	mix.stop_everything()
	mix.one("paper",-6.)
	mix.one("wind",-30.,1.,null,true)
	mix.one("wash",-33.,.89,null,true)
	mix.one("signal",-14.,.89)
	deck.set_band("idle")
	if not free_pass and (best_time<=0. or elapsed<best_time):
		best_time=elapsed
		save_options()

func hymn():
	set_state("hymn")
	deck.score_hymn(0.)
	mix.one("hymn",-2.,1.,null,true)
	mix.one("crowd",-34.,.91,null,true)
	hymn_shot(0.)

func back_home():
	if OS.has_feature("web"):
		JavaScriptBridge.eval("if (window.vantaReturned) window.vantaReturned()")
	mix.stop_everything()
	set_state("return")
	chord_sequence=""
	chord_index=0
	reply_time=-1.
	mix.one("lab",-2.)
	speak("return","You made it back. Listen. There’s another note in the recording.",5.54)

func fail():
	set_state("lost")
	mix.stop_everything()
	mix.one("steel",-16.,.74)
	mix.one("hymn",-9.,1.,null,true)

func chime(i):
	if state!="return":return
	var ratios=[.33370996,.44544936,.56123102,.6674199,.89089871,1.]
	mix.one("sixth",-3.6,ratios[i])
	tones[i]=time
	chord_sequence=(chord_sequence+str(i+1)).right(4)
	if chord_sequence=="1612":
		reply_time=time
		mix.one("crossing",-9.,.82)

func quit_game():
	if closed:return
	closed=true
	save_options()
	mix.stop_everything()
	Input.mouse_mode=Input.MOUSE_MODE_VISIBLE
	if OS.has_feature("web"):
		JavaScriptBridge.eval("if (window.vantaClose) window.vantaClose()")
		closed=false
		set_state("title")
	else:
		await get_tree().create_timer(.24).timeout
		get_tree().quit()

func choose(cmd):
	if cmd.begins_with("ring"):
		chime(int(cmd.trim_prefix("ring")))
		return
	match cmd:
		"begin":begin_run()
		"mode":
			if free_pass:
				free_pass=false
				urgent=true
			elif urgent:urgent=false
			else:free_pass=true
			save_options()
		"log":
			var old=state
			set_state("log")
			previous=old
		"back":set_state(previous)
		"survey":survey.start(self)
		"title":set_state("title")
		"quit":quit_game()
		"return":back_home()
		"resume":resume_game()
		"go":go()
		"pause":pause_game()
		"read":hymn()
		"mute":
			mix.toggle()
			save_options()
		"captions":
			captions=not captions
			save_options()
		"calm":
			calm=not calm
			save_options()
		"quality":
			quality(not low_quality)
			save_options()
		"assist":
			courier.inspect=1.47
			assist=4.
			mix.one("signal",-16.,1.5)
		"help":
			free_pass=true
			urgent=false
			begin_run()

func _notification(what):
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT and is_node_ready() and not dev:
		pause_game()

func pad(button):
	return gamepad>=0 and Input.is_joy_button_pressed(gamepad,button)

func axis(n):
	if gamepad<0:return 0.
	var raw=Input.get_joy_axis(gamepad,n)
	return sign(raw)*maxf(0.,(abs(raw)-.17)/.83)

func held(key):return Input.is_physical_key_pressed(key)
func use_held():
	return using_touch or hold_mode or held(KEY_E) or held(KEY_ENTER) or pad(JOY_BUTTON_A) or pad(JOY_BUTTON_X)

func menu_confirm():
	var items=hud.menu_items()
	if items.size():choose(items[clampi(selection,0,items.size()-1)])

func menu_move(dir):
	var current=hud.menu_items()
	if current.size():
		selection=posmod(selection+dir,current.size())
		pad_repeat=.21

func _input(e):
	if closed:return
	if state=="survey":
		if e is InputEventScreenTouch or e is InputEventScreenDrag:
			touch=true
			joy=false
			last_touch=time
		elif e is InputEventMouseButton and time-last_touch<.47:return
		elif e is InputEventJoypadButton or e is InputEventJoypadMotion:
			gamepad=e.device
			joy=true
			touch=false
		elif e is InputEventKey:
			joy=false
			touch=false
		survey.event(self,e)
		return
	if e is InputEventScreenTouch or e is InputEventScreenDrag:
		touch=true
		last_touch=time
		joy=false
		contact(e)
		return
	if e is InputEventJoypadButton or e is InputEventJoypadMotion:
		if e is InputEventJoypadMotion and abs(e.axis_value)<.22:return
		gamepad=e.device
		joy=true
		touch=false
		if e is InputEventJoypadMotion:
			if e.axis==JOY_AXIS_LEFT_Y and abs(e.axis_value)>.66 and pad_repeat<=0. and state!="play":menu_move(signi(int(e.axis_value*10)))
			return
	if e is InputEventKey or e is InputEventMouseButton:
		if e is InputEventMouseButton and time-last_touch<.52:return
		joy=false
		if e is InputEventKey:touch=false
	if e is InputEventMouseMotion:
		if touch:return
		if state=="play" and (Input.mouse_mode==Input.MOUSE_MODE_CAPTURED or mouse_look):
			heading-=e.relative.x*.00238
			pitch=clamp(pitch-e.relative.y*.00231,-1.02,1.17)
		elif state!="play":hud.hover(e.position)
		return
	if e is InputEventMouseButton:
		if e.button_index==MOUSE_BUTTON_RIGHT and e.pressed and state=="play":
			choose("assist")
		if e.button_index!=MOUSE_BUTTON_LEFT:return
		mouse_look=e.pressed
		if not e.pressed:
			hold_mode=false
			return
		var chosen=hud.hit(e.position)
		if chosen!="":
			choose(chosen)
			if state=="play":capture_pointer(true)
		elif state=="play":
			capture_pointer(true)
			hold_mode=true
			attempt()
		return
	if not e is InputEventKey and not e is InputEventJoypadButton:return
	if not e.pressed or (e is InputEventKey and e.echo):return
	var k=e.keycode if e is InputEventKey else KEY_NONE
	var b=e.button_index if e is InputEventJoypadButton else -1
	if state=="return":
		if k>=KEY_1 and k<=KEY_6:
			chime(k-KEY_1)
			return
		if b in [JOY_BUTTON_LEFT_SHOULDER,JOY_BUTTON_RIGHT_SHOULDER]:
			chord_index=posmod(chord_index+(-1 if b==JOY_BUTTON_LEFT_SHOULDER else 1),6)
			chime(chord_index)
			return
		if b==JOY_BUTTON_Y:
			chime(chord_index)
			return
	if k==KEY_M:choose("mute")
	if k==KEY_C:choose("captions")
	if k==KEY_F11:
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED if DisplayServer.window_get_mode()==DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN)
	if k in [KEY_ESCAPE,KEY_P] or b in [JOY_BUTTON_B,JOY_BUTTON_START]:
		if state=="pause":resume_game()
		elif state in ["play","brief","hymn"]:pause_game()
		elif state=="log":choose("back")
		elif state=="title" and k!=KEY_P:quit_game()
		elif state in ["lost","return"]:choose("title")
		return
	if state=="play":
		if k in [KEY_W,KEY_A,KEY_S,KEY_D,KEY_Q]:capture_pointer(true)
		if k==KEY_Q or b==JOY_BUTTON_Y:choose("assist")
		if k in [KEY_E,KEY_ENTER] or b in [JOY_BUTTON_A,JOY_BUTTON_X]:attempt()
		return
	if k in [KEY_UP,KEY_W,KEY_LEFT] or b in [JOY_BUTTON_DPAD_UP,JOY_BUTTON_DPAD_LEFT]:menu_move(-1)
	if k in [KEY_DOWN,KEY_S,KEY_RIGHT,KEY_TAB] or b in [JOY_BUTTON_DPAD_DOWN,JOY_BUTTON_DPAD_RIGHT]:menu_move(1)
	if k in [KEY_ENTER,KEY_KP_ENTER,KEY_SPACE,KEY_E] or b in [JOY_BUTTON_A,JOY_BUTTON_X]:
		if cinema>.16:
			menu_confirm()
			if state=="play":capture_pointer(true)

func contact(e):
	if e is InputEventScreenTouch:
		if e.pressed:
			var hit=hud.hit(e.position)
			if hit!="":
				match hit:
					"use":
						touching[e.index]="use"
						using_touch=true
						attempt()
					"assist":
						touching[e.index]="assist"
						passage.tapping=true
						choose("assist")
					"brace":
						touching[e.index]="brace"
						touch_brace=true
					"dash":tap_sprint=not tap_sprint
					_:choose(hit)
			elif state=="play":
				touching[e.index]="walk" if e.position.x<hud.size.x*.46 else "look"
				sticks[e.index]=e.position
		else:
			match touching.get(e.index,""):
				"walk":tap_move=Vector2.ZERO
				"use":using_touch=false
				"brace":touch_brace=false
				"assist":passage.tapping=false
			touching.erase(e.index)
			sticks.erase(e.index)
	elif state=="play":
		match touching.get(e.index,""):
			"walk":tap_move=((e.position-sticks[e.index])/85.).limit_length()
			"look":
				heading-=e.relative.x*.00335
				pitch=clamp(pitch-e.relative.y*.0032,-.96,1.03)


func aim():
	var s=1. if not calm else 0.
	var sw=shake*s
	var dy=s*(.046*sin(bounce*2.)*min(1.,player_speed.length()*.4))
	cam.position=Vector3(where.x,1.626+dy-.18*float(grip)+sw*.056*sin(54.*time),-where.y)
	cam.rotation=Vector3(pitch+sw*.018*sin(time*41.),heading+sw*.013*cos(time*28.),-.019*s-.048*s*scene_progress+sw*.033*sin(time*21.)+s*.008*sin(bounce))
	cam.fov=66.+s*max(0.,player_speed.length()-3.1)*1.45

func update_goal():
	var s=where.y
	var target_name=""
	if pressure<.999:
		destination=deck.WHEEL
		objective="Stop the steam"
		prompt="Turn the red valve"
		target_name="valve"
	elif not deck.saved and s>40. and s<51. and where.distance_to(Vector2(deck.FALLS.x,-deck.FALLS.z))<6.4:
		destination=deck.FALLS
		objective="Free the passenger  ·  Optional"
		prompt="Cut the line"
		target_name="line"
	elif gate<.999:
		destination=deck.GATE
		objective="Open the promenade gate"
		prompt="Lift the latch" if free_pass else "Catch the latch"
		target_name="gate"
	else:
		destination=deck.HUME
		objective="Find the purple scarf"
		prompt="Give John the letter"
		target_name="john"
	meters=where.distance_to(Vector2(destination.x,-destination.z))
	var near=meters<(2.24 if target_name=="john" else 2.07)
	action=target_name if near else ""
	if target_name=="gate" and near and not free_pass and not gate_push:
		meter=.5+.5*sin(time*3.48)
		catching=true
	else:catching=false
	hold=0.
	match action:
		"valve":hold=pressure
		"gate":hold=gate
		"line":hold=line
		"john":hold=give

func attempt():
	if state!="play":return
	update_goal()
	if catching and gear_wait<=.0:
		gear_wait=.24
		if abs(meter-.5)<=.196:
			gear_step+=1
			haptic(.34,.16,.105)
			mix.one("hit",-9.,1.6,deck.GATE)
			mix.one("signal",-12.,1.+gear_step*.25)
			gate=.337*gear_step
			if gear_step>=2:gate_push=true
		else:
			mix.one("hit",-9.,.862,deck.GATE)
			message("Wait for the needle to reach the gold band",1.32)
			shake=.24
			if not free_pass:left=max(.01,left-1.25)
	elif action=="valve" and pressure<.999:
		mix.one("gear",-8.,1.,deck.WHEEL)
	elif action=="line":mix.one("gear",-10.,1.71,deck.FALLS)
	elif action=="john":mix.one("paper",-11.)
	elif action=="" and assist<=0:choose("assist")

func interact(dt):
	gear_wait=max(0.,gear_wait-dt)
	if action=="valve" and use_held():
		pressure=min(1.,pressure+dt/2.14)
		if pressure>=.999 and mark("off"):
			pressure=1.
			haptic(.29,.17,.128)
			mix.one("hit",-8.,.61,deck.WHEEL)
			mix.one("crossing",-8.)
			chapter=1
			assist=3.
			message("Steam isolated    /    Keep moving",2.)
	if action=="line" and use_held():
		line=min(1.,line+dt/2.38)
		if line>=.999 and mark("rescued"):
			deck.free_man()
			haptic(.31,.17,.098)
			if not free_pass:
				left+=14.
			mix.one("crossing",-7.,1.12)
			message("Line cut    /    He’s free" if free_pass else "Line cut    /    He’s free    +14 s",3.2)
			assist=3.
	if (action=="gate" and free_pass and use_held()) or gate_push:
		gate=min(1.,gate+dt*(.53 if free_pass else .89))
		if gate>=.999 and mark("opened"):
			gate=1.
			gate_push=false
			mix.one("gear",-9.,.85,deck.GATE)
			mix.one("crossing",-8.,1.28)
			assist=3.5
			chapter=2
			message("Passage clear    /    Follow the waltz",2.5)
	if action=="john" and use_held():
		give+=dt/.89
		if give>=1.:deliver()
	elif give>0. and state=="play":give=max(0.,give-dt*1.32)

func lurch():
	if grip:haptic(.22,.28,.3)
	shake=.38 if grip else 1.
	if not calm:
		deck.lurch_at=Vector3(4.62,2.42,-where.y-4.7)
		deck.sparktime=deck.ship_time
	if where.y>77. and blackout_time<0.:
		blackout_time=elapsed
		mix.one("scream",-11.,.77,Vector3(-3.8,1.,-85.4))
		mix.one("signal",-12.,1.24)
		assist=7.37
	flare=.114
	mix.one("hit",-8.,.62)
	if grip:
		message("Footing held",1.38)
	else:
		sidestep=Vector2(-2.42,-2.88)
		hit(4.,"Thrown off balance")

func hit(cost,reason):
	if grip or harm_wait>0.:return
	shake=1.
	haptic(.43,.62,.46)
	shock=.94
	harm_wait=1.56
	total_damage+=cost
	if not free_pass:left=max(0.,left-cost)
	message(reason if free_pass else reason+"    −"+str(int(cost))+" s",1.86)
	mix.one("hit",-6.,.76)

func event_track(dt):
	var s=where.y
	if s>=6.7 and mark("steward"):
		speak("steward","Keep forward! The musicians are by the first class stairs. Mind that steam!",6.8)
	if s>=10.6 and mark("valve_help"):
		assist=2.32
	if s>=24.54 and mark("steel1"):
		mix.one("calls",-10.,.81,Vector3(.68,1.54,-29.))
	if s>=32. and mark("crash"):
		mix.one("scream",-12.,.86,Vector3(3.,2.35,-39.))
		mix.one("cry",-4.,1.,Vector3(4.7,1.5,-47.8))
	if s>=39. and mark("plea"):
		speak("plea","Please! The line’s caught round his foot! Get it off him!",4.1)
		assist=4.71
	if s>=58. and mark("latch"):
		speak("gate","Over here! Give me a hand with this gate!",3.09)
	if s>=68.45 and mark("more"):
		mix.one("scream",-14.,1.,Vector3(-.27,1.97,-75.))
	if s>=74. and mark("purple"):
		speak("hurry","The fiddle player? Aye, the lad with the purple scarf. Hurry now!",5.6)
		assist=4.35
	if s>=86. and mark("cry2"):
		mix.one("cry",-6.,.92,Vector3(2.,1.34,-94.))
	if s>=98.4 and mark("quiet"):
		assist=3.
		message("John Law Hume    /    Violin",2.)
	if s>107. and mark("turn"):message("Look back towards the first class entrance",3.12)
	for k in [12.,51.6,79.]:
		if s>=k and mark("lurch"+str(k)):
			mix.one("steel",-8.,1.+k*.001)
			warning=2.62
			haptic(.09,.18,.81)
	if warning>0.:
		warning=maxf(0.,warning-dt)
		if warning<=0.:lurch()
	if not free_pass and left<22. and mark("late"):
		mix.one("signal",-12.,.82)
		message("The waltz is ending",2.)
	if not free_pass and left<9. and mark("urgent"):
		mix.one("signal",-10.,1.24)
	for item in deck.loose:
		if item[3]<0. or not item[0].visible:continue
		var slide_age:float=deck.ship_time-item[3]
		if slide_age>2.65:
			if mark("slid"+str(item[6])):
				mix.one("hit",-10.,1.18+float(item[6])*.085,item[0].position)
			continue
		if slide_age<.55 and mark("moving"+str(item[6])):
			mix.one("gear",-18.,1.31,item[0].position)
		if abs(-item[0].position.z-s)<.62 and abs(item[0].position.x-where.x)<.84:
			hit(3.,"Loose luggage")
			if not grip:sidestep=Vector2(-1.37,-1.94)
	if elapsed>12. and mark("crowd_loop"):
		mix.one("calls",-12.,1.12,Vector3(2,1.24,-36.6))
	if int(elapsed)%17==12 and mark("metals"+str(int(elapsed))):
		mix.one("steel",-16.,.73+fmod(elapsed,.61))
	for row in deck.runners:
		if row.node.visible and row.node.position.distance_to(Vector3(where.x,0,-where.y))<1.85 and mark("run"+str(row.node.get_instance_id())):
			mix.one("boot2",-13.,.87,row.node.position)
			break

func gameplay(dt):
	elapsed+=dt
	if not free_pass:left=max(0.,left-dt)
	scene_progress=clampf(max((where.y-2.)/115.,(1.-left/(LAST_CALL if urgent else RUN_TIME))*.95),.0,1.)
	if left<=.0:
		fail()
		return
	grip=held(KEY_SPACE) or pad(JOY_BUTTON_LEFT_SHOULDER) or axis(JOY_AXIS_TRIGGER_LEFT)>.32 or touch_brace
	heading+=dt*(float(held(KEY_LEFT))-float(held(KEY_RIGHT))-axis(JOY_AXIS_RIGHT_X))*2.14
	pitch=clampf(pitch+dt*(float(held(KEY_UP))-float(held(KEY_DOWN))-axis(JOY_AXIS_RIGHT_Y))*1.51,-1.024,1.147)
	var movement=Vector2(float(held(KEY_D))-float(held(KEY_A))+axis(JOY_AXIS_LEFT_X),float(held(KEY_W))-float(held(KEY_S))-axis(JOY_AXIS_LEFT_Y))
	movement+=Vector2(tap_move.x,-tap_move.y)
	var rail=passage.guide(self,dt)
	if passage.enabled and movement.length()<.11:movement=rail
	movement=movement.limit_length()
	var running=(held(KEY_SHIFT) or tap_sprint or pad(JOY_BUTTON_RIGHT_SHOULDER) or axis(JOY_AXIS_TRIGGER_RIGHT)>.31) and not fatigue and movement.length()>.1 and not grip
	if running:
		stamina-=dt*.112
		if stamina<=0.:
			stamina=0.
			fatigue=true
	else:
		stamina=minf(1.,stamina+dt*.164)
		if stamina>.35:fatigue=false
	var requested=movement.rotated(heading)*(1.43 if grip else (5.8 if running else 3.19))
	player_speed=player_speed.move_toward(requested,dt*(16.2 if movement.length()>.04 else 24.1))
	sidestep=sidestep.move_toward(Vector2.ZERO,dt*4.84)
	harm_wait=max(0.,harm_wait-dt)
	var prior=where
	where=deck.move_player(where,(player_speed+sidestep)*dt,pressure,gate)
	var traveled=where.distance_to(prior)
	footsteps+=traveled
	bounce+=traveled*3.71
	if footsteps>.79:
		footsteps=0.
		mix.one("boot"+str(randi()%4),-12.4 if running else -15.,randf_range(.91,1.071))
	if where.y>116.1 or (where.y<1.78 and elapsed>4.):
		if mark("boundary"):message("Follow the gold signal back to the band",3.)
	if movement.length()>.6 and traveled<dt*.11:
		arrow_hold+=dt
		if arrow_hold>1.8 and action=="":
			assist=3.
			if notice_time<=0.:message("Move sideways to clear the obstruction",2.)
	else:arrow_hold=0.
	event_track(dt)
	var age=elapsed-blackout_time
	if blackout_time>=0. and age<9.:
		deck.blackout=smoothstep(.0,.54,age)*(1.-smoothstep(4.92,8.91,age))*(.64 if calm else .974)
		if age>1.53 and mark("dark"):
			message("Lights out    /    Follow the sound of the strings",2.94)
			mix.one("wash",-18.,1.25,Vector3(-2.7,.8,-84.7))
	else:deck.blackout=0.
	deck.scan=0. if calm or assist<=0. else fmod(10.-assist,2.35)*11.
	update_goal()
	if assist>0.:passage.track(self)
	interact(dt)
	if state!="play":return
	aim()
	mix.forward_mix(dt,where.y,pressure,scene_progress,left)
	deck.update_ship(dt,cam.position,scene_progress,pressure,gate,shake,0.)


func shot(p:Vector3,look:Vector3,fov:float,roll:=0.):
	cam.position=p
	cam.look_at(look,deck.sea.transform.basis.y)
	cam.rotate_object_local(Vector3.BACK,roll)
	cam.fov=fov

func brief_shot(t):
	var a=smoothstep(0.,12.5,t)
	shot(Vector3(-131.+a*108.,10.2+a*1.6,-163.+a*138.),Vector3(11.,2.3,-76.),47.+a*10.,.0)
	if t>10.73:
		portal=smoothstep(10.73,12.81,t)
	if t>=.68 and mark("briefing"):
		speak("mission","The link is open. You have one letter, and one chance.\nFind John Law Hume, the violinist, before the band starts the hymn.",12.1)
	if t>4.26 and mark("intercept"):
		mix.one("wireless",-19.4,1.,null,true)
	if t>10.8 and mark("transit"):mix.one("shift",-9.,.81)
	if t>12.97:go()

func hymn_shot(t):
	deck.score_hymn(t)
	if t<10.67:
		var u=t/10.67
		var p=Vector3(4.69,1.44,-102.16).lerp(Vector3(3.11,1.69,-101.02),u)
		shot(p,Vector3(5.75,1.438-u*.196,-103.59),37.+u*7.95,-.012)
	elif t<18.17:
		var q=(t-10.67)/7.5
		shot(Vector3(7.32-q*.861,1.235+q*.254,-99.38-q*.28),Vector3(8.48-q*.365,1.115,-102.8),41.-q*5.,-.013)
	elif t<27.:
		var a=(t-18.17)/8.83
		shot(Vector3(3.38-a*1.39,1.62+a*.68,-99.64-a*.65),Vector3(6.46,1.16,-103.68),44.+a*5.,-.025)
	elif t<42.:
		var u=(t-27.)/15.
		shot(Vector3(-9.-16.*u,3.7+u*9.6,-86.-u*35.),Vector3(6.,2.21,-106.),53.,0.)
	else:
		var b=clampf((t-42.)/18.,0.,1.)
		shot(Vector3(-65.-b*81.,23.7-b*1.4,-191.+b*99.),Vector3(12.,1.9,-86.),49.+b*9.,.0)
	if t>=60.9:back_home()

func _process(delta):
	if closed:return
	var dt=minf(delta,.16)
	time+=dt
	cinema+=dt
	pad_repeat-=dt
	if state!="pause":
		assist=max(0.,assist-dt)
		notice_time=max(0.,notice_time-dt)
		subtitle_time=max(0.,subtitle_time-dt)
		shock=move_toward(shock,0.,dt*1.41)
		shake=move_toward(shake,0.,dt*.89)
		portal=max(0.,portal-dt*1.04)
		flare=max(0.,flare-dt*.41)
	match state:
		"brief":
			brief_shot(cinema)
			deck.update_ship(dt,cam.position,.18,0.,0.,0.,0.)
		"play":gameplay(dt)
		"survey":survey.tick(self,dt)
		"hymn":
			hymn_shot(cinema)
			deck.update_ship(dt,cam.position,lerpf(scene_progress,1.126,cinema/61.),1.,1.,0.,smoothstep(42.,62.,cinema))
			mix.level("crowd",-32.-cinema*.36,dt)
		"return":
			if cinema>=5.02 and mark("answer"):chime(5)
	courier.update_pose(self,dt)
	if grade.visible:
		grade.material.set_shader_parameter("strain",shock)
		grade.material.set_shader_parameter("warp",.12*portal if calm else portal)
		grade.material.set_shader_parameter("flare",.0 if calm else flare)
		if state=="play":
			var jet=1.-smoothstep(.42,5.4,abs(where.y-28.27))
			moisture=move_toward(moisture,jet*(1.-pressure),dt*(.29 if pressure>.04 else .89))
		elif state!="pause":moisture=0.
		grade.material.set_shader_parameter("wet",.0 if calm or low_quality else moisture)
		grade.material.set_shader_parameter("clock",time)
	hud.queue_redraw()
