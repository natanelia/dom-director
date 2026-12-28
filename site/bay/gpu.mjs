import {cameraBasis, sunlight} from './projection.mjs';
import {QUAY_SIZE, QUAY_SPACING, quayLighting} from './world.mjs';
import {createPost} from './post.mjs';
import {meshVertex, meshFragment, skyVertex, waterFragment, shadowVertex, shadowFragment,
  reliefVertex, reliefFragment} from './shaders.mjs';

// XYZ and the face normal keep full Float32 precision. The last eight bytes
// store authored RGB, material number and two window pitches in centimetres.
const stride = 32;
const materials = ['solid','glass','lit','park','road','light','roof','facade','steel','pool'];

function faceNormal([a,b,c]) {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
  const l = c[0] - a[0], m = c[1] - a[1], n = c[2] - a[2];
  const normal = [y*n - z*m, z*l - x*n, x*m - y*l];
  const inv = 1 / (Math.hypot(...normal) || 1);
  return normal.map(x => x * inv);
}

function pitchCm(metres) {
  const cm = Math.round(metres * 100);
  if (cm <= 0 || cm > 65535 || Math.abs(cm / 100 - metres) > 1e-6 || !Number.isFinite(cm)) {
    throw RangeError('Window pitch must be expressible in centimetres');
  }
  return cm;
}

/** Share vertices inside each polygon. Keep hard edges between adjacent faces. */
export function packGeometry(faces, reuse) {
  let vertices = 0;
  for (const {points} of faces) vertices += points.length;
  const count = (vertices - 2 * faces.length) * 3;
  // WebGL reserves 0xffff for primitive restart in the 16-bit format.
  const Index = vertices <= 65535 ? Uint16Array : Uint32Array;
  const data = reuse?.data.length >= vertices*stride ? reuse.data : new Uint8Array(vertices*stride);
  const indices = reuse?.indices instanceof Index && reuse.indices.length >= count
    ? reuse.indices : new Index(count);
  const floats = new Float32Array(data.buffer), shorts = new Uint16Array(data.buffer);
  let first = 0, cursor = 0;
  for (const {points, color, kind = 'solid', pitch} of faces) {
    const [nx,ny,nz] = faceNormal(points);
    const rgb = parseInt(color.slice(1),16);
    const material = materials.indexOf(kind);
    if (material < 0) throw Error('Unknown bay material ' + kind);
    const dx = pitch ? pitchCm(pitch[0]) : kind === 'facade' ? 400 : 320;
    const dy = pitch ? pitchCm(pitch[1]) : 350;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], offset = (first+i)*stride, f = offset/4;
      floats[f] = p[0]; floats[f+1] = p[1]; floats[f+2] = p[2];
      floats[f+3] = nx; floats[f+4] = ny; floats[f+5] = nz;
      data[offset+24] = rgb >> 16; data[offset+25] = rgb >> 8;
      data[offset+26] = rgb; data[offset+27] = material;
      shorts[offset/2+14] = dx; shorts[offset/2+15] = dy;
    }
    for (let edge = 1; edge < points.length - 1; edge++) {
      indices[cursor++] = first;
      indices[cursor++] = first+edge;
      indices[cursor++] = first+edge+1;
    }
    first += points.length;
  }
  return {data, vertices, indices, count};
}

function program(gl, vertex, fragment) {
  const program = gl.createProgram();
  if (!program) throw Error('Bay program unavailable');
  const shader = (source, kind) => {
    const shader = gl.createShader(kind);
    if (!shader) throw Error('Bay shader unavailable');
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw Error('Bay shader failed to compile. ' + message);
    }
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  };
  try {
    shader(vertex,gl.VERTEX_SHADER);
    shader(fragment,gl.FRAGMENT_SHADER);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('Bay program could not link. ' + gl.getProgramInfoLog(program));
    const uniforms = {};
    const count = gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const {name} = gl.getActiveUniform(program,i);
      uniforms[name] = gl.getUniformLocation(program,name);
    }
    return {program, uniforms};
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}

function geometry(gl, own, faces) {
  const vao = own(gl.createVertexArray(),gl.deleteVertexArray);
  const buffer = own(gl.createBuffer(),gl.deleteBuffer);
  const elements = own(gl.createBuffer(),gl.deleteBuffer);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);
  function attribute(index, size, type, offset) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,size,type,false,stride,offset);
  }
  attribute(0,3,gl.FLOAT,0);
  attribute(1,3,gl.FLOAT,12);
  attribute(2,4,gl.UNSIGNED_BYTE,24);
  attribute(3,2,gl.UNSIGNED_SHORT,28);
  let count = 0, type, moving;
  function upload(mesh, usage) {
    count = mesh.count;
    type = mesh.indices instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
    if (!count) return;
    gl.bufferData(gl.ARRAY_BUFFER,mesh.data,usage,0,mesh.vertices*stride);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,usage,0,count);
  }
  if (faces.length) upload(packGeometry(faces),gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {
    update(faces) {
      if (!faces.length) { count = 0; return; }
      moving = packGeometry(faces,moving);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      upload(moving,gl.STREAM_DRAW);
    },
    draw() {
      if (!count) return;
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES,count,type,0);
    },
  };
}

