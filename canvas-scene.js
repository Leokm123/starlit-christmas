import {reactionLayer} from './effects.js';
import {createChoreography,flingGift} from './gesture.js';
// Rasterize small 3D ornaments once per viewing angle so rotation also works offline.
function ornamentSprite(kind, yaw) {
  const tile=document.createElement('canvas');
  tile.width=tile.height=96;
  const g=tile.getContext('2d'), faces=[];
  const gold=[194,162,111], silk=[142,38,59];
  function project([x,y,z]){
    const tilt=kind==='bell'?.17:0;
    const tiltedY=y*Math.cos(tilt)-z*Math.sin(tilt);
    const tiltedZ=z*Math.cos(tilt)+y*Math.sin(tilt);
    const depth=x*Math.sin(yaw)+tiltedZ*Math.cos(yaw);
    return [x*Math.cos(yaw)-tiltedZ*Math.sin(yaw),tiltedY*.98+depth*.18,-tiltedY*.18+depth*.98];
  }
  function face(vertices,color){
    const v=vertices.map(project),a=v[0],b=v[1],c=v[2];
    const u=b.map((n,i)=>n-a[i]),w=c.map((n,i)=>n-a[i]);
    const nx=u[1]*w[2]-u[2]*w[1],ny=u[2]*w[0]-u[0]*w[2],nz=u[0]*w[1]-u[1]*w[0];
    const length=Math.hypot(nx,ny,nz)||1, sign=nz<0?-1:1;
    const light=Math.max(0,sign*(-nx*.42+ny*.65+nz*.63)/length);
    const normalX=sign*nx/length, normalZ=Math.abs(nz)/length;
    // The metal catches a tall softbox. Velvet catches light on grazing folds.
    const strip=Math.exp(-16*(normalX+.34)**2)*normalZ;
    const reflection=kind==='bell' ? strip*.52 : (1-normalZ)**2*light*.34;
    const exposure=.32+.60*light+reflection;
    const tint=color.map(n=>Math.min(255,n*exposure));
    faces.push({v,z:v.reduce((s,p)=>s+p[2],0)/v.length,color:'rgb('+tint.join(',')+')'});
  }
  function lathe(profile,color){
    const ring=(i,[radius,y])=>[radius*Math.cos(i*Math.PI/10),y,radius*Math.sin(i*Math.PI/10)];
    for(let j=1;j<profile.length;j++)for(let i=0;i<20;i++)
      face([ring(i,profile[j-1]),ring(i,profile[j]),ring(i+1,profile[j]),ring(i+1,profile[j-1])],color);
  }
  if(kind==='bell'){
    lathe([[.015,-.88],[.13,-.83],[.16,-.73],[.09,-.64],[.07,-.48]],gold);
    lathe([[.04,.57],[.24,.53],[.40,.38],[.47,.16],[.51,-.20],[.64,-.46],[.76,-.53],[.76,-.60]],gold);
    lathe([[.76,-.60],[.74,-.64],[.65,-.65]],[227,203,156]);
    lathe([[.65,-.65],[.49,-.42],[.23,.22]],[91,65,39]);
    lathe([[.04,.56],[.115,.59],[.115,.73],[.055,.80],[.025,.81]],gold);
  }else{
    for(const side of [-1,1]){
      const edge=(t,e)=>[side*(.08+.69*Math.sin(t/2)),.06+.16*Math.sin(t/2)+e*(.08+.25*Math.sin(t/2)),.30*Math.sin(t)];
      for(let i=0;i<18;i++){
        const a=i*Math.PI/9,b=(i+1)*Math.PI/9;
        face([edge(a,-1),edge(a,.82),edge(b,.82),edge(b,-1)],silk);
        face([edge(a,.82),edge(a,1),edge(b,1),edge(b,.82)],[166,59,77]);
      }
      face([[0,0,0],[side*.18,.05,0],[side*.51,-.69,.13],[side*.34,-.60,.12],[side*.21,-.78,.13]],silk);
    }
    lathe([[.06,-.13],[.16,-.08],[.17,.09],[.10,.18]],silk);
  }
  for(const f of faces.sort((a,b)=>a.z-b.z)){
    g.beginPath();f.v.forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](48+x*50,48-y*50));
    g.closePath();g.fillStyle=g.strokeStyle=f.color;g.lineWidth=.55;g.fill();g.stroke();
  }
  return tile;
}
function radialSprite(stops){
  const tile=document.createElement('canvas');tile.width=tile.height=96;
  const g=tile.getContext('2d'),light=g.createRadialGradient(48,48,0,48,48,48);
  for(const [stop,color] of stops)light.addColorStop(stop,color);
  g.fillStyle=light;g.fillRect(0,0,96,96);
  return tile;
}
function seeded(seed){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};}
// Reflect a cream softbox and a warm floor in the normal of each sphere texel.
function metalSprite(base){
  const tile=document.createElement('canvas');tile.width=tile.height=96;
  const g=tile.getContext('2d'),pixels=g.createImageData(96,96);
  for(let row=0;row<96;row++){
    for(let col=0;col<96;col++){
      const x=(col-47.5)/46,y=(47.5-row)/46,radius=Math.hypot(x,y);
      if(radius>=1)continue;
      const z=Math.sqrt(1-radius*radius),rx=2*x*z,ry=2*y*z,rz=2*z*z-1;
      const sky=Math.max(0,ry)*.75;
      const floor=.55*Math.exp(-((ry+.54)**2)/.037);
      const rim=.73*(1-z)**2;
      const panel=Math.exp(-(((rx+.52)/.29)**4+((ry-.65)/.20)**4))*Math.max(0,rz);
      const pin=Math.max(0,-.39*x+.46*y+.797*z)**95;
      const body=.17+sky+floor+rim+.16*z;
      const reflection=panel*.92+pin*.94;
      const i=4*(row*96+col);
      pixels.data[i]=base[0]*body+255*reflection+42*rim;
      pixels.data[i+1]=base[1]*body+243*reflection+32*rim;
      pixels.data[i+2]=base[2]*body+212*reflection+19*rim;
      pixels.data[i+3]=255*Math.min(1,(1-radius)*46);
    }
  }
  g.putImageData(pixels,0,0);
  return tile;
}
function dustSprite(slant){
  const tile=document.createElement('canvas');tile.width=tile.height=32;
  const g=tile.getContext('2d'),pixels=g.createImageData(32,32);
  for(let row=0;row<32;row++)for(let col=0;col<32;col++){
    const x=(col-15.5)/16,y=(row-15.5)/16;
    const radius=Math.abs(x+slant*y)*.80+Math.abs(y-slant*x)*1.65;
    const core=Math.max(0,1-radius*radius)**8;
    const i=4*(row*32+col);
    pixels.data[i]=255;pixels.data[i+1]=205+49*core;
    pixels.data[i+2]=131+107*core;pixels.data[i+3]=255*core;
  }
  g.putImageData(pixels,0,0);
  return tile;
}
function glitter(grain,seconds,sharpness=16){
  if(!grain.glints)return 0;
  const pulse=(.5+.5*Math.sin(seconds*grain.frequency+grain.phase))**sharpness;
  const facing=Math.max(0,Math.cos(seconds*.91+grain.phase*3.7));
  return pulse*facing*facing;
}
// Two raised faces meet at an extruded gold rim. Shade each facet in camera space.
function drawTopper(g,x,y,r,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  function vertex(a,b,z){
    const depth=-a*s+z*c;
    return [a*c+z*s,b*.993-depth*.115,b*.115+depth*.993];
  }
  const sides=[[],[]],faces=[];
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5-Math.PI/2, length=i%2 ? .45 : 1;
    for(let side=0;side<2;side++)
      sides[side].push(vertex(length*Math.cos(a),length*Math.sin(a),side ? .085 : -.085));
  }
  function face(v){
    const [a,b,c]=v;
    const u=b.map((n,i)=>n-a[i]),w=c.map((n,i)=>n-a[i]);
    const nx=u[1]*w[2]-u[2]*w[1],ny=u[2]*w[0]-u[0]*w[2],nz=u[0]*w[1]-u[1]*w[0];
    if(nz<=0)return;
    const n=Math.hypot(nx,ny,nz);
    const light=Math.max(0,(-.6*nx-.68*ny+.42*nz)/n);
    const sheen=Math.max(0,(-.36*nx-.4*ny+.84*nz)/n)**19;
    faces.push({v,z:v.reduce((sum,p)=>sum+p[2],0)/v.length,
      color:`rgb(${130+119*light+76*sheen},${79+123*light+93*sheen},${30+93*light+125*sheen})`});
  }
  for(let i=0;i<10;i++){
    const j=(i+1)%10,[back,front]=sides;
    face([vertex(0,0,.43),front[i],front[j]]);
    face([vertex(0,0,-.43),back[j],back[i]]);
    face([front[j],front[i],back[i],back[j]]);
  }
  for(const f of faces.sort((a,b)=>a.z-b.z)){
    g.beginPath();f.v.forEach(([a,b],i)=>g[i?'lineTo':'moveTo'](x+r*a,y+r*b));
    g.closePath();g.fillStyle=g.strokeStyle=f.color;g.lineWidth=.4;g.fill();g.stroke();
  }
}
function flareSprite(green){
  const tile=document.createElement('canvas');tile.width=tile.height=112;
  const g=tile.getContext('2d'), glow=g.createRadialGradient(56,56,0,56,56,52);
  glow.addColorStop(0,'#ffffef');glow.addColorStop(.09,green?'#d6ffe7':'#ffefbf');
  glow.addColorStop(.25,green?'#80d7aaaa':'#ffa65aaa');glow.addColorStop(1,'#00000000');
  g.fillStyle=glow;g.fillRect(0,0,112,112);
  g.translate(56,56);g.rotate(-.18);
  for(const [radius,width] of [[54,2],[39,1.6],[20,1],[17,.9]]){
    g.fillStyle='#fffee5';g.beginPath();g.moveTo(-radius,0);g.lineTo(0,-width);
    g.lineTo(radius,0);g.lineTo(0,width);g.closePath();g.fill();
    g.rotate(radius===54?Math.PI/2:Math.PI/4);
  }
  return tile;
}
export function scene(canvas,layer){
  const ctx=canvas.getContext('2d'),rnd=seeded(241225);
  const title=canvas.parentElement.querySelector('.greeting');
  const panel=canvas.parentElement.querySelector('.panel');
  const densityRandom=seeded(251225);
  const glintRandom=seeded(Math.floor(Math.random()*4294967296));
  const points=[],ornaments=new Map();
  const jewels=[[243,196,115],[224,165,81],[234,206,153],
    [177,38,54],[147,23,43],[196,54,48],
    [30,122,73],[22,97,65],[50,134,90]].map(metalSprite);
  const lampCore=radialSprite([[0,'#fffff5'],[.16,'#fffce6'],[.30,'#ffe9ac'],
    [.46,'#ffd477ee'],[.62,'#efae547c'],[.82,'#cd803624'],[1,'#cd803600']]);
  function ornament(kind,angle){
    const frame=(Math.round(angle*48/(2*Math.PI))%48+48)%48,key=kind+frame;
    if(!ornaments.has(key))ornaments.set(key,ornamentSprite(kind,frame*2*Math.PI/48));
    return ornaments.get(key);
  }
  function particle(x,y,z,color,r){
    const azimuth=rnd()*Math.PI*2;
    const radialSample=rnd();
    const vertical=rnd()*2-1;
    const radius=color<2 && densityRandom()<.68 ? .48*Math.cbrt(radialSample) : .48+1.02*radialSample;
    const horizontal=radius*Math.sqrt(1-vertical*vertical);
    points.push({x,y,z,color,r,ex:Math.cos(azimuth)*horizontal,ey:vertical*radius,ez:Math.sin(azimuth)*horizontal,phase:rnd()*6.28});
  }
  const needles=['#216440','#298057','#389265','#54a674','#a77940','#e7bd78','#b39a6c','#f5dca6'];
  const coreGreens=['#15492f','#1b5636','#216641','#31774c'];
  function ease(value){
    const t=Math.max(0,Math.min(1,value));
    return t*t*(3-2*t);
  }
  // A sprig is a fan of strokes. Its outer needles release first.
  for(let ring=0;ring<19;ring++){
    const h=ring/19, arms=Math.round(8+13*(1-h));
    for(let arm=0;arm<arms;arm++){
      const a=arm*2*Math.PI/arms+ring*2.4+rnd()*.17;
      const spread=(.65*(1-h)+.024)*(.86+.17*rnd());
      const base=-.70+1.49*h+(rnd()-.5)*.045;
      const branchTime=a+ring*.63;
      const beadSlot=6+(arm*7+ring*3)%6;
      for(let j=0;j<15;j++){
        const t=.13+.87*(j+rnd())/15;
        const side=j%2?1:-1;
        const theta=a+side*(1-t)*.21;
        const direction=a+side*(.32+.42*rnd());
        particle(Math.cos(theta)*spread*t,base+.085*(1-t)-.095*t*t,
          Math.sin(theta)*spread*t,j%3?0:1,.002+.003*rnd());
        const n=points.at(-1);
        n.tip=t;
        n.branchTime=branchTime;
        const length=(.025+.035*rnd())*(1-.48*h);
        n.dx=Math.cos(direction)*length;
        n.dz=Math.sin(direction)*length;
        n.dy=length*(.17+.48*rnd()-.44*t);
        const pigment=rnd();
        n.delay=.04+.34*(1-t)+.07*rnd();
        if(j===beadSlot || (j===beadSlot+1 && arm%3===0)){
          n.bead=true;
          n.color=(arm+3*ring)%13===0?3:2;
          n.r=(j===beadSlot ? .019 : .009)*(1-.48*h);

        }else{
          n.core=h<.75 && t<=.45;
          const cutoff=n.core ? .595 : .70;
          if(pigment<cutoff){points.pop();continue;}
          n.ink=Math.min(3,Math.floor((pigment-cutoff)/(1-cutoff)*4));
        }
      }
    }
  }
  for(let i=0;i<104;i++){
    const h=(i+rnd()*.6)/104,a=h*6.283*4.5+(rnd()-.5)*.10,r=.72*(1-h)+.01;
    particle(Math.cos(a)*r,-.78+1.61*h+.015*rnd(),Math.sin(a)*r,2,.006+rnd()*.008);
    points.at(-1).garland=true;
  }
  for(let i=0;i<75;i++){const h=rnd(),a=rnd()*6.283,r=.68*(1-h);particle(Math.cos(a)*r,-.68+1.48*h,Math.sin(a)*r,rnd()<.35?3:4,.021+rnd()*.015);}
  const branchTips=points.filter(p=>p.tip>.85&&!p.bead);
  const bowSlots=[1,4,6,9,11];
  const sectorWidth=2*Math.PI/bowSlots.length;
  const bowOffset=Math.random()*2*Math.PI;
  // Keep one bow per sector, then shuffle which height each sector gets.
  const bowAngles=bowSlots.map((_,sector)=>bowOffset+(sector+(Math.random()-.5)*.22)*sectorWidth);
  for(let i=bowAngles.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [bowAngles[i],bowAngles[j]]=[bowAngles[j],bowAngles[i]];
  }
  for(let i=0;i<13;i++){
    const bowIndex=bowSlots.indexOf(i);
    const h=.07+.76*(i/13)**1.35,r=.70*(1-h);
    const a=bowIndex<0 ? i*2.40+.45 : bowAngles[bowIndex];
    particle(Math.cos(a)*r,-.73+1.48*h,Math.sin(a)*r,2,.088);
    const p=points.at(-1);
    p.kind=bowIndex<0?'bell':'bow';
    if(p.kind==='bell'){
      p.r*=.54-.12*h;
      const distance=n=>(n.x-p.x)**2+(n.y-p.y)**2+(n.z-p.z)**2;
      p.anchor=branchTips.reduce((best,n)=>distance(n)<distance(best)?n:best);
      p.x=p.anchor.x;p.z=p.anchor.z;p.y=p.anchor.y-p.r*1.48;
    }
    // At zero sprite yaw the ribbon faces +Z; its front should face out of the tree.
    p.phase=p.kind==='bow' ? a-Math.PI/2 : a;
    p.ex=Math.cos(a)*1.13;p.ez=Math.sin(a)*1.13;p.ey=(h-.45)*1.65;
  }
  // Weave small bulbs between the metal beads. Keep some inside the scattered core.
  for(let i=0;i<90;i++){
    const h=((i+rnd()*.6)/90)**1.25;
    const a=h*Math.PI*9+.09,r=.72*(1-h)+.012;
    particle(r*Math.cos(a),-.78+1.61*h,r*Math.sin(a),4,.020+.012*rnd());
    const bulb=points.at(-1);
    bulb.garland=true;
    if(i%3===0){bulb.ex*=.38;bulb.ey*=.38;bulb.ez*=.38;}
    bulb.trail=i%6===0;
  }
  const detailRandom=seeded(32764);
  const mainBeads=points.filter(p=>p.bead);
  const dustRandom=seeded(18724);
  const driftRandom=seeded(61027);
  for(const main of mainBeads){
    const finish=detailRandom();
    const family=finish<.63?0:finish<.83?3:6;
    const green=family===6;
    const tone=family+Math.floor(detailRandom()*3);
    const density=detailRandom()**1.65;
    const height=(main.y+.8)/1.65;
    const count=Math.floor(density*(8-3*height));
    const cluster={green,branch:main.branchTime,bearing:Math.atan2(main.z,main.x)};
    main.cluster=cluster;main.tone=tone;
    // Half are pinpoints, roughly a third are pearls, and the largest carry the reflections.
    const rank=detailRandom();
    const radius=rank<.50 ? .003+.012*rank : rank<.85 ? .013+.020*(rank-.50)/.35 : .036+.030*((rank-.85)/.15)**2.5;
    main.r=radius*(1-.48*height);
    for(let j=0;j<count;j++){
      const a=detailRandom()*Math.PI*2;
      const offset=.009+.045*Math.sqrt(detailRandom())*(1-.5*height);
      particle(main.x+Math.cos(a)*offset,main.y+(detailRandom()-.5)*offset,
        main.z+Math.sin(a)*offset,2,main.r*(.19+.51*detailRandom()));
      const bead=points.at(-1);
      bead.bead=true;bead.cluster=cluster;
      bead.tone=family+Math.max(0,Math.min(2,tone-family+Math.round((detailRandom()-.5)*2)));
      bead.delay=main.delay;
    }
    const flecks=2+Math.floor(density*4);
    for(let j=0;j<flecks;j++){
      const halo=detailRandom()<.35;
      const spread=halo ? .21 : .056;
      const outward=halo ? .66*(1-height)+.055+detailRandom()**1.6*.23 : 0;
      const originX=halo?Math.cos(cluster.bearing)*outward:main.x;
      const originZ=halo?Math.sin(cluster.bearing)*outward:main.z;
      particle(originX+(detailRandom()-.5)*spread,main.y+(detailRandom()-.5)*spread,
        originZ+(detailRandom()-.5)*spread,1,.0018+.0038*detailRandom());
      const dust=points.at(-1);
      dust.mote=true;dust.cluster=cluster;
      dust.height=Math.max(0,Math.min(.999,(dust.y+.81)/1.65));
      dust.strand=Math.floor(dustRandom()*3)*Math.PI*2/3+(dustRandom()-.5)*1.5;
      dust.rise=.022+.022*dustRandom();
      dust.shell=.83+.30*dustRandom();
      // Bias travel toward short excursions; each mote keeps its own heading and pace.
      dust.reach=.28*driftRandom()**2.3;
      const heading=(driftRandom()-.5)*1.7;
      dust.outward=Math.cos(heading);
      dust.sideways=Math.sin(heading);
      dust.driftRate=.23+.49*driftRandom();
      dust.glints=dustRandom()<.24;
      dust.frequency=8+8*dustRandom();
      dust.delay=.04+.10*detailRandom();
    }
  }
  let angle=.36,expanded=false,blend=0,W=0,H=0,images=[],drag=null,last=0,alive=true,raf;
  const bounds={center:0,scale:0,radius:0};
  const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
  let reduce=motionPreference.matches;
  const ordered=points.slice();
  const byDepth=(a,b)=>a.depth-b.depth;
  const sparkleMotes=points.filter(p=>p.mote && p.glints && p.reach>.10);
  const bells=points.filter(p=>p.kind==='bell');
  const bulbs=points.filter(p=>p.color===4);

  // Branches and lamps rotate together. Cache the closest light in tree space.
  for(const needle of points){
    if(needle.tip===undefined || needle.bead)continue;
    let nearest=.17**2;
    for(const bulb of bulbs){
      const distance=(needle.x-bulb.x)**2+(needle.y-bulb.y)**2+(needle.z-bulb.z)**2;
      if(distance>=nearest)continue;
      nearest=distance;
      needle.lightSource=bulb;
    }
    needle.lightFalloff=(1-nearest/.17**2)**2;
  }
  for(const p of bulbs){
    p.emission=.72+1.85*detailRandom()**2.5;
    p.pulseRate=.00065+.00125*detailRandom();
  }
  const flares=[flareSprite(false),flareSprite(true)];
  const garland=points.filter(p=>p.garland);
  const breathRandom=seeded(241202);
  const dynamicLights=[];
  // Garland points are in strand order. Distribute the steady lights from base to tip.
  for(let start=0;start<garland.length;start+=4){
    const count=Math.min(4,garland.length-start);
    const steady=Math.floor(breathRandom()*count);
    for(let i=0;i<count;i++){
      if(i!==steady)dynamicLights.push(garland[start+i]);
    }
  }
  // Shuffle once so the three tempos are interleaved across both strands.
  for(let i=dynamicLights.length-1;i>0;i--){
    const j=Math.floor(breathRandom()*(i+1));
    [dynamicLights[i],dynamicLights[j]]=[dynamicLights[j],dynamicLights[i]];
  }
  dynamicLights.forEach((p,i)=>{
    let rise,fade;
    if(i<80){
      rise=.25+.15*breathRandom();
      fade=.30+.25*breathRandom();
    }else if(i<130){
      rise=.30+.20*breathRandom();
      fade=.60+.40*breathRandom();
    }else{
      const duration=2+breathRandom();
      rise=duration*.4;
      fade=duration-rise;
    }
    const start=-(rise+fade)+breathRandom()*(rise+fade+2);
    p.breath={rise,fade,start,amplitude:(i<80?1.42:1.75)+.65*breathRandom()};
  });
  const flashGroups=[dynamicLights,bulbs.filter(p=>!p.garland),mainBeads,sparkleMotes];
  let previousAngle=angle,activeFlash=null,lastTarget=null,nextAccent=.22;
  let firstQuickPending=true;
  function updateAccent(time){
    if(reduce){
      activeFlash=null;
      nextAccent=time+1;
      return;
    }
    if(activeFlash && time>=activeFlash.end)activeFlash=null;
    if(time>=nextAccent){
      // Start on a foreground metal ornament with room for a readable highlight.
      const group=lastTarget?flashGroups[Math.floor(glintRandom()*flashGroups.length)]:mainBeads;
      const rect=canvas.getBoundingClientRect();
      const cards=blend>.42?images.map(node=>node.getBoundingClientRect()):[];
      const candidates=group.filter(p=>{
        if(p===lastTarget || p.screenX<4 || p.screenX>W-4 || p.screenY<4 || p.screenY>H-4)return false;
        if(blend<.5 && p.depth<.025 || p.mote && p.dustFade<.75)return false;
        if(!lastTarget && (p.size<2.5 || p.incident>.9))return false;
        const x=rect.left+p.screenX,y=rect.top+p.screenY;
        return !cards.some(r=>x>r.left-14 && x<r.right+14 && y>r.top-14 && y<r.bottom+14);
      });
      nextAccent=time+.5;
      if(!candidates.length)return;
      const target=candidates[Math.floor(glintRandom()*candidates.length)];
      const roll=glintRandom();
      const quick=lastTarget!==null && (firstQuickPending || roll<.44);
      const burst=quick && !firstQuickPending && roll<.09;
      if(quick)firstQuickPending=false;
      const slow=lastTarget!==null && !quick && roll>=.81;
      const duration=quick?.32+.22*glintRandom():slow?2+2*glintRandom():.7+.7*glintRandom();
      const rise=quick?.07+.06*glintRandom():duration*(.34+.22*glintRandom());
      const strength=(slow?1.0:1.25)*(.9+.2*glintRandom());
      activeFlash={target,start:time,end:time+duration,rise,strength,burst,energy:0};
      lastTarget=target;
      const pause=quick && !burst?.40+.40*glintRandom():1+.75*glintRandom();
      nextAccent=activeFlash.end+pause+(burst?.6:0);
    }
    if(activeFlash){
      const f=activeFlash,age=time-f.start;
      const level=age<f.rise?ease(age/f.rise):ease((f.end-time)/(f.end-f.start-f.rise));
      f.energy=f.strength*level;
    }
  }
  const effect=createChoreography(), reactions=reactionLayer(canvas);
  let handControl=false,frames=0;
  let bellAngle=angle,bellSpeed=0,manualRotation=false;
  let spin=0;
  // Cache spring coefficients by response time; each particle retains its own velocity.
  const springs=Array.from({length:20},(_,i)=>({rate:3.8+i*.95,decay:1}));
  function turn(amount){
    if(!amount)return;
    manualRotation=true;
    angle+=amount;
  }
  for(const p of points){
    const bearing=Math.atan2(p.z,p.x)+.12*Math.sin(p.phase);
    const branchRadius=Math.max(.06,.68*(.84-p.y)/1.57);
    const outer=Math.min(1,Math.hypot(p.x,p.z)/branchRadius);
    p.mobility=p.kind?0:outer*outer*(.65+.35*Math.abs(Math.sin(p.phase)));
    const branch=p.cluster?.branch ?? p.branchTime ?? bearing;
    const sector=.5+.5*Math.sin(2.7*branch+.8*p.y);
    const grain=.5+.5*Math.sin(p.phase*2.3);
    const loose=p.mote||p.bead||p.color>=2;
    p.spring=springs[Math.min(19,Math.floor((loose?0:5)+8*sector+6*grain))];
    p.follow=p.kind?0:(loose ? .58 : .20)*(.36+1.1*sector+.35*grain);
    p.lift=.025+.22*grain*sector;
    p.bend=0;p.bendSpeed=0;
    const normalAngle=p.garland?p.phase:bearing;
    p.normalX=Math.cos(normalAngle);p.normalZ=Math.sin(normalAngle);
    p.delay??=p.kind ? .38 : p.color===4 ? .06 : .28;
    p.drift=.012+.022*Math.abs(Math.sin(p.phase));
  }
  const bloom=radialSprite([[0,'#ffe4a2ae'],[.12,'#ffdb9792'],[.30,'#f7b96269'],
    [.53,'#e19c4d34'],[.79,'#de954416'],[1,'#de954400']]);
  const grains=[dustSprite(-.48),dustSprite(.72)];
  function drawMetalGlint(p,level,progress){
    if(level<.02)return;
    const angle=3.35+.35*p.incident+1.45*progress;
    ctx.globalAlpha=Math.min(.94,level);
    ctx.lineWidth=Math.max(.8,p.size*.14);
    ctx.strokeStyle=p.cluster?.green?'#d6f1d9':'#ffe6ac';
    ctx.beginPath();
    ctx.arc(p.screenX,p.screenY,p.size*.39,angle-.50,angle+.50);
    ctx.stroke();
  }
  const distantDust=[],nearDust=[];
  for(let i=0;i<1600;i++){
    const depth=dustRandom()**2;
    const grain={x:dustRandom(),y:dustRandom(),depth,phase:dustRandom()*Math.PI*2,
      frequency:9+10*dustRandom(),speed:.35+.60*dustRandom(),glints:dustRandom()<.12,
      sprite:grains[i%2],rank:i/1600};
    grain.restDistance=1.55-depth*.77;
    (depth>.78?nearDust:distantDust).push(grain);
  }
  let dustTime=0;
  function drawDust(field){
    const density=Math.min(1,Math.max(.40,W*H/1152000));
    const parallax=reduce?0:Math.sin(angle)*18;
    for(const d of field){
      if(d.rank>=density)break;
      const t=dustTime*d.speed;
      const projection=1/(d.restDistance+.018*Math.sin(t*.23+d.phase));
      const driftX=(Math.sin(t*.32+d.phase)*8+Math.cos(t*.53-d.phase)*3+parallax)*projection;
      const driftY=(Math.cos(t*.27+d.phase)*6-t*1.9)*projection;
      // Wrap beyond the viewport so a drifting grain re-enters without a visible jump.
      const spanX=W+20,spanY=H+20;
      const zoom=d.restDistance*projection;
      const px=((d.x-.5)*zoom+.5)*spanX+driftX;
      const py=((d.y-.5)*zoom+.5)*spanY+driftY;
      const x=((px%spanX+spanX)%spanX)-10;
      const y=((py%spanY+spanY)%spanY)-10;
      const flash=reduce?0:glitter(d,dustTime);
      const size=(3.8+2.6*d.depth)*projection;
      ctx.globalAlpha=(.14+.10*d.depth+.20*flash)*projection*.76;
      ctx.drawImage(d.sprite,x-size/2,y-size/2,size,size);
    }
  }
  const dustLights=['#ffcc82','#b6e4c6'].map(color=>{
    const tile=document.createElement('canvas');tile.width=tile.height=32;
    const g=tile.getContext('2d'),light=g.createRadialGradient(16,16,0,16,16,16);
    light.addColorStop(0,'#ffffeb');light.addColorStop(.16,color);
    light.addColorStop(.45,color+'78');light.addColorStop(1,color+'00');
    g.fillStyle=light;g.fillRect(0,0,32,32);
    return tile;
  });
  let dirty=true,scale=1,cy=0,lastRatio=0;
  const observer=new ResizeObserver(()=>{dirty=true;});
  for(const el of [canvas,title,panel])observer.observe(el);
  function resize(dpr){
    W=canvas.clientWidth;H=canvas.clientHeight;
    if(!W||!H)return;
    dirty=false;lastRatio=dpr;
    canvas.width=W*dpr;canvas.height=H*dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const stageTop=canvas.getBoundingClientRect().top;
    const top=title.getBoundingClientRect().bottom-stageTop+16;
    const bottom=panel.getBoundingClientRect().top-stageTop-12;
    const available=Math.max(1,bottom-top);
    scale=Math.max(1,Math.min(W*(W<720?.52:.31),available/2.28,(available-28)/2.06));
    const upperExtent=.93*scale+2*Math.max(14,.11*scale);

    cy=(top+bottom+upperExtent-1.13*scale)/2;
  }
  function draw(now){
    if(!alive)return;raf=requestAnimationFrame(draw);
    if(document.hidden||canvas.parentElement.hidden){last=now;return;}
    const dpr=Math.min(1.7,devicePixelRatio||1);
    if(dirty||lastRatio!==dpr)resize(dpr);
    if(!W||!H){last=now;return;}
    frames++;
    reduce=motionPreference.matches;
    const dt=Math.min(50,now-last);last=now;

    if(!handControl&&!expanded&&!reduce&&!manualRotation&&drag===null)angle+=dt*.000085;
    // Signed angular speed lets outer grains trail a reversal before catching up.
    const velocity=(angle-previousAngle)*1000/Math.max(1,dt);
    previousAngle=angle;
    const target=reduce?0:Math.max(-1,Math.min(1,velocity/4.8));
    spin+=(target-spin)*(1-Math.exp(-dt/95));
    for(const spring of springs)spring.decay=Math.exp(-spring.rate*dt/1000);
    const intensity=Math.min(1,Math.abs(spin));
    const step=dt/1000;
    if(!reduce)dustTime+=step;
    bellSpeed+=((angle-bellAngle)*62-bellSpeed*9)*step;
    bellAngle+=bellSpeed*step;
    if(reduce){bellAngle=angle;bellSpeed=0;}
    const cx=W*.5;
    const fx=effect.frame(now,reduce,W,H,scale,cy),reach=W*.5+scale*1.15;
    const compact=Math.max(fx.ball*(1-fx.burst),fx.ribbon,fx.phone);
    const phoneCos=Math.cos(fx.tilt),phoneSin=Math.sin(fx.tilt);
    blend+=((expanded&&!fx.react?1:0)-blend)*(reduce?1:1-Math.exp(-dt/(fx.react?145:425)));
    bounds.center=cy;bounds.scale=bounds.radius=scale;

    const ca=Math.cos(angle),sa=Math.sin(angle);
    ctx.clearRect(0,0,W,H);
    ctx.globalAlpha=1;
    drawDust(distantDust);
    for(let i=0;i<points.length;i++){
      const p=points[i], u=ease((blend-p.delay)/(1-p.delay));
      p.travel=u;
      const arc=u*(1-u);
      const drift=reduce?0:Math.sin(now*.00072+p.phase)*u*p.drift;
      const sway=reduce||p.tip===undefined?0:.009*(1-u)*p.tip*p.tip*Math.sin(now*.00086+p.branchTime);
      // Integrate a critically damped spring exactly over this frame, including reversals.
      const goal=target*p.follow*(.23*p.mobility*(1-u)+.72*u);
      const spring=p.spring,error=p.bend-goal;
      const impulse=p.bendSpeed+spring.rate*error;
      p.bend=reduce?0:goal+(error+impulse*step)*spring.decay;
      p.bendSpeed=reduce?0:(p.bendSpeed-spring.rate*impulse*step)*spring.decay;
      let homeX=p.x,homeY=p.y,homeZ=p.z;
      if(p.mote){
        const h=(p.height+dustTime*p.rise)%1;
        const eddy=Math.sin(dustTime*.82+h*13+p.phase);
        const bearing=p.strand+9.6*h+.09*dustTime+.13*eddy;
        const radius=(.69*(1-h)+.026)*p.shell*(1+.045*eddy);
        const driftWave=.68+.32*Math.sin(dustTime*p.driftRate+p.phase);
        const offset=p.reach*driftWave;
        const radial=radius+offset*p.outward,side=offset*p.sideways;
        const cos=Math.cos(bearing),sin=Math.sin(bearing);
        homeX=radial*cos-side*sin;homeZ=radial*sin+side*cos;
        p.outsideLight=offset/.28*(1-u);
        homeY=-.81+1.65*h+.013*eddy;
        const wrapFade=ease(Math.min(h,1-h)/.055);
        p.dustFade=wrapFade+(1-wrapFade)*ease((u-.95)/.05);
      }
      const baseX=homeX+(p.ex-homeX)*u,baseZ=homeZ+(p.ez-homeZ)*u;
      const trail=Math.sin(p.bend), radial=Math.cos(p.bend)+Math.abs(p.bend)*p.lift;
      const x=baseX*radial+baseZ*trail+homeZ*arc*.9+drift+sway;
      const z=baseZ*radial-baseX*trail-homeX*arc*.9;
      const y=homeY+(p.ey-homeY)*u+.18*arc+drift*.58+sway*.5;
      const rx=x*ca-z*sa,rz=x*sa+z*ca,k=3.6/(3.6-rz);
      const facing=(p.normalX*ca-p.normalZ*sa)*-.48+(p.normalX*sa+p.normalZ*ca)*.877;
      p.incident=ease((facing+.32)/1.27);
      p.shine=ease((facing-.50)/.50)*(p.garland?1:1-u);
      const lit=p.incident;
      p.exposure=1-(1-u)*(1-lit)*(.62+.12*intensity);
      if(p.tip!==undefined&&!p.bead){
        const taper=(1-u)*scale*k;
        p.strokeX=(p.dx*ca-p.dz*sa)*taper;
        p.strokeY=-p.dy*taper;
      }
      p.lastX=p.screenX;p.lastY=p.screenY;
      const seed=(p.phase*7.31)%1;
      let px=rx*(1+.2*fx.flat)*(1-.34*fx.pull)+y*(.32*fx.fly-fx.shake);
      let py=y*(1-.58*fx.flat)*(1-.34*fx.pull);
      let depth=rz;
      px=px*(1+.55*fx.squash)+fx.lean*(y+.94);
      py+=fx.hop-fx.squash*(y+.94);
      if(fx.react){
        const crown=ease((y+.42)/1.44);
        px+=fx.bend*crown;
        py-=.31*fx.bow*crown*crown+fx.bend*px*crown;
      }
      if(fx.phone){
        const u=2*(seed-Math.floor(seed))-1,cap=ease((Math.abs(u)-.56)/.16);
        const thick=.043+.076*cap,grain=p.phase*23.71;
        const x=.5*u,y=.22-.18*u*u-.08*cap+thick*(2*(grain-Math.floor(grain))-1);
        px+=(x*phoneCos+y*phoneSin-px)*fx.phone;
        py+=(y*phoneCos-x*phoneSin-py)*fx.phone;
        depth+=(thick*Math.sin(p.phase*37)-depth)*fx.phone;
      }
      if(fx.ball){
        const h=2*seed-1,radius=.157*Math.sqrt(Math.max(0,1-h*h));
        px+=(radius*Math.cos(p.phase*17)-px)*fx.ball;
        py+=(.157*h-py)*fx.ball;
        depth+=(radius*Math.sin(p.phase*17)-depth)*fx.ball;
      }
      if(fx.ribbon){
        const v=(seed+fx.beat*.36)%1,wave=Math.sin(Math.PI*v);
        const helix=p.phase*5+v*11-fx.beat*4;
        const weight=fx.ribbon*ease(((p.phase*2.83)%1-.1)/.2);
        const sx=fx.tipX*v+wave*(.24*Math.sin(v*6+fx.beat*2)+.08*Math.cos(helix));
        const sy=-.72+(fx.tipY+.72)*v+wave*(.32+.07*Math.sin(helix));
        px+=(sx-px+.46*(1-weight)*Math.sin(p.phase))*weight;
        py+=(sy-py)*weight;
        depth+=(.14*wave*Math.sin(helix)-depth)*weight;
      }
      if(fx.loose){
        const loose=fx.loose*ease((seed+.28*Math.hypot(rx,rz)-.32)/.64);
        const twist=loose*(.5+p.phase*.14);
        px+=(rx*Math.cos(twist)+rz*Math.sin(twist))*(1+.78*loose)-rx
          +loose*.28*Math.cos(p.phase)+fx.shake*y*fx.loose*seed*1.6;
        py+=loose*.14*Math.sin(p.phase*3+dustTime*6);
      }
      const wake=fx.trail?fx.trail*ease((seed-.43)/.55):0;
      py+=Math.abs(wake)*.3*Math.sin(p.phase*4);
      if(fx.burst){
        const a=p.phase+fx.curl,r=fx.burst*(.42+2.32*seed*seed);
        if(fx.drop){
          const distance=r*(p.kind||p.bead?1.24:.86);
          px+=Math.cos(a)*distance*1.32;
          py+=(.48+.69*Math.sin(a))*distance-fx.drop*(1.45+seed*1.3);
        }else{
          const radial=Math.atan2(py+.15*Math.sin(a),px+.15*Math.cos(a))+fx.curl+.42*Math.sin(p.phase*2);
          px=px*(1-.47*fx.burst)+Math.cos(radial)*r;
          py=py*(1-.47*fx.burst)+Math.sin(radial)*r;
        }
        depth+=fx.burst*.85*Math.sin(p.phase*5);
      }
      const zoom=fx.burst||compact?3.6/(3.6-depth):k;
      p.screenX=cx+(fx.fly+wake)*reach+px*scale*zoom;
      p.screenY=cy-py*scale*zoom;p.depth=depth;p.size=p.r*scale*zoom*2*(1-.52*compact);
      if(p.garland){
        p.radiance=.67+.23*p.incident+.80*p.shine**5;
        if(p.breath && !reduce){
          const {rise,fade,amplitude}=p.breath;
          const end=p.breath.start+rise+fade;
          if(dustTime>=end)p.breath.start=end+1+2*breathRandom();
          const age=dustTime-p.breath.start;
          const wave=age<rise?ease(age/rise):ease(1-(age-rise)/fade);
          p.radiance=.12+.10*p.incident+.32*p.shine**5+amplitude*wave;
        }
      }else if(p.color===4){
        const pulse=reduce?1:.87+.13*Math.sin(now*p.pulseRate*.72+p.phase);
        p.radiance=p.emission*pulse*(.86+.18*p.depth+.18*p.incident);
      }
    }
    // Pins are projected branch tips, so drag inertia affects only the hanging body.
    for(const p of bells){
      const fixed=(1-compact)*(1-p.travel)*(1-Math.min(1,fx.burst*3));
      p.swing=Math.max(-.52,Math.min(.52,(angle-bellAngle)*2.2))*fixed;
      const drop=p.size*.74;
      p.screenX+=(p.anchor.screenX+Math.sin(p.swing)*drop-p.screenX)*fixed;
      p.screenY+=(p.anchor.screenY+Math.cos(p.swing)*drop-p.screenY)*fixed;
    }
    updateAccent(dustTime);
    if(activeFlash && activeFlash.target.color===4){
      activeFlash.target.radiance+=activeFlash.energy;
    }
    // Most frames are already nearly sorted. Reuse the comparator.
    ordered.sort(byDepth);
    for(const p of ordered){
      if(fx.flash>.03&&(p.mote||p.trail||p.garland)&&Number.isFinite(p.lastX)){
        const dx=p.screenX-p.lastX,dy=p.screenY-p.lastY;
        const stretch=Math.min(3,62/Math.max(1,Math.hypot(dx,dy)));
        ctx.globalAlpha=.7*fx.flash;
        ctx.strokeStyle='#ffcd73';ctx.lineWidth=1.35;
        ctx.beginPath();ctx.moveTo(p.screenX-dx*stretch,p.screenY-dy*stretch);
        ctx.lineTo(p.screenX,p.screenY);ctx.stroke();
      }
      // Fade needles into gold dust as the strands and orb form.
      if((fx.ball||fx.ribbon||fx.phone)&&p.tip!==undefined&&!p.bead){
        const gold=Math.max(fx.ball,fx.ribbon,fx.phone);
        ctx.globalAlpha=gold*(.45+.25*Math.sin(p.phase*7+dustTime*4));
        ctx.fillStyle='#ffce74';
        const diameter=Math.max(.9,Math.min(3,p.size));
        ctx.fillRect(p.screenX-diameter*.5,p.screenY-diameter*.5,diameter,diameter);
        if(gold>=.999)continue;
      }
      if(p.mote){
        const flash=reduce?0:glitter(p,dustTime,9);
        const front=ease((p.depth+.65)/1.3);
        const baseSize=Math.min(8,Math.max(3.8,p.size*1.8+2))*(1+.30*front+.24*p.outsideLight);
        const size=baseSize*(1.10+.40*p.outsideLight+.7*fx.flash);
        ctx.globalAlpha=p.dustFade*Math.min(1,.25+.14*front+.27*p.outsideLight+.18*flash);
        ctx.drawImage(grains[Number(p.phase>Math.PI)],p.screenX-size/2,p.screenY-size/2,size,size);
        if(p===activeFlash?.target){
          const pulse=Math.min(1,activeFlash.energy);
          const x=p.screenX,y=p.screenY;
          ctx.globalAlpha=p.dustFade*pulse;
          ctx.fillStyle='#fff9df';
          ctx.beginPath();ctx.arc(x,y,.65+size*.09*pulse,0,2*Math.PI);ctx.fill();
        }
        continue;
      }
      if(p.tip!==undefined&&!p.bead){
        const u=p.travel;
        ctx.globalAlpha=Math.min(1,.76+.21*p.depth+.16*p.tip)*(.60+.40*p.exposure)*(1-Math.max(fx.ball,fx.ribbon,fx.phone));
        const ink=u>.55?4+p.ink:p.ink;
        ctx.fillStyle=ctx.strokeStyle=p.core && u<=.55 ? coreGreens[ink] : needles[ink];
        if(u<.93){
          ctx.lineWidth=Math.max(.75,p.size*.77);
          ctx.beginPath();ctx.moveTo(p.screenX-p.strokeX,p.screenY-p.strokeY);
          ctx.lineTo(p.screenX,p.screenY);ctx.stroke();
          if(p.lightSource && u<.55){
            const alpha=ctx.globalAlpha;
            ctx.globalAlpha*=p.lightFalloff*Math.min(1,p.lightSource.radiance*.60)*(1-ease(u/.55));
            ctx.strokeStyle='#b7c778';
            ctx.lineWidth*=.72;
            ctx.beginPath();ctx.moveTo(p.screenX-.60*p.strokeX,p.screenY-.60*p.strokeY);
            ctx.lineTo(p.screenX,p.screenY);ctx.stroke();
            ctx.globalAlpha=alpha;
          }
        }
        const grain=Math.max(.68,p.size*(.55+.35*u));
        if(p.shine>.6)ctx.fillStyle=p.core && u<=.55?'#73ab83':'#c0dacf';
        ctx.fillRect(p.screenX-grain/2,p.screenY-grain/2,grain,grain);
        continue;
      }
      let size=p.size*(1+.35*fx.flash);
      if(p.color===4){
        size*=.85+.45*p.radiance;
      }
      const sprite=p.kind?ornament(p.kind,angle+p.phase+(reduce?0:blend*.16*Math.sin(now*.0016+p.phase)))
        :p.color===4?lampCore:jewels[p.tone??(p.color===3?3:0)];
      ctx.globalAlpha=Math.min(1,.89+p.depth*.13);
      if(!p.kind)ctx.globalAlpha*=p.color===4?Math.min(1,p.radiance):.35+.65*p.exposure;
      if(p.breath && p.color===2 && !reduce)ctx.globalAlpha*=.32+.68*Math.min(1,p.radiance);
      if(p.trail&&expanded&&!reduce&&blend<.88&&Number.isFinite(p.lastX)){
        const dx=p.screenX-p.lastX,dy=p.screenY-p.lastY;
        const stretch=Math.min(4,24/Math.max(1,Math.hypot(dx,dy)));
        ctx.strokeStyle='rgba(255,202,121,.62)';ctx.lineWidth=1.5;
        ctx.beginPath();ctx.moveTo(p.screenX-dx*stretch,p.screenY-dy*stretch);
        ctx.lineTo(p.screenX,p.screenY);ctx.stroke();
      }
      if(p.anchor && p.travel<1&&fx.burst<.02&&compact<.05){
        ctx.save();
        ctx.globalAlpha*=1-p.travel;
        ctx.strokeStyle='#c1a476';ctx.lineWidth=Math.max(.65,size*.04);
        ctx.beginPath();ctx.moveTo(p.anchor.screenX,p.anchor.screenY);
        ctx.lineTo(p.screenX-Math.sin(p.swing)*size*.4,p.screenY-Math.cos(p.swing)*size*.4);
        ctx.stroke();ctx.restore();
        ctx.save();ctx.translate(p.screenX,p.screenY);ctx.rotate(-p.swing);
        ctx.drawImage(sprite,-size/2,-size/2,size,size);ctx.restore();
      }else{
        ctx.drawImage(sprite,p.screenX-size/2,p.screenY-size/2,size,size);
      }
      if(p.garland && p.color===2){
        const crest=ease((p.radiance-.48)/1.65);
        if(p.breath && !reduce){
          const progress=ease((dustTime-p.breath.start)/(p.breath.rise+p.breath.fade));
          drawMetalGlint(p,crest,progress);
        }else{
          const diameter=size*(1.2+2.3*crest);
          ctx.globalAlpha=crest;
          ctx.drawImage(lampCore,p.screenX-diameter/2,p.screenY-diameter/2,diameter,diameter);
        }
      }
      if(p.bead){
        const rim=p.shine*p.shine;
        if(rim<.03)continue;
        ctx.globalAlpha=rim*.92;
        ctx.strokeStyle=p.cluster.green?'#cbe0cd':'#ffe8b3';
        ctx.lineWidth=Math.max(.65,size*.11);
        ctx.beginPath();ctx.arc(p.screenX,p.screenY,size*.4,3.12,5.04);ctx.stroke();
      }
    }
    // Add spilled light after occlusion, with much less spill from distant bulbs.
    ctx.globalCompositeOperation='lighter';
    for(const lamp of bulbs){
      const excess=Math.max(0,lamp.radiance-.92);
      if(excess===0)continue;
      const size=lamp.size*(2.35+1.85*excess);
      const front=Math.max(.15,Math.min(1,.65+lamp.depth*.8));
      ctx.globalAlpha=Math.min(.84,.65*excess)*front;
      ctx.drawImage(bloom,lamp.screenX-size/2,lamp.screenY-size/2,size,size);
      if(excess>.55){
        const spill=size*2.35;
        ctx.globalAlpha*=.28*excess;
        ctx.drawImage(bloom,lamp.screenX-spill/2,lamp.screenY-spill/2,spill,spill);
      }
    }
    // Keep accents visible through the needles, with one set of rays at a rare peak.
    if(activeFlash && activeFlash.energy>.02){
      const p=activeFlash.target,energy=activeFlash.energy;
      const tint=Number(Boolean(p.cluster?.green));
      const diameter=Math.max(12,Math.min(30,scale*.09));
      if(p.bead || (p.garland && p.color===2)){
        const progress=ease((dustTime-activeFlash.start)/(activeFlash.end-activeFlash.start));
        drawMetalGlint(p,energy,progress);
      }else{
        const size=diameter*(.6+.4*energy);
        ctx.globalAlpha=Math.min(.54,energy*.45);
        ctx.drawImage(dustLights[tint],p.screenX-size/2,p.screenY-size/2,size,size);
      }
      if(activeFlash.burst && energy>.72){
        const peak=ease((energy-.72)/.55);
        const size=diameter*(.7+.3*peak);
        ctx.globalAlpha=.72*peak;
        ctx.drawImage(flares[tint],p.screenX-size/2,p.screenY-size/2,size,size);
      }
    }
    ctx.globalCompositeOperation='source-over';
    ctx.globalAlpha=(1-blend)*(1-fx.ball)*(1-.8*fx.ribbon)*(1-.68*fx.bow)*(1-fx.phone);
    ctx.save();
    ctx.translate(fx.star*reach+(1.87*fx.lean+fx.bend)*scale,(.31*fx.bow+1.87*fx.squash-fx.hop+.42*fx.star**2+1.7*fx.fall)*scale);
    const sy=cy-.93*scale,rad=Math.max(14,scale*.125)*(1+.33*fx.spark);
    const halo=ctx.createRadialGradient(cx,sy,0,cx,sy,rad*1.6);
    halo.addColorStop(0,'#ffd89158');halo.addColorStop(1,'#ffd89100');
    ctx.fillStyle=halo;ctx.fillRect(cx-2*rad,sy-2*rad,4*rad,4*rad);
    drawTopper(ctx,cx,sy,rad,angle+fx.star*3.6+fx.nod);
    ctx.restore();
    ctx.globalAlpha=1;
    drawDust(nearDust);
    reactions.draw(fx,W,H,scale,cy,.93+fx.hop-1.87*fx.squash-.31*fx.bow);
    ctx.globalAlpha=1;
    const reveal=ease((blend-.42)/.58);
    if(reveal<=.01&&images[0]?.style.visibility==='hidden')return;
    images.forEach((node,i)=>{const a=angle+2*Math.PI*i/images.length,z=Math.cos(a),x=Math.sin(a)*.84;
      const gift=flingGift(fx,i,x*scale*blend,(Math.sin(i*2.4)*.32-z*.1)*scale*blend,W,H);
      node.style.left=(cx+gift.x)+'px';node.style.top=(cy+gift.y)+'px';
      node.style.transform='translate(-50%,-50%) rotate('+gift.angle+'rad)';
      node.style.opacity=String(reveal*(.72+.27*z));node.style.visibility=reveal>.01?'visible':'hidden';node.style.zIndex=String(Math.round(12+z*5));});
  }
  canvas.addEventListener('pointerdown',e=>{drag=e.clientX;canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(drag===null)return;turn((e.clientX-drag)*.009);drag=e.clientX;});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,()=>{drag=null;});
  raf=requestAnimationFrame(draw);
  return {play:effect.play,spin:effect.spin,setHandControl(on){handControl=on;},get frames(){return frames;},tapBounds:()=>bounds,focus(index){images.forEach((image,i)=>image.classList.toggle("selected",i===index));},scatter(on){if(on!==expanded)effect.spin(null);expanded=on;},rotate:turn,items(list){layer.replaceChildren();images=list.map(item=>{const n=document.createElement(item.type==='photo'?'img':'span');if(item.type==='photo'){n.decoding='async';n.alt='';}else n.append(document.getElementById('envelope').content.cloneNode(true));n.className='floating';layer.append(n);return n;});},dispose(){observer.disconnect();reactions.dispose();alive=false;cancelAnimationFrame(raf);ornaments.clear();}};
}
