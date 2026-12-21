shader_type spatial;
render_mode unshaded,blend_mix,cull_disabled,depth_draw_never;
uniform sampler2D sprite : filter_linear;
void fragment(){ALBEDO=vec3(.011,.013,.02);ALPHA=texture(sprite,UV).r*.8;}
