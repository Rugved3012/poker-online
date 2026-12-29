import {
  AdditiveBlending,
  Color,
  DepthTexture,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  type IUniform,
  type Object3D,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three'

/**
 * The lens and the film: soft contact shadows where things touch, a background that falls out of focus,
 * light that glows, and the colours of a night scene. The room is first drawn with its full range of
 * brightness, then developed here in a few small steps.
 */
const VERT = `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const HEAD = `precision highp float; in vec2 vUv; out vec4 o;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`
const DEPTH = `uniform sampler2D tDepth; uniform vec2 clip; uniform vec2 slope;
float viewZ(vec2 uv){ float d = textureLod(tDepth, uv, 0.0).x; return clip.x * clip.y / ((clip.y - clip.x) * d - clip.y); }
vec3 viewAt(vec2 uv){ float z = viewZ(uv); return vec3((uv * 2.0 - 1.0) * slope * -z, z); }`

type U = Record<string, IUniform>
const pass = (frag: string, uniforms: U) => new ShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader: HEAD + frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false })

export class Lens {
  private film: WebGLRenderTarget
  private ao: [WebGLRenderTarget, WebGLRenderTarget]
  private soft: [WebGLRenderTarget, WebGLRenderTarget]
  private glow: WebGLRenderTarget[] = []
  private quad: Mesh
  private flat = new Scene()
  private eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private common = { tDepth: { value: null as Texture | null }, clip: { value: new Vector2() }, slope: { value: new Vector2() } }
  private mAo: ShaderMaterial
  private mAoBlur: ShaderMaterial
  private mFar: ShaderMaterial
  private mBokeh: ShaderMaterial
  private mDown: ShaderMaterial
  private mUp: ShaderMaterial
  private mFinal: ShaderMaterial
  /** Distance in metres where the background starts to soften, and where it is fully soft. */
  focus = { from: 2.6, to: 4.4 }
  /** Turned off one after the other on devices that cannot keep up. */
  use = { ao: true, blur: true }

  constructor(
    private gl: WebGLRenderer,
    opt: { samples: number; ao: boolean; blur: boolean },
  ) {
    this.use = { ao: opt.ao, blur: opt.blur }
    const half = (filter: typeof LinearFilter | typeof NearestFilter = LinearFilter) => new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: filter, magFilter: filter })
    const depth = new DepthTexture(1, 1, UnsignedIntType)
    depth.minFilter = depth.magFilter = NearestFilter
    this.film = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: opt.samples, depthTexture: depth })
    this.common.tDepth.value = depth
    this.ao = [half(), half()]
    this.soft = [half(), half()]
    for (let i = 0; i < 5; i++) this.glow.push(half())
    const px = () => ({ value: new Vector2() })
    this.mAo = pass(
      `${DEPTH} uniform vec2 px; uniform float seed;
      void main(){
        vec3 p = viewAt(vUv);
        if (-p.z > 5.0) { o = vec4(1.0, -p.z, 0.0, 1.0); return; }
        // The surface direction from the nearer neighbours, so edges stay clean.
        vec3 r = viewAt(vUv + vec2(px.x, 0.0)), l = viewAt(vUv - vec2(px.x, 0.0)), t = viewAt(vUv + vec2(0.0, px.y)), b = viewAt(vUv - vec2(0.0, px.y));
        vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l;
        vec3 dy = abs(t.z - p.z) < abs(p.z - b.z) ? t - p : p - b;
        vec3 n = normalize(cross(dx, dy));
        float turn = ign(gl_FragCoord.xy) * 6.28318;
        float sum = 0.0;
        // Two sizes: a tight one for contact under hands, chips and cards, a wide one for folds and laps.
        for (int i = 0; i < 18; i++) {
          float k = (float(i) + 0.5) / 18.0;
          float R = i % 3 == 0 ? 0.30 : 0.075;
          float a = float(i) * 2.399963 + turn;
          vec2 at = vUv + vec2(cos(a), sin(a)) * sqrt(k) * R / (slope * -p.z) * 0.5;
          vec3 d = viewAt(at) - p;
          float len = length(d);
          float hit = max(0.0, dot(n, d) / max(len, 1e-4) - 0.07);
          sum += hit * smoothstep(R * 1.6, R * 0.25, len) * (i % 3 == 0 ? 0.9 : 1.15);
        }
        o = vec4(clamp(1.0 - sum / 18.0 * 2.5, 0.0, 1.0), -p.z, 0.0, 1.0);
      }`,
      { ...this.common, px: px(), seed: { value: 0 } },
    )
    this.mAoBlur = pass(
      `uniform sampler2D t; uniform vec2 dir;
      void main(){
        vec2 c = textureLod(t, vUv, 0.0).xy; float s = c.x, w = 1.0;
        for (int i = 1; i <= 4; i++) for (int k = -1; k <= 1; k += 2) {
          vec2 q = textureLod(t, vUv + dir * float(i * k), 0.0).xy;
          float g = exp(-float(i * i) * 0.11) * smoothstep(0.045, 0.0, abs(q.y - c.y)); s += q.x * g; w += g; }
        o = vec4(s / w, c.y, 0.0, 1.0);
      }`,
      { t: { value: null }, dir: px() },
    )
    this.mFar = pass(
      `${DEPTH} uniform sampler2D t; uniform vec2 focus; uniform vec2 px;
      void main(){
        float k = smoothstep(focus.x, focus.y, -viewZ(vUv));
        vec3 c = vec3(0.0); float w = 0.0;
        for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
          vec2 u = vUv + (vec2(float(x), float(y)) - 0.5) * px * 2.0;
          float f = smoothstep(focus.x, focus.y, -viewZ(u)) + 1e-4; c += min(textureLod(t, u, 0.0).rgb, 14.0) * f; w += f; }
        o = vec4(c / w * k, k);
      }`,
      { ...this.common, t: { value: null }, focus: { value: new Vector2() }, px: px() },
    )
    this.mBokeh = pass(
      `uniform sampler2D t; uniform vec2 px; uniform float size;
      void main(){
        vec4 s = vec4(0.0); float w = 0.0; float turn = ign(gl_FragCoord.xy) * 6.28318;
        for (int i = 0; i < 40; i++) {
          float r = sqrt((float(i) + 0.5) / 40.0), a = float(i) * 2.399963 + turn;
          vec4 c = textureLod(t, vUv + vec2(cos(a), sin(a)) * r * size * px, 0.0);
          // Bright points become round discs, as in a real lens.
          float b = 1.0 + 2.2 * smoothstep(0.35, 3.0, max(c.r, c.g)) + r * 0.25; s += c * b; w += b; }
        o = s / w;
      }`,
      { t: { value: null }, px: px(), size: { value: 7 } },
    )
    this.mDown = pass(
      `uniform sampler2D t; uniform vec2 px; uniform float first;
      void main(){
        vec3 c = textureLod(t, vUv, 0.0).rgb * 4.0;
        c += textureLod(t, vUv + px * vec2(1, 1), 0.0).rgb + textureLod(t, vUv + px * vec2(-1, 1), 0.0).rgb + textureLod(t, vUv + px * vec2(1, -1), 0.0).rgb + textureLod(t, vUv - px, 0.0).rgb;
        c /= 8.0;
        if (first > 0.5) { c = min(c, 9.0); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.55, 1.9, l); }
        o = vec4(c, 1.0);
      }`,
      { t: { value: null }, px: px(), first: { value: 0 } },
    )
    this.mUp = pass(
      `uniform sampler2D t; uniform vec2 px;
      void main(){
        vec3 c = vec3(0.0);
        c += textureLod(t, vUv + px * vec2(-1, 0), 0.0).rgb * 2.0 + textureLod(t, vUv + px * vec2(1, 0), 0.0).rgb * 2.0 + textureLod(t, vUv + px * vec2(0, 1), 0.0).rgb * 2.0 + textureLod(t, vUv + px * vec2(0, -1), 0.0).rgb * 2.0;
        c += textureLod(t, vUv + px, 0.0).rgb + textureLod(t, vUv - px, 0.0).rgb + textureLod(t, vUv + px * vec2(1, -1), 0.0).rgb + textureLod(t, vUv + px * vec2(-1, 1), 0.0).rgb;
        o = vec4(c / 12.0, 1.0);
      }`,
      { t: { value: null }, px: px() },
    )
    this.mFinal = pass(
      `${DEPTH} uniform sampler2D t, tAo, tSoft, tGlow; uniform vec2 focus, aoPx; uniform float hasAo, hasSoft, time, exposure, warmth; uniform vec3 shade;
      vec3 film(vec3 x){
        // Filmic curve with a deep toe and a long, gentle shoulder.
        x = max(vec3(0.0), x); return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      void main(){
        vec2 q = vUv - 0.5;
        vec3 c = textureLod(t, vUv, 0.0).rgb;
        // Colour fringes at the very edge of the glass.
        float e = dot(q, q);
        c.r = textureLod(t, vUv - q * e * 0.0045, 0.0).r; c.b = textureLod(t, vUv + q * e * 0.0045, 0.0).b;
        float z = -viewZ(vUv);
        if (hasAo > 0.5) {
          // The half-size shadows are put back with regard to depth, so they do not bleed over edges.
          float s = 0.0, w = 1e-4;
          for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
            vec2 a = textureLod(tAo, vUv + (vec2(float(x), float(y)) - 0.5) * aoPx, 0.0).xy;
            float g = 1.0 / (0.004 + abs(a.y - z)); s += a.x * g; w += g; }
          float ao = s / w; float l = dot(c, vec3(0.3, 0.6, 0.1));
          c *= mix(mix(shade, vec3(1.0), ao), vec3(1.0), smoothstep(1.2, 3.0, l)) * mix(1.0, ao, 0.35);
        }
        if (hasSoft > 0.5) { vec4 s = textureLod(tSoft, vUv, 0.0); float k = smoothstep(focus.x, focus.y, z); c = mix(c, s.rgb / max(s.a, 1e-3), smoothstep(0.02, 0.6, k)); }
        c += textureLod(tGlow, vUv, 0.0).rgb * vec3(0.105, 0.088, 0.070);
        c *= exposure * (1.0 - smoothstep(0.10, 0.62, e) * 0.62);
        c = film(c * vec3(1.0 + warmth * 0.05, 1.0, 1.0 - warmth * 0.09));
        // Night grade: shadows lean to cool brown, lights to gold, colours keep their strength.
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 0.94);
        c += (1.0 - smoothstep(0.0, 0.22, l)) * vec3(0.0022, 0.0014, 0.0022);
        c = mix(1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, c * 12.92, lessThanEqual(c, vec3(0.0031308)));
        float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        c += g * 0.017 * (1.0 - l * 0.7);
        o = vec4(c, 1.0);
      }`,
      { ...this.common, t: { value: null }, tAo: { value: null }, tSoft: { value: null }, tGlow: { value: null }, focus: { value: new Vector2() }, aoPx: px(), hasAo: { value: 0 }, hasSoft: { value: 0 }, time: { value: 0 }, exposure: { value: 1 }, warmth: { value: 0 }, shade: { value: new Color(0.16, 0.09, 0.06) } },
    )
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.mAo)
    this.quad.frustumCulled = false
    this.flat.add(this.quad)
  }

  resize(w: number, h: number) {
    const s = (t: WebGLRenderTarget, k: number) => t.setSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)))
    s(this.film, 1)
    for (const t of [...this.ao, ...this.soft]) s(t, 0.5)
    this.glow.forEach((t, i) => s(t, 0.5 ** (i + 1)))
    this.mBokeh.uniforms.size.value = (h / 1080) * 4.4
  }
  /** Makes the drawing programs for something before it appears, side by side and without a pause. */
  async prepare(what: Object3D, camera: PerspectiveCamera, world: Scene) {
    this.gl.setRenderTarget(this.film)
    const ready = this.gl.compileAsync(what, camera, world)
    this.gl.setRenderTarget(null)
    // Some drivers never report back. Then drawing simply starts, and the programs are finished on the way.
    await Promise.race([ready, new Promise((r) => setTimeout(r, 2500))])
  }

  private run(m: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = m
    this.gl.setRenderTarget(to)
    this.gl.render(this.flat, this.eye)
  }
  private texel(v: IUniform, t: WebGLRenderTarget) {
    ;(v.value as Vector2).set(1 / t.width, 1 / t.height)
  }

  draw(world: Scene, camera: PerspectiveCamera, exposure: number, time: number) {
    const gl = this.gl
    this.common.clip.value.set(camera.near, camera.far)
    const y = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom
    this.common.slope.value.set(y * camera.aspect, y)
    gl.setRenderTarget(this.film)
    gl.render(world, camera)
    const shadows = gl.shadowMap.autoUpdate
    gl.shadowMap.autoUpdate = false
    const picture = this.film.texture

    if (this.use.ao) {
      this.texel(this.mAo.uniforms.px, this.film)
      this.run(this.mAo, this.ao[0])
      const u = this.mAoBlur.uniforms
      u.t.value = this.ao[0].texture
      u.dir.value.set(1 / this.ao[0].width, 0)
      this.run(this.mAoBlur, this.ao[1])
      u.t.value = this.ao[1].texture
      u.dir.value.set(0, 1 / this.ao[0].height)
      this.run(this.mAoBlur, this.ao[0])
    }
    if (this.use.blur) {
      const u = this.mFar.uniforms
      u.t.value = picture
      u.focus.value.set(this.focus.from, this.focus.to)
      this.texel(u.px, this.film)
      this.run(this.mFar, this.soft[0])
      this.mBokeh.uniforms.t.value = this.soft[0].texture
      this.texel(this.mBokeh.uniforms.px, this.soft[0])
      this.run(this.mBokeh, this.soft[1])
    }
    const d = this.mDown.uniforms
    this.glow.forEach((t, i) => {
      const from = i ? this.glow[i - 1] : this.film
      d.t.value = from.texture
      d.first.value = i ? 0 : 1
      this.texel(d.px, from)
      this.run(this.mDown, t)
    })
    const up = this.mUp.uniforms
    // Going back up, each size is added onto the next larger one.
    gl.autoClear = false
    this.mUp.blending = AdditiveBlending
    for (let i = this.glow.length - 1; i > 0; i--) {
      up.t.value = this.glow[i].texture
      this.texel(up.px, this.glow[i])
      this.run(this.mUp, this.glow[i - 1])
    }
    gl.autoClear = true
    const f = this.mFinal.uniforms
    f.t.value = picture
    f.tAo.value = this.ao[0].texture
    f.tSoft.value = this.soft[1].texture
    f.tGlow.value = this.glow[0].texture
    f.focus.value.set(this.focus.from, this.focus.to)
    this.texel(f.aoPx, this.ao[0])
    f.hasAo.value = this.use.ao ? 1 : 0
    f.hasSoft.value = this.use.blur ? 1 : 0
    f.time.value = time
    f.exposure.value = exposure
    this.run(this.mFinal, null)
    gl.shadowMap.autoUpdate = shadows
  }
  dispose() {
    for (const t of [this.film, ...this.ao, ...this.soft, ...this.glow]) t.dispose()
    this.film.depthTexture?.dispose()
  }
}
