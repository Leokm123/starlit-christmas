import {isEnglish} from './language.js';
import * as THREE from './three.module.min.js';

// Extract only the bright pixels. Mip levels supply progressively wider halos.
export function createBloom(renderer) {
  const source = new THREE.WebGLRenderTarget(1, 1, {depthBuffer: false});
  const glow = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter
  });
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new THREE.PlaneGeometry(2, 2);
  const vertexShader = `
    varying vec2 coord;
    void main() {
      coord = uv;
      gl_Position = vec4(position.xy, 0., 1.);
    }`;
  const extract = new THREE.ShaderMaterial({
    vertexShader, uniforms: {base: {value: source.texture}},
    fragmentShader: `
      uniform sampler2D base;
      varying vec2 coord;
      void main() {
        vec3 color = texture2D(base, coord).rgb;
        gl_FragColor = vec4(color * smoothstep(.17,.68,color.r),1.);
      }`
  });
  const combine = new THREE.ShaderMaterial({
    vertexShader, uniforms: {
      base: {value: source.texture}, bright: {value: glow.texture}, strength: {value: 1}
    },
    fragmentShader: `
      uniform sampler2D base, bright;
      uniform float strength;
      varying vec2 coord;
      void main() {
        vec3 color = texture2D(base, coord).rgb;
        vec3 halo = textureLod(bright,coord,1.2).rgb * .44
                  + textureLod(bright,coord,2.8).rgb * .45
                  + textureLod(bright,coord,4.6).rgb * .34;
        vec3 background = vec3(.0196,.0196,.0275);
        gl_FragColor = vec4(background + color + halo * strength * vec3(1.,.72,.27),1.);
      }`
  });
  const quad = new THREE.Mesh(geometry, extract);
  return {
    resize(width, height, mobile) {
      source.setSize(width, height);
      const divisor = mobile ? 3 : 2;
      glow.setSize(Math.ceil(width / divisor), Math.ceil(height / divisor));
    },
    draw(scene, view, energy) {
      combine.uniforms.strength.value = 1 + .42 * energy;
      renderer.setRenderTarget(source);
      renderer.render(scene, view);
      quad.material = extract;
      renderer.setRenderTarget(glow);
      renderer.render(quad, camera);
      quad.material = combine;
      renderer.setRenderTarget(null);
      renderer.render(quad, camera);
    },
    dispose() {
      for (const resource of [source, glow, geometry, extract, combine]) resource.dispose();
    }
  };
}

