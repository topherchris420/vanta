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
    // Directional wool nap and compression at the turned edge.
    float warp = 6.283*fract(cut.x*156.);
    float nap = sin(warp+1.2*sin(cut.y*270.)) * (1.-smoothstep(.0015,.006,fwidth(cut.x)));
    float tension = vCut.y + .57*abs(vCut.x) + .024*sin(28.*vCut.x);
    float crease = sin(98.*tension) * smoothstep(.04,.15,abs(vCut.x))
       * (1.-smoothstep(.14,.37,abs(vCut.y-1.25)));
    normal = normalize(normal + wool*(.032*nap + .077*crease)*vec3(.46,.87,.16));
    roughnessFactor = clamp(roughnessFactor+.065*nap*wool,.24,.98);
    vec3 dye = diffuseColor.rgb * vec3(.48,.72,.96);
    // Preserve the wool around the small breast pocket welt.
    float welt = (1.-smoothstep(.017,.026,abs(vMapUv.y-.096))) * (1.-step(.15,vMapUv.x));
    dye = mix(dye,vec3(.024,.035,.054)*contactTint,welt);
    dye += vec3(.021,.019,.016)*thread + vec3(.003)*twill;
    float seam = min(vMapUv.x,1.-vMapUv.x);
    float trim = (1.-smoothstep(.002,.004+fwidth(seam),abs(seam-.015)))
               * min(1.,.006/max(.0001,fwidth(seam))) * jacket;
    dye += vec3(.075,.051,.029)*trim;
    diffuseColor.rgb = mix(diffuseColor.rgb,max(dye,vec3(.001)),wool);
    totalEmissiveRadiance *= mix(vec3(1.),vec3(.42,.74,.98),wool);
    // Turned collar and cotton shirt under the lapels.
    if (vMapUv.x > .5 && vMapUv.y > .41 && vMapUv.y < .48) {
      diffuseColor.rgb *= vec3(.39,.53,.72);
      totalEmissiveRadiance *= .52;
    }
    if (vMapUv.x < .37 && vMapUv.y > .66) {
      float border = max(smoothstep(.042,.103,abs(vCut.x)),smoothstep(1.43,1.54,vCut.y));
      float folds = .09*sin(65.*vCut.y+15.*vCut.x)*smoothstep(.02,.12,abs(vCut.x));
      float rib = .063*sin(1190.*vCut.x)*(1.-smoothstep(.001,.004,fwidth(vCut.x)));
      vec3 cotton = vec3(.79,.52,.465) * (1.-.54*border+folds+rib);
      diffuseColor.rgb *= cotton;
      totalEmissiveRadiance *= cotton;
    }
    diffuseColor.rgb *= 1.-.28*smoothstep(1.50,1.56,vCut.y);
    totalEmissiveRadiance *= contactTint;
  `,
  chrisw_head: `
    float curls = step(.78,vMapUv.y) * (1.-step(.625,vMapUv.x));
    // The original portrait and the hands share one atlas. Use the
    // material's actual UVs to keep the eyelids off the fingers.
    vec2 eye = vec2(vMapUv.x - (vMapUv.x < .5 ? .414 : .586), vMapUv.y-.342);
    float span = max(0., 1.-pow(min(1.,abs(eye.x)/.049),2.));
    float aperture = sqrt(span);
    float upper = -.014*aperture;
    float lower = .012*aperture;
    float lid = mix(upper,lower,uEyes.z);
    float aa = clamp(fwidth(vMapUv.y),.001,.005);
    float socket = (1.-smoothstep(.044,.053,abs(eye.x))) *
                   (1.-smoothstep(.013,.021,abs(eye.y)));
    float iris = (1.-smoothstep(.015,.034,abs(eye.x))) * socket;
    vec3 glance = texture2D(map, vMapUv-uEyes.xy*iris).rgb;
    vec3 flesh = texture2D(map, vec2(vMapUv.x,.318+.1*eye.y)).rgb;
    float cover = smoothstep(.0,.32,uEyes.z) * socket * (1.-smoothstep(lid-aa,lid+aa,eye.y));
    float lash = (1.-smoothstep(.0005,.0016+aa,abs(eye.y-lid))) * aperture;
    diffuseColor.rgb = mix(diffuseColor.rgb,glance*contactTint,iris);
    diffuseColor.rgb = mix(diffuseColor.rgb, flesh*contactTint, cover) * (1.-.55*lash);
    // Paired highlights of the large softbox reflected by the cornea.
    vec2 shine = (eye-uEyes.xy-vec2(.005,-.003)) * vec2(1.,1.34);
    float catchLight = (1.-smoothstep(.001,.003+aa,length(shine))) * (1.-uEyes.z);
    float oil = 1.-smoothstep(.02,.082,abs(vMapUv.x-.5));
    float face = 1.-smoothstep(.19,.28,length((vMapUv-vec2(.5,.396))*vec2(1.,.77)));
    // Fine roughness variation on the skin, filtered beyond portrait range.
    vec2 cell = vMapUv * 370.;
    vec3 seed = fract(cell.xyx * vec3(.1031,.103,.0973));
    seed += dot(seed, seed.yzx + 33.33);
    float pore = (fract((seed.x+seed.y)*seed.z)-.5) * face *
                 (1.-smoothstep(.68,2.4,length(fwidth(cell))));
    diffuseColor.rgb *= 1.+.175*pore;
    // Small glints break up the broad specular band on each coil.
    float fibre = sin(715.*vMapUv.x+28.*sin(95.*vMapUv.y));
    diffuseColor.rgb *= 1. + .34*curls*fibre;
    diffuseColor.rgb *= 1. - .30*socket;
    if (vMapUv.x > .625 && vMapUv.y > .69 && vMapUv.y < .81) {
      float chin = smoothstep(1.53,1.59,vCut.y);
      // Carry the forehead's fine colour variation down the neck. Leave
      // the soft under-chin occlusion in the vertex colour.
      vec2 neckUv = vec2(.5+vCut.x*1.8, .197+1.07*(vCut.y-1.555));
      vec3 skin = texture2D(map, neckUv).rgb * contactTint;
      diffuseColor.rgb = mix(diffuseColor.rgb,skin,.58) * (1.-.20*chin);
    }
    roughnessFactor = mix(.64-.12*oil*face-.07*socket+.17*pore,.89+.09*fibre,curls);
    // A low, warm diffuse return preserves tone when the window is behind
    // the sitter. Keep the occlusion baked around the collar and curls.
    totalEmissiveRadiance = diffuseColor.rgb * vec3(.385,.30,.27) * (1.-.58*uNight)
                          + catchLight*vec3(.195,.174,.145);
    diffuseColor.rgb *= mix(vec3(1.065,.934,.83),vec3(.38,.41,.46),curls);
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
    totalEmissiveRadiance += mix(vec3(.51,.64,.68),vec3(.12,.28,.51),uNight)*pane*.36;
    float fresnel = pow(1.-max(0.,dot(normalize(vViewPosition),normal)),4.);
    diffuseColor.a = .032 + .051*pane + .071*dot(lens,lens) + .2*fresnel;
  `,
};

export function shadePortrait(shader, name, eyes) {
  if (!finishes[name]) return;
  const binding = "varying vec3 vCut;\n";
  shader.vertexShader = binding + shader.vertexShader.replace(
    "#include <begin_vertex>", "#include <begin_vertex>\n vCut = position;"
  );
  if (eyes) shader.uniforms.uEyes = { value: eyes };
  const contact = `
    #if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
      vec3 contactTint = vColor.rgb;
    #else
      vec3 contactTint = vec3(1.);
    #endif
  `;
  shader.fragmentShader = binding + (eyes ? "uniform vec3 uEyes;\n" : "") + shader.fragmentShader.replace(
    "#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + contact + finishes[name]
  );
}
