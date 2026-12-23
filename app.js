import {features,analyzer} from './gesture.js';
import {profileFor,recognition} from './gesture-config.js';
import {translate as t,isEnglish,toggleLanguage} from './language.js';
import {scene,bindSceneTap} from './scene.js';
import {demoItems,wish} from './demo.js';
import * as camera from './camera.js';
// Pages serves two static documents under the repository path.
const apiOrigin=document.body.dataset.api;
const site=new URL('./',import.meta.url);
const createPath=apiOrigin?site.pathname+'create/':'/create';
const creating=location.pathname.replace(/index\.html$/,'')===createPath;
const params=new URLSearchParams(location.search);
const homePage=document.body.hasAttribute('data-demo-only')||(apiOrigin?!creating&&!params.has('id'):location.pathname==='/');
const giftPath=id=>apiOrigin?site.pathname+'?id='+id:'/g/'+id;
const apiPath=path=>(apiOrigin||'')+path;
const scope=apiOrigin?site.pathname+'@'+apiOrigin+':':'';
const ownerPrefix=scope+'gift-owner:';
const $=id=>document.getElementById(id);
const stage=$('stage'),creator=$('creator'),viewer=$('viewer'),world=scene($('sky'),$('floaters'));
let items=[],index=0,expanded=false,hand=false,held=false,previewing=false,ready=false;
const howto=$('howto');
const touchHint=()=>expanded?'点照片或信封打开礼物，点球体聚回树形':'轻点树身展开礼物，左右拖动旋转';
const handHint='张掌展开 · 握拳聚拢 · 捏住查看 · 松开收起';
let statusText=touchHint(),trackingText='手控已关闭',feedbackText='';
const status=text=>{statusText=text;$('status').textContent=t(text);};
function tracking(text){
  trackingText=text;
  const badge=$('tracking');
  badge.hidden=!hand||!creator.hidden;
  badge.textContent=t(text);
  badge.classList.toggle('detected',text==='已识别到手');
}
function renderLanguage(){
  renderSent();
  document.documentElement.lang=isEnglish()?'en':'zh-CN';
  for(const node of document.querySelectorAll('[data-label]')){
    node.dataset.label ||= node.textContent;
    node.textContent=t(node.dataset.label);
  }
  for(const button of document.querySelectorAll('.language')){
    button.textContent=isEnglish()?'中文':'EN';
    button.setAttribute('aria-label',isEnglish()?'切换到中文':'Switch to English');
  }
  $('dismissGuide').setAttribute('aria-label',t('关闭指南'));
  viewer.setAttribute('aria-label',t('礼物'));
  $('message').placeholder=defaultText();
  $('photo').alt=t('礼物照片');
  $('camera').textContent=t(hand?'关闭手控':'开启手控');
  $('shape').textContent=t(expanded?'聚回树形':'散开粒子');
  status(statusText);tracking(trackingText);message(feedbackText);
  [...$('thumbs').querySelectorAll('img')].forEach((img,i)=>img.alt=isEnglish()?'Photo '+(i+1):'照片 '+(i+1));
}
for(const button of document.querySelectorAll('.language'))button.onclick=()=>{toggleLanguage();renderLanguage();};
let requestId=0,pendingIndex=null;
function loadPictures(){
  const nodes=$('floaters').children;
  items.forEach((item,i)=>{
    if(item.type!=='photo')return;
    const img=nodes[i];
    if(apiOrigin&&item.url.startsWith(apiOrigin+'/'))img.crossOrigin='anonymous';
    if(!img.hasAttribute('src')||(img.complete&&!img.naturalWidth))img.src=item.url;
  });
}
async function preparePhoto(url){
  const photo=new Image();
  if(apiOrigin&&url.startsWith(apiOrigin+'/'))photo.crossOrigin='anonymous';
  photo.decoding='async';photo.src=url;
  try{
    let timer;
    try{
      await Promise.race([photo.decode(),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('photo timeout')),20000);
      })]);
    }finally{clearTimeout(timer);}
    return [photo.cloneNode(),photo];
  }catch{photo.removeAttribute("src");return null;}
}
let directCursor=null;
function setItems(list){
  directCursor=null;
  requestId++;pendingIndex=null;held=false;
  items=list;index=0;ready=list.length>0;$('open').disabled=!ready;world.items(items);world.focus(index);
}
function scatter(on){
  if(on)loadPictures();
  expanded=on;
  if(!hand&&ready)status(touchHint());
  world.scatter(on);$('shape').textContent=t(on?'聚回树形':'散开粒子');}
