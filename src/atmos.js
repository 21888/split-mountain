// 统一的光照方向、天空函数与大气雾
import * as THREE from 'three';
export const SUN = new THREE.Vector3(-0.66, 0.5, 0.56).normalize();
export const SKY = /* glsl */`
const vec3 SUN_D = vec3(${SUN.toArray().map(v => v.toFixed(4)).join(',')});
vec3 skyBase(vec3 d){
  float y=max(d.y,0.); vec3 c=mix(vec3(.95,.74,.52),vec3(.34,.55,.70),smoothstep(0.,.2,y)); c=mix(c,vec3(.075,.24,.48),smoothstep(.1,.55,y));
  float s=max(dot(normalize(d*vec3(1.,.6,1.)),normalize(vec3(-.85,.16,-.5))),0.); c+=vec3(.9,.5,.2)*pow(s,5.)*.38+vec3(1.,.75,.4)*pow(s,40.)*.5; return c;
}`;
// 高度雾 + 空气透视：低处、远处更浓，朝光方向偏暖
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogW = transpose(mat3(viewMatrix)) * mvPosition.xyz + cameraPosition;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nvarying vec3 vFogW; uniform vec3 fogColor; uniform float fogDensity;\n#endif';
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  { vec3 fd=vFogW-cameraPosition; float fl=length(fd); fd/=max(fl,.001);
    float f=1.-exp(-pow(fl*fogDensity,1.45)); float low=exp(-max(vFogW.y,0.)*.085); f=clamp(f*(.5+.6*low),0.,.95);
    float s=max(dot(fd,normalize(vec3(-.85,.1,-.5))),0.); vec3 fc=mix(vec3(.42,.62,.74),vec3(1.0,.82,.60),.12+.4*low+pow(s,4.)*.5);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,fc,f); }
#endif`;
