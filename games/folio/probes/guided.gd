extends SceneTree
var g
var errors=[]
var checks=0
func _initialize():
	call_deferred("test")
func confirm(ok,reason):
	checks+=1
	if not ok:
		errors.append(reason)
		print("FAILED ",reason)
func test():
	g=load("res://main.tscn").instantiate()
	root.add_child(g)
	g.set_process(false)
	g.dev=true
	g.free_pass=true
	g.urgent=false
	g.calm=false
	g.touch=true
	g.mix.muted=true
	g.mix.set_loudness(.84)
	for rate in [15.,30.,45.,60.,90.,24.,20.,19.,38.]:
		g.begin_run()
		if rate in [30.,19.,38.]:
			for i in int(rate*13.01):g._process(1./rate)
		if g.state=="brief":g.go()
		var dt=1./rate
		if rate==24.:g.where=Vector2(.6,3.24)
		if rate==20.:g.where=Vector2(6.44,7.8)
		if rate==38.:g.where=Vector2(6.9,3.66)
		g.passage.tapping=true
		var prev=""
		for i in int(rate*72.):
			if i%80==0:await process_frame
			if g.state!="play":break
			if g.action!="" and g.action!=prev:
				g.attempt()
				g.using_touch=true
			else:
				g.using_touch=g.action!=""
			prev=g.action
			g._process(dt)
		print("Guided ",rate," fps -> ",g.state," in ",snapped(g.elapsed,.01)," ",g.where," destination ",g.passage.step," ",g.action)
		confirm(g.state=="letter","Guided run "+str(rate))
		confirm(g.deck.saved,"Rescue on "+str(rate))
		g.choose("title")
	g.free_pass=false
	g.begin_run()
	g.go()
	g.passage.tapping=true
	var start=g.where
	for i in 45:g._process(.0333)
	confirm(g.where.distance_to(start)<.001,"No automatic movement in the challenge")
	print("RESULT ",checks-errors.size(),"/",checks," ",errors)
	g.mix.stop_everything()
	g.queue_free()
	await create_timer(.46).timeout
	quit(errors.size())
