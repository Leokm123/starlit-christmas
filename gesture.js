import {profiles,threshold,cooldown,recognition as rules} from './gesture-config.js';

export function trackingInput(points,aspect=1){
  const inside=p=>p.x>.01&&p.x<.99&&p.y>.01&&p.y<.99;
  if(points?.length!==21||!points.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p.y)))
    return {name:'absent'};
  const palm=[0,5,9,13,17].map(i=>points[i]);
  if(!palm.every(inside)||Math.hypot((points[0].x-points[9].x)*aspect,points[0].y-points[9].y)<.025)
    return {name:'absent'};
  const x=1-palm.reduce((sum,p)=>sum+p.x,0)/5;
  if(!points.every(inside))return {name:'partial',x};
  // Reserve space for the outstretched fingers on each side of the mirrored palm.
  const xs=points.map(p=>1-p.x);
  const inset=extent=>Math.min(.38,Math.max(.20,extent+.125));
  return {...pose(points,aspect),x,left:inset(x-Math.min(...xs)),right:inset(Math.max(...xs)-x)};
}

export function pose(points, aspect=1){
  if(!points) return {name:'absent'};
  const distance=(a,b)=>Math.hypot((points[a].x-points[b].x)*aspect,points[a].y-points[b].y);
  const palm=Math.max(.01,distance(0,9));
  const up=[[8,6],[12,10],[16,14],[20,18]].map(([tip,joint])=>distance(tip,0)>distance(joint,0)+.15*palm);
  const gap=distance(4,8)/palm;
  if(gap<.28 && up.slice(1).some(Boolean))return {name:'pinch'};
  if(!up.some(Boolean))return {name:'fist',x:1-points[9].x};
  if(up.every(Boolean)&&gap>.48)return {name:'open',x:1-points[9].x};
  return {name:gap>.40?'loose':'neutral'};
}

const clamp01=x=>Math.max(0,Math.min(1,x));
function ramp(x){
  const t=clamp01(x);
  return t*t*(3-2*t);
}

// Both renderers use the same clock. A completed throw returns independently of tracking.
export function createSpin(){
  let cue=null;
  function spin(next,now=performance.now()){
    // Let loose particles settle if the user leaves the edge before launch.
    if(!next&&cue?.kind==='warning')cue={...cue,kind:'settle',at:now};
    else cue=next;
  }
  function frame(now,reduced){
    const idle={flat:0,shake:0,fly:0,burst:0,drop:0,star:0,twist:0,loose:0,trail:0,flash:0,pull:0,fall:0,curl:0};
    if(!cue||reduced)return idle;
    const {kind,side,at,level}=cue;
    const t=(now-at)/1000;
    if((kind==='warning'&&t>.6)||t>=2.8){cue=null;return idle;}
    const wave=Math.sin(now*.026);
    if(kind==='warning'||kind==='settle'){
      const fade=1-ramp((t-(kind==='warning' ? .18 : 0))/.4);
      if(cue.ball){
        idle.flat=level*fade;
        idle.pull=(cue.pull||0)*fade;
        idle.flash=idle.pull*.38;
      }else{
        idle.shake=.09*wave*level*fade;
        idle.loose=(cue.loose??level)*fade;
      }
      return idle;
    }
    const back=ramp((t-1.02)/1.78);
    const out=1-(1-clamp01(t/.49))**3;
    const envelope=out*(1-back);
    idle.curl=side*(.32*out+1.6*back);
    if(kind==='sphere'){
      idle.flat=1-out;
      idle.pull=1-ramp(t/.16);
      idle.flash=1-ramp(t/.35);
      idle.burst=envelope*(1+.18*ramp(t/.98));
      idle.twist=side*(out+back)*Math.PI;
    }else{
      // The star hangs in place for half a second before chasing the tree.
      idle.loose=1-ramp(t/.58);
      idle.shake=.09*wave*(1-ramp(t/.21));
      const late=ramp((t-.50)/.62)*(1-ramp((t-1.64)/1.16));
      if(kind==='fly'){
        idle.star=side*late;
        const flight=s=>side*(ramp((s-.18)/.53)*(1-ramp((s-1.25)/1.04))-.045*Math.sin(Math.PI*ramp(s/.3)));
        idle.fly=flight(t);
        idle.trail=flight(t-.43)-idle.fly;
        idle.flash=Math.abs(idle.trail)*.55;
        idle.shake+=.12*side*Math.sin(14*(t-2))*ramp((t-2)/.2)*(1-ramp((t-2.2)/.6));
      }else{
        idle.star=side*.12*late;
        idle.fall=late*late;
        idle.burst=envelope;
        idle.drop=clamp01(t/1.2)**2*(1-back);
        idle.flash=1-ramp(t/.42);
      }
    }
    return idle;
  }
  return {frame,spin};
}

