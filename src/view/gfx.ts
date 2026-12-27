// The picture pipeline: sprites -> lights -> materials -> weather -> glow -> screen.
// Everything is drawn at a small fixed pixel size and enlarged by a whole number.
import * as THREE from 'three';
import type { Rect, Surf } from './paint';
const { ShaderMaterial, GLSL3, Mesh, Scene, Camera, InstancedBufferGeometry, InstancedBufferAttribute, BufferAttribute, WebGLRenderTarget, DataTexture, Vector2, Color } = THREE;

const PLACE = `uniform vec2 uCam, uView; vec4 place(vec2 p){ return vec4(((p-uCam)/uView*2.-1.)*vec2(1.,-1.),0.,1.); }`;
const NOISE = `float hash(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }`;
const quad = () => { const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]); return g; };
const tex = (data: Uint8Array, w: number, h: number) => { const t = new DataTexture(data, w, h); t.needsUpdate = true; return t; };
const add = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
const flat = { depthTest: false, depthWrite: false, blending: THREE.NoBlending } as const;

type Uniforms = Record<string, { value: any }>;
type Target = THREE.WebGLRenderTarget;

/** One light. ext 1 = outdoors (barely enters rooms); clip keeps a lamp inside its room. */
export interface Light { x: number; y: number; z: number; r: number; c: string; k: number; group: number; seg: [number, number]; clip: number[]; ext: number }
export interface Sheet { begin(): void; put(x: number, y: number, uv: Rect, flip?: number, k?: number): void; end(): void }
export interface LampField { begin(): void; put(l: Light, k: number, x?: number, y?: number): void; end(): void; readonly n: number }

