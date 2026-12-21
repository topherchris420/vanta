shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, fog_disabled;
uniform sampler2D field : filter_linear_mipmap,repeat_enable;
uniform sampler2D mist : filter_linear_mipmap,repeat_enable;
uniform vec3 up=vec3(0,1,0);
uniform float study = 0.0;
uniform float flash=0.0;
varying vec3 dir;
void vertex(){dir=VERTEX;}
void fragment(){
	vec3 d=normalize(dir);
	float h=dot(normalize(up),d);
	vec2 sky=vec2(atan(d.z,d.x)/6.2831853+.5, .5-asin(clamp(d.y,-1.,1.))/3.141593);
	float f=texture(field,sky).r;
	vec3 col=mix(vec3(.004,.014,.034),vec3(.113,.182,.228),exp(-max(.0,h)*4.3));
	float haze=texture(mist,sky*vec2(3.,5.)+vec2(TIME*.00025,0.)).r;
	col+=vec3(.084,.093,.113)*haze*haze*exp(-abs(h)*5.);
	col+=vec3(.78,.866,1.)*(.22*f+.74*pow(f,2.48))*smoothstep(.015,.32,h);
	col+=vec3(.16,.206,.242)*flash*exp(-abs(h)*2.);
	col+=study*vec3(.065,.114,.16)*(.36+exp(-max(0.,h)*2.4));
	ALBEDO=col;
}
