(()=>{'use strict';
const H=ZodiacHistory,F=CategoryFrequency,S=BetStats,$=id=>document.getElementById(id);let records=[],currentSimulation=null;
const read=key=>JSON.parse(localStorage.getItem(key)||'null'),money=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2});
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;};
function clear(){currentSimulation=null;$('segmentRangePanel').hidden=true;$('rangeSegment').replaceChildren();$('rangeMetrics').replaceChildren();$('rangeDetails').replaceChildren();$('rangeStatus').textContent='';$('comparison').replaceChildren();$('results').replaceChildren();$('ruleLines').replaceChildren();$('mergeInfo').textContent='';$('copyNext').disabled=true;$('nextText').value='';$('nextInfo').textContent='';$('copyStatus').textContent='';for(const id of ['totalProfit','totalRebate','totalNet','maxUnit'])$(id).textContent='—';}
function amount(value){const td=el('td',money(value)+'元');td.className=value<0?'loss':value>0?'gain':'';return td;}
function render(){clear();try{
 const pool=$('pool').value,year=Number($('year').value);$('status').className='muted';
 if(!year){$('status').textContent='本奖池暂无软件历史记录。';return;}
 const method=$('method').value||'line';$('moneyMode').disabled=method==='adaptive45';if(method==='adaptive45')$('moneyMode').value='plain';
 const moneyMode=$('moneyMode').value||'plain',cap=F.validUnitCap(Number($('unitCap').value));
 const variants=['line','high','opposite','combined'].flatMap(method=>['plain','double'].map(mode=>{try{return {method,mode,result:F.simulateManual(records,pool,year,undefined,mode==='double',method,cap)};}catch(e){return {method,mode,error:e.message};}}));
 try{variants.push({method:'adaptive45',mode:'plain',result:F.simulateManual(records,pool,year,undefined,false,'adaptive45',cap)});}catch(e){variants.push({method:'adaptive45',mode:'plain',error:e.message});}
 compare(variants);
 const chosen=variants.find(r=>r.mode===moneyMode&&r.method===method);if(chosen.error)throw Error(chosen.error);const result=chosen.result;
 showNext(result);
 if(method==='combined')$('mergeInfo').textContent='两法各自升退档后合并；'+result.deductedCount+'期覆盖49码并统一扣减，累计少下'+money(result.totalSaved)+'元。盈亏、4%点水和每号最高均按扣减后的实际下注计算；上限约束原项目金额，合并同号金额可能高于上限。';
 if(!result.rows.length){$('status').textContent='缺少第1期记录，无法连续回测，请先补全软件历史。';return;}
 $('segmentHeading').textContent=S.pools[pool]+' · 每'+result.step+'期分段 · 自动收益汇总';$('status').textContent=S.pools[pool]+' · '+year+'年 · 每号上限'+cap+'元 · '+methodLabel(method)+' · '+modeLabel(moneyMode)+' · 每'+result.step+'期分段 · 已计算第1—'+result.lastIssue+'期'+(Number(result.lastIssue)<result.availableMax?'（后续缺期，暂未计入）':'');
 $('totalProfit').textContent=money(result.totalProfit)+'元';$('totalProfit').className=result.totalProfit<0?'loss':'gain';$('maxUnit').textContent=money(result.maxUnit)+'元';
 $('totalRebate').textContent=money(result.totalRebate)+'元';$('totalNet').textContent=money(result.totalNet)+'元';$('totalNet').className=result.totalNet<0?'loss':'gain';
 currentSimulation=result;
 $('rangeSegment').replaceChildren(...result.rows.map(row=>{const option=el('option','第'+row.start+'—'+row.end+'期');option.value=String(row.start);return option;}));
 const table=el('table'),thead=el('thead'),header=el('tr');['分段','本段盈亏（不含点水）','点水','本段盈亏（含点水）','每号最高','累计盈亏（不含点水）','累计盈亏（含点水）','查看期号'].forEach(text=>header.append(el('th',text)));thead.append(header);table.append(thead);
 const body=el('tbody');for(const row of result.rows){const tr=el('tr'),period=el('td','第'+row.start+'—'+row.end+'期');if(!row.complete)period.append(el('small','已有'+row.count+'期'));if(method==='adaptive45'){period.append(el('small','前45期含水'+money(row.observationNet)+'元 · '+(row.direction===null?'判向样本不足45期':row.direction==='same'?'后半段跟上期相同':'后半段反选')));period.append(el('small','仅计第'+row.evalStart+'期起，已有'+row.betCount+'期'));}else if(row.betCount!==row.count)period.append(el('small','实际下注'+row.betCount+'期'+(method==='opposite'?'，第1期观察':'')));const action=el('td'),button=el('button','查看本段');button.type='button';button.addEventListener('click',()=>{$('rangeSegment').value=String(row.start);chooseSegmentRange();if($('segmentRangePanel').scrollIntoView)$('segmentRangePanel').scrollIntoView({behavior:'smooth',block:'start'});});action.append(button);tr.append(period,amount(row.profit),amount(row.rebate),amount(row.net),el('td',money(row.maxUnit)+'元'),amount(row.cumulative),amount(row.cumulativeNet),action);body.append(tr);}table.append(body);
 const foot=el('tfoot'),tr=el('tr');tr.append(el('td','全部合计'),amount(result.totalProfit),amount(result.totalRebate),amount(result.totalNet),el('td',money(result.maxUnit)+'元'),amount(result.totalProfit),amount(result.totalNet),el('td',''));foot.append(tr);table.append(foot);$('results').append(table);drawLines(result.lines,year,method);
}catch(e){$('status').className='error';$('status').textContent='计算失败：'+e.message;}}
function chooseSegmentRange(){
 if(!currentSimulation)return;
 const row=currentSimulation.rows.find(r=>r.start===Number($('rangeSegment').value));if(!row)return;
 const end=Math.min(row.end,Number(currentSimulation.lastIssue));
 for(const id of ['rangeFrom','rangeTo']){$(id).min=String(row.start);$(id).max=String(end);}
 $('rangeFrom').value=String(currentSimulation.strategy==='adaptive45'&&end>=row.evalStart?row.evalStart:row.start);$('rangeTo').value=String(end);$('segmentRangePanel').hidden=false;renderSegmentRange();
}
function renderSegmentRange(){
 $('rangeMetrics').replaceChildren();$('rangeDetails').replaceChildren();if(!currentSimulation)return;
 try{
  const start=Number($('rangeFrom').value),end=Number($('rangeTo').value),segment=currentSimulation.rows.find(r=>r.start===Number($('rangeSegment').value));
  if(!segment||start<segment.start||end>Math.min(segment.end,Number(currentSimulation.lastIssue)))throw Error('请选择当前分段内已开奖的起止期号');
  const range=F.summarizeManualRange(currentSimulation,start,end);
  $('rangeStatus').className='muted';$('rangeStatus').textContent='第'+segment.start+'—'+segment.end+'期分段 · 查看第'+start+'—'+end+'期 · 共'+range.count+'期，实际下注'+range.betCount+'期 · 沿用完整模拟的实际金额';
  for(const [label,value] of [['范围总下注',range.stake],['中奖返还',range.payout],['范围盈亏（不含点水）',range.profit],['点水（4%）',range.rebate],['范围盈亏（含点水）',range.net],['范围每号最高',range.maxUnit]]){const metric=el('div',label),valueNode=el('strong',money(value)+'元');if(label.includes('盈亏'))valueNode.className=value<0?'loss':value>0?'gain':'';metric.append(valueNode);$('rangeMetrics').append(metric);}
  const history=new Map(records.filter(r=>r.pool===$('pool').value&&r.year===Number($('year').value)).map(r=>[r.issue,r]));
  const table=el('table'),head=el('tr');['期号 / 日期','实际特码','总下注','中奖返还','盈亏（不含点水）','点水','盈亏（含点水）','每号最高','范围累计盈亏','下注项目'].forEach(text=>head.append(el('th',text)));table.append(head);
  for(const row of range.periods){
   const record=history.get(row.issue),tr=el('tr'),period=el('td','第'+row.issue+'期');if(record)period.append(el('small',record.date));
   const items=el('td'),detail=el('details');items.className='rangeItems';detail.append(el('summary',row.stake>0?'查看项目金额':row.items.length?'扣减后无下注':currentSimulation.strategy==='adaptive45'?'前45期判向，不计收益':'观察期，无下注'));
   for(const item of row.items){
    if(item.numberBets){
     detail.append(el('p','合并后每号扣减'+item.deduction+'元'));
     const groups=new Map();for(const n of item.numberBets)if(n.unit>0){if(!groups.has(n.unit))groups.set(n.unit,[]);groups.get(n.unit).push(String(n.number).padStart(2,'0'));}
     for(const [unit,numbers] of groups)detail.append(el('p',numbers.join('-')+' 各'+unit+'元'));
    }else detail.append(el('p',item.category+'：'+item.selection+'各'+item.unit+'元 · 总下'+money(item.stake)+'元 · 返还'+money(item.payout)+'元'));
   }
   items.append(detail);tr.append(period,el('td',record?String(record.numbers[6]).padStart(2,'0'):'—'),amount(row.stake),amount(row.payout),amount(row.profit),amount(row.rebate),amount(row.net),el('td',money(row.maxUnit)+'元'),amount(row.cumulative),items);table.append(tr);
  }
  $('rangeDetails').append(table);
 }catch(e){$('rangeStatus').className='error';$('rangeStatus').textContent=e.message;}
}
function years(){const old=Number($('year').value),values=[...new Set(records.filter(r=>r.pool===$('pool').value).map(r=>r.year))].sort((a,b)=>b-a);$('year').replaceChildren(...values.map(year=>{const option=el('option',year);option.value=String(year);return option;}));if(values.includes(old))$('year').value=String(old);}
function methodLabel(method){return {line:'交斜线法',high:'延续上一段高概率',opposite:'上期开出，本期下相反',combined:'高概率＋上期反选 · 合并扣减',adaptive45:'前45期反选判向 · 第46期重开'}[method];}
function modeLabel(mode){return {plain:'亏升中退 · 不翻倍',double:'亏升中退 · 每5档翻倍'}[mode];}
function showNext(result){
 const plan=result.nextPlan;if(!plan){$('nextInfo').textContent=result.nextReason;return;}
 const labels={'合大':'合数大','合小':'合数小','合单':'合数单','合双':'合数双'};
 $('nextInfo').textContent=plan.year+'年 · 第'+plan.issue+'期 · 第'+plan.start+'—'+plan.end+'期分段'+(result.strategy==='opposite'?' · 按第'+(plan.issue-1)+'期实际特码反选':'')+(plan.reset?' · 新段原项目重置20元':' · 按已保存的最新一期结果升退档')+(result.strategy==='combined'?' · 合并后每号统一扣除'+plan.deduction+'元'+(plan.total===0?' · 无需下注':''):'');
 $('nextText').value=[S.pools[plan.pool],...plan.items.map(r=>(r.numbers?r.numbers.map(n=>String(n).padStart(2,'0')).join('-'):labels[r.selection]||r.selection)+'各'+r.unit),'','总：'+plan.total+'元'].join('\n');$('copyNext').disabled=false;
}
async function copyNext(){
 load();if($('copyNext').disabled)return;const text=$('nextText').value;
 try{if(typeof navigator==='undefined'||!navigator.clipboard?.writeText)throw Error('clipboard');await navigator.clipboard.writeText(text);if($('nextText').value===text)$('copyStatus').textContent='已复制下一期下注到粘贴板。';}
 catch{if($('nextText').value===text){$('nextText').focus();$('nextText').select();$('copyStatus').textContent='未能自动复制，已选中文字，请复制后粘贴。';}}
}
function compare(variants){const table=el('table'),header=el('tr');['方法','金额方案','不含水总盈亏','总点水','含水总盈亏','每号最高','实际统计期数'].forEach(label=>header.append(el('th',label)));table.append(header);for(const variant of variants){const tr=el('tr');tr.append(el('td',methodLabel(variant.method)),el('td',modeLabel(variant.mode)));const r=variant.result;if(!r){const td=el('td','未完成：'+variant.error);td.colSpan=5;td.className='error';tr.append(td);}else{tr.append(amount(r.totalProfit),amount(r.totalRebate),amount(r.totalNet),el('td',money(r.maxUnit)+'元'),el('td',r.count));}table.append(tr);}$('comparison').append(table);}
function drawLines(lines,year,method){
 if(method==='adaptive45'){$('ruleLines').append(el('p','每段前45期按上期开出、本期下相反、不翻倍模拟，五类含水合计≥0则后半段改跟上期相同，＜0则继续反选。第46期各类统一重置每号20元，之后不中升档、命中退档，只计第46期至段末的盈亏。'));return;}
 if(method==='combined'){$('ruleLines').append(el('p','高概率法按上一完整段选择，反选法按上一期选择，两法各自追回。全部项目逐号累加后，49码均有下注时从每号扣除其中最小金额，零元号码不下注。原方法仍按原条件判中升退档，不以扣减后合计盈亏调整档位。'));return;}
 if(!lines.length){$('ruleLines').append(el('p','本方法每期按上一期实际特码反选，方向逐期变化，不使用分段概率连线。第1期观察；五类各自升退档，新分段重置20元。'));return;}
 const node=(tag,attrs={})=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value]of Object.entries(attrs))n.setAttribute(key,String(value));return n;};
 const width=200+lines[0].columns.length*190,height=70+lines.length*150,svg=node('svg',{width,height,viewBox:'0 0 '+width+' '+height,role:'img','aria-label':year+'年五类分段概率横线与斜线'});
 const defs=node('defs');['#237546','#b42f31'].forEach((fill,i)=>{const marker=node('marker',{id:'line-arrow-'+i,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto'});marker.append(node('path',{d:'M 0 0 L 10 5 L 0 10 z',fill}));defs.append(marker);});svg.append(defs);
 const text=(value,x,y,size=13,bold=false)=>{const t=node('text',{x,y,fill:'#20344b','font-size':size,'font-weight':bold?'bold':'normal'});t.textContent=value;svg.append(t);};
 lines[0].columns.forEach((col,j)=>text(col.label,175+j*190,28,14,true));
 lines.forEach((line,index)=>{const top=85+index*150;text(line.category,10,top-18,14,true);
  line.sides.forEach((side,k)=>text(side,24,top+k*65,15,true));
  line.columns.forEach((col,j)=>line.sides.forEach((side,k)=>{text((col.hits[side]/col.count*100).toFixed(1)+'%'+(col.chosen===side?' ●':''),175+j*190,top+k*65,14,col.chosen===side);text(col.hits[side]+'次 / '+col.count+'期',175+j*190,top+k*65+19,11);}));
  line.arrows.forEach(a=>{const endpoint=line.columns[a.toIndex],green=endpoint.hits[a.to]*2>=endpoint.count;svg.append(node('line',{x1:175+a.fromIndex*190+78,y1:top-5+line.sides.indexOf(a.from)*65,x2:175+a.toIndex*190-12,y2:top-5+line.sides.indexOf(a.to)*65,stroke:green?'#237546':'#b42f31','stroke-width':3,'marker-end':'url(#line-arrow-'+(green?0:1)+')'}));});
 });$('ruleLines').append(svg);
}
function load(){try{const cache=read(H.cacheKey);records=H.merge(Array.isArray(cache?.records)?cache.records:[],H.fromMainHistory(read('Histroymodule')).records);years();render();}catch(e){clear();$('status').className='error';$('status').textContent='读取失败：'+e.message;}}
$('copyNext').addEventListener('click',copyNext);$('unitCap').addEventListener('change',render);$('method').addEventListener('change',render);$('moneyMode').addEventListener('change',render);$('pool').addEventListener('change',()=>{years();render();});$('year').addEventListener('change',render);$('reload').addEventListener('click',load);
$('rangeSegment').addEventListener('change',chooseSegmentRange);$('applySegmentRange').addEventListener('click',renderSegmentRange);$('hideSegmentRange').addEventListener('click',()=>{$('segmentRangePanel').hidden=true;});
window.addEventListener('storage',e=>{if(e.key===null||[H.cacheKey,'Histroymodule'].includes(e.key))load();});window.addEventListener('focus',load);load();
})();
