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

// Linear depth comparisons filter the four closest shadow texels. Fade the
// outer edge into skylight so the distant city has no visible map boundary.
const shadowTest = `
uniform highp sampler2DShadow uShadow;
float occlusion(vec3 position) {
  float radius = max(abs(position.x),abs(position.y));
  float fade = 1.-smoothstep(.85,1.,radius);
  return fade*(1.-textureLod(uShadow,position*.5+.5,0.));
}
`;

// All lighting is evaluated from game time. The scene has no browser-time animations.
const frame = `
uniform vec3 uEye, uRight, uUp, uForward;
uniform vec3 uSun, uHorizon, uZenith;
uniform float uAspect, uLens, uNight, uDusk, uTime;
uniform sampler2D uQuay;
uniform float uQuayScale;
vec3 spill(vec2 p) {
  float intensity = uNight + .24*uDusk;
  if (intensity <= 0.) return vec3(0.);
  float pool = textureLod(uQuay, p * uQuayScale + .5, 0.).r;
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
  vec2 c = s * vec2(1.65,3.6) + vec2(.005*uTime,0.0);
  float wisp = .54 * noise(c) + .29 * noise(c*2.4) + .17 * noise(c*6.5);
  float fade = smoothstep(.01,.14, ray.y) * (1.0 - .8 * uNight);
  vec3 vapor = mix(vec3(.93,.95,.99),vec3(1.,.81,.72),uDusk);
  vapor -= vec3(.19,.17,.12) * smoothstep(.59,.91,wisp);
  color = mix(color,vapor,smoothstep(.44,.74,wisp) * fade * .54);
  float star = step(.9986,hash(floor(s*170.0))) * (1.0-smoothstep(.08,.34,length(fract(s*170.0)-.5)));
  return color + vec3(star * fade * uNight * 2.);
}
vec3 water(vec3 ray, float distanceToWater, vec2 at, float footprint) {
  // Anchor wave trains to the bay so panning the camera cannot spin the water.
  vec2 p = mat2(.8,.6,-.6,.8) * at;
  float farFade = 1.0-smoothstep(200.,2400.,distanceToWater);
  float t = uTime;
  float a = noise(p*vec2(.141,.265)+vec2(.12,-.34)*t);
  float b = noise(at*vec2(.31,.57)+vec2(-.27,.47)*t);
  float c = noise(p.yx*vec2(.044,.081)+vec2(-.05,.13)*t);
  // Let subpixel ripples recede before they can sparkle at the horizon.
  b = mix(b,.5,.73*smoothstep(1.8,7.,footprint));
  // Short ripples break up reflections at the waterline.
  float close = 1.-smoothstep(8.,95.,distanceToWater);
  float capillary = close > 0. ? (noise(at*vec2(2.2,3.2)+vec2(.52,-1.14)*t)-.5)*close : 0.;
  float crest = (.31*a+.236*b+.454*c)-.5 + capillary*.32;
  vec2 screen = vScreen*.5+.5;
  vec2 ripple = (vec2(a,b)-.5) * vec2(.016,.064) * (.3+.7*farFade);
  ripple += vec2(.012,.065)*capillary;
  vec4 reflection = textureLod(uReflection, clamp(screen + ripple, 0.0, 1.0), 0.);
  vec3 reflectedRay = vec3(ray.x,-ray.y,ray.z);
  vec3 sheen = sky(reflectedRay);
  float grazing = pow(1.0-abs(ray.y), 3.0);
  vec3 base = mix(vec3(.088,.319,.365),vec3(.016,.092,.17),uNight);
  base = mix(base,vec3(.073,.241,.308),uDusk*.76);
  vec3 color = mix(base,sheen, .223+.52*grazing);
  color += vec3(.235,.274,.29)*crest*farFade*(1.-.56*uNight);
  vec3 reflected = reflection.rgb * vec3(.77,.90,.98);
  // Linear interpolation over transparent texels already weights their RGB.
  float amount = .59+.18*grazing;
  color = color*(1.-amount*reflection.a) + amount*reflected;
  float shadow = occlusion(fromLight(vec3(at.x,0.,at.y)));
  color *= 1.-vec3(.18,.14,.095)*shadow*(1.-uNight);
  if (distanceToWater < 1800.) color += spill(at) * (.23+.17*crest);
  float specular = max(0.,dot(reflectedRay,uSun));
  float glint = smoothstep(.68, .85, .6*a+.4*b)*pow(specular,26.0);
  color += (1.-shadow)*(1.-uNight)*vec3(1.,.82,.5) * (.18*pow(specular,19.) + glint*farFade);
  color += vec3(.36,.44,.48)*smoothstep(.78,.99,b)*farFade*.24;
  if (uPower > 0. && distanceToWater < 60.) {
    vec3 tint = mix(vec3(.82,.966,.94),vec3(.42,.69,.74),uNight);
    color = mix(color,tint,whitewater(at,capillary)*.94);
  }
  if (distanceToWater < 900.) return color;
  return mix(color,sky(ray),smoothstep(900.,4100.,distanceToWater));
}
void main() {
  vec3 ray = normalize(uForward + (uRight*vScreen.x*uAspect+uUp*vScreen.y)/uLens);
  // A pixel quad can straddle the horizon. Evaluate its derivative before
  // branching and sample the single-level water textures at explicit LOD 0.
  float distanceToWater = uEye.y / max(.00001, -ray.y);
  vec2 at = uEye.xz + ray.xz * distanceToWater;
  float footprint = length(dFdy(at));
  vec3 color = ray.y >= 0.0 ? air(ray) : water(ray, distanceToWater, at, footprint);
  frag = vec4(color,1.);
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
layout(location=2) in vec3 albedo;
layout(location=3) in vec3 surface;
uniform vec3 uEye, uRight, uUp, uForward;
uniform float uAspect, uLens, uMirror;
${lightSpace}
out vec3 vPoint, vLight;
flat out vec3 vNormal, vBase, vSurface;
void main() {
  vPoint = position;
  vLight = fromLight(position);
  vNormal = normal;
  vBase = albedo;
  vSurface = surface;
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
vec3 facade(vec3 base, vec3 n, vec3 view, bool glass) {
  vec2 tangent = normalize(vec2(n.z,-n.x));
  vec2 grid = vec2(dot(vPoint.xz,tangent), vPoint.y) / vSurface.yz;
  vec2 cell = floor(grid);
  vec2 f = fract(grid);
  // Average mullions independently on each axis as the glass recedes.
  vec2 footprint = fwidth(grid);
  vec2 aa = clamp(footprint*.5,.002,.25);
  vec2 edge = min(f, 1.-f);
  vec2 frameWidth = glass ? vec2(.044,.065) : vec2(.16,.22);
  vec2 inside = smoothstep(frameWidth-aa,frameWidth+aa,edge);
  vec2 visible = 1.-smoothstep(vec2(.42),vec2(1.24),footprint);
  vec2 aperture = mix(1.-2.*frameWidth,inside,visible);
  float pane = aperture.x*aperture.y;
  float seed = hash(cell + floor(vPoint.xz * .001));
  vec3 refl = reflect(-view,n);
  float fresnel = pow(1.-clamp(dot(n,view),0.,1.),3.);
  vec3 blue = mix(vec3(.13,.295,.4),vec3(.045,.085,.17),uNight);
  vec3 glint = min(vec3(1.1),sky(refl));
  glint = mix(blue*.64,glint,smoothstep(-.26,.17,refl.y));
  float sun = max(0.,dot(refl,uSun));
  glint += vec3(.41,.2,.085)*pow(sun,26.)*uDusk;
  vec3 window = glass ? mix(base,blue,.49) : blue;
  window = mix(window,glint, (.32+.36*fresnel)*(1.-uNight*.82));
  vec3 mean = window;
  window *= .82 + .22*seed + .036*sin(cell.y*.61) + .13*(f.y-.5)*visible.y;
  float strip = hash(vec2(cell.y, floor(cell.x/5.)));
  float illuminated = smoothstep(.6,.785,.67*seed+.33*strip);
  vec3 lamp = mix(vec3(.97,.57,.34),vec3(1.,.92,.73),smoothstep(.60,.99,seed));
  lamp = mix(lamp,vec3(.75,.9,1.), step(.91,strip));
  float power = clamp(.034 + .55*uDusk + .97*uNight,0.,1.);
  float blinds = .61 + .39*smoothstep(.52,.82,seed);
  window = mix(window,lamp,illuminated*power*blinds);
  vec3 rim = glass ? base*.66+.05 : base;
  float cluster = hash(floor(grid*vec2(.3,.5)));
  vec3 distant = mean*(.86+.26*cluster) + vec3(.96,.68,.42)*power*.40*smoothstep(.58,.94,cluster);
  float detail = 1.-smoothstep(.7,1.65,max(footprint.x,footprint.y));
  rim += lamp*illuminated*power*.11;
  return mix(rim,mix(distant,window,detail),pane);
}
void main() {
  if (vPoint.y < -.05) discard;
  int material = int(vSurface.x+.5);
  vec3 view = normalize(uEye*vec3(1.,uMirror,1.) - vPoint);
  vec3 n = dot(vNormal,view) < 0. ? -vNormal : vNormal;
  vec3 key = vec3(solar.x*uLight.x,uLight.y,solar.y*uLight.x);
  float sun = max(0.,dot(n,key));
  float shade = occlusion(vLight);
  float height = smoothstep(0.,165.,vPoint.y);
  float ground = (1.-smoothstep(2.,36.,vPoint.y)) * (1.-abs(n.y));
  vec3 ambient = mix(vec3(.51,.587,.69), vec3(.18,.226,.39),uNight);
  ambient += (.041 + .074*n.y + .117*height - .113*ground) * (1.-.7*uNight);
  ambient *= 1.-.135*shade;
  ambient += uNight*vec3(.064,.043,.025)*(1.-height);
  vec3 direct = mix(vec3(.438,.401,.335),vec3(.755,.437,.247),uDusk) * sun * (1.-uNight)*(1.-shade);
  vec3 color = vBase*(ambient + direct);
  if ((material==1 || material==7) && abs(n.y)<.90) {
    color = facade(color,n,view,material==1);
  } else if (material==2 || material==5) {
    float power = material==5 ? 1.4 : .94;
    color = mix(color,vBase*power,.46+.54*max(uNight,uDusk));
  } else if (material==3) {
    color *= .938+.136*noise(vPoint.xz*.062);
  } else if (material==4 || material==6) {
    // Broad, fixed patches of weathering stay in world space on close passes.
    color *= .887+.103*noise(vPoint.xz*.071+vPoint.y*.25);
  } else if (material==8) {
    vec3 r = reflect(-view,n);
    color = mix(color*.944,sky(r),.17-.095*shade);
  } else if (material==9) {
    float wave = noise(vPoint.xz*vec2(.74,1.4)+vec2(.22,-.54)*uTime);
    color = mix(color,vec3(.09,.86,.9),.44+.16*wave);
  }
  if (vPoint.y < 18. && material!=2 && material!=5) {
    vec3 wash = spill(vPoint.xz)*(1.-smoothstep(3.,18.,vPoint.y));
    color += wash * (.31+.77*vBase) * (1.-.44*color);
  }
  // Preserve pale roof and cladding detail through the brightest hours.
  vec3 shoulder = max(vec3(0.),color-.79);
  if (material!=2 && material!=5) color = min(color,vec3(.79)) + shoulder/(1.+3.4*shoulder);
  vec3 path = uEye-vPoint;
  // The humid layer over the water thins toward the tops of the towers.
  float density = 1.03-.47*height;
  float haze = 1.-exp(-density*dot(path,path)/(2110.*2110.));
  vec3 atmosphere = mix(uHorizon,uZenith,.215+.105*height);
  atmosphere += vec3(-.097,-.022,.077)*uDusk*(1.-uNight);
  float forward = max(0.,dot(-view,uSun));
  atmosphere += vec3(.29,.17,.085)*(1.-uNight)*pow(forward,4.);
  // Let the ground disappear into the water horizon before the outer
  // model boundary. Keep the high-rise silhouettes against the sky.
  float fade = smoothstep(2100.*2100.,3380.*3380.,dot(path,path)) * (1.-smoothstep(3.,95.,vPoint.y));
  color = mix(color,atmosphere,haze);
  if (fade > 0.) color = mix(color,sky(-view),fade);
  frag = vec4(color,1.);
}`;