function linearTexture(gl, own) {
  const texture = own(gl.createTexture(),gl.deleteTexture);
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  return texture;
}

// One tile for the whole bay. Wrap each octave before interpolation, then
// difference the periodic height field so normals also cross seams smoothly.
// RG stores signed slopes, B the roughness variation, A the focusing pattern.
export function surfaceMap(size = 256) {
  const height = new Float32Array(size*size);
  const data = new Uint8ClampedArray(size*size*4);
  let seed = 317;
  for (const [cells, amplitude] of [[4, .48], [8, .27], [16, .155], [32, .082], [64, .043]]) {
    const grid = new Float32Array(cells*cells);
    for (let i = 0; i < grid.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      grid[i] = seed / 4294967296 - .5;
    }
    const smooth = v => v*v*(3-2*v);
    for (let y = 0; y < size; y++) {
      const v = y*cells/size, j = Math.floor(v), b = smooth(v-j);
      const top = j*cells, bottom = ((j+1)%cells)*cells;
      for (let x = 0; x < size; x++) {
        const u = x*cells/size, i = Math.floor(u), a = smooth(u-i), next = (i+1)%cells;
        const p = (1-a)*grid[top+i] + a*grid[top+next];
        const q = (1-a)*grid[bottom+i] + a*grid[bottom+next];
        height[y*size+x] += amplitude * ((1-b)*p + b*q);
      }
    }
  }
  for (let y = 0; y < size; y++) {
    const top = ((y+size-1)%size)*size, bottom = ((y+1)%size)*size;
    for (let x = 0; x < size; x++) {
      const i = y*size+x, h = height[i];
      const l = height[y*size+(x+size-1)%size], r = height[y*size+(x+1)%size];
      const a = height[top+x], b = height[bottom+x];
      data[4*i] = 127.5 + (l-r)*size*9;
      data[4*i+1] = 127.5 + (a-b)*size*9;
      data[4*i+2] = 128 + h*398;
      // A bent contour breaks the light into bands. Modulate their strength
      // by local curvature to model focusing without tracing rays per frame.
      const ridge = Math.max(0,1-Math.abs(h + 2*(l-r+a-b))*19);
      data[4*i+3] = ridge*ridge*(152+Math.max(0,l+r+a+b-4*h)*18000);
    }
  }
  return new Uint8Array(data.buffer);
}

function createSurfaceMap(gl, own) {
  const size = 256;
  linearTexture(gl,own);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,surfaceMap(size));
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
}

// Project the static city from above once. MAX keeps both the highest roof
// and a separate low-land mask even where bridges cross the water.
function createRelief(gl, own, pass, city) {
  const texture = linearTexture(gl,own);
  const buffer = own(gl.createFramebuffer(),gl.deleteFramebuffer);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,QUAY_SIZE,QUAY_SIZE,0,gl.RG,gl.UNSIGNED_BYTE,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Relief buffer unavailable');
  gl.viewport(0,0,QUAY_SIZE,QUAY_SIZE);
  gl.clearColor(0,0,0,0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(pass.program);
  gl.uniform1f(pass.uniforms.uQuayScale,1/(QUAY_SIZE*QUAY_SPACING));
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendEquation(gl.MAX);
  city.draw();
  gl.disable(gl.BLEND);
  gl.blendEquation(gl.FUNC_ADD);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
}

// A single 4.5 MiB city depth texture serves the water, reflection and main
// passes. Keep the key above the skyline at dusk. The sunset tour and race
// stay below this elevation, so only a change of daylight rebuilds the map.
function createShadows(gl, own, pass) {
  const size = 1536;
  const depth = linearTexture(gl,own);
  const buffer = own(gl.createFramebuffer(),gl.deleteFramebuffer);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT16,size,size);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw Error('Shadow buffer unavailable');

  let previous;
  return {
    bind() {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D,depth);
      gl.activeTexture(gl.TEXTURE0);
    },
    update(sun,city) {
      const y = Math.max(.43,sun[1]);
      const x = Math.sign(sun[0])*Math.sqrt(1-y*y);
      if (x !== previous) {
        gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
        gl.viewport(0,0,size,size);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(pass.program);
        gl.uniform2f(pass.uniforms.uLight,x,y);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1.4,2);
        city.draw();
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        previous = x;
      }
      return [x,y];
    },
  };
}

