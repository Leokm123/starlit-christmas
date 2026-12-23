export const wish = '愿这个冬天，\n有人与你共看落雪，\n有人陪你等灯亮。\n\n愿所有美好与温暖，\n都如约而至。';
export function demoItems(text=wish){
  return [{type:'card',text},{type:'photo',url:new URL('./snow.jpg',import.meta.url).href},{type:'photo',url:new URL('./hearth.jpg',import.meta.url).href}];
}
