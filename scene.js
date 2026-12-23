import {createChoreography,flingGift} from './gesture.js';
import * as THREE from './three.module.min.js';
import {scene as canvasScene} from './canvas-scene.js';
import {createTree, createStar, createStardust} from './particles.js';
import {createBloom,reactionLayer} from './effects.js';

export function scene(canvas, layer) {
  const context = canvas.getContext('webgl2', {alpha: false, antialias: false});
  if (!context) return canvasScene(canvas, layer);

  const renderer = new THREE.WebGLRenderer({canvas, context});
  const bloom = createBloom(renderer);
  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, .1, 20);
  camera.position.z = 5;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const title = canvas.parentElement.querySelector('.greeting');
  const panel = canvas.parentElement.querySelector('.panel');
  const effect=createChoreography(), reactions=reactionLayer(canvas);
  const uniforms = {
    expression:{value:new THREE.Vector4()}, pose3A:{value:new THREE.Vector4()}, ribbon:{value:new THREE.Vector4()},
    fling:{value:new THREE.Vector4()}, debris:{value:new THREE.Vector4()},
    drift:{value:new THREE.Vector4()},
    time: {value: 0}, scale: {value: 1}, sphereScale: {value: 1},
    lag: {value: 0}, exposure: {value: 0}, previousLag: {value: 0}, turn: {value: 0}
  };
  const mobile = Math.min(screen.width, innerWidth) < 720 ||
    (matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 720);
  const tree = createTree(mobile ? 10500 : 18500, uniforms);
  const star = createStar();
  const dust = createStardust(mobile ? 406 : 608, uniforms);
  world.add(tree, star, dust);
  let images = [], expanded = false, manual = false, drag = null;
  let scale = 1, center = 0, width = 0, height = 0, ratio = 1;
  let previous = performance.now(), frame;
  let handControl = false, rendered = 0;
  let lastInput = -Infinity, speed = 0, lastAngle = 0;
  let photoSpread = 0, photoSpeed = 0;
  let resolution = mobile ? 1.5 : 1.75;
  let sampleTime = 0, frames = 0, fastWindows = 0;
  let layoutDirty = true, photoHeight = 1;
  const observer = new ResizeObserver(() => { layoutDirty = true; });
  for (const element of [canvas, title, panel]) observer.observe(element);

  function adaptResolution(elapsed) {
    if (!mobile || elapsed <= 0 || elapsed > .15) return;
    sampleTime += elapsed;
    frames++;
    if (sampleTime < 2) return;
    // Lower fill cost under sustained load. Use a wider margin for recovery.
    const fps = frames / sampleTime;
    const limit = Math.min(1.5, devicePixelRatio);
    fastWindows = fps > 56 ? fastWindows + 1 : 0;
    const next = fps < 38 ? Math.max(1, resolution - .25)
      : fastWindows >= 2 ? Math.min(limit, resolution + .25) : resolution;
    if (next !== resolution) {
      resolution = next;
      fastWindows = 0;
      layoutDirty = true;
    }
    frames = sampleTime = 0;
  }

  function layout() {
    layoutDirty = false;
    photoHeight = images[0]?.offsetHeight || 1;
    const bounds = canvas.getBoundingClientRect();
    const heading = title.getBoundingClientRect();
    const top = heading.bottom - bounds.top + 16;
    const bottom = panel.getBoundingClientRect().top - bounds.top - 12;
    if (bounds.width && bounds.height) {
      dust.material.uniforms.layoutBounds.value.set(1 - 2 * top / bounds.height,
        1 - 2 * bottom / bounds.height, .86, heading.width / bounds.width);
    }
    const nextScale = Math.max(1, Math.min(bounds.width * .61, (bottom - top) / 2.43));
    const nextRatio = Math.min(devicePixelRatio, resolution);
    const nextCenter = (top + bottom) / 2 - .018 * nextScale;
    if (width === bounds.width && height === bounds.height && ratio === nextRatio
      && scale === nextScale && center === nextCenter) return;
    width = bounds.width;
    height = bounds.height;
    ratio = nextRatio;
    center = nextCenter;
    scale = nextScale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    bloom.resize(canvas.width, canvas.height, mobile);
    uniforms.scale.value = scale * ratio;
    uniforms.sphereScale.value = Math.min(1, width * .415 / scale);
    camera.aspect = width / height;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / (10 * scale)));
    camera.setViewOffset(width, height, 0, height / 2 - center, width, height);
    camera.updateProjectionMatrix();
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    const elapsed = Math.max(0, (now - previous) / 1000);
    const dt = Math.min(.1, elapsed);
    previous = now;
    if (document.hidden || canvas.parentElement.hidden || context.isContextLost()) return;
    adaptResolution(elapsed);
    if (layoutDirty || ratio !== Math.min(devicePixelRatio, resolution)) layout();
    if (!width || !height) return;
    const reduced = motion.matches;
    rendered++;
    const fx=effect.frame(now,reduced,width,height,scale,center);
    const {spread, energy} = tree.userData.advance(expanded&&!fx.react, dt, reduced);
    uniforms.expression.value.set(fx.bend,fx.bow,fx.phone,fx.tilt);
    uniforms.exposure.value = reduced ? 0 : .023;
    if (!reduced) {
      uniforms.time.value += dt;
      if (handControl || drag !== null || layer.classList.contains('viewing')) {
        if (now - lastInput > 65) speed = 0;
      } else if (now - lastInput > 65) {
        const auto = expanded ? .115 : manual ? 0 : .085;
        speed = THREE.MathUtils.damp(speed, auto, 4.6, dt);
        tree.rotation.y += speed * dt;
      }
    } else {
      speed = 0;
    }
    const turn = tree.rotation.y - lastAngle;
    lastAngle = tree.rotation.y;
    uniforms.turn.value = reduced ? 0 : turn;
    uniforms.previousLag.value = reduced ? 0 : uniforms.lag.value;
    uniforms.lag.value = reduced ? 0 : THREE.MathUtils.clamp(
      (uniforms.lag.value + turn * .52) * Math.exp(-6 * dt), -.38, .38);

    const reach=width/(2*scale)+1.15;
    tree.position.x=fx.fly*reach;
    tree.rotation.z=fx.shake-.32*fx.fly;
    uniforms.pose3A.value.set(fx.squash,fx.lean,fx.hop,fx.ball);
    uniforms.ribbon.value.set(fx.ribbon,fx.tipX,fx.tipY,fx.beat);
    star.position.x=fx.star*reach+2*fx.lean+fx.bend;
    star.position.y=1.068-.31*fx.bow+fx.hop-2*fx.squash-.42*fx.star**2-1.88*fx.fall;
    star.rotation.z=-fx.star*3.6-fx.nod;
    uniforms.fling.value.set(fx.flat,fx.burst,fx.drop,fx.twist);
    uniforms.debris.value.set(fx.loose,fx.trail*reach,fx.flash,fx.pull);
    uniforms.drift.value.set(fx.fly*reach,fx.shake,fx.curl,fx.fall);
    star.material.opacity = (1 - THREE.MathUtils.smoothstep(spread, .025, .48))*(1-fx.ball)*(1-.8*fx.ribbon)*(1-.68*fx.bow)*(1-fx.phone);
    star.scale.setScalar(1+.33*fx.spark);
    bloom.draw(world, camera, energy);
    reactions.draw(fx,width,height,scale,center,star.position.y);

    // Critically damp the frames separately so they follow the moving cloud.
    const offset = photoSpread - spread;
    const followRate = 16;
    const response = photoSpeed + followRate * offset;
    const decay = Math.exp(-followRate * dt);
    photoSpread = reduced ? spread : spread + (offset + response * dt) * decay;
    photoSpeed = reduced ? 0 : (photoSpeed - followRate * response * dt) * decay;
    const radius = scale * uniforms.sphereScale.value;
    const orbit = Math.min(radius * .81, Math.max(0, width / 2 - 42));
    const spacing = Math.min(radius * .46, radius * 1.46 / Math.max(1, images.length - 1));
    const reveal = THREE.MathUtils.smoothstep(photoSpread, .06, .94);
    if(reveal<=.01&&images[0]?.style.visibility==='hidden')return;
    images.forEach((node, index) => {

      const angle = tree.rotation.y + index * 2.4;
      const depth = Math.cos(angle);
      const y = (index - (images.length - 1) / 2) * spacing;
      const ring = orbit * Math.sqrt(1 - (y / radius) ** 2);
      const zoom = Math.min(1, spacing / (photoHeight + 4)) * (.87 + .15 * depth);
      const gift=flingGift(fx,index,Math.sin(angle)*ring*photoSpread,y*photoSpread,width,height);
      const x=width/2+gift.x,top=center+gift.y;
      node.style.transform = `translate3d(${x}px,${top}px,0) translate(-50%,-50%) rotate(${gift.angle}rad) scale(${zoom})`;
      node.style.opacity = String(reveal * (.78 + .22 * depth));
      node.style.visibility = reveal > .01 ? 'visible' : 'hidden';
      node.style.zIndex = String(Math.round(12 + depth * 5));
    });
  }

  function rotate(amount) {
    const now = performance.now();
    const seconds = THREE.MathUtils.clamp((now - lastInput) / 1000, .016, .08);
    speed = expanded ? THREE.MathUtils.clamp(amount / seconds, -3.5, 3.5) : 0;
    lastInput = now;
    manual = true;
    tree.rotation.y += amount;
  }
  const controller = new AbortController();
  const options = {signal: controller.signal};
  canvas.addEventListener('pointerdown', event => {
    drag = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  }, options);
  canvas.addEventListener('pointermove', event => {
    if (drag === null) return;
    rotate((event.clientX - drag) * .009);
    drag = event.clientX;
  }, options);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, () => { drag = null; }, options);
  }
  frame = requestAnimationFrame(draw);
  return {
    rotate,play:effect.play,spin:effect.spin,
    setHandControl(on) { handControl = on; speed = 0; },
    get frames() { return rendered; },
    tapBounds(){return {center,scale,radius:scale*uniforms.sphereScale.value};},
    scatter(on) {
      if(on!==expanded)effect.spin(null);
      expanded = on;
    },
    focus(index) {
      images.forEach((image, i) => image.classList.toggle('selected', i === index));
    },
    items(list) {
      images = list.map(item => {
        const node = document.createElement(item.type === 'photo' ? 'img' : 'span');
        if (item.type === 'photo') {
          node.decoding = 'async';
          node.alt = '';
        } else node.append(document.getElementById('envelope').content.cloneNode(true));
        node.className = 'floating';
        node.style.left = node.style.top = '0';
        node.style.willChange = 'transform, opacity';
        return node;
      });
      layer.replaceChildren(...images);
      layoutDirty = true;
    },
    dispose() {
      cancelAnimationFrame(frame);
      controller.abort();
      observer.disconnect();
      for (const object of [tree, star, dust]) {
        object.geometry.dispose();
        object.material.dispose();
      }
      reactions.dispose();
      bloom.dispose();
      renderer.dispose();
    }
  };
}