async function present(target,opening){
  const id=++requestId;
  pendingIndex=target;
  const item=items[target];
  const loading=setTimeout(()=>{
    if(id===requestId){
      if(viewer.open)$('counter').textContent=t('正在打开礼物…');
      else $('status').textContent=t('正在打开礼物…');
    }
  },300);
  const pair=item.type==='photo'?await preparePhoto(item.url):null;
  clearTimeout(loading);
  if(id!==requestId)return;
  status(statusText);
  pendingIndex=null;
  if(item.type==='photo'&&!pair){
    held=false;
    const warning=isEnglish()?'Photo unavailable. Try again.':'照片暂时无法加载，请重试。';
    if(viewer.open)$('counter').textContent=warning;
    else $('status').textContent=warning;
    return;
  }
  index=target;
  world.focus(index);
  paint(pair);
  if(!opening)return;
  viewer.classList.toggle('grip',held);
  $('floaters').classList.add('viewing');
  guide?.hide();
  viewer.showModal();
  loadPictures();
  world.scatter(true);
  fly(true);
}
function paint(pair){
  const item=items[index];if(!item)return;
  $('card').hidden=item.type!=='card';
  photoMat.hidden=item.type!=='photo';
  if(pair){
    const [mat,photo]=pair;
    mat.alt='';
    photo.id='photo';
    photo.alt=t('礼物照片');
    photoMat.replaceChildren(mat,photo);
  } else {
    $('card').scrollTop=0;
    $('wish').textContent=item.text;
    $('wish').classList.toggle('long',item.text.length>65);
  }
  $('counter').textContent=(index+1)+' / '+items.length;
  $('prev').hidden=$('next').hidden=items.length<2||held;
}
const giftFrame = viewer.querySelector('.giftframe');
const photoMat = document.createElement('div');
photoMat.className = 'photo-mat';

