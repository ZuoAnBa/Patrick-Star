(function(root){'use strict';
const S=typeof module==='object'&&module.exports?require('./bet-stats'):root.BetStats;
const Slip=typeof module==='object'&&module.exports?require('./bet-slip'):root.BetSlip;
const H=typeof module==='object'&&module.exports?require('./zodiac-history'):root.ZodiacHistory;
const names=['大','小','单','双','家禽','野兽','合大','合小','合单','合双','红波','绿波','蓝波'];
const numberCache=new Map();
function matches(name,n,year){if(name==='家禽'||name==='野兽'){const domestic='牛马羊鸡狗猪'.includes(S.zodiac(n,year));return name==='家禽'?domestic:!domestic;}if(!numberCache.has(name))numberCache.set(name,new Set(Slip.expand(name)));return numberCache.get(name).has(n);}
function validStep(step){if(!Number.isInteger(step)||step<1||step>500)throw Error('分段间隔须为1—500的整数');return step;}
function build(records,intervals=[50,100]){intervals=[...new Set(intervals.map(validStep))];records=H.merge(records);return {names,data:Object.keys(S.pools).map(pool=>{
const history=records.filter(r=>r.pool===pool).sort((a,b)=>b.year-a.year||Number(b.issue)-Number(a.issue));
const blocks=[...new Set(history.map(r=>r.year))].flatMap(year=>{const annual=history.filter(r=>r.year===year),max=Math.max(...annual.map(r=>Number(r.issue)));return intervals.flatMap(step=>Array.from({length:Math.ceil(max/step)},(_,i)=>{const start=i*step+1,end=(i+1)*step,a=annual.filter(r=>Number(r.issue)>=start&&Number(r.issue)<=end).sort((x,y)=>Number(x.issue)-Number(y.issue));return {year,step,kind:step===50?'fifty':step===100?'hundred':'custom',label:`第${start}—${end}期`,count:a.length,partial:a.length<step,from:a[0]?.date,to:a.at(-1)?.date,fromIssue:a[0]?year+'/'+a[0].issue:'',toIssue:a.at(-1)?year+'/'+a.at(-1).issue:'',hits:names.map(name=>a.filter(r=>matches(name,r.numbers[6],year)).length)};}).filter(b=>b.count));});
return {pool,name:S.pools[pool],count:history.length,latest:history[0]||null,blocks};})};}
function theory(year){return names.map(name=>Array.from({length:49},(_,i)=>i+1).filter(n=>matches(name,n,year)).length);}
const categories=[['大小',['大','小']],['单双',['单','双']],['家禽野兽',['家禽','野兽']],['合数大小',['合大','合小']],['合数单双',['合单','合双']]];
function validStop(issue){if(!Number.isInteger(issue)||issue<1||issue>10000)throw Error('截止期号须为1—10000的整数');return issue;}
function validUnitCap(cap){if(cap!==Infinity&&(!Number.isInteger(cap)||cap<20||cap>1000000))throw Error('每号上限须为20—1000000的整数');return cap;}
function playSelection(target,category,selection,year,start,end,doubleEveryFive=true,unitCap=Infinity){
 const details=[];
  const dynamic=typeof selection==='function',getNumbers=side=>Array.from({length:49},(_,i)=>i+1).filter(n=>matches(side,n,year));
  const levels=[20];
  let balance=0,stake=0,payout=0,rebate=0,maxUnit=0,hits=0,nextSelection=dynamic?null:selection,nextCount=0;
  for(const record of target){
   const side=dynamic?selection(Number(record.issue)):selection;
   nextSelection=dynamic?selection(Number(record.issue)+1):selection;
   nextCount=getNumbers(nextSelection).length;
   if(!side)continue;
   const numbers=getNumbers(side);
   const unit=levels.at(-1),level=levels.length,recoveryTarget=levels.length>1?levels.at(-2)*numbers.length:0;
   const cost=unit*numbers.length,hit=numbers.includes(record.numbers[6]),returned=hit?unit*47:0;
   if(!Number.isSafeInteger(cost*100)||!Number.isSafeInteger((stake+cost)*100))throw Error('追亏金额过大，无法精确统计，已停止模拟');
   balance+=returned-cost;stake+=cost;payout+=returned;rebate+=cost*4;maxUnit=Math.max(maxUnit,unit);if(hit)hits++;
   const increase=!hit;
   if(!increase){if(levels.length>1)levels.pop();}
   else {
    // 初始20为第1档；第6、11、16……档，将本期本金的追回目标翻倍后向上取整。
    const multiplier=doubleEveryFive&&level%5===0?2:1;
    const nextUnit=Math.min(unitCap,Math.max(20,Math.ceil(cost*multiplier/(47-nextCount))));
    if(!Number.isSafeInteger(nextUnit*100))throw Error('追亏金额过大，无法精确统计，已停止模拟');
    if(nextUnit>unit)levels.push(nextUnit);
   }
   const nextRecoveryTarget=levels.length>1?levels.at(-2)*nextCount:0;
   details.push({category,selection:side,issue:record.issue,unit,stake:cost,payout:returned,profit:returned-cost,segmentBalance:balance,recoveryTarget,nextRecoveryTarget,nextSelection,nextUnit:levels.at(-1),level,nextLevel:levels.length,nextDoubled:doubleEveryFive&&increase&&level%5===0,rebate:cost*4/100});
  }
const water=rebate/100;const row={category,selection:dynamic?details.at(-1)?.selection||null:selection,nextSelection,start,end,count:details.length,stake,payout,rebate:water,profit:payout-stake,net:payout-stake+water,hits,maxUnit,recoveryTarget:levels.length>1?levels.at(-2)*nextCount:0,nextUnit:levels.at(-1)};
 return {row,details};
}
function simulate(records,pool,year,step,stopIssue=300){
validStep(step);
validStop(stopIssue);
const history=H.merge(records).filter(r=>r.pool===pool&&r.year===year&&Number(r.issue)<=stopIssue).sort((a,b)=>Number(a.issue)-Number(b.issue));
const rows=[],details=[];let totalStake=0,totalPayout=0,totalRebate=0;
const max=Math.max(0,...history.map(r=>Number(r.issue)));
for(let start=step+1;start<=max;start+=step){
 const previous=history.filter(r=>Number(r.issue)>=start-step&&Number(r.issue)<start),target=history.filter(r=>Number(r.issue)>=start&&Number(r.issue)<start+step);
 if(previous.length!==step||!target.length)continue;
 for(const [category,choices] of categories){
  const scores=choices.map(name=>({name,hits:previous.filter(r=>matches(name,r.numbers[6],year)).length}));
  scores.sort((a,b)=>b.hits-a.hits);const selection=scores[0].name;
  const played=playSelection(target,category,selection,year,start,start+step-1);
  played.row.previousHits=scores[0].hits;played.row.tied=scores.filter(s=>s.hits===scores[0].hits).length>1;
  rows.push(played.row);details.push(...played.details);
  totalStake+=played.row.stake;totalPayout+=played.row.payout;totalRebate+=played.row.rebate;

 }
}
return {stopIssue,rows,details,stake:totalStake,payout:totalPayout,rebate:totalRebate,profit:totalPayout-totalStake,net:totalPayout-totalStake+totalRebate};
}
function summarizeSimulation(sim,includeRebate=false){
 const segments=[...new Map(sim.rows.map(r=>[r.start,{start:r.start,end:r.end,count:r.count}])).values()].sort((a,b)=>a.start-b.start);
 const cents=r=>Math.round((includeRebate?r.net:r.profit)*100);
 const rows=categories.map(([category])=>{const values=segments.map(s=>{const found=sim.rows.find(r=>r.category===category&&r.start===s.start);return found?cents(found):null;});return {category,values:values.map(v=>v===null?null:v/100),total:values.reduce((sum,v)=>sum+(v||0),0)/100};});
 const segmentTotals=segments.map((s,i)=>rows.reduce((sum,r)=>sum+Math.round((r.values[i]||0)*100),0));
 let cumulative=0;const cumulativeTotals=segmentTotals.map(value=>(cumulative+=value)/100);
 return {segments,rows,segmentTotals:segmentTotals.map(v=>v/100),cumulativeTotals,total:cumulative/100};
}
function evaluateInterval(records,pool,year,step,stopIssue=300){
 try{
  const sim=simulate(records,pool,year,step,stopIssue);
  if(!sim.rows.length)return {step,status:'empty',reason:'没有完整上一段及后续开奖'};
  const issues=[...new Set(sim.details.map(r=>Number(r.issue)))].sort((a,b)=>a-b);
  return {step,status:'ok',profit:sim.profit,stake:sim.stake,payout:sim.payout,count:issues.length,first:issues[0],last:issues.at(-1),maxUnit:Math.max(...sim.rows.map(r=>r.maxUnit)),byCategory:Object.fromEntries(categories.map(([name])=>[name,sim.rows.filter(r=>r.category===name).reduce((sum,r)=>sum+r.profit,0)]))};
 }catch(e){return {step,status:'error',reason:e.message};}
}
function manualLineRule(olderScores,newerScores,previousSelection,olderSelection,baseline){
 const pickHigh=(scores,preferred)=>scores.slice().sort((a,b)=>b.hits/b.count-a.hits/a.count || (a.selection===preferred?-1:b.selection===preferred?1:0))[0];
 // 所有参考段须完整，用原始次数判定，不能用显示时四舍五入后的百分比。
 const highOlder=pickHigh(olderScores,olderSelection||baseline),highNewer=pickHigh(newerScores,previousSelection||baseline);
 const endpoint=newerScores.find(r=>r.selection===previousSelection);if(!endpoint)throw Error('上一段方向无效');
 const from=highOlder.hits/highOlder.count,to=endpoint.hits/endpoint.count;
 const incoming=highOlder.selection===endpoint.selection?'flat':'slant';
 const rising=to>=from,projected=to-Math.abs(to-from);
 const keep=rising||(2*endpoint.hits*highOlder.count-highOlder.hits*endpoint.count)*2>endpoint.count*highOlder.count;
 const outgoing=keep?incoming:incoming==='flat'?'slant':'flat';
 const defaultSelection=outgoing==='flat'?highNewer.selection:newerScores.find(r=>r.selection!==highNewer.selection).selection;
 return {defaultSelection,incoming,outgoing,keep,rising,from,to,projected,startSelection:highNewer.selection};
}
function manualChoices(records,pool,year,index,decisions=[],step=90,strategy='line'){
 validStep(step);
 if(!['line','high'].includes(strategy))throw Error('选方向方法无效');
 if(!Number.isInteger(index)||index<0||index>100)throw Error('分段编号无效');
 const history=H.merge(records).filter(r=>r.pool===pool&&r.year===year);
 return categories.map(([category,options])=>{
  const baselineScores=options.map(selection=>({selection,hits:Array.from({length:49},(_,i)=>i+1).filter(n=>matches(selection,n,year)).length,count:49}));
  const baseline=baselineScores.slice().sort((a,b)=>a.hits-b.hits)[0].selection;
  const segmentScores=segment=>{const observation=history.filter(r=>Number(r.issue)>=segment*step+1&&Number(r.issue)<=(segment+1)*step);if(observation.length!==step)throw Error('默认画线需要完整第'+(segment*step+1)+'—'+((segment+1)*step)+'期记录');return options.map(selection=>({selection,hits:observation.filter(r=>matches(selection,r.numbers[6],year)).length,count:step}));};
  const actual=[];let result;
  for(let current=0;current<=index;current++){
   if(current===0)result={category,scores:baselineScores,defaultSelection:baseline,reason:'当年理论基准24/49≈49.0%，第一期即开始',rule:null};
   else if(strategy==='high'){const scores=segmentScores(current-1),preferred=actual[current-1];const sorted=scores.slice().sort((a,b)=>b.hits-a.hits||(a.selection===preferred?-1:b.selection===preferred?1:0));result={category,scores,defaultSelection:sorted[0].selection,reason:'延续上一完整段开出率较高项；并列保留原方向',rule:null};}
   else if(current===1){const scores=segmentScores(0),preferred=actual[0];const sorted=scores.slice().sort((a,b)=>a.hits-b.hits||(a.selection===preferred?-1:b.selection===preferred?1:0));result={category,scores,defaultSelection:sorted[0].selection,reason:'第二段默认选择第一段开出率较低项；并列保留原方向',rule:null};}
   else{const older=segmentScores(current-2),newer=segmentScores(current-1),rule=manualLineRule(older,newer,actual[current-1],actual[current-2],baseline);const pct=n=>(n*100).toFixed(1)+'%';result={category,scores:newer,defaultSelection:rule.defaultSelection,rule,reason:rule.rising?'前两段连线 '+pct(rule.from)+' → '+pct(rule.to)+' 上升或持平，延续'+(rule.outgoing==='flat'?'横线':'斜线'):'前两段连线 '+pct(rule.from)+' → '+pct(rule.to)+' 下降，外推 '+pct(rule.projected)+(rule.keep?' >50%，延续':' ≤50%，反转')+(rule.outgoing==='flat'?'横线':'斜线')};}
   actual[current]=options.includes(decisions[current]?.[category])?decisions[current][category]:result.defaultSelection;
  }
  return {...result,lowest:result.defaultSelection,tied:result.scores[0].hits===result.scores[1].hits};
 });
}
function manualSegment(records,pool,year,index,choices,step=90,doubleEveryFive=true,unitCap=Infinity,strategy='line'){
 validStep(step);
 validUnitCap(unitCap);
 if(!Number.isInteger(index)||index<0||index>100)throw Error('分段编号无效');
 const start=index*step+1,end=start+step-1,betStart=start;
 const history=H.merge(records).filter(r=>r.pool===pool&&r.year===year);
 const candidates=history.filter(r=>Number(r.issue)>=betStart&&Number(r.issue)<=end).sort((a,b)=>Number(a.issue)-Number(b.issue));
 const target=[];let expected=betStart;for(const record of candidates){if(Number(record.issue)!==expected)break;target.push(record);expected++;}
 if(index===0&&strategy!=='opposite'){const initial=manualChoices(history,pool,year,0,[],step);for(const row of initial)if(choices?.[row.category]!==row.lowest)throw Error('第一段'+row.category+'须按当年理论基准49.0%选择'+row.lowest);}
 const rows=[],details=[];
 const byIssue=new Map(history.map(r=>[Number(r.issue),r]));
 for(const [category,options] of categories){
  if(strategy!=='opposite'&&!options.includes(choices?.[category]))throw Error('请选择'+category+'的下注方向');
  const selection=strategy==='opposite'?issue=>{const previous=byIssue.get(issue-1);return previous?options.find(side=>!matches(side,previous.numbers[6],year)):null;}:choices[category];
  const played=playSelection(target,category,selection,year,betStart,end,doubleEveryFive,unitCap);rows.push(played.row);details.push(...played.details);
 }
 const sum=field=>rows.reduce((s,r)=>s+Math.round(r[field]*100),0)/100;
 const maxUnit=target.length?Math.max(...rows.map(r=>r.maxUnit)):0;
 const periods=new Map();for(const r of details)periods.set(r.issue,(periods.get(r.issue)||0)+r.stake);
 return {start,end,betStart,rows,details,lastIssue:target.at(-1)?.issue||null,count:target.length,betCount:rows[0].count,missing:end-betStart+1-target.length,complete:target.length===end-betStart+1,stake:sum('stake'),payout:sum('payout'),profit:sum('profit'),rebate:sum('rebate'),net:sum('net'),maxUnit,maxPeriodStake:Math.max(0,...periods.values())};
}
function mergeNumberBets(items,year){
 const amounts=Array(49).fill(0);
 for(const item of items){
  const numbers=item.numbers||Array.from({length:49},(_,i)=>i+1).filter(n=>matches(item.selection,n,year));
  for(const n of numbers){amounts[n-1]+=item.unit;if(!Number.isSafeInteger(amounts[n-1]*100))throw Error('合并金额过大，无法精确统计');}
 }
 const deduction=Math.min(...amounts),rawStake=amounts.reduce((sum,n)=>sum+n,0);
 if(!Number.isSafeInteger(rawStake*100))throw Error('合并金额过大，无法精确统计');
 const numberBets=amounts.map((raw,i)=>({number:i+1,raw,unit:raw-deduction}));
 return {numberBets,deduction,rawStake,stake:rawStake-deduction*49,maxUnit:Math.max(...numberBets.map(r=>r.unit))};
}
function simulateCombined(records,pool,year,step,doubleEveryFive,unitCap){
 // 两种原方法的方向与升退档保持独立；实际账本按合并扣减后的号码金额结算。
 const high=simulateManual(records,pool,year,step,doubleEveryFive,'high',unitCap),opposite=simulateManual(records,pool,year,step,doubleEveryFive,'opposite',unitCap);
 const byIssue=new Map();
 for(const part of [high,opposite])for(const detail of part.details){if(!byIssue.has(detail.issue))byIssue.set(detail.issue,[]);byIssue.get(detail.issue).push({selection:detail.selection,unit:detail.unit});}
 const history=new Map(H.merge(records).filter(r=>r.pool===pool&&r.year===year).map(r=>[r.issue,r]));
 const details=[];let profitCents=0,waterCents=0,totalSaved=0,deductedCount=0;
 const rows=high.rows.map(segment=>{
  const periods=[];
  for(let issue=segment.start;issue<=Math.min(segment.end,Number(high.lastIssue));issue++){
   const key=String(issue),merged=mergeNumberBets(byIssue.get(key)||[],year),record=history.get(key);
   const payout=merged.numberBets[record.numbers[6]-1].unit*47,profit=payout-merged.stake,rebateCents=merged.stake*4;
   const detail={issue:key,...merged,payout,profit,rebate:rebateCents/100,net:(profit*100+rebateCents)/100};
   periods.push(detail);details.push(detail);totalSaved+=merged.rawStake-merged.stake;if(merged.deduction>0)deductedCount++;
  }
  const stake=periods.reduce((s,r)=>s+r.stake,0),payout=periods.reduce((s,r)=>s+r.payout,0),profit=payout-stake,rebateCents=stake*4;
  profitCents+=profit*100;waterCents+=rebateCents;
  if(!Number.isSafeInteger(profitCents)||!Number.isSafeInteger(waterCents))throw Error('合并金额过大，无法精确统计');
  return {...segment,betCount:periods.filter(r=>r.stake>0).length,stake,payout,profit,rebate:rebateCents/100,net:(profit*100+rebateCents)/100,maxUnit:Math.max(0,...periods.map(r=>r.maxUnit)),cumulative:profitCents/100,cumulativeNet:(profitCents+waterCents)/100};
 });
 let nextPlan=null;
 if(high.nextPlan&&opposite.nextPlan){
  const merged=mergeNumberBets([...high.nextPlan.items,...opposite.nextPlan.items],year),groups=new Map();
  for(const r of merged.numberBets)if(r.unit>0){if(!groups.has(r.unit))groups.set(r.unit,[]);groups.get(r.unit).push(r.number);}
  const items=[...groups].map(([unit,numbers])=>({numbers,unit,count:numbers.length,stake:unit*numbers.length}));
  nextPlan={...high.nextPlan,items,total:merged.stake,deduction:merged.deduction,rawStake:merged.rawStake};
 }
 return {step,doubleEveryFive,strategy:'combined',unitCap,rows,lines:[],details,nextPlan,nextReason:nextPlan?'':high.nextReason||opposite.nextReason,totalProfit:profitCents/100,totalRebate:waterCents/100,totalNet:(profitCents+waterCents)/100,maxUnit:Math.max(0,...rows.map(r=>r.maxUnit)),count:rows.reduce((s,r)=>s+r.betCount,0),lastIssue:high.lastIssue,availableMax:high.availableMax,totalSaved,deductedCount};
}
function simulateAdaptive45(records,pool,year,step,unitCap){
 if(step<=45)throw Error('前45期判向需要每段超过45期，香港34期分段不适用');
 const history=H.merge(records).filter(r=>r.pool===pool&&r.year===year).sort((a,b)=>Number(a.issue)-Number(b.issue));
 const byIssue=new Map(history.map(r=>[Number(r.issue),r])),max=Math.max(0,...byIssue.keys()),contiguous=[];
 for(let issue=1;issue<=max;issue++){const record=byIssue.get(issue);if(!record)break;contiguous.push(record);}
 const rows=[],details=[];let profitCents=0,rebateCents=0;
 const direction=(options,same)=>issue=>{const previous=byIssue.get(issue-1);return previous?options.find(side=>matches(side,previous.numbers[6],year)===same):null;};
 for(let start=1;start<=contiguous.length;start+=step){
  const end=start+step-1,target=contiguous.slice(start-1,end),observation=target.slice(0,45),evaluation=target.slice(45);
  const observed=categories.map(([category,options])=>playSelection(observation,category,direction(options,false),year,start,start+44,false,unitCap).row);
  const observationProfit=observed.reduce((sum,r)=>sum+Math.round(r.profit*100),0),observationRebate=observed.reduce((sum,r)=>sum+Math.round(r.rebate*100),0);
  const chosenDirection=observation.length===45?(observationProfit+observationRebate>=0?'same':'opposite'):null;
  // 第46期只根据前45期结果选方向，并使用新追亏链从20元开始。
  const played=chosenDirection?categories.map(([category,options])=>playSelection(evaluation,category,direction(options,chosenDirection==='same'),year,start+45,end,false,unitCap)):[];
  const currentDetails=played.flatMap(r=>r.details);details.push(...currentDetails);
  const stake=currentDetails.reduce((sum,r)=>sum+Math.round(r.stake*100),0),payout=currentDetails.reduce((sum,r)=>sum+Math.round(r.payout*100),0),water=currentDetails.reduce((sum,r)=>sum+Math.round(r.rebate*100),0);
  profitCents+=payout-stake;rebateCents+=water;
  rows.push({start,end,count:target.length,betCount:evaluation.length,complete:target.length===step,evalStart:start+45,observationCount:observation.length,observationProfit:observationProfit/100,observationRebate:observationRebate/100,observationNet:(observationProfit+observationRebate)/100,direction:chosenDirection,stake:stake/100,payout:payout/100,profit:(payout-stake)/100,rebate:water/100,net:(payout-stake+water)/100,maxUnit:Math.max(0,...currentDetails.map(r=>r.unit)),cumulative:profitCents/100,cumulativeNet:(profitCents+rebateCents)/100});
 }
 return {step,strategy:'adaptive45',doubleEveryFive:false,unitCap,rows,lines:[],details,totalProfit:profitCents/100,totalRebate:rebateCents/100,totalNet:(profitCents+rebateCents)/100,maxUnit:Math.max(0,...rows.map(r=>r.maxUnit)),count:rows.reduce((sum,r)=>sum+r.betCount,0),lastIssue:contiguous.at(-1)?.issue||null,availableMax:max,nextPlan:null,nextReason:'前45期判向方法只展示第46期起的收益回测。'};
}
function simulateManual(records,pool,year,step=pool==='xianggang'?34:91,doubleEveryFive=true,strategy='line',unitCap=Infinity){
 validStep(step);
 validUnitCap(unitCap);
 if(typeof doubleEveryFive!=='boolean')throw Error('翻倍模式无效');
 if(!['line','high','opposite','combined','adaptive45'].includes(strategy))throw Error('选方向方法无效');
 if(strategy==='adaptive45'){
  if(doubleEveryFive)throw Error('前45期判向方法只支持不翻倍');
  return simulateAdaptive45(records,pool,year,step,unitCap);
 }
 if(strategy==='combined')return simulateCombined(records,pool,year,step,doubleEveryFive,unitCap);
 const history=H.merge(records).filter(r=>r.pool===pool&&r.year===year),decisions=[],segments=[];
 const max=Math.max(0,...history.map(r=>Number(r.issue)));
 for(let index=0;index<Math.ceil(max/step)&&index<=100;index++){
  const choices=strategy==='opposite'?{}:Object.fromEntries(manualChoices(history,pool,year,index,decisions,step,strategy).map(r=>[r.category,r.defaultSelection]));
  const result=manualSegment(history,pool,year,index,choices,step,doubleEveryFive,unitCap,strategy);
  if(!result.count)break;
  decisions.push(choices);segments.push(result);
  if(!result.complete)break;
 }
 let running=0,water=0;const rows=segments.map(r=>{running+=Math.round(r.profit*100);water+=Math.round(r.rebate*100);return {start:r.start,end:r.end,count:r.count,betCount:r.betCount,profit:r.profit,rebate:r.rebate,net:r.net,maxUnit:r.maxUnit,cumulative:running/100,cumulativeNet:(running+water)/100,complete:r.complete};});
 const lines=strategy==='opposite'?[]:categories.map(([category,sides])=>{
  const baseline=manualChoices([],pool,year,0).find(r=>r.category===category);
  const columns=[{label:'当年理论基准',chosen:baseline.defaultSelection,count:49,hits:Object.fromEntries(baseline.scores.map(r=>[r.selection,r.hits]))},...segments.map(r=>{const row=r.rows.find(x=>x.category===category);return {label:r.start+'—'+r.end+'期',chosen:row.selection,count:r.count,hits:Object.fromEntries(sides.map(side=>[side,side===row.selection?row.hits:r.count-row.hits]))};})];
  const arrows=[];for(let i=1;i<columns.length;i++){const older=columns[i-1],newer=columns[i];const high=Math.max(...sides.map(side=>older.hits[side]));const from=i===1?older.chosen:older.hits[older.chosen]===high?older.chosen:sides.find(side=>older.hits[side]===high);const to=newer.chosen;arrows.push({fromIndex:i-1,toIndex:i,from,to,slant:from!==to,rising:newer.hits[to]/newer.count>=older.hits[from]/older.count});}
  return {category,sides,columns,arrows};
 });
 const last=segments.at(-1),lastIssue=last?.lastIssue||null;
 let nextPlan=null,nextReason='缺少第1期记录，请先补全软件历史。';
 if(last){
  if(Number(lastIssue)<max)nextReason='历史存在缺期，请补全后再导出下一期。';
  else if(history.find(r=>r.issue===lastIssue)?.date===year+'-12-31')nextReason='所选年份已到年末，请切换下一年并读取对应历史。';
  else{
   const index=last.complete?segments.length:segments.length-1;
   const choices=last.complete&&strategy!=='opposite'?manualChoices(history,pool,year,index,decisions,step,strategy):null;
   const items=last.rows.map(row=>{const selection=strategy==='opposite'?row.nextSelection:choices?choices.find(r=>r.category===row.category).defaultSelection:row.selection;
    const unit=last.complete?20:row.nextUnit,numbers=Array.from({length:49},(_,i)=>i+1).filter(n=>matches(selection,n,year));
    return {category:row.category,selection,unit,count:numbers.length,stake:unit*numbers.length};});
   nextPlan={pool,year,issue:Number(lastIssue)+1,start:index*step+1,end:(index+1)*step,reset:last.complete,items,total:items.reduce((sum,r)=>sum+r.stake,0)};nextReason='';
  }
 }
 return {step,doubleEveryFive,strategy,unitCap,rows,lines,details:segments.flatMap(r=>r.details),nextPlan,nextReason,totalProfit:running/100,totalRebate:water/100,totalNet:(running+water)/100,maxUnit:Math.max(0,...rows.map(r=>r.maxUnit)),count:rows.reduce((s,r)=>s+r.betCount,0),lastIssue,availableMax:max};
}
function summarizeManualRange(result,start,end){
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start)throw Error('请填写有效起止期号，开始期不能大于结束期');
 const segment=result.rows.find(row=>start>=row.start&&end<=Math.min(row.end,Number(result.lastIssue)));
 if(!segment)throw Error('起止期号须位于同一个已开奖分段内');
 // 只汇总完整模拟中已确定的实际下注，不从查询起点重开追亏链。
 const periods=Array.from({length:end-start+1},(_,i)=>({issue:String(start+i),items:[],stake:0,payout:0,rebate:0,profit:0,net:0,maxUnit:0}));
 for(const detail of result.details){
  const issue=Number(detail.issue);if(issue<start||issue>end)continue;
  const row=periods[issue-start];row.items.push(detail);row.stake+=Math.round(detail.stake*100);row.payout+=Math.round(detail.payout*100);row.rebate+=Math.round(detail.rebate*100);
  row.maxUnit=Math.max(row.maxUnit,detail.maxUnit??detail.unit??0);
 }
 let stake=0,payout=0,rebate=0,maxUnit=0;
 for(const row of periods){
  stake+=row.stake;payout+=row.payout;rebate+=row.rebate;maxUnit=Math.max(maxUnit,row.maxUnit);
  row.stake/=100;row.payout/=100;row.rebate/=100;row.profit=row.payout-row.stake;row.net=row.profit+row.rebate;
  row.cumulative=(payout-stake)/100;row.cumulativeNet=(payout-stake+rebate)/100;
 }
 return {start,end,segmentStart:segment.start,segmentEnd:segment.end,count:periods.length,betCount:periods.filter(r=>r.stake>0).length,stake:stake/100,payout:payout/100,rebate:rebate/100,profit:(payout-stake)/100,net:(payout-stake+rebate)/100,maxUnit,periods};
}
function simulateManual90(records,pool,year){return simulateManual(records,pool,year,90);}
const api={summarizeManualRange,mergeNumberBets,validUnitCap,simulateManual,simulateManual90,manualLineRule,manualChoices,manualSegment,build,theory,simulate,summarizeSimulation,evaluateInterval,validStep,validStop};if(typeof module==='object'&&module.exports)module.exports=api;else root.CategoryFrequency=api;
})(typeof globalThis!=='undefined'?globalThis:this);
