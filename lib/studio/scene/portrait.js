// vCut is measured in metres in the unposed rig. Atlas coordinates
// separate the pattern pieces, so the weave moves with each sleeve.
const finishes = {
  chrisw_body: `
    float sleeve = (1.-step(.5,vMapUv.x))*step(.41,vMapUv.y)*(1.-step(.65,vMapUv.y));
    float jacket = 1.-step(.405,vMapUv.y);
    float wool = max(jacket,sleeve);
    vec2 cut = mix(vec2(vMapUv.x*1.08,vCut.y),vec2(vMapUv.x*.35,vCut.x),sleeve);
    // Fade out subpixel threads to avoid shimmer in motion.
    vec2 grid = cut / vec2(.039,.049);
    vec2 footprint = max(fwidth(grid),vec2(.001));
    vec2 d = abs(fract(grid+.5)-.5);
    vec2 checkLine = (1.-smoothstep(vec2(.01),vec2(.028)+footprint,d))
                     * min(vec2(1.),.048/footprint);
    float thread = max(checkLine.x,checkLine.y);
    float twill = sin(1400.*cut.y+6.28*abs(fract(cut.x*135.)-.5))
                * (1.-smoothstep(.0009,.003,fwidth(cut.y)));
    vec3 dye = diffuseColor.rgb * vec3(.51,.78,1.09);
    dye += vec3(.045,.042,.034)*thread + vec3(.003)*twill;
    float seam = min(vMapUv.x,1.-vMapUv.x);
    float trim = (1.-smoothstep(.002,.004+fwidth(seam),abs(seam-.015)))
               * min(1.,.006/max(.0001,fwidth(seam))) * jacket;
    dye += vec3(.11,.079,.038)*trim;
    diffuseColor.rgb = mix(diffuseColor.rgb,max(dye,vec3(.001)),wool);
    totalEmissiveRadiance *= mix(vec3(1.),vec3(.42,.74,.98),wool);
    // Turned collar and cotton shirt under the lapels.
    if (vMapUv.x > .5 && vMapUv.y > .41 && vMapUv.y < .48) {
      diffuseColor.rgb *= vec3(.39,.53,.72);
      totalEmissiveRadiance *= .52;
    }
    if (vMapUv.x < .37 && vMapUv.y > .66) {
      float border = max(smoothstep(.042,.103,abs(vCut.x)),smoothstep(1.43,1.54,vCut.y));
      vec3 cotton = vec3(.95,.72,.65) * (1.-.61*border);
      diffuseColor.rgb *= cotton;
      totalEmissiveRadiance *= cotton;
    }
    diffuseColor.rgb *= 1.-.31*smoothstep(1.51,1.56,vCut.y);
  `,
  chrisw_head: `
    float curls = step(.78,vMapUv.y) * (1.-step(.625,vMapUv.x));
    if (vMapUv.x > .625 && vMapUv.y > .69 && vMapUv.y < .81) {
      float chin = smoothstep(1.53,1.59,vCut.y);
      diffuseColor.rgb *= vec3(.77,.65,.57) * (1.-.48*chin);
      totalEmissiveRadiance *= .45;
    }
    roughnessFactor = mix(.58,.93,curls);
    diffuseColor.rgb *= mix(vec3(1.08,.985,.92),vec3(.49,.53,.58),curls);
    float shade = smoothstep(1.716,1.773,vCut.y) * (1.-curls);
    diffuseColor.rgb *= 1.-.36*shade;
    totalEmissiveRadiance *= 1.-.32*shade;
  `,
  chrisw_acc: `
    // The embroidered emblem, chain, buttons and rims share one batch.
    if (vCut.x > .075 && vCut.y > 1.37 && vCut.y < 1.44) {
      roughnessFactor = .76;
      metalnessFactor = .03;
    } else if (vCut.y < 1.56) {
      diffuseColor.rgb = vec3(.81,.47,.16);
      metalnessFactor = .82;
    } else if (vCut.y > 1.62) {
      diffuseColor.rgb *= vec3(.57,.44,.32);
    }
  `,
  chrisw_lens: `
    // Keep the pane reflections near the outer edges of the lenses.
    vec2 lens = vMapUv - .5;
    vec3 ray = reflect(-normalize(vViewPosition),normal);
    float u = lens.x + .38*lens.y + .48*ray.x;
    float pane = 1.-smoothstep(.045,.104,abs(u+.31));
    pane += .5*(1.-smoothstep(.01,.023,abs(u+.19)));
    totalEmissiveRadiance += mix(vec3(.51,.64,.68),vec3(.12,.28,.51),uNight)*pane*.5;
    diffuseColor.a = .061 + .073*pane + .15*dot(lens,lens);
  `,
};

export function shadePortrait(shader, name) {
  if (!finishes[name]) return;
  const binding = "varying vec3 vCut;\n";
  shader.vertexShader = binding + shader.vertexShader.replace(
    "#include <begin_vertex>", "#include <begin_vertex>\n vCut = position;"
  );
  shader.fragmentShader = binding + shader.fragmentShader.replace(
    "#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + finishes[name]
  );
}
