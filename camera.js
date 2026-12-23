import {trackingInput,gestureController} from './gesture.js';
import {profiles,profileFor} from './gesture-config.js';

// Sample new video frames only. Keep the fractional deadline across display refreshes.
export function sampler(){
  let due=0,start,initialFrames,count=0,cost=0,seen=false,key,healthy=0;
  const metrics={hz:0,fps:0,losses:0,target:30};
  return {
    metrics,
    ready(now,frames,profile){
      if(profile!==key){
        key=profile;
        start=due=now;
        initialFrames=frames;
        count=cost=healthy=0;
        metrics.target=30;
      }
      const elapsed=now-start;
      if(elapsed>=1500){
        metrics.fps=Math.round((frames-initialFrames)*1000/elapsed);
        metrics.hz=Math.round(count*1000/elapsed);
        const load=cost/elapsed,min=profiles[key].minHz;
        if(load>.50||metrics.fps<25){
          metrics.target=metrics.target>min?Math.max(min,metrics.target-6):15;
          healthy=0;
        }else if(load<.32&&metrics.fps>=29){
          if(++healthy>=2){
            metrics.target=Math.min(30,metrics.target<min?min:metrics.target+6);
            healthy=0;
          }
        }else healthy=0;
        start=now;
        initialFrames=frames;
        count=cost=0;
      }
      return now+1>=due;
    },
    record(now,ms,tracked,fresh=true){
      const period=1000/metrics.target;
      due=Math.max(due+period,now+period*.5);
      cost+=ms;
      if(fresh)count++;
      if(seen&&!tracked)metrics.losses++;
      seen=tracked;
    }
  };
}
const base=new URL('./vendor/vision-0.10.21',import.meta.url).href;
let tracker,stream,video,frame,releaseTimer,download,token=0;
let moduleRetry=0;
// Some mobile caches evict a single 7.8 MB response even with immutable headers.
// Only the public versioned model goes into Cache Storage, never camera frames.
const modelUrl=base+'/hand_landmarker.task';
const modelSize=7819105;
async function modelBytes(signal){
  let cache;
  try{
    cache=await caches.open('starlit-hand-model');
    const saved=await cache.match(modelUrl);
    if(saved){
      const bytes=await saved.arrayBuffer();
      if(bytes.byteLength===modelSize)return bytes;
      await cache.delete(modelUrl);
    }
  }catch{cache=null;}
  const response=await fetch(modelUrl,{signal,cache:cache?'no-store':'default'});
  if(!response.ok)throw Error('model');
  const bytes=await response.arrayBuffer();
  if(bytes.byteLength!==modelSize)throw Error('incomplete model');
  if(cache)await cache.put(modelUrl,new Response(bytes)).catch(()=>{});
  return bytes;
}
async function loadTracker(id,onError){
  const controller=new AbortController();
  download=controller;
  const timeout=setTimeout(()=>{
    if(id!==token)return;
    stop();
    onError('摄像头或识别模型加载失败，可重试或用屏幕控件。');
  },60000);
  try{
    // Start the model request alongside the runtime, only after camera consent.
    const model=modelBytes(controller.signal);
    const runtime=import(base+'/vision_bundle.mjs'+(moduleRetry?'?retry='+moduleRetry:''))
      .catch(error=>{moduleRetry++;throw error;});
    const [{FilesetResolver,HandLandmarker},bytes]=await Promise.all([runtime,model]);
    if(id!==token)return;
    const files=await FilesetResolver.forVisionTasks(base+'/wasm');
    if(id!==token)return;
    const tracker=await HandLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetBuffer:new Uint8Array(bytes)},runningMode:'VIDEO',numHands:1
    });
    if(id!==token){tracker.close();return;}
    return tracker;
  }finally{
    clearTimeout(timeout);
    controller.abort();
    if(download===controller)download=null;
  }
}
function releaseTracker(){
  clearTimeout(releaseTimer);
  tracker?.close();
  tracker=null;
}
export function stop(){
  token++;download?.abort();cancelAnimationFrame(frame);
  stream?.getTracks().forEach(track=>track.stop());stream=null;
  if(video){video.srcObject=null;video=null;}
  clearTimeout(releaseTimer);
  if(tracker)releaseTimer=setTimeout(releaseTracker,30000);
}
export async function start(actions,report,onError){
  stop();const id=token;
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error('请通过 HTTPS 或本机 localhost 打开以使用摄像头。');
    report('等待摄像头授权');
    const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
    if(id!==token){acquired.getTracks().forEach(t=>t.stop());return;}
    stream=acquired;video=document.createElement('video');video.muted=true;video.playsInline=true;video.srcObject=stream;
    await video.play();if(id!==token)return;
    report('正在加载手势识别');
    clearTimeout(releaseTimer);
    if(!tracker){
      const model=await loadTracker(id,onError);
      if(id!==token)return;
      tracker=model;
    }
    const device=profileFor(matchMedia('(pointer:coarse)').matches,navigator.userAgentData?.mobile);
    const profile=()=>actions.profile?.()||device;
    const sampling=sampler();
    let consume=gestureController({...actions,profile}),paused=false;
    let lastTime=-1,lastSample=-Infinity;
    const fail=()=>{if(id===token){stop();releaseTracker();onError('识别已中断，可重试或用屏幕控件。');}};
    stream.getVideoTracks()[0].onended=fail;
    let detected=false;
    report('未识别到手');
    const loop=now=>{
      if(id!==token)return;
      try{
        if(actions.paused?.()){
          paused=true;
          frame=requestAnimationFrame(loop);
          return;
        }
        if(paused){
          paused=false;
          consume=gestureController({...actions,profile});
          detected=undefined;
        }
        const ready=sampling.ready(now,actions.frames(),profile());
        const fresh=video.readyState>=2&&lastTime!==video.currentTime;
        if(ready&&(fresh||now-lastSample>180)){
          const aspect=video.videoWidth/video.videoHeight||1;
          const begin=performance.now();
          const points=fresh?tracker.detectForVideo(video,now).landmarks[0]:undefined;
          const input=trackingInput(points,aspect),tracked=input.name!=='absent';
          if(fresh){
            lastTime=video.currentTime;
            lastSample=now;
          }
          sampling.record(now,performance.now()-begin,tracked,fresh);
          if(tracked!==detected){detected=tracked;report(detected?'已识别到手':'未识别到手');}
          const edge=consume(input,now);
          actions.observe?.(tracked?points:undefined,aspect,input.name,now,sampling.metrics,edge);
        }
      }catch{fail();return;}
      frame=requestAnimationFrame(loop);
    }; frame=requestAnimationFrame(loop);
  }catch(error){if(id===token){stop();onError(error.name==='NotAllowedError'?'摄像头权限被拒绝':error.message.startsWith('请通过')?error.message:'摄像头或识别模型加载失败，可重试或用屏幕控件。');}}
}

