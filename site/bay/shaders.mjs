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
  return fade*(1.-texture(uShadow,position*.5+.5));
}
`;

// All lighting is evaluated from game time. The scene has no browser-time animations.
const frame = `
uniform vec3 uEye, uRight, uUp, uForward;
uniform vec3 uSun, uHorizon, uZenith;
uniform float uAspect, uLens, uNight, uDusk, uTime;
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
  vec3 result = mix(uHorizon, uZenith, t);
  float alignment = clamp(dot(ray, uSun), 0.0, 1.0);
  vec3 glow = mix(vec3(1,.96,.83),vec3(1,.52,.26),uDusk);
  result += glow * (1.0 - uNight) * (.20 * pow(alignment,5.0) + .35 * pow(alignment,44.0)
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
vec3 air(vec3 ray) {
  vec3 color = sky(ray);
  if (ray.y < .001) return color;
  vec2 s = ray.xz / (ray.y + .12);
  vec2 c = s * vec2(1.65,3.6) + vec2(.005*uTime,0.0);
  float wisp = .52 * noise(c) + .30 * noise(c*2.1) + .18 * noise(c*4.0);
  float fade = smoothstep(.01,.14, ray.y) * (1.0 - .8 * uNight);
  color = mix(color, mix(vec3(.98,.97,1.), vec3(1.,.82,.73),uDusk),
    smoothstep(.48,.78,wisp) * fade * .43);
  float star = step(.9986,hash(floor(s*170.0))) * (1.0-smoothstep(.08,.34,length(fract(s*170.0)-.5)));
  return color + vec3(star * fade * uNight * 2.);
}
vec3 water(vec3 ray) {
  float distanceToWater = uEye.y / max(.00001, -ray.y);
  vec2 at = uEye.xz + ray.xz * distanceToWater;
  vec2 p = vec2(dot(at, uRight.xz),dot(at, normalize(uForward.xz)));
  float farFade = 1.0-smoothstep(200.,2400.,distanceToWater);
  float t = uTime;
  float a = noise(p*vec2(.078,.30)+vec2(.12,-.34)*t);
  float b = noise(p*vec2(.16,.69)+vec2(-.27,.47)*t);
  float c = noise(p*vec2(.035,.08)+vec2(-.05,.13)*t);
  // Short ripples break up reflections at the waterline.
  float close = 1.-smoothstep(8.,95.,distanceToWater);
  float capillary = close > 0. ? (noise(p*vec2(1.6,9.8)+vec2(.34,-1.7)*t)-.5)*close : 0.;
  float crest = (.26*a+.18*b+.56*c)-.5 + capillary*.32;
  vec2 screen = vScreen*.5+.5;
  vec2 ripple = (vec2(a,b)-.5) * vec2(.018,.071) * (.3+.7*farFade);
  ripple += vec2(.012,.065)*capillary;
  vec4 reflection = texture(uReflection, clamp(screen + ripple, 0.0, 1.0));
  vec3 reflectedRay = vec3(ray.x,-ray.y,ray.z);
  vec3 sheen = sky(reflectedRay);
  float grazing = pow(1.0-abs(ray.y), 3.0);
  vec3 base = mix(vec3(.075,.35,.41),vec3(.016,.092,.17),uNight);
  base = mix(base,vec3(.08,.255,.33),uDusk*.75);
  vec3 color = mix(base,sheen, .22+.51*grazing);
  color += vec3(.26,.34,.38)*crest*farFade*(1.-.5*uNight);
  vec3 reflected = reflection.rgb * vec3(.77,.90,.98);
  // Linear interpolation over transparent texels already weights their RGB.
  float amount = .55+.21*grazing;
  color = color*(1.-amount*reflection.a) + amount*reflected;
  float shadow = occlusion(fromLight(vec3(at.x,0.,at.y)));
  color *= 1.-vec3(.18,.14,.095)*shadow*(1.-uNight);
  float specular = max(0.,dot(reflectedRay,uSun));
  float glint = smoothstep(.68, .85, .6*a+.4*b)*pow(specular,26.0);
  color += (1.-shadow)*(1.-uNight)*vec3(1.,.82,.5) * (.18*pow(specular,19.) + glint*farFade);
  color += vec3(.3,.48,.57)*smoothstep(.83,.98,b)*farFade*.34;
  return mix(color, sky(ray), smoothstep(900.,4800.,distanceToWater));
}
void main() {
  vec3 ray = normalize(uForward + (uRight*vScreen.x*uAspect+uUp*vScreen.y)/uLens);
  vec3 color = ray.y >= 0.0 ? air(ray) : water(ray);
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
  vec3 glint = min(vec3(1.22),sky(refl));
  glint = mix(blue*.72,glint,smoothstep(-.33,.13,refl.y));
  float sun = max(0.,dot(refl,uSun));
  glint += vec3(.62,.28,.06)*pow(sun,22.)*uDusk;
  vec3 window = glass ? mix(base,blue,.37) : blue;
  window = mix(window,glint, (.34+.35*fresnel)*(1.-uNight*.8));
  vec3 mean = window;
  window *= .8 + .24*seed + .048*sin(cell.y*.61);
  float strip = hash(vec2(cell.y, floor(cell.x/5.)));
  float illuminated = step(.67, .67*seed+.33*strip);
  vec3 lamp = mix(vec3(.95,.55,.22), vec3(1.,.92,.63), seed);
  lamp = mix(lamp,vec3(.75,.9,1.), step(.91,strip));
  float power = clamp(.06 + .5*uDusk + .96*uNight,0.,1.);
  window = mix(window,lamp,illuminated*power);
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
  float height = smoothstep(0.,120.,vPoint.y);
  float ground = (1.-smoothstep(2.,20.,vPoint.y)) * (1.-abs(n.y));
  vec3 ambient = mix(vec3(.51,.587,.69), vec3(.18,.226,.39),uNight);
  ambient += (.055 + .075*n.y + .105*height - .13*ground) * (1.-.45*uNight);
  ambient *= 1.-.11*shade;
  vec3 direct = mix(vec3(.48,.448,.38),vec3(.84,.43,.22),uDusk) * sun * (1.-uNight)*(1.-shade);
  vec3 color = vBase*(ambient + direct);
  if ((material==1 || material==7) && abs(n.y)<.90) {
    color = facade(color,n,view,material==1);
  } else if (material==2 || material==5) {
    float power = material==5 ? 1.4 : .94;
    color = mix(color,vBase*power,.46+.54*max(uNight,uDusk));
  } else if (material==3) {
    color *= .93+.16*noise(vPoint.xz*.062);
  } else if (material==8) {
    vec3 r = reflect(-view,n);
    color = mix(color,sky(r),.19-.09*shade);
  } else if (material==9) {
    float wave = noise(vPoint.xz*vec2(.74,1.4)+vec2(.22,-.54)*uTime);
    color = mix(color,vec3(.09,.86,.9),.44+.16*wave);
  }
  // Preserve pale roof and cladding detail through the brightest hours.
  vec3 shoulder = max(vec3(0.),color-.79);
  if (material!=2 && material!=5) color = min(color,vec3(.79)) + shoulder/(1.+3.4*shoulder);
  vec3 path = uEye-vPoint;
  // Aerial perspective separates successive layers of the city.
  float haze = 1.-exp(-dot(path,path)/(1860.*1860.));
  vec3 atmosphere = mix(uHorizon, uZenith,.165);
  float forward = max(0.,dot(-view,uSun));
  atmosphere += vec3(.35,.20,.09)*(1.-uNight)*pow(forward,4.);
  frag = vec4(mix(color,atmosphere,haze),1.);
}`;
