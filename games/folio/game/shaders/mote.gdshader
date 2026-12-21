shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, fog_disabled;
uniform sampler2D sprite : filter_linear_mipmap;
uniform vec4 tone=vec4(1.,.62,.3,.81);
uniform float scale_fac=1.;
uniform float surge=0.;
varying float a;
void vertex(){
	float dist=length(CAMERA_POSITION_WORLD-MODEL_MATRIX[3].xyz);
	vec2 size=vec2(length(MODEL_MATRIX[0].xyz),length(MODEL_MATRIX[1].xyz));
	VERTEX.xy *= size*scale_fac*clamp(1.+dist*.014,1.,2.3);
	float s=-MODEL_MATRIX[3].z;
	a = min(1., 27./(dist+.15)) * smoothstep(.08,.88,dist);
	a *= 1.-surge*smoothstep(65.,74.,s)*(1.-smoothstep(94.,100.,s));
	POSITION = PROJECTION_MATRIX*(VIEW_MATRIX*MODEL_MATRIX[3]+vec4(VERTEX.xyz,0.));
}
void fragment(){
	ALBEDO=tone.rgb;
	ALPHA=texture(sprite,UV).r*tone.a*a;
}
