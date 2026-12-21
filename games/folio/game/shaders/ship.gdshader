shader_type spatial;
render_mode unshaded, cull_disabled, fog_disabled;
uniform sampler2D stitch : repeat_enable, filter_linear_mipmap;
uniform sampler2D timber : repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D metal : repeat_enable, filter_linear_mipmap;
uniform sampler2D aura : repeat_disable, filter_linear_mipmap;
uniform sampler2D cast_map : repeat_disable, filter_linear;
uniform float cast_strength=0.;
uniform float cast_start=0.;
uniform sampler2D fixtures : repeat_disable, filter_nearest;
uniform vec3 tint = vec3(1.);
uniform int kind = 0;
uniform float grid = 1.0;
uniform float study = 0.0;
uniform float flash = 0.0;
uniform float rescue = 0.0;
uniform float surge = 0.0;
uniform float scan = 0.;
uniform vec3 dye = vec3(1.);
varying vec3 pos;
varying vec3 orientation;

void vertex() {
	pos = (MODEL_MATRIX*vec4(VERTEX,1.)).xyz;
	// The unloaded falls sway from fixed points on the ends of the davits.
	if (pos.x < -1.14 && pos.x > -1.58 && pos.y > 1.17 && pos.y < 3.56
			&& pos.z < -1. && pos.z > -148.) {
		float phase=floor(-pos.z+.5)*2.46+TIME*2.68;
		float length_down=(3.56-pos.y)*(1.-study);
		vec2 sway=vec2(.037*sin(phase)+.013*sin(TIME*1.84),.043*cos(phase*1.06))*length_down;
		pos.xz+=sway;
		VERTEX.xz+=sway;
	}
	orientation = normalize(MODEL_NORMAL_MATRIX*NORMAL);
}
void fragment() {
	vec3 N = normalize(orientation);
	vec3 V = CAMERA_POSITION_WORLD-pos;
	float distance_to_eye = length(V);
	V /= max(.001,distance_to_eye);
	if(dot(N,V)<0.0) N = -N;
	vec3 axis=abs(N);
	vec2 uv = (axis.y>.54)?pos.xz:((axis.x>axis.z)?pos.zy:pos.xy);
	vec3 variation=texture(metal,uv*.51).rgb;
	float sp = 0.12;
	vec3 base=tint;
	float skin=0.;
	float wool=0.;
	if(kind==7) {
		base=pow(max(COLOR.rgb,vec3(.0001)),vec3(.455));
		skin=step(.323,UV.y)*(1.-step(.58,UV.y));
		float hair=step(.58,UV.y)*(1.-step(.794,UV.y));
		wool=1.-step(.323,UV.y);
		float wood=1.-skin-hair-wool;
		float coat=(1.-smoothstep(.39,.75,dot(base,vec3(.38,.53,.09))))*wool;
		coat*=1.-.74*step(.196,base.r-base.b);
		base*=mix(vec3(1.),dye,coat);
		vec3 pattern=texture(stitch,vec2(UV.x*6.71,UV.y*33.7)).rgb;
		vec3 detail=texture(stitch,vec2(UV.x*2.04,UV.y*4.81)).rgb;
		vec3 strand=texture(stitch,vec2(UV.x*1.91+sin(UV.y*26.)*.12,UV.y*5.57)).rgb;
		base*=1.+wool*((pattern.r-.495)*.48+(detail.r-.5)*.31)
			+hair*(strand.b-.46)*.97+skin*(detail.g-.526)*.356+wood*(detail.b-.45)*.226;
		float lip=smoothstep(.072,.35,base.r-base.b);
		base*=vec3(1.,1.-skin*lip*.04,1.-skin*lip*.067);
		sp=.028+wool*.026+skin*.071+hair*.082+wood*.164;
	} else if(kind==1) {
		base*=texture(timber,vec2(pos.x*.427,pos.z*.212)).rrr*1.17;
		base*=.93+variation.r*.135;
		float seam = abs(fract(pos.x*6.83)-.5);
		base*=1.-.34*(1.-smoothstep(.01,.026,seam))*(1.-smoothstep(3.,8.,distance_to_eye));
		sp=.18+smoothstep(.34,.81,variation.r)*.50;
	} else if(kind==2) {
		base*=.61+.71*texture(timber,uv*vec2(.94,.65)).r;
		sp=.24;
	} else if(kind==3) {
		base*=.86+variation.b*.26;
		sp=.71;
	} else {
		base*=.74+.27*variation.r+.13*variation.b+.086*variation.g;
	}
	float s=-pos.z;
	vec3 occlusion=texture(aura,vec2(pos.x/28.0,s/152.)).rgb;
	float ao= mix(occlusion.g,1.,smoothstep(.02,1.02,pos.y));
	if (pos.y<-.1 || pos.x<0. || pos.x>28.)ao=1.;
	if(kind==7)ao=.77+smoothstep(.0,.64,pos.y)*.23;
	float fres=pow(1.-max(0.,dot(V,N)),3.);
	float rim=smoothstep(-.75,1.,dot(N,normalize(vec3(-.95,.72,-.36))));
	vec3 light=vec3(.053,.09,.158)+vec3(.156,.24,.342)*rim+vec3(.021,.065,.123)*N.y;
	vec3 hilite=vec3(.48,.74,.95)*fres*.106;
	float fixed_s=clamp(s,0.,159.98);
	float quantized=(floor(fixed_s*6.4)+.5)/6.4;
	float oc=kind==1?occlusion.r:1.;
	if(kind==1 && cast_strength>0. && pos.y>-.05 && pos.y<.08) {
		vec2 coordinates=vec2(pos.x/12.,(s-cast_start)/36.);
		vec2 step_size=vec2(.0029,.00103);
		float shade=texture(cast_map,coordinates).r*.3;
		shade+=(texture(cast_map,coordinates+step_size).r+texture(cast_map,coordinates-step_size).r)*.175;
		step_size.y=-step_size.y;
		shade+=(texture(cast_map,coordinates+step_size).r+texture(cast_map,coordinates-step_size).r)*.175;
		shade*=1.-smoothstep(10.,12.,pos.x);
		oc*=1.-.94*shade;
		ao*=1.-.24*shade;
	}
	float falloff=1.-smoothstep(12.,58.,distance_to_eye);
	float voltage=grid*(1.-surge*smoothstep(66.,75.,s)*(1.-smoothstep(93.,100.,s)));
	vec3 fire=vec3(.97,.545,.226)*voltage;
	for(int j=0;j<3;j++){
		vec3 fixture=texture(fixtures,vec2(fixed_s/160.,(float(j)+.5)*.25)).rgb;
		float x=fixture.x*14.;
		if (pos.x>14.)x=28.-x;
		vec3 L=vec3(x,fixture.z*4.,-quantized-(fixture.y-.5)*48.)-pos;
		float d2=dot(L,L);
		L=normalize(L);
		float lum=clamp(4.65/(1.34+d2),.0,1.63);
		float lambert=max(.0,dot(N,L));
		float wrap=max(.0,(dot(N,L)+.38)/1.38);
		vec3 body_diffuse=fire*(.161+1.02*lambert);
		if(kind==7) {
			body_diffuse+=vec3(.628,.193,.047)*max(0.,wrap-lambert)*skin;
			body_diffuse+=fire*fres*wool*.175;
		}
		light+=body_diffuse*lum*(.19+.81*oc);
		float spec=pow(max(0.,dot(normalize(V+L),N)),kind==3?39.:24.);
		hilite+=vec3(1.,.735,.436)*voltage*oc*min(1.,lum*1.31)*spec*sp*(1.53+.7*fres);
	}
	light+=vec3(.246,.15,.081)*max(0.,(1.-abs(s-106.7)/7.)) * grid;
	light+=vec3(.28,.38,.48)*flash;
	light+=vec3(.83,.42,.1)*rescue;
	light+=vec3(.064,.106,.141)*smoothstep(4.,12.,pos.y);
	if(scan>.001) {
		float front=1.-smoothstep(.0,1.75,abs(distance_to_eye-scan));
		light+=vec3(.096,.407,.676)*front*(.6+fres);
	}
	light*=1.-.32*(grid-voltage);
	if(kind==7) {
		light+=vec3(.165,.236,.301)*fres*(.89+.67*wool);
		light+=vec3(.042,.036,.026)*skin*(1.+.34*max(N.y,0.));
		light+=vec3(.27,.187,.116)*max(0.,1.-distance_to_eye*.2);
	}
	light+=study*vec3(.782,.729,.69)*(.38+.62*max(.0,dot(N,normalize(vec3(-.73,.81,.58)))));
	vec3 rgb = base*light*clamp(.11+.89*ao,0.,1.)+hilite*ao;
	if(kind==4) {
		float pleat=uv.x*28.+.6*variation.b;
		float stripe=.5+.5*cos(pleat);
		float glow=.42+.44*sin(uv.x*2.31+5.392);
		float shade=1.-.125*(1.-smoothstep(.0,.46,abs(fract((uv.y+.36)*.794)-.5)));
		float factors=(.49+.223*stripe+.165*variation.r+.172*glow)*shade;
		factors+=.042*cos(pleat*2.2+.06*uv.y)*falloff;
		rgb=tint*factors*(.09+.93*voltage)+hilite;
	} else if(kind==5) {
		rgb=mix(vec3(.11,.07,.04),vec3(1.45,1.22,.88),voltage);
	} else if(kind==6) {
		vec3 reflected=reflect(-V,N);
		float horizon=smoothstep(-.049,.022,reflected.y);
		float room=(.47+.51*cos(uv.x*6.72+.8*reflected.x))*(.104+.17*variation.b);
		rgb=mix(vec3(.032,.084,.111),vec3(.094,.154,.221),horizon)
			+hilite*1.76+vec3(.014,.02,.022)*variation.g+vec3(.22,.134,.074)*room*grid;
	} else if(kind==8) {
		rgb=tint*(.24+study*.73+.026*variation.g)+hilite*.57;
	}
	rgb=rgb/(vec3(1.)+max(rgb-vec3(.73),vec3(0.))*.71);
	float fog=1.-exp(-distance_to_eye*(.0044+.00065*smoothstep(3.,20.,pos.y)));
	fog*=1.-study*.47;
	vec3 fog_color=mix(vec3(.06,.117,.169),vec3(.122,.171,.205),.32+.26*flash);
	if(kind==4 || kind==5)fog*=.24;
	if (kind==4)rgb+=(1.-falloff)*vec3(.489,.242,.121)*voltage;
	if (pos.y<-.18 && kind!=4 && kind!=5 && kind!=8) {
		float course=abs(fract(pos.y*.96)-.5);
		float join=abs(fract(.19*pos.z+.49*floor(pos.y*.96+.5))-.5);
		float seam=min(course,join*4.);
		rgb*=1.-(1.-smoothstep(.005,.022,seam))*.24*falloff;
		float xcourse=axis.x>.5?pos.z:pos.x;
		vec2 nail=vec2(fract(xcourse*8.83)-.5,(course-.049)*8.83);
		float bead=(1.-smoothstep(.059,.182,length(nail)))*(1.-smoothstep(5.,16.,distance_to_eye));
		rgb+=vec3(.043,.049,.059)*bead*(.37+7.1*nail.y);
		rgb*=1.-.059*exp(-course*30.)*falloff;
	}
	if(kind==7)rgb+=vec3(.031,.019,.01)*smoothstep(102.,104.,s)*(1.-smoothstep(107.,111.,s));
	ALBEDO=mix(rgb,fog_color,fog);
}
