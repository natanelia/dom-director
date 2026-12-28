// The horizontal axis follows the solar track in projection.mjs. Tighten the
// orthographic crop as the light descends to retain detail on the waterfront.
const lightSpace = `
uniform vec2 uLight;
const vec2 solar = normalize(vec2(.91,.416));
vec3 fromLight(vec3 p) {
  p -= vec3(155.,90.,-60.);
  float along = dot(p.xz,solar);
  float across = dot(p.xz,vec2(solar.y,-solar.x));
  float height = uLight.y*along-uLight.x*p.y;
  float depth = -uLight.x*along-uLight.y*p.y;
  return vec3(across/1000.,height/(1000.*uLight.y+95.),depth/2600.);
}
`;

export const reliefVertex = `#version 300 es
layout(location=0) in vec3 position;
uniform float uQuayScale;
out float elevation;
void main() {
  elevation = position.y;
  gl_Position = vec4(position.xz*(2.*uQuayScale),0.,1.);
}`;

export const reliefFragment = `#version 300 es
precision highp float;
in float elevation;
out vec2 field;
void main() {
  field = vec2(max(0.,elevation)/300., 1.-smoothstep(3.5,5.,elevation));
}`;

// Four rotated bilinear PCF taps soften the sun's edge. Limit the filter
// on verticals to avoid pulling shadow from behind thin railings.
const shadowTest = `
uniform highp sampler2DShadow uShadow;
float occlusion(vec3 position, float width) {
  float radius = max(abs(position.x),abs(position.y));
  if (radius >= 1. || uNight >= 1.) return 0.;
  float fade = 1.-smoothstep(.85,1.,radius);
  vec3 uv = position*.5+.5;
  vec2 d = vec2(.82,.37)*width / vec2(textureSize(uShadow,0));
  vec3 a = vec3(d,0.), b = vec3(-d.y,d.x,0.);
  float sun = textureLod(uShadow,uv+a,0.) + textureLod(uShadow,uv-a,0.)
            + textureLod(uShadow,uv+b,0.) + textureLod(uShadow,uv-b,0.);
  return fade*(1.-.25*sun);
}
`;

// All lighting is evaluated from game time. The scene has no browser-time animations.
const frame = `
uniform vec3 uEye, uRight, uUp, uForward;
uniform vec3 uSun, uHorizon, uZenith;
uniform float uAspect, uLens, uNight, uDusk, uTime;
uniform sampler2D uQuay, uSurfaceMap, uRelief;
uniform float uQuayScale;
vec2 quayUV(vec2 p) { return p*uQuayScale+.5; }
float shallow(vec2 p) {
  vec2 uv = quayUV(p);
  if (max(abs(uv.x-.5),abs(uv.y-.5)) > .49) return 0.;
  return smoothstep(.015,.57,textureLod(uRelief,uv,3.2).g);
}
float caustics(vec2 p, float lod) {
  vec2 drift = vec2(.037,-.023)*uTime;
  vec4 a = textureLod(uSurfaceMap,p*.054+drift,lod);
  vec4 b = textureLod(uSurfaceMap,p.yx*.075-drift+(a.rg-.5)*.024,lod);
  return min(1.,a.a*b.a*3.+.74*(a.a+b.a));
}
float fifth(float x) { return x*x*x*x*x; }
float rim(vec3 n, vec3 view) {
  return fifth(1.-clamp(dot(n,view),0.,1.));
}
vec3 spill(vec2 p) {
  float intensity = uNight + .24*uDusk;
  if (intensity <= 0.) return vec3(0.);
  float pool = textureLod(uQuay,quayUV(p),0.).r;
  return vec3(.65,.39,.143) * (pool * intensity);
}
float hash(vec2 p) {
  vec3 p3 = fract(p.xyx * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
}
vec3 sky(vec3 ray) {
  float t = pow(clamp(ray.y * 1.85, 0.0, 1.0), .68);
  float alignment = clamp(dot(ray, uSun), 0.0, 1.0);
  // Keep the warm band nearest the sun. The opposite horizon catches
  // cooler sky light, especially for the east-facing flight over the bay.
  vec3 horizon = uHorizon + uDusk *(1.-alignment)*vec3(-.019,.003,.033);
  vec3 result = mix(horizon,uZenith*vec3(.94,.99,1.035),t);
  vec3 glow = mix(vec3(1,.96,.83),vec3(1,.52,.26),uDusk);
  result += glow * (1.0 - uNight) * (.14 * pow(alignment,5.0) + .27 * pow(alignment,44.0)
    + 2.0 * smoothstep(.99986,.99996,alignment));
  return result;
}
// Integral of an exponential humidity profile along the sightline.
// Use the midpoint limit for a nearly horizontal ray. The mirror pass
// travels to the water plane and back up through the same layer of air.
float column(float from, float to) {
  float delta = (to-from)/104.;
  if (abs(delta)<.015) return exp(-.5*(from+to)/104.);
  return (exp(-from/104.)-exp(-to/104.))/delta;
}
vec3 atmosphere(vec3 color, vec3 ray, float distanceM, float altitude, bool mirrored) {
  float eye = max(uEye.y,0.);
  float mist = column(eye,altitude);
  if (mirrored) {
    float fraction = eye/max(.01,eye+altitude);
    mist = mix(column(0.,altitude),column(eye,0.),fraction);
  }
  float optical = distanceM*(.000075+.00024*mist+.000000138*distanceM);
  float forward = max(0.,dot(ray,uSun));
  vec3 haze = mix(uHorizon,uZenith,.31-.12*mist);
  haze += vec3(-.12,-.043,.08)*uDusk;
  haze += vec3(.36,.20,.093)*(1.-uNight)*pow(forward,5.);
  return mix(haze,color,exp(-optical));
}
`;