giftFrame.prepend(photoMat);
giftFrame.append($('envelope').content.cloneNode(true));
photoMat.append($('photo'));
const flare = document.createElement('div');
flare.className = 'gift-flare';
flare.setAttribute('aria-hidden', 'true');
viewer.append(flare);
let flight=null,closing=false,flash=null;
function burst(outward, duration) {
  flash?.cancel();
  flash = flare.animate([
    {opacity:0, transform:'scale(.12)'},
    {opacity:1, transform:'scale(1)', offset:outward ? .24 : .72},
    {opacity:0, transform:'scale(1.38)'}
  ], {duration});
}
function cancelFlight(){
  flight?.cancel();flight=null;
  flash?.cancel();flash=null;
  viewer.classList.remove('grip','returning');
  $('floaters').classList.remove('viewing');
}
function fly(outward,done){
  const thumb=$('floaters').children[index];
  if(!thumb||matchMedia('(prefers-reduced-motion: reduce)').matches){done?.();return;}
  const origin=thumb.getBoundingClientRect(),frame=giftFrame.getBoundingClientRect();
  const top = stage.querySelector('.greeting').getBoundingClientRect().bottom;
  const bottom = stage.querySelector('.panel').getBoundingClientRect().top;
  const x = expanded ? origin.left + origin.width / 2 : innerWidth / 2;
  const y = expanded ? origin.top + origin.height / 2 : (top + bottom) / 2;
  flare.style.left = x + 'px';
  flare.style.top = y + 'px';
  const dx=x-frame.left-frame.width/2;
  const dy=y-frame.top-frame.height/2;
  const small={
    transform:`translate(${dx}px,${dy}px) scale(${(expanded ? origin.width : 24)/frame.width},${(expanded ? origin.height : 24)/frame.height})`,
    opacity:expanded ? .95 : 0
  };
  const large = {transform:'none', opacity:1};
  burst(outward,420);
  flight=giftFrame.animate(outward?[small,large]:[large,small],{
    duration:outward?640:420,easing:outward?'cubic-bezier(.24,.52,.24,1)':'ease-in-out',fill:'both'
  });
  flight.onfinish=done??null;
}
function show(grip=false,target=null){
  if(closing){cancelFlight();viewer.close();closing=false;}
  if(!ready||viewer.open||howto.open)return;
  world.play(null);
  world.spin(null);
  held=grip;
  // Direct selections borrow the viewer without advancing the gift sequence.
  directCursor=target===null?null:index;
  present(target??index,true);
}
function close(advance=true){
  requestId++;pendingIndex=null;
  if(!viewer.open){held=false;status(statusText);return;}
  if(closing)return;
  closing=true;
  viewer.classList.add('returning');
  world.scatter(expanded);
  const next=directCursor??(advance?(index+1)%items.length:index);
  directCursor=null;
  held=false;
  const finish=()=>{cancelFlight();viewer.close();closing=false;world.focus(next);};
  if(flight&&flight.playState!=='finished'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    burst(false,Math.max(1,flight.currentTime));
    flight.reverse();flight.onfinish=finish;
  }else{
    flight?.cancel();flight=null;
    fly(false,finish);
  }
  index=next;
}
function change(step){
  if(!items.length||closing||held)return;
  flight?.finish();
  present(((pendingIndex??index)+items.length+step)%items.length,false);
}
$('open').onclick=()=>show();$('shape').onclick=()=>scatter(!expanded);
bindSceneTap($('sky'),$('floaters'),world,()=>{
  if(hand||howto.open||viewer.open||closing||stage.hidden||pendingIndex!==null)return null;
  return expanded?'sphere':'tree';
},target=>{
  if(target===null)scatter(!expanded);
  else show(false,target);
});
$('close').onclick=()=>close();$('prev').onclick=()=>change(-1);$('next').onclick=()=>change(1);
viewer.addEventListener('cancel',e=>{e.preventDefault();close();});
viewer.addEventListener('keydown',event=>{
  if(held||event.altKey||event.ctrlKey||event.metaKey)return;
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
    event.preventDefault();
    change(event.key==='ArrowLeft'?-1:1);
  }
});
$('help').onclick=()=>{
  if(viewer.open||pendingIndex!==null)return;
  wakeControls();
  clearTimeout(lossTimer);
  guide.hide();
  world.spin(null);
  resetRecognition();
  howto.showModal();
  howto.querySelector('.guide-body').scrollTop=0;
};
$('dismissGuide').onclick=()=>howto.close();
howto.addEventListener('click',event=>{
  if(event.target!==howto)return;
  const box=howto.getBoundingClientRect();
  if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)howto.close();
});
howto.addEventListener('close',()=>{activityChanged();wakeControls();});
let hideTimer, lossTimer;
let cameraSession = 0;
function wakeControls() {
  document.body.classList.remove('immersive');
  scheduleHide();
}
function scheduleHide() {
  clearTimeout(hideTimer);
  if (!hand || howto.open || trackingText!=='已识别到手') return;
  hideTimer = setTimeout(() => {
    if (!howto.open && !document.activeElement.matches(':focus-visible:is(button,a)')) {
      document.body.classList.add('immersive');
    }
  }, 3000);
}
for (const event of ['pointerdown','pointermove','keydown','focusin']) {
  document.addEventListener(event, wakeControls, {passive:true});
}
let ringing=false,calibration,run,activity=performance.now(),idleTimer;
const blocked=()=>howto.open||viewer.open||pendingIndex!==null||held||closing||!creator.hidden;
function activityChanged(){
  activity=performance.now();
  world.play('activity');
  clearTimeout(idleTimer);
  if(!hand&&!document.hidden)idleTimer=setTimeout(idleDance,recognition.idle);
}
function idleDance(){
  if(hand||document.hidden)return;
  if(!blocked()&&!expanded&&ready)world.play('跳舞');
  idleTimer=setTimeout(idleDance,recognition.idle);
}
for(const event of ['pointerdown','pointermove','keydown','wheel','visibilitychange']){
  document.addEventListener(event,activityChanged,{passive:true});
}
activityChanged();
function resetRecognition(){ringing=false;run=null;world.play(null);}
const guide=camera.createGuide(isEnglish,$('tracking'));
if(homePage&&new URLSearchParams(location.search).get('calibrate')==='1'){
  import('./calibration.js').then(module=>{calibration=module.mount(resetRecognition);});
}
function stopHand(){
  guide?.hide();
  calibration?.pause();
  cameraSession++;
  clearTimeout(lossTimer);
  hand=false;
  wakeControls();
  world.spin(null);
  world.setHandControl(false);
  resetRecognition();activityChanged();
  camera.stop();if(held)close(false);
  $('camera').textContent=t('开启手控');tracking('手控已关闭');$('camera').setAttribute('aria-pressed','false');
}
$('camera').onclick=async()=>{
  if(hand){stopHand();status(touchHint());return;}
  hand=true;$('camera').textContent=t('关闭手控');$('camera').setAttribute('aria-pressed','true');
  const session = ++cameraSession;
  world.setHandControl(true);
  const device=profileFor(matchMedia('(pointer:coarse)').matches,navigator.userAgentData?.mobile);
  resetRecognition();
  await camera.start({
    blocked,
    paused:()=>howto.open,
    callActive:()=>ringing,
    spin:world.spin,
    expanded:()=>expanded,
    profile:()=>calibration?.profile,
    frames:()=>world.frames,
    observe:(points,aspect,name,now,metrics,edge)=>{
      run??=analyzer(calibration?.profile||device);
      const s=blocked()?{name:'blocked'}:features(points,aspect,name);
      const r=run(s,now,{edge,expanded,activity,hidden:document.hidden});
      const cancelled=ringing&&!r.ringing&&!r.event;
      ringing=r.ringing;
      if(points)world.play('activity',now);
      if(cancelled||blocked()||name==='pinch')world.play(null,now);
      else if(r.rebound)world.play('回弹',now);
      else if(['捏爆','跳舞','单指向上','剪刀手','点赞','倒赞','电话','接听','挂断'].includes(r.event))world.play(r.event,now,points?.[8]);
      else if(s.special==='单指向上')world.play('follow',now,points[8]);
      calibration?.sample(s,r,now,metrics);
      if(blocked())guide.hide();
      else guide.sample(points,aspect,now,edge);
    },
    pinch:()=>show(true),
    release:()=>{if(held)close(true);},
    lost:()=>{if(held)close(false);},
    scatter:on=>{
      if(!on&&viewer.open)close();
      if(!viewer.open||closing)scatter(on);
    },
    rotate:n=>{if(!viewer.open)world.rotate(n);}
  },text=>{
    if(session!==cameraSession)return;
    clearTimeout(lossTimer);
    if(text==='等待摄像头授权')status('请允许使用摄像头，也可以关闭手控后直接点按。');
    if(text==='正在加载手势识别')status('首次加载手控约 11 MB，可随时关闭。');
    if(text==='已识别到手')status(handHint);
    if(text==='未识别到手'&&trackingText==='已识别到手'){
      lossTimer=setTimeout(()=>{tracking(text);status('请将一只手放进取景框，张开手掌试试。');wakeControls();},500);
      return;
    }
    tracking(text);
    // A brief tracking gap must not reveal the controls or hide them mid-gap.
    scheduleHide();
    if(text==='未识别到手'){
      status('请将一只手放进取景框，张开手掌试试。');
      lossTimer=setTimeout(wakeControls,500);
    }
  },msg=>{
    if (session !== cameraSession) return;
    stopHand();
    const inWechat=/MicroMessenger/i.test(navigator.userAgent);
    status(inWechat?'若微信内无法开启摄像头，可用系统浏览器打开，或直接点按礼物。':msg==='摄像头权限被拒绝'?'摄像头权限被拒绝。可直接点按礼物，或在浏览器设置中允许摄像头后重试。':msg);
  });

};
addEventListener('pagehide',stopHand);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&hand){stopHand();status('手控已暂停，可重新开启。');}});

