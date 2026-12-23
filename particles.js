import * as THREE from './three.module.min.js';

// Integrate in local space so dragging the camera never resets particle momentum.
function particleMotion(geometry) {
  const {position, destination, traits} = geometry.attributes;
  const home = position.array.slice();
  const sphere = destination.array;
  const points = position.array;
  const count = position.count;
  const motion = new THREE.BufferAttribute(new Float32Array(count * 4), 4);
  const velocity = motion.array;
  geometry.setAttribute('motion', motion.setUsage(THREE.DynamicDrawUsage));
  position.setUsage(THREE.DynamicDrawUsage);
  const frequency = new Float32Array(count);
  const initialForce = new Float32Array(count);
  const swirl = new Float32Array(count);
  const dampingRatio = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const j = i * 3, k = i * 4;
    const phase = traits.array[k + 1];
    const heavy = traits.array[k + 3] === 1;
    const radius = Math.hypot(sphere[j], sphere[j+1], sphere[j+2]);
    const drift = THREE.MathUtils.smoothstep(radius, .35, 1.75);
    dampingRatio[i] = 1.66 - (heavy ? .2 : .58) * drift;
    const wave = .5 + .5 * Math.sin(5 * home[j+1] + 4 * home[j]);
    const jitter = phase / (2 * Math.PI);
    frequency[i] = (heavy ? 5.3 + .7 * drift : 6.6 + 1.8 * drift) + 2.4 * jitter;
    initialForce[i] = THREE.MathUtils.lerp(.48 + .32 * wave + .16 * jitter, 1, drift);
    swirl[i] = 2.1 + 2.7 * Math.sin(4 * home[j+1] + 3 * home[j+2]) + Math.sin(phase);
  }

  const active = new Uint32Array(count);
  let goal = 0, age = 0, activeCount = 0;
  return function advance(expanded, dt, reduced) {
    if (Number(expanded) !== goal) {
      goal = Number(expanded);
      // Wake every point without clearing momentum when the target changes.
      activeCount = count;
      for (let i = 0; i < count; i++) active[i] = i;
      age = 0;
    }
    if (!activeCount) return {spread: goal, energy: 0};
    const target = expanded ? sphere : home;
    const steps = Math.max(1, Math.ceil(dt * 50));
    const h = dt / steps;
    let total = goal * (count - activeCount), energy = 0, remaining = 0;
    // Sparse uploads save bandwidth at the end. Limit GL calls while the cloud moves.
    const sparse = activeCount <= 24;
    position.clearUpdateRanges();
    motion.clearUpdateRanges();
    for (let slot = 0; slot < activeCount; slot++) {
      const i = active[slot];
      const j = i * 3, k = i * 4;
      if (sparse) {
        position.addUpdateRange(j, 3);
        motion.addUpdateRange(k, 4);
      }
      let x = points[j], y = points[j+1], z = points[j+2];
      let vx = velocity[k], vy = velocity[k+1], vz = velocity[k+2];
      const omega = frequency[i] * (expanded ? 1 : 1.19);
      const stiffness = omega * omega;
      const damping = omega * dampingRatio[i];
      const curl = swirl[i] * (expanded ? 1 : -.74);
      const tx = target[j], ty = target[j+1], tz = target[j+2];
      for (let step = 0; step < steps && !reduced; step++) {
        const t = age + step * h;
        const ramp = Math.min(1, initialForce[i] + t * 12);
        // A local curl bends the velocity without accelerating along it.
        const eddy = 1.6 * Math.sin(3 * x + 4 * z + 5 * t);
        const ax = stiffness * (tx-x) * ramp - damping * vx + curl * vz;
        const ay = stiffness * (ty-y) * ramp - damping * vy + eddy * vz;
        const az = stiffness * (tz-z) * ramp - damping * vz - curl * vx - eddy * vy;
        vx += ax * h;
        vy += ay * h;
        vz += az * h;
        x += vx * h;
        y += vy * h;
        z += vz * h;
      }
      const distance2 = (tx-x)**2 + (ty-y)**2 + (tz-z)**2;
      const speed2 = vx*vx + vy*vy + vz*vz;
      if (reduced || (distance2 < .000001 && speed2 < .0001)) {
        x = tx; y = ty; z = tz;
        vx = vy = vz = 0;
        velocity[k+3] = goal;
      } else {
        active[remaining++] = i;
        const fromHome = Math.sqrt((x-home[j])**2 + (y-home[j+1])**2 + (z-home[j+2])**2);
        const fromSphere = Math.sqrt((x-sphere[j])**2 + (y-sphere[j+1])**2 + (z-sphere[j+2])**2);
        velocity[k+3] = fromHome / Math.max(1e-8, fromHome + fromSphere);
        energy += Math.min(1, speed2 * .08);
      }
      points[j] = x; points[j+1] = y; points[j+2] = z;
      velocity[k] = vx; velocity[k+1] = vy; velocity[k+2] = vz;
      total += velocity[k+3];
    }
    age += dt;
    activeCount = remaining;
    position.needsUpdate = motion.needsUpdate = true;
    return {spread: total / count, energy: energy / count};
  };
}

