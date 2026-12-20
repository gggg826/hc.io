(function(){
'use strict';
const D=window.HyperData,{Reactor,DIR,STEP,orbPosition}=window.HyperCore,$=id=>document.getElementById(id), $$=s=>Array.from(document.querySelectorAll(s));
const B=window.HyperBalance,C=window.HyperCheats;let queuedBalance=null;
const initialBalance=B.load(localStorage);B.apply(initialBalance.config||initialBalance);
const Demo=window.HyperDemo,DEMO=!!Demo&&new URLSearchParams(window.location?.search||'').get('mode')!=='legacy';if(Demo)Demo.install(D,Reactor);
const SAVE=DEMO?'hyper-core-demo-v4':'hyper-core-save-v1',BAK=SAVE+'.bak',TEMP=SAVE+'.tmp';
const roundLimit=()=>DEMO&&!reactor?.testRun?8:12;
const bonuses=(ids=[],cores=0)=>{const b=D.bonuses(ids,cores);if(DEMO){b.grid=Math.min(7,b.grid);b.transport=0;b.prestige=0;if(meta?.teaching){b.speed5=1;}if((meta?.bestRound||0)>=3){b.instant=1;b.stableSkip=1;}}return b;};
const restoreEngine=(run,b)=>run.mode==='demo'?Demo.restore(run,b):Reactor.restore(run,b);
const defaultMeta=()=>({dm:0,talents:[],cores:0,best:0,runs:0,won:false,firstRoundLayout:null,...(DEMO?{teaching:false,bestRound:0,ghosts:{},demoOptions:{...Demo.defaults},demoWon:false,lessonClaimed:false,lessonReceipt:null,mechanismUse:{foundation:0,mark:0,protocol:0,structure:0}}:{}),settings:{sound:false,scientific:false}});
let meta=defaultMeta(),reactor,inventory=[],pending=null,selected=-1,selectedStock=null,view='reactor',speed=1,paused=false,accumulator=0,lastTime=0,uiClock=0,toastTimer,savingAvailable=true,saveClock=0,dragFrom=null,pointer=null,holding=false,rewardHandled=false,particles=[],floats=[],audio=null,lastSound=0,frameMs=0;
let restoreNotice='',multiSelection=new Set(),selectionGesture=null,suppressBoardClick=false,groupPreview=null,touchGesture=null,lastTouchTap=null,suppressTouchUntil=0,relayPlacement=null,coolingTap=null;
const orbPoint={x:0,y:0};
const expiryBursts=window.HyperOrbBurst.create();
const canvas=$('effects'),ctx=canvas.getContext('2d'),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
// 【修改 2026-11-28 R08】统一鼠标操作，不再检测或保存触摸模式。
function selectOnly(index){multiSelection.clear();if(index>=0&&reactor.cells[index])multiSelection.add(index);selected=index;}
function cancelSelection(){relayPlacement=null;lastTouchTap=null;releasePointer();clearDrag();suppressBoardClick=false;multiSelection.clear();selectedStock=null;selected=-1;renderInventory();renderBoardSelection();inspect();}
function clickCell(index){if(suppressBoardClick){suppressBoardClick=false;return;}if(reactor.state!=='planning')return;if(selectedStock){deploy(index,selectedStock);return;}if(!multiSelection.has(index))selectOnly(index);else selected=index;inspect();renderBoardSelection();}
function doubleClickCell(index){
  if(view!=='reactor'||$('result-dialog').open||$('help-dialog').open||$('cheat-dialog').open)return;
  if(selectedStock){toast('请先部署仓库模块，再双击棋盘模块旋转。');return;}
  selectOnly(index);rotateSelected();
}
function checksum(text){let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0).toString(16);}
function envelope(data){const text=JSON.stringify(data);return JSON.stringify({version:1,checksum:checksum(text),data});}
function layoutCells(layout){const r=Reactor.restore({...layout,round:1,totalScore:0,cleared:0,state:'planning',seed:1},bonuses([]));return r.cells.map(c=>r.cellRecord(c));}
function collapseLegacyRelays(ids){let count=ids.filter(id=>id==='M16').length;return ids.filter(id=>id!=='M16').concat(Array(Math.ceil(count/2)).fill('M16'));}
function validSave(raw){
  const e=JSON.parse(raw);if(e.version!==1||checksum(JSON.stringify(e.data))!==e.checksum)throw Error('存档校验失败');
  const s=e.data,m=s.meta,sourceVersion=s.mechanicsVersion??1;if(s.run?.mode==='demo'&&(s.mode!=='demo'||!DEMO))throw Error('Demo引擎与存档模式标记不一致');if(DEMO&&s.mode==='demo'&&m){if(m.lessonClaimed===undefined)m.lessonClaimed=false;if(m.lessonReceipt===undefined)m.lessonReceipt=null;if(m.mechanismUse===undefined)m.mechanismUse={foundation:0,mark:0,protocol:0,structure:0};if(typeof m.lessonClaimed!=='boolean'||m.lessonClaimed!==(m.lessonReceipt!==null)||m.lessonReceipt!==null&&(!m.lessonReceipt||!['M04','M06','scrap'].includes(m.lessonReceipt.id)||!Number.isInteger(m.lessonReceipt.round)||m.lessonReceipt.round<1||m.lessonReceipt.round>8)||!m.mechanismUse||['foundation','mark','protocol','structure'].some(k=>!Number.isFinite(m.mechanismUse[k])||m.mechanismUse[k]<0))throw Error('Demo一次性材料或使用记录无效');}if(s.mode==='demo'&&!DEMO)throw Error('Demo存档请在Demo模式导入');if(DEMO&&s.mode==='demo'&&s.run&&(s.run.mode!=='demo'||s.run.round>=8&&s.run.state==='result'))throw Error('Demo终战不可有待选奖励');if(s.mechanicsVersion!==undefined&&![1,2,3,4].includes(s.mechanicsVersion))throw Error('不支持的模块存档版本');
  if(DEMO&&s.mode==='demo'){Demo.options(m?.demoOptions);}
  if(DEMO&&s.mode==='demo'&&(!Number.isInteger(m?.bestRound)||m.bestRound<0||m.bestRound>8||typeof m.teaching!=='boolean'||typeof m.demoWon!=='boolean'||!m.ghosts||typeof m.ghosts!=='object'||Array.isArray(m.ghosts)||Object.values(m.ghosts).some(g=>!g||!Number.isFinite(g.score)||g.score<0||!Number.isFinite(g.elapsed)||g.elapsed<0)))throw Error('Demo成长记录无效');
  if(s.mechanicsVersion===4&&s.mode!=='demo')throw Error('版本4需要Demo模式标记');
  if(!m||!Number.isFinite(m.dm)||m.dm<0||!Number.isInteger(m.cores)||m.cores<0||!Array.isArray(m.talents)||m.talents.some(id=>!D.talents.some(t=>t.id===id))||!Number.isFinite(m.best)||m.best<0)throw Error('存档格式不正确');
  if(m.settings)delete m.settings.controlMode; // R08：旧触摸偏好兼容迁移，不影响游戏存档。
  // 【修改 2026-11-28 R07】布局记忆是长期数据，仅保存模块 id / dir 与棋盘尺寸。
  const layout=m.firstRoundLayout;
  if(layout!==undefined&&layout!==null&&(!Number.isInteger(layout.size)||layout.size<5||layout.size>9||!Array.isArray(layout.cells)||layout.cells.length!==layout.size*layout.size||layout.cells.some(c=>c!==null&&(!c||!D.byId[c.id]||!Number.isInteger(c.dir)||c.dir<0||c.dir>3))))throw Error('首轮布局记录无效');
  let restored=null;
  if(s.run){
    restored=restoreEngine(s.run,bonuses(m.talents,m.cores));
    if(!Array.isArray(s.inventory)||s.inventory.length>1000||s.inventory.some(id=>!D.byId[id]))throw Error('模块仓库无效');
    if(s.pending&&(!Array.isArray(s.pending.choices)||s.pending.choices.length!==3||s.pending.choices.some(id=>!D.byId[id])||![0,1].includes(s.pending.refresh)))throw Error('奖励无效');
    if(s.run.state==='result'&&!s.pending)throw Error('奖励状态缺失');
  }
  if((s.mechanicsVersion??1)<2)s.inventory=collapseLegacyRelays(s.inventory||[]);
  if((s.mechanicsVersion??1)<3&&s.run){const turns=s.inventory.filter(id=>id==='M08').length+restored.cells.filter(c=>c?.id==='M08').length;s.inventory.push(...Array(Math.max(0,4-turns)).fill('M08'));}
  s.mechanicsVersion=DEMO?(s.mode==='demo'?4:sourceVersion):3;
  // 【修改 2026-11-28 R02】校验后修复旧越级购买，保留得分与已有物资。
  const repair=D.repairTalents(m.talents,m.won);m.talents=repair.talents;
  if(repair.removed.length){
    m.dm+=repair.refund;s.talentRefund=repair.refund;
    if(s.run){
      const repairedBonuses=bonuses(m.talents,m.cores),size=repairedBonuses.grid,oldSize=s.run.size,cells=Array(size*size).fill(null);
      const recorded=restored.cells.map(c=>restored.cellRecord(c)),removedRelays=new Set();
      recorded.forEach((c,i)=>{if(!c)return;const x=i%oldSize,y=Math.floor(i/oldSize);if(c.id==='M16'){const partner=recorded.findIndex((other,j)=>j!==i&&other?.id==='M16'&&other.relayId===c.relayId);if(partner<0||partner%oldSize>=size||Math.floor(partner/oldSize)>=size||x>=size||y>=size){if(!removedRelays.has(c.relayId)){removedRelays.add(c.relayId);s.inventory.push('M16');}return;}}if(x<size&&y<size)cells[y*size+x]=c;else s.inventory.push(c.id,...(c.mk===2?[c.id]:[]));});
      s.run.cells=cells;s.run.size=size;s.run.bonuses=repairedBonuses;s.run.grantedTalents=restored.grantedTalents;
    }
  }
  if(m.firstRoundLayout)m.firstRoundLayout={...m.firstRoundLayout,cells:layoutCells(m.firstRoundLayout)};
  if(s.run){const normalized=restoreEngine(s.run,bonuses(m.talents,m.cores));s.run.cells=normalized.cells.map(c=>normalized.cellRecord(c));}
  return s;
}
function refundNotice(s){return s.talentRefund?'旧越级天赋已撤销，退还 '+fmt(s.talentRefund)+' 暗物质；已有物资与得分保留。':'';}
function save(){if(reactor?.testRun||!savingAvailable)return;try{const data={mechanicsVersion:DEMO?4:3,...(DEMO?{mode:'demo'}:{}),meta,run:reactor&&['planning','running'].includes(reactor.state)?reactor.snapshot():reactor&&reactor.state==='result'&&reactor.passed&&reactor.round<roundLimit()?reactor.snapshot():null,inventory,pending};if(reactor&&reactor.state==='running'){data.run.state='planning';data.run.score=0;data.run.stats={};}const raw=envelope(data);localStorage.setItem(TEMP,raw);validSave(raw);const old=localStorage.getItem(SAVE);if(old){try{validSave(old);localStorage.setItem(BAK,old);}catch{}}localStorage.setItem(SAVE,raw);localStorage.removeItem(TEMP);$('save-status').textContent='已保存 · 本地存档';}catch(err){savingAvailable=false;$('save-status').textContent='存储不可用 · 可导出存档';toast('浏览器未允许本地存储，可从操作说明导出存档。');}}
function migrateLegacy(s){const ledger={teaching:meta.teaching,lessonClaimed:meta.lessonClaimed,lessonReceipt:meta.lessonReceipt};const old=s.run;meta={...defaultMeta(),...s.meta,settings:{...defaultMeta().settings,...s.meta.settings},ghosts:{},demoOptions:{...Demo.defaults},legacyArchive:s};meta.bestRound=Math.min(8,old?.cleared||0);meta.teaching=!!(s.meta.runs||s.meta.talents?.length)||!!ledger.teaching;if(ledger.lessonClaimed){meta.lessonClaimed=true;meta.lessonReceipt=ledger.lessonReceipt;}if(old)meta.dm+=D.darkMatter(old.totalScore||0,old.cleared||0);meta.demoWon=!!s.meta.demoWon;reactor=null;inventory=[];pending=null;restoreNotice='旧档已归档，普通成长保留；旧局实际累计分已结算一次，Demo从第1轮开始。原12轮存档未改动。';}
function restore(){try{for(const key of [SAVE,BAK,...(DEMO?["hyper-core-save-v1"]:[])]){const raw=localStorage.getItem(key);if(!raw)continue;try{const s=validSave(raw);if(DEMO&&s.mode!=='demo'){migrateLegacy(s);return;}meta={...defaultMeta(),...s.meta,settings:{...defaultMeta().settings,...s.meta.settings}};if(s.run){reactor=restoreEngine(s.run,bonuses(meta.talents,meta.cores));inventory=s.inventory;pending=s.pending;}restoreNotice=(key===BAK?'主存档损坏，已从备份恢复。':'')+refundNotice(s);if(restoreNotice)toast(restoreNotice);return;}catch{}}}catch{savingAvailable=false;}}
function applyTalentUpgrades(){if(reactor?.testRun)return true;
  if(!reactor||!['planning','ended'].includes(reactor.state))return false;
  const before=reactor.size,b=bonuses(meta.talents,meta.cores);if(!reactor.applyBonuses(b))return false;
  if(reactor.size!==before){relayPlacement=null;selectedStock=null;lastTouchTap=null;multiSelection=new Set([...multiSelection].map(index=>Math.floor(index/before)*reactor.size+index%before));if(selected>=0)selected=Math.floor(selected/before)*reactor.size+selected%before;clearDrag();releasePointer();particles=[];floats=[];expiryBursts.clear();}
  if(reactor.state==='planning')for(const [id,module] of [['stock1','M02'],['stock2','M05']])if(meta.talents.includes(id)&&!reactor.grantedTalents.includes(id)){inventory.push(module);reactor.grantedTalents.push(id);}
  return true;
}
function talentState(t){
  if(!meta.talents.includes(t.id))return '';
  if(t.timing==='immediate')return t.id==='prestige'?'跃迁已解锁':'立即生效';
  if(!reactor||reactor.state==='ended')return t.effect==='grid'?'已扩建':'下局可用';
  if(['stock','stock2'].includes(t.effect))return reactor.grantedTalents.includes(t.id)?'本局已发放':'下次构筑入库';
  const desired=bonuses(meta.talents,meta.cores)[t.effect]||0,current=reactor.bonuses[t.effect]||0;
  return t.effect==='grid'&&reactor.size===desired?'已扩建':Math.abs(desired-current)<1e-8?'本局已生效':'下次构筑生效';
}
function performPrestige(){
  if(DEMO)return toast('Demo保留普通成长；唯一奇点跃迁属于正式版规划。');
  if(!meta.won||!meta.talents.includes('prestige'))return toast('先通关 12 轮并解锁事件视界。');
  if(reactor.state!=='ended')return toast('请先结束当前局，再进行奇点跃迁。');
  if(!confirm('奇点跃迁将清空普通暗物质和天赋，获得 1 个永久算力核心。确定继续？'))return;
  meta.cores++;meta.dm=0;meta.talents=[];meta.won=false;reactor.bonuses=bonuses([],meta.cores);speed=1;$$('[data-speed]').forEach(b=>b.classList.toggle('active',+b.dataset.speed===1));save();$('result-dialog').close();setView('talents');renderSettings();updateHUD();toast('奇点核心 +1，永久基础算力 +100%。普通暗物质和天赋已重置。');
}
// 【修改 2026-11-28 R13】仅清除本游戏进度键，独立调参及其他站点数据不受影响。
function resetGame(){
  if(!confirm('重置将永久清除本游戏的暗物质、神经网络、奇点核心、首轮布局和当前进度（含备份），重新开始第 1 轮。独立调参配置保留。确定重置？'))return;
  try{for(const key of [TEMP,BAK,SAVE])localStorage.removeItem(key);}catch{toast('无法清除本地存档，未执行重置。请检查浏览器存储权限。');return;}
  relayPlacement=null;lastTouchTap=null;suppressTouchUntil=0;releasePointer();clearDrag();multiSelection.clear();suppressBoardClick=false;
  for(const id of ['result-dialog','help-dialog','cheat-dialog'])$(id).close();
  if(reactor)reactor.clearOrbs();reactor=null;meta=defaultMeta();inventory=[];pending=null;selected=-1;selectedStock=null;
  speed=1;paused=false;holding=false;rewardHandled=false;accumulator=0;saveClock=0;uiClock=0;restoreNotice='';savingAvailable=true;particles=[];floats=[];expiryBursts.clear();
  $('cheat-report').textContent='';$('cheat-consent').checked=false;
  $$('[data-speed]').forEach(b=>b.classList.toggle('active',+b.dataset.speed===1));
  newRun();toast(savingAvailable?'已清除进度与备份，开始全新游戏。独立调参配置保留。':'已重置当前游戏，但无法保存新存档；请检查浏览器存储权限。');
}
function newRun(){lastTouchTap=null;if(reactor?.testRun)return exitCheatTest();applyQueuedBalance(false);multiSelection.clear();releasePointer();const b=bonuses(meta.talents,meta.cores);reactor=new Reactor({size:b.grid,bonuses:b,seed:DEMO&&meta.runs<2?1033:(Date.now()>>>0)||1});if(DEMO)Demo.attach(reactor,meta.demoOptions);inventory=['M06','M11','M08','M08','M08','M08','M14'];if(b.stock){inventory.push('M02');reactor.grantedTalents.push('stock1');}if(b.stock2){inventory.push('M05');reactor.grantedTalents.push('stock2');}starterLayout(false);const layoutNotice=restoreFirstRoundLayout();reactor.primePlanning();relayPlacement=null;pending=null;selected=-1;selectedStock=null;particles=[];floats=[];expiryBursts.clear();paused=false;holding=false;rewardHandled=false;meta.runs++;$('result-dialog').close();setView('reactor');renderAll();save();if(layoutNotice)toast(layoutNotice);}
function restoreFirstRoundLayout(){
  const layout=meta.firstRoundLayout;if(!layout)return '';
  // 回收本局默认启动模块后，从有限库存恢复记录；不复制上一局的物资。
  inventory.push(...reactor.inventoryUnits(),...(DEMO?reactor.cells.filter(c=>c?.mk===2).map(c=>c.id):[]));reactor.cells.fill(null);let restored=0,skipped=0,supplemented=0;const usedRelays=new Set();
  layout.cells.forEach((c,index)=>{
    if(!c)return;const x=index%layout.size,y=Math.floor(index/layout.size),at=inventory.indexOf(c.id);
    if(c.id==='M16'){if(usedRelays.has(c.relayId))return;usedRelays.add(c.relayId);const partner=layout.cells.findIndex((other,i)=>i!==index&&other?.id==='M16'&&other.relayId===c.relayId),other=layout.cells[partner];if(partner<0||at<0||x>=reactor.size||y>=reactor.size||partner%layout.size>=reactor.size||Math.floor(partner/layout.size)>=reactor.size){skipped+=partner>=0?2:1;return;}const entry=c.relayRole==='in'?index:partner,exit=c.relayRole==='out'?index:partner;reactor.placeRelay(Math.floor(entry/layout.size)*reactor.size+entry%layout.size,Math.floor(exit/layout.size)*reactor.size+exit%layout.size,layout.cells[entry].dir,layout.cells[exit].dir);inventory.splice(at,1);restored+=2;return;}
    if(x>=reactor.size||y>=reactor.size||at<0){skipped++;return;}
    inventory.splice(at,1);reactor.place(y*reactor.size+x,c.id,c.dir);restored++;
  });
  // 越界或缺物资时仍确保具备启动所需的发射 / 收集模块，只取库存中的真实模块。
  const row=Math.floor(reactor.size/2);
  for(const [kind,preferred] of [['emitter',row*reactor.size],['collector',row*reactor.size+Math.min(4,reactor.size-1)]]){
    if(reactor.cells.some(c=>c&&D.byId[c.id].kind===kind))continue;
    const at=inventory.findIndex(id=>D.byId[id].kind===kind),index=!reactor.cells[preferred]?preferred:reactor.cells.findIndex(c=>!c);
    if(at>=0&&index>=0){const id=inventory.splice(at,1)[0];reactor.place(index,id,0);supplemented++;}
  }
  return '已恢复首轮布局 '+restored+' 块模块'+(skipped?'；'+skipped+' 块因尺寸 / 库存限制未恢复'+(supplemented?'，已补放 '+supplemented+' 块必要启动模块':'')+'。':'，坐标与朝向保留。');
}
function rememberFirstRoundLayout(){
  if(reactor.round!==1||reactor.testRun)return;
  meta.firstRoundLayout={size:reactor.size,cells:reactor.cells.map(c=>reactor.cellRecord(c))};
}
function starterLayout(recycle=true){relayPlacement=null;lastTouchTap=null;multiSelection.clear();releasePointer();if(!reactor||reactor.state!=='planning')return toast('爆发期间不能更改布局。');const row=Math.floor(reactor.size/2),n=reactor.size;
  if(recycle){inventory.push(...reactor.inventoryUnits(),...(DEMO?reactor.cells.filter(c=>c?.mk===2).map(c=>c.id):[]));reactor.cells.fill(null);for(const id of ['M01','M04','M14']){const at=inventory.indexOf(id);if(at<0)return toast('缺少启动模块。');inventory.splice(at,1);}}
  reactor.place(row*n,'M01',0);reactor.place(row*n+1,'M04',0);reactor.place(row*n+Math.min(4,n-1),'M14',0);selectOnly(row*n+1);selectedStock=null;renderAll();if(recycle){save();toast('已恢复启动链路，其余模块返回仓库。');}}
function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3300);}
function fmt(n){return D.format(n,meta.settings.scientific);}
function setView(next){
  if(!['reactor','talents','codex','guide'].includes(next))return;
  if(next==='guide'&&reactor&&reactor.state==='running'){paused=true;releasePointer();accumulator=0;updateHUD();}
  if(next!==view){lastTouchTap=null;releasePointer();clearDrag();}view=next;['reactor','talents','codex','guide'].forEach(v=>$(v+'-view').hidden=v!==next);
  $$('[data-view]').forEach(b=>{const active=b.dataset.view===next;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  if(next==='talents')renderTalents();if(next==='codex')renderCodex();if(next==='reactor')resizeCanvas();
}
function moduleIcon(id){return D.icon(id);}
function renderInventory(){const counts={};inventory.forEach(id=>counts[id]=(counts[id]||0)+1);$('inventory-count').textContent=String(inventory.length).padStart(2,'0');$('inventory').innerHTML=Object.entries(counts).map(([id,count])=>{const m=D.byId[id];return `<button class="inventory-item ${selectedStock===id?'selected':''}" style="--module-color:${m.color}" data-stock="${id}" draggable="true" title="${m.name}：${m.desc}" aria-label="部署${m.name}，数量${count}"><span class="item-count">×${count}</span>${moduleIcon(id)}<span class="item-name">${m.name}</span><span class="item-code">${id} / ${D.rarity[m.rarity]}</span></button>`;}).join('')||'<div class="inventory-empty">仓库已清空<br>达标后获取新蓝图</div>';
  $$('[data-stock]').forEach(b=>{b.onclick=()=>{if(reactor.state!=='planning')return toast('请在回合间部署模块。');lastTouchTap=null;releasePointer();multiSelection.clear();relayPlacement=null;selectedStock=selectedStock===b.dataset.stock?null:b.dataset.stock;selected=-1;renderInventory();renderBoardSelection();inspect();};b.ondragstart=e=>{if(reactor.state!=='planning'){e.preventDefault();return;}multiSelection.clear();selected=-1;renderBoardSelection();dragFrom={stock:b.dataset.stock};e.dataTransfer.setData('text/plain',b.dataset.stock);e.dataTransfer.effectAllowed='copy';};b.ondragend=clearDrag;});
}
function renderBoard(){const analysis=reactor.refreshPlanning();const n=reactor.size;$('grid-size').textContent=`${n} × ${n} GRID`;$('grid-cells').style.gridTemplateColumns=`repeat(${n},1fr)`;$('grid-cells').style.gridTemplateRows=`repeat(${n},1fr)`;$('axis-x').style.gridTemplateColumns=`repeat(${n},1fr)`;$('axis-y').style.gridTemplateRows=`repeat(${n},1fr)`;$('axis-x').innerHTML=Array.from({length:n},(_,i)=>`<span>${String(i+1).padStart(2,'0')}</span>`).join('');$('axis-y').innerHTML=Array.from({length:n},(_,i)=>`<span>${String.fromCharCode(65+i)}</span>`).join('');$('grid-cells').innerHTML=reactor.cells.map((c,i)=>{const m=c&&D.byId[c.id];return `<button class="grid-cell ${c?'occupied':'empty'} ${multiSelection.has(i)?'selected':''} ${reactor.state==='planning'&&analysis?.emitters.get(i)?.reachable===false?'unreachable-emitter':''}" data-cell="${i}" ${c?`draggable="true" style="--module-color:${m.color}"`:''} aria-label="${String.fromCharCode(65+Math.floor(i/n))}${i%n+1}${c?' '+m.name+(c.id==='M16'?(c.relayRole==='in'?' 入口':' 出口'):'')+(reactor.state==='planning'&&analysis?.emitters.get(i)?.reachable===false?' 路线无法到达收集器':''):' 空格'}" title="${c?m.name:'空格：点击部署'}">${c?`<span class="cell-id">${m.id}${c.mk===2?' II':''}</span><span class="module-symbol" style="transform:rotate(${(m.kind==='turn'?c.dir+1:c.dir)*90}deg)">${D.boardIcon(c,analysis?.arrivals.get(i))}</span>${reactor.state==='planning'&&analysis?.emitters.get(i)?.reachable===false?'<span class="blocked-slash" aria-hidden="true"></span>':''}${c.id==='M16'?`<span class="relay-tag">${c.relayRole==='in'?'入':'出'}${c.relayId}</span>`:''}${['emitter','turn','blackhole','relay'].includes(m.kind)?`<span class="cell-direction">${['→','↓','←','↑'][c.dir]}</span>`:''}<span class="cell-heat"><div></div></span>`:''}</button>`;}).join('');
  $$('[data-cell]').forEach(b=>{const i=+b.dataset.cell;b.onclick=e=>{if(!isTouchCompatibilityEvent(e))clickCell(i);};b.ondblclick=e=>{e.preventDefault();if(!isTouchCompatibilityEvent(e))doubleClickCell(i);};b.oncontextmenu=e=>{e.preventDefault();if(!touchGesture&&!isTouchCompatibilityEvent(e)&&reactor.state==='planning')reclaim(i);};b.ondragstart=e=>{if(touchGesture||reactor.state!=='planning'||!reactor.cells[i]){e.preventDefault();return;}if(!multiSelection.has(i))selectOnly(i);selected=i;renderBoardSelection();dragFrom={cell:i,group:[...multiSelection]};e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move';};b.ondragend=clearDrag;b.ondragover=e=>{if(dragFrom&&reactor.state==='planning'){e.preventDefault();b.classList.add('drag-over');if(dragFrom.group?.length>1)previewGroupMove(i);e.dataTransfer.dropEffect=groupPreview?.valid===false?'none':dragFrom.stock?'copy':'move';}};b.ondragleave=()=>b.classList.remove('drag-over');b.ondrop=e=>{e.preventDefault();if(reactor.state!=='planning'||!dragFrom)return;if(dragFrom.stock)deploy(i,dragFrom.stock);else finishBoardMove(i);clearDrag();};b.onpointerenter=e=>{if((!e||e.pointerType!=='touch')&&reactor.state==='running'&&!paused&&!holding)reactor.coolHover(i);};});renderBoardSelection();resizeCanvas();}
function clearDrag(){dragFrom=null;groupPreview=null;$('group-move-hint').textContent='';$$('.drag-over').forEach(b=>b.classList.remove('drag-over'));renderGroupPreview();}
function deploy(index,id){
  if(reactor.state!=='planning')return;const at=inventory.indexOf(id);if(at<0)return;
  if(id==='M16'){
    if(reactor.cells[index])return toast('中继端点需要空格；先回收或移动该格模块。');
    if(!relayPlacement){relayPlacement={entry:index};selected=index;selectedStock='M16';renderBoardSelection();inspect();toast('已选择入口位置，请再点一个空格放出口；Esc 取消。');return;}
    const entry=relayPlacement.entry;if(entry===index)return toast('入口和出口需要两个不同空格。');
    if(!reactor.placeRelay(entry,index,reactor.suggestDirection(entry,id),reactor.suggestDirection(index,id))){relayPlacement=null;renderBoardSelection();inspect();return toast('中继未放置：请重新选择两个空格。');}
    reactor.orientDeployed([entry,index]);inventory.splice(at,1);relayPlacement=null;selectedStock=null;selectOnly(index);renderAll();save();toast('中继已放置：入口 / 出口分别双击旋转，回收任一端整件回仓库。');return;
  }
  inventory.splice(at,1);const dir=reactor.suggestDirection(index,id),old=reactor.removeUnit(index);if(old)inventory.push(old.id,...(DEMO&&old.mk===2?[old.id]:[]));reactor.place(index,id,dir);reactor.orientDeployed(index);selectOnly(index);selectedStock=null;relayPlacement=null;renderAll();save();tone(320,.06,'sine',.04);if(D.byId[id].directional)toast(D.byId[id].name+' 已自动朝'+['右','下','左','上'][reactor.cells[index].dir]+'，可双击调整。');
}
// 【修复 2026-11-28 R04】快捷键被阶段 / 选中状态拦截时给出明确反馈。
function rotateSelected(){
  if(reactor.state!=='planning'){
    toast(reactor.state==='running'?(paused?'当前反应已暂停；暂停不等于构筑，请完成本轮后再旋转。':'反应运行中不能旋转，请完成本轮后再调整。'):'请进入构筑阶段后再旋转。');return false;
  }
  if(selectedStock){toast('请先把仓库模块部署到棋盘，再选中它双击模块旋转。');return false;}
  if(selected<0||!reactor.cells[selected]){toast('请先点击棋盘上的模块，再双击模块旋转。');return false;}
  if(!reactor.rotate(selected))return false;
  renderBoard();inspect();save();return true;
}
function reclaim(index){const old=reactor.removeUnit(index);if(!old)return;inventory.push(old.id,...(DEMO&&old.mk===2?[old.id]:[]));multiSelection.clear();selected=-1;renderAll();save();}
function renderBoardSelection(){$$('button[data-cell]').forEach(b=>{const active=multiSelection.has(+b.dataset.cell);b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active));b.classList.toggle('relay-entry-preview',relayPlacement?.entry===+b.dataset.cell);});$('board').classList.toggle('deploy-mode',!!selectedStock);$('multi-selection-status').textContent=relayPlacement?'中继入口已选 · 请点另一个空格放出口 · Esc 取消':multiSelection.size>1?'已选 '+multiSelection.size+' 个模块 · 拖动任一选中模块整体移动':'空白处按住拖动框选 · 双击 / 双轻点旋转 · Esc 取消';}
function inspect(){const c=selected>=0?reactor.cells[selected]:null,m=D.byId[selectedStock||(c&&c.id)||'M04'];$('inspect-id').textContent=m.id;$('inspect-icon').innerHTML=moduleIcon(m.id);$('inspect-icon').style.color=m.color;$('inspect-icon').style.borderColor=m.color+'45';$('inspect-name').textContent=m.name;$('inspect-rarity').textContent=D.rarity[m.rarity]+' · '+({emitter:'脉冲发射',multiply:'数值增强',add:'数值增强',collector:'能量收集',cooler:'环境冷却',aura:'邻接光环'}[m.kind]||'流控模块');$('inspect-desc').textContent=m.desc+(c&&m.kind==='emitter'&&reactor.state==='planning'&&reactor.planningAnalysis?.emitters.get(selected)?.reachable===false?' 【预检：超出移动寿命或方向未接通；续航器／寿命天赋／中继可延长有效链路】':'');renderBallistics();$('inspect-heat').textContent=`+${m.heat} / 次`;$('rotate-button').disabled=!c||reactor.state!=='planning';$('remove-button').disabled=!c||reactor.state!=='planning';renderInspectHint();}
function renderInspectHint(){const c=selected>=0?reactor.cells[selected]:null;$('inspect-hint').textContent=relayPlacement?'中继入口已选 · 再点空格放出口 · Esc 取消':selectedStock?'已选中 · 点击棋盘任意格部署':c?`${String.fromCharCode(65+Math.floor(selected/reactor.size))}${selected%reactor.size+1}${c.id==='M16'?' · '+(c.relayRole==='in'?'入口':'出口')+' #'+c.relayId:''} · 朝向 ${['右','下','左','上'][c.dir]} · ${reactor.state==='planning'?'可移动 / 旋转':reactor.state==='running'?(paused?'已暂停 · 完成本轮后可旋转':'运行中 · 完成本轮后可旋转'):'构筑阶段才能旋转'}`:'点击模块查看信息，选择仓库模块后部署。';}
function renderBallistics(){
  const c=selectedStock?null:reactor.cells[selected],m=D.byId[selectedStock||(c&&c.id)||'M04'],el=$('inspect-ballistics');
  el.hidden=m.kind!=='emitter';if(el.hidden)return;
  const count=D.emitterDirections(m.id,c?c.dir:0,reactor.bonuses.echo).length,busy=c?c.barrels.filter(b=>b.active>0).length:0;
  el.textContent='炮管 '+busy+' / '+count+' 在途 · 每管 '+reactor.flightCapacity()+' 批容量 · 间隔 '+(D.rules.emissionInterval*4/m.speed/Math.pow(1.2,reactor.upgrades.tempo)).toFixed(2)+' 秒 · 球速 '+m.speed+' 格/秒';
}
function renderEngineering(){
  $('engineering-points').textContent=fmt(reactor.scrap);
  $('engineering-income').textContent='达标 +'+D.rules.roundScrap+' · 完成率 '+Math.round(D.rules.overflowScrapRatio*100)+'% 再 +1';
  $('engineering-summary').textContent='仅本局：算力 ×'+Math.pow(1.35,reactor.upgrades.power).toFixed(2)+' · 节拍 ×'+Math.pow(1.2,reactor.upgrades.tempo).toFixed(2)+' · 每炮管 '+reactor.flightCapacity()+' 批容量';
  $('engineering-upgrades').innerHTML=D.engineering.map(u=>{const level=reactor.upgrades[u.id],cost=reactor.engineeringCost(u.id);return '<button class="engineering-upgrade" data-engineering="'+u.id+'" '+(reactor.state!=='planning'||level>=u.max||reactor.scrap<cost?'disabled':'')+'><strong>'+u.name+' <small>'+level+'/'+u.max+'</small></strong><span>'+u.desc+'</span><em>'+(level>=u.max?'已满级':cost+' 工程点')+'</em></button>';}).join('');
  $$('[data-engineering]').forEach(b=>b.onclick=()=>{if(!reactor.upgrade(b.dataset.engineering))return;renderAll();save();toast('工程升级已生效：旧瓶颈正在被击穿。局内升级不会跨局继承。');});
}
function renderForecast(){
  $('engineering-points').textContent=fmt(reactor.scrap);
  const t=reactor.telemetry(),run=reactor.state==='running',quota=reactor.targetQuota??D.quota(reactor.round);
  $('output-rate').textContent=run&&t.ready?fmt(t.rate)+'/秒':'—';
  $('output-forecast').textContent=run?(t.ready?fmt(t.projected)+(t.projected>=quota?' · 预计够用':' · 预计不足'):'采样中…'):'运行后估算';
  const coord=i=>String.fromCharCode(65+Math.floor(i/reactor.size))+(i%reactor.size+1);
  let hint='先接通收集器，再用加法、倍增和共享支援组织加工链。';
  if(run){hint=t.heat>=D.rules.overheat*.85?'热点 '+coord(t.hottest)+' · 即将熔断，冷却或松开超频':t.budgetLost?'移动寿命耗尽：寿命天赋、续航器或中继可延长链路':t.saturated?'在途容量拥堵：用磁轨、中继缩短运输，或升级并行调度':t.ready&&t.projected<quota?'产能缺口约 '+fmt(Math.max(0,quota-t.projected))+'；可短时超频，但产热 ×'+D.rules.fieldHeatMultiplier:'稳定运行；溢出达 '+Math.round(D.rules.overflowScrapRatio*100)+'% 可多拿 1 工程点';if(t.stored>0)hint+=' · 黑洞蓄能 '+fmt(t.stored)+' 尚未计入估算';}
  else if(reactor.state==='planning'&&reactor.planningAnalysis&&[...reactor.planningAnalysis.emitters.values()].some(e=>!e.reachable))hint='有发射器尚未接通：基础转向免费，试试折线、分支与跨区连接。';
  $('bottleneck-hint').textContent=hint;
  $('risk-hint').textContent='超频：节拍与球速 ×'+D.rules.fieldSpeed+' / 每次加工数值 ×'+D.rules.fieldValue+' / 产热 ×'+D.rules.fieldHeatMultiplier+'。预计产能基于近 2 秒，不保证最终得分。';
  $('bottleneck-hint').classList.toggle('danger',run&&t.heat>=D.rules.overheat*.85);
  $$('[data-engineering]').forEach(b=>{const u=D.engineering.find(u=>u.id===b.dataset.engineering);b.disabled=reactor.state!=='planning'||reactor.upgrades[u.id]>=u.max||reactor.scrap<reactor.engineeringCost(u.id);});
}
function stableResolve(){if(reactor.state!=='planning')return toast('请在构筑阶段使用稳定轮速通。');if(!bonuses(meta.talents,meta.cores).stableSkip&&!reactor.testRun)return toast('在自动化分支解锁稳定轮速通。');const layout={size:reactor.size,cells:reactor.cells.map(c=>reactor.cellRecord(c)),bonuses:{...reactor.bonuses},upgrades:{...reactor.upgrades},scrap:reactor.scrap,round:reactor.round};const score=DEMO&&!reactor.testRun?(()=>{const r=Demo.restore(reactor.snapshot(),reactor.bonuses);r.start();r.resolve();return r.score;})():C.forecast(layout,reactor.seed);if(score<D.quota(reactor.round)*1.3)return toast('本轮预演不足130%指标，建议正常运行并手动操作。');launch(true);}
function renderAll(){renderDemo();renderInventory();renderBoard();inspect();renderEngineering();updateHUD();renderSettings();}
function updateHUD(){if(!reactor)return;if($('round-total'))$('round-total').textContent='/ '+roundLimit();if(DEMO)updateDemoHUD();const run=reactor.state==='running',passed=reactor.score>=(reactor.targetQuota??D.quota(reactor.round));$('score').textContent=fmt(reactor.score);$('quota').textContent=fmt(reactor.state==='result'?reactor.targetQuota??D.quota(reactor.round):D.quota(reactor.round));$('quota-bar').style.width=Math.min(100,reactor.score/(reactor.state==='result'?reactor.targetQuota??D.quota(reactor.round):D.quota(reactor.round))*100)+'%';$('timer').innerHTML=Math.max(0,reactor.duration()-reactor.elapsed).toFixed(2)+'<small>s</small>';$('round-number').textContent=String(reactor.round).padStart(2,'0');$('state-label').textContent=run?(paused?'已暂停':'运行中'):reactor.state==='result'?'已结束':'待机';$('board-state').textContent=run?(paused?'SIMULATION PAUSED':holding?'GRAVITY FIELD ACTIVE':'REACTOR ONLINE'):reactor.state==='result'?'SEQUENCE COMPLETE':'SYSTEM READY';$('system-status').textContent=run?(passed?'指标已达成':paused?'模拟已暂停':'链式反应中'):reactor.state==='result'?'本轮已结算':'等待点火';$('system-sub').textContent=run?'能量脉冲正在网格中流动':'所有子系统已就绪';const s=reactor.stats||{};$('capacity-wait').textContent=(s.capacityWait||0).toFixed(2)+'秒';$('life-loss').textContent=(s.budgetLost||0)+' / '+(s.transportLost||0);$('orb-initial-steps').textContent=Math.min(32,Math.floor(D.rules.initialLife+reactor.bonuses.life))+(reactor.simulation.stepLife?' 步':' 点');const layout=meta.firstRoundLayout;$('layout-memory-status').textContent=layout?'已记录首轮布局 · 重开自动恢复':'首轮启动后记录布局 · 重开自动恢复';$('fire-count').textContent=fmt(s.fired||0);const emitters=reactor.cells.filter(c=>c&&D.byId[c.id].kind==='emitter'),barrelCount=emitters.reduce((sum,c)=>sum+D.emitterDirections(c.id,c.dir,reactor.bonuses.echo).length,0),busyBarrels=emitters.reduce((sum,c)=>sum+c.barrels.filter(b=>b.active>0).length,0);$('barrel-count').textContent=busyBarrels+' / '+barrelCount;renderBallistics();renderInspectHint();$('trigger-count').textContent=fmt(s.triggered||0);$('collect-count').textContent=fmt(s.collected||0);$('peak-value').textContent=fmt(s.peak||0);$('overheat-count').textContent=s.overheated||0;const heat=Math.max(0,...reactor.cells.filter(Boolean).map(c=>c.heat));$('heat-value').innerHTML=Math.floor(heat)+'<small> / '+D.rules.overheat+'</small>';$('heat-bar').style.width=Math.min(100,heat/D.rules.overheat*100)+'%';$('heat-bar').style.background=heat>D.rules.overheat*.85?'#ff8068':'#ffc078';$('energy-value').textContent=Math.floor(reactor.energy)+'%';$('energy-bar').style.width=reactor.energy+'%';$('live-orbs').textContent=String(reactor.orbs.length).padStart(2,'0')+' ACTIVE PULSES';$('dm-count').textContent=fmt(meta.dm);$('dm-estimate').textContent=reactor.testRun?'测试不发放':'+'+fmt(D.darkMatter(reactor.totalScore+(run?reactor.score:0),reactor.cleared));const launch=$('launch-button');launch.disabled=reactor.state==='result';launch.classList.toggle('running',run);launch.innerHTML=run?`<span>${paused?'▶':'Ⅱ'}</span> ${paused?'继续反应':'反应进行中'} <kbd>SPACE</kbd>`:'<span>▶</span> 启动反应堆 <kbd>SPACE</kbd>';$('pause-button').hidden=!run;$('pause-button').textContent=paused?'▶':'Ⅱ';$('chamber').classList.toggle('running',run);$('board').classList.toggle('field-active',run&&!!reactor.field&&reactor.energy>0);$('starter-button').disabled=run||reactor.state==='result';$('cheat-button').disabled=reactor.state!=='planning';$('exit-cheat-test').hidden=!reactor.testRun;if(reactor.testRun)$('save-status').textContent='秘籍测试 · 原局存档保留';$('stable-skip').disabled=reactor.state!=='planning';$('stable-skip').textContent='稳定轮速通'+(bonuses(meta.talents,meta.cores).stableSkip?'':' ⌑');$('burst-duration').textContent='本轮 '+reactor.duration().toFixed(1)+'秒 · '+(D.rules.dynamicDuration?'按接通线路计算':'固定时长');renderForecast();renderBalanceStatus();$('talent-dot').style.display=meta.dm>0?'inline-block':'none';
  $$('button[data-cell]').forEach((b,i)=>{const c=reactor.cells[i];if(!c)return;b.classList.toggle('hot',c.heat>15);b.classList.toggle('overheated',c.cooldown>0);b.classList.toggle('pulse',c.flash>0&&!reduced);const bar=b.querySelector('.cell-heat div');if(bar)bar.style.width=c.heat+'%';});}
function renderSettings(){$('scientific-toggle').checked=meta.settings.scientific;$('sound-toggle').classList.toggle('on',meta.settings.sound);$('sound-toggle').title=meta.settings.sound?'关闭音效':'开启音效';$('sound-toggle').setAttribute('aria-label',$('sound-toggle').title);const b=reactor.testRun?reactor.bonuses:bonuses(meta.talents,meta.cores);$('speed5').innerHTML='5×'+(b.speed5?'':' <small>⌑</small>');$('instant-button').innerHTML='瞬时'+(b.instant?'':' <small>⌑</small>');}
function launch(instant=false){if(relayPlacement)return toast('请先放置中继出口，或按 Esc 取消中继部署。');reactor.refreshPlanning();lastTouchTap=null;releasePointer();multiSelection.clear();if(reactor.state==='ended'){newRun();return;}if(reactor.state==='running'){if(instant){releasePointer();reactor.resolve();handleEnd();}else{paused=!paused;releasePointer();accumulator=0;updateHUD();}return;}if(reactor.state!=='planning')return;save();if(DEMO&&!reactor.testRun)reactor.previousGhost=meta.ghosts?.[reactor.round]||null;if(!reactor.start())return toast('至少需要一个发射器和一个核心收集器。');if(reactor.round===1){rememberFirstRoundLayout();save();}selectedStock=null;paused=false;rewardHandled=false;accumulator=0;particles=[];floats=[];expiryBursts.clear();renderInventory();renderBoard();inspect();tone(120,.2,'triangle',.08);if(instant){reactor.resolve();handleEnd();}updateHUD();}
// R11：所有轮次及刷新统一按加权池抽取，首轮不再使用排除折射板的固定列表。
function rewardChoices(){return D.drawRewards(()=>reactor.random(),reactor.round,!!(reactor.testRun?reactor.bonuses:bonuses(meta.talents)).rare,D.rewardContext(reactor));}
function handleEnd(){if(DEMO&&reactor.state==='result'&&!rewardHandled&&!reactor.testRun){meta.bestRound=Math.max(meta.bestRound||0,reactor.cleared);meta.mechanismUse=meta.mechanismUse||{foundation:0,mark:0,protocol:0,structure:0};for(const [key,stat]of [['foundation','foundationHits'],['mark','markHits'],['protocol','protocolCollections'],['structure','structureCollections']])meta.mechanismUse[key]+=reactor.stats[stat]||0;const key=String(reactor.round);meta.ghosts=meta.ghosts||{};meta.ghosts[key]={score:reactor.score,duration:reactor.duration(),elapsed:reactor.elapsed,reachedAt:reactor.demoReachedAt};if(reactor.passed&&!meta.teaching){meta.teaching=true;meta.dm+=6;toast('首次达标：一次性6暗物质已到账，可解锁基础算力、6×6与双联物资；以后不重复发放。');}}if(rewardHandled||reactor.state!=='result')return;rewardHandled=true;holding=false;releasePointer();if(reactor.passed&&reactor.round<roundLimit()){pending={choices:rewardChoices(),refresh:1};save();showReward();}else finishRun(reactor.passed&&reactor.round===roundLimit());updateHUD();}
function resultHeader(won,title,subtitle){return `<div class="result-header ${won?'':'failed'}"><div class="result-mark">${won?'✧':'⌁'}</div><div><span class="eyebrow">SEQUENCE ${String(reactor.round).padStart(2,'0')} / ${won?'QUOTA EXCEEDED':'REACTOR OFFLINE'}</span><h2>${title}</h2><p>${subtitle}</p></div></div>`;}
function resultStats(){return `<div class="result-stats"><div><span>本轮产能</span><b>${fmt(reactor.score)}</b></div><div><span>目标指标</span><b>${fmt(reactor.state==='result'?reactor.targetQuota??D.quota(reactor.round):D.quota(reactor.round))}</b></div><div><span>指标完成率</span><b>${Math.floor(reactor.score/(reactor.state==='result'?reactor.targetQuota??D.quota(reactor.round):D.quota(reactor.round))*100)}%</b></div></div>`;}
function chooseReward(id=null){
  if(reactor.state!=='result'||!pending||id!==null&&!pending.choices.includes(id)||!reactor.nextRound())return false;
  if(id)inventory.push(id);else reactor.scrap+=D.rules.rewardScrap;
  if(DEMO)delete reactor.previousGhost;pending=null;applyQueuedBalance();applyTalentUpgrades();rewardHandled=false;selectedStock=id;selected=-1;multiSelection.clear();$('result-dialog').close();particles=[];floats=[];expiryBursts.clear();renderAll();save();toast(id?'蓝图已入库；工程点可在构筑时升级机器。':'已将本次蓝图兑换为 '+D.rules.rewardScrap+' 工程点，可直接升级机器。');return true;
}
function showReward(){const content=$('result-content');content.innerHTML=resultHeader(true,'链式反应，成功。','扩展线路或改造机器：本轮获得 '+(reactor.stats.engineeringGranted||0)+' 工程点，当前共 '+reactor.scrap+' 点。')+resultStats()+`<div class="reward-label"><h3>截获新蓝图 <span class="muted small">/ 三选一</span></h3><button id="refresh-rewards" ${pending.refresh?'':'disabled'}>↻ 刷新 ${pending.refresh}/1</button></div><div class="reward-grid">${pending.choices.map(id=>{const m=D.byId[id];return `<button class="reward-card" style="--module-color:${m.color}" data-reward="${id}"><span>${m.id} / ${D.rarity[m.rarity]}${id==='M16'?' · 一件 / 两端':''}</span>${moduleIcon(id)}<h3>${m.name}</h3><p>${m.desc}</p>${D.rewardFactor(id,D.rewardContext(reactor))>1?'<small class="reward-fit">适配当前盘面：'+(id==='M17'?'寿命损失': ['M11','M15'].includes(id)?'热负载':id==='M14'?'补充分支收集':'拓展／强化线路')+'</small>':''}<em>选择蓝图 ↗</em></button>`;}).join('')}</div><div class="reward-salvage"><button id="salvage-reward" class="secondary-button">不适合当前构筑？兑换 ${D.rules.rewardScrap} 工程点</button><span>基础转向不占奖励；优先提供拓展线路与增强产能的选择。</span></div><div class="result-bottom"><span>盘面将保留 · 第 ${reactor.round+1} 轮指标 ${fmt(D.quota(reactor.round+1))} · 奖励参考当前热负载／线路</span><button class="text-button" id="extract-reward">提取暗物质并撤离 ↗</button></div>`;
  $$('[data-reward]').forEach(b=>b.onclick=()=>chooseReward(b.dataset.reward));$('salvage-reward').onclick=()=>chooseReward();$('refresh-rewards').onclick=()=>{if(reactor.state!=='result'||!pending?.refresh)return;pending.choices=rewardChoices();pending.refresh--;save();showReward();};$('extract-reward').onclick=()=>finishRun(false,true);if(!$('result-dialog').open)$('result-dialog').showModal();tone(640,.18,'triangle',.07);}
function finishRun(won=false,extract=false){if(reactor.state==='ended')return;const award=reactor.testRun?0:D.darkMatter(reactor.totalScore,reactor.cleared);if(!reactor.testRun){meta.dm+=award;meta.best=Math.max(meta.best,reactor.totalScore);if(won){meta.won=true;if(DEMO)meta.demoWon=true;}}pending=null;reactor.state='ended';save();updateHUD();$('result-content').innerHTML=resultHeader(won||extract,won?(DEMO?'Demo终战：核心点火成功。':'超频核心，完全觉醒。'):extract?'安全撤离，数据已回收。':'反应停机，不是终点。',reactor.testRun?'参考测试结束：不发放暗物质，不记录通关；退出测试恢复原局。':won?(DEMO?'已完成第8轮独立终战，成长与存档保留。奇点之门、9～12轮与唯一跃迁为正式版后续规划。':'已完成全部 12 轮，能量链路突破临界。'):'将本次收获投入天赋网络，下一局从更强的起点出发。')+resultStats()+`<div class="result-stats"><div><span>累计产能</span><b>${fmt(reactor.totalScore)}</b></div><div><span>已完成轮次</span><b>${reactor.cleared} / ${roundLimit()}</b></div><div><span>回收暗物质</span><b>+${fmt(award)}</b></div></div><p class="end-note">${award?'推荐解锁基础算力、启动物资或自动散热。所有升级会被保存。':'试试把质能加法器放在发射器与收集器之间。每颗脉冲都将得到 +12。'}</p><div class="end-actions"><button id="restart-run" class="secondary-button">再次启动</button><button id="open-talents-result" class="primary-button">进入神经网络 ↗</button>${won&&!DEMO&&!reactor.testRun&&bonuses(meta.talents).prestige?'<button id="prestige-button" class="secondary-button">奇点跃迁 ✧</button>':''}</div>`;$('restart-run').onclick=newRun;$('open-talents-result').onclick=()=>{$('result-dialog').close();setView('talents');};if($('prestige-button'))$('prestige-button').onclick=performPrestige;if(!$('result-dialog').open)$('result-dialog').showModal();}
function renderTalents(){const branches={grid:['网格与结构','STRUCTURE / SPACE','#65d9ff'],power:['数值与爆发','COMPUTATION / OUTPUT','#bded82'],auto:['自动化与流控','AUTOMATION / TIME','#ffc078'],singularity:['奇点与跃迁','SINGULARITY / BEYOND','#b7a0ff']};$('talent-dm').textContent=fmt(meta.dm);$('talent-prestige-button').hidden=!(!DEMO&&meta.won&&meta.talents.includes('prestige'));$('talent-prestige-button').disabled=reactor.state!=='ended';$('talent-application-status').textContent=reactor.state==='running'?'本轮继续使用启动时的模拟参数，新购买的算力 / 结构 / 自动化会在下次构筑生效；倍速、奖励权重即时可用。':reactor.state==='ended'?'本局已结束。棋盘扩建已显示，开启新局使用全部已购升级；已解锁跃迁可在此执行。':'当前棋盘已应用已购天赋。扩建保留坐标，启动模块每局只发放一次。';const b=bonuses(meta.talents,meta.cores);$('talent-summary').innerHTML=`<span>基础算力<b>×${b.power.toFixed(1)}</b></span><span>网格规模<b>${b.grid}×${b.grid}</b></span><span>移动寿命<b>${D.rules.initialLife+b.life} 步</b></span><span>暴击概率<b>${Math.round(b.crit*100)}%</b></span><span>奇点核心<b>${meta.cores}</b></span><span>节点解锁<b>${meta.talents.length}/${D.talents.length}</b></span>`;$('talent-tree').innerHTML=Object.entries(branches).map(([branch,[name,sub,color]])=>`<section class="talent-branch" style="--branch-color:${color}"><h2>${name}</h2><p>${sub}</p><p class="branch-order">↓ 从上到下依次连接 · 前置须全部满足</p>${D.talents.filter(t=>t.branch===branch).map(t=>{const exclusive=DEMO&&['grid3','transport','prestige'].includes(t.id),owned=meta.talents.includes(t.id),ready=t.requires.every(id=>meta.talents.includes(id)),winLocked=t.id==='prestige'&&!meta.won;return `<button class="talent-node ${exclusive?'locked':owned?'owned':!ready||winLocked?'locked':meta.dm>=t.cost?'available':''}" data-talent="${t.id}" aria-disabled="${exclusive||owned||!ready||winLocked}" aria-label="${t.name}，${t.desc}，${t.cost}暗物质${owned?'，已解锁':''}"><span class="node-symbol">${exclusive?'⌑':owned?'✓':!ready||winLocked?'⌑':'+'}</span><span><strong>${t.name}</strong><small>${t.desc}</small><em>${exclusive?(owned?'正式版记录保留 · Demo不生效':'正式版规划 · Demo不可购买'):owned?talentState(t):winLocked?'需要通关 12 轮':!ready?'需要 '+t.requires.filter(id=>!meta.talents.includes(id)).map(id=>D.talents.find(t=>t.id===id).name).join('、'):(DEMO&&((t.id==='speed5'&&meta.teaching)||(['instant','stableSkip'].includes(t.id)&&(meta.bestRound||0)>=3))?'Demo已提前开放；购买仅连接后续前置 · ':'')+'✧ '+t.cost+' 暗物质'}</em></span></button>`;}).join('')}</section>`).join('');$$('[data-talent]').forEach(btn=>btn.onclick=()=>{const t=D.talents.find(t=>t.id===btn.dataset.talent);if(DEMO&&['grid3','transport','prestige'].includes(t.id))return toast('此节点属于正式版规划。');if(meta.talents.includes(t.id))return;if(!t.requires.every(id=>meta.talents.includes(id)))return toast('请依次连接前置天赋：'+t.requires.filter(id=>!meta.talents.includes(id)).map(id=>D.talents.find(t=>t.id===id).name).join('、')+'。');if(t.id==='prestige'&&!meta.won)return toast('需要先完成 12 轮挑战。');if(meta.dm<t.cost)return toast('暗物质不足。结束一局后带回更多资源。');meta.dm-=t.cost;meta.talents.push(t.id);applyTalentUpgrades();save();renderAll();renderTalents();tone(520,.12,'sine',.06);toast(t.name+' 已连接 · '+talentState(t)+'。');});}
function renderCodex(){$('codex-grid').innerHTML=D.modules.map(m=>`<article class="codex-card" style="--module-color:${m.color}"><div class="codex-top"><span>${m.id} / BLUEPRINT</span><span>${D.rarity[m.rarity]}</span></div>${moduleIcon(m.id)}<h2>${m.name}</h2><p>${m.desc}</p><div class="codex-heat">HEAT +${m.heat} / 1×1 GRID</div></article>`).join('');}
function tone(freq,duration=.1,type='sine',gain=.035){if(!meta.settings.sound)return;try{if(!audio)audio=new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();const osc=audio.createOscillator(),g=audio.createGain();osc.type=type;osc.frequency.setValueAtTime(freq,audio.currentTime);g.gain.setValueAtTime(gain,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);osc.connect(g);g.connect(audio.destination);osc.start();osc.stop(audio.currentTime+duration);}catch{}}
function resizeCanvas(){const r=$('board').getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);if(r.width===0)return;canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);}
new ResizeObserver(resizeCanvas).observe($('board'));
function consumeEvents(){for(const e of reactor.events){if(e.type==='orbExpired'){expiryBursts.add(e);continue;}if(e.index<0)continue;const x=e.index%reactor.size+.5,y=Math.floor(e.index/reactor.size)+.5;if(e.type==='score'){if(floats.length<35)floats.push({x,y,value:e.value,life:1});const now=performance.now();if(now-lastSound>65){tone(350*Math.min(2.4,.8+(reactor.stats.collected||0)*.03),.08,'sine',.03);lastSound=now;}}if(!reduced&&['score','cool','overheat','burst','protected','teleport'].includes(e.type)){const color=e.type==='cool'?'#65d9ff':e.type==='overheat'?'#ff8068':e.type==='teleport'?'#b7a0ff':'#bded82';for(let i=0;i<7&&particles.length<220;i++){const angle=Math.random()*Math.PI*2;particles.push({x,y,vx:Math.cos(angle)*(1+Math.random()),vy:Math.sin(angle)*(1+Math.random()),life:.4+Math.random()*.3,color});}}}reactor.events.length=0;}
function draw(dt){const w=canvas.clientWidth;if(!w||!reactor)return;const cell=w/reactor.size;ctx.clearRect(0,0,w,w);
  if(reactor.state==='planning'){ctx.save();ctx.strokeStyle='#65d9ff35';ctx.lineWidth=1;ctx.setLineDash([3,7]);for(const edge of reactor.planningAnalysis?.edges||[]){ctx.beginPath();ctx.moveTo((edge.from%reactor.size+.5)*cell,(Math.floor(edge.from/reactor.size)+.5)*cell);ctx.lineTo((edge.to%reactor.size+.5)*cell,(Math.floor(edge.to/reactor.size)+.5)*cell);ctx.stroke();}ctx.restore();}
  if(reactor.state==='running'||reactor.state==='result'){ctx.save();ctx.globalCompositeOperation='lighter';for(const o of reactor.orbs){const dir=DIR[o.dir];orbPosition(o,orbPoint);const x=orbPoint.x*cell,y=orbPoint.y*cell;const color=o.value>=1000?'#b7a0ff':o.value>=50?'#bded82':'#65d9ff';ctx.strokeStyle=color+'70';ctx.lineWidth=o.value>=100?2.3:1.4;ctx.beginPath();ctx.moveTo(x-dir[0]*cell*.22,y-dir[1]*cell*.22);ctx.lineTo(x,y);ctx.stroke();ctx.fillStyle=color;ctx.shadowBlur=reduced?0:9;ctx.shadowColor=color;ctx.beginPath();ctx.arc(x,y,o.value>=100?3.3:2.4,0,Math.PI*2);ctx.fill();}ctx.restore();}
  expiryBursts.update(dt);expiryBursts.draw(ctx,cell,reduced);
  // R18：范围属于必要操作反馈，不是新增装饰动效。
  if(reactor.state==='running')window.HyperFieldView.draw(ctx,reactor.field,reactor.energy,cell,D.rules.fieldRadius);
  for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;ctx.globalAlpha=Math.max(0,p.life*1.5);ctx.fillStyle=p.color;ctx.fillRect(p.x*cell,p.y*cell,2,2);if(p.life<=0)particles.splice(i,1);}ctx.globalAlpha=1;
  for(let i=floats.length-1;i>=0;i--){const f=floats[i];f.life-=dt;f.y-=dt*.45;ctx.globalAlpha=Math.min(1,Math.max(0,f.life*2));ctx.fillStyle='#d4f6ac';ctx.font='11px Consolas,monospace';ctx.textAlign='center';ctx.fillText('+'+fmt(f.value),f.x*cell,f.y*cell-14);if(f.life<=0)floats.splice(i,1);}ctx.globalAlpha=1;
}
function frame(time){const real=lastTime?Math.min(.1,(time-lastTime)/1000):0;lastTime=time;frameMs=real;if(reactor&&reactor.state==='running'&&!paused){accumulator+=real*speed;while(accumulator>=STEP&&reactor.state==='running'){reactor.tick(STEP);accumulator-=STEP;}consumeEvents();if(reactor.state==='result')handleEnd();}uiClock+=real;if(uiClock>=.06){uiClock=0;updateHUD();}draw(paused?0:real);saveClock+=real;if(saveClock>8&&reactor.state==='planning'){saveClock=0;save();}requestAnimationFrame(frame);}
// 【修改 2026-11-28 R10】空格框选与原生多模块拖拽分别处理。
function boardPoint(e){const r=$('board').getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*reactor.size,y:(e.clientY-r.top)/r.height*reactor.size};}
function updateSelectionBox(e){
  const g=selectionGesture;if(!g||g.id!==e.pointerId)return;
  g.end=boardPoint(e);if(Math.hypot(e.clientX-g.clientX,e.clientY-g.clientY)>4)g.active=true;
  const box=$('selection-box');box.hidden=!g.active;box.style.left=Math.max(0,Math.min(g.start.x,g.end.x))/reactor.size*100+'%';box.style.top=Math.max(0,Math.min(g.start.y,g.end.y))/reactor.size*100+'%';box.style.width=(Math.min(reactor.size,Math.max(g.start.x,g.end.x))-Math.max(0,Math.min(g.start.x,g.end.x)))/reactor.size*100+'%';box.style.height=(Math.min(reactor.size,Math.max(g.start.y,g.end.y))-Math.max(0,Math.min(g.start.y,g.end.y)))/reactor.size*100+'%';
}
function finishSelection(e){
  const g=selectionGesture;if(!g||g.id!==e.pointerId)return false;updateSelectionBox(e);selectionGesture=null;$('selection-box').hidden=true;
  if(g.active){
    multiSelection.clear();const left=Math.min(g.start.x,g.end.x),right=Math.max(g.start.x,g.end.x),top=Math.min(g.start.y,g.end.y),bottom=Math.max(g.start.y,g.end.y);
    reactor.cells.forEach((c,i)=>{const x=i%reactor.size+.5,y=Math.floor(i/reactor.size)+.5;if(c&&x>=left&&x<=right&&y>=top&&y<=bottom)multiSelection.add(i);});
    selected=multiSelection.size?[...multiSelection][0]:-1;suppressBoardClick=true;renderBoardSelection();inspect();
  }else{selectOnly(-1);renderBoardSelection();inspect();}
  if(g.touch){suppressBoardClick=false;suppressTouchUntil=Date.now()+600;lastTouchTap=null;}releasePointer();return true;
}
function previewGroupMove(index){
  const from=dragFrom.cell,dx=index%reactor.size-from%reactor.size,dy=Math.floor(index/reactor.size)-Math.floor(from/reactor.size),targets=reactor.groupTargets(dragFrom.group,dx,dy);
  groupPreview={targets:targets||dragFrom.group.map(i=>(Math.floor(i/reactor.size)+dy)*reactor.size+i%reactor.size+dx),valid:!!targets};renderGroupPreview();
  $('group-move-hint').textContent=targets?'松开完成整体移动':'目标越界或被未选模块占用 · 原布局保留';
}
function renderGroupPreview(){$$('button[data-cell]').forEach(b=>{const hit=groupPreview?.targets.includes(+b.dataset.cell);b.classList.toggle('group-target',!!hit&&groupPreview.valid);b.classList.toggle('group-blocked',!!hit&&!groupPreview.valid);});}
function finishGroupMove(index){
  const from=dragFrom.cell,dx=index%reactor.size-from%reactor.size,dy=Math.floor(index/reactor.size)-Math.floor(from/reactor.size),targets=reactor.moveGroup(dragFrom.group,dx,dy);
  if(!targets){toast('整体移动未完成：目标越界或被未选中的模块占用。');return;}
  multiSelection=new Set(targets);selected=index;renderAll();save();toast('已整体移动 '+targets.length+' 个模块，相对位置保留，'+(D.rules.autoOrientOnDeploy?'朝向保持不变。':'已重新检测方向。'));
}
// 【修复 2026-11-29 R14】触摸不依赖原生 drag/drop 或 dblclick。
function isTouchCompatibilityEvent(e){return !!e&&Date.now()<suppressTouchUntil&&(e.detail>0||e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents);}
function finishBoardMove(index){
  if(reactor.state!=='planning'||!dragFrom?.group||!Number.isInteger(index)||index<0||index>=reactor.cells.length){toast('移动未完成：落点不在棋盘内。');return;}
  if(dragFrom.group.length>1){finishGroupMove(index);return;}
  const from=dragFrom.cell;if(from!==index){const tmp=reactor.cells[index];reactor.cells[index]=reactor.cells[from];reactor.cells[from]=tmp;selectOnly(index);renderAll();save();}
}
function pointIndex(point){const x=Math.floor(point.x),y=Math.floor(point.y);return x>=0&&y>=0&&x<reactor.size&&y<reactor.size?y*reactor.size+x:-1;}
function updateTouchMove(e){
  const g=touchGesture;if(!g||g.id!==e.pointerId)return;
  if(Math.hypot(e.clientX-g.clientX,e.clientY-g.clientY)>6&&g.mode!=='deploy'){
    if(!g.moved){g.moved=true;lastTouchTap=null;if(!multiSelection.has(g.index))selectOnly(g.index);selected=g.index;dragFrom={cell:g.index,group:[...multiSelection]};renderBoardSelection();}
    const index=pointIndex(boardPoint(e));
    if(index<0){groupPreview={targets:[],valid:false};renderGroupPreview();$('group-move-hint').textContent='目标越界 · 原布局保留';}
    else if(dragFrom.group.length>1)previewGroupMove(index);
    else{groupPreview={targets:[index],valid:true};renderGroupPreview();$('group-move-hint').textContent='松开移动模块（占用格会交换）';}
  }
}
function finishTouch(e){
  const g=touchGesture;if(!g||g.id!==e.pointerId)return false;
  updateTouchMove(e);touchGesture=null;const now=Date.now();suppressTouchUntil=now+600;suppressBoardClick=false;
  if(g.moved){finishBoardMove(pointIndex(boardPoint(e)));clearDrag();lastTouchTap=null;}
  else if(Math.hypot(e.clientX-g.clientX,e.clientY-g.clientY)<=6){
    const tapped=lastTouchTap;lastTouchTap=null;
    if(g.mode!=='deploy'&&tapped&&tapped.index===g.index&&now-tapped.time<=350&&Math.hypot(e.clientX-tapped.x,e.clientY-tapped.y)<=20)doubleClickCell(g.index);
    else{const deploying=!!selectedStock;clickCell(g.index);if(!deploying&&reactor.cells[g.index])lastTouchTap={index:g.index,time:now,x:e.clientX,y:e.clientY};}
  }else lastTouchTap=null;
  releasePointer();return true;
}
function cancelActiveGesture(e){if(pointer===null||e.pointerId!==pointer)return;lastTouchTap=null;if(touchGesture)clearDrag();releasePointer();}
function releasePointer(){const id=pointer;coolingTap=null;touchGesture=null;selectionGesture=null;$('selection-box').hidden=true;holding=false;pointer=null;if(reactor){reactor.field=null;reactor.manualField=false;reactor.hover=-1;}if(id!==null&&$('board').hasPointerCapture&&$('board').hasPointerCapture(id))$('board').releasePointerCapture(id);}
$('board').onpointerdown=e=>{
  if(e.button!==0||e.isPrimary===false||holding||selectionGesture||touchGesture||view!=='reactor'||$('result-dialog').open||$('help-dialog').open||$('cheat-dialog').open)return;
  suppressBoardClick=false;
  if(reactor.state==='planning'){
    if(dragFrom)return;const point=boardPoint(e),index=pointIndex(point);if(index<0)return;
    if(e.pointerType==='touch'){
      e.preventDefault();pointer=e.pointerId;suppressTouchUntil=Date.now()+600;$('board').setPointerCapture(e.pointerId);
      if(selectedStock||reactor.cells[index]){touchGesture={id:e.pointerId,index,mode:selectedStock?'deploy':'module',clientX:e.clientX,clientY:e.clientY,moved:false};return;}
      lastTouchTap=null;selectionGesture={id:e.pointerId,start:point,end:point,clientX:e.clientX,clientY:e.clientY,active:false,touch:true};return;
    }
    if(selectedStock||reactor.cells[index])return;
    e.preventDefault();pointer=e.pointerId;selectionGesture={id:e.pointerId,start:point,end:point,clientX:e.clientX,clientY:e.clientY,active:false};$('board').setPointerCapture(e.pointerId);return;
  }
  if(reactor.state!=='running'||paused)return;lastTouchTap=null;e.preventDefault();holding=true;pointer=e.pointerId;$('board').setPointerCapture(e.pointerId);setPointerField(e);if(e.pointerType==='touch'){suppressTouchUntil=Date.now()+600;coolingTap={id:e.pointerId,x:e.clientX,y:e.clientY,time:Date.now()};}
};
function setPointerField(e){if(holding&&e.pointerId!==pointer)return;const r=$('board').getBoundingClientRect();if(holding){reactor.manualField=true;reactor.field={x:(e.clientX-r.left)/r.width*reactor.size,y:(e.clientY-r.top)/r.height*reactor.size};}}
$('board').onpointermove=e=>{if(touchGesture){updateTouchMove(e);return;}if(selectionGesture){updateSelectionBox(e);return;}if(holding&&e.pointerId!==pointer)return;if(holding){if(coolingTap&&Math.hypot(e.clientX-coolingTap.x,e.clientY-coolingTap.y)>8)coolingTap=null;setPointerField(e);return;}if(reactor.state==='running'&&!paused&&e.pointerType!=='touch'){const r=$('board').getBoundingClientRect(),x=Math.floor((e.clientX-r.left)/r.width*reactor.size),y=Math.floor((e.clientY-r.top)/r.height*reactor.size);if(x>=0&&y>=0&&x<reactor.size&&y<reactor.size){const i=y*reactor.size+x;if(i!==reactor.hover){reactor.hover=i;reactor.coolHover(i);}}}};$('board').onpointerleave=()=>{reactor.hover=-1;if(!holding&&!selectionGesture&&!touchGesture)releasePointer();};const endPointer=e=>{if(pointer===null||e.pointerId===pointer)releasePointer();};$('board').onpointerup=e=>{if(!finishTouch(e)&&!finishSelection(e)){const tap=coolingTap&&coolingTap.id===e.pointerId&&Date.now()-coolingTap.time<250&&Math.hypot(e.clientX-coolingTap.x,e.clientY-coolingTap.y)<=8;const coolIndex=tap?pointIndex(boardPoint(e)):-1;if(e.pointerType==='touch')suppressTouchUntil=Date.now()+600;endPointer(e);if(coolIndex>=0&&reactor.state==='running'&&!paused)reactor.coolHover(coolIndex);}};$('board').onpointercancel=cancelActiveGesture;$('board').onlostpointercapture=cancelActiveGesture;window.addEventListener('blur',()=>{lastTouchTap=null;clearDrag();releasePointer();if(reactor.state==='running'){paused=true;accumulator=0;}});document.addEventListener('visibilitychange',()=>{if(document.hidden&&reactor.state==='running'){paused=true;lastTouchTap=null;clearDrag();releasePointer();accumulator=0;}});
$('talent-prestige-button').onclick=performPrestige;
$$('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));$$('[data-guide-view]').forEach(b=>b.onclick=()=>setView(b.dataset.guideView));$$('[data-guide-module]').forEach(el=>el.innerHTML=D.icon(el.dataset.guideModule));$('codex-link').onclick=()=>setView('codex');$('back-reactor').onclick=()=>setView('reactor');$('talents-link').onclick=()=>setView('talents');$('launch-button').onclick=()=>launch();$('reset-button').onclick=resetGame;$('stable-skip').onclick=stableResolve;$('pause-button').onclick=()=>launch();$('starter-button').onclick=()=>starterLayout();$('rotate-button').onclick=rotateSelected;$('remove-button').onclick=()=>reclaim(selected);$$('[data-speed]').forEach(b=>b.onclick=()=>{const s=+b.dataset.speed;if(s===5&&!bonuses(meta.talents).speed5&&!reactor.testRun)return toast('在神经网络解锁「时间压缩」后使用 5×。');speed=s;$$('[data-speed]').forEach(v=>v.classList.toggle('active',+v.dataset.speed===speed));});$('instant-button').onclick=()=>{if(!bonuses(meta.talents).instant&&!reactor.testRun)return toast('在神经网络解锁「瞬时演算」后使用。');launch(true);};$('new-run-talents').onclick=()=>{if(reactor.state==='running')return toast('请先完成当前反应。');if(reactor.state==='planning'&&reactor.totalScore>0){if(!confirm('结束当前局、回收暗物质并开启新局？'))return;meta.dm+=D.darkMatter(reactor.totalScore,reactor.cleared);meta.best=Math.max(meta.best,reactor.totalScore);}else if(reactor.state==='planning'&&reactor.totalScore===0&&!confirm('重新开始一局，应用所有已解锁天赋？'))return;newRun();};$('sound-toggle').onclick=()=>{meta.settings.sound=!meta.settings.sound;renderSettings();save();if(meta.settings.sound)tone(440,.15);};$('help-button').onclick=()=>{lastTouchTap=null;clearDrag();releasePointer();if(reactor.state==='running'){paused=true;releasePointer();} $('abandon-button').disabled=reactor.state==='running'||reactor.state==='ended';$('help-dialog').showModal();};$('close-help').onclick=()=>$('help-dialog').close();$('scientific-toggle').onchange=e=>{meta.settings.scientific=e.target.checked;save();updateHUD();};$('abandon-button').onclick=()=>{if(reactor.state==='running'||reactor.state==='ended')return;if(!confirm('结束本局并提取当前暗物质？'))return;$('help-dialog').close();finishRun(false,true);};$('result-dialog').addEventListener('cancel',e=>e.preventDefault());
window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA'].includes(e.target.tagName)||e.ctrlKey||e.metaKey||e.altKey)return;if($('result-dialog').open||$('help-dialog').open||$('cheat-dialog').open)return;if(e.code==='Space'&&view==='reactor'){e.preventDefault();if(!e.repeat)launch();}if(e.code==='Escape')cancelSelection();if((e.code==='Delete'||e.code==='Backspace')&&view==='reactor'&&selected>=0){e.preventDefault();reclaim(selected);}});
$('export-save').onclick=()=>{if(reactor.testRun)return toast('请先退出秘籍测试，再导出原局存档。');save();const data={mechanicsVersion:DEMO?4:3,...(DEMO?{mode:'demo'}:{}),meta,run:['planning','running'].includes(reactor.state)?reactor.snapshot():reactor.state==='result'&&reactor.passed&&reactor.round<roundLimit()?reactor.snapshot():null,inventory,pending};const blob=new Blob([envelope(data)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='hyper-core-save.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};$('import-save').onchange=async e=>{if(reactor.testRun){e.target.value='';return toast('请先退出秘籍测试，再导入存档。');}const f=e.target.files[0];if(!f)return;try{if(f.size>2e6)throw Error('存档文件过大');const s=validSave(await f.text());if(!confirm('导入将覆盖当前进度，确定继续？'))return;if(DEMO&&s.mode==='demo'){if(meta.teaching)s.meta.teaching=true;if(meta.lessonClaimed){s.meta.lessonClaimed=true;s.meta.lessonReceipt=meta.lessonReceipt;}}if(DEMO&&s.mode!=='demo'){migrateLegacy(s);newRun();$('help-dialog').close();toast(restoreNotice);return;}meta={...defaultMeta(),...s.meta,settings:{...defaultMeta().settings,...s.meta.settings}};pending=s.pending;inventory=s.inventory||[];relayPlacement=null;multiSelection.clear();selected=-1;selectedStock=null;clearDrag();releasePointer();if(speed===5&&!bonuses(meta.talents).speed5)speed=1;$$('[data-speed]').forEach(b=>b.classList.toggle('active',+b.dataset.speed===speed));if(s.run){reactor=restoreEngine(s.run,bonuses(meta.talents,meta.cores));applyTalentUpgrades();rewardHandled=reactor.state==='result';renderAll();save();if(pending)showReward();}else newRun();$('help-dialog').close();toast('存档已导入。'+refundNotice(s));}catch(err){toast('导入失败：'+err.message);}finally{e.target.value='';}};

function renderBalanceStatus(){
  $('balance-status').textContent=(reactor?.testRun?'参考秘籍测试 · 不保存进度 / 不发奖励 · ':'')+(queuedBalance?'调参已收到 · 下一次构筑生效':B.custom?B.profile+' 数值已启用 · 同源网页同步':'R19 原始数值 · 可在独立调参页应用R21候选');
}
function applyQueuedBalance(refresh=true){
  if(!queuedBalance)return false;
  const before=B.active;for(const key of ['autoOrientOnDeploy'])before.rules[key]=queuedBalance.rules[key];const behaviorOnly=JSON.stringify(before)===JSON.stringify(queuedBalance);
  B.apply(queuedBalance);queuedBalance=null;
  // R23: rollback must update the existing reactor, not only the shared rule object.
  if(reactor?.state==='planning'){reactor.simulation.stepLife=!!D.rules.lifePerStep;reactor.roundDuration=null;reactor.planningKey=null;reactor.planningAnalysis=null;}
  if(refresh&&reactor){if(reactor.testRun)reactor.applyBonuses(C.reference(reactor.round).bonuses);else applyTalentUpgrades();}
  // R24 behavior-only updates must not reorient modules that are already on the board.
  if(behaviorOnly&&reactor?.state==='planning'){reactor.planningKey=reactor.topologyKey();reactor.planningAnalysis=reactor.analyzePlanning();}
  return true;
}
window.addEventListener('storage',e=>{
  if(e.key!==B.KEY&&e.key!==null)return;
  const incoming=B.load(localStorage);if(incoming.error)return toast('调参未应用：'+incoming.error);
  queuedBalance=incoming;
  if(!reactor||['planning','ended'].includes(reactor.state)){applyQueuedBalance();renderAll();if(view==='codex')renderCodex();if(view==='talents')renderTalents();if($('cheat-report').textContent)$('cheat-report').textContent='数值已变更；重新应用秘籍可更新当前轮产能预测。';save();toast('数值已同步；后续模拟使用新参数。');}
  else toast('收到新数值；为保持本轮结果一致，下次构筑时生效。');
  renderBalanceStatus();
});
function exitCheatTest(){
  if(!reactor?.testRun)return;
  releasePointer();$('result-dialog').close();$('cheat-dialog').close();reactor=null;pending=null;inventory=[];
  applyQueuedBalance(false);restore();selected=-1;selectedStock=null;multiSelection.clear();paused=false;rewardHandled=false;particles=[];floats=[];expiryBursts.clear();
  if(!reactor)newRun();else{applyTalentUpgrades();renderAll();if(reactor.state==='result'){rewardHandled=true;showReward();}}
  $('save-status').textContent=savingAvailable?'已恢复 · 原局存档':'存储不可用 · 可导出存档';toast('已退出秘籍测试，恢复原局；测试未改变神经网络和暗物质。');
}
function applyCheat(referenceMode){
  if(reactor.state!=='planning')return;
  if(referenceMode){
    if(!$('cheat-consent').checked)return toast('请先勾选确认：参考秘籍使用额外物资，且不记录正式进度。');
    const round=reactor.round,seed=reactor.seed,layout=C.reference(round),old=reactor;
    if(!old.testRun)save();
    reactor=new Reactor({size:9,bonuses:layout.bonuses,seed});reactor.round=round;reactor.cleared=old.cleared;reactor.totalScore=old.totalScore;reactor.testRun=true;reactor.grantedTalents=['stock1','stock2'];
    layout.cells.forEach((c,i)=>{if(c)reactor.place(i,c.id,c.dir);});inventory=[];
    const predicted=C.forecast(layout,seed);$('cheat-report').textContent='参考布局已应用：'+layout.lanes+' 条并行链路，每条 '+layout.k+' 个超导；当前种子预计 '+fmt(predicted)+' / 目标 '+fmt(D.quota(round))+(predicted>=D.quota(round)?'，可达标。':'，当前自定义数值下不能达标。');
  }else{
    // R28 audit: the historical candidate search does not model Demo bonuses.
    // Explicitly decompose each Mk.II into its two real Mk.I units before search;
    // then evaluate the chosen layout with the exact Demo engine, never its old forecast.
    const demoSearch=DEMO&&!reactor.testRun,extra=demoSearch?reactor.cells.filter(c=>c?.mk===2).map(c=>c.id):[],result=C.optimize(reactor,[...inventory,...extra]);if(demoSearch){const shot=reactor.snapshot();shot.cells=result.layout.cells;const check=Demo.restore(shot,reactor.bonuses);check.resolve();result.score=check.score;}releasePointer();reactor.cells.fill(null);result.layout.cells.forEach((c,i)=>{if(c){reactor.place(i,c.id,c.dir);if(c.id==='M16'){reactor.cells[i].relayId=c.relayId;reactor.cells[i].relayRole=c.relayRole;}}});reactor.ensureRelays();inventory=result.inventory;
    $('cheat-report').textContent=(demoSearch?'Demo：Mk.II按两件Mk.I拆解，材料守恒；候选来自历史搜索（不保证Demo最优），以下为Demo完整演算。 ':'')+'现有库存布局已应用（比较 '+result.tested+' 个候选）：预计 '+fmt(result.score)+' / 目标 '+fmt(D.quota(reactor.round))+(result.score>=D.quota(reactor.round)?'，当前种子可达标。':'，仍未达标；这只是有限搜索，不代表没有更优解。');save();
  }
  selectOnly(reactor.cells.findIndex(Boolean));selectedStock=null;particles=[];floats=[];expiryBursts.clear();renderAll();$('cheat-dialog').close();toast($('cheat-report').textContent);
}
$('cheat-button').onclick=()=>{lastTouchTap=null;clearDrag();releasePointer();if(reactor.state==='planning'){$('cheat-consent').checked=false;$('cheat-dialog').showModal();}};
$('close-cheat').onclick=()=>$('cheat-dialog').close();$('apply-stock-cheat').onclick=()=>applyCheat(false);$('apply-reference-cheat').onclick=()=>applyCheat(true);$('exit-cheat-test').onclick=exitCheatTest;

window.addEventListener('beforeunload',()=>{if(reactor.state==='planning')save();});
if($('mode-switch'))$('mode-switch').onclick=()=>{save();window.location.href=DEMO?'index.html?mode=legacy':'index.html';};restore();if(!reactor)newRun();else{applyTalentUpgrades();reactor.primePlanning();renderAll();save();if(reactor.state==='result'){rewardHandled=true;showReward();}else toast(restoreNotice||'反应堆已恢复，继续你的构筑。');}if(restoreNotice)toast(restoreNotice);if(initialBalance.error)toast('调参配置无效，使用原始数值：'+initialBalance.error);requestAnimationFrame(frame);
// Diagnostic surface for engine and application smoke tests.


function claimDemoLesson(id){if(!DEMO||reactor.testRun||reactor.state!=='planning'||(meta.bestRound||0)<3||meta.lessonClaimed||!['M04','M06','scrap'].includes(id))return false;meta.lessonClaimed=true;meta.lessonReceipt={id,round:reactor.round,run:meta.runs};if(id==='scrap')reactor.scrap+=2;else inventory.push(id);renderAll();save();toast(id==='scrap'?'已一次性兑换2工程点；普通三选一保持不变。':'已领取一次性重复蓝图，可选叠合或部署；重开不重复发放。');return true;}

// R28: visible, independently switchable Demo experiments. Never changes the lab's global D.
function renderDemo(){
 const panel=$('demo-panel');if(!panel)return;panel.hidden=!DEMO;
 $('mode-label').textContent=reactor?.testRun?'参考秘籍测试 · 12轮 / 9×9 · 不记录成长':DEMO?'R28 Demo · 8轮 / 最大7×7':'历史12轮 / R19或调参候选';
 if(!DEMO)return;
 const labels={shield:'三档护盾（视觉）',early:'达标可提前停机',ghost:'上局同轮对照',structure:'结构条件乘区',foundations:'固定×2/低温地基',mk2:'Mk.II叠合',protocols:'基础结构协议'};
 $('demo-options').innerHTML=Object.entries(labels).map(([k,v])=>`<label><input type="checkbox" data-demo-option="${k}" ${reactor.demoOptions?.[k]?'checked':''}> ${v}</label>`).join('');
 $$('[data-demo-option]').forEach(e=>{e.disabled=reactor.testRun||reactor.state!=='planning';e.onchange=()=>{if(reactor.testRun||reactor.state!=='planning')return;meta.demoOptions=Demo.options({...reactor.demoOptions,[e.dataset.demoOption]:e.checked});reactor.demoOptions={...meta.demoOptions};renderAll();save();};});
 $('protocol-select').value=reactor.protocol||'';$('protocol-select').disabled=reactor.testRun||reactor.state!=='planning'||reactor.round<4||!reactor.demoOptions?.protocols;
 $('protocol-select').onchange=e=>{if(!e.target.value)reactor.protocol=null;else reactor.selectProtocol(e.target.value);save();updateDemoHUD();};
 $('mk2-button').onclick=()=>{const c=reactor.cells[selected],at=inventory.indexOf(c?.id);if(at<0)return toast('先选盘面棱镜/加法器，仓库需有同类模块1块。');if(!reactor.upgradeMark(selected))return toast('仅构筑时可叠合M04/M06至Mk.II一次。');inventory.splice(at,1);renderAll();save();toast('Mk.II完成：消耗同类1块，增益部分+50%；重开不复制升阶。');};
 $('early-finish').onclick=()=>{if(!reactor.earlyFinish())return toast('运行中实际收集分达标后可提前停机。');paused=false;handleEnd();renderAll();};
 $('demo-teaching').textContent=meta.teaching?'教学保底已领取（不重复）；前三轮后解锁完整瞬时/稳定演算。':'教学种子1033；首次达标一次性6暗物质。可随时继续本局，不要求失败。先插质能加法器，然后购买基础算力→6×6→双联物资。';
 $$('[data-demo-lesson]').forEach(e=>{e.disabled=reactor.state!=='planning'||reactor.testRun||meta.lessonClaimed||(meta.bestRound||0)<3;e.onclick=()=>claimDemoLesson(e.dataset.demoLesson);});updateDemoHUD();
}
function updateDemoHUD(){if(!$('demo-progress')||!DEMO)return;
 const use=meta.mechanismUse||{},lesson=$('demo-lesson');lesson.hidden=meta.lessonClaimed||(meta.bestRound||0)<3;$('demo-lesson-status').textContent=meta.lessonClaimed?'一次性材料已处理：'+meta.lessonReceipt?.id+'；不会因重开/导入/重载再次发放。':'实际完成第3轮后，在构筑阶段可选一张重复蓝图或2工程点。它是材料保障，不是新章节或通关门槛。';$('demo-use').textContent=`实际已完成最高第${meta.bestRound||0}轮；累计已结算触发：地基${use.foundation||0}、Mk.II ${use.mark||0}、结构${use.structure||0}、协议${use.protocol||0}。本轮协议${reactor.protocol||'未选'}，实际触发${reactor.stats.protocolCollections||0}次（选择不代表生效）。`;const shield=reactor.shieldState();$('demo-panel').dataset.shieldTier=shield.enabled?shield.tier:0;$('demo-progress').textContent=`第${reactor.round}/${roundLimit()}轮 · ${shield.enabled?['未达标','100%达标','250%击穿','600%超载'][shield.tier]:'护盾关闭'} · ${Math.floor(shield.ratio*100)}%（护盾不额外发币；≥150%工程+1）`;
 const g=reactor.state==='planning'?meta.ghosts?.[reactor.round]:reactor.previousGhost;$('demo-ghost').textContent=reactor.demoOptions?.ghost&&g?`上局同轮 ${fmt(g.score)} / ${g.elapsed?.toFixed(1)||g.duration?.toFixed(1)}秒，上局达标${Number.isFinite(g.reachedAt)?g.reachedAt.toFixed(2):'—'}秒；本局${fmt(reactor.score)}，达标${reactor.demoReachedAt?.toFixed(2)||'—'}秒。窗口不同请比较达标耗时。`:'上局同轮：尚无记录或对照已关闭';
 const stored=reactor.state==='running'?reactor.cells.reduce((n,c)=>n+(c?.id==='M13'?(!c.released?c.stored||0:0)+(c.pendingBurstValue||0):0),0):0;
 $('early-finish').disabled=reactor.state!=='running'||!reactor.demoOptions?.early||reactor.score+1e-6<(reactor.targetQuota??D.quota(reactor.round));
 $('early-warning').textContent=`提前停机仅发实际收集分，在途与黑洞蓄能${fmt(stored)}不会提前兑付；也可继续至尾段冲超额，或用完整瞬时演算。`;
 $('mk2-button').disabled=reactor.state!=='planning'||!reactor.demoOptions?.mk2;
 $('demo-foundations').textContent='固定地基：6×6的B6 ×2、E6低温；7×7新增G2 ×2、G5低温。×2需该球4步+2类加工、每格一次；低温该格额外散热8/秒。结构收集需5步+3类加工×1.25，经历'+D.rules.hotThreshold+'～<100热区再×1.25。';
 $$('[data-cell]').forEach(e=>{const i=+e.dataset.cell,c=reactor.cells[i],g=reactor.foundations().find(g=>g.y*reactor.size+g.x===i);e.classList.toggle('ground-power',g?.kind==='power');e.classList.toggle('ground-cold',g?.kind==='cold');e.dataset.ground=g?.kind||'';e.title=(c?D.byId[c.id].name+(c.mk===2?' Mk.II':''):'空格')+(g?(g.kind==='power'?' 条件×2地基':' 低温地基'):'');});
}

window.HyperPrototype={get engine(){return reactor;},get meta(){return structuredClone(meta);},get inventory(){return inventory.slice();},get frameMs(){return frameMs;}};
})();