let busy=false;
const photos=[null,null];
const defaultText=()=>isEnglish()?'May you have someone to share\nthe first snow of winter\nand the glow of evening lights.\n\nMay warmth and wonder\nfind you this Christmas.':wish;
function message(text){
  feedbackText=text;
  const count=text.match(/^已选择 (\d+) 张，将按此顺序展示。$/);
  $('feedback').textContent=isEnglish()&&count ? count[1]+' selected. Photos will appear in this order.' : t(text);
}
function updateForm(){
  for(const n of document.querySelectorAll('#thumbs input,#thumbs button'))n.disabled=busy;
  $('preview').disabled=$('publish').disabled=busy;
}
function invalidate(){$('result').hidden=true;message('');}
$('message').oninput=()=>{invalidate();updateForm();};
async function compress(file){
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    const ratio=Math.min(1,1600/Math.max(img.width,img.height));
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*ratio));c.height=Math.max(1,Math.round(img.height*ratio));
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
    let blob;
    for(const quality of [.82,.74,.65]){
      blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',quality));
      if(blob&&blob.size<=2*1024*1024)break;
    }
    c.width=c.height=1;
    if(!blob||blob.size>2*1024*1024)throw Error('照片压缩失败，请选一张较小的照片。');
    return {type:'photo',blob,url:URL.createObjectURL(blob)};
  }finally{URL.revokeObjectURL(url);}
}
[...$('thumbs').children].forEach((slot,i)=>{
  const input=slot.querySelector('input'),reset=slot.querySelector('button');
  function replace(photo){
    if(photos[i])URL.revokeObjectURL(photos[i].url);
    photos[i]=photo;
    slot.querySelector('img').src=photo?.url??demoItems()[i+1].url;
    reset.hidden=!photo;
    invalidate();
  }
  if(creating)replace(null);
  reset.onclick=()=>replace(null);
  input.onchange=async()=>{
    const file=input.files[0];
    if(!file||busy)return;
    busy=true;updateForm();
    message('正在处理照片…');
    try{replace(await compress(file));}
    catch(e){message(e instanceof DOMException?'无法读取照片，请选择 JPEG、PNG 或其他浏览器可读取的图片。':e.message);}
    finally{input.value='';busy=false;updateForm();}
  };
});
const restricted=document.body.hasAttribute('data-restricted');
const recipients=document.body.hasAttribute('data-recipients');
const makeLink=document.querySelector('.make');
let maker='',sourceGift='';