export function flingGift(fx,index,x,y,width,height){
  if(fx.drop||(!fx.flat&&!fx.burst&&!fx.twist))return {x,y,angle:0};
  const bearing=index*2.4+.45+fx.twist*.32;
  const strength=fx.burst*(.85+.15*Math.cos(index*4));
  return {
    x:x*(1-strength+.18*fx.flat)+Math.cos(bearing)*width*.46*strength,
    y:y*(1-strength-.58*fx.flat)+Math.sin(bearing)*height*.43*strength,
    angle:fx.twist*(index%2?1:-1)
  };
}

function rotation(actions){
  let anchor,edge,velocity,previous,profile,returning;
  let locked=false;
  const cooldown={tree:0,sphere:0};
  function reset(){
    if(edge)actions.spin?.(null);
    anchor=edge=previous=returning=null;
    velocity=0;
  }
  function move(input,now,fist,partial){
    const key=actions.profile?.()||'desktop';
    if(profile!==key)reset();
    profile=key;
    if(actions.blocked?.()||(actions.expanded&&actions.expanded()===fist))return reset();
    const {x,left,right}=input,p=profiles[key];
    const dt=anchor?Math.max(1,now-previous):0;
    previous=now;
    anchor??={x,t:now};
    if(locked){
      anchor={x,t:now};
      if(!partial&&Math.abs(x-.5)<=.13)locked=false;
      return locked?'center':undefined;
    }
    if(partial){
      if(edge)actions.spin?.(null);
      edge=returning=null;
      velocity=0;
    }else{
      const side=x<=left?-1:x>=1-right?1:0;
      // Wider exit band prevents noise from toggling continuous rotation.
      if(edge&&(edge.side<0?x>left+.045:x<1-right-.045)){
        actions.spin?.(null);
        if(edge.active){
          anchor={x,t:now};
          velocity=edge.side*1.35;
          returning={side:edge.side,t:now,moved:now};
        }
        edge=null;
      }
      // Re-centering after a continuous spin should not undo the spin.
      if(returning){
        const towardCenter=(x-anchor.x)*returning.side;
        if(towardCenter>.012||now-returning.t>900||now-returning.moved>160)returning=null;
        else{
          anchor={x,t:now};
          if(towardCenter<-.003)returning.moved=now;
          if((x-.5)*returning.side<=0)returning=null;
        }
      }
      if(!edge&&side)edge={side,x,t:now,active:false};
      if(edge){
        if(!edge.active&&Math.abs(x-edge.x)>.025)Object.assign(edge,{x,t:now});
        const held=now-edge.t;
        const shape=fist?'tree':'sphere',until=cooldown[shape];
        const charged=now-Math.max(edge.t,until-2000);
        if(charged>=5000){
          const kind=fist?(Math.random()<.5?'fly':'collapse'):'sphere';
          actions.spin?.({kind,side:edge.side,at:now});
          cooldown[shape]=now+8000;
          locked=true;
          edge=null;
          anchor={x,t:now};
          velocity=0;
          return kind;
        }
        if(held>=300){
          edge.active=true;
          anchor={x,t:now};
          velocity=0;
          const acceleration=ramp((charged-2000)/3000);
          const speed=now<until?1.35:1.35+6.2*acceleration;
          actions.rotate(edge.side*speed*dt/1000);
          if(charged>=2000){
            actions.spin?.({kind:'warning',ball:!fist,at:now,
              loose:acceleration,level:ramp((charged-3000)/2000),pull:ramp((charged-4800)/200)});
            if(charged>=3000)return 'warning';
          }
          return charged>=2000?'faster':'turning';
        }
      }
    }
    const dx=x-anchor.x;
    if(Math.abs(dx)>=(fist ? .003 : p.noise)){
      const elapsed=Math.max(1,Math.min(now-anchor.t,Math.max(dt,100)));
      const speed=Math.abs(dx)*1000/elapsed;
      const fine=.32+.68*Math.min(1,Math.max(0,(speed-.055)/.22));
      const gain=fist?4*Math.PI:2*Math.PI/p.span*fine;
      const amount=Math.max(-.85,Math.min(.85,dx*gain));
      actions.rotate(amount);
      anchor={x,t:now};
      velocity=fist||partial||edge?0:Math.max(-1.5,Math.min(1.5,amount*1000/elapsed));
    }else if(Math.abs(velocity)>.04){
      const decay=Math.exp(-dt/65);
      actions.rotate(velocity*.065*(1-decay));
      velocity*=decay;
    }
    if(edge)return 'dwell';
  }
  reset();
  return {reset,move};
}