// Floaters deliberately pass pointer events through to the canvas so a drag
// starting over a photo still rotates. Pick the visible gift at press time.
export function tapTarget(x,y,mode,{center,scale,radius},gifts){
  if(mode==='sphere'){
    let hit=null,front=-Infinity;
    for(const [i,node] of Array.from(gifts).entries()){
      if(node.style.visibility!=='visible'||Number(node.style.opacity)<.08)continue;
      const rect=node.getBoundingClientRect();
      if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom)continue;
      const z=Number(node.style.zIndex);
      if(z>=front){front=z;hit=i;}
    }
    if(hit!==null)return hit;
  }
  const dx=Math.abs(x-center.x),dy=y-center.y;
  if(scale<=0)return;
  const inside=mode==='sphere'
    ? Math.hypot(dx,dy)<=radius*1.28+10
    : dy>=-1.14*scale-8&&dy<=1.1*scale+8&&dx<=Math.max(.13*scale,.31*(dy+scale))+12;
  if(inside)return null;
}

export function bindSceneTap(canvas,layer,world,mode,activate){
  let press=null;
  canvas.addEventListener('pointerdown',e=>{
    press=null;
    const shape=mode();
    if(!shape||!e.isPrimary||e.button!==0)return;
    const rect=canvas.getBoundingClientRect(),bounds=world.tapBounds();
    const center={x:rect.left+rect.width/2,y:rect.top+bounds.center};
    const target=tapTarget(e.clientX,e.clientY,shape,{...bounds,center},layer.children);
    if(target!==undefined)press={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,shape,target};
  });
  const moved=e=>Math.hypot(e.clientX-press.x,e.clientY-press.y)>8;
  canvas.addEventListener('pointermove',e=>{
    if(press&&e.pointerId===press.id&&moved(e))press=null;
  });
  canvas.addEventListener('pointerup',e=>{
    if(!press||e.pointerId!==press.id)return;
    const tap=press;
    const valid=!moved(e)&&e.timeStamp-tap.time<500&&mode()===tap.shape;
    press=null;
    if(valid)activate(tap.target);
  });
  for(const name of ['pointercancel','lostpointercapture']){
    canvas.addEventListener(name,()=>{press=null;});
  }
}
