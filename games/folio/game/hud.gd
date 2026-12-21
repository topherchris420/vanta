extends Control
## Interface drawn at an expandable 1440 by 810 reference scale.
const BOOK=preload("res://fonts/book.ttf")
const RADIO=preload("res://fonts/radio.ttf")
const INK=preload("res://fonts/ink.ttf")
const SHIP=preload("res://art/atlantic.webp")
const PAPER=preload("res://art/letter.webp")
const GRAIN=preload("res://art/patina.png")
const GOLD=Color("f0c582")
const IVORY=Color("fff5e1")
const MIST=Color("c5d3d6")
const BLUE=Color("86d6e5")
const CRIMSON=Color("ff9977")
const DARK=Color("07111b")
const PEN=Color("392c20")
var game
var hits={}
var w:float
var h:float
var focus := ""
var items := []
var y_shift:=0.
var x_shift:=0.
var hover_id := ""

func at(c,a):
	return Color(c,clampf(a,0.,1.))

func rect(x,y,dx,dy,c):
	draw_rect(Rect2(x,y,dx,dy),c)

func outline(x,y,dx,dy,c,thick=1.):
	draw_rect(Rect2(x,y,dx,dy),c,false,thick,true)

func label(s,x,y,fsize=22,col=IVORY,font=RADIO,align=0,shadow=false):
	var pos=Vector2(x,y)
	if align!=0:pos.x-=font.get_string_size(s,HORIZONTAL_ALIGNMENT_LEFT,-1,fsize).x*(.5 if align==1 else 1.)
	pos=pos.round()
	if shadow:draw_string_outline(font,pos+Vector2(0,1),s,HORIZONTAL_ALIGNMENT_LEFT,-1,fsize,5,Color(0,.025,.047,.65))
	draw_string(font,pos,s,HORIZONTAL_ALIGNMENT_LEFT,-1,fsize,col)

