(function(root){
  'use strict';
  const D=root.HyperData||(typeof require==='function'?require('./data.js'):null);
  const DIR=[[1,0],[0,1],[-1,0],[0,-1]], CAP=4096, STEP=.02;
  // 【修改 2026-11-28 R05】仅绘制位置加入炮管横向错位，逻辑格坐标保持不变。
  // 使用调用方复用的 out，避免逐球逐帧创建临时对象。
  function orbPosition(o,out){const d=DIR[o.dir],p=Math.max(0,o.progress),offset=o.barrel?.lateralOffset||0;out.x=o.x+.5+d[0]*p-d[1]*offset;out.y=o.y+.5+d[1]*p+d[0]*offset;return out;}
  class Reactor {
    constructor({size=5,bonuses={},seed=Date.now(),simulation={}}={}){
      if(!Number.isInteger(size)||size<3||size>20)throw Error('Invalid grid size');
      if(simulation.duration!==undefined&&(!Number.isFinite(simulation.duration)||simulation.duration<=0||simulation.duration>600))throw Error('Invalid test duration');
      this.simulation={stepLife:!!D.rules.lifePerStep,...simulation};this.diagnostics=null;this.roundDuration=null;
      this.size=size; this.bonuses={power:1,crit:0,life:0,cooling:D.rules.cooling,...bonuses};this.seed=(seed>>>0)||1;
      this.cells=Array.from({length:size*size},()=>null);this.pool=Array.from({length:CAP},()=>({}));this.free=this.pool.slice();this.orbs=[];this.events=[];
      this.planningAnalysis=null;this.planningKey=null;this.manualDirections=new Set();this.relaySerial=0;this.grantedTalents=[];this.scrap=0;this.upgrades={power:0,tempo:0,cooling:0};this.scoreHistory=[];this.round=1;this.state='planning';this.score=0;this.totalScore=0;this.cleared=0;this.elapsed=0;this.energy=100;this.field=null;this.hover=-1;this.generated=0;this.stats={};
    }
    random(){let x=this.seed; x^=x<<13;x^=x>>>17;x^=x<<5;this.seed=x>>>0;return this.seed/4294967296;}
    cell(x,y){return x<0||y<0||x>=this.size||y>=this.size?null:this.cells[y*this.size+x];}
    index(x,y){return y*this.size+x;}
    place(index,id,dir=0){if(this.state!=='planning'||index<0||index>=this.cells.length||!D.byId[id])return false;const old=this.cells[index];this.cells[index]={id,dir:((dir%4)+4)%4,heat:0,cooldown:0,barrels:[],coolClock:0,hoverClock:0,flash:0,stored:0,storedCount:0,released:false,pair:null};return old||true;}
    // 【修改 2026-11-29 R15】中继是一件库存、两个可独立旋转的端点。
    relayPartner(index){const c=this.cells[index];if(!c||c.id!=='M16')return -1;return this.cells.findIndex((other,i)=>i!==index&&other?.id==='M16'&&other.relayId===c.relayId&&other.relayRole!==c.relayRole);}
    ensureRelays(){
      const legacy=[];this.cells.forEach((c,i)=>{if(c?.id!=='M16')return;if(c.relayId===undefined)legacy.push(i);else this.relaySerial=Math.max(this.relaySerial,c.relayId);});
      for(let j=0;j<legacy.length;j+=2){const relayId=++this.relaySerial;legacy.slice(j,j+2).forEach((i,k)=>{this.cells[i].relayId=relayId;this.cells[i].relayRole=k?'out':'in';});}
      this.cells.forEach((c,i)=>{if(c?.id==='M16')c.pair=this.relayPartner(i);});
    }
    placeRelay(entry,exit,inDir=0,outDir=0){
      if(this.state!=='planning'||!Number.isInteger(entry)||!Number.isInteger(exit)||entry===exit||entry<0||exit<0||entry>=this.cells.length||exit>=this.cells.length)return false;
      if(this.cells[entry]||this.cells[exit])return false;
      this.ensureRelays();const relayId=++this.relaySerial;this.place(entry,'M16',inDir);this.place(exit,'M16',outDir);
      this.cells[entry].relayId=relayId;this.cells[entry].relayRole='in';this.cells[exit].relayId=relayId;this.cells[exit].relayRole='out';this.ensureRelays();return true;
    }
    cellRecord(c){return c?{id:c.id,dir:c.dir,...(c.id==='M16'?{relayId:c.relayId,relayRole:c.relayRole}:{})}:null;}
    inventoryUnits(){this.ensureRelays();const seen=new Set(),ids=[];for(const c of this.cells){if(!c)continue;if(c.id==='M16'){if(seen.has(c.relayId))continue;seen.add(c.relayId);}ids.push(c.id);}return ids;}
    removeUnit(index){if(this.state!=='planning'||!this.cells[index])return null;this.ensureRelays();const c=this.cells[index];if(c.id==='M16'){const partner=this.relayPartner(index);if(partner>=0)this.cells[partner]=null;}this.cells[index]=null;return c;}
    // 【修改 2026-11-28 R09】只做构筑路径推断，不触发模块、生成球体或修改旧模块。
    planningRoute(index,dir,target){
      const queue=[{index,dir,steps:0,boosts:0}],seen=new Set(),incoming=new Set(),collectors=new Map();
      this.ensureRelays();
      let firstModule=null;
      for(let cursor=0;cursor<queue.length;cursor++){
        const state=queue[cursor],key=state.index*4+state.dir;if(seen.has(key))continue;seen.add(key);
        const d=DIR[state.dir],x=state.index%this.size+d[0],y=Math.floor(state.index/this.size)+d[1];
        if(x<0||y<0||x>=this.size||y>=this.size)continue;
        const next=this.index(x,y),steps=state.steps+1;if(next===target){incoming.add(state.dir);continue;}
        const c=this.cells[next],m=c&&D.byId[c.id];let direction=state.dir,position=next,boosts=state.boosts;
        if(m){
          if(!firstModule)firstModule={kind:m.kind,index:next,steps};
          if(m.kind==='collector'){const old=collectors.get(next);if(!old||steps<old.steps)collectors.set(next,{steps,boosts});continue;}
          if(['multiply','add','critical','accelerate'].includes(m.kind))boosts++;
          if(m.kind==='blackhole')continue;
          if(m.kind==='turn')direction=c.dir;
          if(m.kind==='split'){queue.push({index:next,dir:(direction+1)%4,steps,boosts},{index:next,dir:(direction+3)%4,steps,boosts});continue;}
          if(m.kind==='relay'&&c.relayRole==='in'){const partner=this.relayPartner(next);if(direction!==c.dir||partner<0)continue;position=partner;direction=this.cells[partner].dir;}
        }
        queue.push({index:position,dir:direction,steps,boosts});
      }
      return {incoming:[...incoming],collectors:[...collectors.values()],firstModule};
    }
    suggestDirection(index,id){
      const m=D.byId[id];if(this.state!=='planning'||!m?.directional||!Number.isInteger(index)||index<0||index>=this.cells.length)return 0;
      const arrivals=[0,0,0,0],goals=[];
      this.cells.forEach((c,i)=>{
        if(!c||i===index)return;const source=D.byId[c.id];if(source.kind==='collector')goals.push(i);
        const dirs=source.kind==='emitter'?new Set(D.emitterDirections(c.id,c.dir,this.bonuses.echo)):source.kind==='blackhole'?[c.dir]:[];
        for(const dir of dirs)for(const incoming of this.planningRoute(i,dir,index).incoming)arrivals[incoming]++;
      });
      const incoming=arrivals.indexOf(Math.max(...arrivals)),hasIncoming=arrivals[incoming]>0;
      // 分光 / 磁轨 / 中继不改变入射规则，图标优先对齐现有来球方向。
      const endpoint=this.cells[index];
      if(hasIncoming&&(['split','accelerate'].includes(m.kind)||m.kind==='relay'&&endpoint?.relayRole!=='out'))return incoming;
      let best=0,bestScore=-Infinity;const x=index%this.size,y=Math.floor(index/this.size);
      for(let dir=0;dir<4;dir++){
        const d=DIR[dir],nx=x+d[0],ny=y+d[1];if(nx<0||ny<0||nx>=this.size||ny>=this.size)continue;
        if(hasIncoming&&m.kind!=='emitter'&&!(m.kind==='relay'&&endpoint?.relayRole==='out')&&arrivals[(dir+2)%4])continue; // 不把球反送回已知入口。
        const routes=m.kind==='emitter'?new Set(D.emitterDirections(id,dir,this.bonuses.echo)):[dir];
        let score=0;
        for(const output of routes){
          const route=this.planningRoute(index,output,index);
          if(route.collectors.length)score+=10000+Math.max(...route.collectors.map(c=>Math.min(8,c.boosts)*100-c.steps*10));
          const first=route.firstModule;if(first&&['multiply','add','critical','accelerate','turn','split','relay','collector'].includes(first.kind))score+=80/first.steps;
        }
        if(goals.length)score-=Math.min(...goals.map(g=>Math.abs(g%this.size-nx)+Math.abs(Math.floor(g/this.size)-ny)))*20;
        if(hasIncoming&&dir===incoming)score+=5;
        score+=Math.min(nx,this.size-1-nx,ny,this.size-1-ny)*.01;
        if(score>bestScore){bestScore=score;best=dir;}
      }
      return best;
    }
    // R24: call only from warehouse deployment, never from place/import/restore/simulation.
    orientDeployed(indices){if(this.state!=='planning'||!D.rules.autoOrientOnDeploy)return false;this.ensureRelays();let deployed=false,handled=false;for(const index of Array.isArray(indices)?indices:[indices]){const c=this.cells[index];if(!Number.isInteger(index)||index<0||index>=this.cells.length||!c)continue;deployed=true;if(!D.byId[c.id].directional)continue;c.dir=this.suggestDirection(index,c.id);handled=true;}if(deployed){this.planningKey=this.topologyKey();this.planningAnalysis=this.analyzePlanning();}return handled;}
    // 【修改 2026-11-29 R15】实际步数及时间路线预检，无随机/得分/热量副作用。
    plannedDuration(){
      if(!D.rules.dynamicDuration)return D.rules.duration;const key=JSON.stringify([this.size,this.bonuses,D.rules,this.cells.map(c=>this.cellRecord(c))]);if(key===this.durationKey)return this.durationCached;let longest=1;this.cells.forEach((c,i)=>{if(c&&D.byId[c.id].kind==='emitter')for(const dir of new Set(D.emitterDirections(c.id,c.dir,this.bonuses.echo))){const trace=this.tracePlanning(i,dir);if(trace.reachable)longest=Math.max(longest,trace.transportTime);}});this.durationKey=key;return this.durationCached=Math.min(D.rules.durationMax,Math.max(D.rules.duration,D.rules.duration+(longest-1)*D.rules.durationPerTravel));
    }
    duration(){return this.roundDuration??this.plannedDuration();}
    tracePlanning(index,dir){
      this.ensureRelays();const queue=[{index,dir,life:Math.min(32,Math.floor(D.rules.initialLife+this.bonuses.life)),time:0,age:0,steps:0,depth:0,speed:Math.min(D.rules.speedCap,(D.byId[this.cells[index]?.id]?.speed||4)*(1+(this.bonuses.transport||0)))}],seen=new Map(),arrivals=new Map(),edges=[],collectors=new Set();let cursor=0,firstArrival=Infinity,transportTime=0;
      while(cursor<queue.length){
        const s=queue[cursor++];if(s.time>=D.rules.duration||s.age>=D.rules.orbTTL||s.steps>=D.rules.maxTravelSteps)continue;
        const key=s.index+':'+s.dir+':'+s.life+':'+s.speed+':'+s.depth+':'+!!s.renewed,old=seen.get(key);if(old!==undefined&&old<=s.time)continue;seen.set(key,s.time);
        const d=DIR[s.dir],x=s.index%this.size+d[0],y=Math.floor(s.index/this.size)+d[1];if(x<0||y<0||x>=this.size||y>=this.size)continue;
        const next=this.index(x,y),travel=1/s.speed,travelTime=(s.travelTime||0)+travel,time=s.time+travel,age=s.age+travel,steps=s.steps+1;if(time>D.rules.duration||age>D.rules.orbTTL||steps>D.rules.maxTravelSteps)continue;
        edges.push({from:s.index,to:next,dir:s.dir});let set=arrivals.get(next);if(!set)arrivals.set(next,set=new Set());set.add(s.dir);
        const c=this.cells[next],m=c&&D.byId[c.id];let output=s.dir,position=next,remaining=s.life-(this.simulation.stepLife?1:0),speed=s.speed,at=time,orbAge=age,hops=steps;
        if(remaining<0)continue;
        if(m){
          if(m.kind==='collector'){collectors.add(next);firstArrival=Math.min(firstArrival,travelTime);transportTime=Math.max(transportTime,travelTime);continue;}
          const cost=this.processingCost(m,s.depth);if(remaining<cost)continue;remaining-=cost;
          if(m.kind==='turn')output=c.dir;
          if(m.kind==='accelerate')speed=Math.min(D.rules.speedCap,speed*D.rules.accelerationFactor);
          if(m.kind==='split'&&s.depth<D.rules.splitDepth){const childLife=Math.floor(remaining*D.rules.splitLife);queue.push({index:next,dir:(output+1)%4,life:childLife,time:at,age:orbAge,steps:hops,depth:s.depth+1,speed,travelTime,renewed:s.renewed},{index:next,dir:(output+3)%4,life:childLife,time:at,age:orbAge,steps:hops,depth:s.depth+1,speed,travelTime,renewed:s.renewed});continue;}
          if(m.kind==='renew'&&!s.renewed){remaining=Math.min(32,remaining+D.rules.renewLife);}
          if(m.kind==='blackhole'&&!D.rules.blackholeReliable){at=Math.max(at,D.rules.duration-D.rules.blackholeLastSeconds);remaining=Math.min(32,Math.floor(D.rules.initialLife+this.bonuses.life));output=c.dir;speed=4;orbAge=0;hops=0;}
          if(m.kind==='relay'&&c.relayRole==='in'){const partner=this.relayPartner(next);if(output!==c.dir||partner<0)continue;position=partner;output=this.cells[partner].dir;}
        }
        queue.push({index:position,dir:output,life:remaining,time:at,age:orbAge,steps:hops,depth:s.depth,speed,travelTime,renewed:s.renewed||m?.kind==='renew'});
      }
      return {reachable:collectors.size>0,firstArrival:Number.isFinite(firstArrival)?firstArrival:0,transportTime,collectors:[...collectors],arrivals,edges};
    }
    analyzePlanning(){
      this.ensureRelays();const emitters=new Map(),arrivals=new Map(),edges=[];
      this.cells.forEach((c,i)=>{if(!c||D.byId[c.id].kind!=='emitter')return;const routes=[...new Set(D.emitterDirections(c.id,c.dir,this.bonuses.echo))].map(dir=>({dir,...this.tracePlanning(i,dir)}));emitters.set(i,{reachable:routes.some(r=>r.reachable),routes});for(const route of routes){edges.push(...route.edges);for(const [index,dirs] of route.arrivals){let set=arrivals.get(index);if(!set)arrivals.set(index,set=new Set());for(const dir of dirs)set.add(dir);}}});
      return {emitters,arrivals,edges};
    }
    topologyKey(){return this.size+'|'+this.bonuses.life+'|'+this.bonuses.echo+'|'+JSON.stringify(this.cells.map(c=>this.cellRecord(c)))+'|'+JSON.stringify(D.rules)+'|'+JSON.stringify(D.modules.map(m=>[m.id,m.speed,m.mult,m.add,m.heat]));}
    primePlanning(){this.ensureRelays();this.planningKey=this.topologyKey();this.planningAnalysis=this.analyzePlanning();this.manualDirections.clear();}
    refreshPlanning(){
      if(this.state!=='planning')return this.planningAnalysis;
      this.ensureRelays();const key=this.topologyKey();if(key===this.planningKey)return this.planningAnalysis;
      // R24 strict first-deployment mode: later edits/launch only refresh the preview.
      if(D.rules.autoOrientOnDeploy){this.planningKey=key;this.planningAnalysis=this.analyzePlanning();this.manualDirections.clear();return this.planningAnalysis;}
      const preserved=new Set(this.manualDirections);this.manualDirections.clear();const seen=new Set();let best=this.cells.map(c=>c?.dir),bestScore=-Infinity;
      for(let pass=0;pass<6;pass++){
        const signature=this.cells.map(c=>c?.dir).join(',');if(seen.has(signature))break;seen.add(signature);
        const analysis=this.analyzePlanning(),score=[...analysis.emitters.values()].filter(e=>e.reachable).length;
        if(score>bestScore){bestScore=score;best=this.cells.map(c=>c?.dir);}
        let changed=false;
        const rank=c=>c.id==='M08'?0:c.id==='M16'&&c.relayRole==='out'?1:D.byId[c.id].kind==='emitter'?3:2;
        const indices=this.cells.map((c,i)=>c&&D.byId[c.id].directional?i:-1).filter(i=>i>=0).sort((a,b)=>rank(this.cells[a])-rank(this.cells[b])||a-b);
        for(const i of indices){if(preserved.has(i))continue;const c=this.cells[i],dir=this.suggestDirection(i,c.id);if(dir!==c.dir){c.dir=dir;changed=true;}}
        if(!changed){best=this.cells.map(c=>c?.dir);break;}
      }
      const final=this.analyzePlanning(),score=[...final.emitters.values()].filter(e=>e.reachable).length;if(score>=bestScore)best=this.cells.map(c=>c?.dir);
      this.cells.forEach((c,i)=>{if(c)c.dir=best[i];});this.primePlanning();return this.planningAnalysis;
    }
    // 【修改 2026-11-28 R10】批量移动先完整验证，再一次性迁移；不覆盖非选中模块。
    groupTargets(indices,dx,dy){
      if(this.state!=='planning'||!Array.isArray(indices)||!indices.length||!Number.isInteger(dx)||!Number.isInteger(dy))return null;
      const source=new Set(indices);if(source.size!==indices.length)return null;const targets=[];
      for(const index of indices){
        if(!Number.isInteger(index)||index<0||index>=this.cells.length||!this.cells[index])return null;
        const x=index%this.size+dx,y=Math.floor(index/this.size)+dy;
        if(x<0||y<0||x>=this.size||y>=this.size)return null;
        const target=this.index(x,y);if(this.cells[target]&&!source.has(target))return null;targets.push(target);
      }
      return targets;
    }
    moveGroup(indices,dx,dy){
      const targets=this.groupTargets(indices,dx,dy);if(!targets)return false;
      const cells=indices.map(index=>this.cells[index]);indices.forEach(index=>this.cells[index]=null);targets.forEach((index,i)=>this.cells[index]=cells[i]);return targets;
    }
    remove(index){return this.removeUnit(index);}
    rotate(index){if(this.state!=='planning'||!this.cells[index])return false;this.cells[index].dir=(this.cells[index].dir+1)%4;this.manualDirections.add(index);return true;}
    neighbors(index,diagonal=false){const x=index%this.size,y=Math.floor(index/this.size),list=[];for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy||!diagonal&&Math.abs(dx)+Math.abs(dy)!==1)continue;const c=this.cell(x+dx,y+dy);if(c)list.push({cell:c,index:this.index(x+dx,y+dy)});}return list;}
    start(){if(this.state!=='planning')return false;const ids=this.cells.filter(Boolean).map(c=>D.byId[c.id].kind);if(!ids.includes('emitter')||!ids.includes('collector'))return false;this.roundDuration=this.simulation.duration??(this.simulation.continuous?D.rules.duration:this.plannedDuration());this.score=0;this.elapsed=0;this.energy=100;this.generated=0;this.autoClock=0;this.autoRest=false;this.manualField=false;this.events=[];this.clearOrbs();this.free=this.pool.slice();this.scoreHistory=[{time:0,score:0}];this.stats={fired:0,collected:0,triggered:0,overheated:0,peak:0,cooled:0,lost:0,budgetLost:0,transportLost:0,capacityBlocked:0,splitLimited:0,engineeringGranted:0,capacityWait:0,poolBlocked:0,boundaryLost:0,timeoutLost:0,stepLost:0};this.diagnostics=this.simulation.diagnostics?this.cells.map(c=>c?{hits:0,input:0,output:0,heat:0,overheated:0,downtime:0,stored:0,burst:0,peakHeat:0}:null):null;this.targetQuota=D.quota(this.round);this.state='running';this.field=null;this.hover=-1;this.ensureRelays();
      this.cells.forEach((c,i)=>{if(!c)return;c.heat=0;c.cooldown=0;c.barrels=D.emitterLayout(c.id,c.dir,this.bonuses.echo).map(barrel=>({...barrel,active:0,flights:0,fireClock:0,fired:0,collected:0,score:0,lost:0,wait:0,peakFlights:0}));c.coolClock=0;c.hoverClock=0;c.flash=0;c.stored=0;c.storedCount=0;c.released=false;c.blackholeCycle=0;c.storedProcessed?.clear();c.pendingProcessed?.clear();c.pendingBurstValue=0;c.pendingBurstCount=0;});this.ensureRelays();return true;
    }
    event(type,index,value=0,details=null){
      const e=details?{type,index,value,...details}:{type,index,value};
      if(this.events.length<160)this.events.push(e);
      else if(type==='orbExpired'){const replace=this.events.findIndex(event=>event.type==='trigger');if(replace>=0)this.events[replace]=e;}
    }
    expireVisual(o,reason,atCellCenter=false){
      // Capture value coordinates before the pooled orb loses its barrel/flight references.
      const point=orbPosition(o,{});if(atCellCenter){const d=DIR[o.dir],progress=Math.max(0,o.progress);point.x-=d[0]*progress;point.y-=d[1]*progress;}
      this.event('orbExpired',this.index(o.x,o.y),o.value,{x:point.x,y:point.y,reason});
    }
    // 【修改 2026-11-28 R03】炮管归属随分光后代传递；池对象每次重新赋值。
    spawn(x,y,dir,value,life=D.rules.initialLife+this.bonuses.life,speed=4,barrel=null,flight=null,source=null){
      life=Math.min(32,Math.floor(life));
      if((!this.simulation.continuous&&this.generated>=CAP)||!this.free.length||life<0||!Number.isFinite(life)||!Number.isFinite(value)||!Number.isFinite(speed)||speed<=0)return null;
      if(barrel&&!flight){flight={barrel,active:0};barrel.flights=(barrel.flights||0)+1;}
      const o=this.free.pop(),processed=D.rules.repeatProcessing?(o.processed||new Map()):null;if(processed){processed.clear();for(const [i,n]of source?.processed||[])processed.set(i,n);}Object.assign(o,{x,y,dir,progress:0,value:Math.min(value,1e100),life,speed:Math.min(D.rules.speedCap,speed),barrel,flight,age:source?.age||0,steps:source?.steps||0,depth:source?source.depth+1:0,renewed:source?.renewed||false,processed});
      if(barrel){barrel.active++;barrel.peakFlights=Math.max(barrel.peakFlights||0,barrel.flights);}if(flight)flight.active++;this.orbs.push(o);this.generated++;return o;
    }
    retire(o){if(o.barrel){o.barrel.active--;o.barrel=null;}if(o.flight){if(--o.flight.active===0)o.flight.barrel.flights--;o.flight=null;}this.free.push(o);}
    clearOrbs(){for(const o of this.orbs)this.retire(o);this.orbs.length=0;}
    powerFactor(){return this.bonuses.power*Math.pow(1.35,this.upgrades.power);}
    flightCapacity(){return D.rules.barrelCapacity+Math.floor(this.upgrades.tempo/2);}
    processingCost(m,depth=0){if(this.simulation.stepLife)return 0;return ['multiply','add','accelerate','critical'].includes(m.kind)||m.kind==='split'&&depth<D.rules.splitDepth?D.rules.processingCost+(m.id==='M04'?D.rules.prismLifeCost:0):0;}
    engineeringCost(id){const item=D.engineering.find(u=>u.id===id);return item?item.cost+item.step*this.upgrades[id]:Infinity;}
    upgrade(id){const item=D.engineering.find(u=>u.id===id),cost=this.engineeringCost(id);if(this.state!=='planning'||!item||this.upgrades[id]>=item.max||this.scrap<cost)return false;this.scrap-=cost;this.upgrades[id]++;return true;}
    fireIdleBarrels(c,index,boost,dt=STEP){
      const m=D.byId[c.id],interval=D.rules.emissionInterval*4/m.speed/Math.pow(1.2,this.upgrades.tempo)/boost;
      for(const barrel of c.barrels){
        barrel.fireClock=Math.max(-dt,(barrel.fireClock||0)-dt);
        if(c.cooldown>0)break;if(barrel.fireClock>1e-8)continue;
        if(barrel.flights>=this.flightCapacity()){barrel.fireClock=0;this.stats.capacityBlocked++;this.stats.capacityWait+=dt;barrel.wait+=dt;continue;}
        const value=m.value*this.powerFactor()*(this.random()<this.bonuses.crit?3:1);
        const o=this.spawn(index%this.size,Math.floor(index/this.size),barrel.dir,value,D.rules.initialLife+this.bonuses.life,m.speed*boost*(1+(this.bonuses.transport||0)),barrel);
        if(o){barrel.fireClock+=interval;barrel.fired++;this.stats.fired++;this.heat(index,m.heat/(D.rules.emitterHeatNormalized?Math.max(1,c.barrels.length):1),o);}else{barrel.fireClock=0;this.stats.poolBlocked++;}
      }
    }
    telemetry(){
      const history=this.scoreHistory,first=history[0]||{time:0,score:0},span=this.elapsed-first.time,rate=span>0?Math.max(0,(this.score-first.score)/span):0;
      const projected=this.score+rate*Math.max(0,this.duration()-this.elapsed);let hottest=-1,heat=0,stored=0,saturated=0;
      this.cells.forEach((c,i)=>{if(!c)return;if(c.heat>heat){heat=c.heat;hottest=i;}if(c.id==='M13'&&!c.released)stored+=c.stored;for(const barrel of c.barrels)if(barrel.flights>=this.flightCapacity()&&barrel.fireClock<=STEP)saturated++;});
      return {rate,projected,ready:this.elapsed>=2,hottest,heat,stored,saturated,capacity:this.flightCapacity(),budgetLost:this.stats.budgetLost||0,transportLost:this.stats.transportLost||0};
    }
    inField(index){if(!this.field||this.energy<=0)return false;const x=index%this.size+.5,y=Math.floor(index/this.size)+.5;return Math.hypot(x-this.field.x,y-this.field.y)<=D.rules.fieldRadius;}
    heat(index,amount,orb=null,taxable=null){let tax=0;if(this.simulation.heat===false)amount=0;if(this.inField(index))amount*=D.rules.fieldHeatMultiplier;const c=this.cells[index];if(!c)return;c.heat=Math.min(D.rules.overheat,c.heat+amount);c.flash=.12;if(this.diagnostics){this.diagnostics[index].heat+=amount;this.diagnostics[index].peakHeat=Math.max(this.diagnostics[index].peakHeat,c.heat);}this.stats.triggered++;this.event('trigger',index);
      if(c.heat>=D.rules.overheat&&c.cooldown<=0){const fuse=this.neighbors(index).find(n=>n.cell.id==='M15'&&n.cell.cooldown<=0);if(fuse){if(D.rules.fuseLocal){tax=orb?(taxable??orb.value)*D.rules.fusePenalty:0;if(orb)orb.value*=1-D.rules.fusePenalty;this.stats.fuseTax=(this.stats.fuseTax||0)+tax;this.stats.protected=(this.stats.protected||0)+1;if(this.diagnostics){const metric=this.diagnostics[index];metric.fuseTax=(metric.fuseTax||0)+tax;metric.protected=(metric.protected||0)+1;}this.event('protected',index,tax,{local:true});}else{this.score-=Math.max(0,this.score-D.quota(this.round))*D.rules.fusePenalty;this.event('protected',index);}c.heat=D.rules.fuseReset;}else{c.cooldown=D.rules.cooldown;this.stats.overheated++;if(this.diagnostics)this.diagnostics[index].overheated++;this.event('overheat',index);}}return tax;
    }
    coolHover(index){if(this.state!=='running')return;const c=this.cells[index];if(!c||c.hoverClock>0||c.heat<1)return;c.heat=Math.max(0,c.heat-D.rules.hoverAmount);c.hoverClock=D.rules.hoverInterval;this.energy=Math.min(100,this.energy+D.rules.hoverEnergy);this.stats.cooled++;this.event('cool',index);}
    trigger(o,index){const c=this.cells[index];if(!c||c.cooldown>0)return true;const m=D.byId[c.id];const field=this.inField(index),cost=this.processingCost(m,o.depth);if(o.life<cost){this.stats.lost++;this.stats.budgetLost++;if(o.barrel)o.barrel.lost++;this.expireVisual(o,'budget',true);return false;}o.life-=cost;const metric=this.diagnostics?.[index];if(metric){metric.hits++;metric.input+=o.value;}let result=true,splitOutput=null,splitChildren=null,collected=false,absorbed=false;const inputValue=o.value;
      switch(m.kind){
        case 'multiply': {const neighbors=this.neighbors(index).filter(n=>n.cell.id==='M10'&&n.cell.cooldown<=0).length;let mult=m.mult+(D.rules.auraDiminish?Math.min(D.rules.auraCap,neighbors?D.rules.auraBonus+(neighbors-1)*D.rules.auraExtraBonus:0):neighbors*D.rules.auraBonus);if(m.id==='M05'&&c.heat>D.rules.hotThreshold)mult*=D.rules.hotMultiplier;o.value*=mult;break;}
        case 'add':o.value+=m.add*this.powerFactor();break;
        case 'accelerate':if(this.simulation.accelerationAdd!==false)o.value+=D.rules.accelerationAdd*this.powerFactor();o.speed=Math.min(D.rules.speedCap,o.speed*D.rules.accelerationFactor);break;
        case 'turn':o.dir=c.dir;break;
        case 'split':if(o.depth>=D.rules.splitDepth){this.stats.splitLimited++;break;}const left=this.spawn(o.x,o.y,(o.dir+1)%4,o.value*D.rules.splitValue,o.life*D.rules.splitLife,o.speed,o.barrel,o.flight,o),right=this.spawn(o.x,o.y,(o.dir+3)%4,o.value*D.rules.splitValue,o.life*D.rules.splitLife,o.speed,o.barrel,o.flight,o);splitChildren=[left,right];splitOutput=(left?.value||0)+(right?.value||0);result=false;break;
        case 'renew':if(!o.renewed){o.renewed=true;o.life=Math.min(32,o.life+D.rules.renewLife);o.value*=D.rules.renewRetention;}break;
        case 'critical':o.value*=c.heat>=D.rules.overheat*D.rules.criticalThreshold?D.rules.criticalMultiplier:D.rules.criticalBase;break;
        case 'blackhole':if(!c.released&&c.storedCount<D.rules.blackholeCapacity){c.stored+=o.value;c.storedCount++;if(D.rules.blackholeReliable&&o.processed){c.storedProcessed??=new Map();for(const [i,n]of o.processed)c.storedProcessed.set(i,Math.max(n,c.storedProcessed.get(i)||0));}if(metric)metric.stored+=o.value;absorbed=true;result=false;}break;
        case 'collector':if(D.rules.fuseLocal){collected=true;result=false;break;}this.score+=o.value;this.stats.collected++;if(o.barrel){o.barrel.collected++;o.barrel.score+=o.value;}this.stats.peak=Math.max(this.stats.peak,o.value);this.event('score',index,o.value);result=false;break;
        case 'relay':if(c.relayRole==='in'){const partner=this.relayPartner(index);if(partner<0||o.dir!==c.dir){this.stats.lost++;if(o.barrel)o.barrel.lost++;result=false;break;}o.x=partner%this.size;o.y=Math.floor(partner/this.size);o.dir=this.cells[partner].dir;o.value*=D.rules.relayRetention;this.event('teleport',partner);}break;
      }
      if(field&&['multiply','add','critical','accelerate'].includes(m.kind))o.value*=D.rules.fieldValue;
      if(D.rules.repeatProcessing&&o.processed&&['multiply','add','critical','accelerate'].includes(m.kind)){const count=o.processed.get(index)||0,factor=Math.pow(D.rules.repeatDecay,count),gain=Math.max(0,o.value-inputValue);if(count){const suppressed=gain*(1-factor);o.value-=suppressed;this.stats.repeatHits=(this.stats.repeatHits||0)+1;this.stats.repeatSuppressed=(this.stats.repeatSuppressed||0)+suppressed;if(metric){metric.repeats=(metric.repeats||0)+1;metric.suppressed=(metric.suppressed||0)+suppressed;}}o.processed.set(index,count+1);}
      o.value=Math.min(o.value,1e100);const heat=m.kind==='blackhole'&&D.rules.blackholeReliable&&!D.rules.blackholeFullHeat&&!absorbed?0:m.heat;
      if(D.rules.fuseLocal){const tax=this.heat(index,heat,o,splitOutput);if(tax&&absorbed){c.stored-=tax;if(metric)metric.stored-=tax;}if(tax&&splitChildren){for(const child of splitChildren)if(child)child.value*=1-D.rules.fusePenalty;splitOutput=splitChildren.reduce((n,child)=>n+(child?.value||0),0);}if(collected){this.score+=o.value;this.stats.collected++;if(o.barrel){o.barrel.collected++;o.barrel.score+=o.value;}this.stats.peak=Math.max(this.stats.peak,o.value);this.event('score',index,o.value);}}
      if(metric)metric.output+=m.kind==='blackhole'&&!result?0:splitOutput!==null?splitOutput:o.value;if(!D.rules.fuseLocal)this.heat(index,heat);return result&&o.life>=0;
    }
    scheduleBlackhole(c){if(!c.storedCount)return;c.pendingBurstValue=Math.min(1e100,(c.pendingBurstValue||0)+c.stored*D.rules.blackholeBurstMultiplier);c.pendingBurstCount=(c.pendingBurstCount||0)+1;c.pendingProcessed??=new Map();for(const [i,n]of c.storedProcessed||[])c.pendingProcessed.set(i,Math.max(n,c.pendingProcessed.get(i)||0));c.stored=0;c.storedCount=0;c.storedProcessed?.clear();}
    updateBlackhole(c,index,duration,dt=STEP){const cycle=this.simulation.continuous?Math.floor((this.elapsed+1e-8)/duration):0;if(cycle>c.blackholeCycle){if(!c.released)this.scheduleBlackhole(c);c.blackholeCycle=cycle;c.released=false;c.stored=0;c.storedCount=0;c.storedProcessed?.clear();}
      if(this.elapsed-cycle*duration>=duration-D.rules.blackholeLastSeconds-1e-8&&!c.released){this.scheduleBlackhole(c);c.released=true;}
      if(c.pendingBurstCount){const value=c.pendingBurstValue,burst=this.spawn(index%this.size,Math.floor(index/this.size),c.dir,value,D.rules.initialLife+this.bonuses.life,4,null,null,{processed:c.pendingProcessed,depth:-1,age:0,steps:0,renewed:false});if(burst){if(this.diagnostics)this.diagnostics[index].burst+=burst.value;this.event('burst',index,burst.value);c.pendingBurstValue=0;c.pendingBurstCount=0;c.pendingProcessed?.clear();}else this.stats.blackholeWait=(this.stats.blackholeWait||0)+dt;}
    }
    tick(dt=STEP){if(this.state!=='running')return;const duration=this.roundDuration??this.simulation.duration??D.rules.duration;if(!this.simulation.continuous)dt=Math.min(dt,duration-this.elapsed);this.elapsed+=dt;
      if(this.bonuses.autoHold&&!this.manualField){if(this.energy<=0)this.autoRest=true;if(this.autoRest&&this.energy>=50)this.autoRest=false;let max=-1,best=0;this.cells.forEach((c,i)=>{if(c&&c.heat>best){best=c.heat;max=i;}});if(max<0)max=this.cells.findIndex(c=>c&&D.byId[c.id].kind==='emitter');this.field=this.autoRest||max<0?null:{x:max%this.size+.5,y:Math.floor(max/this.size)+.5};}
      this.energy=Math.max(0,Math.min(100,this.energy+(this.field?-D.rules.energyDrain:D.rules.energyRecovery)*dt));
      this.cells.forEach((c,index)=>{if(!c)return;c.flash=Math.max(0,c.flash-dt);c.hoverClock=Math.max(0,c.hoverClock-dt);c.heat=Math.max(0,c.heat-(this.bonuses.cooling+this.upgrades.cooling*1.5)*dt);if(D.rules.blackholeReliable&&c.id==='M13')this.updateBlackhole(c,index,duration,dt);if(c.cooldown>0){if(this.diagnostics)this.diagnostics[index].downtime+=dt;c.cooldown=Math.max(0,c.cooldown-dt);if(c.cooldown===0)c.heat=Math.min(c.heat,D.rules.recoveryHeat);return;}
        const m=D.byId[c.id],boost=this.inField(index)?D.rules.fieldSpeed:1;
        if(m.kind==='emitter')this.fireIdleBarrels(c,index,boost,dt);
        if(m.kind==='cooler'){c.coolClock+=dt*boost;while(c.coolClock>=D.rules.coolerInterval){c.coolClock-=D.rules.coolerInterval;this.neighbors(index,true).forEach(n=>{const floor=D.rules.coolerSmart&&n.cell.cooldown<=0?(n.cell.id==='M05'?D.rules.hotThreshold+D.rules.coolerMargin:n.cell.id==='M12'?D.rules.overheat*D.rules.criticalThreshold+D.rules.coolerMargin:0):0;if(n.cell.heat>floor)n.cell.heat=Math.max(floor,n.cell.heat-D.rules.coolerAmount*(1+this.upgrades.cooling*.15));});}}
        if(m.kind==='blackhole'&&!D.rules.blackholeReliable){
          const cycle=this.simulation.continuous?Math.floor((this.elapsed+1e-8)/duration):0;
          if(cycle>c.blackholeCycle){c.blackholeCycle=cycle;c.stored=0;c.storedCount=0;c.released=false;}
          if(this.elapsed-cycle*duration>=duration-D.rules.blackholeLastSeconds&&!c.released){c.released=true;if(c.storedCount){const burst=this.spawn(index%this.size,Math.floor(index/this.size),c.dir,c.stored*D.rules.blackholeBurstMultiplier,D.rules.initialLife+this.bonuses.life);if(this.diagnostics&&burst)this.diagnostics[index].burst+=burst.value;this.event('burst',index,c.stored);}}
        }
      });
      if(this.bonuses.autocool){this.autoClock=(this.autoClock||0)+dt;if(this.autoClock>=.5){this.autoClock=0;let best=-1,temp=0;this.cells.forEach((c,i)=>{if(c&&c.heat>temp){best=i;temp=c.heat;}});if(best>=0)this.coolHover(best);}}
      for(let i=this.orbs.length-1;i>=0;i--){const o=this.orbs[i];o.age+=dt;if(o.age>D.rules.orbTTL+1e-8){this.stats.lost++;this.stats.transportLost++;this.stats.timeoutLost++;if(o.barrel)o.barrel.lost++;this.expireVisual(o,'timeout');this.retire(o);this.orbs[i]=this.orbs[this.orbs.length-1];this.orbs.pop();continue;}o.progress+=o.speed*dt*(1+Math.min(D.rules.collectionSpeedCap,this.simulation.collectionAcceleration===false?0:this.stats.collected*D.rules.collectionSpeedGain));let alive=true;while(o.progress>=1&&alive){o.progress--;const d=DIR[o.dir];o.x+=d[0];o.y+=d[1];o.steps++;if(o.x<0||o.x>=this.size||o.y<0||o.y>=this.size||o.steps>D.rules.maxTravelSteps){this.stats.lost++;this.stats.transportLost++;if(o.steps>D.rules.maxTravelSteps)this.stats.stepLost++;else this.stats.boundaryLost++;if(o.barrel)o.barrel.lost++;alive=false;break;}if(this.simulation.stepLife&&--o.life<0){this.stats.lost++;this.stats.budgetLost++;if(o.barrel)o.barrel.lost++;this.expireVisual(o,'life',true);alive=false;break;}alive=this.trigger(o,this.index(o.x,o.y));}if(!alive){this.retire(o);this.orbs[i]=this.orbs[this.orbs.length-1];this.orbs.pop();}}
      if(this.elapsed-(this.scoreHistory[this.scoreHistory.length-1]?.time||0)>=.2){this.scoreHistory.push({time:this.elapsed,score:this.score});while(this.scoreHistory.length>1&&this.scoreHistory[1].time<this.elapsed-2)this.scoreHistory.shift();}
      if(!this.simulation.continuous&&this.elapsed>=duration-1e-8){this.elapsed=duration;if(D.rules.blackholeReliable)this.stats.blackholeUnpaidValue=this.cells.reduce((n,c)=>n+(c?.pendingBurstValue||0),0);this.clearOrbs();this.totalScore+=this.score;this.state='result';this.passed=this.score+1e-6>=this.targetQuota;if(this.passed){this.cleared=this.round;this.stats.engineeringGranted=D.rules.roundScrap+(this.score>=this.targetQuota*D.rules.overflowScrapRatio?1:0);this.scrap+=this.stats.engineeringGranted;}this.event('end',-1,this.score);this.field=null;}
    }
    resolve(){if(this.simulation.continuous)throw Error('Continuous simulation needs bounded ticks');if(this.state==='planning'&&!this.start())return false;while(this.state==='running')this.tick();return this.score;}
    applyBonuses(bonuses){
      if(!['planning','ended'].includes(this.state))return false;
      const size=bonuses.grid;if(!Number.isInteger(size)||size<this.size||size>9)return false;
      if(size!==this.size){const oldSize=this.size,next=Array.from({length:size*size},()=>null);this.cells.forEach((cell,index)=>{if(cell){next[Math.floor(index/oldSize)*size+index%oldSize]=cell;cell.pair=null;}});this.cells=next;this.size=size;this.clearOrbs();this.free=this.pool.slice();this.events.length=0;this.field=null;this.hover=-1;}
      this.bonuses={...bonuses};return true;
    }
    nextRound(){if(this.state!=='result'||!this.passed||this.round>=12)return false;this.round++;this.state='planning';this.roundDuration=null;this.score=0;this.elapsed=0;this.energy=100;this.stats={};this.cells.forEach(c=>{if(c){c.heat=0;c.cooldown=0;c.flash=0;c.barrels=[];if(D.rules.blackholeReliable){c.stored=0;c.storedCount=0;c.storedProcessed?.clear();c.pendingProcessed?.clear();c.pendingBurstValue=0;c.pendingBurstCount=0;}}});this.clearOrbs();this.free=this.pool.slice();return true;}
    snapshot(){this.ensureRelays();return {size:this.size,roundDuration:this.roundDuration,scrap:this.scrap,upgrades:{...this.upgrades},grantedTalents:this.grantedTalents.slice(),bonuses:{...this.bonuses},cells:this.cells.map(c=>this.cellRecord(c)),round:this.round,totalScore:this.totalScore,cleared:this.cleared,seed:this.seed,state:this.state==='result'?'result':'planning',score:this.state==='result'?this.score:0,stats:this.state==='result'?this.stats:{},...(this.state==='result'?{targetQuota:this.targetQuota}: {})};}
    static restore(s,bonuses){
      const result=s&&s.state==='result';
      if(s?.scrap!==undefined&&(!Number.isInteger(s.scrap)||s.scrap<0||s.scrap>1e6))throw Error('工程点无效');
      if(s?.upgrades!==undefined&&(!s.upgrades||Array.isArray(s.upgrades)||typeof s.upgrades!=='object'||Object.keys(s.upgrades).some(id=>!D.engineering.some(u=>u.id===id))||D.engineering.some(u=>s.upgrades[u.id]!==undefined&&(!Number.isInteger(s.upgrades[u.id])||s.upgrades[u.id]<0||s.upgrades[u.id]>u.max))))throw Error('工程升级无效');
      if(!s||!Number.isInteger(s.size)||s.size<5||s.size>9||!Array.isArray(s.cells)||s.cells.length!==s.size*s.size||!Number.isInteger(s.round)||s.round<1||s.round>12||!Number.isFinite(s.totalScore)||s.totalScore<0||!Number.isInteger(s.cleared)||s.cleared<0||(result?s.cleared!==s.round:s.cleared>=s.round)||!['planning','result',undefined].includes(s.state)||(result&&(!Number.isFinite(s.score)||s.score<(s.targetQuota??D.quota(s.round))||s.round>=12)))throw Error('Invalid run');
      if(s.roundDuration!==undefined&&s.roundDuration!==null&&(!Number.isFinite(s.roundDuration)||s.roundDuration<=0||s.roundDuration>600))throw Error('Invalid historical duration');
      if(s.targetQuota!==undefined&&(!Number.isFinite(s.targetQuota)||s.targetQuota<=0))throw Error('Invalid quota');
      if(s.bonuses&&(typeof s.bonuses!=='object'||Object.values(s.bonuses).some(v=>!Number.isFinite(v)||v<0||v>1e12)))throw Error('Invalid bonuses');
      if(s.grantedTalents!==undefined&&(!Array.isArray(s.grantedTalents)||s.grantedTalents.some(id=>!['stock1','stock2'].includes(id))))throw Error('Invalid grants');
      const r=new Reactor({size:s.size,bonuses:s.bonuses||bonuses,seed:s.seed});r.scrap=s.scrap||0;r.upgrades={...r.upgrades,...s.upgrades};r.grantedTalents=s.grantedTalents?[...new Set(s.grantedTalents)]:[['stock1','stock'],['stock2','stock2']].filter(([,key])=>r.bonuses[key]).map(([id])=>id);s.cells.forEach((c,i)=>{if(c){if(!D.byId[c.id]||!Number.isInteger(c.dir)||c.dir<0||c.dir>3)throw Error('Invalid cell');r.place(i,c.id,c.dir);if(c.id==='M16'&&(c.relayId!==undefined||c.relayRole!==undefined)){if(!Number.isInteger(c.relayId)||c.relayId<=0||!['in','out'].includes(c.relayRole))throw Error('Invalid relay');r.cells[i].relayId=c.relayId;r.cells[i].relayRole=c.relayRole;}}});r.ensureRelays();const ids=new Set();for(const c of r.cells){if(c?.id!=='M16')continue;const key=c.relayId+':'+c.relayRole;if(ids.has(key))throw Error('Duplicate relay endpoint');ids.add(key);}r.primePlanning();r.round=s.round;r.totalScore=s.totalScore;r.cleared=s.cleared;if(result){r.state='result';r.score=s.score;r.roundDuration=s.roundDuration??15;r.elapsed=r.roundDuration;r.passed=true;r.targetQuota=s.targetQuota??D.quota(s.round);r.stats=s.stats||{};}return r;
    }
  }
  root.HyperCore={Reactor,DIR,CAP,STEP,orbPosition};if(typeof module!=='undefined')module.exports=root.HyperCore;
})(typeof window!=='undefined'?window:globalThis);
