import {skyVertex} from './shaders.mjs';

// The opaque scene reserves values above nominal white for glints and emitters.
// Extract before averaging so small windows survive quarter-size reduction.
const screen = `#version 300 es
precision highp float;
in vec2 vScreen;
out vec4 frag;
uniform vec2 uPixel;
uniform sampler2D uImage;
const vec3 LUMA = vec3(.213,.715,.072);
vec3 scene(vec2 at) { return 1.5*texture(uImage,at).rgb; }
`;
const highlights = screen + `
uniform float uEvening;
vec3 glow(vec2 at) {
  vec3 c = scene(at);
  float power = dot(c,LUMA) * .66 + max(max(c.r,c.g),c.b) * .34;
  float lift = smoothstep(.81 - uEvening * .34, 1.11, power);
  return min(vec3(1.),c*c*.73)*lift;
}
void main() {
  vec2 uv = vScreen * .5 + .5;
  vec2 a = uPixel, b = vec2(a.x,-a.y);
  frag = vec4(.25 * (glow(uv-a)+glow(uv+a)+glow(uv-b)+glow(uv+b)),1.);
}`;

// Bilinear taps implement a separable nine-sample Gaussian at reduced cost.
const diffusion = screen + `
void main() {
  vec2 uv = vScreen * .5 + .5;
  vec2 a = uPixel * 1.384615, b = uPixel * 3.230769;
  vec3 light = texture(uImage,uv).rgb * .227027;
  light += .316216 * (texture(uImage,uv-a).rgb + texture(uImage,uv+a).rgb);
  light += .070270 * (texture(uImage,uv-b).rgb + texture(uImage,uv+b).rgb);
  frag = vec4(light, 1.);
}`;

const finish = screen + `
uniform sampler2D uLight;
uniform float uNight, uDusk;
// Narkowicz's ACES filmic fit. The authored palette is display-referred,
// so recover approximate linear light before the fit and encode it once.
vec3 film(vec3 c) {
  vec3 square = c*c;
  vec3 x = .58*square + .065*c + .46*square*square*square;
  return sqrt((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14));
}
void main() {
  vec2 uv = vScreen * .5 + .5;
  vec3 c = scene(uv);
  vec3 glow = texture(uLight, uv).rgb;
  // Bring colored light from signs, lamps and windows into their surroundings
  // before compressing highlights. Text and controls live outside the canvas.
  c += vec3(1.,.95,.9)*glow*(.095+.17*uDusk+.78*uNight);
  float y = dot(c,LUMA);
  float toe = 1. - smoothstep(.04,.5,y);
  float shoulder = smoothstep(.57,.97,y);
  c += vec3(-.005,.007,.024) * toe + .023*toe*uNight;
  c += vec3(.029,.007,-.013) * shoulder * uDusk;
  c = film(max(vec3(0.),c));
  c = mix(vec3(dot(c,LUMA)),c,.965);
  float radius = dot(vScreen,vScreen) * .5;
  c *= 1. - .108 * radius * radius;
  // Stable, sub-code-value dither avoids both gradient bands and temporal noise.
  float noise = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  frag = vec4(c + (noise-.5)/255.,1.);
}`;

/** Keep the main view's native multisample resolve. The GPU copies the resolved
 * color into a texture once. No pixels cross the CPU boundary. A pair of small
 * targets handles diffusion. UI, captions and the mirrored mesh bypass it. */
export function createPost(gl, program) {
  const passes = [], textures = [], buffers = [];
  const opaque = gl.getContextAttributes()?.alpha === false;
  const drawTo = (framebuffer, width, height) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, width, height);
  };
  function destroy() {
    for (const pass of passes) gl.deleteProgram(pass.program);
    for (const texture of textures) gl.deleteTexture(texture);
    for (const buffer of buffers) gl.deleteFramebuffer(buffer);
    passes.length = textures.length = buffers.length = 0;
  }

  function allocate(texture, width, height, framebuffer) {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Copying RGB from an opaque drawing buffer into RGBA is invalid in WebGL.
    const rgb = opaque && !framebuffer;
    gl.texImage2D(gl.TEXTURE_2D, 0, rgb ? gl.RGB8 : gl.RGBA8, width, height,
      0, rgb ? gl.RGB : gl.RGBA, gl.UNSIGNED_BYTE, null);
    if (framebuffer) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw Error('Bay diffusion buffer unavailable.');
      }
    }
  }

  try {
    for (const source of [highlights, diffusion, finish]) {
      passes.push(program(gl, skyVertex, source));
      textures.push(gl.createTexture());
    }
    for (let i = 0; i < 2; i++) buffers.push(gl.createFramebuffer());
    if (textures.includes(null) || buffers.includes(null)) throw Error('Bay post-processing allocation failed.');
  } catch (error) {
    destroy();
    throw error;
  }

  const [bright, blur, grade] = passes;
  const [scene, light, temp] = textures;
  let w = 0, h = 0, bw, bh;
  function begin(width, height) {
    if (w !== width || h !== height) {
      bw = Math.ceil(width/4);
      bh = Math.ceil(height/4);
      gl.activeTexture(gl.TEXTURE2);
      allocate(scene, width, height);
      allocate(light, bw, bh, buffers[0]);
      allocate(temp, bw, bh, buffers[1]);
      gl.activeTexture(gl.TEXTURE0);
      w = width;
      h = height;
    }
    drawTo(null, w, h);
  }

  function diffuse(source, target, dx, dy) {
    drawTo(target, bw, bh);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.uniform2f(blur.uniforms.uPixel, dx, dy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function composite({dusk, night}) {
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, scene);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    drawTo(buffers[0], bw, bh);
    gl.useProgram(bright.program);
    gl.uniform1i(bright.uniforms.uImage, 2);
    gl.uniform1f(bright.uniforms.uEvening, night + dusk * .4);
    gl.uniform2f(bright.uniforms.uPixel, 1/w, 1/h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(blur.program);
    gl.uniform1i(blur.uniforms.uImage, 2);
    diffuse(light, buffers[1], 1/bw, 0);
    diffuse(temp, buffers[0], 0, 1/bh);

    drawTo(null, w, h);
    gl.bindTexture(gl.TEXTURE_2D, scene);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, light);
    gl.useProgram(grade.program);
    gl.uniform1i(grade.uniforms.uImage, 2);
    gl.uniform1i(grade.uniforms.uLight, 3);
    gl.uniform1f(grade.uniforms.uDusk, dusk);
    gl.uniform1f(grade.uniforms.uNight, night);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
  }
  return {begin, finish: composite, destroy};
}
