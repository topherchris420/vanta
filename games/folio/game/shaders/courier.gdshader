shader_type spatial;
render_mode unshaded,cull_disabled,fog_disabled;
uniform sampler2D speckle : repeat_enable,filter_linear_mipmap;
uniform float lamp = 1.0;
uniform float echo = 0.;
varying vec3 mm;
varying vec3 facing;
varying vec3 eye;
void vertex(){
	mm=VERTEX*1000.;
	vec3 v=(MODELVIEW_MATRIX*vec4(VERTEX,1.)).xyz;
	facing=normalize(MODELVIEW_NORMAL_MATRIX*NORMAL);
	eye=-v;
	POSITION=PROJECTION_MATRIX*vec4(v*.39,1.);
}
void fragment(){
	vec3 V=normalize(eye);
	vec3 N=normalize(facing);
	if(dot(V,N)<0.)N=-N;
	vec3 L=normalize(vec3(1.25,1.76,.84));
	vec2 st=(mm.xy+vec2(-.62,.19)*mm.z);
	vec3 fibers=texture(speckle,st*.042).rgb-.5;
	vec3 grain=texture(speckle,st*.0114).rgb-.5;
	vec3 c=pow(max(COLOR.rgb,vec3(.00001)),vec3(.455));
	float r=UV.x;
	float gloss=.13;
	if(r<.21){
		float w=distance(mm.xy,vec2(0.,-4.));
		float u=distance(mm.xy,(vec2(51.,-7.)+vec2(56.,-32.)*clamp(dot(mm.xy-vec2(51.,-7.),normalize(vec2(56.,-32.)))/65.,0.,1.)));
		c*=.82+fibers.g*.48+grain.r*.31;
		c*=.69+.31*smoothstep(14.,21.,w);
		c*=.58+.42*smoothstep(10.,21.,u);
		c+=echo*vec3(.04,.109,.145);
	}else if(r<.41){
		c*=.86+fibers.g*.74+grain.r*.34;
		N=normalize(N+vec3(fibers.gb,.03)*.21);
		gloss=.36+fibers.r*.23;
	}else if(r<.61){
		gloss=.92;
		c*=1.07+.38*grain.r;
	}else if(r<.81){
		c*=.98+.3*grain.g;
		gloss=.63;
		N=normalize(N+vec3(grain.gb,.02)*.24);
	}else{
		c*=.928+fibers.r*.27;
	}
	float edge=pow(max(0.,1.-abs(dot(N,V))),2.75);
	vec3 light=vec3(.27,.42,.55)+vec3(.23,.28,.3)*max(0.,dot(N,normalize(vec3(-.65,.41,.45))));
	light+=vec3(1.,.669,.375)*(.16+.98*max(.0,dot(L,N)))*lamp;
	c*=light;
	c+=vec3(.28,.433,.65)*edge*gloss*.74;
	c+=vec3(1.,.795,.52)*gloss*lamp*pow(max(.0,dot(N,normalize(L+V))),32.);
	ALBEDO=c;
}
