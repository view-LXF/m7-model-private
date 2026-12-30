// Generic photographic lighting. Coordinates below are for reflection cards and lights only.
// The render rig never traverses, edits or exports model meshes, textures or materials.
const StudioPhoto = (() => {
  const classic = {
    exposure: 1.045, environment: .665, hemi: .245,
    directions: [
      [-5.2, 7.5, 7, 2.62, 16774633], [6.7, 2.8, -5.5, 2.95, 14413055],
      [5.1, -1.1, 7.8, .53, 14872063], [-4.2, 4.4, -8.35, 1.18, 16775149]
    ]
  };
  // Let the large emitter define the diffuse shapes; keep the rim and bounce subordinate.
  const photo = {
    exposure: 1.10, environment: .88, hemi: .45,
    directions: [
      [-4.3, 6.7, 6.8, 1.72, 0xfff2df], [4.9, 3.6, -5.8, 1.08, 0xe0ecff],
      [4.2, 1.1, 7.3, .42, 0xf6f6f3], [-3.1, 4.4, -7.2, .19, 0xfff5e6]
    ]
  };
  function cards(bg, panel) {
    bg.setRGB(.195, .20, .209);
    // A broad silk key, a slim rim, warm bounce and two dark flags shape reflections.
    panel(-4.6, 5.3, 4.4, 8.8, 5.6, 4.7, 0xfff5e8);
    panel(4.3, 3.2, -4.9, 1.65, 6.4, 5.4, 0xe4eeff);
    panel(.4, 5.6, -1.2, 6.5, 2.6, 1.65, 0xfcfbf6);
    panel(4.6, .8, 4.7, 4.6, 5.2, 1.08, 0xf2f5f5);
    panel(-.9, -4.2, 2.7, 7.1, 3.9, .66, 0xf6e8d9);
    panel(3.9, -.5, -4.5, 2.4, 4.4, .08, 0x989a9c);
    panel(-5.4, .4, -.9, 1.7, 5.1, .07, 0x949595);
  }
  const backgrounds = {
    dark: [[0,'#666767'], [.46,'#44484a'], [1,'#20262a']],
    light: [[0,'#f4f1ea'], [.52,'#e4e1db'], [1,'#c6c7c5']]
  };
  const css = stops => 'radial-gradient(circle farthest-corner at 38% 32%, '+
    stops.map(([p,c]) => c+' '+Math.round(p*100)+'%').join(', ')+')';
  function backdrop(ctx, width, height, day) {
    const gradient = ctx.createRadialGradient(.38*width,.32*height,0,.38*width,.32*height,
      Math.hypot(.62*width,.68*height));
    for(const [p,c] of backgrounds[day?'light':'dark']) gradient.addColorStop(p,c);
    return gradient;
  }
  function apply(key, scene, renderer, group, hemisphere, neutral, filmic) {
    const profile = key==='photo' ? photo : classic;
    scene.environmentIntensity = profile.environment;
    renderer.toneMapping = key==='photo' ? neutral : filmic;
    hemisphere.intensity = profile.hemi;
    const lamps = group.children.filter(lamp => lamp.isDirectionalLight);
    profile.directions.forEach(([x,y,z,intensity,color], i) => {
      lamps[i].position.set(x,y,z);
      lamps[i].color.setHex(color);
      lamps[i].intensity = intensity;
    });
    const stage = document.getElementById('stage');
    stage.dataset.studioLook = key;
    stage.style.setProperty('--studio-dark', css(backgrounds.dark));
    stage.style.setProperty('--studio-light', css(backgrounds.light));
  }
  return {cards, backdrop, apply, exposure: key => key==='photo' ? photo.exposure : classic.exposure};
})();