(()=>{'use strict';
const E=SixZodiacStudy,P=PersonalBets,H=ZodiacHistory,S=BetStats,$=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;},money=c=>(c/100).toLocaleString('zh-CN',{maximumFractionDigits:2});
const color=n=>n<0?'lossText':'hitText',amount=(n,profit=false)=>el('td',n===null?'待开奖':money(n)+'元',n===null?'pendingText':profit?color(n):'');
let busy=false;
function message(text,error=false){$('sixStudyMessage').textContent=text;$('sixStudyMessage').className=error?'error':'ok';}
function history(){const cache=JSON.parse(localStorage.getItem(H.cacheKey)||'null');return H.merge(Array.isArray(cache?.records)?cache.records:[],H.fromMainHistory(JSON.parse(localStorage.getItem('Histroymodule')||'null')).records);}
function read(){return JSON.parse(localStorage.getItem(E.storageKey)||JSON.stringify(E.empty()));}
function input(){const units={};for(const size of [5,4,3,2,1])units[size]=P.parseMoney($('sixStudyUnit'+size).value);return {pool:$('sixStudyPool').value||'newao',year:Number($('sixStudyYear').value),issue:$('sixStudyIssue').value,animals:$('sixStudyAnimals').value,selectionMode:$('sixStudySelectionMode').value||'opposite',units};}
function selection(){try{const p=E.prepare({...input(),issue:$('sixStudyIssue').value||'1'});$('sixStudySelection').textContent='输入：'+p.inputAnimals.join('')+' → 实际下注：'+p.animals.join('')+'（'+(p.selectionMode==='opposite'?'反选':'按输入')+'）';}catch(error){$('sixStudySelection').textContent=$('sixStudyAnimals').value.trim()?error.message:'输入6个不同生肖后，在这里显示实际下注的六肖。';}}
function table(headers){const wrap=el('div',undefined,'personalTableScroll'),t=el('table',undefined,'personalDataTable'),head=el('thead'),row=el('tr'),body=el('tbody');headers.forEach(h=>row.append(el('th',h)));head.append(row);t.append(head,body);wrap.append(t);return {wrap,body};}
function breakdown(pack){
 const t=table(['玩法 / 组合','组数','每组','总下','命中组数','返还含本金','点水','盈亏','含水盈亏']);
 for(const row of pack.rows){const tr=el('tr'),name=el('td'),d=el('details');name.append(el('strong',row.label));d.append(el('summary','查看'+row.groupCount+'组及赔率'));
  for(const g of row.groups)d.append(el('p',g.values.join('')+' · '+g.odds+'倍 · '+(g.hit===null?'待开奖':g.hit?'中，返还'+money(g.payoutCents)+'元':'未中'),g.hit?'hitText':''));
  name.append(d);tr.append(name,el('td',row.groupCount),amount(row.unitCents),amount(row.stakeCents),el('td',row.hitCount===null?'待开奖':row.hitCount),amount(row.payoutCents),amount(row.rebateCents),amount(row.profitCents,true),amount(row.netCents,true));t.body.append(tr);
 }
 return t.wrap;
}
function preview(pack){
 const text=S.pools[pack.pool]+' '+pack.year+'年 第'+pack.issue+'期 · '+pack.animals.join('')+' · 总下'+money(pack.stakeCents)+'元';
 const status=pack.draw?pack.draw.date+' · '+pack.draw.numbers.map(n=>String(n).padStart(2,'0')+S.zodiac(n,pack.year)).join(' ')+' · 含水盈亏'+money(pack.netCents)+'元':'软件中暂无对应完整开奖，待开奖不计盈亏。';
 $('sixStudyPreview').replaceChildren(el('h3',text),el('p',(pack.selectionMode==='opposite'?'反选':'按输入')+' · 输入'+pack.inputAnimals.join('')+' → 实际下注'+pack.animals.join(''),'muted'),el('p',status,pack.draw?color(pack.netCents):'muted'),breakdown(pack));
}
function render(){
 try{
  const state=read(),scoped={...state,entries:state.entries.filter(e=>e.pool===($('sixStudyPool').value||'newao')&&e.year===Number($('sixStudyYear').value))},r=E.report(scoped,history()),metrics=el('div',undefined,'metrics');
  for(const [label,value]of [['清单总下',r.stakeCents],['待开奖金额',r.pendingStakeCents],['已结算返还',r.payoutCents],['已结算点水',r.rebateCents],['已结算盈亏',r.profitCents],['含水总盈亏',r.netCents]]){const m=el('div',label,'metric');m.append(el('strong',money(value)+'元',label.includes('盈亏')?color(value):''));metrics.append(m);}
  $('sixStudySummary').replaceChildren(metrics,el('p',S.pools[$('sixStudyPool').value||'newao']+' '+$('sixStudyYear').value+'年 · '+r.count+'份回测，已结算'+r.settledCount+'份，待开奖'+r.pendingCount+'份。','muted'));$('sixStudyUndo').disabled=busy||!state.entries.some(e=>e.deletedAt);
  const t=table(['期号 / 六肖','总下','返还','已结算点水','盈亏','含水盈亏','明细 / 操作']);
  for(const pack of r.entries.slice().sort((a,b)=>Number(b.issue)-Number(a.issue))){const tr=el('tr'),name=el('td','第'+pack.issue+'期'),actions=el('td'),d=el('details'),remove=el('button','删除回测');name.append(el('small',(pack.selectionMode==='opposite'?'反选':'按输入')+' · 输入'+pack.inputAnimals.join('')+' → 下'+pack.animals.join('')),el('small',pack.draw?pack.draw.date:'待开奖'));d.append(el('summary','查看各玩法'),breakdown(pack));remove.disabled=busy;remove.addEventListener('click',()=>mutate(state=>E.remove(state,pack.id),'已删除这一份独立回测，可撤销。'));actions.append(d,remove);tr.append(name,amount(pack.stakeCents),amount(pack.payoutCents),amount(pack.draw?pack.rebateCents:null),amount(pack.profitCents,true),amount(pack.netCents,true),actions);t.body.append(tr);}
  $('sixStudyEntries').replaceChildren(r.count?t.wrap:el('p','当前奖池和年份尚无独立回测记录。','muted'));
 }catch(error){$('sixStudySummary').replaceChildren();$('sixStudyEntries').replaceChildren();message('读取失败，未修改原数据：'+error.message,true);}
}
async function mutate(fn,success){if(busy)return;busy=true;try{const commit=()=>{const next=fn(read());localStorage.setItem(E.storageKey,JSON.stringify(next));};if(navigator.locks)await navigator.locks.request(E.storageKey,commit);else commit();message(success);}catch(error){message('未保存：'+error.message,true);}finally{busy=false;render();}}
function calculate(){selection();try{const pack=E.evaluate(input(),history());preview(pack);message(pack.draw?'已按软件对应期开奖计算；可加入独立统计清单。':'软件暂无对应开奖，已列出组合和预计金额，可保存为待开奖回测。');}catch(error){$('sixStudyPreview').replaceChildren();message(error.message,true);}}
$('sixStudyCalculate').addEventListener('click',calculate);
$('sixStudySave').addEventListener('click',async()=>{try{const value=input(),pack=E.evaluate(value,history());await mutate(state=>E.append(state,value),'已加入独立回测统计，实际下注账本未改动。');preview(pack);}catch(error){message(error.message,true);}});
$('sixStudyUndo').addEventListener('click',()=>mutate(state=>E.restore(state),'已撤销最近一次回测删除。'));
$('sixStudyExample').addEventListener('click',()=>{try{$('sixStudyAnimals').value='鼠牛虎兔龙蛇';if(!$('sixStudyIssue').value){const records=history().filter(r=>r.pool===($('sixStudyPool').value||'newao')&&r.year===Number($('sixStudyYear').value)).sort((a,b)=>Number(a.issue)-Number(b.issue));$('sixStudyIssue').value=records.at(-1)?.issue||'1';}calculate();}catch(error){message(error.message,true);}});
for(const id of ['sixStudyPool','sixStudyYear'])$(id).addEventListener('change',()=>{$('sixStudyPreview').replaceChildren();render();});
$('sixStudyAnimals').addEventListener('input',()=>{$('sixStudyPreview').replaceChildren();selection();});$('sixStudySelectionMode').addEventListener('change',()=>{$('sixStudyPreview').replaceChildren();selection();});
$('personalLinksTab').addEventListener('click',render);
for(const event of ['bet-local-draws-read','bet-draws-updated','focus'])window.addEventListener(event,()=>{if(!$('personalLinksZone').hidden){render();if($('sixStudyIssue').value&&$('sixStudyAnimals').value.trim())calculate();}});
window.addEventListener('storage',e=>{if(e.key===null||[E.storageKey,H.cacheKey,'Histroymodule'].includes(e.key))if(!$('personalLinksZone').hidden){render();if($('sixStudyIssue').value&&$('sixStudyAnimals').value.trim())calculate();}});
$('sixStudyYear').value=($('ledgerDate').value||S.today()).slice(0,4);for(const [size,value]of [[5,'10'],[4,'10'],[3,'20'],[2,'40'],[1,'100']])if(!$('sixStudyUnit'+size).value)$('sixStudyUnit'+size).value=value;
if(!$('sixStudySelectionMode').value)$('sixStudySelectionMode').value='opposite';selection();
})();
