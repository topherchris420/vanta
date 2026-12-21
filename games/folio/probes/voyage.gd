extends SceneTree
# Drive a full passage with analogue stick, use and brace inputs. No teleports.
var g
var check_count=0
var errors=[]
func assert_true(condition,reason):
	check_count+=1
	if not condition:
		errors.append(reason)
		print("FAILED ",reason)
func _initialize():
	call_deferred("sail")
func sail():
	g=load("res://main.tscn").instantiate()
	root.add_child(g)
	g.set_process(false)
	g.dev=true
	g.touch=true
	g.free_pass=false
	g.urgent=false
	g.mix.toggle()
	g.choose("log")
	g.choose("survey")
	for i in g.survey.STOPS.size():
		g.survey.change(g,i)
		g._process(.05)
		assert_true(g.state=="survey" and g.deck.studying and g.survey.index==i and g.cam.global_transform.is_finite(), "Camera stop "+str(i))
	var orbit=g.survey.angle
	var distance=g.survey.radius
	g.survey.orbit(Vector2(275,2000))
	g.survey.zoom(.002)
	g._process(.05)
	assert_true(g.survey.angle!=orbit and g.survey.radius>=distance*.6 and g.survey.elevation<1.5,"Survey orbit and zoom clamped")
	g.survey.step(g,1)
	assert_true(g.survey.index==0,"Last station circles to first")
	g.survey.finish(g)
	assert_true(g.state=="log" and not g.deck.studying,"Back to the logbook")
	g.choose("back")
	assert_true(g.state=="title" and g.deck.props.Wheel.visible,"Title and props restored")
	g.cinema=1.
	var confirm=InputEventJoypadButton.new()
	confirm.button_index=JOY_BUTTON_A
	confirm.pressed=true
	g._input(confirm)
	assert_true(g.joy and g.state=="brief","Controller accepts A")
	g.cinema=4.31
	g._process(.05)
	assert_true(g.mix.beds.has("wireless") and g.milestones.has("intercept"),"Receiver responds during approach")
	g._input(confirm)
	assert_true(g.state=="play" and not g.mix.beds.has("wireless"),"Controller can skip prelude and close the wireless")
	assert_true(g.deck.people.size()==60 and g.deck.band.size()==6 and g.deck.guest_list.size()==2,"Eight musicians in the company")
	assert_true(g.deck.props.Manometer.visible and g.deck.props.Wheel.visible,"Steam control and gauge present")
	confirm.button_index=JOY_BUTTON_START
	g._input(confirm)
	assert_true(g.state=="pause","Controller can pause")
	var in_motion=g.calm
	g.choose("calm")
	assert_true(g.calm!=in_motion,"Reduced motion option")
	g.choose("calm")
	g._input(confirm)
	assert_true(g.state=="play","Controller can resume")
	g.choose("title")
	g.choose("mode")
	assert_true(g.free_pass,"Untimed selectable")
	g.choose("mode")
	assert_true(g.urgent and not g.free_pass,"Last call selectable")
	g.choose("mode")
	assert_true(not g.urgent and not g.free_pass,"Normal passage selectable")
	g.joy=false
	g.touch=true
	g.begin_run()
	g._process(.1)
	g.go()
	g.pause_game()
	var seconds=g.left
	g._process(1.)
	assert_true(g.state=="pause" and g.left==seconds,"Pause freezes clock")
	g.resume_game()
	g.left=.012
	g._process(.05)
	assert_true(g.state=="lost","Deadline")
	assert_true(g.mix.beds.has("hymn"),"Hymn when time runs out")
	print("TEST: clock, pause, failure")
	for settings in [[false,true,true,30],[true,false,false,22],[false,false,false,60],[false,true,true,45,true]]:
		await run_one(settings)
		print("Pass completed ",settings," ",g.state," seconds ",g.elapsed," damage ",g.total_damage," remaining ",g.left)
		assert_true(g.state=="letter","Delivery")
		if g.state=="letter":
			assert_true(g.gate==1. and g.pressure==1.,"Physical barriers resolved")
			assert_true(g.deck.saved==settings[1],"Optional rescue respected")
			assert_true(g.deck.props.Manometer.rotation.x< -1.98 and g.deck.props.Gate.rotation.y>1.4,"Pressure released and gate open")
			assert_true(g.deck.loose.all(func(entry):return entry[3]>=.0),"All five cases came loose on approach")
			assert_true(not g.mix.beds.has("hymn"),"Music held until after delivery")
			g.choose("read")
			assert_true(g.state=="hymn" and g.mix.beds.has("hymn"),"Hymn after letter")
			for step in 620:
				g._process(.1)
				if step%100==0:await process_frame
			assert_true(g.state=="return","Returns to lab")
			g.choose("ring0")
			g.choose("ring5")
			g.choose("ring0")
			g.choose("ring1")
			assert_true(g.reply_time>=0.,"Six notes playable in lab")
			assert_true(g.blackout_time>=0.,"Final deck event fired")
			g.choose("title")
	print("RESULT ",check_count-errors.size(),"/",check_count," ",errors)
	g.mix.stop_everything()
	g.queue_free()
	await create_timer(.42).timeout
	quit(errors.size())

func run_one(mode):
	var path=[[2.53,12.9],[3.61,16.9],[3.58,19.94],[2.41,22.86],[2.35,25.23],[3.05,26.86],[2.78,31.4],[3.58,34.47],[3.52,38.2],[2.64,43.29],[2.72,46.25],[3.63,47.13],[3.68,51.2],[3.86,54.9],[3.12,57.31],[2.125,61.96],[2.14,64.2],[3.91,66.8],[2.97,69.48],[3.41,73.62],[3.44,77.88],[2.32,81.1],[2.21,84.45],[3.86,88.41],[3.89,91.29],[2.67,96.03],[2.69,98.92],[4.1,100.63],[4.84,102.31]]
	var index=0
	var dt=1./mode[3]
	g.free_pass=mode[0]
	g.urgent=mode.size()==5
	g.begin_run()
	g.go()
	var print_timer=0
	var drift=0
	var prev=Vector2.ZERO
	for step in int(105/dt):
		if step%180==0:await process_frame
		if g.state!="play":break
		g.touch_brace=mode[2] and (g.warning>0. or g.where.y>12. and g.where.y<15.)
		g.using_touch=g.action=="valve" or (g.action=="line" and mode[1]) or (g.action=="gate" and mode[0]) or g.action=="john"
		if g.catching and abs(g.meter-.5)<.12 and g.gear_wait<=0.:g.attempt()
		var dest=Vector2(path[index][0],path[index][1])
		if g.where.distance_to(dest)<.33 and index+1<path.size():
			index+=1
			dest=Vector2(path[index][0],path[index][1])
		var towards=(dest-g.where).normalized().rotated(-g.heading)
		g.tap_move=Vector2(towards.x,-towards.y) if not g.using_touch and not g.catching else Vector2.ZERO
		g._process(dt)
		if step%int(1./dt)==0:
			if prev.distance_to(g.where)<.116:drift+=1
			else:drift=0
			prev=g.where
			if drift>4:
				print("Blocked ",g.where," targeting ",dest," step ",index," action ",g.action," gate ",g.gate," valve ",g.pressure)
				break
		if step%int(10./dt)==0:print("Progress ",g.elapsed," ",g.where," stage ",g.chapter)
