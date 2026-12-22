/**
 * Draws video frames into a canvas with WebGL and applies a 4x5 colour matrix
 * in the fragment shader: rgba' = clamp(M * rgba + offset, 0, 1), on the
 * sRGB values, as an SVG feColorMatrix with colorInterpolationFilters="sRGB".
 */
import { colorMatrixUniforms } from "../shared/colorMatrix";

const VERTEX_SHADER = `
attribute vec2 position;
varying vec2 texCoord;
void main() {
  texCoord = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `
precision highp float;
varying vec2 texCoord;
uniform sampler2D frame;
uniform mat4 colorMatrix;
uniform vec4 colorOffset;
void main() {
  vec4 color = texture2D(frame, texCoord);
  gl_FragColor = clamp(colorMatrix * color + colorOffset, 0.0, 1.0);
}`;

export class ColorGradeRenderer {
  private readonly gl: WebGLRenderingContext;
  private readonly program: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly texture: WebGLTexture;
  private readonly matrixLocation: WebGLUniformLocation | null;
  private readonly offsetLocation: WebGLUniformLocation | null;

  /** Returns null if the canvas gives no WebGL context or the shaders fail. */
  static create(canvas: HTMLCanvasElement): ColorGradeRenderer | null {
    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    try {
      return new ColorGradeRenderer(gl);
    } catch {
      return null;
    }
  }

  private constructor(gl: WebGLRenderingContext) {
    this.gl = gl;
    const program = gl.createProgram();
    if (!program) throw new Error("No WebGL program");
    const shaders = [compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER), compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)];
    for (const shader of shaders) gl.attachShader(program, shader);
    gl.linkProgram(program);
    for (const shader of shaders) gl.deleteShader(shader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Link failed");
    this.program = program;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    if (!buffer) throw new Error("No WebGL buffer");
    this.buffer = buffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const texture = gl.createTexture();
    if (!texture) throw new Error("No WebGL texture");
    this.texture = texture;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program, "frame"), 0);
    this.matrixLocation = gl.getUniformLocation(program, "colorMatrix");
    this.offsetLocation = gl.getUniformLocation(program, "colorOffset");
  }

  /**
   * Draws the current frame of the video with the matrix. Sets the canvas size
   * to the video size. Returns false if the video has no frame yet.
   */
  draw(video: HTMLVideoElement, matrix: number[]): boolean {
    const { gl } = this;
    if (gl.isContextLost() || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return false;
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (width === 0 || height === 0) return false;
    const canvas = gl.canvas as HTMLCanvasElement;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    const uniforms = colorMatrixUniforms(matrix);
    gl.uniformMatrix4fv(this.matrixLocation, false, uniforms.matrix);
    gl.uniform4fv(this.offsetLocation, uniforms.offset);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  /** Frees the GL objects. */
  dispose(): void {
    const { gl } = this;
    gl.deleteTexture(this.texture);
    gl.deleteBuffer(this.buffer);
    gl.deleteProgram(this.program);
  }
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("No WebGL shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "Compile failed");
  return shader;
}
