extends Node
## Locally mixed layers. Start playback only after a player gesture.
var bank := {}
var beds := {}
var muted := false
var voice: AudioStreamPlayer
var volume := .84
var compass=AudioEffectPanner.new()
var air=AudioEffectLowPassFilter.new()
const MUSIC_BUS="Deck strings"

func _ready():
	var bus=AudioServer.get_bus_index("Master")
	var limiter=AudioEffectLimiter.new()
	limiter.ceiling_db=-2.0
	limiter.threshold_db=-3.5
	AudioServer.add_bus_effect(bus,limiter)
	var music=AudioServer.get_bus_index(MUSIC_BUS)
	if music<0:
		music=AudioServer.bus_count
		AudioServer.add_bus()
		AudioServer.set_bus_name(music,MUSIC_BUS)
		AudioServer.set_bus_send(music,"Master")
		AudioServer.add_bus_effect(music,air)
		AudioServer.add_bus_effect(music,compass)
	else:
		air=AudioServer.get_bus_effect(music,0)
		compass=AudioServer.get_bus_effect(music,1)
	air.cutoff_hz=2740.
	air.resonance=.23
	for file in ["wireless","wind","wash","waltz","crowd","hymn","gate","pulse","signal","lab","hurry","crossing","return","mission","steward","plea","steel","steam","calls","scream","cry","gear","hit","shift","paper","boot0","boot1","boot2","boot3","sixth"]:
		bank[file]=load("res://sound/"+file+".ogg")
	voice=AudioStreamPlayer.new()
	add_child(voice)
	voice.playback_type=AudioServer.PLAYBACK_TYPE_STREAM
	set_loudness(volume)

func set_loudness(level):
	volume=level
	AudioServer.set_bus_volume_db(0,linear_to_db(max(.00001,level)))
	AudioServer.set_bus_mute(0,muted)

func toggle():
	muted=not muted
	set_loudness(volume)

func stop_everything():
	for obj in get_children():
		if obj==voice:
			voice.stop()
		else:
			obj.stop()
			obj.queue_free()
	beds.clear()

func pause_mix(state):
	for node in get_children():
		node.stream_paused=state

func say(key):
	voice.stop()
	voice.stream=bank[key]
	voice.volume_db=-2. if key in ["mission","return"] else .3
	voice.play()

func one(key,db=-9.,pitch=1.,where=null,loop=false):
	var obj
	if where==null:
		obj=AudioStreamPlayer.new()
	else:
		obj=AudioStreamPlayer3D.new()
		obj.unit_size=4.4
		obj.max_distance=38.
		obj.max_db=-1.
		obj.position=where
		obj.doppler_tracking=AudioStreamPlayer3D.DOPPLER_TRACKING_DISABLED
	obj.playback_type=AudioServer.PLAYBACK_TYPE_STREAM
	add_child(obj)
	obj.stream=bank[key]
	if key=="waltz":obj.bus=MUSIC_BUS
	obj.volume_db=db
	obj.pitch_scale=pitch
	if loop:beds[key]=obj
	else:obj.finished.connect(obj.queue_free)
	obj.play()
	return obj

func silence(key):
	if beds.has(key):
		beds[key].stop()
		beds[key].queue_free()
		beds.erase(key)

func ocean():
	air.cutoff_hz=2910.
	compass.pan=0.
	one("wind",-22.,1.,null,true)
	one("wash",-29.,.82,null,true)
	one("pulse",-27.,1.,null,true)
	one("crowd",-28.,.97,null,true)
	one("waltz",-29.,1.,null,true)

func level(key,db,dt):
	if beds.has(key):
		beds[key].volume_db=move_toward(beds[key].volume_db,db,dt*21.)

func forward_mix(dt:float,s:float,pressure:float,stress:float,left:float):
	var duck=5. if voice.playing else 0.
	# Aim the audible landmark with the camera instead of the walking direction.
	var g=get_parent()
	var direction:Vector3=g.deck.HUME-g.cam.position
	var pan=g.cam.global_transform.basis.x.dot(direction.normalized())
	var near=1.-smoothstep(5.,89.,direction.length())
	compass.pan=lerpf(compass.pan,.61*pan*(.57+.43*near),minf(1.,dt*6.7))
	var clear=lerpf(3250.,17160.,near)*(1.-g.shock*.46)
	air.cutoff_hz=move_toward(air.cutoff_hz,clear,dt*21430.)
	level("crowd",-15.3+2.4*sin(.21*s)-duck-6.2*smoothstep(79.,102.,s),dt)
	level("wind",-23.1+stress*3.,dt)
	level("wash",-27.+stress*4.,dt)
	level("pulse",-30.+max(0.,1.-left/35.)*13.,dt)
	level("waltz",lerpf(-18.7,-1.7,smoothstep(8.,98.,s))-duck*.9,dt)
	if pressure<.998 and abs(28.-s)<16.:
		if not beds.has("steam") or not beds.steam.playing:
			silence("steam")
			one("steam",-14.,.99,Vector3(3.75,.8,-28.27),true)
		level("steam",-11.-pressure*21.,dt)
	else:silence("steam")

func quiet(dt):
	level("crowd",-36.,dt)
	level("wind",-29.,dt)
	level("wash",-32.,dt)
	level("pulse",-56.,dt)
	level("waltz",-54.,dt)
