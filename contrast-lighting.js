
export function installDepthLighting(THREE, renderer, scene, model, warm=false) {
 const sun=new THREE.DirectionalLight(warm?0xffd6a1:0xffe7ce,warm?2.05:2.35);
 sun.position.set(-18,23,28); sun.target.position.set(0,0,0);sun.castShadow=true;
 const handheld=matchMedia('(pointer:coarse)').matches;
 const map=handheld?1024:2048;
 sun.shadow.mapSize.set(map,map);
 Object.assign(sun.shadow.camera,{left:-25,right:25,top:20,bottom:-20,near:9,far:82});
 sun.shadow.bias=-0.0002;sun.shadow.normalBias=.025;sun.shadow.radius=2.0;
 renderer.shadowMap.enabled=true;
 renderer.shadowMap.type=THREE.PCFShadowMap;
 renderer.shadowMap.autoUpdate=false;
 renderer.shadowMap.needsUpdate=true;
 sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
 const sky=new THREE.HemisphereLight(0xd3e6ff,0xd8c0a8,warm?.60:.78);
 scene.add(sun,sun.target,sky);
 // Fixture positions are the measured visible bands from the editable scene, converted to glTF coordinates.
 const booth=[.9444,2.8172,4.6899,6.5627,8.4355,10.3082].map(x=>new THREE.Vector4(x,1.802,-9.2203,.52));
 const bar=[-3.1412,-7.4752].flatMap(z=>[-6.235,-5.03,-2.087].map(x=>new THREE.Vector4(x,2.2525,z,.62)));
 const pos=[...booth,...bar];
 const variants=new Map();let receivers=0,casters=0;
 for(const m of (function*(r){const s=[r];while(s.length){const n=s.pop();yield n;s.push(...n.children);}})(model)){
   if(!m.isMesh||Array.isArray(m.material)) continue;
   const old=m.material;
   if(old.transparent || old.alphaTest>0) continue;
   if(/^ALBEDO_|^DIRECT_ATLAS_|^SOURCE_(IVORY|COLOR)/.test(old.name)){
     m.castShadow=true;casters++;
   }
   if(!old.isMeshBasicMaterial||!/^(ALBEDO_|DIRECT_ATLAS_|SOURCE_(IVORY|COLOR))/.test(old.name))continue;
   let mat=variants.get(old);
   if(!mat){
    // Changes illumination on compatible surface materials. Source art, decals and transparent materials are not replaced.
    const strength=/^ALBEDO_0[123]$/.test(old.name)?0.93:/^DIRECT_ATLAS/.test(old.name)?0.68:/SOURCE_/.test(old.name)?0.78:0.76;
    mat=new THREE.MeshStandardMaterial({color:old.color,map:old.map,side:old.side,roughness:.91,metalness:0,vertexColors:old.vertexColors,toneMapped:false});
    mat.name=old.name+'__depth_review';
    mat.onBeforeCompile=(s)=>{
      s.uniforms.fixturePosition={value:pos};
      s.vertexShader='varying vec3 vDepthWorld;\n'+s.vertexShader;
      s.vertexShader=s.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvDepthWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
      s.fragmentShader='varying vec3 vDepthWorld;\nuniform vec4 fixturePosition[12];\n'+s.fragmentShader;
      s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',[
       'vec3 albedo=diffuseColor.rgb;',
       'vec3 normalWorld=inverseTransformDirection(normal,viewMatrix);',
       'vec3 pool=vec3(0.0);',
       'for(int i=0;i<12;i++){',
       '  vec4 source=fixturePosition[i];',
       '  vec3 d=source.xyz-vDepthWorld;',
       '  float h=d.y;', 
       '  float side=length(d.xz);', 
       '  float cone=(1.0-smoothstep(.24,.8,side/max(h,.05)))*smoothstep(.12,.32,h)*(1.0-smoothstep(1.60,2.05,h));',
       '  float lambert=max(0.0,dot(normalize(d),normalWorld));',
       '  pool+=vec3(1.0,.57,.28)*(cone*lambert*source.w/(.50+dot(d,d)));',
       '}',
       'vec3 litRatio=clamp(outgoingLight/max(albedo,vec3(.013)),vec3(.24),vec3(1.35));',
       'outgoingLight=albedo*mix(vec3(1.0),clamp(litRatio+pool,vec3(.24),vec3(1.48)),'+strength.toFixed(2)+');',
       '#include <opaque_fragment>'].join('\n'));
    };
    mat.customProgramCacheKey=()=>old.name+'-depth-review-2';
    variants.set(old,mat);
   }
   m.material=mat;m.receiveShadow=true;receivers++;
 }
 return {receivers,casters,shadowResolution:map,fixtureCount:pos.length};
}
