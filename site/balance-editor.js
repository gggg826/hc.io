(function(){
'use strict';
const B=window.HyperBalance,D=window.HyperData,C=window.HyperCheats,$=id=>document.getElementById(id);
const loaded=B.load(localStorage);let draft=loaded.config||loaded,timer=null;
const behaviorKeys=['autoOrientOnDeploy'];
const quotaKeys=['quotaBase','quotaGrowth','lateStart','lateSlope'];
const originalQuota=r=>B.defaults.rules.quotaBase*B.defaults.rules.quotaGrowth**(r-1)*(1+B.defaults.rules.lateSlope*Math.max(0,r-B.defaults.rules.lateStart));
const formulaQuota=(r,c)=>c.rules.quotaBase*c.rules.quotaGrowth**(r-1)*(1+c.rules.lateSlope*Math.max(0,r-c.rules.lateStart));
const quota=(r,c)=>c.roundQuotas?.[r-1]??formulaQuota(r,c);
const fmt=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:2});
const message=text=>$('balance-message').textContent=text;
function field(path,label,value,spec){return `<label class="balance-field"><span>${label}</span><input type="number" data-path="${path}" value="${value}" min="${spec.min}" max="${spec.max}" step="${spec.step??'any'}"></label>`;}
function render(){
  $('behavior-fields').innerHTML=behaviorKeys.map(k=>`<label class="balance-mode"><input type="checkbox" data-path="rules.${k}" ${draft.rules[k]?'checked':''}> ${B.labels[k]}</label>`).join('');
  $('quota-fields').innerHTML=quotaKeys.map(k=>field('rules.'+k,B.labels[k],draft.rules[k],B.ruleSpec(k))).join('');
  $('rule-fields').innerHTML=Object.keys(B.defaults.rules).filter(k=>!quotaKeys.includes(k)&&!behaviorKeys.includes(k)).map(k=>field('rules.'+k,B.labels[k],draft.rules[k],B.ruleSpec(k))).join('');
  const names={value:'基础发射值',speed:'球速 / 格每秒',mult:'基础倍率',add:'固定加算',heat:'单次热量',rewardWeight:'奖励相对权重'};
  $('module-fields').innerHTML=D.modules.filter(m=>m.id!=='M14').map(m=>`<fieldset><legend>${m.id} / ${m.name}</legend>${m.id==='M08'?'<small>基础布线，不参与奖励抽取</small>':''}${Object.entries(draft.modules[m.id]).filter(([k])=>m.id!=='M08'||k!=='rewardWeight').map(([k,v])=>field('modules.'+m.id+'.'+k,names[k],v,{min:k==='speed'?.01:0,max:k==='speed'||k==='rewardWeight'?100:1e6})).join('')}</fieldset>`).join('');
  $('talent-fields').innerHTML=D.talents.filter(t=>draft.talents[t.id]).map(t=>field('talents.'+t.id+'.amount',t.name+' / '+({power:'额外算力',crit:'暴击率',life:'额外移动寿命',cooling:'每秒散热'}[t.effect]),draft.talents[t.id].amount,{min:0,max:t.effect==='crit'?1:t.effect==='life'?29:100,step:t.effect==='life'?1:'any'})).join('');
  $('individual-quotas').checked=!!draft.roundQuotas;
  $('quota-table').innerHTML=Array.from({length:12},(_,i)=>`<tr><th>${i+1}</th><td>${fmt(originalQuota(i+1))}</td><td><input aria-label="第 ${i+1} 轮自定义目标" type="number" data-path="roundQuotas.${i}" min="1" max="1000000000000000" step="any" value="${quota(i+1,draft)}" ${draft.roundQuotas?'':'disabled'}></td><td id="growth-${i}"></td></tr>`).join('');
  document.querySelectorAll('[data-path]').forEach(input=>input.addEventListener('input',()=>{
    const parts=input.dataset.path.split('.');let at=draft;for(const part of parts.slice(0,-1))at=at[part];at[parts.at(-1)]=input.getAttribute('type')==='checkbox'?Number(input.checked):input.value===''?NaN:Number(input.value);
    changed();
  }));
  preview();
}
function preview(){
  for(let i=0;i<12;i++){
    if(!draft.roundQuotas)document.querySelector(`[data-path="roundQuotas.${i}"]`).value=quota(i+1,draft);
    $('growth-'+i).textContent=i?'×'+(quota(i+1,draft)/quota(i,draft)).toFixed(2):'—';
  }
  $('reference-table').innerHTML=C.plan.map((p,i)=>`<tr><th>${i+1}</th><td>${p.lanes} 链 × ${p.k} 超导<br><small>${p.lanes} 双联 / ${p.lanes*p.k} 超导 / ${(p.lanes+1)*p.k} 谐振 / ${p.lanes} 收集</small></td><td>${fmt(quota(i+1,draft))}</td><td id="ref-score-${i}">待验证</td><td id="ref-ratio-${i}">—</td></tr>`).join('');
  $('reference-status').textContent='报告尚未验证 / 参数已修改';
  $('reference-layouts').innerHTML=C.plan.map((p,i)=>{const layout=C.reference(i+1);const lines=Array.from({length:9},(_,y)=>layout.cells.slice(y*9,y*9+9).map(c=>!c?' · ':({M02:' E→',M05:' S ',M10:' A ',M14:' C '}[c.id])).join(''));return `<article><h3>第 ${i+1} 轮</h3><pre>列  1  2  3  4  5  6  7  8  9\n${lines.map((l,y)=>(y+1)+'  '+l).join('\n')}</pre></article>`;}).join('')+'<p>E = 双联；S = 超导；A = 谐振；C = 收集；· = 空格。</p>';
}
function changed(){
  clearTimeout(timer);preview();
  try{B.validate(draft);message('有效修改待应用。');if($('live-sync').checked)timer=setTimeout(apply,350);}catch(e){message('未同步：'+e.message);}
}
function apply(){clearTimeout(timer);try{draft=B.persist(localStorage,draft);B.apply(draft);message('已保存并同步 '+B.profile+' 配置 · '+new Date().toLocaleTimeString('zh-CN')+' · 玩法构筑时立即生效，进行中的轮次延后生效。');}catch(e){message('未同步：'+e.message);}}
$('apply-balance').onclick=apply;
$('live-sync').onchange=()=>{clearTimeout(timer);if($('live-sync').checked)apply();};
$('individual-quotas').onchange=()=>{clearTimeout(timer);draft.roundQuotas=$('individual-quotas').checked?Array.from({length:12},(_,i)=>formulaQuota(i+1,draft)):null;render();changed();};
$('r21-balance').onclick=()=>{draft=B.r21();render();apply();message('已应用并同步 R21 数值整改候选：重复增益递减、谐振封顶、可靠黑洞、温区冷却、局部保险、临界热启动与炮管热量归一化。进行中的正式轮次延后到下一构筑生效；真人平衡待反馈。');};
$('r19-balance').onclick=()=>{draft=B.validate(B.defaults);render();apply();};
$('previous-balance').onclick=()=>{draft=B.previous();render();apply();};
$('candidate-balance').onclick=()=>{draft=B.candidate();render();apply();};
$('reset-balance').onclick=()=>{if(!confirm('恢复全部原始参数？当前配置将覆盖，建议先导出备份。'))return;draft=B.validate(B.defaults);render();apply();};
$('export-balance').onclick=()=>{try{const config=B.validate(draft),url=URL.createObjectURL(new Blob([JSON.stringify(config,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='hyper-core-balance.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){message('导出失败：'+e.message);}};
$('import-balance').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>200000)throw Error('配置文件过大');const config=B.validate(JSON.parse(await f.text()));if(!confirm('导入并覆盖当前调参配置？'))return;draft=config;render();apply();}catch(err){message('导入失败：'+err.message);}finally{e.target.value='';}};
window.addEventListener('storage',e=>{if(e.key!==B.KEY&&e.key!==null)return;clearTimeout(timer);const next=B.load(localStorage);if(next.error){message('忽略无效外部配置：'+next.error);return;}draft=next;B.apply(draft);render();message('已载入其他调参页的最新配置。');});
$('verify-reference').onclick=()=>{
  clearTimeout(timer);let config;try{config=B.validate(draft);}catch(e){message('无法验证：'+e.message);return;}
  // Verification applies the draft only in this editor. It does not publish without Apply.
  B.apply(config);$('reference-status').textContent='验证中…';
  const reports=C.plan.map((p,i)=>{const layout=C.reference(i+1),scores=[1,42,20261128].map(seed=>C.forecast(layout,seed));return {score:Math.min(...scores),quota:quota(i+1,config)};});
  reports.forEach((r,i)=>{$('ref-score-'+i).textContent=fmt(r.score);$('ref-ratio-'+i).textContent=(r.score/r.quota).toFixed(2)+'× '+(r.score>=r.quota?'达标':'未达标');});
  $('reference-status').textContent='已验证 12 轮 × 3 种子；'+reports.filter(r=>r.score>=r.quota).length+'/12 轮达标（未同步的草稿只在此页验证）。';
};
B.apply(draft);render();message(loaded.error?'配置无效，已载入原始数值：'+loaded.error:'已载入本地配置。自动同步只会发送有效参数。');
})();