// Draw the same camera-facing accessories over both backends. Only allocate
// the transparent backing store when a reaction actually needs it.
export function reactionLayer(canvas){
  const layer=document.createElement('canvas');
  layer.setAttribute('aria-hidden','true');
  layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  layer.hidden=true;
  canvas.after(layer);
  const ctx=layer.getContext('2d');
  const tau=2*Math.PI;
  function glint(x,y,r){
    ctx.fillStyle='#fff5c4';
    ctx.beginPath();
    for(let i=0;i<8;i++){
      const a=i*tau/8,d=i%2?r*.19:r;
      ctx.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d);
    }
    ctx.closePath();ctx.fill();
  }
  function shades(f){
    const k=f.glasses,t=f.beat;
    ctx.save();
    ctx.translate(18*f.bend/.2,-66+253*f.squash);
    ctx.rotate(f.bend*.94);
    ctx.globalAlpha=k;
    ctx.strokeStyle='#ffcf69';ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(-13,-5);ctx.quadraticCurveTo(0,-12,13,-5);ctx.stroke();
    const lens=ctx.createLinearGradient(0,-17,0,22);
    lens.addColorStop(0,'#30434f');lens.addColorStop(.45,'#101520');lens.addColorStop(1,'#08090e');
    for(const side of [-1,1]){
      ctx.save();ctx.scale(side,1);
      ctx.beginPath();ctx.moveTo(7,-14);ctx.quadraticCurveTo(31,-19,61,-15);
      ctx.bezierCurveTo(60,9,54,22,32,21);ctx.quadraticCurveTo(9,21,7,-14);
      ctx.fillStyle=lens;ctx.fill();ctx.stroke();
      ctx.save();ctx.clip();
      ctx.fillStyle='#cef1ff62';
      const sweep=side*(t-.88)*160+32;
      ctx.transform(1,0,-.52,1,sweep,0);
      ctx.fillRect(-6,-22,6,48);ctx.fillRect(4,-22,2,48);
      ctx.restore();
      for(let i=0;i<74;i++){
        const a=i*tau/74,scatter=(1-k)*(42+28*Math.sin(i*19));
        const px=34+26*Math.cos(a)+scatter*Math.cos(i*4+t*3);
        const py=2+18*Math.sin(a)+scatter*Math.sin(i*4+t*3);
        ctx.fillStyle=i%3?'#ffc15b':'#fff5c8';
        ctx.globalAlpha=(.6+.4*Math.sin(i+t*9))*(.5+.5*k);
        ctx.fillRect(px,py,2.2,2.2);
      }
      ctx.restore();
    }
    glint(55,-15,5+9*Math.max(0,Math.cos((t-1)*8))**5);
    ctx.restore();
  }
  function celebrate(f,starY,side){
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=f.spark;
    glint(0,starY,22+15*f.spark);
    for(let j=0;j<3;j++){
      const age=(f.beat-[.26,.57,1.02][j])/.88;
      if(age<=0||age>=1)continue;
      const x=[-1,.95,-.86][j]*side,y=[-94,-123,-18][j];
      const travel=1-Math.exp(-3.2*age);
      for(let i=0;i<28;i++){
        const a=i*2.39996+j,r=26+33*(i%7)/6;
        const dx=Math.cos(a)*r,dy=Math.sin(a)*r;
        const px=x+dx*travel,py=y+dy*travel+42*age*age;
        ctx.globalAlpha=(1-age*age)*(.75+.25*Math.cos(29*age+i));
        ctx.strokeStyle=i%3?'#ffb335':'#fff2b4';ctx.lineWidth=i%2?1.5:1;
        ctx.beginPath();ctx.moveTo(px,py);
        ctx.lineTo(px-dx*(1-travel)*.32,py-dy*(1-travel)*.32-6*age);ctx.stroke();
        glint(px,py,(1-age)*3.3);
      }
    }
  }
  function callEffect(f,scale){
    ctx.save();
    ctx.lineCap='round';
    const t=f.beat;
    if(f.ring){
      ctx.strokeStyle='#ffce74';
      for(let i=0;i<3;i++){
        const wave=(t*.88+i/3)%1;
        ctx.globalAlpha=.62*f.ring*(1-wave)**2;
        ctx.lineWidth=2.2-1.6*wave;
        ctx.beginPath();ctx.arc(0,-12,106+65*wave,0,tau);ctx.stroke();
      }
      for(const side of [-1,1]){
        ctx.save();ctx.scale(side,1);
        for(let i=0;i<2;i++){
          ctx.globalAlpha=f.ring*(.61+.32*Math.cos(10*t-i));
          ctx.lineWidth=3;
          ctx.beginPath();ctx.arc(75,-22,39+10*i,-1.18,-.12);ctx.stroke();
        }
        ctx.restore();
      }
    }
    if(f.box){
      // This decorative package has no dependency on the photo viewer or its cursor.
      ctx.save();
      ctx.translate(0,-12+49*(1-f.box));
      ctx.scale(.5+.5*f.box,.5+.5*f.box);
      ctx.globalAlpha=f.box;
      const lid=Math.sin(Math.PI*Math.min(1,Math.max(0,(t-.43)/.88)));
      const red=ctx.createLinearGradient(-52,0,52,0);
      red.addColorStop(0,'#851b26');red.addColorStop(.36,'#e54138');red.addColorStop(1,'#a31926');
      ctx.fillStyle=red;ctx.strokeStyle='#ffdc8b';ctx.lineWidth=2;
      ctx.beginPath();ctx.roundRect(-49,-14,98,72,6);ctx.fill();ctx.stroke();
      ctx.fillStyle='#ffd477';ctx.fillRect(-8,-14,16,72);
      ctx.save();ctx.translate(-12*lid,-48*lid);ctx.rotate(-.24*lid);
      ctx.lineWidth=6;
      for(const side of [-1,1]){
        ctx.beginPath();ctx.moveTo(0,-34);
        ctx.bezierCurveTo(side*58,-85,side*51,-24,0,-34);ctx.stroke();
      }
      ctx.fillStyle=red;ctx.lineWidth=2;
      ctx.beginPath();ctx.roundRect(-55,-33,110,22,4);ctx.fill();ctx.stroke();
      ctx.fillStyle='#ffe397';ctx.fillRect(-9,-33,18,22);ctx.restore();
      for(let i=0;i<22;i++){
        const a=i*2.4,r=lid*(44+54*(i%5)/4);
        glint(r*Math.cos(a),-18+r*Math.sin(a)-lid*28,lid*(2+i%5));
      }
      ctx.restore();
    }
    if(f.hang){
      ctx.globalAlpha=f.hang;ctx.strokeStyle='#ff9874';ctx.lineWidth=6;
      ctx.beginPath();ctx.moveTo(-13,48);ctx.lineTo(13,74);
      ctx.moveTo(13,48);ctx.lineTo(-13,74);ctx.stroke();
    }
    const label=f.ring?(isEnglish()?'Fist: answer   ·   Palm: decline':'握拳接听  ·  张掌挂断')
      :f.box?(isEnglish()?'Answered':'已接听'):(isEnglish()?'Call ended':'已挂断');
    const font=Math.max(12,Math.min(22,2600/scale));
    ctx.font='600 '+font+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    const width=Math.min(295,ctx.measureText(label).width+30);
    ctx.globalAlpha=Math.max(f.ring,f.hang,f.box);
    ctx.fillStyle='rgba(9,16,20,.9)';ctx.beginPath();
    ctx.roundRect(-width/2,110-font, width,2*font, font);ctx.fill();
    ctx.fillStyle='#ffe1a1';ctx.fillText(label,0,110,width-16);
    ctx.restore();
  }
  function draw(f,w,h,scale,center,starHeight){
    if(!f.glasses&&!f.cheer&&!f.ring&&!f.box&&!f.hang){
      if(!layer.hidden){layer.hidden=true;layer.width=layer.height=1;}
      return;
    }
    layer.hidden=false;
    const dpr=Math.min(devicePixelRatio,1.6);
    const width=Math.round(w*dpr),height=Math.round(h*dpr);
    if(layer.width!==width||layer.height!==height){layer.width=width;layer.height=height;}
    ctx.clearRect(0,0,width,height);
    ctx.save();ctx.translate(width/2,center*dpr);ctx.scale(scale*dpr/200,scale*dpr/200);
    if(f.ring||f.box||f.hang)callEffect(f,scale);
    if(f.glasses)shades(f);
    if(f.cheer)celebrate(f,-200*starHeight,Math.min(125,w*92/scale-36));
    ctx.restore();
  }
  return {draw,dispose:()=>layer.remove()};
}