// Read-only guide, independent of pose classification and rotation.
const guideText={
  faster:['加速中 · 回中停止','Faster · center to stop'],
  warning:['快失控了！','Hold on tight!'],center:['请移回中间','Return to center'],
  dwell:['停留可续转','Hold to spin'],turning:['移回中间停止','Center to stop'],
  enter:['请把手放进框内','Put your hand in frame'],
  lost:['请将手移回画面','Bring your hand back'],
  ok:['位置合适','In position'],
  left:['向右移一点','Move right'],right:['向左移一点','Move left'],
  top:['向下移一点','Move down'],bottom:['向上移一点','Move up'],
  near:['手稍微远一点','Move farther away'],far:['手稍微靠近一点','Move closer'],
  angle:['试试调整镜头角度','Adjust camera angle']
};

export function guideState(mobile=false){
  let seen=false,missing,stable,warning,edge=false,scale='';
  let history=[],returning=false,padding=.06;
  const threshold=mobile ? .06 : .09;
  return (points,aspect,now)=>{
    const valid=points?.length===21&&points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
    if(!valid){
      missing??=now;
      history=[];
      if(seen&&now-missing<500)return {hint:'gap'};
      stable=warning=undefined;edge=false;scale='';returning=false;
      return {hint:seen?'lost':'enter'};
    }
    seen=true;missing=undefined;
    const hand=points.map(({x,y})=>({x:1-x,y}));
    const xs=hand.map(p=>p.x),ys=hand.map(p=>p.y);
    const margins={left:Math.min(...xs),right:1-Math.max(...xs),top:Math.min(...ys),bottom:1-Math.max(...ys)};
    // Use both palm axes to reduce false distance prompts on tilted wrists.
    const distance=(i,j)=>Math.hypot((hand[i].x-hand[j].x)*aspect,hand[i].y-hand[j].y);
    const size=Math.max(distance(0,9),distance(5,17))/Math.min(1,aspect);
    // The dashed line is a safety margin for the whole hand, including fingertips.
    padding+=.2*(Math.min(.12,Math.max(.06,size*.34))-padding);
    const sides=Object.keys(margins).filter(k=>margins[k]<padding+(edge ? .03 : 0)).sort((a,b)=>margins[a]-margins[b]);
    edge=sides.length>0;
    // Follow the palm, not opening fingers. Never bridge a missing sample.
    let x=0,y=0;
    for(const i of [0,5,9,13,17]){x+=hand[i].x/5;y+=hand[i].y/5;}
    history=history.filter(p=>now-p.t<=400);
    const moving=history.some(p=>Math.max(Math.abs(p.x-x),Math.abs(p.y-y))>=threshold-1e-6);
    history.push({x,y,t:now});
    scale=size>(scale==='near' ? .37 : .41)?'near':size<(scale==='far' ? .095 : .075)?'far':'';
    if(edge)warning??=now;else warning=undefined;
    const hint=scale==='near'?'near':edge?(now-warning>=3500?'angle':sides[0]):scale||'ok';
    if(hint!=='ok'||moving){
      returning=true;
      stable=undefined;
    }else stable??=now;
    return {hand,hint,sides,margins,padding,faded:now-stable>=(returning?2000:3000)};
  };
}

