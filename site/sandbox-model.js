(function(root){
'use strict';
const D=root.HyperData||(typeof require==='function'?require('./data.js'):null);
const {Reactor,DIR,STEP}=root.HyperCore||(typeof require==='function'?require('./core.js'):null);
const PROCESSORS=new Set(['multiply','add','accelerate','critical','blackhole','aura','cooler','fuse','renew']);
function validateLayout(layout){
 if(!layout||!Number.isInteger(layout.size)||layout.size<3||layout.size>20||!Array.isArray(layout.cells)||layout.cells.length!==layout.size**2)throw Error('棋盘大小必须为3～20，格数须匹配');
 const relays=new Map();
 const cells=layout.cells.map(c=>{if(c===null)return null;if(!c||!D.byId[c.id]||!Number.isInteger(c.dir)||c.dir<0||c.dir>3)throw Error('模块或方向无效');const out={id:c.id,dir:c.dir};if(c.id==='M16'){if(!Number.isInteger(c.relayId)||c.relayId<1||!['in','out'].includes(c.relayRole))throw Error('中继端点无效');out.relayId=c.relayId;out.relayRole=c.relayRole;const pair=relays.get(c.relayId)||[];pair.push(c.relayRole);relays.set(c.relayId,pair);}return out;});
 for(const roles of relays.values())if(roles.length!==2||!roles.includes('in')||!roles.includes('out'))throw Error('中继必须配齐入口和出口');
 return {size:layout.size,cells};
}
function create(layout,conditions={}){
 const clean=validateLayout(layout),r=new Reactor({size:clean.size,seed:conditions.seed??42,bonuses:{power:1,crit:conditions.crit??0,life:conditions.life??0},simulation:{continuous:conditions.continuous!==false,diagnostics:true,heat:conditions.heat!==false,collectionAcceleration:conditions.collectionAcceleration!==false,accelerationAdd:conditions.accelerationAdd!==false,stepLife:conditions.stepLife===undefined?!!D.rules.lifePerStep:!!conditions.stepLife,...(conditions.duration?{duration:conditions.duration}:{})}});
 clean.cells.forEach((c,i)=>{if(c){r.place(i,c.id,c.dir);if(c.id==='M16'){r.cells[i].relayId=c.relayId;r.cells[i].relayRole=c.relayRole;}}});r.ensureRelays();return r;
}
function snapshot(r){return {size:r.size,cells:r.cells.map(c=>r.cellRecord(c))};}
function bareRoute(layout){return {size:layout.size,cells:layout.cells.map(c=>c&&PROCESSORS.has(D.byId[c.id].kind)?null:c&&{...c})};}
function withoutModule(layout,id){return {size:layout.size,cells:layout.cells.map(c=>c?.id===id?null:c&&{...c})};}
function shortest(layout,conditions){
 // Each emitter is isolated on a 3x3 reference board: every barrel reaches a collector in one step.
 // This is an upper-reference arrangement, not a layout guaranteed to fit on the candidate board.
 return layout.cells.filter(c=>c&&D.byId[c.id].kind==='emitter').map(c=>{
  const cells=Array(9).fill(null);cells[4]={id:c.id,dir:0};for(const dir of D.emitterDirections(c.id,0,false)){const [dx,dy]=DIR[dir];cells[(1+dy)*3+1+dx]={id:'M14',dir:0};}return create({size:3,cells},conditions);
 });
}
function bundle(layout,conditions={}){return {actual:create(layout,conditions),route:create(bareRoute(layout),conditions),direct:shortest(layout,conditions)};}
function reactors(b){return [b.actual,b.route,...b.direct];}
function start(b){for(const r of reactors(b))if(!r.start())throw Error('需要至少一个发射器和收集器');}
function tick(b,dt=STEP,onActualEvent=null){for(const r of reactors(b)){r.tick(dt);if(r===b.actual&&onActualEvent)for(const event of r.events)onActualEvent(event);r.events.length=0;}}
function summary(r){
 let barrels=0,wait=0,peakFlights=0;const emitters=[];
 r.cells.forEach((c,index)=>{if(!c)return;for(let i=0;i<c.barrels.length;i++){const b=c.barrels[i];barrels++;wait+=b.wait;peakFlights=Math.max(peakFlights,b.peakFlights);emitters.push({index,barrel:i,dir:b.dir,fired:b.fired,collected:b.collected,score:b.score,lost:b.lost,wait:b.wait,peakFlights:b.peakFlights});}});
 return {elapsed:r.elapsed,score:r.score,average:r.elapsed?r.score/r.elapsed:0,recent:r.telemetry().rate,fired:r.stats.fired||0,collected:r.stats.collected||0,lost:r.stats.lost||0,budgetLost:r.stats.budgetLost||0,boundaryLost:r.stats.boundaryLost||0,timeoutLost:r.stats.timeoutLost||0,stepLost:r.stats.stepLost||0,overheated:r.stats.overheated||0,capacityWait:wait,capacityRatio:barrels&&r.elapsed?wait/(barrels*r.elapsed):0,peakFlights,poolBlocked:r.stats.poolBlocked||0,generated:r.generated,active:r.orbs.length,repeatHits:r.stats.repeatHits||0,repeatSuppressed:r.stats.repeatSuppressed||0,protected:r.stats.protected||0,fuseTax:r.stats.fuseTax||0,blackholeUnpaidValue:r.stats.blackholeUnpaidValue||0,blackholeWait:r.stats.blackholeWait||0,blackholePendingValue:r.cells.reduce((n,c)=>n+(c?.pendingBurstValue||0),0),emitters};
}
function report(b){const a=summary(b.actual),route=summary(b.route),direct=b.direct.map(summary),score=direct.reduce((n,r)=>n+r.score,0);return {actual:a,route,direct:{score,average:a.elapsed?score/a.elapsed:0},routeGain:route.score?a.score/route.score:null,directGain:score?a.score/score:null};}
function example(id='M06',emitter='M01',size=7){
 if(!D.byId[id]||!['M01','M02','M03'].includes(emitter)||size<5)throw Error('示例需要5格以上和合法模块');
 const cells=Array(size**2).fill(null),y=Math.floor(size/2),put=(x,y,id,dir=0,extra={})=>cells[y*size+x]={id,dir,...extra};
 put(0,y,emitter);put(4,y,'M14');if(emitter==='M03'){put(0,y-1,'M14');put(0,y+1,'M14');}
 if(id==='M07'){cells[y*size+4]=null;put(2,y,id);put(2,y-2,'M14');put(2,y+2,'M14');}
 else if(id==='M08'){cells[y*size+4]=null;put(2,y,id,1);put(2,y+2,'M14');}
 else if(id==='M16'){cells[y*size+4]=null;put(1,y,id,0,{relayId:1,relayRole:'in'});put(size-2,y,id,0,{relayId:1,relayRole:'out'});put(size-1,y,'M14');}
 else if(id==='M17'){cells[y*size+4]=null;const right=Math.min(6,size-1),end=Math.max(0,2*right+2-11);put(2,y,id);put(right,y,'M08',1);put(right,y+2,'M08',2);put(end,y+2,'M14');}
 else if(['M10','M11','M15'].includes(id)){put(1,y,'M05');put(1,y-1,id);}
 else if(!['M01','M02','M03','M14'].includes(id))put(1,y,id);
 return {size,cells};
}
function compare(layout,conditions={},seconds=30){
 if(!Number.isFinite(seconds)||seconds<1||seconds>300)throw Error('对照窗口必须为1～300秒');
 if(conditions.continuous===false&&seconds<D.rules.blackholeLastSeconds)throw Error('有限回合时长不能短于黑洞末段释放时间');
 const b=bundle(layout,{...conditions,...(conditions.continuous===false?{duration:seconds}:{})});start(b);
 let remaining=seconds;while(remaining>1e-8){const dt=Math.min(STEP,remaining);tick(b,dt);remaining-=dt;}
 const result=report(b);for(const r of reactors(b))r.clearOrbs();return result;
}
const api={validateLayout,create,snapshot,bareRoute,withoutModule,shortest,bundle,reactors,start,tick,summary,report,example,compare};root.HyperSandbox=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
