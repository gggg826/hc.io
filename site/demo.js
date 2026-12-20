(function(root){
  'use strict';
  // R28: opt-in instance extension. Loading this file never changes legacy rules.
  const defaults=Object.freeze({shield:true,early:true,ghost:true,structure:true,foundations:true,mk2:true,protocols:true});
  const protocols=Object.freeze({long:{name:'精密长链',desc:'收集时经过至少5步和3类加工模块，价值×1.6。'},split:{name:'双路回收',desc:'分光后代在本轮第二个及以后的不同收集器回收时，价值×1.5。'}});
  let Data,Core;
  function plain(value){if(!value||typeof value!=='object'||Array.isArray(value))return false;const proto=Object.getPrototypeOf(value);return proto===null||proto===Object.prototype||Object.getPrototypeOf(proto)===null&&proto.constructor?.name==='Object';}
  function options(value={}){if(!plain(value))throw Error('Demo选项必须为纯对象');return Object.fromEntries(Object.keys(defaults).map(key=>{if(value[key]!==undefined&&typeof value[key]!=='boolean')throw Error('Demo选项必须为布尔值：'+key);return [key,value[key]===undefined?defaults[key]:value[key]];}));}
  function safeBonuses(value={},size=5){if(!plain(value)||Object.values(value).some(v=>!Number.isFinite(v)||v<0||v>1e12)||value.grid!==undefined&&!Number.isInteger(value.grid))throw Error('Demo成长参数无效');return {...value,grid:Math.max(5,Math.min(7,value.grid??size)),transport:0,prestige:0};}
  function checkGhost(value){if(value===null)return null;if(!plain(value)||!Number.isFinite(value.score)||value.score<0||['duration','elapsed','reachedAt'].some(k=>value[k]!==undefined&&value[k]!==null&&(!Number.isFinite(value[k])||value[k]<0)))throw Error('Demo上局记录无效');return {...value};}
  function foundations(r){if(!r.demo||!r.demoOptions.foundations||r.size<6)return [];const cells=[{x:5,y:1,kind:'power'},{x:5,y:4,kind:'cold'}];if(r.size>=7)cells.push({x:1,y:6,kind:'power'},{x:4,y:6,kind:'cold'});return cells;}
  function attach(r,value={}){if(!Core)throw Error('Install HyperDemo before attaching');if(!Number.isInteger(r.size)||r.size<5||r.size>7||!Number.isInteger(r.round)||r.round<1||r.round>8||r.state==='result'&&r.round===8)throw Error('Demo仅支持5～7×7与第1～8轮，终战无待选奖励');if(r.protocol!=null&&(!protocols[r.protocol]||r.round<4))throw Error('Demo协议无效');const config=options(value),b=safeBonuses(r.bonuses,r.size);r.demo=true;r.demoOptions=config;r.bonuses=b;r.protocol=r.protocol||null;return r;}
  function install(D,Reactor){
    if(Core){if(Core!==Reactor||Data!==D)throw Error('HyperDemo already installed on another engine');return api;}
    Data=D;Core=Reactor;const p=Reactor.prototype;
    const spawn=p.spawn;p.spawn=function(...args){const o=spawn.apply(this,args);if(o&&this.demo){const source=args[8];o.demoKinds=new Set(source?.demoKinds||[]);o.demoGrounds=new Set(source?.demoGrounds||[]);o.demoHot=!!source?.demoHot;}return o;};
    const trigger=p.trigger;p.trigger=function(o,index){
      if(!this.demo)return trigger.call(this,o,index);
      const c=this.cells[index],m=c&&D.byId[c.id];if(c?.cooldown>0)return trigger.call(this,o,index);
      // Budget rejection belongs to the base engine; rejected arrivals must not
      // claim foundations, structural hits or the first successful collector.
      if(m&&o.life<this.processingCost(m,o.depth))return trigger.call(this,o,index);
      o.demoKinds??=new Set();o.demoGrounds??=new Set();
      if(m&&['multiply','add','critical','accelerate','renew'].includes(m.kind))o.demoKinds.add(m.kind);
      if(c&&c.heat>=D.rules.hotThreshold&&c.heat<D.rules.overheat)o.demoHot=true;
      const ground=foundations(this).find(g=>g.y*this.size+g.x===index);
      if(ground?.kind==='power'&&!o.demoGrounds.has(index)&&o.demoKinds.size>=2&&o.steps>=4){o.value*=2;o.demoGrounds.add(index);this.stats.foundationHits=(this.stats.foundationHits||0)+1;this.event('foundation',index,o.value);}
      if(m?.kind==='collector'){
        let multiplier=1;
        if(this.demoOptions.structure&&o.steps>=5&&o.demoKinds.size>=3){multiplier*=o.demoHot?1.5625:1.25;this.stats.structureCollections=(this.stats.structureCollections||0)+1;}
        if(this.demoOptions.protocols&&this.protocol==='long'&&o.steps>=5&&o.demoKinds.size>=3){multiplier*=1.6;this.stats.protocolCollections=(this.stats.protocolCollections||0)+1;}
        if(this.demoOptions.protocols&&this.protocol==='split'&&o.depth>0&&this.demoFirstCollector!==null&&this.demoFirstCollector!==index){multiplier*=1.5;this.stats.protocolCollections=(this.stats.protocolCollections||0)+1;}
        if(multiplier>1){o.value*=multiplier;this.event('structure',index,multiplier);}
        if(this.demoFirstCollector===null)this.demoFirstCollector=index;
      }
      let markGain=0;
      if(this.demoOptions.mk2&&c?.mk===2&&['M04','M06'].includes(c.id)){
        // Mk.II improves only the module's own gain. The field's multiplication
        // of its incoming value and module output remains the unchanged base rule.
        if(c.id==='M06')markGain=m.add*this.powerFactor();else{const neighbors=this.neighbors(index).filter(n=>n.cell.id==='M10'&&n.cell.cooldown<=0).length,mult=m.mult+(D.rules.auraDiminish?Math.min(D.rules.auraCap,neighbors?D.rules.auraBonus+(neighbors-1)*D.rules.auraExtraBonus:0):neighbors*D.rules.auraBonus);markGain=o.value*(mult-1);}
        if(D.rules.repeatProcessing&&o.processed)markGain*=Math.pow(D.rules.repeatDecay,o.processed.get(index)||0);
      }
      const result=trigger.call(this,o,index);
      if(this.demoOptions.mk2&&c?.mk===2&&['M04','M06'].includes(c.id)&&result){o.value=Math.min(1e100,o.value+Math.max(0,markGain)*.5);this.stats.markHits=(this.stats.markHits||0)+1;}
      return result;
    };
    const start=p.start;p.start=function(){if(this.demo&&(this.size>7||this.round>8))return false;const result=start.call(this);if(result&&this.demo){if(!Object.hasOwn(this,'previousGhost')||this.previousGhost===undefined)this.previousGhost=null;else this.previousGhost=checkGhost(this.previousGhost);this.demoFirstCollector=null;this.demoReachedAt=null;}return result;};
    const tick=p.tick;p.tick=function(dt){const was=this.state;tick.call(this,dt);if(this.demo){if(this.state==='running')for(const g of foundations(this)){if(g.kind==='cold'){const c=this.cell(g.x,g.y);if(c)c.heat=Math.max(0,c.heat-8*(dt??.02));}}if(this.demoReachedAt===null&&this.score+1e-6>=this.targetQuota)this.demoReachedAt=this.elapsed;if(was==='running'&&this.state==='result')this.stats.reachedAt=this.demoReachedAt;}};
    const next=p.nextRound;p.nextRound=function(){if(this.demo&&this.round>=8)return false;const result=next.call(this);if(result&&this.demo){delete this.previousGhost;this.demoReachedAt=null;for(const c of this.cells)if(c?.id==='M13'){c.stored=0;c.storedCount=0;c.released=false;c.pendingBurstValue=0;c.pendingBurstCount=0;c.storedProcessed?.clear();c.pendingProcessed?.clear();}}return result;};
    const apply=p.applyBonuses;p.applyBonuses=function(b){return apply.call(this,this.demo?safeBonuses(b,this.size):b);};
    const record=p.cellRecord;p.cellRecord=function(c){const item=record.call(this,c);if(item&&this.demo&&c.mk===2)item.mk=2;return item;};
    const snapshot=p.snapshot;p.snapshot=function(){const s=snapshot.call(this);if(this.demo){s.demoVersion=1;s.mode='demo';s.demoOptions={...this.demoOptions};s.protocol=this.protocol;s.reachedAt=this.demoReachedAt??null;s.completedElapsed=this.elapsed;if(Object.hasOwn(this,'previousGhost'))s.previousGhost=checkGhost(this.previousGhost);}return s;};
    p.foundations=function(){return foundations(this);};
    p.shieldState=function(){const ratio=this.score/(this.targetQuota??D.quota(this.round));return {ratio,tier:ratio>=6?3:ratio>=2.5?2:ratio>=1?1:0,thresholds:[1,2.5,6],enabled:!!(this.demo&&this.demoOptions.shield)};};
    p.upgradeMark=function(index){const c=this.cells[index];if(!this.demo||!this.demoOptions.mk2||this.state!=='planning'||!c||c.mk===2||!['M04','M06'].includes(c.id))return false;c.mk=2;this.planningKey=null;return true;};
    p.selectProtocol=function(id){if(!this.demo||!this.demoOptions.protocols||this.state!=='planning'||this.round<4||!protocols[id])return false;this.protocol=id;return true;};
    p.earlyFinish=function(){
      if(!this.demo||!this.demoOptions.early||this.state!=='running'||this.simulation.continuous||this.score+1e-6<this.targetQuota)return false;
      // Actual collected score only: no last-second burst or forecast is manufactured.
      this.clearOrbs();this.totalScore+=this.score;this.state='result';this.passed=true;this.cleared=this.round;
      this.stats.engineeringGranted=D.rules.roundScrap+(this.score>=this.targetQuota*D.rules.overflowScrapRatio?1:0);this.scrap+=this.stats.engineeringGranted;this.stats.early=true;this.demoReachedAt??=this.elapsed;this.stats.reachedAt=this.demoReachedAt;
      this.stats.blackholeUnpaidValue=this.cells.reduce((n,c)=>n+(c?.id==='M13'?(!c.released?c.stored||0:0)+(c.pendingBurstValue||0):0),0);this.event('end',-1,this.score,{early:true});this.field=null;return true;
    };
    return api;
  }
  function restore(s,bonuses){
    if(!plain(s)||s.mode!=='demo'||s.demoVersion!==1||!Number.isInteger(s.size)||s.size<5||s.size>7||!Number.isInteger(s.round)||s.round<1||s.round>8||s.state==='result'&&s.round===8)throw Error('Demo存档版本或范围无效');
    if(s.protocol!=null&&(!protocols[s.protocol]||s.round<4))throw Error('Demo协议无效');
    const config=options(s.demoOptions),b=safeBonuses(s.bonuses??bonuses,s.size);if(Object.hasOwn(s,'previousGhost'))checkGhost(s.previousGhost);
    for(const c of s.cells||[])if(c?.mk!==undefined&&(c.mk!==2||!['M04','M06'].includes(c.id)))throw Error('Mk.II记录无效');
    const actualTarget=s.targetQuota??Data.quota(s.round),epsilonPassed=s.state==='result'&&Number.isFinite(s.score)&&Number.isFinite(actualTarget)&&actualTarget>0&&s.score>0&&s.score<actualTarget&&s.score+1e-6>=actualTarget;
    // The base validator is intentionally strict. Adapt only its score-threshold
    // comparison for the same tiny epsilon used by real Demo settlement, then
    // immediately restore the true target; no score or other checks are changed.
    const validation={...s,bonuses:b,...(epsilonPassed?{targetQuota:s.score}:{})};
    const r=Core.restore(validation,b);if(epsilonPassed)r.targetQuota=actualTarget;attach(r,config);r.protocol=s.protocol||null;r.demoReachedAt=Number.isFinite(s.reachedAt)?s.reachedAt:Number.isFinite(s.stats?.reachedAt)?s.stats.reachedAt:null;if(Object.hasOwn(s,'previousGhost'))r.previousGhost=checkGhost(s.previousGhost);if(s.state==='result'&&s.stats?.early){if(!Number.isFinite(s.completedElapsed)||s.completedElapsed<0||s.completedElapsed>r.duration())throw Error('提前结算时间无效');r.elapsed=s.completedElapsed;}
    s.cells.forEach((c,i)=>{if(c?.mk===2)r.cells[i].mk=2;});return r;
  }
  const api={defaults,protocols,options,install,attach,restore,foundations,maxRound:8,maxGrid:7};root.HyperDemo=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
