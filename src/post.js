import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
export function makePost(renderer, scene, cam, samples = 4) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples }), comp = new EffectComposer(renderer, rt);
  comp.addPass(new RenderPass(scene, cam)); const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.36, 0.5, 1.25); comp.addPass(bloom);
  const fin = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uZoom: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 }, uFlashC: { value: new THREE.Color(1, 1, 1) }, uGrade: { value: new THREE.Vector3(1, 1, 1) }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uT: { value: 0 }, uSpeed: { value: 0 }, uAsp: { value: 1 }, uExp: { value: 1 } },
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse;uniform float uZoom,uDark,uFlash,uT,uSpeed,uAsp,uExp;uniform vec3 uFlashC,uGrade;uniform vec2 uC;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    vec3 tone(vec3 x){x*=.66;const float a=2.35,b=.03,c=2.1,d=.62,e=.14;return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.,1.);}
    void main(){vec2 d=v-uC;vec3 c;
      if(uZoom>.002){c=vec3(0.);for(int i=0;i<10;i++){float k=(float(i)+h(v+uT)*.9)/10.;vec2 q=v-d*k*uZoom*.28;c+=vec3(texture2D(tDiffuse,q-d*uZoom*.02).r,texture2D(tDiffuse,q).g,texture2D(tDiffuse,q+d*uZoom*.02).b);}c/=10.;}
      else c=texture2D(tDiffuse,v).rgb;
      if(uSpeed>.01){vec2 e=d*vec2(uAsp,1.);float a=atan(e.y,e.x),r=length(e);float n=h(vec2(floor(a*42.),floor(uT*18.)));float l=step(.72,n)*smoothstep(.42+n*.25,.95,r)*smoothstep(.5,.0,abs(fract(a*42.)-.5));c+=vec3(1.)*l*uSpeed*.75;}
      c*=1.-uDark*(.62+.25*length(d));c*=uGrade*uExp;c=tone(c);
      float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.13);
      c*=1.-smoothstep(.45,1.05,length(v-.5)*1.25)*.34;
      c=mix(c,uFlashC,uFlash);c=clamp(c,0.,1.);
      c=mix(c*12.92,1.055*pow(max(c,vec3(.0031)),vec3(1./2.4))-.055,step(.0031308,c));
      gl_FragColor=vec4(c+(h(v*3.+uT)-.5)/200.,1.);}` });
  comp.addPass(fin); return { comp, bloom, u: fin.uniforms };
}