export function gestureController(actions){
  let candidate='',since=0,stable='',pinched=false,last=-Infinity;
  const motion=rotation(actions);
  let consumed='';
  return (input,now)=>{
    const gap=now-last>180;
    last=now;
    if(gap)motion.reset();
    // A response pose belongs to the call until it is released.
    if(input.name!==consumed)consumed='';
    if(!pinched&&input.name!=='pinch'&&(actions.callActive?.()||consumed)){
      consumed=['open','fist'].includes(input.name)?input.name:'';
      candidate=stable='';
      motion.reset();
      return;
    }
    if(input.name==='pinch')actions.spin?.(null);
    if(input.name==='partial'){
      if(!gap&&candidate===stable&&(stable==='open'||stable==='fist')&&!pinched){
        return motion.move(input,now,stable==='fist',true);
      }
      motion.reset();
      candidate='';
      return;
    }
    if(input.name!==candidate){
      candidate=input.name;
      since=now;
      // Re-anchor after a tracking gap instead of rotating across missing samples.
      motion.reset();
    }
    const settle = candidate==='absent' ? 350 : candidate==='pinch'||pinched ? 60 : 95;
    if(now-since<settle)return;
    if(candidate!==stable){
      stable=candidate;
      if(pinched && ['open','loose','fist','absent'].includes(stable)){
        pinched=false;
        motion.reset();
        if(stable==='absent')actions.lost();else actions.release();
        // The release pose completes the pinch. Only a subsequent pose changes shape.
        return;
      }
      if(stable==='pinch'&&!pinched){actions.pinch();pinched=true;}
      if(stable==='open')actions.scatter(true);
      if(stable==='fist')actions.scatter(false);
      motion.reset();
    }
    if((stable==='open'||stable==='fist')&&Number.isFinite(input.x)){
      return motion.move(input,now,stable==='fist',false);
    }
  };
}

export function features(points,aspect,name){
  if(!points||name==='absent')return {name:'absent'};
  if(points.length!==21||points.some(({x,y})=>!(x>.01&&x<.99&&y>.01&&y<.99)))return {name:'edge'};
  const d=(a,b)=>Math.hypot((points[a].x-points[b].x)*aspect,points[a].y-points[b].y);
  const palm=d(0,9);
  if(palm<.025)return {name:'edge'};
  const up=[8,12,16,20].map(i=>Number(d(i,0)>d(i-2,0)+.15*palm)).join('');
  const thumb=d(4,5)>.65*palm&&d(4,0)>d(3,0)+.08*palm;
  const dy=(points[4].y-points[2].y)/palm;
  let special='';
  if(name!=='pinch'){
    if(up==='1100'&&d(8,12)>.32*palm)special='剪刀手';
    if(up==='0001'&&thumb)special='电话';
    if(up==='1000'&&d(4,8)>.4*palm&&points[6].y-points[8].y>.25*palm
      &&points[6].y-points[8].y>Math.abs(points[6].x-points[8].x)*aspect)special='单指向上';
    if(up==='0000'&&thumb&&Math.abs(dy)>.42)special=dy<0?'点赞':'倒赞';
  }
  return {name,palm,special,x:1-points[9].x,y:points[9].y};
}