function createReflection(gl, own) {
  const buffer = own(gl.createFramebuffer(),gl.deleteFramebuffer);
  const depth = own(gl.createRenderbuffer(),gl.deleteRenderbuffer);
  const color = linearTexture(gl,own);
  let w = 0, h = 0;
  return {
    begin(width,height) {
      const scale = Math.min(.42,640/Math.max(width,height));
      const x = Math.max(1,Math.round(width*scale)), y = Math.max(1,Math.round(height*scale));
      gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
      if (w !== x || h !== y) {
        gl.bindTexture(gl.TEXTURE_2D,color);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,x,y,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
        gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
        gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,x,y);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Reflection buffer unavailable');
        w = x; h = y;
      }
      gl.viewport(0,0,w,h);
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    bind() {
      gl.bindTexture(gl.TEXTURE_2D,color);
    },
  };
}

/** All passes use the supplied camera, game time, and light. */
export function createGPU(canvas, gl, world) {
  // Record each allocation as it succeeds so a later shader or attachment
  // failure releases even a partially initialized renderer.
  const cleanup = [];
  function own(handle, release) {
    if (!handle) throw Error('Bay graphics resource unavailable');
    cleanup.push(() => release.call(gl,handle));
    return handle;
  }
  function compile(vertex,fragment) {
    const result = program(gl,vertex,fragment);
    own(result.program,gl.deleteProgram);
    return result;
  }
  function destroy() {
    if (!cleanup.length) return;
    gl.useProgram(null);
    while (cleanup.length) cleanup.pop()();
  }
  let background, mesh, city, entities, shadows, reflection, post;
  try {
    gl.activeTexture(gl.TEXTURE0);
    background = compile(skyVertex,waterFragment);
    mesh = compile(meshVertex,meshFragment);
    city = geometry(gl,own,world.faces);
    entities = geometry(gl,own,[]);
    shadows = createShadows(gl,own,compile(shadowVertex,shadowFragment));
    reflection = createReflection(gl,own);
    // R8 is enough for a static field of bounced light. Keep it bound to
    // its own unit across reflection, water, the city and the post passes.
    gl.activeTexture(gl.TEXTURE4);
    linearTexture(gl,own);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,QUAY_SIZE,QUAY_SIZE,0,gl.RED,gl.UNSIGNED_BYTE,quayLighting(world.faces));
    gl.activeTexture(gl.TEXTURE5);
    createSurfaceMap(gl,own);
    gl.activeTexture(gl.TEXTURE6);
    createRelief(gl,own,compile(reliefVertex,reliefFragment),city);
    gl.activeTexture(gl.TEXTURE0);
    // Texture uploads and mipmap creation can fail independently of attachments.
    if (gl.getError() !== gl.NO_ERROR) throw Error('Bay lighting field unavailable.');
    post = createPost(gl,program);
    cleanup.push(() => post.destroy());
  } catch (error) {
    destroy();
    throw error;
  }
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.BLEND);
  gl.depthFunc(gl.LEQUAL);

  function draw(frame) {
    const {eye,forward,right,up,lens} = cameraBasis(frame);
    const {horizon,zenith,sun,night,dusk} = sunlight(frame.hour);
    const {width,height} = canvas;
    entities.update(frame.moving);
    gl.enable(gl.DEPTH_TEST);
    const light = shadows.update(sun,city);
    shadows.bind();
    function use({program,uniforms:u}) {
      gl.useProgram(program);
      gl.uniform3fv(u.uEye,eye);
      gl.uniform3fv(u.uForward,forward);
      gl.uniform3fv(u.uRight,right);
      gl.uniform3fv(u.uUp,up);
      gl.uniform1f(u.uLens,lens);
      gl.uniform1f(u.uAspect,width/height);
      gl.uniform3fv(u.uHorizon,horizon);
      gl.uniform3fv(u.uZenith,zenith);
      gl.uniform3fv(u.uSun,sun);
      gl.uniform1f(u.uNight,night);
      gl.uniform1f(u.uDusk,dusk);
      gl.uniform1f(u.uTime,frame.time);
      gl.uniform2fv(u.uLight,light);
      gl.uniform1i(u.uShadow,1);
      gl.uniform1i(u.uQuay,4);
      gl.uniform1i(u.uSurfaceMap,5);
      gl.uniform1i(u.uRelief,6);
      gl.uniform1f(u.uQuayScale,1/(QUAY_SIZE*QUAY_SPACING));
    }
    use(mesh);
    reflection.begin(width,height);
    gl.uniform1f(mesh.uniforms.uMirror,-1);
    city.draw(); entities.draw();

    // Only the main view goes through post-processing.
    post.begin(width,height);
    shadows.bind();
    reflection.bind();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    use(background);
    gl.uniform1i(background.uniforms.uReflection,0);
    gl.uniform1f(background.uniforms.uPower, frame.wake?.power ?? 0);
    if (frame.wake) gl.uniform4fv(background.uniforms.uBoat, frame.wake.pose);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(mesh.program);
    gl.uniform1f(mesh.uniforms.uMirror,1);
    city.draw(); entities.draw();
    post.finish({hour:frame.hour,night,dusk});
  }

  return {draw,destroy};
}
