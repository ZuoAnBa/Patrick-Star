(()=>{'use strict';let report;let localRecords=[];let comparisonToken=0;let currentFrequency=null,imageUrl=null;const $=id=>document.getElementById(id),pct=(n,d)=>(100*n/d).toFixed(1)+'%';
function cell(tag,text){const el=document.createElement(tag);el.textContent=text;return el;}
function table(holder,blocks){const t=document.createElement('table'),head=document.createElement('thead'),tr=document.createElement('tr');tr.append(cell('th','特码条件'),cell('th',$('year').value+'理论基准'));for(const b of blocks){const th=cell('th',b.label);for(const text of [b.count+'期'+(b.partial?' · 未满或历史缺期':''),b.from+'—'+b.to,b.fromIssue+' → '+b.toIssue])th.append(cell('small',text));tr.append(th);}head.append(tr);t.append(head);const body=document.createElement('tbody');report.names.forEach((name,i)=>{if(!$('opposites').checked&&['小','双','野兽','合小','合双'].includes(name))return;const row=document.createElement('tr');row.append(cell('th',name),cell('td',pct(report.theory[i],49)));for(const b of blocks){const td=cell('td',pct(b.hits[i],b.count));td.append(cell('small',b.hits[i]+'次 / '+b.count+'期'));row.append(td);}body.append(row);});t.append(body);holder.replaceChildren(t);}
function render(){comparisonToken++;$('compareResult').replaceChildren();$('compareStatus').textContent='';$('compareIntervals').disabled=false;try{renderCurrent();}catch(e){$('status').className='error';$('status').textContent=e.message;$('simulationOverview').replaceChildren();$('simulationTable').replaceChildren();$('simulationSummary').textContent='';}}
function renderCurrent(){currentFrequency=null;if(!report)return;const p=report.data.find(x=>x.pool===$('pool').value);if(!p.latest){$('status').textContent='本奖池暂无软件历史数据，请先在软件历史界面加载或导入。';$('hundred').replaceChildren();$('year').replaceChildren();$('simulationOverview').replaceChildren();$('simulationTable').replaceChildren();$('simulationSummary').textContent='';return;}$('status').className='';$('status').textContent=p.name+' · 软件历史截至 '+p.latest.date+' · '+p.latest.year+'年第'+p.latest.issue+'期 · 特码'+String(p.latest.numbers[6]).padStart(2,'0')+' · 共'+p.count+'期（本地历史）';const years=[...new Set(p.blocks.map(b=>b.year))];const selected=Number($('year').value);if(!years.includes(selected)){$('year').replaceChildren(...years.map(y=>{const o=cell('option',String(y));o.value=y;return o;}));}const year=Number($('year').value);report.theory=CategoryFrequency.theory(year);const blocks=p.blocks.filter(b=>b.year===year);const step=CategoryFrequency.validStep(Number($('step').value));const custom=CategoryFrequency.build(localRecords,[step]).data.find(x=>x.pool===p.pool);const displayedBlocks=custom.blocks.filter(b=>b.year===year);table($('hundred'),displayedBlocks);currentFrequency={pool:p.name,year,step,latest:p.latest,names:report.names,theory:report.theory,blocks:displayedBlocks,showOpposites:$('opposites').checked};renderSimulation(p.pool,year);}
function renderSimulation(pool,year){
 const step=CategoryFrequency.validStep(Number($('step').value)),sim=CategoryFrequency.simulate(localRecords,pool,year,step,CategoryFrequency.validStop(Number($('stopIssue').value)));
 const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2});
 $('simulationSummary').textContent='截至第'+sim.stopIssue+'期 · 模拟总下 '+fmt(sim.stake)+'元 · 应收 '+fmt(sim.payout)+'元 · 点水 '+fmt(sim.rebate)+'元 · 不含水盈亏 '+fmt(sim.profit)+'元 · 含水盈亏 '+fmt(sim.net)+'元';
 const holder=$('simulationTable');holder.replaceChildren();
 const overview=$('simulationOverview');overview.replaceChildren();
 if(!sim.rows.length){holder.append(cell('p','至少需要上一完整分段和下一段实际开奖，当前历史不足，不伪造结果。'));return;}
 const includeRebate=$('simulationMode').value==='net',summary=CategoryFrequency.summarizeSimulation(sim,includeRebate);
 const grid=document.createElement('table'),gh=document.createElement('tr');
 gh.append(cell('th','项目 / '+(includeRebate?'含水':'不含水')+'盈亏（元）'));
 for(const s of summary.segments){const th=cell('th','第'+s.start+'—'+s.end+'期');th.append(cell('small','实际'+s.count+'期'));gh.append(th);}
 gh.append(cell('th','累计总盈亏'));grid.append(gh);
 function moneyCell(value){const td=cell('td',value===null?'—':fmt(value));if(value!==null)td.style.color=value<0?'#b42f31':value>0?'#237546':'#62758a';return td;}
 for(const row of summary.rows){const tr=document.createElement('tr');tr.append(cell('th',row.category));row.values.forEach(v=>tr.append(moneyCell(v)));tr.append(moneyCell(row.total));grid.append(tr);}
 for(const [label,values] of [['各段合计',summary.segmentTotals],['截至该段累计',summary.cumulativeTotals]]){const tr=document.createElement('tr');tr.style.fontWeight='bold';tr.append(cell('th',label));values.forEach(v=>tr.append(moneyCell(v)));tr.append(moneyCell(summary.total));grid.append(tr);}
 overview.append(grid);
 const table=document.createElement('table'),head=document.createElement('tr');
 ['下注期段','独立项目','上一段选择','已下注期数','总下','应收','点水','盈亏（不含水）','含水盈亏','最高每号','段末档位参考本金（换段取消）'].forEach(x=>head.append(cell('th',x)));table.append(head);
 for(const row of sim.rows){const tr=document.createElement('tr');[row.start+'—'+row.end,row.category,row.selection+'（'+row.previousHits+'/'+step+'）'+(row.tied?' · 并列':''),row.count,...[row.stake,row.payout,row.rebate,row.profit,row.net,row.maxUnit,row.recoveryTarget].map(fmt)].forEach((v,i)=>{const td=cell('td',String(v));if(i===7||i===8)td.style.color=(i===7?row.profit:row.net)<0?'#b42f31':'#237546';tr.append(td);});table.append(tr);}
 holder.append(table);
 const detail=document.createElement('details');detail.append(cell('summary','查看逐期模拟金额和追亏余额'));
 const list=document.createElement('table'),h=document.createElement('tr');['期号','项目','选号','档位','每号','总下','应收','当期盈亏','本段累计盈亏','本期追回目标','下一档参考本金','下期每号','下期档位','升档翻倍','点水'].forEach(x=>h.append(cell('th',x)));list.append(h);
 for(const row of sim.details){const tr=document.createElement('tr');[row.issue,row.category,row.selection,row.level,...[row.unit,row.stake,row.payout,row.profit,row.segmentBalance,row.recoveryTarget,row.nextRecoveryTarget,row.nextUnit].map(fmt),row.nextLevel,row.nextDoubled?'翻倍':'—',fmt(row.rebate)].forEach(v=>tr.append(cell('td',String(v))));list.append(tr);}detail.append(list);holder.append(detail);
}
$('copyFrequencyImage').addEventListener('click',async()=>{
 const status=$('frequencyImageStatus'),button=$('copyFrequencyImage');
 button.disabled=true;status.textContent='正在生成图片…';status.className='';$('frequencyImageFallback').hidden=true;
 try{
  if(!currentFrequency)throw Error('当前没有可复制的统计');
  const snapshot=JSON.parse(JSON.stringify(currentFrequency));
  const result=await BetReceiptImage.copyPng(()=>CategoryFrequencyImage.plan(snapshot));
  if(result.copied){status.textContent='统计图片已复制，可直接粘贴发送。';}
  else{
   if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=URL.createObjectURL(result.blob);
   $('frequencyImagePreview').src=imageUrl;$('frequencyImageFallback').hidden=false;$('frequencyImageFallback').open=true;
   status.textContent='浏览器未允许直接复制，请长按或右键预览图片复制。';
  }
 }catch(e){status.className='error';status.textContent='复制失败：'+e.message+'。分段过多时可增大间隔后重试。';}
 finally{button.disabled=false;}
});
async function compareIntervals(){
 const min=Number($('compareMin').value),max=Number($('compareMax').value);
 const out=$('compareResult'),status=$('compareStatus');out.replaceChildren();
 try{CategoryFrequency.validStep(min);CategoryFrequency.validStep(max);if(min>max)throw Error('最小间隔不能大于最大间隔');}catch(e){status.textContent=e.message;return;}
 let stop;try{stop=CategoryFrequency.validStop(Number($('stopIssue').value));}catch(e){status.textContent=e.message;return;}const year=Number($('year').value),pool=$('pool').value,records=localRecords.slice(),token=++comparisonToken;
 $('compareIntervals').disabled=true;
 const results=[];
 for(let step=min;step<=max;step++){
  if(token!==comparisonToken)return;
  results.push(CategoryFrequency.evaluateInterval(records,pool,year,step,stop));
  if((step-min)%5===0){status.textContent='正在比较 '+step+' / '+max+' 期间隔…';await new Promise(resolve=>setTimeout(resolve,0));}
 }
 if(token!==comparisonToken)return;
 $('compareIntervals').disabled=false;
 const ranked=results.filter(r=>r.status==='ok').sort((a,b)=>b.profit-a.profit||a.step-b.step),invalid=results.filter(r=>r.status!=='ok');
 if(!ranked.length)status.textContent='没有可比较的有效回测；请检查历史是否充足。';
 else{
  const best=ranked[0],ties=ranked.filter(r=>r.profit===best.profit).map(r=>r.step);
  status.textContent=BetStats.pools[pool]+' · '+year+'年 · 截至第'+stop+'期 · 搜索'+min+'—'+max+'期间隔：历史不含水总盈亏最高为 '+ties.join('、')+' 期间隔，'+best.profit.toLocaleString('zh-CN')+'元（'+(best.profit>0?'盈利':best.profit<0?'仍为亏损':'持平')+'）。有效'+ranked.length+'项，未纳入排名'+invalid.length+'项。';
  const table=document.createElement('table'),head=document.createElement('tr');
  const names=['大小','单双','家禽野兽','合数大小','合数单双'];
  ['排名','间隔','不含水总盈亏（元）','实际下注期数','起止期号','总下（元）','最高每号',...names,'查看'].forEach(x=>head.append(cell('th',x)));table.append(head);
  ranked.forEach((row,index)=>{const tr=document.createElement('tr');[index+1,row.step,row.profit,row.count,row.first+'—'+row.last,row.stake,row.maxUnit,...names.map(name=>row.byCategory[name])].forEach((v,i)=>{const td=cell('td',typeof v==='number'?v.toLocaleString('zh-CN',{maximumFractionDigits:2}):v);if(i===2||i>=7)td.style.color=v<0?'#b42f31':v>0?'#237546':'#62758a';tr.append(td);});const td=document.createElement('td'),button=cell('button','查看此间隔');button.addEventListener('click',()=>{$('step').value=String(row.step);render();$('simulationOverview').scrollIntoView({behavior:'smooth',block:'start'});});td.append(button);tr.append(td);table.append(tr);});out.append(table);
 }
 if(invalid.length){const details=document.createElement('details');details.append(cell('summary','查看未纳入排名的间隔'));invalid.forEach(row=>details.append(cell('p',row.step+'期：'+row.reason)));out.append(details);}
}
$('compareIntervals').addEventListener('click',compareIntervals);
function load(){try{const read=key=>JSON.parse(localStorage.getItem(key)||'null');const cached=read(ZodiacHistory.cacheKey);const main=ZodiacHistory.fromMainHistory(read('Histroymodule'));const records=ZodiacHistory.merge(Array.isArray(cached?.records)?cached.records:[],main.records);localRecords=records;report=CategoryFrequency.build(records);render();if(main.skipped)$('status').textContent+=' · 跳过无完整日期或号码的历史'+main.skipped+'条';}catch(e){$('status').className='error';$('status').textContent='本地历史读取失败：'+e.message;}}
$('stopIssue').addEventListener('change',render);$('simulationMode').addEventListener('change',render);$('step').addEventListener('change',render);$('opposites').addEventListener('change',render);$('year').addEventListener('change',render);$('pool').addEventListener('change',render);$('reload').addEventListener('click',load);window.addEventListener('storage',e=>{if(e.key===null||['Histroymodule',ZodiacHistory.cacheKey].includes(e.key))load();});window.addEventListener('focus',load);load();})();