export function createStardust(count, {time, scale, fling, debris, drift}) {
  const positions = [], seeds = [], background = [];
  const random = THREE.MathUtils.seededRandom;
  random(121506);
  for (let i = 0; i < count; i++) {
    const depth = random();
    const angle = random() * Math.PI * 2;
    const radius = .12 + .53 * depth + .78 * random() ** 2.3;
    positions.push(radius * Math.cos(angle), 1 - 2.08 * depth, radius * Math.sin(angle));
    // Keep the inner 40% in 3D. Overlap the middle and outer fields in screen space.
    const band = i / count;
    const x = band < .75 ? .12 + .62 * depth : .64 + .36 * depth;
    background.push(angle < Math.PI ? -x : x, angle % Math.PI * 2 / Math.PI - 1, band >= .4 ? 1 : 0);
    seeds.push(random() * 2 * Math.PI, random(), random(), random());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 4));
  geometry.setAttribute('field', new THREE.Float32BufferAttribute(background, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: {time, scale, fling, debris, drift, layoutBounds: {value: new THREE.Vector4()}},
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
    vertexShader: `
      attribute vec4 seed;
      attribute vec3 field;
      uniform vec4 layoutBounds, fling, debris, drift;
      uniform float time, scale;
      varying vec3 tint;
      varying float rays, diameter;
      void main() {
        vec3 p = position;
        // Compensate for the wider path so speed increases by 50% in total.
        const float rangeScale = 1.6;
        float phase = seed.x + time * (.13 + .11 * seed.y) * (1.5 / rangeScale);
        // Match the old sine's mean absolute speed, fading at each upward wrap.
        float progress = fract((phase + seed.z * 6.) / 3.14159265);
        float rise = rangeScale * (2. * progress - 1.);
        float fade = smoothstep(0., .09, min(progress, 1. - progress));
        p.xz += .035 * rangeScale * vec2(sin(phase), cos(phase));
        p.y += .085 * rise;
        vec4 view = modelViewMatrix * vec4(p, 1.);
        // The inner halo travels with the tree. Keep distant stars in sky coordinates.
        if(field.z<.5){
          view.x+=drift.x+debris.y*(.45+.55*seed.y)-p.y*drift.y;
          view.xy+=vec2(cos(seed.x),sin(seed.x))*(.52*debris.x+fling.y*(.8+seed.y));
          view.y-=1.8*fling.z;
        }
        gl_Position = projectionMatrix * view;
        if (field.z > .5) {
          vec2 drift = vec2(.018 * rangeScale * sin(phase), .036 * rise);
          gl_Position = vec4(field.xy + drift, 0., 1.);
          view.z = -5.;
        }
        vec2 screenPos = gl_Position.xy / gl_Position.w;
        float clearTop = mix(layoutBounds.x, layoutBounds.z,
          smoothstep(layoutBounds.w, layoutBounds.w + .12, abs(screenPos.x)));
        float space = smoothstep(layoutBounds.y - .05, layoutBounds.y + .08, screenPos.y)
          * (1. - smoothstep(clearTop - .08, clearTop + .05, screenPos.y));
        rays = step(.69, seed.w);
        float size = mix(.011 + .009 * seed.y, .035 + .045 * seed.y, rays);
        diameter = max(3. + 5. * rays, scale * size * 5. / -view.z);
        gl_PointSize = diameter;
        // Most motes stay steady. The rest breathe slowly, with no bright peaks.
        float glow = .92 + .08 * step(.78, seed.z) * sin(seed.x + time * (.55 + .3 * seed.y));
        tint = mix(vec3(1.,.81,.51), vec3(1.,.97,.89), seed.z)
          * (.39 + .28 * seed.y + .13 * rays) * glow * fade
          * mix(.14, 1., space)*(1.+(1.-field.z)*(debris.x+debris.z*2.));
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying float rays, diameter;
      void main() {
        vec2 p = abs(gl_PointCoord * 2. - 1.);
        float d = dot(p,p);
        // Keep the core and tapered rays legible even at one pixel per CSS pixel.
        float width = max(1.65 / diameter, mix(.38, .115, rays));
        float core = exp(-d / (width * width));
        vec2 q = p * vec2(1.22, 1.);
        float across = min(q.x, q.y) / max(.068, 1.25 / diameter);
        float beam = rays * exp(-across * across) * pow(max(0., 1. - length(q)), 1.65);
        vec3 white = mix(tint, vec3(tint.r), .72);
        vec3 light = white * core + tint * (.83 * beam * (1. - core) + .055 * exp(-6. * d));
        gl_FragColor = vec4(light * (1. - smoothstep(.65, 1., d)), 1.);
      }`
  });
  return new THREE.Points(geometry, material);
}

