(function (root) {
  'use strict';
  const modules = [
    {id:'M01',name:'基础发射器',short:'发射',kind:'emitter',rarity:0,color:'#65d9ff',speed:4,barrels:[0],value:10,heat:0,desc:'每根炮管按固定节拍发射，最多同时容纳 3 批脉冲；不再等待整条链结束。基础值 10、球速 4、加工预算 8。'},
    {id:'M02',name:'双联发射器',short:'双联',kind:'emitter',rarity:1,color:'#65d9ff',speed:5.6,barrels:[0,0],value:12,heat:1,desc:'两根独立正向炮管，基础值 12、球速 5.6。每根按独立节拍发射，最多 3 批在途；两根球沿路径两侧错开显示。'},
    {id:'M03',name:'三向散射器',short:'散射',kind:'emitter',rarity:2,color:'#65d9ff',speed:8,barrels:[0,1,3],value:15,heat:2,desc:'正前、左侧、右侧各一根炮管，基础值 15、球速 8；各自按节拍发射，适合组织三路加工。'},
    {id:'M04',name:'棱镜倍增器',short:'棱镜',kind:'multiply',rarity:0,color:'#bded82',mult:1.5,heat:2,desc:'脉冲值 ×1.5，消耗 1 点加工预算。邻接谐振模块可增强倍率；运输和转向不消耗预算。'},
    {id:'M05',name:'超导倍增器',short:'超导',kind:'multiply',rarity:1,color:'#bded82',mult:2.2,heat:5,desc:'脉冲值 ×2.2，消耗 1 点加工预算。热量超过 60 时再 ×1.3；超频提高收益也提高产热。'},
    {id:'M06',name:'质能加法器',short:'质能',kind:'add',rarity:0,color:'#bded82',add:35,heat:1,desc:'脉冲值 +35，消耗 1 点加工预算；固定加算受局外算力与局内工程升级加成。适合放在倍增器前。'},
    {id:'M07',name:'分光镜',short:'分光',kind:'split',rarity:1,color:'#b7a0ff',heat:3,desc:'相对入射方向向左右 90° 分裂两颗子球，各继承 70% 数值和全部剩余加工预算。最多分裂 3 代，达到上限直行；后代共享同一在途批次。'},
    {id:'M08',name:'相位折射板',short:'折射',kind:'turn',rarity:0,rewardWeight:0,color:'#b7a0ff',heat:0,desc:'基础布线工具：T 字横臂表示两侧入口；每局免费提供 4 块，不进入新蓝图奖励池。任意方向入射都转向箭头出口，不消耗加工预算；双击旋转。'},
    {id:'M09',name:'磁轨加速器',short:'磁轨',kind:'accelerate',rarity:0,color:'#65d9ff',heat:1,desc:'脉冲值 +10、移动速度 ×1.5（基础速度上限 12），消耗 1 点加工预算。解决远距离运输和在途容量拥堵，不再同时压制加法器。'},
    {id:'M10',name:'谐振放大器',short:'谐振',kind:'aura',rarity:1,color:'#bded82',heat:0,desc:'上下左右四邻格内，倍增器倍率额外 +0.4。放在两条加工链之间可共享增幅；球体可直接穿过。'},
    {id:'M11',name:'液氮冷却塔',short:'液氮',kind:'cooler',rarity:0,color:'#65d9ff',heat:0,desc:'每 0.5 秒为周围八邻格降温 6 点。可同时服务两条高热链；局内散热升级与超频可增强冷却。'},
    {id:'M12',name:'临界增幅器',short:'临界',kind:'critical',rarity:2,color:'#ffc078',heat:6,desc:'自身热量达到熔断温度的 65% 时，经过的脉冲 ×3.5；否则 ×1.15。消耗 1 点加工预算，不再因累计得分提高而失效。'},
    {id:'M13',name:'黑洞奇点',short:'奇点',kind:'blackhole',rarity:3,color:'#b7a0ff',heat:8,desc:'吞噬最多 10 颗脉冲。倒计时剩 3 秒时沿朝向喷发，合并数值再 ×2.5。喷发球不占原炮管批次，注意出口必须接到收集器。'},
    {id:'M14',name:'核心收集器',short:'收集',kind:'collector',rarity:4,color:'#ffc078',heat:0,desc:'任何方向入射均可收集并计分，不消耗加工预算。两个收集器可接两条分支，也可用转向合流。'},
    {id:'M15',name:'过载保险丝',short:'保险',kind:'fuse',rarity:1,color:'#ffc078',heat:0,desc:'保护四邻格模块不熔断，每次保护扣除当前溢出分的 5%。用于保住高热增幅，不会扣除达标所需的基础分。'},
    {id:'M16',name:'维度中继站',short:'中继',kind:'relay',rarity:2,color:'#b7a0ff',heat:2,desc:'一件占入口 / 出口两格：入口按箭头接球，出口按箭头发出，保留 95% 数值，不消耗加工预算。跨区连接可绕过长距离运输；两端分别旋转，回收任一端整件回仓库。'}
  ];
  // 【修改 2026-11-28 R09】有出口 / 入射方向图示的模块参与部署朝向推荐。
  for(const m of modules)m.directional=['emitter','turn','split','accelerate','blackhole','relay'].includes(m.kind);
  const talents = [
    {id:'power1',branch:'power',name:'基础算力 I',desc:'发射基础值与固定加算 +30%',cost:1,requires:[],effect:'power',amount:.3},
    {id:'power2',branch:'power',name:'基础算力 II',desc:'发射基础值与固定加算再 +40%',cost:3,requires:['power1'],effect:'power',amount:.4},
    {id:'crit1',branch:'power',name:'脉冲暴击',desc:'15% 概率发射 ×3 暴击球',cost:4,requires:['power1'],effect:'crit',amount:.15},
    {id:'life1',branch:'power',name:'长寿命脉冲',desc:'脉冲初始加工预算 +3 点',cost:4,requires:['power2'],effect:'life',amount:3},
    {id:'power3',branch:'power',name:'指数引擎',desc:'所有基础算力再 +100%',cost:12,requires:['power2','crit1'],effect:'power',amount:1},
    {id:'grid1',branch:'grid',name:'网格扩建 I',desc:'棋盘扩展到 6×6，保留现有布局',cost:3,requires:[],effect:'grid',amount:1},
    {id:'stock1',branch:'grid',name:'启动物资',desc:'每局赠送双联发射器，构筑时解锁立即入库',cost:2,requires:[],effect:'stock',amount:1},
    {id:'grid2',branch:'grid',name:'网格扩建 II',desc:'棋盘扩展到 7×7，保留现有布局',cost:8,requires:['grid1'],effect:'grid',amount:1},
    {id:'stock2',branch:'grid',name:'超导蓝图',desc:'每局赠送超导倍增器，构筑时解锁立即入库',cost:6,requires:['stock1'],effect:'stock2',amount:1},
    {id:'grid3',branch:'grid',name:'大型反应堆',desc:'棋盘扩展到 9×9，保留现有布局',cost:20,requires:['grid2'],effect:'grid',amount:2},
    {id:'cool1',branch:'auto',name:'散热涂层',desc:'被动散热每秒额外 +2',cost:2,requires:[],effect:'cooling',amount:2},
    {id:'speed5',branch:'auto',name:'时间压缩',desc:'解锁 5× 模拟速度',cost:3,requires:[],effect:'speed5',amount:1},
    {id:'autocool',branch:'auto',name:'冷却无人机',desc:'自动冷却最热模块，无需悬停',cost:6,requires:['cool1'],effect:'autocool',amount:1},
    {id:'instant',branch:'auto',name:'瞬时演算',desc:'解锁瞬间结算；使用相同逻辑步进',cost:10,requires:['speed5'],effect:'instant',amount:1},
    {id:'autoHold',branch:'auto',name:'引力巡航',desc:'自动在最热模块附近维持超频场',cost:12,requires:['autocool'],effect:'autoHold',amount:1},
    {id:'rare',branch:'singularity',name:'概率偏转',desc:'奖励中稀有/史诗权重提高',cost:4,requires:[],effect:'rare',amount:1},
    {id:'crit2',branch:'singularity',name:'量子叠加',desc:'暴击率额外 +20%',cost:8,requires:['rare','crit1'],effect:'crit',amount:.2},
    {id:'echo',branch:'singularity',name:'脉冲回响',desc:'所有发射器增加 1 根独立正向炮管',cost:16,requires:['rare'],effect:'echo',amount:1},
    {id:'power4',branch:'singularity',name:'奇点算力',desc:'所有基础算力再 +200%',cost:25,requires:['echo','power3'],effect:'power',amount:2},
    {id:'prestige',branch:'singularity',name:'事件视界',desc:'通关 12 轮后开放奇点跃迁',cost:30,requires:['power4'],effect:'prestige',amount:1}
  ];
  // 【修改 2026-11-28 R02】显示顺序即分支推进顺序，保留跨分支额外前置。
  const previousByBranch={};
  for(const t of talents){const previous=previousByBranch[t.branch];if(previous)t.requires=[...new Set([previous,...t.requires])];previousByBranch[t.branch]=t.id;}
  for(const t of talents)t.timing=['speed5','instant','rare','prestige'].includes(t.effect)?'immediate':'planning';
  // Combat knobs live here so the unmodified engine and Node tests share the same defaults.
  const rules={quotaBase:200,quotaGrowth:1.85,lateStart:6,lateSlope:.12,duration:15,initialLife:8,
    emissionInterval:.7,barrelCapacity:3,processingCost:1,maxTravelSteps:64,orbTTL:8,splitDepth:3,
    roundScrap:2,rewardScrap:2,overflowScrapRatio:1.5,fieldHeatMultiplier:1.5,criticalBase:1.15,blackholeBurstMultiplier:2.5,
    cooling:1.5,auraBonus:.4,hotThreshold:60,hotMultiplier:1.3,prismLifeCost:0,
    accelerationAdd:10,accelerationFactor:1.5,speedCap:12,splitValue:.7,splitLife:1,
    criticalThreshold:.65,criticalMultiplier:3.5,blackholeCapacity:10,blackholeLastSeconds:3,
    relayRetention:.95,coolerInterval:.5,coolerAmount:6,overheat:100,fuseReset:70,fusePenalty:.05,
    cooldown:2.5,recoveryHeat:55,hoverAmount:10,hoverInterval:.7,hoverEnergy:1,
    fieldRadius:1.5,fieldSpeed:1.65,fieldValue:1.2,energyDrain:12,energyRecovery:6,
    collectionSpeedGain:.005,collectionSpeedCap:.45};
  const engineering=[
    {id:'power',name:'算力扩容',desc:'发射值与固定加算 ×1.35；不会提高加工倍率。',max:5,cost:2,step:2},
    {id:'tempo',name:'并行调度',desc:'发射节拍 ×1.2；每两级每炮管多容纳 1 批脉冲。更快也会更热。',max:4,cost:3,step:2},
    {id:'cooling',name:'散热改造',desc:'被动散热 +1.5/秒，冷却塔效率增加 15%。',max:4,cost:2,step:2}
  ];
  const api = { rules, engineering, roundQuotas:null, modules, talents, byId:Object.fromEntries(modules.map(m=>[m.id,m])), rarity:['普通','稀有','史诗','传说','核心'],
    emitterDirections(id,dir=0,echo=false){const m=this.byId[id];if(!m||m.kind!=='emitter')return [];const directions=m.barrels.map(offset=>(dir+offset)%4);if(echo)directions.push(dir);return directions;},
    // 【修改 2026-11-28 R06】同方向炮管按实际数量均匀分散，供模拟归属与图标共同使用。
    emitterLayout(id,dir=0,echo=false){
      const directions=this.emitterDirections(id,dir,echo),counts=[0,0,0,0],used=[0,0,0,0];
      for(const direction of directions)counts[direction]++;
      return directions.map(direction=>({dir:direction,lateralOffset:(used[direction]++-(counts[direction]-1)/2)*.24}));
    },
    // 只保留前置完整的唯一已购节点；顺序扫描可级联撤销后续非法节点。
    repairTalents(ids=[],won=false){const owned=new Set(ids),kept=new Set();for(const t of talents)if(owned.has(t.id)&&t.requires.every(id=>kept.has(id))&&(t.id!=='prestige'||won))kept.add(t.id);const removed=talents.filter(t=>owned.has(t.id)&&!kept.has(t.id));return {talents:[...kept],removed:removed.map(t=>t.id),refund:removed.reduce((sum,t)=>sum+t.cost,0)};},
    quota:r=>api.roundQuotas?.[r-1]??(rules.quotaBase*Math.pow(rules.quotaGrowth,r-1)*(1+rules.lateSlope*Math.max(0,r-rules.lateStart))),
    darkMatter:(score,cleared)=>Math.floor(Math.pow(Math.max(0,score)/100,.42)*(1+.25*cleared)),
    bonuses(ids=[],cores=0){ const b={power:1+cores,crit:0,life:0,grid:5,cooling:rules.cooling}; for(const t of talents)if(ids.includes(t.id)) b[t.effect]=(b[t.effect]||0)+t.amount; return b; },
    drawRewards(random,round,rare=false){
      const pool=modules.filter(m=>m.id!=='M08'&&(m.id!=='M13'||round>=4)).map(m=>({id:m.id,weight:[1,.8,.35,.12,.65][m.rarity]*(m.rewardWeight??1)*(rare&&m.rarity>0&&m.rarity<4?1.8:1)})).filter(m=>m.weight>0);
      const chosen=[];
      const pick=ids=>{const candidates=pool.filter(m=>!ids||ids.includes(m.id));if(!candidates.length)return;let n=random()*candidates.reduce((sum,m)=>sum+m.weight,0),item=candidates[candidates.length-1];for(const m of candidates){n-=m.weight;if(n<0){item=m;break;}}chosen.push(item.id);pool.splice(pool.indexOf(item),1);};
      pick(['M01','M02','M03','M07','M14','M16']);
      pick(['M04','M05','M06','M09','M10','M12']);
      while(chosen.length<3&&pool.length)pick();
      return chosen;
    },
    format(n,scientific=false){if(!Number.isFinite(n))return '—';if((scientific&&n>=1000)||n>=1e12)return n.toExponential(2).replace('+','');if(n>=1e9)return (n/1e9).toFixed(2)+' B';if(n>=1e6)return (n/1e6).toFixed(2)+' M';return Math.floor(n).toLocaleString('en-US');},
    // 【修改 2026-11-28 R11】类型图标固定，不读取炮管天赋；实际球体继续使用 emitterLayout。
    // R15：只在棋盘区分端点及折射侧入口，仓库/图鉴保持原图标。
    boardIcon(c,arrivals=new Set()){
      if(c.id==='M08'){
        const left=arrivals.has((c.dir+1)%4),right=arrivals.has((c.dir+3)%4);
        return '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 24h30M20 24V7m-5 5 5-5 5 5"/><path data-inlet="left" class="'+(left?'active-inlet':'idle-inlet')+'" d="M10 19l5 5-5 5"/><path data-inlet="right" class="'+(right?'active-inlet':'idle-inlet')+'" d="M30 19l-5 5 5 5"/></svg>';
      }
      if(c.id==='M16')return '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="20" cy="20" rx="7" ry="15"/><ellipse cx="20" cy="20" rx="3" ry="9"/>'+(c.relayRole==='in'?'<path data-relay-role="in" d="M2 20h11m-5-5 5 5-5 5"/>':'<path data-relay-role="out" d="M27 20h11m-5-5 5 5-5 5"/>')+'</svg>';
      return this.icon(c.id);
    },
    icon(id){ const m=this.byId[id]; if(!m)return ''; const shapes={
      M04:'<path d="m20 6 14 24H6zM20 6v24M6 30l14-9 14 9"/>',
      M05:'<path d="m20 4 15 16-15 16L5 20zM20 4v32M5 20h30M13 13l14 14M27 13 13 27"/>',
      M06:'<rect x="8" y="8" width="24" height="24" rx="5"/><path d="M20 13v14M13 20h14"/>',
      M07:'<path d="M5 20h13M20 17V5m-5 5 5-5 5 5M20 23v12m-5-5 5 5 5-5"/><circle cx="20" cy="20" r="3"/>',
      M08:'<path d="M5 24h30M10 19l5 5-5 5M30 19l-5 5 5 5M20 24V7m-5 5 5-5 5 5"/>',
      M09:'<path d="m8 11 10 9-10 9m10-18 10 9-10 9M5 6h30M5 34h30"/>',
      M10:'<circle cx="20" cy="20" r="7"/><path d="M20 4v6m0 20v6M4 20h6m20 0h6M8 8l4 4m16 16 4 4M8 32l4-4m16-16 4-4"/>',
      M11:'<path d="M20 4v32M6 12l28 16M6 28l28-16M16 7l4 4 4-4M16 33l4-4 4 4M7 17l5-2-1-5M29 30l-1-5 5-2M7 23l5 2-1 5M29 10l-1 5 5 2"/>',
      M12:'<path d="m23 4-15 19h12l-3 13 15-20H20z"/>',
      M13:'<circle cx="20" cy="20" r="7"/><ellipse cx="20" cy="20" rx="17" ry="9" transform="rotate(-25 20 20)"/><path d="M20 4a16 16 0 0 1 16 16M4 20a16 16 0 0 0 16 16"/>',
      M14:'<path d="m20 5 13 7v16l-13 7-13-7V12z"/><circle cx="20" cy="20" r="7"/><circle cx="20" cy="20" r="2"/>',
      M15:'<path d="m20 5 13 5v10c0 8-13 15-13 15S7 28 7 20V10zM13 20h14m-7-7v14"/>',
      M16:'<ellipse cx="20" cy="20" rx="9" ry="16"/><ellipse cx="20" cy="20" rx="4" ry="10"/><path d="M4 20h9m14 0h9m-5-4 5 4-5 4"/>'};
      let shape=shapes[id],barrelLabel='';
      if(m.kind==='emitter'){
        const barrels=this.emitterLayout(id,0,false),front=barrels.filter(b=>b.dir===0),height=Math.max(16,front.length*8+4),top=20-height/2;
        shape='<rect x="8" y="'+top+'" width="12" height="'+height+'" rx="1"/>'+barrels.map((b,i)=>{
          const y=Number((20+b.lateralOffset*32).toFixed(2));
          return '<path data-barrel-index="'+i+'" data-barrel-direction="'+b.dir+'" data-barrel-offset="'+b.lateralOffset+'" transform="rotate('+b.dir*90+' 20 20)" d="M20 '+y+'H34m-5-3 5 3-5 3"/>';
        }).join('');barrelLabel=' data-emitter-barrels="'+barrels.length+'"';
      }
      return '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"'+barrelLabel+'>'+shape+'</svg>';
    }
  }; root.HyperData=api; if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