export const skyVertex = `#version 300 es
out vec2 vScreen;
void main() {
  vScreen = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2))*2.0-1.0;
  gl_Position = vec4(vScreen,1.,1.);
}`;

export const waterFragment = `#version 300 es
precision highp float;
${frame}
${lightSpace}
${shadowTest}
in vec2 vScreen;
out vec4 frag;
uniform sampler2D uReflection;
uniform vec4 uBoat;
uniform float uPower;
// World-space foam around the bow wave and the pair of propellers. Use
// signed distance from the transom to carry eddies downstream on the clock.
float whitewater(vec2 at, float ripple) {
  vec2 delta = at - uBoat.xy;
  float trail = -dot(delta,uBoat.zw);
  if (trail < -1. || trail > 32.) return 0.;
  float x = dot(delta,vec2(-uBoat.w,uBoat.z));
  float side = abs(x);
  if (side > 2.8 + trail*.55) return 0.;
  vec2 flow = vec2(x,trail - uTime*7.4);
  float swirl = noise(flow*vec2(1.6,.92))-.5;
  float froth = noise(flow*vec2(11.,5.))-.5;
  float aft = max(0.,trail-4.6);
  float offset = side + .72*swirl + .32*ripple + .24*froth;
  float ridge = max(0.,1.-abs(offset-1.30-.25*trail)/(.36+.085*trail));
  float thrust = max(0.,1.-abs(offset-.79)/(.36+.36*aft))*min(1.,4.*aft);
  float sheet = clamp((1.5+.2*aft-side)*1.5,0.,1.)*min(1.,aft*.8);
  float strength = (ridge*.90+thrust*.68+sheet*.32)*(.92+.6*swirl+.87*froth);
  return uPower*smoothstep(-1.,1.17,trail)*(1.-smoothstep(5.,32.,trail))*clamp(strength,0.,1.);
}
vec3 air(vec3 ray) {
  vec3 color = sky(ray);
  if (ray.y < .001) return color;
  vec2 s = ray.xz / (ray.y + .12);
  vec2 c = s * vec2(1.12,2.3) + vec2(.004*uTime,0.0);
  // Large cloud banks, wind-sheared filaments and a sunlit upper edge.
  vec4 cirrus = textureLod(uSurfaceMap,c*.11,0.);
  c += (cirrus.b-.5)*vec2(.32,.14);
  float wisp = .46*noise(c) + .24*noise(c*2.4) + .13*noise(c*6.5)
             + .11*textureLod(uSurfaceMap,c*.73,1.).b + .06*cirrus.b;
  float fade = smoothstep(.014,.17,ray.y) * (1.-.91*uNight);
  vec3 vapor = mix(vec3(.96,.98,1.),vec3(1.,.81,.68),uDusk);
  vapor -= vec3(.27,.25,.16)*smoothstep(.57,.80,wisp);
  float sunward = max(0.,dot(ray,uSun));
  vapor += vec3(.30,.21,.13)*pow(sunward,8.);
  color = mix(color,vapor,smoothstep(.445,.70,wisp)*fade*.68);
  float star = step(.9986,hash(floor(s*170.0))) * (1.0-smoothstep(.08,.34,length(fract(s*170.0)-.5)));
  return color + vec3(star * fade * uNight * 2.);
}
vec3 water(vec3 ray, float distanceToWater, vec2 at, float footprint) {
  if (distanceToWater > 4100.) return sky(ray);
  // The same tile travels on two different bearings. Resolve the footprint
  // explicitly, since a quad can straddle both the sky and the water.
  vec2 p = mat2(.8,.6,-.6,.8) * at;
  float t = uTime;
  float lod = log2(max(.001,footprint*5.));
  vec4 swell = textureLod(uSurfaceMap,p*vec2(.007,.013)+vec2(.005,-.013)*t,lod-1.);
  vec4 chop = textureLod(uSurfaceMap,at*vec2(.027,.052)+vec2(-.013,.028)*t,lod+.5);
  float close = 1.-smoothstep(18.,195.,distanceToWater);
  vec2 fine = vec2(0.);
  if (close > 0.) {
    fine = (textureLod(uSurfaceMap,p.yx*vec2(.17,.25)+vec2(.057,-.093)*t,lod+3.).rg-.5)*close;
  }
  float rough = clamp(.31+.53*chop.b+.18*swell.b,0.,1.);
  vec2 slope = (swell.rg-.5)*vec2(.107,.153) + (chop.rg-.5)*vec2(.16,.22)
             + fine*vec2(.195,.27);
  vec3 n = normalize(vec3(slope.x,1.,slope.y));
  vec3 reflectedRay = reflect(ray,n);
  reflectedRay.y = max(.008,reflectedRay.y);
  vec3 sheen = sky(reflectedRay);
  float grazing = rim(n,-ray);
  float shore = shallow(at);
  float crest = (swell.b-.5)*.55 + (chop.b-.5)*.45;
  vec3 base = mix(vec3(.047,.247,.298),vec3(.021,.081,.136),uNight);
  base += vec3(.01,.092,.056)*shore*(1.-uNight);
  base *= 1.+.21*crest;
  float shadow = occlusion(fromLight(vec3(at.x,0.,at.y)),1.22);
  if (shore>0. && distanceToWater<140. && uNight<1.) {
    base += vec3(.19,.27,.19)*shore*caustics(at,lod+1.6)*(1.-shadow)*(1.-uNight)
            *(1.-smoothstep(55.,140.,distanceToWater));
  }
  vec3 color = mix(base,sheen,.154+.62*grazing);
  float slopeLight = dot(slope,uSun.xz);
  color += vec3(.41,.5,.52)*(slopeLight+.4*fine.y)*(1.-.61*uNight);
  // Bend the mirrored city in camera coordinates. Three weighted samples
  // elongate broken lamp reflections in rough water. RGB is premultiplied
  // by coverage where the mirror meets its transparent background.
  vec2 bent = vec2(dot(n,uRight),dot(n,uForward));
  vec2 uv = vScreen*.5+.5 + bent*vec2(.097,.52)*(.64+.73*rough);
  vec2 blur = vec2(.0008,.002+.011*rough*rough);
  vec4 reflection = .5*textureLod(uReflection,uv,0.)
                  + .25*(textureLod(uReflection,uv+blur,0.)+textureLod(uReflection,uv-blur,0.));
  float amount = .48+.33*grazing+.11*uNight;
  color = color*(1.-amount*reflection.a)+amount*reflection.rgb*vec3(.83,.94,.99);
  color *= 1.-vec3(.23,.18,.116)*shadow*(1.-uNight);
  color += spill(at)*(.35+.28*crest);
  // A broad sun path and a narrower lobe from the tilted wave facets.
  float alignment = max(0.,dot(normalize(reflectedRay),uSun));
  float sun = .15*pow(alignment,22.) + (.62+.59*rough)*pow(alignment,mix(1700.,320.,rough));
  color += (1.-shadow)*(1.-uNight)*mix(vec3(1.,.965,.84),vec3(1.,.66,.33),uDusk)*sun;
  color += vec3(.031,.092,.096)*max(0.,crest)*(1.-uNight);
  if (uPower > 0. && distanceToWater < 60.) {
    vec3 tint = mix(vec3(.82,.966,.94),vec3(.42,.69,.74),uNight);
    color = mix(color,tint,whitewater(at,fine.x)*.94);
  }
  color = atmosphere(color,ray,distanceToWater,0.,false);
  return mix(color,sky(ray),smoothstep(1200.,4100.,distanceToWater));
}
void main() {
  vec3 ray = normalize(uForward + (uRight*vScreen.x*uAspect+uUp*vScreen.y)/uLens);
  // A pixel quad can straddle the horizon. Evaluate its derivative before
  // branching and choose the mipmap level from its world-space extent.
  float distanceToWater = uEye.y / max(.00001, -ray.y);
  vec2 at = uEye.xz + ray.xz * distanceToWater;
  float footprint = max(length(dFdx(at)),length(dFdy(at)));
  vec3 color = ray.y >= 0.0 ? air(ray) : water(ray, distanceToWater, at, footprint);
  // Reserve a third of the fixed-point scene buffer for hot highlights.
  frag = vec4(color*(2./3.),1.);
}`;

