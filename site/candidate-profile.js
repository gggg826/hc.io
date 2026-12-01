(function(root){
'use strict';
const D=root.HyperData||(typeof require==='function'?require('./data.js'):null);
function previous(){return {version:1,rules:{...D.rules,quotaBase:200,quotaGrowth:1.85,lateSlope:.12,lifePerStep:0,dynamicDuration:0,duration:15,emissionInterval:.7,barrelCapacity:3,collectionSpeedGain:.005,accelerationAdd:10,accelerationFactor:1.5,relayRetention:.95},modules:{M17:{rewardWeight:0},M01:{value:10,speed:4,heat:0},M02:{value:12,speed:5.6,heat:1},M03:{value:15,speed:8,heat:2},M04:{mult:1.5,heat:2},M05:{mult:2.2,heat:5},M06:{add:35,heat:1},M12:{heat:6}},talents:{},roundQuotas:null};}
const api={previous};root.HyperCandidate=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
