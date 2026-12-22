(function(root){'use strict';
// HYPER-CORE critical reactor core (R29 baseline, promoted to main entry in R30, geometric SVG icons added in R31).
const STEP=.05,MAX_PARTICLES=256,MAX_DEPTH=2,MAX_AGE=10,MAX_ENERGY=1e12,DIR=[[1,0],[0,1],[-1,0],[0,-1]];
const modules=[
{id:'source',name:'发射核心',cost:20,role:'供能',heat:2,directional:true,color:'#67d9ee',desc:'每0.55秒发射12能量；控棒改变当前供能与产热。'},
{id:'add',name:'质能加算',cost:10,role:'加工',heat:1.6,color:'#bded82',desc:'经过+16；可有限升级自身增益，增加热负荷。'},
{id:'resonator',name:'量子共振',cost:15,role:'加工',heat:3,color:'#8bf5a8',desc:'经过×1.65；集中高值脉冲产生更高热。'},
{id:'split',name:'有限裂变',cost:18,role:'运输',heat:3.5,requires:'fission',color:'#c4a8ff',desc:'向两侧各分裂70%值；最多2代/每次2粒，总粒子≤256。'},
{id:'merge',name:'汇流转向',cost:8,role:'运输',heat:1,directional:true,color:'#b7a0ff',desc:'任意入射向箭头输出，经过×1.08；多路径汇入同一收集链。免费线缆只转向。'},
{id:'storage',name:'蓄能腔',cost:18,role:'加工',heat:2.5,requires:'storage',directional:true,color:'#ffc17a',desc:'吞入最多8粒，每3秒把实际存量×1.7释放；SCRAM不假发未释放存量。'},
{id:'cooler',name:'区域冷却',cost:12,role:'稳定',heat:0,color:'#6be2ff',desc:'给自身与四邻额外降温4/秒；冷却过度会压低热机收益。'},
{id:'regulator',name:'中子调节',cost:10,role:'稳定',heat:0,color:'#7be3c8',desc:'四邻加工热×0.65，发射频率×0.8；用供能换稳定。'},
{id:'collector',name:'能量收集',cost:10,role:'回收',heat:0,color:'#ffe27a',desc:'只有抵达收集器才计入待兑现；长路不扣统一寿命。'},
{id:'heatEngine',name:'高温热机',cost:18,role:'加工',heat:3,requires:'heat',color:'#ff8f5c',desc:'自身≥55热时×2，否则×1.1；过热仍熔毁。'}];
const nodes=[
{id:'fission',name:'有限裂变',cost:2,requires:[],desc:'解锁双路裂变模块（第一次机制质变）。'},
{id:'storage',name:'周期蓄能',cost:2,requires:[],desc:'解锁蓄能释放模块（第二次机制质变）。'},
{id:'grid',name:'空间扩建',cost:2,requires:[],desc:'5×5扩至6×6，保留原机器坐标。'},
{id:'cooling',name:'热交换器',cost:2,requires:[],desc:'冷却器四邻额外降温+2/秒。'},
{id:'heat',name:'高温专精',cost:2,requires:['cooling'],desc:'解锁高温热机，保留过热代价。'},
{id:'source',name:'精密脉冲',cost:1,requires:[],desc:'核心基础值+4（有限强化）。'},
{id:'gain',name:'精密加工',cost:1,requires:['source'],desc:'加算自身增益+4，不是全局倍增。'},
{id:'chamber',name:'大容量腔',cost:1,requires:['storage'],desc:'蓄能容量8→12，释放间隔3→2.7秒。'},
{id:'tempo',name:'并行调度',cost:2,requires:['fission'],desc:'发射间隔0.55→0.45秒，更高吞吐与热。'},
{id:'coolant',name:'冷媒循环',cost:1,requires:[],desc:'主动区域冷媒CD8→6秒。'},
{id:'assist',name:'预设卸载',cost:2,requires:['coolant'],desc:'解锁按温度自动SCRAM；能量扣5%，不发高档研究。'}];
const contracts=[{id:0,name:'基础点火',target:420,minTime:6,research:3,desc:'实际回收420并运行≥6秒；任意结构。'},
{id:1,name:'吞吐与散热',target:2100,minTime:12,research:5,desc:'实际回收2100并运行≥12秒；风险由同一热模型产生。'},
{id:2,name:'综合临界',target:6200,minTime:20,research:7,desc:'实际回收6200并运行≥20秒；并行或蓄能都可过，不锁唯一解。'}];
const wire={id:'wire',name:'免费转向线缆',cost:0,role:'工具',heat:0,directional:true,color:'#9bbad0',desc:'免费定向布线：任意入射按箭头输出，不占模块制造资金。'};const byId={...Object.fromEntries(modules.map(m=>[m.id,m])),wire};
const ICON_SHAPES={
wire:'<path d="M13 7v26M13 20h21m-6-5 6 5-6 5"/><circle cx="13" cy="20" r="2.2"/>',
source:'<rect x="6" y="11" width="14" height="18" rx="2"/><circle cx="13" cy="20" r="2.8"/><path d="M20 20h14m-5-4 5 4-5 4"/>',
add:'<rect x="8" y="8" width="24" height="24" rx="5"/><path d="M20 13v14M13 20h14"/>',
resonator:'<path d="m20 4 15 16-15 16L5 20zM20 4v32M5 20h30M13 13l14 14M27 13 13 27"/>',
split:'<circle cx="20" cy="20" r="3.5"/><path d="M6 20h10.5M23.5 20H34M20 16.5V6m-4 4 4-4 4 4M20 23.5V34m-4-4 4 4 4-4"/>',
merge:'<path d="M8 9l10 11L8 31M14 20h20m-6-5 6 5-6 5M21 15l4 5-4 5"/>',
storage:'<circle cx="16" cy="20" r="9"/><circle cx="16" cy="20" r="3.4"/><path d="M16 7v4m0 18v4M25 20h10m-4-4 4 4-4 4"/>',
cooler:'<path d="M20 4v32M6 12l28 16M6 28l28-16M16 7l4 4 4-4M16 33l4-4 4 4M7 17l5-2-1-5M29 30l-1-5 5-2M7 23l5 2-1 5M29 10l-1 5 5 2"/>',
regulator:'<path d="m20 5 12 5v9c0 8-12 15-12 15S8 27 8 19v-9z"/><path d="M15 14v12M20 12v16M25 14v12"/>',
collector:'<path d="m20 5 13 7v16l-13 7-13-7V12z"/><circle cx="20" cy="20" r="7"/><circle cx="20" cy="20" r="2.2"/>',
heatEngine:'<circle cx="20" cy="20" r="14" stroke-dasharray="5 3"/><path d="m22 6-11 16h8l-2 12 12-17h-8z"/>'};
function icon(id,dir=0){const m=byId[id],shape=ICON_SHAPES[id];if(!m||!shape)return '';const deg=m.directional&&Number.isInteger(dir)?((dir%4)+4)%4*90:0;const inner=deg?`<g transform="rotate(${deg} 20 20)">${shape}</g>`:shape;return `<svg class="mod-svg" data-icon="${id}" data-dir="${m.directional?deg/90:0}" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;}
function fresh(){return {version:1,energy:120,research:0,nodes:[],completed:[],high:[],size:5,cells:Array(25).fill(null),runs:0,history:[],settings:{lowMotion:false,sound:false,volume:.2,assistTemp:0}};}
function clone(v){return JSON.parse(JSON.stringify(v));}
function plain(value){if(!value||typeof value!=='object'||Array.isArray(value))return false;const proto=Object.getPrototypeOf(value);return proto===null||proto===Object.prototype||Object.getPrototypeOf(proto)===null&&proto.constructor?.name==='Object';}
function valid(save){if(!save||save.version!==1||!Number.isFinite(save.energy)||save.energy<0||save.energy>MAX_ENERGY||!Number.isInteger(save.research)||save.research<0||![5,6].includes(save.size)||!Array.isArray(save.cells)||save.cells.length!==save.size**2||!Array.isArray(save.nodes)||new Set(save.nodes).size!==save.nodes.length||save.nodes.some(id=>!nodes.some(n=>n.id===id)))throw Error('独立小样存档格式无效');
for(const n of nodes)if(save.nodes.includes(n.id)&&!n.requires.every(id=>save.nodes.includes(id)))throw Error('研究前置无效');if((save.size===6)!==save.nodes.includes('grid'))throw Error('扩建记录无效');
for(const c of save.cells)if(c&&(!byId[c.id]||!Number.isInteger(c.dir)||c.dir<0||c.dir>3||![0,1,2].includes(c.level)||c.level>0&&!['source','add','resonator'].includes(c.id)||c.paid!==byId[c.id].cost+[0,12,30][c.level]||byId[c.id].requires&&!save.nodes.includes(byId[c.id].requires)))throw Error('模块/投资记录无效');
for(const key of ['completed','high'])if(!Array.isArray(save[key])||new Set(save[key]).size!==save[key].length||save[key].some(id=>!Number.isInteger(id)||id<0||id>2))throw Error('契约记录无效');if(save.completed.includes(1)&&!save.completed.includes(0)||save.completed.includes(2)&&!save.completed.includes(1)||save.high.some(id=>!save.completed.includes(id)))throw Error('契约前置无效');
if(save.runs!==undefined&&(!Number.isInteger(save.runs)||save.runs<0))throw Error('次数记录无效');if(save.settings!==undefined&&!plain(save.settings))throw Error('设置必须为纯对象');const settings={...fresh().settings,...save.settings};if(typeof settings.lowMotion!=='boolean'||typeof settings.sound!=='boolean'||!Number.isFinite(settings.volume)||settings.volume<0||settings.volume>.5||![0,75,85].includes(settings.assistTemp)||settings.assistTemp&&!save.nodes.includes('assist'))throw Error('设置记录无效');
return {...fresh(),...clone(save),settings:{...fresh().settings,...save.settings},history:Array.isArray(save.history)?save.history.slice(-30):[]};}
class Reactor{
constructor(save=fresh()){this.meta=valid(save);this.state='build';this.paused=false;this.contract=0;this.lastReceipt=null;this.rod=1;this.events=[];this.resetTransient();}
resetTransient(){this.elapsed=0;this.score=0;this.peak=0;this.generated=0;this.particles=[];this.coolantCD=0;this.released=0;this.collected=0;this.rejected=0;this.hotIndex=-1;this.heat=Array(this.meta.size**2).fill(0);this.clocks=Array(this.meta.size**2).fill(0);this.stored=Array(this.meta.size**2).fill(0);this.storedCount=Array(this.meta.size**2).fill(0);this.storedDepth=Array(this.meta.size**2).fill(0);this.storedBorn=Array(this.meta.size**2).fill(null);this.storedLineage=Array.from({length:this.meta.size**2},()=>new Set());this.serial=0;}
owned(id){return this.meta.nodes.includes(id);}
canEdit(){return this.state==='build';}
place(index,id,dir=0){if(!this.canEdit()||!Number.isInteger(index)||index<0||index>=this.meta.cells.length||!byId[id]||!Number.isInteger(dir)||dir<0||dir>3)return false;const m=byId[id];if(m.requires&&!this.owned(m.requires))return false;const old=this.meta.cells[index],available=this.meta.energy+(old?.paid||0);if(available<m.cost)return false;this.meta.energy=available-m.cost;this.meta.cells[index]={id,dir,level:0,paid:m.cost};return true;}
remove(index){if(!this.canEdit()||!Number.isInteger(index)||!this.meta.cells[index])return false;this.meta.energy+=this.meta.cells[index].paid;this.meta.cells[index]=null;return true;}
rotate(index){if(!this.canEdit()||!Number.isInteger(index)||!this.meta.cells[index])return false;this.meta.cells[index].dir=(this.meta.cells[index].dir+1)%4;return true;}
move(from,to){if(!this.canEdit()||!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=this.meta.cells.length||to>=this.meta.cells.length||!this.meta.cells[from])return false;[this.meta.cells[from],this.meta.cells[to]]=[this.meta.cells[to],this.meta.cells[from]];return true;}
upgrade(index){const c=this.meta.cells[index];if(!this.canEdit()||!c||!['add','resonator','source'].includes(c.id)||c.level>=2)return false;const cost=c.level?18:12;if(this.meta.energy<cost)return false;this.meta.energy-=cost;c.paid+=cost;c.level++;return true;}
research(id){const n=nodes.find(n=>n.id===id);if(!this.canEdit()||!n||this.owned(id)||this.meta.research<n.cost||!n.requires.every(x=>this.owned(x)))return false;this.meta.research-=n.cost;this.meta.nodes.push(id);if(id==='grid'){const old=this.meta.size,cells=Array(36).fill(null);this.meta.cells.forEach((c,i)=>{cells[Math.floor(i/old)*6+i%old]=c;});this.meta.size=6;this.meta.cells=cells;this.resetTransient();}return true;}
start(mode='ignition',contract=0){if(!this.canEdit()||!['test','ignition'].includes(mode)||!contracts[contract]||contract>0&&!this.meta.completed.includes(contract-1)||!this.meta.cells.some(c=>c?.id==='source')||!this.meta.cells.some(c=>c?.id==='collector'))return false;this.resetTransient();this.receipt=null;this.state=mode;this.contract=contract;this.rod=1;this.paused=false;this.events=[{type:'start',mode}];return true;}
pause(){if(!['test','ignition'].includes(this.state))return false;this.paused=!this.paused;return true;}
setRod(level){if(this.paused||!['test','ignition'].includes(this.state)||![0,1,2].includes(level))return false;this.rod=level;return true;}
neighbors(index){const n=this.meta.size,x=index%n,y=Math.floor(index/n),list=[];for(const [dx,dy]of DIR){const a=x+dx,b=y+dy;if(a>=0&&b>=0&&a<n&&b<n)list.push(b*n+a);}return list;}
coolant(index){if(this.state!=='ignition'||this.paused||this.coolantCD>1e-8||!Number.isInteger(index)||index<0||index>=this.meta.cells.length)return false;for(const i of [index,...this.neighbors(index)])this.heat[i]=Math.max(0,this.heat[i]-22);this.coolantCD=this.owned('coolant')?6:8;this.events.push({type:'coolant',index});return true;}
ramp(){return this.state==='test'?1:1+Math.min(60,this.elapsed)*.045;}
power(){return this.ramp()*[.65,1,1.35][this.rod];}
heatScale(){return (this.state==='test'?1:(1+this.elapsed*.075))*[.55,1,1.65][this.rod];}
addHeat(index,amount){const regulated=this.neighbors(index).some(i=>this.meta.cells[i]?.id==='regulator');this.heat[index]+=amount*this.heatScale()*(regulated?.65:1);}
spawn(index,dir,value,depth=0,age=0,lineage=[]){if(!Number.isInteger(index)||index<0||index>=this.meta.cells.length||!Number.isInteger(dir)||dir<0||dir>3||!Number.isFinite(value)||value<0||!Number.isInteger(depth)||depth<0){this.rejected++;return false;}if(!Number.isFinite(age)||age<0||age>MAX_AGE||this.particles.length>=MAX_PARTICLES||depth>MAX_DEPTH){this.rejected++;return false;}this.particles.push({index,dir,value:Math.min(1e9,value),depth,age,storages:new Set(lineage),progress:0,id:++this.serial});this.generated++;return true;}
diffuse(dt){const before=this.heat.slice(),delta=Array(before.length).fill(0);for(let i=0;i<before.length;i++)for(const j of this.neighbors(i))if(j>i){const transfer=(before[i]-before[j])*.28*dt;delta[i]-=transfer;delta[j]+=transfer;}for(let i=0;i<before.length;i++){const cool=this.meta.cells[i]?.id==='cooler'||this.neighbors(i).some(j=>this.meta.cells[j]?.id==='cooler');const rate=1.4+(cool?(this.owned('cooling')?6:4):0);this.heat[i]=Math.max(0,before[i]+delta[i]-rate*dt);} }
step(dt=STEP){if(this.paused||!['test','ignition'].includes(this.state)||dt!==STEP)return;this.elapsed+=dt;this.coolantCD=Math.max(0,this.coolantCD-dt);const cells=this.meta.cells,power=this.power();
for(let i=0;i<cells.length;i++){const c=cells[i];if(!c)continue;this.clocks[i]+=dt;if(c.id==='source'){const regulation=this.neighbors(i).some(j=>cells[j]?.id==='regulator')?1.25:1,interval=(this.owned('tempo')?.45:.55)*regulation;if(this.clocks[i]+1e-8>=interval){this.clocks[i]-=interval;this.spawn(i,c.dir,(12+(this.owned('source')?4:0)+c.level*3)*power);this.addHeat(i,2+c.level*.5);}}
if(c.id==='storage'){const period=this.owned('chamber')?2.7:3;if(this.clocks[i]+1e-8>=period){this.clocks[i]-=period;if(this.storedCount[i]){const value=this.stored[i]*1.7,age=this.elapsed-this.storedBorn[i],lineage=new Set(this.storedLineage[i]);lineage.add(i);if(age<=MAX_AGE&&this.spawn(i,c.dir,value,this.storedDepth[i],age,lineage)){this.addHeat(i,2.5+Math.sqrt(value)*.08);this.events.push({type:'burst',index:i,value,depth:this.storedDepth[i],age});this.released++;}else this.rejected+=this.storedCount[i];this.stored[i]=0;this.storedCount[i]=0;this.storedBorn[i]=null;this.storedDepth[i]=0;this.storedLineage[i].clear();}}}}
const live=this.particles;this.particles=[];for(const p of live){p.age+=dt;if(p.age>MAX_AGE){this.rejected++;continue;}p.progress+=6*dt;if(p.progress<1){if(this.particles.length<MAX_PARTICLES)this.particles.push(p);else this.rejected++;continue;}p.progress-=1;const n=this.meta.size,x=p.index%n+DIR[p.dir][0],y=Math.floor(p.index/n)+DIR[p.dir][1];if(x<0||y<0||x>=n||y>=n){this.rejected++;continue;}p.index=y*n+x;const c=cells[p.index];let keep=true;if(c){const m=byId[c.id];switch(c.id){case 'add':p.value+=16+(this.owned('gain')?4:0)+c.level*8;break;case 'resonator':p.value*=1.65+c.level*.2;break;case 'split':if(p.depth<MAX_DEPTH){this.spawn(p.index,(p.dir+1)%4,p.value*.7,p.depth+1,p.age,p.storages);this.spawn(p.index,(p.dir+3)%4,p.value*.7,p.depth+1,p.age,p.storages);keep=false;}break;case 'merge':p.value*=1.08;p.dir=c.dir;break;case 'wire':p.dir=c.dir;break;case 'storage':if(!p.storages.has(p.index)&&this.storedCount[p.index]<(this.owned('chamber')?12:8)){this.stored[p.index]+=p.value;this.storedCount[p.index]++;this.storedDepth[p.index]=Math.max(this.storedDepth[p.index],p.depth);const born=this.elapsed-p.age;this.storedBorn[p.index]=this.storedBorn[p.index]===null?born:Math.min(this.storedBorn[p.index],born);for(const id of p.storages)this.storedLineage[p.index].add(id);keep=false;}break;case 'heatEngine':p.value*=this.heat[p.index]>=55?2:1.1;break;case 'collector':this.score+=p.value;this.peak=Math.max(this.peak,p.value);this.collected++;this.events.push({type:'collect',index:p.index,value:p.value});keep=false;break;}this.addHeat(p.index,m.heat+(c.level||0)*.4+(['resonator','heatEngine'].includes(c.id)?Math.sqrt(p.value)*.025:0));}p.value=Math.min(1e9,p.value);if(keep){if(this.particles.length<MAX_PARTICLES)this.particles.push(p);else this.rejected++;}}
this.diffuse(dt);const hottest=Math.max(...this.heat);this.hotIndex=this.heat.indexOf(hottest);if(this.events.length>80)this.events=this.events.slice(-80);if(this.state==='ignition'&&hottest>=100){this.finish('meltdown');return;}if(this.state==='ignition'&&this.owned('assist')&&this.meta.settings.assistTemp>=60&&hottest>=this.meta.settings.assistTemp)this.finish('assist');}
ready(){const c=contracts[this.contract];return this.score+1e-8>=c.target&&this.elapsed+1e-8>=c.minTime;}
estimate(){if(this.state!=='ignition')return 0;return Math.min(MAX_ENERGY-this.meta.energy,Math.floor(this.score*.035));}
scram(){if(!['ignition','test'].includes(this.state))return false;return this.finish(this.state==='test'?'test':'scram');}
finish(reason){if(!['ignition','test'].includes(this.state))return false;const mode=this.state,c=contracts[this.contract],success=mode==='ignition'&&reason!=='meltdown'&&this.ready(),high=success&&this.elapsed>=30&&this.score>=c.target*2.5;
const energy=mode==='ignition'&&reason!=='meltdown'?Math.min(MAX_ENERGY-this.meta.energy,Math.floor(this.score*.035*(reason==='assist'?.95:1))):0;let research=0;if(success&&!this.meta.completed.includes(c.id)){research+=c.research;this.meta.completed.push(c.id);}if(high&&reason!=='assist'&&!this.meta.high.includes(c.id)){research++;this.meta.high.push(c.id);}this.meta.energy+=energy;this.meta.research+=research;
const receipt={reason,mode,contract:c.id,elapsed:this.elapsed,score:this.score,peak:this.peak,energy,research,success,high:high&&reason!=='assist',hottest:Math.max(...this.heat),unreleased:this.stored.reduce((a,b)=>a+b,0),collected:this.collected,generated:this.generated,rejected:this.rejected,rod:this.rod};if(mode==='ignition'){this.lastReceipt=receipt;this.meta.runs++;this.meta.history.push(receipt);this.meta.history=this.meta.history.slice(-30);}this.state='build';this.paused=false;this.particles=[];this.events.push({type:reason==='meltdown'?'meltdown':'scram',receipt});this.receipt=receipt;return receipt;}
save(){return clone(this.meta);}
}
function starter(){const r=new Reactor();r.place(10,'source');r.place(11,'add');r.place(12,'resonator');r.place(14,'collector');return r;}
const api={Reactor,modules,wire,nodes,contracts,byId,icon,fresh,valid,starter,STEP,MAX_PARTICLES,MAX_DEPTH,MAX_AGE,MAX_ENERGY};root.HyperCritical=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