export class Gfx {
  r: THREE.WebGLRenderer; cam: THREE.Camera; u: Uniforms; scale = 1; private order = 0;
  g: Target; light: Target; lit: Target; out: Target; blooms: Target[][];
  sprites: THREE.Scene; lamps: THREE.Scene; fx: THREE.Scene; full: THREE.Scene; fullMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  rain!: THREE.InstancedBufferGeometry; splash!: THREE.InstancedBufferGeometry;
  private steamAt!: THREE.InstancedBufferAttribute; private steamGeo!: THREE.InstancedBufferGeometry;
  mLit!: THREE.ShaderMaterial; mBlur!: THREE.ShaderMaterial; mOut!: THREE.ShaderMaterial; mBlit!: THREE.ShaderMaterial;
  constructor(canvas: HTMLCanvasElement) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.r.autoClear = false; this.r.info.autoReset = false; this.cam = new Camera();
    this.u = { uCam: { value: new Vector2() }, uView: { value: new Vector2(640, 360) }, uTime: { value: 0 }, uPower: { value: new Float32Array(64).fill(1) }, uWet: { value: 0 }, uRain: { value: 0 }, uWind: { value: .16 }, uFlash: { value: 0 },
      uAmb: { value: new Color() }, uSkyA: { value: new Color() }, uSkyB: { value: new Color() }, uHaze: { value: new Color() }, uFog: { value: .5 }, uStars: { value: 0 }, uSea: { value: 468 }, uLid: { value: 1 }, uSun: { value: 0 }, uDrop: { value: new Color(1, 1, 1) },
      uLidY: { value: 0 }, uMidX: { value: 640 }, uPier: { value: new Vector2(0, 1) }, uRoof: { value: new THREE.Vector3(0, 1, 0) } };
    const rt = (o: THREE.RenderTargetOptions = {}) => new WebGLRenderTarget(8, 8, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false, ...o });
    const half = { type: THREE.HalfFloatType };
    this.g = rt({ count: 3 }); this.light = rt({ count: 2, ...half }); this.lit = rt(half); this.out = rt();
    this.blooms = [0, 1, 2].map(() => [0, 1].map(() => rt({ ...half, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })));
    this.sprites = new Scene(); this.lamps = new Scene(); this.fx = new Scene(); this.full = new Scene();
    this.fullMesh = new Mesh(quad(), new ShaderMaterial()); this.fullMesh.geometry.instanceCount = 1; this.fullMesh.frustumCulled = false; this.full.add(this.fullMesh);
    this.passes();
  }
  mat(vs: string, fs: string, uniforms: Uniforms = {}, o: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial { return new ShaderMaterial({ glslVersion: GLSL3, vertexShader: PLACE + vs, fragmentShader: 'precision highp float; precision highp int;' + fs, uniforms: { ...this.u, ...uniforms }, side: THREE.DoubleSide, ...o }); }
  mesh(scene: THREE.Scene, geo: THREE.InstancedBufferGeometry, mat: THREE.ShaderMaterial, n: number): THREE.InstancedBufferGeometry { const m = new Mesh(geo, mat); geo.instanceCount = n; m.frustumCulled = false; m.renderOrder = this.order++; scene.add(m); return geo; }

  // A sheet of sprites. Each instance: position, sheet rectangle, mirror flag.
  sheet(surf: Surf, max = 1, par = 1, flag = 0, parY = par): Sheet {
    const g = quad(), a = new Float32Array(max * 2), b = new Float32Array(max * 4), c = new Float32Array(max * 2);
    const A = new InstancedBufferAttribute(a, 2), B = new InstancedBufferAttribute(b, 4), C = new InstancedBufferAttribute(c, 2);
    for (const x of [A, B, C]) x.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPos', A); g.setAttribute('iUv', B); g.setAttribute('iFx', C);
    const m = this.mat(`in vec2 iPos,iFx; in vec4 iUv; uniform vec2 uPar; out vec2 vT; out float vK;
      void main(){ vec2 q=position.xy; vT=iUv.xy+vec2(iFx.x>.5?1.-q.x:q.x,q.y)*iUv.zw; vK=iFx.y; gl_Position=place(floor(iPos)+q*iUv.zw+floor(uCam*(1.-uPar))); }`,
      `${NOISE} uniform sampler2D tC,tS,tG; uniform float uPower[64],uTime; uniform int uFlag; in vec2 vT; in float vK;
      layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; flat in float vM;
      void main(){ ivec2 p=ivec2(vT); vec4 c=texelFetch(tC,p,0); if(c.a<.5) discard; vec4 s=texelFetch(tS,p,0), g=texelFetch(tG,p,0);
        int b=int(g.a*255.+.5), f=int(s.a*255.+.5)|uFlag; float k=uPower[b&63];
        if((b&64)>0){ vec2 q=vec2(p); k*=step(.38,hash(q+floor(uTime*(1.+hash(q)*5.)+hash(q+9.)*7.))); }
        if((b&128)>0) k*=.72+.28*step(.4,fract(float(p.y)*.23-uTime*1.6));
        o0=vec4(c.rgb,float(f&240)/255.); o1=vec4(vM>.5?1.-s.r:s.r,s.g,s.b,float(f&15)/15.); o2=vec4(g.rgb*k*vK,1.); }`,
      { tC: { value: tex(surf.col, surf.w, surf.h) }, tS: { value: tex(surf.srf, surf.w, surf.h) }, tG: { value: tex(surf.glow, surf.w, surf.h) }, uPar: { value: new Vector2(par, parY) }, uFlag: { value: flag } }, flat);
    m.vertexShader = m.vertexShader.replace('out float vK;', 'out float vK; flat out float vM;').replace('vK=iFx.y;', 'vK=iFx.y; vM=iFx.x;');
    this.mesh(this.sprites, g, m, 0); let n = 0;
    return { begin() { n = 0; }, put(x, y, uv, flip = 0, k = 1) { if (n >= max) return; a[n * 2] = x; a[n * 2 + 1] = y; b.set(uv, n * 4); c[n * 2] = flip; c[n * 2 + 1] = k; n++; }, end() { g.instanceCount = n; A.needsUpdate = B.needsUpdate = C.needsUpdate = true; } };
  }

  lampField(max: number): LampField {
    const g = quad(), mk = (name: string, k: number) => { const A = new InstancedBufferAttribute(new Float32Array(max * k), k); A.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, A); return A; };
    const P = mk('lP', 4), C = mk('lC', 4), S = mk('lS', 2), Q = mk('lQ', 4);
    const m = this.mat(`in vec4 lP,lC,lQ; in vec2 lS; out vec2 vP; flat out vec4 fP,fC,fQ; flat out vec2 fS;
      void main(){ vec2 e=lS+lP.w; vP=lP.xy+(position.xy*2.-1.)*e; fP=lP; fC=lC; fQ=lQ; fS=lS; gl_Position=place(vP); }`,
      `uniform sampler2D tA,tN; uniform float uWet; in vec2 vP; flat in vec4 fP,fC,fQ; flat in vec2 fS;
      layout(location=0) out vec4 oD; layout(location=1) out vec4 oS;
      void main(){ if(vP.x<fQ.x||vP.y<fQ.y||vP.x>fQ.z||vP.y>fQ.w) discard;
        ivec2 c=ivec2(gl_FragCoord.xy); int f=int(texelFetch(tA,c,0).a*255.+.5); vec4 s=texelFetch(tN,c,0);
        vec2 d=clamp(vP-fP.xy,-fS,fS)+fP.xy-vP; float r=length(d)/fP.w; if(r>1.) discard; float a=(1.-r)*(1.-r);
        if((f&96)==32&&fC.w>.5) a*=.22;
        vec3 n=vec3((s.rg*255.-128.)/127.,0.); n.z=sqrt(max(.02,1.-dot(n.xy,n.xy))); vec3 L=normalize(vec3(d,fP.z));
        float wet=(f&128)>0?uWet:0., gl=max(s.b,wet*.8), df=max(dot(n,L),0.)*.85+.15; if((f&16)>0) df=1.;
        float sp=pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),mix(6.,46.,gl))*gl*gl*(.35+s.a*.9+wet*.5);
        oD=vec4(fC.rgb*a*df,1.); oS=vec4((f&16)>0?vec3(0):fC.rgb*a*sp,1.); }`,
      { tA: { value: this.g.textures[0] }, tN: { value: this.g.textures[1] } }, add);
    this.mesh(this.lamps, g, m, 0); let n = 0; const col = new Map<string, number[]>();
    return { begin() { n = 0; }, put(l, k, x = l.x, y = l.y) { if (n >= max || k <= .01) return; let q = col.get(l.c); if (!q) col.set(l.c, q = [1, 3, 5].map(i => parseInt(l.c.slice(i, i + 2), 16) / 255));
        P.array.set([x, y, l.z, l.r], n * 4); C.array.set([q[0] * k, q[1] * k, q[2] * k, l.ext], n * 4); S.array.set(l.seg, n * 2); Q.array.set(l.clip, n * 4); n++; }, end() { g.instanceCount = n; for (const A of [P, C, S, Q]) A.needsUpdate = true; }, get n() { return n; } };
  }

  /** Rain, splashes and steam. maxVents is how many places can smoke at once. */
  weather(maxVents: number): void {
    const seeds = (n: number) => { const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return new InstancedBufferAttribute(a, 4); };
    const T = { tA: { value: this.g.textures[0] }, tL: { value: this.light.textures[0] } };
    let g = quad(); g.setAttribute('s', seeds(2200));
    this.rain = this.mesh(this.fx, g, this.mat(`in vec4 s; uniform float uTime,uWind; out float vA,vY; flat out float vZ;
      void main(){ float z=.45+s.z*.75, len=floor(6.+z*13.); vec2 B=uView+vec2(140.,60.); float y=mod(s.y*B.y+uTime*(330.+z*330.)-uCam.y*z,B.y)-40.; float x=mod(s.x*B.x-uCam.x*z-y*uWind,B.x)-70.;
        vec2 q=position.xy; vec2 p=vec2(x-q.y*len*uWind+q.x,y+q.y*len); vA=z; vY=q.y; vZ=s.w; gl_Position=vec4((p/uView*2.-1.)*vec2(1,-1),0,1); }`,
      `uniform sampler2D tA,tL; uniform vec3 uHaze,uDrop; uniform float uFlash; in float vA,vY; flat in float vZ; out vec4 o;
      void main(){ ivec2 c=ivec2(gl_FragCoord.xy); int f=int(texelFetch(tA,c,0).a*255.+.5); if((f&96)==32) discard; vec3 l=texelFetch(tL,c,0).rgb;
        o=vec4((uHaze*.38+.055+l*.55+uFlash*.5)*uDrop*vA*(.25+.75*vY)*.62,1.); }`, T, add), 0);
    g = quad(); g.setAttribute('s', seeds(520));
    this.splash = this.mesh(this.fx, g, this.mat(`in vec4 s; uniform float uTime,uSea; uniform vec2 uPier; uniform vec3 uRoof; out vec2 q; flat out float t;
      float h(float n){ return fract(sin(n)*43758.5453); }
      void main(){ float T=uTime*(2.2+s.z)+s.w*9., i=floor(T); t=fract(T); float a=h(i+s.x*91.), b=h(i*1.7+s.y*57.); vec2 p=vec2(uCam.x+a*uView.x, s.z<.62?mix(uSea+3.,528.,b*b):s.z<.82?min(mix(451.,461.,b),uSea+6.):uRoof.z);
        if(s.z>=.62&&s.z<.82&&(p.x<uPier.x||p.x>uPier.y)) p.y=mix(uSea+3.,528.,b);
        if(s.z>=.82) p.x=mix(uRoof.x,uRoof.y,a); q=position.xy; gl_Position=place(floor(p)+(q-vec2(.5,.75))*vec2(9.,6.)); }`,
      `uniform sampler2D tL; uniform vec3 uHaze; in vec2 q; flat in float t; out vec4 o;
      void main(){ vec2 p=floor(q*vec2(9.,6.))-vec2(4.,4.); float r=floor(t*5.); bool on=t<.35?(p.x==0.&&p.y>=-2.&&p.y<=0.)||(abs(p.x)==1.&&p.y==-1.):(p.y==0.&&abs(p.x)>=r-1.&&abs(p.x)<=r)||(p.y==-1.&&abs(p.x)==r-2.); if(!on) discard;
        o=vec4((uHaze*.5+.08+texelFetch(tL,ivec2(gl_FragCoord.xy),0).rgb)*(1.-t)*.8,1.); }`, T, add), 0);
    g = quad(); const N = maxVents * 16; g.setAttribute('s', seeds(N)); this.steamAt = new InstancedBufferAttribute(new Float32Array(N * 2), 2); this.steamGeo = g; g.setAttribute('e', this.steamAt);
    this.mesh(this.fx, g, this.mat(`in vec4 s; in vec2 e; uniform float uTime,uWind; out vec2 q; flat out float t;
      void main(){ t=fract(uTime*(.16+s.x*.12)+s.y); float r=2.+t*9.; vec2 p=e+vec2(sin(t*5.+s.z*6.)*3.+(s.w-.5)*5.+uWind*t*26.,-t*34.); q=position.xy*2.-1.; gl_Position=place(floor(p)+q*r); }`,
      `uniform sampler2D tL; uniform vec3 uHaze; in vec2 q; flat in float t; out vec4 o; const float B[16]=float[](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
      void main(){ ivec2 c=ivec2(gl_FragCoord.xy); float a=(1.-dot(q,q))*(1.-t)*.6; if(a<(B[(c.y&3)*4+(c.x&3)]+.5)/16.*.7) discard; o=vec4((uHaze*.55+texelFetch(tL,c,0).rgb*.6),.34*(1.-t)); }`, T, { transparent: true, depthTest: false, depthWrite: false }), N);
  }

  /** Move the steam to these vents. */
  steam(vents: [number, number][]): void {
    const a = this.steamAt.array as Float32Array, n = Math.min(vents.length, a.length / 32);
    for (let i = 0; i < n * 16; i++) a.set(vents[i % n], i * 2);
    this.steamGeo.instanceCount = n * 16; this.steamAt.needsUpdate = true;
  }

  passes(): void {
    const V = `out vec2 vUv; void main(){ vUv=position.xy; gl_Position=vec4(position.xy*2.-1.,0,1); }`, t = (x: unknown) => ({ value: x });
    this.mLit = this.mat(V, `${NOISE} uniform sampler2D tA,tN,tG,tD,tS; uniform vec2 uCam,uView; uniform vec3 uAmb,uSkyA,uSkyB,uHaze; uniform float uTime,uWet,uFlash,uStars,uPower[64]; in vec2 vUv; out vec4 o;
      void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 a=texelFetch(tA,c,0),g=texelFetch(tG,c,0),n=texelFetch(tN,c,0); vec3 d=texelFetch(tD,c,0).rgb,s=texelFetch(tS,c,0).rgb;
        vec2 w=uCam+vec2(gl_FragCoord.x,uView.y-gl_FragCoord.y); int f=int(a.a*255.+.5); float up=1.-vUv.y; vec3 col;
        vec3 sky=mix(uSkyA,uSkyB,pow(up,1.25)); float cl=noise(w*vec2(.011,.028)+vec2(uTime*.02,0.))*.6+noise(w*vec2(.03,.07)-vec2(uTime*.03,0.))*.4; 
        if(g.a<.5){ col=sky+uHaze*floor(smoothstep(.42,.85,cl)*6.)/6.*.42; vec2 q=floor(w); float h=hash(q); col+=step(.9972,h)*uStars*(.5+.5*sin(uTime*2.+h*900.))*smoothstep(.75,.2,up); col+=uFlash*(.35+cl*.8)*vec3(.65,.72,1.); }
        else if((f&16)>0){ float h=smoothstep(1.,.35,vUv.y+.25); col=mix(a.rgb*(.55+uAmb),uHaze,.24+.5*h)+g.rgb+d*.16+uFlash*.22; }
        else { vec3 b=a.rgb*a.rgb*.25+a.rgb*.78; float wet=(f&128)>0?uWet:0.; b*=1.-.3*wet;
          vec3 amb=(f&96)==32?vec3(.20,.205,.29):uAmb*(.95+.5*((n.g*255.-128.)/-127.))+uFlash*.75;
          b=pow(b,vec3(.9)); col=b*(amb+d*1.95)+s*mix(vec3(1.),a.rgb*1.6,n.a*.5)*.62+g.rgb*1.12;
          if(wet>0.&&(f&96)==0){ float r=hash(vec2(w.x*.5,floor(w.y/3.-uTime*9.*(.5+hash(vec2(floor(w.x),3.)))))); col+=step(.985,r)*(d+uHaze*.4)*.35*wet; } }
        o=vec4(col,1.); }`, { tA: t(this.g.textures[0]), tN: t(this.g.textures[1]), tG: t(this.g.textures[2]), tD: t(this.light.textures[0]), tS: t(this.light.textures[1]) }, flat);
    this.mBlur = this.mat(V, `uniform sampler2D tI; uniform vec2 uStep; uniform float uCut; in vec2 vUv; out vec4 o; void main(){ vec3 c=vec3(0); float W[5]=float[](.227,.195,.122,.054,.016); for(int i=-4;i<=4;i++){ vec3 s=texture(tI,vUv+uStep*float(i)).rgb; float m=max(s.r,max(s.g,s.b)); s*=uCut>0.?smoothstep(uCut,uCut+.5,m):1.; c+=s*W[abs(i)]; } o=vec4(c,1.); }`, { tI: t(null), uStep: t(new Vector2()), uCut: t(0) }, flat);
    this.mOut = this.mat(V, `${NOISE} uniform sampler2D tL,tA,tG,b0,b1,b2; uniform vec2 uCam,uView; uniform vec3 uHaze; uniform float uTime,uWet,uRain,uFog,uBloom,uSea,uLid,uSun,uLidY,uMidX; in vec2 vUv; out vec4 o;
      const float B[16]=float[](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
      vec3 at(vec2 w){ vec2 q=w-uCam; return texelFetch(tL,ivec2(clamp(q.x,0.,uView.x-1.),clamp(uView.y-q.y,0.,uView.y-1.)),0).rgb; }
      void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec2 w=uCam+vec2(gl_FragCoord.x,uView.y-gl_FragCoord.y); vec3 col=texelFetch(tL,c,0).rgb; int f=int(texelFetch(tA,c,0).a*255.+.5); bool sky=texelFetch(tG,c,0).a<.5;
        bool boat=(f&96)==96, ins=(f&96)==32, sea=false;
        if(!boat&&(w.y>uSea||(f&96)==64)){ sea=true; ins=false; float dp=max(0.,w.y-uSea), far=smoothstep(0.,60.,dp);
          vec3 deep=vec3(.020,.060,.070)+uHaze*.07; if((f&96)!=64) col=mix(deep,col*vec3(.45,.75,.72),exp(-dp*.05)*.8); else col=col*.55+deep;
          float slow=noise(vec2(w.x*.018+uTime*.05,w.y*.09-uTime*.12)), rip=(noise(vec2(w.x*.07+uTime*.3,w.y*.42-uTime*1.5))-.5)*(2.+dp*.16)*(1.+uRain*.9);
          vec3 r=vec3(0); for(int i=0;i<6;i++){ float k=float(i)/5.; r+=at(vec2(w.x+rip+(hash(w+float(i))-.5)*(2.+far*3.), uSea-3.-dp*(1.1+k*(.5+slow*1.1)))); } r/=6.;
          col+=r*vec3(.80,1.,.98)*mix(.50,.78,slow)*(1.-dp*.005);
          col+=(uHaze*.35+texture(b1,vUv).rgb*.5)*step(.80,noise(vec2(w.x*.05-uTime*.25,w.y*.6+uTime*.5)))*(.25+far*.35);
          col+=(uHaze*.8+.06)*.6*step(uSea,w.y)*step(dp,1.1)*step(.35,noise(vec2(w.x*.15+uTime*.4,uTime*.3))); }
        vec3 glow=texture(b0,vUv).rgb*.5+texture(b1,vUv).rgb*.55+texture(b2,vUv).rgb*.6;
        col+=glow*uBloom*(ins?.55:.95);
        if(!ins){ float n=noise(w*vec2(.008,.022)+vec2(uTime*.05,uTime*.01))*.6+noise(w*vec2(.021,.05)-vec2(uTime*.04,0.))*.4; float m=uFog*smoothstep(250.,470.,w.y)*(.35+n*.9)*((f&16)>0?1.15:sky?.8:.42); col=mix(col,uHaze*.72+texture(b2,vUv).rgb*1.5,clamp(floor(m*14.+B[(c.y&3)*4+(c.x&3)]/16.)/14.,0.,.8)); }
        if(!ins){ bool back=sky||(f&16)>0; float n=noise(w*vec2(.007,.03)+vec2(uTime*.035,0.))*.65+noise(w*vec2(.024,.07)-vec2(uTime*.05,uTime*.02))*.35;
          float hole=smoothstep(150.,330.,abs(w.x-uMidX-(n-.5)*160.)+max(0.,w.y-uLidY-60.)*.2); float lid=uLid*mix(smoothstep(230.,40.,w.y-uLidY+(n-.5)*150.),smoothstep(330.,60.,w.y-uLidY+(n-.5)*190.)*hole,uSun)*(back?1.:.45); vec3 lc=uHaze*(.42+.55*n)+texture(b2,vUv).rgb*1.3; col=mix(col,lc,clamp(floor(lid*12.+B[(c.y&3)*4+(c.x&3)]/16.)/12.,0.,.96));
          float q=(w.x-uMidX)/(w.y-uLidY+260.)*420., beam=(smoothstep(.42,.62,noise(vec2(q*.022,uTime*.03+3.)))*.7+smoothstep(.5,.7,noise(vec2(q*.07,uTime*.05)))*.3)*smoothstep(330.,170.,abs(q)); float dust=.75+.25*noise(w*.06+uTime*.1);
          beam=floor(beam*dust*10.+B[(c.y&3)*4+(c.x&3)]/16.)/10.; col+=vec3(1.,.86,.58)*beam*uSun*(back?.62:sea?.2:.15)*smoothstep(620.,60.,w.y-uLidY); if(!back) col*=1.+uSun*beam*vec3(.55,.45,.24); }
        col*=1.-.32*pow(length((vUv-.5)*vec2(1.05,.9)),2.)*1.7; float M=max(col.r,max(col.g,col.b)); col=mix(col,1.-exp(-col*1.25),smoothstep(.55,1.3,M)); col=mix(vec3(dot(col,vec3(.3,.55,.15))),col,1.12);
        col=floor(clamp(col,0.,1.)*64.+B[(c.y&3)*4+(c.x&3)]/16.)/64.; o=vec4(col,1.); }`,
      { tL: t(this.lit.texture), tA: t(this.g.textures[0]), tG: t(this.g.textures[2]), b0: t(this.blooms[0][0].texture), b1: t(this.blooms[1][0].texture), b2: t(this.blooms[2][0].texture), uBloom: t(1) }, flat);
    this.mBlit = this.mat(V, `uniform sampler2D tI; uniform float uScale; uniform vec2 uView; out vec4 o; in vec2 vUv; void main(){ o=vec4(texelFetch(tI,ivec2(min(gl_FragCoord.xy/uScale,uView-1.)),0).rgb,1.); }`, { tI: t(this.out.texture), uScale: t(2) }, flat);
  }
  size(pw: number, ph: number, scale: number): void {
    const w = Math.ceil(pw / scale), h = Math.ceil(ph / scale); this.scale = scale; this.r.setPixelRatio(1); this.r.setSize(pw, ph, false); this.u.uView.value.set(w, h); this.mBlit.uniforms.uScale.value = scale;
    for (const t of [this.g, this.light, this.lit, this.out]) t.setSize(w, h); this.blooms.forEach((p, i) => p.forEach(t => t.setSize(Math.max(4, w >> i + 1), Math.max(4, h >> i + 1))));
  }
  pass(mat: THREE.ShaderMaterial, target: Target | null): void { this.fullMesh.material = mat; this.r.setRenderTarget(target); this.r.render(this.full, this.cam); }
  render(): void {
    const { r } = this; r.info.reset(); r.setClearColor(0, 0);
    r.setRenderTarget(this.g); r.clear(); r.render(this.sprites, this.cam);
    r.setRenderTarget(this.light); r.clear(); r.render(this.lamps, this.cam);
    this.pass(this.mLit, this.lit); r.render(this.fx, this.cam);
    let src: Target = this.lit; const u = this.mBlur.uniforms;
    this.blooms.forEach(([a, b], i) => { for (const [from, to, dx, dy] of [[src, b, 1, 0], [b, a, 0, 1]] as [Target, Target, number, number][]) { u.tI.value = from.texture; u.uStep.value.set(dx / to.width, dy / to.height); u.uCut.value = i === 0 && dx ? .62 : 0; this.pass(this.mBlur, to); } src = a; });
    this.pass(this.mOut, this.out); this.pass(this.mBlit, null);
  }
}
