(function(root){'use strict';
const H=typeof module==='object'&&module.exports?require('./zodiac-history'):root.ZodiacHistory;
const S=typeof module==='object'&&module.exports?require('./bet-stats'):root.BetStats;
const Slip=typeof module==='object'&&module.exports?require('./bet-slip'):root.BetSlip;
const animals=[...'鼠牛虎兔龙蛇马羊猴鸡狗猪'];
const strategies=[['year','固定当年生肖'],['hot10','近10期热肖'],['hot30','近30期热肖'],['hot60','近60期热肖'],['cold10','近10期冷肖'],['cold30','近30期冷肖'],['cold60','近60期冷肖'],['longHot','当年累计热肖'],['longCold','当年累计冷肖'],['gap','最久未出现生肖']];
function choose(n,k){if(k<0||k>n)return 0;let v=1;for(let i=1;i<=k;i++)v=v*(n-i+1)/i;return Math.round(v);}
function basket(selected,year,unitCents=10000,pool='newao'){
 if(!S.pools[pool]||!Number.isInteger(year)||year<1900||year>2200||selected.some(a=>!animals.includes(a))||new Set(selected).size!==selected.length)throw Error('请选择有效年份、奖池及不重复生肖');
 if(!Number.isSafeInteger(unitCents)||unitCents<=0||!Number.isSafeInteger(unitCents*24))throw Error('每肖金额须大于0且在安全范围内');
 const parts=selected.map(animal=>{const rule=S.payoutRule('singleZodiac',[animal],pool,null,year);return {animal,count:Slip.zodiacNumbers(animal,year).length,payout:Number((BigInt(unitCents)*BigInt(Math.round(rule.odds*100))+50n)/100n),rebate:Number((BigInt(unitCents)*BigInt(Math.round(rule.rebatePercent*100))+5000n)/10000n)};});
 const stakeCents=unitCents*selected.length,rebateCents=parts.reduce((s,p)=>s+p.rebate,0),other=49-parts.reduce((s,p)=>s+p.count,0);
 let hitWays=0,profitWays=0,netProfitWays=0,totalWays=0;
 // 枚举各生肖出现的号码个数，用超几何权重计算7个不重复号码的概率。
 function walk(index,left,ways,payout,hit){
  if(index===parts.length){const weight=ways*choose(other,left);totalWays+=weight;if(hit)hitWays+=weight;if(payout>stakeCents)profitWays+=weight;if(payout+rebateCents>stakeCents)netProfitWays+=weight;return;}
  const part=parts[index];for(let take=0;take<=Math.min(part.count,left);take++)walk(index+1,left-take,ways*choose(part.count,take),payout+(take?part.payout:0),hit||take>0);
 }
 walk(0,7,1,0,false);const denominator=choose(49,7);
 return {selected:selected.slice(),unitCents,stakeCents,rebateCents,atLeastOne:hitWays/denominator,profitProbability:profitWays/denominator,netProfitProbability:netProfitWays/denominator,totalWays};
}
function pick(previous,strategy,year){
 if(strategy==='year')return S.zodiac(1,year);
 const scores=Object.fromEntries(animals.map(a=>[a,0]));
 if(strategy==='gap'){
  for(const animal of animals){let last=-1;for(let i=previous.length-1;i>=0;i--)if(previous[i].has(animal)){last=i;break;}scores[animal]=last<0?previous.length:previous.length-1-last;}
 }else{
  const window=Number(strategy.match(/\d+/)?.[0]||0),history=window?previous.slice(-window):previous;
  for(const present of history)for(const animal of present)scores[animal]++;
  if(strategy.startsWith('cold')||strategy==='longCold')for(const animal of animals)scores[animal]*=-1;
 }
 return animals.slice().sort((a,b)=>scores[b]-scores[a]||animals.indexOf(a)-animals.indexOf(b))[0];
}
function replaySummary(details){
 let stakeCents=0,payoutCents=0,rebateCents=0,hits=0,lossRun=0,maxLossRun=0,peak=0,maxDrawdownCents=0;
 for(const d of details){stakeCents+=d.stakeCents;payoutCents+=d.payoutCents;rebateCents+=d.rebateCents;if(d.hit){hits++;lossRun=0;}else maxLossRun=Math.max(maxLossRun,++lossRun);const net=payoutCents-stakeCents+rebateCents;peak=Math.max(peak,net);maxDrawdownCents=Math.max(maxDrawdownCents,peak-net);}
 const count=details.length;
 return {count,hits,rate:count?hits/count:null,baselineRate:count?details.reduce((s,d)=>s+d.theory,0)/count:null,stakeCents,payoutCents,rebateCents,profitCents:payoutCents-stakeCents,netCents:payoutCents-stakeCents+rebateCents,maxLossRun,maxDrawdownCents};
}
function backtest(records,pool,date,unitCents=10000){
 if(!S.pools[pool]||!S.validDate(date))throw Error('请选择有效奖池和截止日期');
 if(!Number.isSafeInteger(unitCents)||unitCents<=0||!Number.isSafeInteger(unitCents*20000))throw Error('回测每肖金额须大于0且在安全范围内');
 const year=Number(date.slice(0,4)),history=H.merge(records).filter(r=>r.pool===pool&&r.year===year&&r.date<=date).sort((a,b)=>Number(a.issue)-Number(b.issue));
 const previous=[],rows=strategies.map(([strategy,label])=>({strategy,label,details:[]}));let gaps=0;
 for(let i=0;i<history.length;i++){
  const record=history[i],present=new Set(record.numbers.map(n=>S.zodiac(n,year)));
  if(i&&Number(record.issue)!==Number(history[i-1].issue)+1)gaps++;
  if(previous.length>=60)for(const row of rows){
   const animal=pick(previous,row.strategy,year),hit=present.has(animal),rule=S.payoutRule('singleZodiac',[animal],pool,null,year);
   const payoutCents=hit?Number((BigInt(unitCents)*BigInt(Math.round(rule.odds*100))+50n)/100n):0,rebateCents=Number((BigInt(unitCents)*BigInt(Math.round(rule.rebatePercent*100))+5000n)/10000n);
   row.details.push({issue:record.issue,date:record.date,animal,hit,odds:rule.odds,rebatePercent:rule.rebatePercent,theory:H.theoretical([animal],year),stakeCents:unitCents,payoutCents,rebateCents,profitCents:payoutCents-unitCents,netCents:payoutCents-unitCents+rebateCents,numbers:record.numbers.slice()});
  }
  previous.push(present);
 }
 const split=Math.floor(Math.max(0,history.length-60)*0.7);
 for(const row of rows){row.total=replaySummary(row.details);row.train=replaySummary(row.details.slice(0,split));row.validation=replaySummary(row.details.slice(split));row.latestCandidate=pick(previous,row.strategy,year);}
 // 只按训练命中率选择；同命中率比较训练含水盈亏，再保留固定方法顺序。
 const selected=rows.filter(r=>r.train.count>=20).slice().sort((a,b)=>b.train.rate-a.train.rate||b.train.netCents-a.train.netCents)[0]||null;
 return {pool,year,date,unitCents,historyCount:history.length,warmup:Math.min(60,history.length),gaps,count:Math.max(0,history.length-60),split,firstIssue:rows[0].details[0]?.issue||null,lastIssue:history.at(-1)?.issue||null,selected:selected?.strategy||null,rows};
}
function report(records,pool,date){
 if(!S.pools[pool]||!S.validDate(date))throw Error('请选择有效奖池和日期');
 const year=Number(date.slice(0,4)),history=H.merge(records).filter(r=>r.pool===pool&&r.year===year&&r.date<date).sort((a,b)=>Number(a.issue)-Number(b.issue));
 const recent=history.slice(-60),presence=r=>new Set(r.numbers.map(n=>S.zodiac(n,year)));
 const all=history.map(presence),last=recent.map(presence);
 return {pool,year,date,count:history.length,recentCount:recent.length,latest:history.at(-1)||null,rows:animals.map(animal=>{const rule=S.payoutRule('singleZodiac',[animal],pool,null,year);return {animal,numbers:Slip.zodiacNumbers(animal,year),theory:H.theoretical([animal],year),hits:all.filter(set=>set.has(animal)).length,recentHits:last.filter(set=>set.has(animal)).length,...rule};}).sort((a,b)=>b.theory-a.theory||animals.indexOf(a.animal)-animals.indexOf(b.animal))};
}
const api={basket,report,backtest};if(typeof module==='object'&&module.exports)module.exports=api;else root.SingleZodiacAnalysis=api;
})(typeof globalThis!=='undefined'?globalThis:this);
