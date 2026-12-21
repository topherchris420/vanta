shader_type spatial;
render_mode unshaded,cull_disabled,fog_disabled;
uniform sampler2D ripples : repeat_enable, filter_linear_mipmap_anisotropic;
uniform float grid = 1.0;
uniform vec3 up=vec3(0,1,0);
uniform float study = 0.0;
uniform float flash = 0.0;
varying vec3 p;
void vertex(){
	VERTEX.y+=.033*sin(VERTEX.x*1.57+VERTEX.z*.42+TIME*1.5)+.021*cos(VERTEX.z*1.57-TIME*1.97);
	p=(MODEL_MATRIX*vec4(VERTEX,1.)).xyz;
}
void fragment(){
	vec2 coord=p.xz;
	vec2 u=vec2(coord.x+.31*coord.y,coord.y-.26*coord.x);
	float t=TIME;
	float h=texture(ripples,u*.092+vec2(.018*t,.023*t)).r*.66+texture(ripples,u*.039-vec2(.017*t,.014*t)).r*.5;
	float fine=texture(ripples,coord*.28+vec2(.07*t,-.03*t)).r;
	vec3 V=normalize(CAMERA_POSITION_WORLD-p);
	float far=distance(p,CAMERA_POSITION_WORLD);
	float view=abs(V.y);
	float f=clamp((h-.45)*1.12+.1*fine,0.,1.);
	vec3 sea=mix(vec3(.005,.023,.043),vec3(.121,.237,.304),f*(.38+.62*exp(-view*4.)));
	float line=pow(max(.0,1.-abs(V.x+.76+f*.14)),7.);
	sea+=vec3(.156,.23,.31)*line*(smoothstep(.5,.7,f)+flash*.68);
	float shore=min(abs(p.x),abs(p.x-28.));
	float glints=pow(abs(sin(coord.y*.471+coord.x*.087+h*2.52)),2.);
	float lamps=(.04+.62*glints)*exp(-shore*.039)*smoothstep(.29,.72,f);
	// Ray to the plane of the nearest promenade. Break incandescent reflections
	// into streaks using surface normals at two different spatial frequencies.
	vec3 R=reflect(-V,normalize(up));
	float run=min(206.,shore/max(.017,abs(R.x)));
	float whorl=texture(ripples,u*.015+vec2(.004*t,-.008*t)).r;
	float along=-(p.z+R.z*run)+(whorl-.48)*1.71+(f-.43)*.56;
	float height=p.y+R.y*run+(h-.62)*run*.43;
	float span=smoothstep(-11.,6.,along)*(1.-smoothstep(148.,161.,along));
	float line1=exp(-abs(height+5.3)*.29)+(exp(-abs(height+1.8)*.4)+exp(-abs(height+8.7)*.37))*.64;
	float row=pow(abs(sin(along*1.862)),3.)*.66+.34;
	float rippled=smoothstep(.29,.74,.36*f+whorl*.64+fine*.174-.085);
	float windowlight=span*line1*row*rippled*exp(-run*.021)*smoothstep(.04,.32,abs(R.x));
	sea+=vec3(1.,.57,.241)*(lamps*.61+windowlight*1.347)*grid;
	float foam=(1.-smoothstep(.03,1.7,shore))*smoothstep(.38,.76,f+fine*.3);
	sea+=vec3(.317,.452,.516)*foam;
	sea+=study*vec3(.037,.114,.16)*(.64+.61*f);
	ALBEDO=mix(sea,vec3(.089,.16,.203),smoothstep(81.,443.,far));
}
