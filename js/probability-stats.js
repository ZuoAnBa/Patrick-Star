(function(root){'use strict';
const H=typeof module==='object'&&module.exports?require('./zodiac-history'):root.ZodiacHistory;
const S=typeof module==='object'&&module.exports?require('./bet-stats'):root.BetStats;
const pickCount=24;
const strategies=[['近60期热号','hot60'],['近120期热号','hot120'],['长期热号','longHot'],['近60期冷号','cold60'],['最久未开','gap']];
function rank(history,strategy,count=pickCount){
 const values=history.map(r=>r.special??r.numbers[6]),scores=Array(50).fill(0);
 if(strategy==='gap'){for(let n=1;n<=49;n++){const last=values.lastIndexOf(n);scores[n]=last<0?values.length:values.length-1-last;}}
 else if(strategy==='exp120'){for(let age=1;age<=values.length;age++)scores[values[values.length-age]]+=Math.pow(.5,age/120);}
 else{const window=strategy==='longHot'?values:values.slice(-Number(strategy.match(/\d+/)?.[0]||60));for(const n of window)scores[n]++;if(strategy==='cold60')for(let n=1;n<=49;n++)scores[n]*=-1;}
 return Array.from({length:49},(_,i)=>i+1).sort((a,b)=>scores[b]-scores[a]||a-b).slice(0,count);
}
function binomialTail(hits,n,p){
 if(!n)return null;if(hits===0)return 1;const logs=[];let choose=0;
 for(let k=0;k<=n;k++){if(k>=hits)logs.push(choose+k*Math.log(p)+(n-k)*Math.log1p(-p));if(k<n)choose+=Math.log(n-k)-Math.log(k+1);}
 const m=Math.max(...logs);return Math.min(1,Math.exp(m)*logs.reduce((s,v)=>s+Math.exp(v-m),0));
}
function chiSquareP(counts){
 const total=counts.reduce((a,b)=>a+b,0);if(!total)return null;
 const expected=total/49,x=counts.reduce((s,n)=>s+(n-expected)**2/expected,0)/2;
 if(!x)return 1;const logs=[];let logTerm=0;for(let k=0;k<24;k++){if(k)logTerm+=Math.log(x)-Math.log(k);logs.push(logTerm-x);}const m=Math.max(...logs);return Math.min(1,Math.exp(m)*logs.reduce((s,v)=>s+Math.exp(v-m),0));
}
function ranks(values){return values.map(v=>1+values.filter(n=>n<v).length+(values.filter(n=>n===v).length-1)/2);}
function correlation(a,b){a=ranks(a);b=ranks(b);const ma=a.reduce((s,v)=>s+v,0)/a.length,mb=b.reduce((s,v)=>s+v,0)/b.length;let top=0,aa=0,bb=0;for(let i=0;i<a.length;i++){top+=(a[i]-ma)*(b[i]-mb);aa+=(a[i]-ma)**2;bb+=(b[i]-mb)**2;}return aa&&bb?top/Math.sqrt(aa*bb):null;}
function headTransitions(records,pool,year){
 const history=H.merge(records).filter(r=>r.pool===pool&&r.year===year).sort((a,b)=>Number(a.issue)-Number(b.issue));
 const counts=Array.from({length:5},()=>Array(5).fill(0));let pairs=0,skippedGaps=0;
 for(let i=1;i<history.length;i++){
  const previous=history[i-1],current=history[i];
  // 缺期时不把最近保存的一期当作真正的上一期；各奖池和年份分别统计。
  if(Number(current.issue)!==Number(previous.issue)+1){skippedGaps++;continue;}
  counts[Math.floor(previous.numbers[6]/10)][Math.floor(current.numbers[6]/10)]++;pairs++;
 }
 const rows=counts.map((counts,head)=>{const total=counts.reduce((a,b)=>a+b,0);return {head,total,counts,rates:counts.map(n=>total?n/total:null)};});
 const latest=history.at(-1)||null;
 return {pool,year,count:history.length,pairs,skippedGaps,rows,baseline:[9,10,10,10,10].map(n=>n/49),latest:latest?{issue:latest.issue,date:latest.date,number:latest.numbers[6],head:Math.floor(latest.numbers[6]/10)}:null};
}
function headReplay(records,pool,year,strategy='high',stakeMode='ladder',headCount=2,window=0){
 if(!['high','low'].includes(strategy))throw Error('头数回测请选择高概率或低概率');
 if(!['ladder','fixed'].includes(stakeMode))throw Error('头数回测请选择升退档或固定20元');
 if(![2,3].includes(headCount))throw Error('头数回测请选择2个或3个头');
 if(![0,30,60,120].includes(window))throw Error('转移样本请选择全年累计、近30、60或120期');
 const history=H.merge(records).filter(r=>r.pool===pool&&r.year===year).sort((a,b)=>Number(a.issue)-Number(b.issue));
 // 固定档位沿用25码项目的不翻倍序列，金额不随所选头的9/10码改变。
 const levels=[20];if(stakeMode==='ladder')while(levels.at(-1)<200)levels.push(Math.min(200,Math.ceil(levels.at(-1)*25/22)));
 const counts=Array.from({length:5},()=>Array(5).fill(0));
 const transitions=[];let expired=0;
 const heads=Array.from({length:5},(_,head)=>({head,level:0,count:0,hits:0,stake:0,payout:0,rebateCents:0,maxUnit:0}));
 const details=[];let count=0,hits=0,skippedGaps=0,observations=0,stake=0,payout=0,rebateCents=0,maxUnit=0,firstIssue=null,lastIssue=null;
 for(let i=0;i<history.length;i++){
  const current=history[i],previous=history[i-1],consecutive=previous&&Number(current.issue)===Number(previous.issue)+1;
  if(window)while(expired<transitions.length&&transitions[expired].fromIssue<Number(current.issue)-window){
   const old=transitions[expired++];counts[old.from][old.to]--;
  }
  const previousHead=consecutive?Math.floor(previous.numbers[6]/10):null;
  const sample=consecutive?counts[previousHead].reduce((a,b)=>a+b,0):0;
  const selected=sample?Array.from({length:5},(_,head)=>head).sort((a,b)=>(strategy==='low'?counts[previousHead][a]-counts[previousHead][b]:counts[previousHead][b]-counts[previousHead][a])||a-b).slice(0,headCount):[];
  const bets=[];let periodStake=0,periodPayout=0;
  // 先用已知转移选择下注，再结算本期，最后才把本期开奖加入转移样本。
  const number=current.numbers[6],actualHead=Math.floor(number/10);
  for(const head of selected){
   const state=heads[head],unit=levels[state.level],cost=unit*(head===0?9:10),hit=head===actualHead,returned=hit?47*unit:0;
   const level=state.level;
   state.level=hit?Math.max(0,level-1):Math.min(levels.length-1,level+1);
   state.count++;if(hit)state.hits++;
   state.stake+=cost;state.payout+=returned;state.rebateCents+=cost*4;state.maxUnit=Math.max(state.maxUnit,unit);
   bets.push({head,rate:counts[previousHead][head]/sample,unit,level:level+1,nextUnit:levels[state.level],hit,stake:cost,payout:returned,profit:returned-cost});
   periodStake+=cost;periodPayout+=returned;maxUnit=Math.max(maxUnit,unit);
  }
  const status=selected.length?'bet':i>0&&!consecutive?'gap':'observe';
  if(selected.length){count++;if(selected.includes(actualHead))hits++;firstIssue??=current.issue;lastIssue=current.issue;}
  else if(status==='gap')skippedGaps++;else observations++;
  stake+=periodStake;payout+=periodPayout;rebateCents+=periodStake*4;
  details.push({issue:current.issue,date:current.date,number,actualHead,previousNumber:consecutive?previous.numbers[6]:null,previousHead,sample,status,bets,stake:periodStake,payout:periodPayout,rebate:periodStake*4/100,profit:periodPayout-periodStake,cumulativeProfit:payout-stake,cumulativeNet:payout-stake+rebateCents/100});
  if(consecutive){counts[previousHead][actualHead]++;transitions.push({fromIssue:Number(previous.issue),from:previousHead,to:actualHead});}
 }
 return {pool,year,strategy,stakeMode,headCount,window,levels,count,hits,rate:count?hits/count:null,firstIssue,lastIssue,observations,skippedGaps,stake,payout,rebate:rebateCents/100,profit:payout-stake,net:payout-stake+rebateCents/100,maxUnit,
  heads:heads.map(h=>({...h,nextUnit:levels[h.level],rebate:h.rebateCents/100,profit:h.payout-h.stake,net:h.payout-h.stake+h.rebateCents/100})),details};
}
function summarizeHeadReplay(details){
 let count=0,hits=0,stake=0,payout=0,rebateCents=0,expectedHits=0,lossRun=0,maxLossRun=0,peak=0,maxDrawdown=0;
 for(const d of details){
  if(d.status!=='bet')continue;
  count++;const hit=d.bets.some(b=>b.hit);if(hit){hits++;lossRun=0;}else maxLossRun=Math.max(maxLossRun,++lossRun);
  stake+=d.stake;payout+=d.payout;rebateCents+=d.stake*4;
  expectedHits+=d.bets.reduce((sum,b)=>sum+(b.head===0?9:10),0)/49;
  const profit=payout-stake;peak=Math.max(peak,profit);maxDrawdown=Math.max(maxDrawdown,peak-profit);
 }
 return {count,hits,rate:count?hits/count:null,baselineRate:count?expectedHits/count:null,stake,payout,rebate:rebateCents/100,profit:payout-stake,net:payout-stake+rebateCents/100,maxLossRun,maxDrawdown};
}
function headWindowStudy(records,pool,year){
 const history=H.merge(records).filter(r=>r.pool===pool&&r.year===year).sort((a,b)=>Number(a.issue)-Number(b.issue));
 const split=Math.floor(history.length*0.7),train=history.slice(0,split),validation=history.slice(split);
 const result={pool,year,count:history.length,split,trainRange:train.length?{from:train[0].issue,to:train.at(-1).issue}:null,validationRange:validation.length?{from:validation[0].issue,to:validation.at(-1).issue}:null,rows:[],selected:null,validationDetails:[]};
 if(history.length<30)return result;
 const candidates=[];
 for(const window of [0,30,60,120])for(const headCount of [2,3])for(const strategy of ['high','low']){
  const replay=headReplay(history,pool,year,strategy,'fixed',headCount,window),summary=summarizeHeadReplay(replay.details.slice(0,split));
  const row={id:window+':'+headCount+':'+strategy,window,headCount,strategy,train:summary,eligible:summary.count>=20};
  result.rows.push(row);candidates.push({row,replay});
 }
 // 仅训练段决定入选方法，后段盈亏和命中率均不参与排序。
 const selected=candidates.filter(c=>c.row.eligible).sort((a,b)=>b.row.train.net-a.row.train.net)[0];
 if(selected){
  result.validationDetails=selected.replay.details.slice(split);
  result.selected={...selected.row,validation:summarizeHeadReplay(result.validationDetails)};
 }
 return result;
}
function report(records,pool,year){
 const history=H.merge(records).filter(r=>r.pool===pool&&r.year<=year).sort((a,b)=>a.year-b.year||Number(a.issue)-Number(b.issue)),annual=history.filter(r=>r.year===year),counts=Array(49).fill(0);
 for(const r of history)counts[r.numbers[6]-1]++;
 const tested=strategies.map(([label,strategy])=>({label,strategy,hits:0,count:0,p:null}));let loss=0,sample=0;
 const previous=[],running=Array(49).fill(0);
 for(const r of history){
  if(r.year===year&&previous.length>=120){
   for(const t of tested){t.count++;if(rank(previous,t.strategy,pickCount).includes(r.numbers[6]))t.hits++;}
   loss+=Math.log((1/49)/((running[r.numbers[6]-1]+1)/(previous.length+49)));sample++;
  }
  running[r.numbers[6]-1]++;previous.push(r);
 }
 for(const t of tested){t.p=binomialTail(t.hits,t.count,pickCount/49);t.adjustedP=t.p===null?null:Math.min(1,t.p*tested.length);t.rate=t.count?t.hits/t.count*100:0;}
 const years=[...new Set(history.map(r=>r.year))],correlations=[];
 const yearCounts=y=>{const c=Array(49).fill(0);for(const r of history.filter(r=>r.year===y))c[r.numbers[6]-1]++;return c;};
 for(let i=1;i<years.length;i++)correlations.push([years[i-1]+'–'+years[i],correlation(yearCounts(years[i-1]),yearCounts(years[i]))]);
 const countIf=f=>annual.filter(r=>f(r.numbers[6])).length,pct=n=>annual.length?(n/annual.length*100).toFixed(2)+'%':'—';
 const headReplays=[2,3].flatMap(headCount=>['ladder','fixed'].flatMap(mode=>['high','low'].map(strategy=>headReplay(annual,pool,year,strategy,mode,headCount))));
 return {pickCount,baseline:pickCount/49,sample:history.length,annualCount:annual.length,latest:history.at(-1)||null,headTransitions:headTransitions(annual,pool,year),headReplays,headWindowStudy:headWindowStudy(annual,pool,year),headReplay:headReplays[0],headReplayLow:headReplays[1],headReplayFixed:headReplays[2],headReplayLowFixed:headReplays[3],range:history.length?history[0].date+' 至 '+history.at(-1).date:'暂无软件历史',chiP:chiSquareP(counts),logLoss:sample?loss/sample:null,
  candidates:rank(history,'longHot',pickCount).map(n=>[n,(counts[n-1]+1)/(history.length+49)*100]),tested,backtests:tested.map(t=>[t.label,t.rate,t.hits+'/'+t.count,t.p]),correlations,
  notes:['所选年份 '+year+' · '+annual.length+'期','大小：大 '+pct(countIf(n=>n>=25))+'，小 '+pct(countIf(n=>n<=24)),'单双：单 '+pct(countIf(n=>n%2===1))+'，双 '+pct(countIf(n=>n%2===0)),...['red','green','blue'].map((wave,i)=>['红波','绿波','蓝波'][i]+' '+pct(countIf(n=>S.wave(n)===wave)))],
  interval:'每期选24个不同特码，逐期回测仅使用当期之前的历史，至少120期预热；命中率按所选年份实际可回测期数计算。p值以24/49为随机基准，并列排序按号码从小到大；未做未来样本验证。'};
}
const api={rank,report,headTransitions,headReplay,headWindowStudy,binomialTail,chiSquareP,correlation};if(typeof module==='object'&&module.exports)module.exports=api;else root.ProbabilityStats=api;
})(typeof globalThis!=='undefined'?globalThis:this);