const bones=[[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]];
const outline='M34 91 Q28 78 20 68 L7 50 Q4 42 12 43 L28 56 L24 20 Q24 12 31 15 L38 42 L37 9 Q39 1 45 7 L49 40 L51 13 Q53 6 59 12 L60 44 L65 24 Q69 18 73 25 L71 60 Q69 76 61 91 Z';
function paintGuide(ctx,state){
  const {width:w,height:h}=ctx.canvas;
  ctx.clearRect(0,0,w,h);
  ctx.save();
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.strokeStyle='#f4d59e';ctx.lineWidth=2.6;
  if(!state.hand){
    const unit=Math.min(w,h)/122;
    ctx.translate(w/2-40*unit,h/2-48*unit);ctx.scale(unit,unit);
    ctx.setLineDash([5,5]);ctx.lineWidth=1.8;ctx.stroke(new Path2D(outline));
  }else{
    const inset=state.padding;
    ctx.save();
    ctx.lineWidth=2;ctx.strokeStyle='#f5d7989c';ctx.setLineDash([7,7]);
    ctx.strokeRect(w*inset,h*inset,w*(1-2*inset),h*(1-2*inset));
    ctx.restore();
    const xy=state.hand.map(p=>[p.x*w,p.y*h]);
    ctx.beginPath();
    for(const [first,...rest] of bones){
      ctx.moveTo(...xy[first]);
      for(const i of rest)ctx.lineTo(...xy[i]);
    }
    ctx.stroke();
    ctx.shadowBlur=7;ctx.shadowColor='#ffbd56';ctx.fillStyle='#fff0be';
    for(const [x,y] of xy){
      ctx.beginPath();ctx.arc(x,y,3.8,0,Math.PI*2);ctx.fill();
    }
    ctx.shadowBlur=0;
    const edges={left:[3,0,3,h],right:[w-3,0,w-3,h],top:[0,3,w,3],bottom:[0,h-3,w,h-3]};
    for(const side of state.sides){
      const [x,y,a,b]=edges[side];
      const proximity=Math.max(0,Math.min(1,1-state.margins[side]/(inset+.03)));
      const vertical=side==='top'||side==='bottom';
      const gradient=ctx.createLinearGradient(x,y,vertical?x:w/2,vertical?h/2:y);
      const color=state.margins[side]<.025?'#ff873e':'#ffdc82';
      gradient.addColorStop(0,color+'78');gradient.addColorStop(.36,color+'00');gradient.addColorStop(1,color+'00');
      ctx.globalAlpha=.4+.6*proximity;
      ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
      ctx.strokeStyle=color;
      ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke();
    }
  }
  ctx.restore();
}

