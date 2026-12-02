(function(root){
'use strict';
const MAX_BURSTS=64,DURATION=.32;
function create(){
  const bursts=[];
  return {
    add(event){if(event?.type!=='orbExpired'||!Number.isFinite(event.x)||!Number.isFinite(event.y))return; if(bursts.length===MAX_BURSTS)bursts.shift();bursts.push({x:event.x,y:event.y,age:0});},
    update(dt){if(!Number.isFinite(dt)||dt<=0)return;for(let i=bursts.length-1;i>=0;i--){bursts[i].age+=dt;if(bursts[i].age>=DURATION)bursts.splice(i,1);}},
    draw(ctx,cellSize,reduced=false){
      if(!bursts.length||!Number.isFinite(cellSize)||cellSize<=0)return;
      ctx.save();ctx.setLineDash([]);ctx.strokeStyle='#ff4b4b';ctx.fillStyle='#ff4b4b';ctx.lineWidth=1.8;
      for(const burst of bursts){
        const t=burst.age/DURATION,x=burst.x*cellSize,y=burst.y*cellSize,radius=Math.max(5,Math.min(20,cellSize*.28));
        ctx.globalAlpha=(1-t)*.95;
        if(reduced){const r=radius*.45;ctx.beginPath();ctx.moveTo(x-r,y-r);ctx.lineTo(x+r,y+r);ctx.moveTo(x-r,y+r);ctx.lineTo(x+r,y-r);ctx.stroke();continue;}
        const r=radius*(.25+t*.75);ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke();
        for(let i=0;i<6;i++){const angle=i*Math.PI/3,dx=Math.cos(angle),dy=Math.sin(angle);ctx.beginPath();ctx.moveTo(x+dx*r*.65,y+dy*r*.65);ctx.lineTo(x+dx*(r+radius*.3),y+dy*(r+radius*.3));ctx.stroke();}
        ctx.beginPath();ctx.arc(x,y,Math.max(1,3*(1-t)),0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    },
    clear(){bursts.length=0;},
    get count(){return bursts.length;}
  };
}
// Score feedback is visual only: batch hits at one collector without dropping score.
const MAX_SCORES=64,SCORE_DURATION=.8;
function createScores(){
 const scores=[];
 return {
  add(event,size){if(event?.type!=='score'||!Number.isFinite(event.value)||event.value<0||!Number.isInteger(event.index)||event.index<0||event.index>=size*size)return;
   const recent=scores.find(s=>s.index===event.index&&s.age<.12);
   if(recent){recent.value+=event.value;return;}
   if(scores.length===MAX_SCORES)scores.shift();
   scores.push({index:event.index,x:event.index%size+.5,y:Math.floor(event.index/size)+.5,value:event.value,age:0});
  },
  update(dt){if(!Number.isFinite(dt)||dt<=0)return;for(let i=scores.length-1;i>=0;i--){scores[i].age+=dt;if(scores[i].age>=SCORE_DURATION)scores.splice(i,1);}},
  draw(ctx,cellSize,reduced=false){if(!scores.length||!Number.isFinite(cellSize)||cellSize<=0)return;
   ctx.save();ctx.font='bold '+Math.max(11,Math.min(18,cellSize*.32))+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#ffc078';ctx.strokeStyle='#08121c';ctx.lineWidth=3;
   for(const s of scores){const t=s.age/SCORE_DURATION,x=s.x*cellSize,y=s.y*cellSize-(reduced?0:t*cellSize*.65),text='+'+(s.value>=1e6?s.value.toExponential(2):s.value.toLocaleString('zh-CN',{maximumFractionDigits:2}));ctx.globalAlpha=1-t;ctx.strokeText(text,x,y);ctx.fillText(text,x,y);}ctx.restore();
  },
  clear(){scores.length=0;},get count(){return scores.length;}
 };
}
root.HyperOrbBurst={create,MAX_BURSTS,DURATION,createScores,MAX_SCORES,SCORE_DURATION};if(typeof module!=='undefined')module.exports=root.HyperOrbBurst;
})(typeof window!=='undefined'?window:globalThis);
