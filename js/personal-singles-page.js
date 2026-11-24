(()=>{'use strict';
const P=PersonalBets,S=BetStats,H=ZodiacHistory,A=SingleZodiacAnalysis,$=id=>document.getElementById(id),animals=[...'鼠牛虎兔龙蛇马羊猴鸡狗猪'];
const money=c=>(c/100).toLocaleString('zh-CN',{maximumFractionDigits:2}),pct=p=>(p*100).toFixed(2)+'%',day=()=>$('ledgerDate').value||S.today();
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const context=()=>({date:day(),pool:$('personalSinglePool').value||'newao'}),color=n=>n<0?'lossText':'hitText';
let selected=new Set(),busy=false,replayReport=null;
function history(){const cache=JSON.parse(localStorage.getItem(H.cacheKey)||'null');return H.merge(Array.isArray(cache?.records)?cache.records:[],H.fromMainHistory(JSON.parse(localStorage.getItem('Histroymodule')||'null')).records);}
function read(records=history()){return P.withSoftwareDraws(JSON.parse(localStorage.getItem(P.storageKey)||JSON.stringify(P.empty())),records);}
function message(text,error=false){$('personalSingleMessage').textContent=text;$('personalSingleMessage').className=error?'error':'ok';}
function table(headers){const wrap=el('div',undefined,'personalTableScroll'),t=el('table',undefined,'personalDataTable'),head=el('thead'),tr=el('tr'),body=el('tbody');headers.forEach(h=>tr.append(el('th',h)));head.append(tr);t.append(head,body);wrap.append(t);return {wrap,body};}
function amount(cents,profit=false){return el('td',cents===null?'待开奖':money(cents)+'元',cents===null?'pendingText':profit?color(cents):'');}
function selection(){
 const holder=$('personalSingleChance');holder.replaceChildren();$('personalSingleToDraft').disabled=!selected.size||busy;
 try{const raw=$('personalSingleAmount').value.trim(),unit=raw?P.parseMoney(raw):10000;if(!unit)throw Error('每肖金额须大于0');const r=A.basket([...selected],Number(day().slice(0,4)),unit,context().pool);
  holder.append(el('p','已选'+selected.size+'个独立一肖 · '+(raw?'各':'示例各')+money(unit)+'元 · 合计'+money(r.stakeCents)+'元'));
  if(selected.size)holder.append(el('p','至少中一肖 '+pct(r.atLeastOne)),el('p','整单盈利概率：不含点水 '+pct(r.profitProbability)+' / 含点水 '+pct(r.netProfitProbability)),el('small','均为理论概率；多肖分别下注，不是连肖。'));
 }catch(error){holder.append(el('p',error.message,'error'));$('personalSingleToDraft').disabled=true;}
}
function preview(){const holder=$('personalSinglePreview');holder.replaceChildren();$('personalSingleSave').disabled=true;if(!$('personalSingleText').value.trim())return;
 try{const rows=P.parsedSingles($('personalSingleText').value,context());rows.forEach(r=>holder.append(el('p',r.label+' · '+money(r.stakeCents)+'元 · 返还'+r.rules[0].odds+'倍 / 点水'+r.rebateBps/100+'%')));holder.append(el('strong','本次'+rows.length+'注 · 总下'+money(rows.reduce((s,r)=>s+r.stakeCents,0))+'元'));$('personalSingleSave').disabled=busy;}
 catch(error){holder.append(el('p',error.message,'error'));}
}
function summary(state){const scoped=P.singleOnly(state),r=P.summarize(scoped,day()),all=P.summarize(scoped),metrics=el('div',undefined,'metrics');
 for(const [label,value]of [['本期总数',r.stakeCents],['点水',r.rebateCents],['中',r.payoutCents],['盈利',r.netProfitCents]]){const n=el('div',label,'metric');n.append(el('strong',money(value)+'元',label==='盈利'?color(value):''));metrics.append(n);}
 const total=el('div',undefined,'personalCumulative');total.append(el('span','一肖累计（逐条记录）'),el('strong','总下 '+money(all.stakeCents)+'元'),el('strong','总点水 '+money(all.rebateCents)+'元'),el('strong','总盈亏 '+money(all.netProfitCents)+'元',color(all.netProfitCents)));
 $('personalSingleSummary').replaceChildren(metrics,el('p',day()+' · '+r.numberCount+'注。盈利含已结算点水，待开奖不计盈亏。','muted'),total);$('personalSingleCopy').disabled=!r.entryCount;
}
function entries(state){const holder=$('personalSingleEntries');holder.replaceChildren();const rounds=P.singleOnly(state).rounds.filter(r=>r.date===day()&&P.active(r).length);
 if(!rounds.length){holder.append(el('p','所选日期暂无一肖记录。','muted'));return;}
 for(const round of rounds){const block=el('section',undefined,'personalItem'),t=table(['生肖 / 赔率','下注','点水','返还（含本金）','盈利（含点水）','状态']);block.append(el('h3',S.pools[round.pool]),el('p',round.result?'第'+(round.result.drawIssue||round.issue||'—')+'期 · '+round.result.numbers.map(n=>String(n).padStart(2,'0')+S.zodiac(n,Number(round.date.slice(0,4)))).join(' '):'待开奖：缺少该日期、该奖池的完整7码。','muted'));
  for(const entry of P.active(round)){const r=P.profit(round,entry),water=P.rebate(entry.stakeCents,entry.rebateBps),tr=el('tr');tr.append(el('td',entry.label+' · '+entry.rules[0].odds+'倍'),amount(entry.stakeCents),amount(water),amount(r?.payoutCents??null),amount(r?r.profitCents+water:null,true),el('td',r?(r.payoutCents?'已中':'未中'):'待开奖'));t.body.append(tr);}
  block.append(t.wrap);holder.append(block);
 }
}
function days(state){const scoped=P.singleOnly(state),dates=[...new Set(scoped.rounds.filter(r=>P.active(r).length).map(r=>r.date))].sort().reverse(),t=table(['日期','注数','总下','点水','返还','盈利（含点水）']);
 for(const date of dates){const r=P.summarize(scoped,date),tr=el('tr'),td=el('td'),b=el('button',date);b.addEventListener('click',()=>{$('ledgerDate').value=date;$('ledgerDate').dispatchEvent(new Event('change'));});td.append(b);tr.append(td,el('td',r.numberCount),amount(r.stakeCents),amount(r.rebateCents),amount(r.payoutCents),amount(r.netProfitCents,true));t.body.append(tr);}
 $('personalSingleDays').replaceChildren(dates.length?t.wrap:el('p','尚无一肖记录。','muted'));
}
function reference(records){const r=A.report(records,context().pool,day()),yearAnimal=S.zodiac(1,r.year),t=table(['生肖','对应号码','理论命中率','本年历史','近60期历史','返还含本金','点水']);
 for(const row of r.rows){const tr=el('tr');tr.append(el('td',row.animal+(row.animal===yearAnimal?'（当年5码）':'')),el('td',row.numbers.map(n=>String(n).padStart(2,'0')).join('、')),el('td',pct(row.theory)),el('td',r.count?pct(row.hits/r.count)+' · '+row.hits+'/'+r.count:'无样本'),el('td',r.recentCount?pct(row.recentHits/r.recentCount)+' · '+row.recentHits+'/'+r.recentCount:'无样本'),el('td',row.odds+'倍'),el('td',row.rebatePercent+'%'));t.body.append(tr);}
 $('personalSingleHistory').replaceChildren(t.wrap);$('personalSingleHistoryStatus').textContent=S.pools[r.pool]+' · '+r.year+'年 · 仅取所选日期之前的软件历史，共'+r.count+'期'+(r.latest?'，截至第'+r.latest.issue+'期（'+r.latest.date+'）':'')+'。历史为7码出现率，同一生肖每期只计一次。';
 $('personalSingleRules').replaceChildren(el('p',r.year+'年'+yearAnimal+'对应5个号码，理论命中率'+pct(H.theoretical([yearAnimal],r.year))+'；其他每肖4码，约'+pct(H.theoretical([animals.find(a=>a!==yearAnimal)],r.year))+'。'),el('p','按当前约定：当年生肖1.8倍、点水1%；其余生肖2倍、点水6%，赔率含本金，输赢都返点。选马等当年生肖时按当前尾类赔率计算，其他生肖按一肖赔率计算。'));
}
function renderReplayDetails(){
 const holder=$('personalSingleReplayDetails');holder.replaceChildren();if(!replayReport)return;
 const method=replayReport.rows.find(r=>r.strategy===$('personalSingleReplayMethod').value);if(!method)return;
 if(!method.details.length){holder.append(el('p','至少需要61条当年完整开奖，前60条预热，之后逐期回测。','muted'));return;}
 const t=table(['期号 / 日期','阶段','预测一肖','实际7码','赔率 / 命中','下注','返还','点水','本期含水盈亏','累计含水盈亏']);let balance=0;
 method.details.forEach((d,index)=>{const tr=el('tr'),period=el('td','第'+d.issue+'期');period.append(el('small',d.date));balance+=d.netCents;tr.append(period,el('td',index<replayReport.split?'前70%训练':'后30%验证'),el('td',d.animal),el('td',d.numbers.map(n=>String(n).padStart(2,'0')+S.zodiac(n,replayReport.year)).join(' ')),el('td',d.odds+'倍 · '+(d.hit?'中':'未中')),amount(d.stakeCents),amount(d.payoutCents),amount(d.rebateCents),amount(d.netCents,true),amount(balance,true));t.body.append(tr);});
 holder.append(t.wrap);
}
function renderReplay(records){
 for(const id of ['personalSingleReplaySummary','personalSingleReplayTable','personalSingleReplayDetails'])$(id).replaceChildren();
 try{
  const unit=P.parseMoney($('personalSingleReplayAmount').value||'100'),r=A.backtest(records,context().pool,day(),unit);replayReport=r;
  $('personalSingleReplayStatus').textContent=S.pools[r.pool]+' · '+r.year+'年 · 截止'+r.date+' · 已有'+r.historyCount+'条软件开奖，预热'+r.warmup+'条，实际回测'+r.count+'期'+(r.count?'（第'+r.firstIssue+'—'+r.lastIssue+'期）':'')+' · 每期每一肖'+money(unit)+'元'+(r.gaps?' · 有'+r.gaps+'处期号缺口，按已有记录统计':'');
  const chosen=r.rows.find(row=>row.strategy===r.selected),summary=$('personalSingleReplaySummary');
  if(chosen){summary.append(el('p','仅按训练段选择：'+chosen.label+' · 训练命中'+chosen.train.hits+'/'+chosen.train.count+'（'+pct(chosen.train.rate)+'） · 验证命中'+chosen.validation.hits+'/'+chosen.validation.count+'（'+(chosen.validation.rate===null?'—':pct(chosen.validation.rate))+'）'));summary.append(el('strong','验证段含点水盈亏 '+money(chosen.validation.netCents)+'元',color(chosen.validation.netCents)));if(chosen.validation.count<10)summary.append(el('p','验证不足10期，样本不足。','muted'));}
  else summary.append(el('p','尚未达到训练段实际下注20期，暂不选方法；有可回测记录时先展示各方法成绩。','muted'));
  const t=table(['方法','实际回测','全段命中率','随机理论基准','训练命中率','验证命中率','总下','返还','不含水盈亏','点水','含水盈亏','最长连续未中','最大含水回撤','最新历史候选']);
  for(const row of r.rows){const total=row.total,tr=el('tr'),rate=value=>value===null?'—':pct(value);tr.append(el('td',row.label+(row.strategy===r.selected?'（训练入选）':'')),el('td',total.count+'期'),el('td',rate(total.rate)+' · '+total.hits+'/'+total.count),el('td',rate(total.baselineRate)),el('td',rate(row.train.rate)+' · '+row.train.count+'期'),el('td',rate(row.validation.rate)+' · '+row.validation.count+'期'),amount(total.stakeCents),amount(total.payoutCents),amount(total.profitCents,true),amount(total.rebateCents),amount(total.netCents,true),el('td',total.maxLossRun+'期'),amount(total.maxDrawdownCents),el('td',r.historyCount>=60?row.latestCandidate:'未满60条'));t.body.append(tr);}
  $('personalSingleReplayTable').append(t.wrap);
  const previous=$('personalSingleReplayMethod').value;$('personalSingleReplayMethod').replaceChildren(...r.rows.map(row=>{const option=el('option',row.label);option.value=row.strategy;return option;}));$('personalSingleReplayMethod').value=r.rows.some(row=>row.strategy===previous)?previous:r.selected||'year';renderReplayDetails();
 }catch(error){replayReport=null;$('personalSingleReplayStatus').textContent='回测失败：'+error.message;$('personalSingleReplayMethod').replaceChildren();}
}
function render(){try{const records=history(),state=read(records);summary(state);entries(state);days(state);reference(records);renderReplay(records);selection();preview();}catch(error){replayReport=null;for(const id of ['personalSingleSummary','personalSingleEntries','personalSingleDays','personalSingleHistory','personalSingleChance','personalSingleReplaySummary','personalSingleReplayTable','personalSingleReplayDetails'])$(id).replaceChildren();$('personalSingleReplayStatus').textContent='软件历史读取失败，暂无回测结果';message('读取失败，未修改记录：'+error.message,true);}}
for(const animal of animals){const b=el('button',animal);b.type='button';b.setAttribute('aria-pressed','false');b.addEventListener('click',()=>{if(selected.has(animal))selected.delete(animal);else selected.add(animal);b.classList.toggle('primary',selected.has(animal));b.setAttribute('aria-pressed',String(selected.has(animal)));selection();});$('personalSingleAnimals').append(b);}
$('personalSingleAmount').addEventListener('input',selection);$('personalSinglePool').addEventListener('change',render);$('personalSingleText').addEventListener('input',preview);
$('personalSingleReplayAmount').addEventListener('change',()=>{try{renderReplay(history());}catch(error){message(error.message,true);}});$('personalSingleReplayReload').addEventListener('click',render);$('personalSingleReplayMethod').addEventListener('change',renderReplayDetails);
$('personalSingleToDraft').addEventListener('click',()=>{try{const cents=P.parseMoney($('personalSingleAmount').value);if(!cents||!selected.size)throw Error('请选择生肖并填写每肖金额');const line=animals.filter(a=>selected.has(a)).join('')+'一肖各'+cents/100;$('personalSingleText').value=[$('personalSingleText').value.trim(),line].filter(Boolean).join('\n');preview();message('已加入草稿，请核对后登记。');}catch(error){message(error.message,true);}});
$('personalSingleClear').addEventListener('click',()=>{$('personalSingleText').value='';$('personalSingleAmount').value='';selected.clear();for(const b of $('personalSingleAnimals').querySelectorAll('button')){b.classList.remove('primary');b.setAttribute('aria-pressed','false');}selection();preview();message('草稿已清空。');});
$('personalSingleSave').addEventListener('click',async()=>{if(busy)return;busy=true;const text=$('personalSingleText').value,c=context();let saved=false;
 try{const commit=()=>{const current=read(),rows=P.parsedSingles(text,c);if(!confirm(c.date+' · '+S.pools[c.pool]+' · 一肖'+rows.length+'注，共'+money(rows.reduce((s,r)=>s+r.stakeCents,0))+'元。确认登记实际已下记录？'))return;const next=P.appendSinglesDated(current,text,c);localStorage.setItem(P.storageKey,JSON.stringify(next));saved=true;};if(navigator.locks)await navigator.locks.request(P.storageKey,commit);else commit();if(saved){$('personalSingleText').value='';message('已登记一肖，已按软件对应日期开奖自动计算。');window.dispatchEvent(new Event('personal-ledger-updated'));}}
 catch(error){message('未保存：'+error.message,true);}finally{busy=false;render();}
});
$('personalSingleCopy').addEventListener('click',async()=>{try{const report=P.exportDay(P.singleOnly(read()),day());if(!report.count)throw Error('所选日期没有一肖记录');try{await navigator.clipboard.writeText(report.text);$('personalSingleCopyText').hidden=true;message('已复制所选日期一肖，共'+money(report.totalCents)+'元。');}catch{$('personalSingleCopyText').hidden=false;$('personalSingleCopyText').value=report.text;$('personalSingleCopyText').focus();$('personalSingleCopyText').select();message('已生成文字，请手动复制。');}}catch(error){message(error.message,true);}});
$('personalSingleTab').addEventListener('click',render);
for(const id of ['ledgerDate','todayButton','showPersonal'])$(id).addEventListener(id==='ledgerDate'?'change':'click',()=>{if(!$('personalSingleZone').hidden)render();});
for(const event of ['bet-local-draws-read','bet-draws-updated','personal-ledger-updated','focus'])window.addEventListener(event,()=>{if(!$('personalSingleZone').hidden)render();});window.addEventListener('storage',e=>{if(e.key===null||[P.storageKey,H.cacheKey,'Histroymodule'].includes(e.key))if(!$('personalSingleZone').hidden)render();});
selection();preview();
})();
