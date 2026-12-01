(function(root){
'use strict';
const D=root.HyperData||(typeof require==='function'?require('./data.js'):null);
const KEY='hyper-core-balance-v1';
const labels={lifePerStep:'移动寿命模式（0加工／1移动）',dynamicDuration:'动态爆发时长（0固定／1动态）',durationPerTravel:'每秒额外运输增加爆发秒数',durationMax:'动态爆发时长上限',renewLife:'续航器恢复步数',renewRetention:'续航器数值保留',emissionInterval:'基础发射间隔 / 秒',barrelCapacity:'每炮管基础在途批次',processingCost:'加工模块预算消耗',maxTravelSteps:'每球最大运输步数',orbTTL:'每球最大飞行时间 / 秒',splitDepth:'最多分光代数',roundScrap:'达标工程点',rewardScrap:'放弃蓝图工程点',overflowScrapRatio:'额外工程点完成率',fieldHeatMultiplier:'超频产热倍率',criticalBase:'临界低温倍率',blackholeBurstMultiplier:'黑洞喷发倍率',quotaBase:'首轮目标',quotaGrowth:'每轮增长倍率',lateStart:'后期加压起始轮',lateSlope:'后期每轮附加系数',duration:'每轮时长 / 秒',initialLife:'基础移动寿命 / 步',cooling:'基础被动散热 / 秒',auraBonus:'每个谐振邻居增加倍率',hotThreshold:'超导热增强阈值',hotMultiplier:'超导热增强倍率',prismLifeCost:'棱镜额外加工消耗（仅旧预算模式）',accelerationAdd:'磁轨加算值',accelerationFactor:'磁轨速度倍率',speedCap:'最高球速 / 格每秒',splitValue:'分光数值继承比例',splitLife:'分光剩余寿命继承比例',criticalThreshold:'临界触发 / 熔断温度比例',criticalMultiplier:'临界增幅倍率',blackholeCapacity:'黑洞容量 / 颗',blackholeLastSeconds:'黑洞喷发 / 最后几秒',relayRetention:'中继数值保留比例',coolerInterval:'冷却塔间隔 / 秒',coolerAmount:'冷却塔单次降温',overheat:'熔断温度',fuseReset:'保险保护后温度',fusePenalty:'保险溢出分扣除比例',cooldown:'熔断停机 / 秒',recoveryHeat:'停机恢复温度上限',hoverAmount:'悬停单次降温',hoverInterval:'悬停冷却间隔 / 秒',hoverEnergy:'悬停回复能量',fieldRadius:'超频半径 / 格',fieldSpeed:'超频球速与冷却倍率',fieldValue:'超频数值倍率',energyDrain:'超频耗能 / 秒',energyRecovery:'空闲回能 / 秒',collectionSpeedGain:'每次收集提速系数',collectionSpeedCap:'收集提速上限'};
const defaults={version:1,rules:{...D.rules},modules:Object.fromEntries(D.modules.map(m=>[m.id,Object.fromEntries(['value','speed','mult','add','heat','rewardWeight'].filter(k=>k in m||k==='rewardWeight').map(k=>[k,m[k]??1]))])),talents:Object.fromEntries(D.talents.filter(t=>['power','crit','life','cooling'].includes(t.effect)).map(t=>[t.id,{amount:t.amount}])),roundQuotas:null};
const positive=new Set(['emissionInterval','barrelCapacity','maxTravelSteps','orbTTL','overflowScrapRatio','quotaBase','quotaGrowth','duration','speedCap','coolerInterval','hoverInterval','overheat']);
const integers=new Set(['lifePerStep','dynamicDuration','renewLife','barrelCapacity','processingCost','maxTravelSteps','splitDepth','roundScrap','rewardScrap','lateStart','initialLife','prismLifeCost','blackholeCapacity']);
const ratios=new Set(['renewRetention','splitValue','splitLife','criticalThreshold','relayRetention','fusePenalty','collectionSpeedCap']);
function ruleSpec(key){return {label:labels[key],min:positive.has(key)?.01:0,max:key==='durationMax'?120:key==='lifePerStep'||key==='dynamicDuration'?1:key==='splitDepth'?4:key==='barrelCapacity'?16:key==='maxTravelSteps'?256:key==='roundScrap'||key==='rewardScrap'?100:ratios.has(key)?1:key==='duration'?120:key==='initialLife'?29:key==='lateStart'?12:key==='quotaGrowth'?10:key==='quotaBase'?1e9:1000,step:integers.has(key)?1:'any'};}
function numeric(value,spec,path){if(typeof value!=='number'||!Number.isFinite(value)||value<spec.min||value>spec.max||(spec.step===1&&!Number.isInteger(value)))throw Error(path+' 必须为 '+spec.min+'～'+spec.max+(spec.step===1?' 的整数':' 的数值'));return value;}
function validate(input){
  if(!input||input.version!==1||typeof input!=='object'||Array.isArray(input))throw Error('不支持的调参文件版本');
  const out=JSON.parse(JSON.stringify(defaults));
  for(const group of ['rules','modules','talents']){
    const source=input[group]??{};if(!source||typeof source!=='object'||Array.isArray(source))throw Error('无效字段 '+group);
    for(const [key,value] of Object.entries(source)){
      if(!Object.hasOwn(defaults[group],key))throw Error('未知参数 '+group+'.'+key);
      if(group==='rules')out.rules[key]=numeric(value,ruleSpec(key),labels[key]);
      else{
        if(!value||typeof value!=='object'||Array.isArray(value))throw Error('无效参数 '+key);
        for(const [field,n] of Object.entries(value)){
          if(!Object.hasOwn(defaults[group][key],field))throw Error('未知参数 '+key+'.'+field);
          const effect=D.talents.find(t=>t.id===key)?.effect;
          out[group][key][field]=numeric(n,{min:field==='speed'?.01:0,max:group==='talents'?(effect==='crit'?1:effect==='life'?29:100):field==='speed'?100:field==='rewardWeight'?100:1e6,step:effect==='life'?1:'any'},key+'.'+field);
        }
      }
    }
  }
  if(out.rules.durationMax<out.rules.duration)throw Error('动态上限不能小于基础时长');
  if(out.rules.blackholeLastSeconds>out.rules.duration)throw Error('黑洞喷发时间不能大于本轮时长');
  if(out.rules.fuseReset>=out.rules.overheat||out.rules.recoveryHeat>=out.rules.overheat)throw Error('保险 / 恢复温度必须低于熔断温度');
  if(input.roundQuotas!==undefined&&input.roundQuotas!==null){if(!Array.isArray(input.roundQuotas)||input.roundQuotas.length!==12)throw Error('逐轮目标必须包含 12 项');out.roundQuotas=input.roundQuotas.map((q,i)=>numeric(q,{min:1,max:1e15},'第 '+(i+1)+' 轮目标'));}
  // Bound the aggregate initial lifespan and crit chance, not just each individual talent.
  if(out.rules.initialLife+D.talents.filter(t=>t.effect==='life').reduce((n,t)=>n+out.talents[t.id].amount,0)>32)throw Error('基础寿命过大');
  const crit=D.talents.filter(t=>t.effect==='crit').reduce((n,t)=>n+out.talents[t.id].amount,0);
  if(crit>1)throw Error('所有暴击天赋合计不能超过 100%');
  if(D.modules.filter(m=>!['M08','M13'].includes(m.id)&&out.modules[m.id].rewardWeight>0).length<3)throw Error('前 3 轮至少需要 3 种正权重奖励模块');
  return out;
}
function load(storage){try{const raw=storage.getItem(KEY);return raw?validate(JSON.parse(raw)):validate(defaults);}catch(error){return {error:error.message,config:validate(defaults)};}}
const descriptions=new Map([...D.modules,...D.talents].map(m=>[m.id,m.desc]));
let active=validate(defaults),revision=0;
function apply(config){const next=validate(config);Object.assign(D.rules,next.rules);D.roundQuotas=next.roundQuotas?.slice()||null;for(const m of D.modules)Object.assign(m,next.modules[m.id]);for(const t of D.talents)if(next.talents[t.id])t.amount=next.talents[t.id].amount;for(const m of D.modules){m.desc=descriptions.get(m.id);if(JSON.stringify(next.modules[m.id])!==JSON.stringify(defaults.modules[m.id]))m.desc+=' 【调参：'+Object.entries(next.modules[m.id]).map(([k,v])=>({value:'基础值',speed:'球速',mult:'倍率',add:'加算',heat:'触发热量',rewardWeight:'奖励权重'}[k])+v).join(' / ')+'；前文为原始规则说明】';}
  for(const t of D.talents){t.desc=descriptions.get(t.id);if(next.talents[t.id]&&next.talents[t.id].amount!==defaults.talents[t.id].amount)t.desc+=' 【调参实际加成：'+t.amount+'】';}
  active=next;revision++;return next;}
function persist(storage,config){const next=validate(config);storage.setItem(KEY,JSON.stringify(next));return next;}
function candidate(){const c=validate(defaults);c.rules.quotaGrowth=1.55;c.rules.lateSlope=.08;return c;}
const api={KEY,defaults,labels,ruleSpec,validate,load,apply,persist,candidate,previous:()=>validate((root.HyperCandidate||(typeof require==='function'?require('./candidate-profile.js'):null)).previous()),get active(){return JSON.parse(JSON.stringify(active));},get revision(){return revision;},get custom(){return JSON.stringify(active)!==JSON.stringify(defaults);}};
root.HyperBalance=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