// Calibration observes the same samples as the normal controller, without issuing commands.
const spinNames={fly:'甩飞',collapse:'散架',sphere:'球形甩散'};
const spinHints={dwell:'靠边停留',turning:'持续旋转',faster:'加速',warning:'失控预警',center:'等待回中'};
export function analyzer(key){
  const p=profiles[key],until={},latched=new Map();
  let last,size,start,idle,ring,active='',busyUntil=0;
  const recent=[];
  let pose='',since,uncertain,cycles=[],armed;
  function clearPose(){recent.length=0;pose='';uncertain=start=undefined;}
  function reset(){clearPose();cycles=[];armed=undefined;}
  return (s,t,{edge,expanded,hidden,activity=0}={})=>{
    const dt=t-last;last=t;
    const out={dt:Math.round(dt)||0,limit:threshold(p,size??.2),distance:0,speed:0,turns:0,held:0,event:''};
    const result=reason=>({...out,cycles:cycles.length,ringing:ring!==undefined,reason});
    function hit(id,duration=0){
      until[id]=t+(cooldown[id]||0);
      active=id;busyUntil=t+duration;
      out.event=id;
      const r=result('命中 '+id);
      reset();
      return r;
    }
    const name=s.special||s.name;
    for(const [id,away] of latched){
      if(away!==null&&t-away>=rules.release)latched.delete(id);
      else if(name===id)latched.set(id,null);
      else if(away===null)latched.set(id,t);
    }
    if(dt>p.gap||hidden){
      reset();idle=ring=size=undefined;
    }
    if(hidden||s.name==='blocked'||s.name==='pinch'){
      reset();idle=ring=undefined;busyUntil=0;
      return result(hidden?'后台暂停':'礼物操作优先');
    }
    if(s.name==='absent'){
      reset();ring=size=undefined;
      if(expanded||edge||t<busyUntil&&active!=='跳舞'){
        idle=undefined;return result('等待手入镜');
      }
      idle=Math.max(idle??t,activity);
      if(active==='跳舞'&&activity>busyUntil-5000)busyUntil=0;
      if(t<busyUntil)return result('跳舞中');
      if(t<until.跳舞)return result('跳舞冷却中');
      out.held=t-idle;
      if(out.held>=rules.idle){idle=t;return hit('跳舞',5000);}
      return result('空闲等待 12 秒');
    }
    idle=undefined;
    if(active==='跳舞')busyUntil=0;
    if(edge){
      reset();ring=undefined;
      return spinNames[edge]?hit(spinNames[edge],2800):result(spinHints[edge]||'靠边旋转');
    }
    if(s.name==='edge'){reset();ring=undefined;return result('手靠近边缘，请收回');}
    size=size===undefined?s.palm:.9*size+.1*s.palm;
    if(t<busyUntil&&!(active==='倒赞'&&name==='点赞')){
      reset();return result('等待上个彩蛋结束');
    }
    if(ring!==undefined&&t>=ring){
      ring=undefined;reset();return result('电话超时');
    }
    cycles=cycles.filter(v=>t-v<=rules.window);
    if(armed!==undefined&&t-armed>rules.window)armed=undefined;
    recent.push(name);
    if(recent.length>5)recent.shift();
    // Ignore short ambiguous transitions, without counting the uncertain time.
    if(name==='neutral'||name==='loose'){
      uncertain??=t;
      if(t-uncertain>rules.noise)clearPose();
      return result('等待明确姿势');
    }
    if(uncertain!==undefined){
      if(t-uncertain>rules.noise)clearPose();
      else since+=t-uncertain;
      uncertain=undefined;
    }
    if(name!==pose){pose=name;since=t;start=undefined;}
    out.held=t-since;
    if(ring!==undefined){
      if(out.held>=rules.step&&(name==='fist'||name==='open')){
        ring=undefined;
        return name==='fist'?hit('接听',rules.answer):hit('挂断',rules.hangup);
      }
      return result('握拳接听，张掌挂断');
    }
    if(s.special&&p.holds[name]){
      cycles=[];armed=undefined;
      if(latched.has(name))return result('请先松开姿势');
      if(t<until[name])return result('冷却中');
      if(recent.filter(v=>v===name).length<4)return result('等待姿势稳定');
      if(out.held<p.holds[name])return result('保持至 '+p.holds[name]+' ms');
      latched.set(name,null);
      if(name==='电话')ring=t+rules.ring;
      return hit(name,name==='电话'||name==='单指向上'?0:2000);
    }
    if(name==='open'){
      if(out.held>=rules.step&&out.held<=rules.window&&armed===undefined)armed=since;
      return result(armed===undefined?'等待张掌稳定':'请握拳');
    }
    if(name!=='fist')return result('等待明确姿势');
    if(armed!==undefined&&out.held>=rules.step){
      cycles.push(armed);armed=undefined;
      if(cycles.length===2&&!(t<until.捏爆))out.rebound=true;
      if(cycles.length===3){
        if(t<until.捏爆){reset();return result('捏爆冷却中');}
        return hit('捏爆',2800);
      }
    }
    start??={x:s.x,t};
    out.distance=Math.abs(s.x-start.x);
    out.speed=out.distance*1000/Math.max(1,t-start.t);
    if(t-start.t>=300)start={x:s.x,t};
    return result(out.held<rules.step?'等待握拳稳定':'握拳跟随');
  };
}

