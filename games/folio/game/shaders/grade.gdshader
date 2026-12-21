shader_type canvas_item;
render_mode unshaded;
uniform sampler2D view : hint_screen_texture,repeat_disable,filter_linear;
uniform float strain=0.;
uniform float warp=0.;
uniform float flare=0.;
uniform float clock=0.;
uniform float intensity=1.;
uniform float wet=0.;
uniform sampler2D veil:repeat_enable,filter_linear;
uniform float cinema=1.;
float hash(vec2 p) {
	p=fract(p*vec2(123.34,456.21));
	p+=dot(p,p+45.32);
	return fract(p.x*p.y);
}
void fragment(){
	vec2 u=SCREEN_UV;
	vec2 q=(u-.5);
	float edge=dot(q,q);
	vec2 offset=q*edge*(.0035+.08*warp);
	vec2 lens=u;
	float sheen=0.;
	float diffused=0.;
	if(wet>.004) {
		// A short wash of steam. Beads leave the sightline open at centre.
		vec2 grid=u*vec2(21.4,12.);
		vec2 cell=floor(grid);
		float seed=hash(cell+.4);
		vec2 p=fract(grid)-vec2(.17+.62*hash(cell),.21+.57*seed);
		float v=hash(cell+1.2);
		p.y-=.041*clock*v*v;
		p.y=mod(p.y+.5,1.)-.5;
		float r=.107*(.35+v);
		p.y*=.84;
		float d=length(p);
		float mask=smoothstep(.397,.903,seed)*smoothstep(.011,.141,edge)*wet;
		float drop=(1.-smoothstep(.26*r,r,d))*mask;
		vec2 wind=texture(veil,u*.713+vec2(.018,-.094)*clock).rg-.5;
		diffused=wet*smoothstep(-.085,.327,wind.x)*(.225+edge);
		lens+=p*.19*drop+wind*.024*diffused;
		sheen=drop*smoothstep(.05,.83,d/r)*clamp(.53+p.y/r*.94,.0,1.);
	}
	vec3 c=texture(view,lens).rgb;
	c.r=texture(view,lens-offset).r;
	c.b=texture(view,lens+offset).b;
	if(cinema>.1){
		vec2 d=vec2(.002,.0032);
		vec3 a=texture(view,lens+d).rgb+texture(view,lens-d).rgb;
		d.y=-d.y;
		a+=texture(view,lens+d).rgb+texture(view,lens-d).rgb;
		c+=vec3(.22,.164,.109)*max(vec3(.0),a*.25-vec3(.723));
	}
	c+=vec3(.184,.241,.29)*sheen+vec3(.19,.242,.296)*diffused;
	float gray=dot(c,vec3(.27,.65,.08));
	c=mix(vec3(gray),c,1.05);
	c=(c-.24)*1.079+.24+vec3(.004,.014,.027)*(1.-gray);
	c+=vec3(.038,.017,.0)*smoothstep(.41,.94,gray);
	c*=1.-.89*edge*intensity;
	c+=vec3(.41,.141,.073)*edge*strain;
	c+=(hash(u*vec2(418.,304.)+fract(clock*21.))-.5)*.025;
	c+=vec3(.49,.771,.886)*warp*(.19+edge)+vec3(.6,.38,.21)*flare;
	COLOR=vec4(c,1.);
}
