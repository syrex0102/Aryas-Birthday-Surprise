import type { VideoFilterPrefs } from './videoFilterModel';

export interface WebGlBeautySession {
  updatePrefs: (prefs: VideoFilterPrefs, lowPower: boolean) => void;
  setMirrored: (mirrored: boolean) => void;
  destroy: () => void;
  usingWebGl: boolean;
}

const VERTEX_SHADER_SOURCE = `
  attribute vec2 a_position;
  attribute vec2 a_texCoord;
  uniform float u_mirror;
  varying vec2 v_texCoord;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
    float tx = u_mirror > 0.5 ? (1.0 - a_texCoord.x) : a_texCoord.x;
    v_texCoord = vec2(tx, a_texCoord.y);
  }
`;

// Real-time GPU fragment shader:
// - Evaluates YCbCr skin probability fairly across light, medium, olive, and deep skin tones.
// - Applies edge-preserving 9-tap bilateral smoothing ONLY where local contrast is gentle,
//   keeping eyes, eyebrows, eyelashes, lips, hair strands, and facial contours sharp.
// - Adds subtle warm radiance and low-light fill with highlight roll-off to avoid blowing out skin.
const FRAGMENT_SHADER_SOURCE = `
  precision mediump float;
  uniform sampler2D u_texture;
  uniform vec2 u_texelSize;
  uniform float u_smoothness;
  uniform float u_edgeSharpness;
  uniform float u_warmGlow;
  uniform float u_brightnessLift;
  uniform float u_skinMaskStrength;
  varying vec2 v_texCoord;

  float skinLikelihood(vec3 rgb) {
    float y  = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
    float cb = 0.5 + (-0.168736 * rgb.r - 0.331264 * rgb.g + 0.5 * rgb.b);
    float cr = 0.5 + (0.5 * rgb.r - 0.418688 * rgb.g - 0.081312 * rgb.b);

    float cbMask = smoothstep(0.28, 0.33, cb) * (1.0 - smoothstep(0.49, 0.54, cb));
    float crMask = smoothstep(0.51, 0.55, cr) * (1.0 - smoothstep(0.68, 0.73, cr));
    float lumaOk = smoothstep(0.06, 0.14, y);
    float chromaWarm = smoothstep(-0.01, 0.05, rgb.r - rgb.b);
    return clamp(cbMask * crMask * lumaOk * chromaWarm, 0.0, 1.0);
  }

  void main() {
    vec3 center = texture2D(u_texture, v_texCoord).rgb;
    float centerLuma = dot(center, vec3(0.299, 0.587, 0.114));
    float skinMask = mix(1.0, skinLikelihood(center), u_skinMaskStrength);

    vec2 stepUv = u_texelSize * 1.45;
    float sigmaEdge = mix(0.20, 0.045, clamp(u_edgeSharpness, 0.0, 1.0));
    float invTwoSigmaSq = 1.0 / (2.0 * sigmaEdge * sigmaEdge);

    vec3 accum = center;
    float weightSum = 1.0;

    for (int dx = -1; dx <= 1; dx++) {
      for (int dy = -1; dy <= 1; dy++) {
        if (dx == 0 && dy == 0) continue;
        vec2 offset = vec2(float(dx), float(dy)) * stepUv;
        vec3 sampleColor = texture2D(u_texture, clamp(v_texCoord + offset, 0.0, 1.0)).rgb;
        float sampleLuma = dot(sampleColor, vec3(0.299, 0.587, 0.114));
        float lumaDiff = sampleLuma - centerLuma;
        float edgeWeight = exp(-(lumaDiff * lumaDiff) * invTwoSigmaSq);
        float spatialWeight = (dx == 0 || dy == 0) ? 0.75 : 0.45;
        float w = edgeWeight * spatialWeight;
        accum += sampleColor * w;
        weightSum += w;
      }
    }

    vec3 smoothed = accum / max(weightSum, 0.0001);
    vec3 blended = mix(center, smoothed, clamp(u_smoothness, 0.0, 0.85) * skinMask);

    // Gentle shadow/midtone lift and warm tone balance without clipping highlights
    float highlightProtect = 1.0 - smoothstep(0.68, 0.96, centerLuma);
    vec3 warmed = blended + vec3(0.045, 0.020, -0.010) * (u_warmGlow * skinMask * highlightProtect);
    vec3 lifted = warmed + vec3(u_brightnessLift * 0.14) * highlightProtect;

    gl_FragColor = vec4(clamp(lifted, 0.0, 1.0), 1.0);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Starts a requestVideoFrameCallback-driven WebGL beauty render loop onto `canvas`.
 * Returns null cleanly if WebGL is unsupported so callers can fall back to lightweight CSS curves.
 */
export function startWebGlBeautyProcessor(params: {
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  initialPrefs: VideoFilterPrefs;
  lowPower: boolean;
  mirrored?: boolean;
}): WebGlBeautySession | null {
  const { video, canvas } = params;
  const gl =
    (canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: params.lowPower ? 'low-power' : 'high-performance',
    }) as WebGLRenderingContext | null) ??
    (canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
    }) as WebGLRenderingContext | null);

  if (!gl) return null;

  const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return null;
  }
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const posBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const texBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, texBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]),
    gl.STATIC_DRAW,
  );

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const aPos = gl.getAttribLocation(program, 'a_position');
  const aTex = gl.getAttribLocation(program, 'a_texCoord');
  const uMirror = gl.getUniformLocation(program, 'u_mirror');
  const uTexelSize = gl.getUniformLocation(program, 'u_texelSize');
  const uSmoothness = gl.getUniformLocation(program, 'u_smoothness');
  const uEdgeSharpness = gl.getUniformLocation(program, 'u_edgeSharpness');
  const uWarmGlow = gl.getUniformLocation(program, 'u_warmGlow');
  const uBrightnessLift = gl.getUniformLocation(program, 'u_brightnessLift');
  const uSkinMaskStrength = gl.getUniformLocation(program, 'u_skinMaskStrength');

  let currentPrefs = params.initialPrefs;
  let currentLowPower = params.lowPower;
  let isMirrored = Boolean(params.mirrored);
  let destroyed = false;
  let rafHandle: number | null = null;
  let rvfcHandle: number | null = null;

  const renderFrame = () => {
    if (destroyed) return;
    const vw = video.videoWidth || 0;
    const vh = video.videoHeight || 0;
    if (vw > 0 && vh > 0 && video.readyState >= 2) {
      if (canvas.width !== vw || canvas.height !== vh) {
        canvas.width = vw;
        canvas.height = vh;
        gl.viewport(0, 0, vw, vh);
      }

      gl.useProgram(program);

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, texBuffer);
      gl.enableVertexAttribArray(aTex);
      gl.vertexAttribPointer(aTex, 2, gl.FLOAT, false, 0, 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

      const cap = currentPrefs.naturalSkin ? 0.72 : 0.92;
      const powerFactor = currentLowPower ? 0.72 : 1.0;
      gl.uniform1f(uMirror, isMirrored ? 1.0 : 0.0);
      gl.uniform2f(uTexelSize, 1.0 / vw, 1.0 / vh);
      gl.uniform1f(uSmoothness, currentPrefs.enabled ? currentPrefs.softness * cap * powerFactor : 0.0);
      gl.uniform1f(uEdgeSharpness, currentPrefs.naturalSkin ? 0.88 : 0.72);
      gl.uniform1f(uWarmGlow, currentPrefs.enabled ? currentPrefs.glow * cap * powerFactor : 0.0);
      gl.uniform1f(uBrightnessLift, currentPrefs.enabled ? currentPrefs.brightness * powerFactor : 0.0);
      gl.uniform1f(uSkinMaskStrength, currentPrefs.naturalSkin ? 0.92 : 0.75);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    scheduleNext();
  };

  const videoAny = video as HTMLVideoElement & {
    requestVideoFrameCallback?: (cb: () => void) => number;
    cancelVideoFrameCallback?: (id: number) => void;
  };

  const scheduleNext = () => {
    if (destroyed) return;
    if (typeof videoAny.requestVideoFrameCallback === 'function') {
      rvfcHandle = videoAny.requestVideoFrameCallback(() => {
        rvfcHandle = null;
        renderFrame();
      });
    } else {
      rafHandle = requestAnimationFrame(() => {
        rafHandle = null;
        renderFrame();
      });
    }
  };

  scheduleNext();

  return {
    usingWebGl: true,
    updatePrefs: (prefs, lowPower) => {
      currentPrefs = prefs;
      currentLowPower = lowPower;
    },
    setMirrored: (mirrored) => {
      isMirrored = mirrored;
    },
    destroy: () => {
      destroyed = true;
      if (rvfcHandle !== null && typeof videoAny.cancelVideoFrameCallback === 'function') {
        videoAny.cancelVideoFrameCallback(rvfcHandle);
        rvfcHandle = null;
      }
      if (rafHandle !== null) {
        cancelAnimationFrame(rafHandle);
        rafHandle = null;
      }
      if (texture) gl.deleteTexture(texture);
      if (posBuffer) gl.deleteBuffer(posBuffer);
      if (texBuffer) gl.deleteBuffer(texBuffer);
      gl.deleteProgram(program);
    },
  };
}
