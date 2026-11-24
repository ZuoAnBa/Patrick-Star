(function(root){'use strict';
const common=typeof module==='object'&&module.exports;
const F=common?require('./category-frequency'):root.CategoryFrequency;
const H=common?require('./zodiac-history'):root.ZodiacHistory;
const P=common?require('./personal-bets'):root.PersonalBets;
const S=common?require('./bet-stats'):root.BetStats;
const labels={合大:'合数大',合小:'合数小',合单:'合数单',合双:'合数双'};
function prepare(records,day=S.today()){
 if(!S.validDate(day)||day.slice(0,4)!=='2026'||day>S.today())throw Error('特殊导入仅支持2026年今日下注');
 const before=new Date(day+'T00:00:00Z');before.setUTCDate(before.getUTCDate()-1);
 const yesterday=before.toISOString().slice(0,10);
 const history=H.merge(records).filter(r=>r.pool==='oldao'&&r.year===2026&&r.date<day);
 const result=F.simulateManual(history,'oldao',2026,91,false,'opposite',100),plan=result.nextPlan;
 if(!plan)throw Error('无法生成今日老澳下注：'+result.nextReason);
 const source=history.find(r=>r.issue===result.lastIssue);
 const expectedIssue=Math.round((Date.parse(day+'T00:00:00Z')-Date.parse('2026-01-01T00:00:00Z'))/86400000)+1;
 if(source.date!==yesterday||plan.issue!==expectedIssue)throw Error('老澳历史尚未对应到'+yesterday+'，请先读取软件开奖并补齐记录后再导入今日下注');
 const text=['老澳',...plan.items.map(r=>(labels[r.selection]||r.selection)+'各'+r.unit),'','总：'+plan.total+'元'].join('\n');
 return {date:day,pool:'oldao',year:2026,strategy:'opposite',step:91,doubleEveryFive:false,unitCap:100,sourceDate:source.date,sourceIssue:source.issue,issue:plan.issue,text,totalCents:plan.total*100};
}
function append(state,proposal,now=new Date().toISOString()){
 const ids=new Set(state.rounds.flatMap(round=>P.active(round).map(entry=>entry.id)));
 if(state.audit.some(item=>item.action==='special-import'&&item.date===proposal.date&&item.entryIds.some(id=>ids.has(id))))throw Error('今日已特殊导入，请在今日明细查看，避免重复登记');
 const next=P.appendSpecialSlip(state,proposal.text,{date:proposal.date},now),oldIds=new Set(state.rounds.flatMap(round=>round.entries.map(entry=>entry.id)));
 const entryIds=next.rounds.flatMap(round=>round.entries.filter(entry=>!oldIds.has(entry.id)).map(entry=>entry.id));
 next.audit.push({action:'special-import',...proposal,entryIds,at:now});return next;
}
const api={prepare,append};if(common)module.exports=api;else root.PersonalSpecialImport=api;
})(typeof globalThis!=='undefined'?globalThis:this);
