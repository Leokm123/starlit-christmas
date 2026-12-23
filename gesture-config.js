export const profiles={
  mobile:{label:'手机',span:.40,minHz:18,noise:.005,min:.06,base:.08,max:.10,gap:250,
    holds:{单指向上:700,剪刀手:450,点赞:500,倒赞:550,电话:700}},
  desktop:{label:'电脑',span:.50,minHz:24,noise:.003,min:.10,base:.14,max:.18,gap:180,
    holds:{单指向上:700,剪刀手:400,点赞:450,倒赞:500,电话:600}}
};
export function profileFor(coarse,mobile){
  return coarse||mobile?'mobile':'desktop';
}
// Palm length in frame heights. Provisional anchors, to be fitted to real sessions.
export function threshold(p,size){
  const weight=Math.max(-1,Math.min(1,(size-.20)/.10));
  return p.base-weight*(weight>0?p.base-p.min:p.max-p.base);
}
export const cooldown={甩飞:8000,散架:8000,捏爆:8000,跳舞:45000,单指向上:1000,剪刀手:3000,点赞:3000,倒赞:3000,电话:8000};

export const recognition={release:250,noise:120,step:180,window:4000,idle:12000,ring:5000,answer:1700,hangup:1000};
