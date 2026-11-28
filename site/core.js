(function(root){
  'use strict';
  const D=root.HyperData||(typeof require==='function'?require('./data.js'):null);
  const DIR=[[1,0],[0,1],[-1,0],[0,-1]], CAP=4096, STEP=.02;
  // 【修改 2026-11-28 R05】仅绘制位置加入炮管横向错位，逻辑格坐标保持不变。
  // 使用调用方复用的 out，避免逐球逐帧创建临时对象。
  function orbPosition(o,out){const d=DIR[o.dir],p=Math.max(0,o.progress),offset=o.barrel?.lateralOffset||0;out.x=o.x+.5+d[0]*p-d[1]*offset;out.y=o.y+.5+d[1]*p+d[0]*offset;return out;}
  class Reactor {
    constructor({size=5,bonuses={},seed=Date.now()}={}){
      this.size=size; this.bonuses={power:1,crit:0,life:0,cooling:1.5,...bonuses};this.seed=(seed>>>0)||1;
      this.cells=Array.from({length:size*size},()=>null);this.pool=Array.from({length:CAP},()=>({}));this.free=this.pool.slice();this.orbs=[];this.events=[];
      this.grantedTalents=[];this.round=1;this.state='planning';this.score=0;this.totalScore=0;this.cleared=0;this.elapsed=0;this.energy=100;this.field=null;this.hover=-1;this.generated=0;this.stats={};
    }
    random(){let x=this.seed; x^=x<<13;x^=x>>>17;x^=x<<5;this.seed=x>>>0;return this.seed/4294967296;}
    cell(x,y){return x<0||y<0||x>=this.size||y>=this.size?null:this.cells[y*this.size+x];}
    index(x,y){return y*this.size+x;}
    place(index,id,dir=0){if(this.state!=='planning'||index<0||index>=this.cells.length||!D.byId[id])return false;const old=this.cells[index];this.cells[index]={id,dir:((dir%4)+4)%4,heat:0,cooldown:0,barrels:[],coolClock:0,hoverClock:0,flash:0,stored:0,storedCount:0,released:false,pair:null};return old||true;}
    // 【修改 2026-11-28 R09】只做构筑路径推断，不触发模块、生成球体或修改旧模块。
    planningRoute(index,dir,target){
      const queue=[{index,dir,steps:0,boosts:0}],seen=new Set(),incoming=new Set(),collectors=new Map();
      const relays=[];this.cells.forEach((c,i)=>{if(c&&c.id==='M16'&&i!==target)relays.push(i);});
      const pairs=new Map();for(let i=0;i+1<relays.length;i+=2){pairs.set(relays[i],relays[i+1]);pairs.set(relays[i+1],relays[i]);}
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
          if(m.kind==='relay'&&pairs.has(next))position=pairs.get(next);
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
      if(hasIncoming&&['split','accelerate','relay'].includes(m.kind))return incoming;
      let best=0,bestScore=-Infinity;const x=index%this.size,y=Math.floor(index/this.size);
      for(let dir=0;dir<4;dir++){
        const d=DIR[dir],nx=x+d[0],ny=y+d[1];if(nx<0||ny<0||nx>=this.size||ny>=this.size)continue;
        if(hasIncoming&&m.kind!=='emitter'&&arrivals[(dir+2)%4])continue; // 不把球反送回已知入口。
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
    remove(index){if(this.state!=='planning')return null;const c=this.cells[index];this.cells[index]=null;return c;}
    rotate(index){if(this.state!=='planning'||!this.cells[index])return false;this.cells[index].dir=(this.cells[index].dir+1)%4;return true;}
    neighbors(index,diagonal=false){const x=index%this.size,y=Math.floor(index/this.size),list=[];for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy||!diagonal&&Math.abs(dx)+Math.abs(dy)!==1)continue;const c=this.cell(x+dx,y+dy);if(c)list.push({cell:c,index:this.index(x+dx,y+dy)});}return list;}
    start(){if(this.state!=='planning')return false;const ids=this.cells.filter(Boolean).map(c=>D.byId[c.id].kind);if(!ids.includes('emitter')||!ids.includes('collector'))return false;this.score=0;this.elapsed=0;this.energy=100;this.generated=0;this.autoClock=0;this.autoRest=false;this.manualField=false;this.events=[];this.clearOrbs();this.free=this.pool.slice();this.stats={fired:0,collected:0,triggered:0,overheated:0,peak:0,cooled:0};this.state='running';this.field=null;this.hover=-1;const relays=[];
      this.cells.forEach((c,i)=>{if(!c)return;c.heat=0;c.cooldown=0;c.barrels=D.emitterLayout(c.id,c.dir,this.bonuses.echo).map(barrel=>({...barrel,active:0}));c.coolClock=0;c.hoverClock=0;c.flash=0;c.stored=0;c.storedCount=0;c.released=false;c.pair=null;if(c.id==='M16')relays.push(i);});for(let i=0;i+1<relays.length;i+=2){this.cells[relays[i]].pair=relays[i+1];this.cells[relays[i+1]].pair=relays[i];}return true;
    }
    event(type,index,value=0){if(this.events.length<160)this.events.push({type,index,value});}
    // 【修改 2026-11-28 R03】炮管归属随分光后代传递；池对象每次重新赋值。
    spawn(x,y,dir,value,life=8+this.bonuses.life,speed=4,barrel=null){
      life=Math.min(32,Math.floor(life));
      if(this.generated>=CAP||!this.free.length||life<=0||!Number.isFinite(life)||!Number.isFinite(value)||!Number.isFinite(speed)||speed<=0)return null;
      const o=this.free.pop();Object.assign(o,{x,y,dir,progress:0,value:Math.min(value,1e100),life,speed:Math.min(12,speed),barrel});
      if(barrel)barrel.active++;this.orbs.push(o);this.generated++;return o;
    }
    retire(o){if(o.barrel){o.barrel.active--;o.barrel=null;}this.free.push(o);}
    clearOrbs(){for(const o of this.orbs)this.retire(o);this.orbs.length=0;}
    fireIdleBarrels(c,index,boost){
      const m=D.byId[c.id];
      for(const barrel of c.barrels){
        if(c.cooldown>0)break;if(barrel.active>0)continue;
        const value=m.value*this.bonuses.power*(this.random()<this.bonuses.crit?3:1);
        const o=this.spawn(index%this.size,Math.floor(index/this.size),barrel.dir,value,8+this.bonuses.life,m.speed*boost,barrel);
        if(o){this.stats.fired++;this.heat(index,m.heat);}
      }
    }
    inField(index){if(!this.field||this.energy<=0)return false;const x=index%this.size+.5,y=Math.floor(index/this.size)+.5;return Math.hypot(x-this.field.x,y-this.field.y)<=1.5;}
    heat(index,amount){const c=this.cells[index];if(!c)return;c.heat=Math.min(100,c.heat+amount);c.flash=.12;this.stats.triggered++;this.event('trigger',index);
      if(c.heat>=100&&c.cooldown<=0){const fuse=this.neighbors(index).find(n=>n.cell.id==='M15'&&n.cell.cooldown<=0);if(fuse){this.score-=Math.max(0,this.score-D.quota(this.round))*.05;c.heat=70;this.event('protected',index);}else{c.cooldown=2.5;this.stats.overheated++;this.event('overheat',index);}}
    }
    coolHover(index){if(this.state!=='running')return;const c=this.cells[index];if(!c||c.hoverClock>0||c.heat<1)return;c.heat=Math.max(0,c.heat-15);c.hoverClock=.35;this.energy=Math.min(100,this.energy+3);this.stats.cooled++;this.event('cool',index);}
    trigger(o,index){const c=this.cells[index];if(!c||c.cooldown>0)return true;const m=D.byId[c.id];const field=this.inField(index);let result=true;
      switch(m.kind){
        case 'multiply': {let mult=m.mult+this.neighbors(index).filter(n=>n.cell.id==='M10'&&n.cell.cooldown<=0).length*.4;if(m.id==='M05'&&c.heat>60)mult*=1.3;o.value*=mult;if(m.id==='M04')o.life--;break;}
        case 'add':o.value+=m.add*this.bonuses.power;break;
        case 'accelerate':o.value+=40*this.bonuses.power;o.speed=Math.min(12,o.speed*1.5);break;
        case 'turn':o.dir=c.dir;break;
        case 'split':this.spawn(o.x,o.y,(o.dir+1)%4,o.value*.7,o.life*.6,o.speed,o.barrel);this.spawn(o.x,o.y,(o.dir+3)%4,o.value*.7,o.life*.6,o.speed,o.barrel);result=false;break;
        case 'critical':if(o.value>this.score*.1)o.value*=2.5;break;
        case 'blackhole':if(!c.released&&c.storedCount<10){c.stored+=o.value;c.storedCount++;result=false;}break;
        case 'collector':this.score+=o.value;this.stats.collected++;this.stats.peak=Math.max(this.stats.peak,o.value);this.event('score',index,o.value);result=false;break;
        case 'relay':if(c.pair!==null){o.x=c.pair%this.size;o.y=Math.floor(c.pair/this.size);o.value*=.9;this.event('teleport',c.pair);}break;
      }
      if(field&&['multiply','add','critical','accelerate'].includes(m.kind))o.value*=1.1;
      o.value=Math.min(o.value,1e100);this.heat(index,m.heat);return result&&o.life>0;
    }
    tick(dt=STEP){if(this.state!=='running')return;dt=Math.min(dt,15-this.elapsed);this.elapsed+=dt;
      if(this.bonuses.autoHold&&!this.manualField){if(this.energy<=0)this.autoRest=true;if(this.autoRest&&this.energy>=50)this.autoRest=false;let max=-1,best=0;this.cells.forEach((c,i)=>{if(c&&c.heat>best){best=c.heat;max=i;}});if(max<0)max=this.cells.findIndex(c=>c&&D.byId[c.id].kind==='emitter');this.field=this.autoRest||max<0?null:{x:max%this.size+.5,y:Math.floor(max/this.size)+.5};}
      this.energy=Math.max(0,Math.min(100,this.energy+(this.field?-12:6)*dt));
      this.cells.forEach((c,index)=>{if(!c)return;c.flash=Math.max(0,c.flash-dt);c.hoverClock=Math.max(0,c.hoverClock-dt);c.heat=Math.max(0,c.heat-this.bonuses.cooling*dt);if(c.cooldown>0){c.cooldown=Math.max(0,c.cooldown-dt);if(c.cooldown===0)c.heat=Math.min(c.heat,55);return;}
        const m=D.byId[c.id],boost=this.inField(index)?1.65:1;
        if(m.kind==='emitter')this.fireIdleBarrels(c,index,boost);
        if(m.kind==='cooler'){c.coolClock+=dt*boost;while(c.coolClock>=.5){c.coolClock-=.5;this.neighbors(index,true).forEach(n=>n.cell.heat=Math.max(0,n.cell.heat-4));}}
        if(m.kind==='blackhole'&&this.elapsed>=12&&!c.released){c.released=true;if(c.storedCount){this.spawn(index%this.size,Math.floor(index/this.size),c.dir,c.stored,8+this.bonuses.life);this.event('burst',index,c.stored);}}
      });
      if(this.bonuses.autocool){this.autoClock=(this.autoClock||0)+dt;if(this.autoClock>=.5){this.autoClock=0;let best=-1,temp=0;this.cells.forEach((c,i)=>{if(c&&c.heat>temp){best=i;temp=c.heat;}});if(best>=0)this.coolHover(best);}}
      for(let i=this.orbs.length-1;i>=0;i--){const o=this.orbs[i];o.progress+=o.speed*dt*(1+Math.min(.45,this.stats.collected*.005));let alive=true;while(o.progress>=1&&alive){o.progress--;const d=DIR[o.dir];o.x+=d[0];o.y+=d[1];o.life--;if(o.x<0||o.x>=this.size||o.y<0||o.y>=this.size||o.life<0){alive=false;break;}alive=this.trigger(o,this.index(o.x,o.y));}if(!alive){this.retire(o);this.orbs[i]=this.orbs[this.orbs.length-1];this.orbs.pop();}}
      if(this.elapsed>=15-1e-8){this.elapsed=15;this.clearOrbs();this.totalScore+=this.score;this.state='result';this.passed=this.score+1e-6>=D.quota(this.round);if(this.passed)this.cleared=this.round;this.event('end',-1,this.score);this.field=null;}
    }
    resolve(){if(this.state==='planning'&&!this.start())return false;while(this.state==='running')this.tick();return this.score;}
    applyBonuses(bonuses){
      if(!['planning','ended'].includes(this.state))return false;
      const size=bonuses.grid;if(!Number.isInteger(size)||size<this.size||size>9)return false;
      if(size!==this.size){const oldSize=this.size,next=Array.from({length:size*size},()=>null);this.cells.forEach((cell,index)=>{if(cell){next[Math.floor(index/oldSize)*size+index%oldSize]=cell;cell.pair=null;}});this.cells=next;this.size=size;this.clearOrbs();this.free=this.pool.slice();this.events.length=0;this.field=null;this.hover=-1;}
      this.bonuses={...bonuses};return true;
    }
    nextRound(){if(this.state!=='result'||!this.passed||this.round>=12)return false;this.round++;this.state='planning';this.score=0;this.elapsed=0;this.energy=100;this.stats={};this.cells.forEach(c=>{if(c){c.heat=0;c.cooldown=0;c.flash=0;c.barrels=[];}});this.clearOrbs();this.free=this.pool.slice();return true;}
    snapshot(){return {size:this.size,grantedTalents:this.grantedTalents.slice(),bonuses:{...this.bonuses},cells:this.cells.map(c=>c?{id:c.id,dir:c.dir}:null),round:this.round,totalScore:this.totalScore,cleared:this.cleared,seed:this.seed,state:this.state==='result'?'result':'planning',score:this.state==='result'?this.score:0,stats:this.state==='result'?this.stats:{}};}
    static restore(s,bonuses){
      const result=s&&s.state==='result';
      if(!s||!Number.isInteger(s.size)||s.size<5||s.size>9||!Array.isArray(s.cells)||s.cells.length!==s.size*s.size||!Number.isInteger(s.round)||s.round<1||s.round>12||!Number.isFinite(s.totalScore)||s.totalScore<0||!Number.isInteger(s.cleared)||s.cleared<0||(result?s.cleared!==s.round:s.cleared>=s.round)||!['planning','result',undefined].includes(s.state)||(result&&(!Number.isFinite(s.score)||s.score<D.quota(s.round)||s.round>=12)))throw Error('Invalid run');
      if(s.bonuses&&(typeof s.bonuses!=='object'||Object.values(s.bonuses).some(v=>!Number.isFinite(v)||v<0||v>1e12)))throw Error('Invalid bonuses');
      if(s.grantedTalents!==undefined&&(!Array.isArray(s.grantedTalents)||s.grantedTalents.some(id=>!['stock1','stock2'].includes(id))))throw Error('Invalid grants');
      const r=new Reactor({size:s.size,bonuses:s.bonuses||bonuses,seed:s.seed});r.grantedTalents=s.grantedTalents?[...new Set(s.grantedTalents)]:[['stock1','stock'],['stock2','stock2']].filter(([,key])=>r.bonuses[key]).map(([id])=>id);s.cells.forEach((c,i)=>{if(c){if(!D.byId[c.id]||!Number.isInteger(c.dir)||c.dir<0||c.dir>3)throw Error('Invalid cell');r.place(i,c.id,c.dir);}});r.round=s.round;r.totalScore=s.totalScore;r.cleared=s.cleared;if(result){r.state='result';r.score=s.score;r.elapsed=15;r.passed=true;r.stats=s.stats||{};}return r;
    }
  }
  root.HyperCore={Reactor,DIR,CAP,STEP,orbPosition};if(typeof module!=='undefined')module.exports=root.HyperCore;
})(typeof window!=='undefined'?window:globalThis);