// A shallow bow starts at the shoulders and deepens toward the star.
function bowAt(t){
  return ramp(t/.52)*(1-ramp((t-1.42)/.58))*(1+.055*Math.sin(10*t));
}
const reactions=new Set(['剪刀手','点赞','倒赞']);

function ringStrength(ms){
  return ramp(ms/380)*(1-ramp((ms-rules.ring+460)/460));
}
function ringTilt(ms){
  const pulse=Math.sin(ms*.0062);
  return pulse>0 ? .105*Math.sin(ms*.047)*pulse*pulse : 0;
}

// One timeline for the GPU and Canvas paths. Coordinates use tree-height units.
export function createChoreography(){
  const edge=createSpin();
  let comfort=0,receiver=0,initialTilt=0;
  let kind='',start=0,lastTip=-Infinity,x=.5,y=.5,tx=x,ty=y,previous=0,nextDance=0;
  function play(id,now=performance.now(),tip){
    if(id==='activity'){
      if(kind==='跳舞')kind='';
      return;
    }
    if(id==='follow'){
      if(kind==='单指向上'){
        tx=1-tip.x;ty=tip.y;lastTip=now;
      }
      return;
    }
    if(id==='跳舞'){
      if(now<nextDance||kind)return;
      nextDance=now+cooldown.跳舞;
    }
    if(id==='单指向上'){
      x=tx=1-tip.x;y=ty=tip.y;lastTip=now;
    }
    if(id==='接听'||id==='挂断'){
      const elapsed=Math.max(0,now-start);
      receiver=ringStrength(elapsed);
      initialTilt=ringTilt(elapsed);
    }
    comfort=id==='点赞'&&kind==='倒赞'?bowAt((now-start)/1000):0;
    kind=id||'';start=now;
    if(kind)edge.spin(null,now);
  }
  function spin(cue){
    if(cue)kind='';
    edge.spin(cue);
  }
  function frame(now,reduced,width,height,scale,center){
    const fx=edge.frame(now,reduced);
    const dt=clamp01((now-previous)/1000);previous=now;
    Object.assign(fx,{squash:0,lean:0,hop:0,nod:0,ball:0,ribbon:0,tipX:0,tipY:0,beat:0,react:0,glasses:0,bow:0,bend:0,cheer:0,spark:0,phone:0,tilt:0,ring:0,box:0,hang:0});
    const elapsed=Math.max(0,now-start);
    const t=elapsed/1000;
    if(kind==='电话'||kind==='接听'||kind==='挂断'){
      const duration=kind==='电话'?rules.ring:kind==='接听'?rules.answer:rules.hangup;
      if(elapsed>=duration){kind='';return fx;}
      fx.react=1;
      fx.beat=t;
      if(kind==='电话'){
        fx.phone=reduced?1:ringStrength(elapsed);
        fx.ring=reduced?1:fx.phone;
        fx.tilt=reduced?0:ringTilt(elapsed);
      }else{
        const answer=kind==='接听',u=elapsed/duration;
        const lift=ramp(t/.36);
        fx.phone=reduced?0:receiver*(1-ramp(t/(answer ? .48 : .82)));
        fx.tilt=reduced?0:initialTilt*(1-lift)+(answer?-.78:.18)*lift;
        const show=reduced?1:ramp(u/.23)*(1-ramp((u-.72)/.28));
        if(answer)fx.box=show;
        else fx.hang=show;
      }
      if(reduced)fx.beat=0;
      return fx;
    }
    if(reduced){kind='';return fx;}
    if((kind==='回弹'&&t>=.8)||(kind==='捏爆'&&t>=2.8)||(kind==='跳舞'&&t>=5)||
      (kind==='单指向上'&&now-lastTip>=690))kind='';
    if(reactions.has(kind)&&t>=2)kind='';
    if(reactions.has(kind)){
      fx.react=1;
      fx.beat=t;
      if(kind==='剪刀手'){
        const pose=ramp((t-.12)/.38)*(1-ramp((t-1.48)/.52));
        fx.glasses=ramp(t/.36)*(1-ramp((t-1.56)/.44));
        fx.bend=pose*(.205+.035*Math.sin((t-.32)*10)*Math.exp(-2*t));
        fx.nod=pose*.32;
        fx.squash=.055*Math.sin(13*t)*Math.exp(-3*t);
      }else if(kind==='倒赞'){
        fx.bow=bowAt(t);
      }else{
        fx.bow=comfort*(1-ramp(t/.32));
        const jump=(start,duration)=>4*clamp01((t-start)/duration)*(1-clamp01((t-start)/duration));
        fx.hop=.155*jump(.19,.53)+.085*jump(.81,.42);
        fx.squash=.074*Math.sin(Math.PI*clamp01(t/.22))+.055*Math.sin(Math.PI*clamp01((t-.675)/.17))
          +.029*Math.sin(Math.PI*clamp01((t-1.19)/.16))-.12*fx.hop;
        fx.cheer=ramp(t/.17)*(1-ramp((t-1.38)/.62));
        fx.spark=fx.cheer*(.5+.5*Math.cos((t-.43)*10.8));
      }
      if(fx.bow){
        fx.bend=-.165*fx.bow;
        fx.nod=-.47*fx.bow;
      }
    }else if(kind==='回弹'){
      fx.squash=.29*Math.sin(11*t)*Math.exp(-3*t)*(1-ramp((t-.5)/.3));
    }else if(kind==='捏爆'){
      const pull=ramp(t/.42),back=ramp((t-1.18)/1.62);
      const lift=1-(1-clamp01((t-.56)/.69))**3;
      fx.ball=pull*(1-back);
      fx.burst=lift*(1-back);
      fx.flash=(.36*pull+.64*ramp((t-.45)/.12))*(1-ramp((t-.57)/.63));
      fx.curl=.42*lift+1.55*back;
    }else if(kind==='单指向上'){
      const follow=1-Math.exp(-dt*17);
      x+=(tx-x)*follow;y+=(ty-y)*follow;
      fx.tipX=(x-.5)*width/scale;fx.tipY=(center-y*height)/scale;
      fx.ribbon=ramp(t/.52)*(1-ramp((now-lastTip-140)/550));
      fx.beat=t;
    }else if(kind==='跳舞'){
      const fade=ramp(t/.35)*(1-ramp((t-4.35)/.65));
      const a=t*Math.PI*2.2;
      fx.lean=fade*(.135*Math.sin(a)+.025*Math.sin(3*a));
      fx.hop=fade*.105*Math.max(0,Math.sin(2*a-.6))**2;
      fx.squash=fade*.075*Math.sin(2*a+.95);
      fx.nod=fade*.24*Math.sin(a-.55);
    }
    return fx;
  }
  return {play,spin,frame};
}