export function createGuide(english,badge){
  const box=document.createElement('div'),canvas=document.createElement('canvas'),label=document.createElement('span');
  const detail=document.createElement('div');
  box.className='hand-guide faded';detail.className='guide-detail';
  canvas.setAttribute('aria-hidden','true');label.setAttribute('role','status');
  const bar=document.createElement('div'),toggle=document.createElement('button');
  bar.className='guide-bar';
  toggle.type='button';toggle.hidden=true;
  detail.id='guide-detail';
  toggle.setAttribute('aria-controls',detail.id);
  bar.append(badge,toggle);
  detail.append(canvas,label);box.append(bar,detail);document.body.append(box);
  const ctx=canvas.getContext('2d');
  const mobile=matchMedia('(pointer:coarse)').matches||navigator.userAgentData?.mobile;
  let update=guideState(mobile),ratio,minimized=false,expanded=false,language;
  function display(open){
    const en=english();
    if(expanded===open&&language===en)return;
    language=en;expanded=open;
    box.classList.toggle('faded',!open);
    detail.setAttribute('aria-hidden',String(!open));
    toggle.setAttribute('aria-expanded',String(open));
    toggle.textContent=open?'−':'+';
    toggle.title=open?(en?'Minimize guide':'缩小取景框'):(en?'Expand guide':'展开取景框');
    toggle.setAttribute('aria-label',toggle.title);
  }
  toggle.onclick=()=>{
    minimized=expanded;
    update=guideState(mobile);
    display(!minimized);
  };
  function hide(){
    toggle.hidden=true;
    display(false);
    if(!label.textContent)return;
    label.textContent='';update=guideState(mobile);
    ctx?.clearRect(0,0,canvas.width,canvas.height);
  }
  function sample(points,aspect,now,edge){
    if(!ctx||!(aspect>0&&Number.isFinite(aspect)))return;
    if(toggle.hidden)toggle.hidden=false;
    if(minimized){display(false);return;}
    const state=update(points,aspect,now);
    if(state.hint==='gap'){
      ctx.clearRect(0,0,canvas.width,canvas.height);
      return;
    }
    if(aspect!==ratio){
      ratio=aspect;
      canvas.width=Math.round(360*Math.min(1,aspect));
      canvas.height=Math.round(360*Math.min(1,1/aspect));
    }
    if(['fly','collapse','sphere'].includes(edge))edge='center';
    if(edge&&['ok','left','right','angle'].includes(state.hint)){
      state.hint=edge;
      state.faded=false;
    }
    display(!state.faded);
    const text=guideText[state.hint][english()?1:0];
    if(label.textContent!==text)label.textContent=text;
    if(!state.faded)paintGuide(ctx,state);
  }
  return {hide,sample};
}