export const shadowVertex = `#version 300 es
layout(location=0) in vec3 position;
${lightSpace}
void main() {
  gl_Position = vec4(fromLight(position),1.);
}`;

export const shadowFragment = `#version 300 es
precision highp float;
void main() {}`;

export const meshVertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 paint;
layout(location=3) in vec2 pitchCm;
uniform vec3 uEye, uRight, uUp, uForward;
uniform float uAspect, uLens, uMirror;
${lightSpace}
out vec3 vPoint, vLight;
flat out vec3 vNormal, vBase, vSurface;
void main() {
  vPoint = position;
  vLight = fromLight(position);
  vNormal = normal;
  vBase = paint.rgb/255.;
  vSurface = vec3(paint.a,pitchCm/100.);
  vec3 local = position * vec3(1., uMirror, 1.) - uEye;
  float d = dot(local,uForward);
  // Keep depth precision on distant facades, while preserving the bow
  // and the near water at eye level. Both passes use the same frustum.
  float zNear = mix(.35,2.,smoothstep(9.,40.,uEye.y));
  float depth = ((6000.+zNear)*d - 12000.*zNear)/(6000.-zNear);
  gl_Position = vec4(dot(local,uRight)*uLens/uAspect, dot(local,uUp)*uLens, depth,d);
}`;

// The material order is the contract with packGeometry in gpu.mjs.
export const meshFragment = `#version 300 es
precision highp float;
${frame}
in vec3 vPoint, vLight;
${lightSpace}
${shadowTest}
uniform float uMirror;
flat in vec3 vNormal, vBase, vSurface;
out vec4 frag;
// Reflect approximate neighbouring silhouettes using the existing city
// height field. Wider footprints suppress sparkles from distant roofs.
float reflectedBlock(vec3 direction, float metres, float level) {
  vec3 p = vPoint + direction*metres;
  float roof = textureLod(uRelief,quayUV(p.xz),level).r*300.;
  return smoothstep(4.,24.,roof)*smoothstep(-8.,8.,roof-max(p.y,0.));
}
vec3 facade(vec3 base, vec3 n, vec3 view, bool glass, vec4 grain, float shade, vec3 span) {
  vec2 tangent = normalize(vec2(n.z,-n.x));
  vec2 grid = vec2(dot(vPoint.xz,tangent), vPoint.y) / vSurface.yz;
  vec2 cell = floor(grid);
  vec2 f = fract(grid);
  // Average mullions independently on each axis as the glass recedes.
  vec2 footprint = vec2(dot(span.xz,abs(tangent)),span.y) / vSurface.yz;
  vec2 aa = clamp(footprint*.5,.002,.25);
  vec2 edge = min(f, 1.-f);
  vec2 frameWidth = glass ? vec2(.044,.065) : vec2(.16,.22);
  vec2 inside = smoothstep(frameWidth-aa,frameWidth+aa,edge);
  vec2 visible = 1.-smoothstep(vec2(.42),vec2(1.24),footprint);
  vec2 aperture = mix(1.-2.*frameWidth,inside,visible);
  float pane = aperture.x*aperture.y;
  float seed = hash(cell + floor(vPoint.xz * .001));
  // The mullions keep their straight edges while each pane tilts slightly.
  float rough = .11+.21*grain.b+.08*seed;
  vec2 warp = .064*(grain.rg-.5)+.022*(vec2(seed,hash(cell.yx))-.5)*visible;
  vec3 paneNormal = normalize(n+vec3(tangent.x*warp.x,warp.y,tangent.y*warp.x));
  vec3 refl = reflect(-view,paneNormal);
  float fresnel = rim(paneNormal,view);
  vec3 blue = mix(vec3(.13,.295,.4),vec3(.045,.085,.17),uNight);
  vec3 glint = min(vec3(1.1),sky(refl));
  glint = mix(blue*.64,glint,smoothstep(-.26,.17,refl.y));
  if (glass && uNight < 1.) {
    float buildings = max(reflectedBlock(refl,96.,1.2),
      max(.93*reflectedBlock(refl,328.,2.),.85*reflectedBlock(refl,825.,3.)));
    glint = mix(glint,blue*vec3(.56,.81,.94),buildings*.73);
  }
  float sun = max(0.,dot(refl,uSun));
  float shine = pow(sun, 11./(rough*rough));
  glint += vec3(.94,.56,.29)*(shine+.26*pow(sun,23.)*uDusk)*(1.-shade);
  vec3 window = glass ? mix(base,blue,.49) : blue;
  window = mix(window,glint, (.46+.41*fresnel-.21*rough)*(1.-uNight*.82));
  // Darker spandrels separate floors from the reflected sky. Preserve the
  // mean when a row becomes smaller than a screen pixel.
  window *= 1.-.19*visible.y*(1.-smoothstep(.12,.28,f.y));
  vec3 mean = window;
  window *= .86 + .16*seed + .036*sin(cell.y*.61) + .13*(f.y-.5)*visible.y;
  float strip = hash(vec2(cell.y, floor(cell.x/5.)));
  float illuminated = smoothstep(.625,.805,.67*seed+.33*strip);
  vec3 lamp = mix(vec3(.97,.57,.34),vec3(1.,.92,.73),smoothstep(.60,.99,seed));
  lamp = mix(lamp,vec3(.75,.9,1.), step(.91,strip));
  float power = clamp(.018 + .46*uDusk + .99*uNight,0.,1.);
  float blinds = .51 + .49*smoothstep(.52,.82,seed);
  blinds *= 1.-.37*visible.y*smoothstep(.62,.82,f.y)*step(.53,strip);
  // At close range, project onto a recessed layer behind each pane. Jambs
  // and half-drawn curtains slide behind the fixed exterior mullions.
  if (max(footprint.x,footprint.y) < .42) {
    vec2 slope = vec2(dot(tangent,view.xz),view.y)/max(.25,dot(n,view));
    vec2 back = f - slope*vec2(.49,.64)/vSurface.yz;
    vec2 trim = min(back,1.-back);
    float reveal = smoothstep(-.04,.08,min(trim.x,trim.y));
    float curtain = 1.-smoothstep(.07,.18,trim.x-.17*seed);
    float close = 1.-smoothstep(.12,.42,max(footprint.x,footprint.y));
    blinds *= 1.-close*(.47*curtain+.30*(1.-reveal));
    window += close*(1.-fresnel)*(.055*curtain*reveal-.063*(1.-reveal))*(1.-uNight);
  }
  window = mix(window,lamp*(1.05+.31*uNight),illuminated*power*blinds);
  vec3 rim = glass ? base*.66+.05 : base;
  float cluster = hash(floor(grid*vec2(.3,.5)));
  vec3 distant = mean*(.86+.26*cluster) + vec3(.96,.68,.42)*power*.40*smoothstep(.58,.94,cluster);
  float detail = 1.-smoothstep(.7,1.65,max(footprint.x,footprint.y));
  rim += lamp*illuminated*power*.11;
  return mix(rim,mix(distant,window,detail),pane);
}
// A height-field approximation to ambient occlusion. Compare open sky at
// two scales a short distance out from the surface, avoiding its own roof.
float shelter(vec3 p, vec3 n) {
  vec2 uv = quayUV(p.xz);
  if (max(abs(uv.x-.5),abs(uv.y-.5)) > .48) return 0.;
  vec2 stepOut = n.xz*uQuayScale;
  float nearRoof = textureLod(uRelief,uv+stepOut*5.,1.28).r*300.;
  float farRoof = textureLod(uRelief,uv+stepOut*16.,3.12).r*300.;
  return .67*smoothstep(1.4,12.,nearRoof-p.y) + .33*smoothstep(3.,31.,farRoof-p.y);
}
void main() {
  // Compute footprints before material branches and waterline clipping.
  vec3 span = fwidth(vPoint);
  if (vPoint.y < -.05) discard;
  int material = int(vSurface.x+.5);
  vec3 path = uEye*vec3(1.,uMirror,1.) - vPoint;
  float distanceM = length(path);
  vec3 view = path/distanceM;
  vec3 normal = dot(vNormal,view) < 0. ? -vNormal : vNormal;
  vec3 key = vec3(solar.x*uLight.x,uLight.y,solar.y*uLight.x);
  bool facadeWall = (material==1 || material==7) && abs(normal.y)<.90;
  bool lamp = material==2 || material==5;
  bool leaves = material==3 && vPoint.y>4.2 && abs(normal.y)<.98;
  float upward = abs(normal.y);
  float ao = shelter(vPoint,normal);
  float shade = occlusion(vLight,.46+.71*upward);
  // Align the tangent frame with each surface. World scale keeps the grain
  // stable when orbiting. Preserve hard silhouettes and the window grid.
  vec3 tangent = normalize(upward>.94 ? vec3(normal.y,-normal.x,0.) : vec3(normal.z,0.,-normal.x));
  vec3 bitangent = cross(normal,tangent);
  vec2 coord = vec2(dot(vPoint,tangent),dot(vPoint,bitangent));
  float footprint = max(.001,max(span.x,max(span.y,span.z)));
  float lod = log2(footprint*4.352);
  vec4 grain = textureLod(uSurfaceMap,coord*.017,lod);
  float rough = clamp(.22+.51*grain.b+(material==8 ? -.13 : .11),.08,.95);
  float scale = leaves ? .82 : material==4 || material==6 ? .23 : .064;
  if (vPoint.y<2. && material==0) scale = 0.;
  vec2 slope = (grain.rg-.5)*scale;
  vec3 n = normalize(normal+tangent*slope.x+bitangent*slope.y);
  float sun = max(0.,dot(n,key));
  float height = smoothstep(0.,165.,vPoint.y);
  float low = (1.-smoothstep(2.,36.,vPoint.y))*(1.-upward);
  vec3 ambient = mix(vec3(.54,.623,.71),vec3(.205,.254,.415),uNight);
  ambient += (.038+.092*n.y+.103*height-.085*low)*(1.-.7*uNight);
  ambient *= (1.-.11*shade*(1.-uNight))*(1.-.43*ao);
  ambient += uNight*vec3(.064,.043,.025)*(1.-height);
  vec3 sunlight = mix(vec3(.44,.406,.345),vec3(.765,.445,.261),uDusk)*(1.-uNight);
  vec3 color = vBase*(ambient+sunlight*sun*(1.-shade));
  if (facadeWall) {
    color = facade(color,normal,view,material==1,grain,shade,span);
  } else if (lamp) {
    float power = material==5 ? 1.55 : 1.04+.27*uNight;
    color = mix(color,vBase*power,.46+.54*max(uNight,uDusk));
  } else if (material==3) {
    float pattern = noise(vPoint.xz*.017+grain.b*.32);
    color *= .76+.25*grain.b+.18*pattern;
    if (leaves) {
      // Thin foliage transmits a warm green lobe on its backlit side.
      // Wrap the light slightly around each crown to soften the facets.
      float through = max(0.,dot(-view,key));
      float wrap = .08+.22*max(0.,-dot(n,key))+.50*through*through;
      color += vBase*vec3(.86,1.,.36)*wrap*(1.-.58*shade)*(1.-uNight);
      color += vec3(.075,.092,.04)*rim(n,view)*(1.-uNight);
      // Break the edges of close tree crowns into small sprays of leaves.
      // Filter the gaps away before the foliage becomes subpixel.
      vec2 branches = vec2(vPoint.x+.38*vPoint.z,vPoint.y-.57*vPoint.z);
      float cover = textureLod(uSurfaceMap,branches*.133,lod+3.).b;
      float tips = textureLod(uSurfaceMap,branches*.53,lod+5.).b;
      float density = .64*cover+.36*tips;
      if (density < .32*(1.-smoothstep(.08,.78,footprint))) discard;
      color *= .31+1.04*density;
    }
  } else if (material==9) {
    vec2 uv = vPoint.xz;
    vec2 ripple = textureLod(uSurfaceMap,uv*.11+vec2(.036,-.058)*uTime,lod+2.7).rg-.5;
    vec3 poolNormal = normalize(n+.36*vec3(ripple.x,0.,ripple.y));
    vec3 base = mix(vec3(.036,.58,.62),vec3(.033,.45,.54),uNight);
    base += vec3(.43,.40,.24)*caustics(uv,lod+2.)*(1.-uNight)*(1.-shade);
    color = mix(base,sky(reflect(-view,poolNormal)),.18+.57*rim(poolNormal,view));
  } else {
    bool metal = material==8;
    float edge = rim(n,view);
    vec3 reflection = reflect(-view,n);
    if (material==4 || material==6) {
      color *= .81+.24*grain.b+.087*noise(coord*.057);
      vec2 seam = abs(fract(coord/(material==4 ? 3.8 : 7.6))-.5);
      float width = min(.09,.006+footprint*.037);
      float joint = smoothstep(.5-width,.5,max(seam.x,seam.y));
      color *= 1.-joint*.13*(1.-smoothstep(.75,3.,footprint));
    }
    float spec = pow(max(0.,dot(reflection,uSun)),mix(280.,14.,rough*rough));
    color += sunlight*(1.-shade)*spec*(metal ? .71 : .15)*(1.-rough);
    vec3 environment = min(vec3(1.),sky(reflection))*(1.-.36*ao);
    color = mix(color,environment,(metal ? .115 : .012)+edge*(metal ? .44 : .16)*(1.-.56*rough));
    if (vPoint.y < 3. && upward < .35 && distanceM < 200. && uNight<1.) {
      // Reflected caustic bands climb the seawall, fading above the water.
      float band = caustics(vPoint.xz+vPoint.y*vec2(.39,.83),lod+2.);
      color += vec3(.27,.29,.18)*band*(1.-smoothstep(.25,3.,vPoint.y))*(1.-uNight)*(1.-shade);
    }
  }
  if (vPoint.y < 18. && !lamp) {
    vec3 wash = spill(vPoint.xz)*(1.-smoothstep(3.,18.,vPoint.y));
    color += wash * (.31+.77*vBase) * (1.-.44*color);
  }
  color = atmosphere(color,-view,distanceM,max(0.,vPoint.y),uMirror<0.);
  float fade = smoothstep(2100.,3380.,distanceM)*(1.-smoothstep(3.,95.,vPoint.y));
  if (fade > 0.) color = mix(color,sky(-view),fade);
  // The reflection is consumed in scene space before the final exposure.
  frag = vec4(color*(uMirror<0. ? 1. : 2./3.),1.);
}`;
