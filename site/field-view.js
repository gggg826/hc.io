(function(root){
'use strict';
function draw(ctx,field,energy,cellSize,radius){
 if(!field)return;ctx.save();ctx.strokeStyle=energy>0?'#65d9ff':'#73808a';ctx.fillStyle=energy>0?'#65d9ff0c':'#73808a08';ctx.globalAlpha=energy>0?.85:.35;ctx.lineWidth=1.5;ctx.setLineDash(energy>0?[]:[4,4]);ctx.beginPath();ctx.arc(field.x*cellSize,field.y*cellSize,radius*cellSize,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();
}
root.HyperFieldView={draw};if(typeof module!=='undefined')module.exports=root.HyperFieldView;
})(typeof window!=='undefined'?window:globalThis);