// The Y axis runs from the lower fringe (-1) to the tip (+1).
export function createTree(count, uniforms) {
  const positions = [];
  const scattered = [];
  const traits = [];
  const colors = [];
  const stems = [];
  const random = THREE.MathUtils.seededRandom;
  random(251215);
  const tau = 2 * Math.PI;
  for (let i = 0; i < count; i++) {
    const rank = random();
    const gold = rank < .35;
    const white = rank >= .40 && rank < .60;
    const bead = rank >= .60 && rank < .72;
    const green = (rank >= .35 && rank < .40) || (rank >= .72 && rank < .90);
    const red = rank >= .90 && rank < .95;
    const sparkle = rank >= .95;
    const pine = rank < .75 ? [.065,.16,.10] : rank < .84 ? [.075,.26,.14] : [.14,.32,.21];
    const color = gold ? [1,.76,.26] : white ? [1,.97,.80] : bead ? [1,.80,.37]
      : green ? pine : red ? [1,.022,.035] : [1,.84,.41];
    colors.push(...color);

    const depth = random() ** .56;
    const angle = random() * tau;
    const along = random() ** (green ? .17 : red || bead ? .23 : .55);
    // Shape broad patches below the surface so inner lights follow each indentation.
    const shoulder = THREE.MathUtils.smoothstep(along, .45, .96);
    const height = depth + .022 * Math.sin(3 * angle + 9 * depth);
    const profile = .115 * Math.sin(31 * height + angle + .9 * Math.sin(13 * depth))
      + .085 * Math.cos(49 * height - angle + 1.2)
      + .06 * Math.sin(17 * depth + 2 * angle);
    const tip = Math.max(0, Math.cos(42 * height - angle + .75 * Math.sin(5 * angle))) ** 3;
    const upper = 1 - THREE.MathUtils.smoothstep(depth, .48, .88);
    const edge = THREE.MathUtils.smoothstep(along, .88, 1);
    const ripple = .048 * Math.sin(47 * depth + 2 * angle + Math.sin(5 * angle))
      + .032 * Math.cos(83 * depth - 3 * angle) + .018 * Math.sin(137 * depth + 7 * angle);
    const fringe = (green ? .15 : .11) * random() ** 4;
    const radius = (.014 + .52 * depth) * along
      * (1 + shoulder * (profile + upper * (.24 * tip - .05)) + edge * (ripple + fringe));
    const y = 1 - 1.91 * depth - radius * .14
      + (random() - .5) * (.046 * edge + .13 * depth ** 6);
    positions.push(radius * Math.cos(angle), y, radius * Math.sin(angle));
    const direction = angle + (random() - .5) * .95;
    stems.push(Math.cos(direction), -.24 - random() * .52, Math.sin(direction));

    const azimuth = random() * tau;
    const vertical = random() * 2 - 1;
    // Combine both draws into one uniform quantile, preserving the seeded tree sequence.
    const u = (random() + random()) % 1;
    // Start with uniform volume and stretch the outer radii into a sparse tail.
    const baseRadius = 1.8 * Math.sqrt(1 - (1 - u ** (2 / 3)) ** .18);
    // Expand the cloud uniformly, then gradually spread the sparse outer particles.
    const outward = THREE.MathUtils.smoothstep(baseRadius, .75, 1.5);
    const distance = baseRadius * 1.1 * (1 + .2 * outward);
    const radial = distance * Math.sqrt(1 - vertical * vertical);
    scattered.push(radial * Math.cos(azimuth), vertical * distance, radial * Math.sin(azimuth));

    const size = green ? .007 + .009 * random() : bead || red ? .009 + .032 * random() ** 4 : .004 + .016 * random() ** 3;
    const brightness = (green ? .58 : red ? .76 : bead ? .68 : .38) * (.38 + random() * .84);
    const densityScale = Math.sqrt(18500 / count);
    traits.push(size * (.92 + depth * .10) * densityScale, random() * tau, brightness,
      green ? -1 : sparkle ? 2 : bead || red ? 1 : 0);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('destination', new THREE.Float32BufferAttribute(scattered, 3));
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('stem', new THREE.Float32BufferAttribute(stems, 3));
  geometry.setAttribute('traits', new THREE.Float32BufferAttribute(traits, 4));
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: false,
    vertexShader: `
      attribute vec3 destination, tint, stem;
      varying vec3 needle;
      attribute vec4 traits;
      attribute vec4 motion;
      uniform vec4 fling, debris, drift, pose3A, ribbon;
      uniform vec4 expression;
      uniform float time, scale, sphereScale, lag, previousLag, turn, exposure;
      varying vec3 light;
      varying float kind, pulse;
      varying vec2 tail;
      vec2 rotateXZ(vec2 v, float angle) {
        float c = cos(angle), s = sin(angle);
        return mat2(c,-s,s,c) * v;
      }
      vec3 projectedPoint(vec3 point, float inertia) {
        float phase = traits.y;
        float t = motion.w;
        vec3 p = point * mix(1., sphereScale, t);
        p.y += .006 * sin(time * .8 + phase) * (1.-t);
        p += .035 * t * sphereScale * vec3(sin(time*.63+phase),cos(time*.8+phase),sin(time*.52+phase*3.));
        p.xz = rotateXZ(p.xz, -t * inertia * length(destination));
        p.xz *= 1.+.2*fling.x;
        p.y *= 1.-.58*fling.x;
        p*=1.-.34*debris.w;
        if(debris.x>0.){
          float free=debris.x*smoothstep(.32,.96,fract(phase*7.31)+.28*length(p.xz));
          p.xz=rotateXZ(p.xz,-free*(.5+phase*.14))*(1.+.78*free);
          p.xz+=free*.28*vec2(cos(phase),sin(phase));
          p.y+=free*.14*sin(phase*3.+time*6.);
        }
        return p;
      }
      void main() {
        float phase = traits.y;
        float spread = motion.w;
        float speed = smoothstep(.15,3.5,length(motion.xyz));
        vec3 p = projectedPoint(position, lag);
        vec4 view = modelViewMatrix * vec4(p, 1.);
        vec2 streak=vec2(0.);
        float seed=fract(phase*7.31);
        // Bend about the base. Work in camera space so pointing follows the mirrored screen.
        float height=p.y+.94;
        view.x=view.x*(1.+pose3A.x*.55)+pose3A.y*height;
        view.y+=pose3A.z-pose3A.x*height;
        float crown=smoothstep(-.42,1.02,p.y);
        view.x+=expression.x*crown;
        view.y-=.31*expression.y*crown*crown+expression.x*view.x*crown;
        // Fold the particle cloud into a curved handle and two thicker ear caps.
        if(expression.z>0.){
          float u=2.*seed-1.;
          float cap=smoothstep(.56,.72,abs(u));
          float thick=.043+.076*cap;
          float jitter=2.*fract(phase*23.71)-1.;
          vec2 handset=vec2(.5*u,.22-.18*u*u-.08*cap+thick*jitter);
          view.xy=mix(view.xy,rotateXZ(handset,expression.w),expression.z);
          view.z=mix(view.z,-5.+thick*sin(phase*37.),expression.z);
        }
        if(pose3A.w>0.){
          float h=2.*seed-1.;
          float radius=.157*sqrt(max(0.,1.-h*h));
          vec3 orb=vec3(radius*cos(phase*17.),.157*h,radius*sin(phase*17.)-5.);
          view.xyz=mix(view.xyz,orb,pose3A.w);
        }
        if(ribbon.x>0.){
          float u=fract(seed+ribbon.w*.36);
          float wave=sin(3.14159*u);
          float helix=phase*5.+u*11.-ribbon.w*4.;
          vec2 strand=mix(vec2(0.,-.72),ribbon.yz,u);
          strand+=wave*vec2(.24*sin(u*6.+ribbon.w*2.)+.08*cos(helix),.32+.07*sin(helix));
          float weight=ribbon.x*smoothstep(.1,.3,fract(phase*2.83));
          view.xyz=mix(view.xyz,vec3(strand,-5.+.14*wave*sin(helix)),weight);
          view.x+=weight*(1.-weight)*.46*sin(phase);
        }
        if(debris.x>0.)view.x+=drift.y*p.y*debris.x*seed*1.6;
        if(abs(debris.y)>.0001){
          // A dense core, a stretched wake, and a few grains left behind.
          float wake=smoothstep(.43,.98,seed);
          view.x+=debris.y*wake;
          view.y+=abs(debris.y)*wake*.19*sin(phase*4.);
          streak=vec2(debris.y*wake,0.);
        }
        if(fling.y>0.){
          float a=phase+drift.z;
          vec2 dir=vec2(cos(a),sin(a));
          float r=fling.y*(.42+2.32*seed*seed);
          if(fling.z>0.){
            // Ornaments pull free first, then the branches fall under gravity.
            r*=traits.w>.5?1.24:.86;
            dir.y=.48+dir.y*.69;
            dir.x*=1.32;
          }else{
            vec2 radial=normalize(view.xy+dir*.15+vec2(.00001));
            dir=rotateXZ(radial,drift.z+.42*sin(phase*2.));
            view.xy*=1.-.47*fling.y;
          }
          vec2 offset=dir*r-vec2(0.,fling.z*(1.45+seed*1.3));
          view.xy+=offset;
          view.z+=fling.y*.85*sin(phase*5.);
          streak=-offset;
        }
        gl_Position = projectionMatrix * view;
        float nearSide = smoothstep(-.46, .45, view.z + 5.);
        kind = traits.w;
        pulse = pow(.5 + .5 * sin(phase * 13. + time * (2. + phase * .58)), 8.);
        float size = max(1.2, traits.x * scale * 5. / -view.z);
        float shell = length(destination);
        float outer = smoothstep(.32,1.8,shell);
        float core = 1.-smoothstep(0.,1.08,shell);
        size *= mix(1., (1.16 - .25*core - .64*outer) * sqrt(sphereScale), spread);
        tail = vec2(0.);
        needle = vec3(1., 0., 1.);
        if (kind < -.5) {
          vec2 axis = (mat3(modelViewMatrix) * stem).xy * vec2(1., -1.);
          needle = vec3(normalize(axis), 1. + 3.2 * length(axis) * (1. - smoothstep(0., .85, spread)));
          size *= needle.z;
        } else if (kind < .5 && phase < 2.4 && exposure > 0. && ribbon.x+pose3A.w+expression.z==0.) {
          vec3 old = projectedPoint(position - motion.xyz * exposure, previousLag);
          old.xz = rotateXZ(old.xz, -turn);
          vec4 past = modelViewMatrix * vec4(old,1.);
          vec2 delta = (past.xy / -past.z - view.xy / -view.z) * vec2(5.,-5.) * scale;
          tail = delta / max(size, length(delta) / 4.) * max(speed, spread);
        }
        if(kind>-.5&&kind<.5&&debris.z>0.&&dot(streak,streak)>.00001){
          tail=normalize(streak)*vec2(1.,-1.)*min(6.,length(streak)*10.)*debris.z;
        }
        size*=1.-.52*max(max(pose3A.w*(1.-fling.y),ribbon.x),expression.z);
        gl_PointSize = kind > 1.5 ? size * (3. + 6. * pulse) : size * (1. + 2.*length(tail));
        light = tint * traits.z * mix(.22, 1., nearSide) * (.74 + pulse * 1.8);
        light *= mix(1., 1.32 - .34*core - .42*outer, spread);
        light=mix(light,vec3(1.,.54,.12)*(.1+.32*pulse),max(pose3A.w,ribbon.x));
        light=mix(light,vec3(1.,.53,.105)*(.055+.27*pulse),expression.z);
        light *= 1. + .24 * speed + .85*debris.z+.34*fling.y;
        if(kind>-.5&&kind<.5)light+=vec3(1.,.62,.19)*(.44*debris.z+.13*fling.y);
      }`,
    fragmentShader: `
      varying vec3 needle;
      varying vec3 light;
      varying float kind, pulse;
      varying vec2 tail;
      void main() {
        vec2 p = gl_PointCoord * 2. - 1.;
        float fade = 1.;
        if (kind < -.5) {
          p = vec2(dot(p, needle.xy), dot(p, vec2(-needle.y, needle.x)));
          p.y *= needle.z * mix(1., 1.7 + .65 * p.x, smoothstep(1., 3., needle.z));
        }
        if (dot(tail,tail) > .0001) {
          p *= 1. + 2. * length(tail);
          float along = clamp(dot(p,tail) / (2. * dot(tail,tail)), 0., 1.);
          p -= 2. * along * tail;
          fade = pow(1.-along, 2.);
        }
        float d = dot(p,p);
        if (d > 1.) discard;
        vec3 c = light * (1. - smoothstep(.02, 1., d));
        if (kind > 1.5) {
          float rays = exp(-42. * min(abs(p.x),abs(p.y))) * pow(1.-d, 4.);
          c = light * (exp(-90.*d) + rays * pulse) * (1. + 6. * pulse);
        } else if (kind > .5) {
          vec3 normal = vec3(p, sqrt(1.-d));
          float shine = pow(max(0.,dot(normal,normalize(vec3(-.4,-.55,.78)))),18.);
          c = (light * (.26 + .64 * normal.z - .29 * p.y)
            + vec3(1.,.86,.55) * shine * light.r) * (1.-smoothstep(.74,1.,d));
        }
        gl_FragColor = vec4(c * fade,1.);
      }`
  });
  const tree = new THREE.Points(geometry, material);
  tree.userData.advance = particleMotion(geometry);
  tree.frustumCulled = false;
  return tree;
}

export function createStar() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5;
    const radius = i % 2 ? .036 : .075;
    const x = radius * Math.sin(angle), y = radius * Math.cos(angle);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const star = new THREE.Mesh(new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({color: new THREE.Color(1,.69,.09), transparent: true}));
  star.position.y = 1.068;
  return star;
}
