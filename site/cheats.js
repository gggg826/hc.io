(function(root){
'use strict';
const D=root.HyperData||(typeof require==='function'?require('./data.js'):null);
const {Reactor}=root.HyperCore||(typeof require==='function'?require('./core.js'):null);
const plan=[{k:0,lanes:1},{k:0,lanes:1},{k:0,lanes:1},{k:1,lanes:1},{k:1,lanes:1},{k:1,lanes:1},{k:2,lanes:1},{k:3,lanes:1},{k:5,lanes:1},{k:6,lanes:1},{k:7,lanes:1},{k:7,lanes:4}];
function fullBonuses(){return D.bonuses(D.talents.filter(t=>t.id!=='prestige').map(t=>t.id));}
function reference(round){
  const {k,lanes}=plan[round-1],cells=Array(81).fill(null);
  function put(x,y,id){cells[y*9+x]={id,dir:0};}
  for(let lane=0;lane<lanes;lane++){
    const y=1+2*lane;put(0,y,'M02');
    for(let x=1;x<=k;x++){put(x,y,'M05');put(x,y-1,'M10');put(x,y+1,'M10');}
    put(k+1,y,'M14');
  }
  return {size:9,cells,bonuses:fullBonuses(),round,k,lanes};
}
function simulate(layout,seed){const r=new Reactor({size:layout.size,bonuses:layout.bonuses,seed});r.round=layout.round;r.scrap=layout.scrap||0;r.upgrades={...r.upgrades,...layout.upgrades};layout.cells.forEach((c,i)=>{if(c){r.place(i,c.id,c.dir);if(c.id==='M16'){r.cells[i].relayId=c.relayId;r.cells[i].relayRole=c.relayRole;}}});r.resolve();return {score:r.score,overheated:r.stats.overheated,peak:r.stats.peak};}
function forecast(layout,seed){return simulate(layout,seed).score;}
// A bounded heuristic, not an exhaustive solver: build short parallel chains, evaluate
// add/multiply order and lane lengths using the exact engine. Never mint inventory.
function optimize(reactor,inventory){
  const available=[...inventory,...reactor.inventoryUnits()];
  let best={size:reactor.size,cells:reactor.cells.map(c=>reactor.cellRecord(c)),bonuses:{...reactor.bonuses},upgrades:{...reactor.upgrades},scrap:reactor.scrap,round:reactor.round};
  let score=forecast(best,reactor.seed),tested=1;
  for(const length of [2,3,4,5,6,7,8].filter(n=>n<reactor.size))for(const reverse of [false,true]){
    const stock=available.slice(),cells=Array(reactor.size**2).fill(null),n=reactor.size;
    const take=id=>{const i=stock.indexOf(id);if(i<0)return false;stock.splice(i,1);return true;};
    for(let y=1;y<n;y+=2){
      const emitter=['M02','M03','M01'].find(id=>stock.includes(id));if(!emitter||!stock.includes('M14'))break;
      take(emitter);take('M14');cells[y*n]={id:emitter,dir:0};
      const enhancers=stock.filter(id=>['M05','M04','M06','M09','M12'].includes(id)).sort((a,b)=>{
        const priority={M09:0,M06:1,M05:2,M04:3,M12:4};return (priority[a]-priority[b])*(reverse?-1:1);
      }).slice(0,length-1);
      // Account for prism's additional lifetime loss; leave no dead-end chains.
      while((D.rules.lifePerStep?enhancers.length+1:enhancers.length*D.rules.processingCost+enhancers.filter(id=>id==='M04').length*D.rules.prismLifeCost)>D.rules.initialLife+reactor.bonuses.life)enhancers.pop();
      enhancers.forEach((id,x)=>{take(id);cells[y*n+x+1]={id,dir:0};});cells[y*n+enhancers.length+1]={id:'M14',dir:0};
    }
    for(const support of ['M10','M11','M15'])while(stock.includes(support)){
      let at=-1,value=0;
      for(let i=0;i<cells.length;i++)if(!cells[i]){
        let v=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          if(!dx&&!dy||support!=='M11'&&Math.abs(dx)+Math.abs(dy)!==1)continue;
          const x=i%n+dx,y=Math.floor(i/n)+dy;if(x<0||y<0||x>=n||y>=n)continue;
          const id=cells[y*n+x]?.id;if(!id)continue;
          v+=support==='M10'?(D.byId[id].kind==='multiply'?1:0):D.byId[id].heat;
        }
        if(v>value){value=v;at=i;}
      }
      if(at<0)break;take(support);cells[at]={id:support,dir:0};
    }
    const candidate={size:n,cells,bonuses:{...reactor.bonuses},upgrades:{...reactor.upgrades},scrap:reactor.scrap,round:reactor.round},result=forecast(candidate,reactor.seed);tested++;
    if(result>score){score=result;best=candidate;}
  }
  const unused=available.slice(),usedRelays=new Set();best.cells.forEach(c=>{if(c){if(c.id==='M16'){if(usedRelays.has(c.relayId))return;usedRelays.add(c.relayId);}const i=unused.indexOf(c.id);if(i<0)throw Error('库存不足');unused.splice(i,1);}});
  return {layout:best,inventory:unused,score,tested};
}
const api={plan,reference,forecast,simulate,optimize};root.HyperCheats=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