if(creating){
  maker=location.hash.match(/^#maker=([a-f0-9-]{36})$/)?.[1]||'';
  try{
    if(maker)sessionStorage.setItem(scope+'maker',maker);
    else maker=sessionStorage.getItem(scope+'maker')||'';
  }catch{}
  if(recipients){
    sourceGift=location.hash.match(/^#gift=([a-f0-9-]{36})$/)?.[1]||'';
    try{
      if(sourceGift)sessionStorage.setItem(scope+'sourceGift',sourceGift);
      else sourceGift=sessionStorage.getItem(scope+'sourceGift')||'';
    }catch{}
  }
  if((maker||sourceGift)&&location.hash)history.replaceState(null,'',createPath);
}
const sent=new Map();
function loadSent(){
  try{
    for(const key of Object.keys(localStorage).filter(k=>k.startsWith(ownerPrefix))){
      const record=JSON.parse(localStorage.getItem(key));
      if(record.expiresAt>Date.now())sent.set(key.slice(ownerPrefix.length),record);
      else localStorage.removeItem(key);
    }
  }catch{}
}
function renderSent(){
  if(!creating)return;
  $('sent').replaceChildren();
  $('manage').hidden=!sent.size;
  for(const [id,record] of sent){
    if(!/^[a-f0-9-]{36}$/.test(id))continue;
    const row=document.createElement('div'),link=document.createElement('a'),button=document.createElement('button');
    row.className='buttons';
    link.href=giftPath(id);link.target='_blank';link.rel='noopener noreferrer';
    link.textContent='#'+id.slice(0,6)+' · '+(isEnglish()?'Expires ':'到期 ')+new Date(record.expiresAt).toLocaleString(isEnglish()?'en':'zh-CN');
    button.textContent=t('撤回礼物');
    button.onclick=async()=>{
      if(!confirm(t('确认撤回？链接将失效，服务器中的祝福和照片会被删除。')))return;
      button.disabled=true;
      try{
        const r=await fetch(apiPath('/api/gifts/'+id),{method:'DELETE',headers:{Authorization:'Bearer '+record.revokeToken},signal:AbortSignal.timeout?.(20000)});
        if(![204,404,410].includes(r.status))throw Error();
        sent.delete(id);
        try{localStorage.removeItem(ownerPrefix+id);}catch{}
        if($('url').value.endsWith(giftPath(id))){$('result').hidden=true;$('url').value='';$('visit').removeAttribute('href');}
        renderSent();message('礼物已撤回或已失效。');
      }catch{button.disabled=false;message('撤回失败，请重试。');}
    };
    row.append(link,button);$('sent').append(row);
  }
}
function draft(){
  const list=demoItems($('message').value.trim()||defaultText());
  photos.forEach((photo,i)=>{if(photo)list[i+1]=photo;});
  return list;
}
function editor(on){$('home').hidden=!on;creator.hidden=!on;$('tracking').hidden=on||!hand;$('help').hidden=on;stage.hidden=on;$('back').hidden=on||!previewing;makeLink.hidden=restricted||on||previewing||document.body.hasAttribute('data-demo-only');}
$('preview').onclick=()=>{try{setItems(draft());previewing=true;scatter(false);editor(false);status('正在预览，点「返回编辑」可继续制作。');}catch(e){message(e.message);}};
$('back').onclick=()=>{requestId++;pendingIndex=null;stopHand();previewing=false;editor(true);};
$('form').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  try{
    const list=draft(),form=new FormData();form.set('type','tree');
    form.set('text',list[0].text);
    photos.forEach((p,i)=>{if(p)form.set('slot'+i,p.blob,'photo.jpg');});
    busy=true;updateForm();const controls=[...document.querySelectorAll('#form input,#form textarea')];controls.forEach(n=>n.disabled=true);
    message('正在保存礼物…');
    const res=await fetch(apiPath('/api/gifts'),{method:'POST',headers:maker?{Authorization:'Bearer '+maker}:sourceGift?{Authorization:'Gift '+sourceGift}:{},body:form,signal:AbortSignal.timeout?.(45000)});
    if(!res.ok){
      message(res.status===403?'制作权限已失效，请重新打开有效的礼物或专用制作链接。':res.status===429?'生成过于频繁，请稍后重试。':res.status===413?'上传内容过大':res.status===400?'提交内容不符合要求，请检查后重试。':'保存失败，请重试。');
      return;
    }
    const data=await res.json();
    if(!/^\/g\/[a-f0-9-]{36}$/.test(data.path)||data.path!=='/g/'+data.giftId)throw Error('invalid response');
    const url=new URL(giftPath(data.giftId),location.origin).href;
    $('url').value=url;$('visit').href=url;$('result').hidden=false;
    const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
    message(local?'这是本机测试链接，只能在这台电脑上打开。':'礼物已保存。请将链接发给收礼人。');
    if(data.revokeToken){
      const record={expiresAt:data.expiresAt,revokeToken:data.revokeToken};
      sent.set(data.giftId,record);
      try{localStorage.setItem(ownerPrefix+data.giftId,JSON.stringify(record));}
      catch{message('浏览器无法保存撤回权限，请在关闭页面前管理礼物。');}
      renderSent();
    }
    $('result').scrollIntoView({block:'nearest'});
  }catch(e){message(e.name==='TimeoutError'?'保存请求超时，请检查网络后重试。':'保存失败，请重试。');}
  finally{busy=false;for(const n of document.querySelectorAll('#form input,#form textarea'))n.disabled=false;updateForm();}
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('url').value);message('链接已复制。');}catch{$('url').focus();$('url').select();message('请复制已选中的链接。');}};
async function init(){
  if(creating){
    editor(true);loadSent();renderSent();updateForm();
    if(restricted&&!maker&&!sourceGift){$('form').hidden=true;message('请通过有效的礼物或专用制作链接打开。');}
    return;
  }
  editor(false);
  if(homePage){setItems(demoItems());return;}
  const id=apiOrigin?params.get('id')?.match(/^[0-9a-f-]{36}$/)?.[0]:location.pathname.match(/^\/g\/([0-9a-f-]{36})\/?$/)?.[1];
  setItems([]);if(!id){status('礼物链接不可用。');return;}
  status('正在打开礼物…');
  try{
    const r=await fetch(apiPath('/api/gifts/'+id),{signal:AbortSignal.timeout?.(20000)});
    if(r.status===404||r.status===410){status('礼物链接不可用。');return;}
    if(!r.ok)throw Error('read');
    const gift=await r.json();
    if(!Array.isArray(gift.items)||!gift.items.length)throw Error('empty');
    if(apiOrigin)for(const item of gift.items){
      if(item.type!=='photo')continue;
      if(item.url==='/snow.jpg'||item.url==='/hearth.jpg')item.url=new URL(item.url.slice(1),site).href;
      else if(item.url==='/api/gifts/'+id+'/items/'+item.id)item.url=apiPath(item.url);
      else throw Error('unexpected photo path');
    }
    setItems(gift.items);status(touchHint());
    if(restricted&&recipients){
      makeLink.href=createPath+'#gift='+id;
      makeLink.hidden=false;
    }
  }
  catch{status('礼物暂时无法打开，请检查网络或链接后重试。');$('reload').hidden=false;}
}
$('reload').hidden=true;renderLanguage();init();
