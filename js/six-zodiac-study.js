(function(root){'use strict';
const H=typeof module==='object'&&module.exports?require('./zodiac-history'):root.ZodiacHistory;
const S=typeof module==='object'&&module.exports?require('./bet-stats'):root.BetStats;
const Slip=typeof module==='object'&&module.exports?require('./bet-slip'):root.BetSlip;
const storageKey='numToNum-six-zodiac-study-v1',animals=[...'鼠牛虎兔龙蛇马羊猴鸡狗猪'];
const empty=()=>({version:1,sequence:0,entries:[]});
const rounded=(cents,hundredths)=>Number((BigInt(cents)*BigInt(Math.round(hundredths))+50n)/100n);
function prepare(input){
 const pool=input.pool,year=Number(input.year),issue=String(input.issue??'').trim();
 if(!S.pools[pool]||!Number.isInteger(year)||year<2023||year>2200)throw Error('请选择有效奖池和年份');
 if(!/^\d{1,10}$/.test(issue)||Number(issue)<1)throw Error('请填写大于0的纯数字期号');
 const entered=input.inputAnimals??input.animals;
 const text=(Array.isArray(entered)?entered.join(''):String(entered??'')).normalize('NFKC').replace(/[龍馬雞豬]/g,a=>({龍:'龙',馬:'马',雞:'鸡',豬:'猪'}[a])).replace(/[-.,，、/\s]/g,'');
 if(text.length!==6||[...text].some(a=>!animals.includes(a))||new Set(text).size!==6)throw Error('请填写6个不同生肖，例如“鼠牛虎兔龙蛇”，可用空格或斜线分隔');
 const units={};for(const size of [5,4,3,2,1]){const unit=input.units?.[size];if(!Number.isSafeInteger(unit)||unit<=0||!Number.isSafeInteger(unit*100000))throw Error(size+'肖每组金额须大于0且在安全范围内');units[size]=unit;}
 const selectionMode=input.selectionMode??'direct';if(!['direct','opposite'].includes(selectionMode))throw Error('请选择反选或按输入六肖');
 const inputAnimals=animals.filter(a=>text.includes(a));
 return {pool,year,issue:String(Number(issue)),selectionMode,inputAnimals,animals:selectionMode==='opposite'?animals.filter(a=>!text.includes(a)):inputAnimals.slice(),units};
}
function clone(state){if(state?.version!==1||!Number.isSafeInteger(state.sequence)||state.sequence<0||!Array.isArray(state.entries))throw Error('独立回测数据格式不正确，未覆盖原记录');return JSON.parse(JSON.stringify(state));}
const fingerprint=item=>{const p=prepare(item);return JSON.stringify({pool:p.pool,year:p.year,issue:p.issue,animals:p.animals,units:p.units});};
function append(state,input,now=new Date().toISOString()){
 const next=clone(state),prepared=prepare(input),key=fingerprint(prepared);
 if(next.entries.some(e=>!e.deletedAt&&fingerprint(e)===key))throw Error('该奖池、年份、期号已有相同六肖和金额的回测，请核对');
 if(!Number.isSafeInteger(next.sequence+1))throw Error('回测记录编号超出范围');
 next.entries.push({...prepared,id:String(++next.sequence),createdAt:now});return next;
}
function remove(state,id,now=new Date().toISOString()){
 const next=clone(state),entry=next.entries.find(e=>e.id===id&&!e.deletedAt);if(!entry)throw Error('回测记录不存在或已经删除');entry.deletedAt=now;return next;
}
function restore(state){const next=clone(state),entry=next.entries.filter(e=>e.deletedAt).sort((a,b)=>b.deletedAt.localeCompare(a.deletedAt))[0];if(!entry)throw Error('没有可撤销的回测删除');if(next.entries.some(e=>!e.deletedAt&&fingerprint(e)===fingerprint(entry)))throw Error('已有相同回测，不能重复恢复');delete entry.deletedAt;return next;}
function evaluatePrepared(prepared,draw){
 const rows=[5,4,3,2,1].map(size=>{
  const groups=Slip.combinations(prepared.animals,size),unitCents=prepared.units[size],stakeCents=unitCents*groups.length,type=size===1?'singleZodiac':'zodiacLink';
  const details=groups.map(values=>{const rule=S.payoutRule(type,values,prepared.pool,null,prepared.year),hit=draw?S.groupHits(type,values,draw,prepared.year):null;return {values,odds:rule.odds,hit,payoutCents:hit===null?null:hit?rounded(unitCents,rule.odds*100):0,rebatePercent:rule.rebatePercent};});
  const rebateCents=size===1?details.reduce((sum,d)=>sum+rounded(unitCents,d.rebatePercent),0):rounded(stakeCents,10);
  const payoutCents=draw?details.reduce((sum,d)=>sum+d.payoutCents,0):null,profitCents=draw?payoutCents-stakeCents:null;
  return {size,label:size===1?'独立一肖':size+'连肖',groups:details,groupCount:groups.length,unitCents,stakeCents,rebateCents,hitCount:draw?details.filter(d=>d.hit).length:null,payoutCents,profitCents,netCents:draw?profitCents+rebateCents:null};
 });
 const stakeCents=rows.reduce((s,r)=>s+r.stakeCents,0),rebateCents=rows.reduce((s,r)=>s+r.rebateCents,0),payoutCents=draw?rows.reduce((s,r)=>s+r.payoutCents,0):null;
 return {...prepared,draw:draw||null,rows,stakeCents,rebateCents,payoutCents,profitCents:draw?payoutCents-stakeCents:null,netCents:draw?payoutCents-stakeCents+rebateCents:null};
}
function evaluate(input,records){const prepared=prepare(input);const draw=H.merge(records).find(r=>r.pool===prepared.pool&&r.year===prepared.year&&r.issue===prepared.issue);return evaluatePrepared(prepared,draw);}
function report(state,records){
 const next=clone(state),history=new Map(H.merge(records).map(r=>[r.pool+':'+r.year+':'+r.issue,r]));
 const entries=next.entries.filter(e=>!e.deletedAt).map(e=>{const prepared=prepare(e);return {...evaluatePrepared(prepared,history.get(e.pool+':'+e.year+':'+e.issue)),id:e.id};});
 const settled=entries.filter(e=>e.draw),pending=entries.filter(e=>!e.draw),sum=(items,field)=>items.reduce((s,r)=>{const total=s+r[field];if(!Number.isSafeInteger(total))throw Error('累计金额超出安全范围');return total;},0);
 return {entries,count:entries.length,settledCount:settled.length,pendingCount:pending.length,stakeCents:sum(entries,'stakeCents'),settledStakeCents:sum(settled,'stakeCents'),pendingStakeCents:sum(pending,'stakeCents'),payoutCents:sum(settled,'payoutCents'),rebateCents:sum(settled,'rebateCents'),profitCents:sum(settled,'profitCents'),netCents:sum(settled,'netCents')};
}
const api={storageKey,empty,prepare,append,remove,restore,evaluate,report};if(typeof module==='object'&&module.exports)module.exports=api;else root.SixZodiacStudy=api;
})(typeof globalThis!=='undefined'?globalThis:this);