func caps(s,x,y,fs=17,c=GOLD,gap=2.9,al=0):
	var length=0.
	for v in s:length+=RADIO.get_string_size(v,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x+gap
	x-=length*(.5 if al==1 else (1. if al==2 else 0.))
	for v in s:
		label(v,x,y,fs,c)
		x+=RADIO.get_string_size(v,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x+gap

func hairline(x,y,x2,y2,col=GOLD,t=1.):
	draw_line(Vector2(x,y),Vector2(x2,y2),col,t,true)

func polygon(p,c):
	draw_colored_polygon(PackedVector2Array(p),c)

func gem(x,y,r,c,solid=false):
	var pts=PackedVector2Array([Vector2(x,y-r),Vector2(x+r,y),Vector2(x,y+r),Vector2(x-r,y),Vector2(x,y-r)])
	if solid:draw_colored_polygon(pts,c)
	else:draw_polyline(pts,c,1.66,true)

func gradient(x,y,dx,dy,c1,c2,vertical=false):
	draw_polygon(PackedVector2Array([Vector2(x,y),Vector2(x+dx,y),Vector2(x+dx,y+dy),Vector2(x,y+dy)]),PackedColorArray([c1,c1,c2,c2] if vertical else [c1,c2,c2,c1]))

func sheet(tex,alpha=1.):
	var ratio=max(w/tex.get_width(),h/tex.get_height())
	var area=tex.get_size()*ratio
	draw_texture_rect(tex,Rect2((Vector2(w,h)-area)/2,area),false,Color(1,1,1,alpha))

func mark(x,y,c=GOLD):
	for i in 5:
		var d=[8,16,26,16,8][i]
		hairline(x+i*5.,y-d*.5,x+i*5.,y+d*.5,c,2.)
	hairline(x-7,y,x+27,y,c,.9)

func info_brand(x,y,txt="VERS3DYNAMICS    /    FIELD RECORDINGS"):
	mark(x+5,y-6)
	caps(txt,x+49,y,16,GOLD,2.25)

func keycap(k,x,y,fs=18,col=IVORY):
	var width=max(RADIO.get_string_size(k,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x+17.,30.)
	rect(x,y-21,width,30,Color(.009,.033,.065,.827))
	outline(x,y-21,width,30,at(col,.71),1.1)
	label(k,x+width/2,y+1,fs,col,RADIO,1)
	return width

func menu_items():
	match game.state:
		"title":return ["begin","mode","log","mute","quit"]
		"log":return ["back","survey"]
		"survey":return ["next","prior","reset","done"]
		"brief":return ["go"]
		"pause":return ["resume","captions","mute","calm","quality","begin","title","quit"]
		"letter":return ["read"]
		"hymn":return ["return"]
		"return":return ["begin","log","quit"]
		"lost":return ["begin","help","title"]
	return []

func hit(pos):
	for cmd in hits:
		if hits[cmd].has_point(pos):return cmd
	return ""

func hover(pos):
	var cmd=hit(pos)
	if menu_items().has(cmd):game.selection=menu_items().find(cmd)
	if cmd!=hover_id:
		hover_id=cmd
		mouse_default_cursor_shape=Control.CURSOR_POINTING_HAND if cmd!="" else Control.CURSOR_ARROW

func button(cmd,txt,x,y,wide=338.,tall=52.,primary=false):
	var highlight=cmd==focus or (game.state=="play" and cmd==hover_id)
	hits[cmd]=Rect2(x,y,wide,tall)
	var fill=GOLD if highlight else at(DARK,.78)
	if primary:
		rect(x,y,wide,tall,fill if highlight else at(GOLD,.17))
		outline(x,y,wide,tall,GOLD)
		var c=DARK if highlight else IVORY
		caps(txt,x+23,y+tall*.5+7.,19,c,2.37)
		var mid=y+tall*.5
		hairline(x+wide-52,mid,x+wide-21,mid,c,1.54)
		hairline(x+wide-29,mid-7,x+wide-21,mid,c,1.54)
		hairline(x+wide-29,mid+7,x+wide-21,mid,c,1.54)
	else:
		if highlight:
			rect(x,y,wide,tall,at(GOLD,.099))
			gem(x+9,y+tall*.5,4.8,GOLD,true)
		label(txt,x+24,y+tall*.5+7,21,GOLD if highlight else MIST)
		hairline(x,y+tall-1,x+wide,y+tall-1,at(MIST,.16))

func subtitle(words):
	if not game.captions or words=="":return
	var lines=words.split("\n")
	var max_len=0.
	for s in lines:
		max_len=max(max_len,RADIO.get_string_size(s,HORIZONTAL_ALIGNMENT_LEFT,-1,24).x)
	var y=h-(112. if game.touch else 95.)-(lines.size()-1)*28.
	if game.state=="brief":y=h-145.
	if game.touch and game.state=="play":y=h-55.
	rect((w-max_len)*.5-17,y-29,max_len+34.,33.*lines.size()+11.,at(DARK,.82))
	for s in lines:
		label(s,w*.5,y+2,24,IVORY,RADIO,1)
		y+=31.

func _draw():
	if not game:return
	w=size.x
	h=size.y
	items=menu_items()
	hits.clear()
	focus=items[clampi(game.selection,0,items.size()-1)] if items.size()>0 else ""
	y_shift=(h-810.)*.5
	x_shift=(w-1440.)*.5
	match game.state:
		"title":title()
		"play":playing()
		"brief":brief()
		"pause":paused()
		"letter":letter()
		"log":logbook()
		"survey":game.survey.paint(self,game)
		"hymn":music()
		"return":home()
		"lost":lost()
	if game.state!="play" and game.cinema<.28:
		rect(0,0,w,h,at(Color.BLACK,1.-game.cinema/.28))

func title():
	sheet(SHIP)
	gradient(0,0,w*.62,h,Color(.007,.019,.037,.937),Color(.016,.034,.054,.0))
	gradient(0,h*.56,w,h*.44,Color(.01,.03,.047,0.),Color(.009,.019,.03,.927),true)
	var x=94.+x_shift*.55
	var off=y_shift
	info_brand(x,74+off)
	var distant=game.cinema
	# Light catching a porthole and a distress signal.
	for i in 51:
		var k=fmod(i*11.43,37.0)
		var r=fmod(i*31.3,98.)
		var d=fmod(distant*.072+.081*i,1.)
		var a=sin(PI*d)*.36
		draw_circle(Vector2(w*.564+sin(i*17.)*k*(d+1.3),h*.154+r*(d-.44)),.44+.74*abs(sin(k)),at(GOLD,a))
	caps("NORTH ATLANTIC    /    15 APR 1912",x,185+off,17,IVORY,3.16)
	label("A Name",x-5,288+off,113,IVORY,BOOK)
	label("in October",x-4,384+off,111,IVORY,BOOK)
	hairline(x,421+off,x+83,421+off,GOLD,1.5)
	gem(x+90,421+off,4.5,GOLD,true)
	label("Carry a letter to Titanic’s violinist",x,470+off,29,IVORY,BOOK)
	label("before the band begins its last hymn.",x,505+off,29,IVORY,BOOK)
	button("begin","CROSS TO 1912",x,552+off,379.,58.,true)
	button("mode","Passage     /     "+("Untimed   ·   optional guide" if game.free_pass else "Last call    ·    49 s" if game.urgent else "Against the clock    ·    112 s"),x,621+off,379.,44.)
	button("log","Ship survey, history & controls",x,665+off,379.,44.)
	if game.best_time>0.:caps("BEST CROSSING    /    %.1f s"%game.best_time,x,752+off,15,MIST,1.52)
	button("mute","Sound   "+("off" if game.mix.muted else "on"),w-395-x_shift*.45,h-94-off,139.,44.)
	button("quit","Leave the game",w-231-x_shift*.45,h-94-off,169.,44.)
	label("Fiction inspired by real people   ·   Contains sounds of distress",w-66.-x_shift*.45,h-24-off,17,at(MIST,.9),RADIO,2)

func logbook():
	sheet(SHIP)
	rect(0,0,w,h,at(DARK,.945))
	var x=x_shift+105.
	var y=y_shift+86.
	info_brand(x,y,"LOGBOOK    /    01")
	label("What we know",x,y+88,61,IVORY,BOOK)
	hairline(x,y+117,x+555,y+117,at(GOLD,.65))
	var paragraphs=[
		["John Law Hume was twenty-one, a violinist from","Dumfries. His fiancée, Mary Costin, was expecting","a child. The letter draws on their family’s record."],
		["Survivors remembered music. Accounts differ on","the last tune and where the players stood. This","story uses Lowell Mason’s melody, Bethany."],
		["The time link, the encounter and the hazards are","imagined. The route follows the port Boat Deck.","The last minutes are compressed for play."]]
	var y1=y+167
	for para in paragraphs:
		for row in para:
			label(row,x,y1,26,IVORY,BOOK)
			y1+=33
		y1+=20
	label("Sources    /    National Records of Scotland  ·  British inquiry, 1912",x,y+552,18,MIST)
	label("Strings    /    VSCO 2 Community Edition  ·  S. Gossner  ·  CC0",x,y+585,18,MIST)
	button("back","BACK",x,y+625,238.,53.,true)
	button("survey","Explore the ship",x+277.,y+625.,264.,53.)
	label("Godot Engine   ·   godotengine.org/license",x,y+710.,16,MIST)
	x+=680.
	caps("THE CROSSING",x,y+72,19,GOLD,3.6)
	hairline(x,y+116,x+529,y+116,at(GOLD,.65))
	var controls=[["Walk","W A S D","Left stick"],["Look","Mouse  /  arrows","Right stick"],["Interact","E  /  click","A  or  X"],["Sprint","Shift","RT  or  RB"],["Brace","Space","LT  or  LB"],["Find signal","Q","Y"],["Pause","P  /  Esc","Menu"],["Mute  /  captions","M  /  C","Pause menu"]]
	var o=y+166
	for row in controls:
		label(row[0],x,o,21,MIST)
		label(row[1],x+196,o,21,IVORY)
		label(row[2],x+408,o,21,GOLD)
		o+=42
	label("Hold Brace through a shudder or to steady yourself",x,o+22,22,IVORY,BOOK)
	label("against falling luggage. Use Signal to find the way.",x,o+51,22,IVORY,BOOK)
	label("On touch screens drag left to walk and right to turn.",x,o+101,22,IVORY,BOOK)
	label("In Untimed, hold Q, Y or Find to follow the signal.",x,o+130,22,IVORY,BOOK)

func paused():
	rect(0,0,w,h,Color(.017,.033,.05,.69))
	gradient(0,0,w*.63,h,at(DARK,.96),at(DARK,0.))
	var x=116.+x_shift*.6
	var y=90.+y_shift
	info_brand(x,y,"LINK    /    ON HOLD")
	label("Paused",x,y+100,83,IVORY,BOOK)
	y+=147.
	var keys=["resume","captions","mute","calm","quality","begin","title","quit"]
	var lines=["RESUME","Captions     /     "+("On" if game.captions else "Off"),"Sound     /     "+("Off" if game.mix.muted else "On"),"Motion     /     "+("Reduced" if game.calm else "Full"),"Graphics     /     "+("Performance" if game.low_quality else "Quality"),"Restart crossing","Title screen","Leave the game"]
	for i in keys.size():
		button(keys[i],lines[i],x,y,399,54,i==0)
		y+=59.
	var m=x_shift+768.
	caps("DECK CONTROLS",m,275+y_shift,21)
	for row in ["WASD to move    /    Mouse or arrows to look","E to interact    /    Shift to sprint    /    Q for a signal","Hold Space to brace against a jolt or loose luggage.","Untimed    /    Hold Q, Y or Find to follow the signal.","","Controller    /    A to interact    ·    RT to sprint","LT to brace    ·    Y for a signal    ·    Menu to pause"]:
		label(row,m,343+y_shift,23,IVORY)
		y_shift+=41.


func brief():
	var t=game.cinema
	rect(0,0,w,66,Color.BLACK)
	rect(0,h-66,w,66,Color.BLACK)
	gradient(0,h-311,w,249,at(DARK,0),at(DARK,.9),true)
	gradient(0,65,w,148,at(DARK,.45),at(DARK,0),true)
	caps("R.M.S.   TITANIC",63,44,17,IVORY,4.3)
	caps("PORT    /    02:03 AM",w-63,44,17,GOLD,3.,2)
	if t<4.6:
		gradient(0,0,w*.61,h,at(DARK,.79),at(DARK,0.))
		var a=min(1.,t)*min(1.,(4.6-t)*1.6)
		caps("VERS3DYNAMICS    /    SIGNAL 1912",90,h*.43,18,at(GOLD,a),3.)
		label("15 April",87,h*.43+85,78,at(IVORY,a),BOOK)
		label("North Atlantic Ocean",92,h*.43+129,31,at(IVORY,a),BOOK)
	if game.captions and game.subtitle_time>0.:
		subtitle(game.dialogue)
	caps("TEMPORAL LINK",60,h-27,15,MIST,2.)
	for j in 57:
		var a=j/57.
		var e=4.+11.*abs(sin(j*1.81+t*4.65))*sin(PI*a)
		hairline(235+j*7,h-32-e*.5,235+j*7,h-32+e*.5,GOLD if a<t/12.9 else at(MIST,.38),2.)
	if t>4.26 and t<11.42:
		var age=t-4.26
		var call_id="C Q D"
		if age>=2.64:call_id+="    D E"
		if age>=3.72:call_id+="    M G Y"
		var a=smoothstep(0.,.22,age)*(1.-smoothstep(6.41,7.16,age))
		caps("WIRELESS   /   "+call_id,702.,h-27,16,at(GOLD,a),2.41)
	button("go","Skip   /   "+("A" if game.joy else ("Tap" if game.touch else "Enter")),w-254,h-57,207.,47.)

func task_marker():
	var dest:Vector3=game.destination
	var pos:Vector2=game.cam.unproject_position(dest)
	var behind=game.cam.is_position_behind(dest)
	var big=game.assist>0. or game.meters<11. or game.cinema<7.
	if behind:
		var local=game.cam.to_local(dest)
		pos.x=0. if local.x<0. else w
		pos.y=h*.467
	var off=pos.x<62. or pos.x>w-62. or pos.y<148 or pos.y>h-160.
	pos=pos.clamp(Vector2(62.,148.),Vector2(w-62.,h-160.))
	var cx=pos.x
	var cy=pos.y
	var col=BLUE if game.objective.contains("Optional") else GOLD
	if game.action=="john" and not behind:return
	if game.action!="" and not game.catching:
		cy-=38.
	var rad=9.3 if big else 6.5
	draw_circle(Vector2(cx,cy),rad+3.,at(DARK,.7))
	gem(cx,cy,rad,col)
	gem(cx,cy,2.75,col,true)
	if big:
		draw_arc(Vector2(cx,cy),15.+fmod(game.time*12.,9.),0.,TAU,32,at(col,.62*(1.-fmod(game.time*12.,9.)/9.)),1.66,true)
	if game.meters>2.1 or off:
		var caption="%d m"%ceili(game.meters) if not behind else "Turn"
		label(caption,cx,cy-22,19,IVORY,RADIO,1,true)
	if game.assist>.0 and not behind and game.meters>3.:
		if game.passage.path.size()<2:return
		for i in 14:
			var f=fmod(game.time*1.32+i*.76,10.64)/10.64
			var guide=game.passage.sample(minf(game.meters,10.)*f)
			var loc=Vector3(guide.x,.062,-guide.y)
			if game.cam.is_position_behind(loc):continue
			var v=game.cam.unproject_position(loc)
			if v.y>h-140:continue
			gem(v.x,v.y,4.6*(1.-.54*f),at(col,.89-f*.72),true)

func icon_prompt(cmd,txt,x,y,r,active=false):
	hits[cmd]=Rect2(x-r,y-r,r*2,r*2)
	draw_circle(Vector2(x,y),r,at(DARK,.65))
	draw_arc(Vector2(x,y),r,0,TAU,48,GOLD if active else MIST,2.,true)
	label(txt,x,y+6,21,IVORY,RADIO,1)

func playing():
	gradient(0,0,w,181,at(DARK,.883),at(DARK,0.),true)
	gradient(0,h-129,w,129,at(DARK,.0),at(DARK,.84),true)
	var t=game.left
	var mid=w*.5
	var count="%02d:%02d"%[int(ceil(t)/60.),ceili(t)%60]
	var warn=CRIMSON if t<25. else GOLD
	var zone="2ND CLASS" if game.where.y<44. else ("AMIDSHIPS" if game.where.y<69. else "1ST CLASS")
	var tag="PORT    /    "+zone
	if game.deck.saved:tag+="    /    LINE CUT"
	caps(tag,51,49,16,GOLD,2.5)
	label(game.objective,49,95,38,IVORY,BOOK,0,true)
	var x=w-174.
	caps(("LAST CALL" if game.urgent else "BEFORE THE HYMN") if not game.free_pass else "OPEN PASSAGE",x,49,16,warn,1.6,1)
	label(count if not game.free_pass else "Untimed",x,99,44,warn if not game.free_pass else IVORY,BOOK,1,true)
	var map_left=w*.375
	var map_w=w*.25
	hairline(map_left,48,map_left+map_w,48,at(IVORY,.38),1.4)
	for i in [0.,.237,.423,.626,.827,1.]:
		hairline(map_left+map_w*i,44.,map_left+map_w*i,52.,at(IVORY,.8))
	var p=clampf((game.where.y-3.)/100.,0.,1.)
	hairline(map_left,48.,map_left+map_w*p,48.,GOLD,2.3)
	gem(map_left+map_w*p,48.,6.5,GOLD,true)
	gem(map_left+map_w,48.,6.,GOLD)
	label("AFT",map_left-35.,54.,15,MIST)
	label("BOW",map_left+map_w+15.,54.,15,MIST)
	task_marker()
	var gy=h-242. if game.touch else h-212. if game.catching else h-174.
	if game.action!="":
		if game.catching:
			rect(mid-227,gy-45,454,129,at(DARK,.889))
			var x0=mid-183.
			caps("LATCH    /    "+str(game.gear_step)+" OF 2",mid,gy-13.,18,GOLD,2.,1)
			rect(x0,gy+6,366,11,at(MIST,.36))
			rect(mid-71.,gy+5,142.,13,GOLD)
			rect(x0+366.*game.meter-2.4,gy-5,4.8,32,IVORY)
			var k="Tap" if game.touch else ("Press A" if game.joy else "Press E")
			label(k+" in the gold band",mid,gy+62,22,IVORY,RADIO,1)
		else:
			var txt=game.prompt
			var key="A" if game.joy else "E"
			rect(mid-210,gy-37,420,73,at(DARK,.89))
			hairline(mid-210,gy-37,mid+210,gy-37,at(GOLD,.56))
			if not game.touch:
				keycap(key,mid-179,gy+5,18,GOLD)
				label("HOLD",mid-131,gy+7,17,GOLD)
				label(txt,mid-65,gy+8,24,IVORY)
			else:label("Hold Use   /   "+txt,mid,gy+9,25,IVORY,RADIO,1)
			rect(mid-210,gy+34.,420*game.hold,4,GOLD)
	elif game.notice_time>0. and game.warning<=0.:
		if game.touch:label(game.notice,mid,gy+9,22,IVORY,RADIO,1,true)
		else:label(game.notice,51.,gy+9,22,IVORY,RADIO,0,true)
	if game.warning>0.:
		rect(mid-230.,107.,460.,60.,at(DARK,.884))
		var cmd="BRACE" if game.touch else ("HOLD LT" if game.joy else "HOLD SPACE")
		caps("BRACED" if game.grip else cmd+"    /    BRACE FOR IMPACT",mid,144.,20,BLUE if game.grip else CRIMSON,1.67,1)
		rect(mid-230.,166.,460.*game.warning/2.62,3.,BLUE if game.grip else CRIMSON)
	if game.subtitle_time>0.:subtitle(game.dialogue)
	elif game.captions and game.warning>1.7:
		label("[ Steel groans below deck ]",mid,h-100.,20,MIST,RADIO,1,true)
	if game.touch:
		var center=Vector2(140.,h-166.)
		for k in game.sticks:
			if game.touching.get(k)=="walk":center=game.sticks[k]
		draw_circle(center,78.,at(DARK,.47))
		draw_arc(center,78,0,TAU,49,at(IVORY,.72),2.,true)
		draw_circle(center+game.tap_move*52.,23.,at(GOLD,.84))
		icon_prompt("use","USE",w-115.,h-153.,59.,game.using_touch)
		icon_prompt("brace","Brace",w-250.,h-94.,46.,game.touch_brace)
		icon_prompt("dash","Run",w-250.,h-217.,44.,game.tap_sprint)
		icon_prompt("assist","Find",w-113.,h-310.,40.,game.passage.enabled)
		icon_prompt("pause","II",w-48.,56.,31.)
	else:
		var cmds=[["LS","Move"],["RT","Sprint"],["LT","Brace"],["Y","Signal"]] if game.joy else [["WASD","Move"],["Shift","Sprint"],["Space","Brace"],["Q","Signal"]]
		x=46.
		for pair in cmds:
			x+=keycap(pair[0],x,h-42,17,MIST)+9
			label(pair[1],x,h-41.,18,MIST)
			x+=RADIO.get_string_size(pair[1],HORIZONTAL_ALIGNMENT_LEFT,-1,18).x+23.
		hits.pause=Rect2(x-6,h-81,135.,64.)
		x+=keycap("Menu" if game.joy else "P",x,h-42,17,MIST)+9
		label("Pause",x,h-41,18,MIST)
		if OS.has_feature("web") and not game.joy and Input.mouse_mode!=Input.MOUSE_MODE_CAPTURED:
			label("Click to look    /    or use the arrow keys",w-47,145.,18,MIST,RADIO,2,true)
	if game.stamina<.98:
		rect(mid-92,h-24,184,3,at(MIST,.5))
		rect(mid-92,h-24,184*game.stamina,3,CRIMSON if game.fatigue else IVORY)


func letter():
	sheet(PAPER)
	gradient(0,0,w*.49,h,at(DARK,.45),at(DARK,0))
	gradient(w*.39,0,w*.61,h,at(DARK,0),at(DARK,.78))
	var k=min(game.cinema/1.01,1.)
	var x=x_shift+764.+44.*(1.-k)
	var y=y_shift+57.+31.*(1.-k)
	info_brand(x_shift+73.,y_shift+80.,"15 APR 1912    /    DELIVERED")
	gradient(0,h*.68,w,h*.32,at(DARK,0.),at(DARK,.86),true)
	caps("TO",x_shift+72,y_shift+622,19,GOLD,2.)
	label("John Law Hume",x_shift+69,y_shift+687,65,IVORY,BOOK)
	label("Violin   ·   RMS Titanic",x_shift+76,y_shift+730,25,MIST,BOOK)
	rect(x+17,y+23,588,601,at(Color.BLACK,.36))
	rect(x,y,588,601,Color("efdfbd"))
	draw_texture_rect(GRAIN,Rect2(x,y,588,601),false,Color(.79,.643,.37,.101))
	outline(x+14,y+13,560,574,at(PEN,.24))
	gradient(x+1.,y+302.,586.,18.,at(PEN,.071),at(PEN,0),true)
	hairline(x+3,y+302,x+585,y+302,at(PEN,.092))
	var pos=y+62.
	for row in game.LETTER.split("\n"):
		if row=="":pos+=17.
		else:
			label(row,x+46,pos,32,PEN,INK)
			pos+=41.
	button("read","HEAR THE HYMN",x+239,y+632.,349.,57.,true)

func music():
	var t=game.cinema
	rect(0,0,w,72.,Color.BLACK)
	rect(0,h-72,w,72.,Color.BLACK)
	caps("THE LAST HYMN",66.,45.,16,IVORY,3.)
	label("Nearer, My God, to Thee",w*.5,h-27.,30,IVORY,BOOK,1)
	hairline(0.,h-72.,w*min(1.,t/61.),h-72.,GOLD,1.58)
	if t<10.:
		caps("BETHANY    /    LOWELL MASON",w-65,45,16,at(MIST,min(1.,10.-t)),2.6,2)
	if t>28. and t<41.5:
		var a=clamp(min(t-28.,41.5-t)*.79,0.,1.)
		label("Johnann Law Hume Costin was born",w*.5,h*.72,34,at(IVORY,a),BOOK,1,true)
		label("on 8 October 1912.",w*.5,h*.72+43.,34,at(IVORY,a),BOOK,1,true)
	if t>43.:
		var a=clamp(t-43.,0.,1.)*clamp(56.-t,0.,1.)
		label("For the eight musicians, and for everyone who waited for a letter.",w*.5,h*.77,30,at(IVORY,a),BOOK,1,true)
	button("return","Return to lab",w-236,h-58,184.,42.)
	if t>56.:rect(0,0,w,h,at(Color.BLACK,(t-56.)/4.9))

func home():
	rect(0,0,w,h,DARK)
	draw_texture_rect(GRAIN,Rect2(0,0,w,h),false,Color(.064,.094,.13,.205))
	var x=92.+x_shift
	var y=y_shift+84.
	info_brand(x,y,"VERS3DYNAMICS    /    RETURN SIGNAL")
	label("One more note.",x-3,y+142.,86,IVORY,BOOK)
	label("Your letter reached John before the hymn.",x,y+204.,31,IVORY,BOOK)
	var summary="Passage    /    %.1f seconds"%game.elapsed
	if game.deck.saved:summary+="       ·       One passenger freed from the falls"
	label(summary,x,y+252,21,MIST)
	var a=min(1.,max(0.,game.cinema-4.71))
	var start=x+4.
	var mid=y+350
	var notes=["G3","C4","E4","G4","C5","D5"]
	for i in range(6):
		var left=start+i*200.
		var hit=max(0.,1.-(game.time-game.tones[i])*1.42)
		var strength=(a if i==5 else .91)+hit*.34
		hits["ring"+str(i)]=Rect2(left-5.,mid-75.,193.,164.)
		var c=(GOLD if i==5 else MIST).lerp(BLUE,hit)
		for j in 47:
			var k=j/46.
			var pulse=abs(sin(j*(1.241+i*.06)+game.time*1.9)*sin(j*2.1))
			var dy=(5.+pulse*55.)*sin(PI*k)*strength
			hairline(left+j*4,mid-dy,left+j*4,mid+dy,at(c,.46+strength*.41),1.5)
		caps(str(i+1)+"    /    "+notes[i],left+89,mid+89.,18,at(c,strength),2.,1)
	if game.subtitle_time<=0. or not game.captions:
		var tip="Play the six notes     /     "+("LB and RB to change tone, Y to repeat" if game.joy else "Tap a waveform" if game.touch else "Press 1–6 or click a waveform")
		label(tip,x,y+512,24,at(GOLD,a))
		if game.reply_time>=0.:label("A reply from the deck",x+914.,y+512.,24,at(BLUE,1.-(game.time-game.reply_time)/4.))
	button("begin","PLAY AGAIN",x,y+578,309.,54.,true)
	button("log","Ship survey, history & controls",x+365,y+578,289.,54.)
	button("quit","Leave the game",x+722,y+578,208.,54.)
	if game.subtitle_time>0. and game.captions:label(game.dialogue,x,y+514,23,IVORY)

func lost():
	sheet(SHIP)
	rect(0,0,w,h,at(DARK,.72))
	var x=112.+x_shift
	var y=162.+y_shift
	info_brand(x,y,"LINK CLOSED    /    LETTER UNDELIVERED")
	label("The hymn has begun.",x-4,y+148,80,IVORY,BOOK)
	label("The first notes reached the lab before you reached John.",x,y+214.,30,IVORY,BOOK)
	label("The letter is still in your pocket.",x,y+258.,30,IVORY,BOOK)
	button("begin","REWIND THE CROSSING",x,y+339.,381.,56.,true)
	button("help","Retry without the clock",x,y+414.,381.,48.)
	button("title","Title screen",x,y+469.,381.,48.)
