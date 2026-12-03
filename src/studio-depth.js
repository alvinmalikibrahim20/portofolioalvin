// Reproject the studio photograph with a soft silhouette depth map. The camera
// and the WebGL-free view share the same image, framing and motion inputs.
export function createDepthView(canvas, photo, depth) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' })
  if (!gl) return
  const program = gl.createProgram()
  const shaders = [], textures = []
  const buffer = gl.createBuffer()
  function dispose() {
    canvas.classList.remove('ready')
    textures.forEach(texture => gl.deleteTexture(texture))
    shaders.forEach(shader => gl.deleteShader(shader))
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
  }
  function shader(type, source) {
    const unit = gl.createShader(type)
    shaders.push(unit)
    gl.shaderSource(unit, source)
    gl.compileShader(unit)
    gl.attachShader(program, unit)
  }
  shader(gl.VERTEX_SHADER, `attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = vec2(position.x, -position.y) * 0.5 + 0.5;
      gl_Position = vec4(position, 0., 1.);
    }`)
  shader(gl.FRAGMENT_SHADER, `precision mediump float;
    uniform sampler2D photo, depth;
    uniform vec2 offset;
    varying vec2 uv;
    void main() {
      float z = texture2D(depth, uv).r;
      vec2 shifted = uv + offset * (z - 0.35);
      z = texture2D(depth, shifted).r;
      gl_FragColor = texture2D(photo, uv + offset * (z - 0.35));
    }`)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { dispose(); return }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
  for (const [index, source] of [photo, depth].entries()) {
    const texture = gl.createTexture()
    textures.push(texture)
    gl.activeTexture(gl.TEXTURE0 + index)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE)
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.uniform1i(gl.getUniformLocation(program, index ? 'depth' : 'photo'), index)
  }
  const offset = gl.getUniformLocation(program, 'offset')
  return {
    draw(x, y, width, height) {
      if (gl.isContextLost()) { canvas.classList.remove('ready'); return }
      const ratio = Math.min(devicePixelRatio, 1.5, photo.naturalWidth / width)
      const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
        gl.viewport(0, 0, w, h)
      }
      gl.uniform2f(offset, x * 0.018, y * 0.013)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      canvas.classList.add('ready')
    },
    dispose,
  }
}
