import {profileFor} from './gesture-config.js';
export {features,analyzer} from './gesture.js';

export function mount(onReset){
  const panel=document.createElement('aside');
  panel.className='calibration-panel';
  panel.style.cssText='position:fixed;z-index:100;top:max(60px,env(safe-area-inset-top));left:8px;background:#091919ed;color:#f5e7cd;padding:9px;border-radius:10px;font:12px/1.6 monospace;max-width:95vw';
  panel.innerHTML='<select aria-label="手势参数"><option value="mobile">手机</option><option value="desktop">电脑</option></select> <button>清零</button> <button>导出 CSV</button> <button>收起</button><div style="white-space:pre-wrap"></div>';
  document.body.append(panel);
  const select=panel.querySelector('select'),output=panel.lastElementChild;
  const [clear,save,fold]=panel.querySelectorAll('button');
  const sessionKey=new URLSearchParams(location.hash.slice(1)).get('test');
  const send=document.createElement('button');
  if(sessionKey&&/^[a-f0-9]{32}$/.test(sessionKey)){
    send.textContent='保存到电脑';
    send.type='button';
    panel.insertBefore(send,save);
  }
  const feedback=document.createElement('div'),backup=document.createElement('details');
  feedback.setAttribute('role','status');
  feedback.style.overflowWrap='anywhere';
  backup.innerHTML='<summary>下载无反应？展开手动保存</summary><a style="color:#ffebba">重新下载</a> 或复制下方 CSV 到文本文件<textarea readonly aria-label="CSV 内容" style="display:block;width:100%;height:80px"></textarea>';
  const retry=backup.querySelector('a'),copy=backup.querySelector('textarea');
  copy.onclick=()=>copy.select();
  backup.hidden=true;
  panel.append(feedback,backup);
  function discardExport(){
    if(retry.hasAttribute('href'))URL.revokeObjectURL(retry.href);
    retry.removeAttribute('href');
    backup.hidden=true;backup.open=false;copy.value='';feedback.textContent='';
  }
  for(const control of panel.querySelectorAll('button,select')){
    control.style.cssText='font:12px sans-serif;color:#f5e7cd;background:#112323;border:1px solid #b8bda04d;border-radius:5px;width:auto;height:32px;padding:0 8px;margin:1px';
  }
  select.value=profileFor(matchMedia('(pointer:coarse)').matches,navigator.userAgentData?.mobile);
  let hitTime=-Infinity,lastHit='',rows,counts,latest,lastRates='',session,baseline=0;
  const names={absent:'未入镜',edge:'画面边缘',blocked:'礼物操作',fist:'握拳',open:'张掌',loose:'放松',neutral:'过渡',pinch:'捏合'};
  function pause(){
    onReset?.();
    output.textContent='手势标定 · 请开启手控\n本轮 '+rows.length+' 帧 '+latest+(lastRates?'\n'+lastRates:'');
  }
  function reset(){discardExport();rows=[];counts={};hitTime=-Infinity;latest='';lastRates='';baseline=session?.losses||0;pause();}
  reset();
  select.onchange=clear.onclick=reset;
  fold.onclick=()=>{output.hidden=!output.hidden;fold.textContent=output.hidden?'展开':'收起';};
  send.onclick=save.onclick=async event=>{
    discardExport();
    const count=rows.length;
    if(!count){feedback.textContent='暂无数据，请先开启手控并采样。';return;}
    const filename='gestures-'+select.value+'-'+Date.now()+'.csv';
    const csv='时间ms,档位,间隔ms,姿势,掌长比例,位移阈值,位移,速度每秒,反转数,保持ms,命中,判定\r\n'+rows.join('\r\n');
    const blob=new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'});
    copy.value=csv;backup.hidden=false;
    send.disabled=save.disabled=select.disabled=clear.disabled=true;
    try{
      retry.download=filename;
      retry.href=URL.createObjectURL(blob);
      feedback.textContent='准备保存 '+count+' 帧…';
      if(event.currentTarget===send){
        feedback.textContent='正在保存到电脑…';
        const response=await fetch('/calibration-save',{method:'POST',headers:{'X-Test-Key':sessionKey},body:blob,signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw Error('save');
        const result=await response.json();
        if(result.count!==count)throw Error('count');
        feedback.textContent='已保存到电脑 '+count+' 帧 · '+result.name;
      }else if(typeof window.showSaveFilePicker==='function'){
        const handle=await window.showSaveFilePicker({suggestedName:filename,types:[{description:'CSV',accept:{'text/csv':['.csv']}}]});
        const file=await handle.createWritable();
        await file.write(blob);
        await file.close();
        feedback.textContent='已保存 '+count+' 帧 · '+handle.name;
      }else{
        retry.click();
        feedback.textContent='已请求下载 '+count+' 帧，请检查下载列表。';
      }
    }catch(error){
      feedback.textContent=error.name==='AbortError'?'已取消，数据仍保留。':'无法直接保存，请使用下方备用方式。';
      backup.open=true;
    }finally{
      send.disabled=save.disabled=select.disabled=clear.disabled=false;
    }
  };

  return {pause,get profile(){return select.value;},sample(s,r,t,metrics){
    const label=s.special||names[s.name]||s.name;
    if(r.event){
      hitTime=t;lastHit=r.event;
      counts[r.event]=(counts[r.event]||0)+1;
      latest=Object.entries(counts).map(([k,n])=>k+'×'+n).join(' ');
    }
    if(rows.length>=10000)rows.shift();
    rows.push([Math.round(t),select.value,r.dt,label,s.palm,r.limit,r.distance,r.speed,r.turns,Math.round(r.held),r.event,r.reason].join(','));
    if(session!==metrics){session=metrics;baseline=0;}
    lastRates='识别 '+metrics.hz+'/'+metrics.target+' Hz · 渲染 '+metrics.fps+' FPS · 丢手 '+(metrics.losses-baseline)+' 次';
    output.textContent=[
      lastRates,
      label+' · '+Math.round(r.held)+' ms · 采样 '+r.dt+' ms',
      t-hitTime<1500?'最近命中 · '+lastHit:'单指向上 · 剪刀手 · 点赞 · 倒赞 · 电话',
      '开合 '+r.cycles+'/3 · '+r.reason,
      latest||'尚未命中 · 仅记录最近一万帧'
    ].join('\n');
  }};
}
