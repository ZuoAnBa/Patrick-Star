(() => {
    'use strict';
    const $=id=>document.getElementById(id), P=PersonalBets;
    const money=cents=>(cents/100).toLocaleString('zh-CN',{maximumFractionDigits:2});
    const softwareHistory=()=>{const cache=JSON.parse(localStorage.getItem(ZodiacHistory.cacheKey)||'null');return ZodiacHistory.merge(Array.isArray(cache?.records)?cache.records:[],ZodiacHistory.fromMainHistory(JSON.parse(localStorage.getItem('Histroymodule')||'null')).records);};
    const read=()=>P.withSoftwareDraws(JSON.parse(localStorage.getItem(P.storageKey)||JSON.stringify(P.empty())),softwareHistory());
    const date=()=>$('ledgerDate').value||BetStats.today();
    const planState=state=>{const next=P.specialOnly(state);next.rounds=next.rounds.filter(r=>r.date<=date());return next;};
    const specialRows=(text,c)=>P.parsedSpecialSlip(text,c);
    const context=()=>({date:date()});
    const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
    let busy=false,openingSnapshot='',totalsSnapshot='',totalsProfitCents=0,breakdownScope='day',nextDrag=null;
    function message(text,error=false){$('personalMessage').textContent=text;$('personalMessage').className=error?'error':'ok';}
    function button(text,handler,cls){const b=el('button',text,cls);b.disabled=busy;b.addEventListener('click',handler);return b;}
    function badge(text,cls=''){return el('span',text,'personalBadge '+cls);}
    function empty(text){return el('p',text,'personalEmpty');}
    function amount(cents,cls=''){return el('td',cents===null?'待结算':money(cents),'personalAmount '+cls);}
    const profitClass=n=>n<0?'lossText':'hitText';
    async function copyReport(report,label){
        if(!report.count&&!report.sourceCount){message(label+'没有可复制的已保存项目。',true);return;}
        let copied=false;
        if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(report.text);copied=true;}catch{}}
        if(!copied){
            const previous=document.activeElement,input=el('textarea');input.value=report.text;input.readOnly=true;
            input.style.cssText='position:fixed;left:-9999px;top:0;';document.body.append(input);
            try{input.focus();input.select();input.setSelectionRange(0,input.value.length);copied=typeof document.execCommand==='function'&&document.execCommand('copy');}
            catch{}finally{input.remove();if(previous?.isConnected)previous.focus({preventScroll:true});}
        }
        $('personalCopyFallback').hidden=!!copied;
        if(copied)message('已复制'+label+'：'+report.count+'项，合计'+money(report.totalCents)+'元，可直接粘贴。'+(report.savedCents?'49码全覆盖的奖池已逐号扣除最小金额，合计少下'+money(report.savedCents)+'元，账本原记录保留。':''));
        else{
            $('personalCopyText').value=report.text;$('personalCopyText').focus();$('personalCopyText').select();
            message('浏览器未允许自动复制，已在下方生成文字，请手动复制。',true);
        }
    }
    async function change(fn,success) {
        if(busy)return false;busy=true;let saved=false;
        try {
            const commit=()=>{const next=fn(read());if(!next)return;localStorage.setItem(P.storageKey,JSON.stringify(next));saved=true;message(success);window.dispatchEvent(new Event('personal-ledger-updated'));};
            if(navigator.locks)await navigator.locks.request(P.storageKey,commit);else commit();
        }catch(error){message('未保存，原记录未改动：'+error.message,true);}
        finally{busy=false;render();}
        return saved;
    }
    function grid(headers,caption){
        const wrap=el('div',undefined,'personalTableScroll');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',caption+'，可横向滚动');
        const table=el('table',undefined,'personalDataTable'),head=el('thead'),tr=el('tr'),body=el('tbody');
        table.append(el('caption',caption));
        for(const name of headers){const th=el('th',name);th.scope='col';tr.append(th);}
        head.append(tr);table.append(head,body);wrap.append(table);return{wrap,body};
    }
    function numbers(entry){
        const d=el('details',undefined,'personalNumbers'),balls=el('div',undefined,'personalBalls');
        if(P.isZodiac(entry)){
            d.append(el('summary',entry.groups.length+'组 · 查看生肖与赔率'));
            entry.groups.forEach((group,i)=>d.append(el('p',group.join('')+' · 返还'+entry.rules[i].odds+'倍（含本金）')));
            d.append(el('small','按'+entry.zodiacYear+'年7个开奖号码判中 · 点水'+entry.rebateBps/100+'%'));return d;
        }
        d.append(el('summary',entry.numbers.length+'码 · 查看'));
        for(const n of entry.numbers){const b=el('span',String(n).padStart(2,'0'),'numberBall wave-'+BetStats.wave(n));b.title=BetStats.zodiac(n,entry.zodiacYear)+' · '+entry.zodiacYear+'年';balls.append(b);}
        d.append(balls,el('small',entry.zodiacYear+'年展开号码，保存后不变'));return d;
    }
    function quickValues(){
        const values={};
        for(const input of $('personalQuickPools').querySelectorAll('input')){values[input.dataset.pool]??={};values[input.dataset.pool][input.dataset.selection]=input.value;}
        return values;
    }
    function quickPreview(){
        try{
            const state=read(),values=quickValues();let total=0,water=0,count=0;
            for(const pool of Object.keys(BetStats.pools)){
                const rows=P.quickRows(values[pool]||{},{pool,date:date()});
                const stake=rows.reduce((s,r)=>s+r.stakeCents,0),rebate=rows.reduce((s,r)=>s+P.rebate(r.stakeCents,400),0);
                total+=stake;water+=rebate;count+=rows.length;
                if(!Number.isSafeInteger(total)||!Number.isSafeInteger(water))throw new Error('本次金额超出安全范围');
                $('personalDraft-'+pool).textContent=rows.length+'项 · 本次 '+money(stake)+'元 · 点水 '+money(rebate)+'元';
            }
            $('personalDraftTotal').replaceChildren(el('span','未登记 · 本次总数'),el('strong',money(total)+' 元'),el('span',count+'项 · 预计点水 '+money(water)+'元'));
            $('personalQuickRegister').disabled=!count||busy;
        }catch(error){$('personalDraftTotal').textContent=error.message;$('personalQuickRegister').disabled=true;}
    }
    function preview(){
        $('personalPreview').replaceChildren();if(!$('personalText').value.trim())return;
        try{
            const rows=specialRows($('personalText').value,context());
            for(const row of rows)$('personalPreview').append(el('p',BetStats.pools[row.pool]+' · '+row.label+'：'+P.entryCount(row)+'码 × '+money(row.unitCents)+'元＝'+money(row.stakeCents)+'元'));
            $('personalPreview').append(el('strong','合计 '+rows.length+'项 · '+money(rows.reduce((sum,row)=>sum+row.stakeCents,0))+'元'));
        }catch(error){$('personalPreview').append(el('p',error.message,'error'));}
    }
    function renderSummary(state){
        const r=P.summarize(P.specialOnly(state),date()),all=P.totals(state),metrics=el('div',undefined,'metrics');
        $('personalCopyToday').disabled=!r.entryCount;
        $('personalDeleteDate').disabled=busy||!r.entryCount;
        $('personalUndoDeleteDate').disabled=busy||!P.canUndoSpecialDate(state);
        const deletion=P.lastSpecialDateDeletion(state);$('personalUndoDeleteDate').title=deletion?'恢复 '+deletion.date+' 的特码记录；新增或修改特码后不能直接撤销':'暂无日期删除记录';
        for(const [label,value,hint]of [['本期总数',r.stakeCents,'所选日期已登记的下注总金额'],['点水',r.rebateCents,'按各条记录保存的比例估算，输赢都返'],['中',r.payoutCents,'已结算的中奖返还金额，含本金'],['盈利',r.netProfitCents,'中奖返还减去已结算下注金额，加上已结算记录赚取的点水']]){
            const cell=el('div',label,'metric');cell.title=hint;cell.append(el('strong',money(value)+'元',label==='盈利'?profitClass(value):''));metrics.append(cell);
        }
        const cumulative=el('div',undefined,'personalCumulative');
        cumulative.append(el('span','全部专区累计（含历史补录及旧版记录）'),el('strong','总下 '+money(all.stakeCents)+'元'),el('strong','总点水 '+money(all.rebateCents)+'元'),el('strong','总盈亏 '+money(all.netProfitCents)+'元',profitClass(all.netProfitCents)));
        cumulative.append(button('编辑累计',()=>{
            const current=read(),values=P.totals(current);totalsSnapshot=JSON.stringify(current);
            $('personalTotalStake').value=String(values.stakeCents/100);
            totalsProfitCents=values.profitCents;
            $('personalTotalsEditor').hidden=false;totalsPreview();$('personalTotalStake').focus();
        }));
        cumulative.title='总盈亏＝累计下注盈亏＋总点水；旧版记录及累计补录继续保留原口径。';
        $('personalSummary').replaceChildren(metrics,el('p',date()+' · 已登记'+r.entryCount+'项 / '+r.numberCount+'注。中＝中奖返还（含本金）；盈利＝已结算下注盈亏＋已结算点水。待开奖不计盈亏。','muted'),cumulative);
        $('personalRateHint').textContent='特码47倍含本金，点水4%，输赢都返；按所选日期的软件开奖自动计算。';
        $('personalOpeningHint').textContent='已保存历史：投入 '+money(all.openingStake)+'元，下注盈亏 '+money(all.openingProfit)+'元，点水 '+money(all.openingRebate)+'元。不计入每日明细。';
    }
    function totalsPreview(){
        try{
            const stake=P.parseMoney($('personalTotalStake').value),water=P.totalWater(read(),stake);
            const totalProfit=totalsProfitCents+water;
            if(!Number.isSafeInteger(totalProfit))throw new Error('金额超出安全计算范围');
            $('personalTotalWater').value=money(water);$('personalTotalProfit').value=String(totalProfit/100);
            $('personalTotalsMessage').textContent='总点水：特码及原累计4%，一肖6%、连肖10%。总盈亏含点水，亏损填负数；累计编辑不改变各笔明细。';
            $('personalTotalsMessage').className='muted';
        }catch(error){$('personalTotalWater').value='—';$('personalTotalProfit').value='—';$('personalTotalsMessage').textContent=error.message;$('personalTotalsMessage').className='error';}
    }
    function renderBreakdown(state){
        const viewDate=breakdownScope==='all'?null:date(),report=P.breakdown(P.specialOnly(state),viewDate);
        const groups=P.breakdownGroups.filter(group=>!['singleZodiac','zodiacLink'].includes(group.key));
        const scope=viewDate||'全部累计';
        for(const [id,selected]of [['personalBreakdownDay',breakdownScope==='day'],['personalBreakdownAll',breakdownScope==='all']]){
            $(id).classList.toggle('primary',selected);$(id).setAttribute('aria-pressed',String(selected));
        }
        const table=grid(['奖池',...groups.map(g=>g.label),'总计'],scope+' · 特码分类下注盈亏，不含点水 · 元');
        table.wrap.classList.add('personalBreakdownScroll');table.body.parentElement.classList.add('personalBreakdownTable');
        const value=stats=>{
            const pending=stats.entryCount>0&&stats.settledCount===0;
            const n=el('strong',pending?'待结算':money(stats.profitCents)+(stats.entryCount?'元':''),pending?'pendingText':stats.profitCents===0?'':profitClass(stats.profitCents));
            n.title='下注 '+money(stats.stakeCents)+'元 · 已结算 '+money(stats.settledStakeCents)+'元 · 中奖返还 '+money(stats.payoutCents)+'元';return n;
        };
        for(const row of report.rows){
            const tr=el('tr'),name=el('th');name.scope='row';name.append(row.pool?badge(row.label,'pool-'+row.pool):el('strong',row.label));tr.append(name);
            if(!row.pool)tr.classList.add('personalBreakdownTotal');
            for(const group of row.groups.filter(group=>groups.some(g=>g.key===group.key))){
                const cell=el('td');
                if(group.parts.length){
                    const details=el('details'),summary=el('summary');summary.append(value(group));details.append(summary);
                    for(const part of group.parts){
                        const line=el('div',undefined,'personalBreakdownPart');line.append(el('span',part.label),value(part));
                        if(part.pendingCents)line.append(el('small','待结算 '+money(part.pendingCents)+'元','pendingText'));
                        details.append(line);
                    }cell.append(details);
                }else cell.append(value(group));
                if(group.pendingCents)cell.append(el('small','待结算 '+money(group.pendingCents)+'元','pendingText'));
                tr.append(cell);
            }
            const total=el('td');total.append(value(row.total));if(row.total.pendingCents)total.append(el('small','待结算 '+money(row.total.pendingCents)+'元','pendingText'));tr.append(total);table.body.append(tr);
        }
        $('personalBreakdown').replaceChildren(el('p',scope+' · 点开金额可看具体亏损项目。','muted'),table.wrap);
    }
    function clearNextDrag(){
        const drag=nextDrag;if(!drag)return;nextDrag=null;drag.row.classList.remove('personalDragging');drag.target?.classList.remove('personalDropBefore','personalDropAfter');
        if(drag.handle.hasPointerCapture?.(drag.pointerId))drag.handle.releasePointerCapture(drag.pointerId);
    }
    function focusNextHandle(id){[...$('personalPlans').querySelectorAll('.personalNextDragHandle')].find(handle=>handle.dataset.nextId===id)?.focus();}
    function nextDragMove(event){
        const drag=nextDrag;if(!drag||event.pointerId!==drag.pointerId)return;
        const target=document.elementFromPoint?.(event.clientX,event.clientY)?.closest('tr[data-next-id]');drag.target?.classList.remove('personalDropBefore','personalDropAfter');drag.target=null;
        if(target&&$('personalPlans').contains(target)&&target.dataset.pool===drag.pool&&target.dataset.nextId!==drag.id){const rect=target.getBoundingClientRect();drag.target=target;drag.after=event.clientY>rect.top+rect.height/2;target.classList.add(drag.after?'personalDropAfter':'personalDropBefore');}
        if(event.clientY<40)window.scrollBy?.({top:-18});else if(event.clientY>window.innerHeight-40)window.scrollBy?.({top:18});
    }
    async function nextDragEnd(event){
        const drag=nextDrag;if(!drag||event.pointerId!==drag.pointerId)return;const targetId=drag.target?.dataset.nextId,after=drag.after;clearNextDrag();
        if(targetId&&event.type!=='pointercancel'){await change(current=>P.moveNextDraft(current,drag.id,targetId,after,drag.date),'项目顺序已保存，复制清单采用此顺序。');focusNextHandle(drag.id);}
    }
    function nextDragHandle(row,item,planDate,items){
        const handle=button('↕',()=>{},'personalNextDragHandle');handle.type='button';handle.dataset.nextId=item.id;handle.title='按住上下拖动；也可用键盘↑↓移动';handle.setAttribute('aria-label',BetStats.pools[item.pool]+' '+item.entry.label+' 拖动排序');
        handle.addEventListener('pointerdown',event=>{if(busy||(event.button!==undefined&&event.button!==0))return;event.preventDefault();clearNextDrag();nextDrag={id:item.id,pool:item.pool,date:planDate,pointerId:event.pointerId,row,handle,target:null};row.classList.add('personalDragging');handle.setPointerCapture?.(event.pointerId);});
        handle.addEventListener('keydown',async event=>{if(!['ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const group=items.filter(i=>i.pool===item.pool),index=group.findIndex(i=>i.id===item.id),target=group[index+(event.key==='ArrowDown'?1:-1)];if(!target)return;await change(current=>P.moveNextDraft(current,item.id,target.id,event.key==='ArrowDown',planDate),'项目顺序已保存。');focusNextHandle(item.id);});
        return handle;
    }
    function renderPlans(state){
        clearNextDrag();
        state=planState(state);const candidates=P.trackingCandidates(state),holder=$('personalTrackingCandidates');holder.replaceChildren();
        if(candidates.length){
            const table=grid(['奖池 / 项目','记录日期','记录合计盈亏','操作'],'往期未纳入追踪的项目 · 元');
            for(const candidate of candidates){
                const tr=el('tr'),name=el('td'),action=el('td');
                name.append(badge(BetStats.pools[candidate.pool],'pool-'+candidate.pool),el('strong',candidate.label));
                action.append(button('纳入追亏',()=>trackSaved(candidate.id),'primary'));
                if(candidate.pendingCount)action.append(el('small',candidate.pendingCount+'期待结算'));
                tr.append(name,el('td',candidate.fromDate+(candidate.fromDate===candidate.toDate?'':' ～ '+candidate.toDate)),amount(candidate.profitCents,profitClass(candidate.profitCents)),action);table.body.append(tr);
            }
            holder.append(el('p','有'+candidates.length+'项往期记录未纳入追踪。点“纳入追亏”会把同奖池、同选号的实际记录按日期关联，输赢一起计入；累计盈利后停止。','personalTotal'),table.wrap);
        }
        const planDate=date(),report=P.nextDraftReport(state,planDate);
        const copying=$('personalNextIncludeHidden').checked?P.nextDraftReport(state,planDate,{includeHidden:true}):report;
        const items=$('personalNextShowHidden').checked?report.allItems:report.items;
        for(const id of ['personalExportNext','personalCopyNextList'])$(id).disabled=!copying.count;
        $('personalNextSavePlan').disabled=busy||!copying.count;
        const saved=P.savedNextPlan(state),dateBlocked=saved&&(planDate<saved.referenceDate||saved.items.some(item=>item.sourceDate&&planDate<=item.sourceDate));
        $('personalNextRegisterSaved').disabled=busy||!saved||!!saved.registeredAt||!!dateBlocked;
        $('personalNextRegisterSaved').title=dateBlocked?'请选择晚于方案来源记录的实际下注日期':'';
        $('personalNextSavedText').textContent=saved?.text||'';
        $('personalNextSavedPreview').hidden=!saved;
        $('personalNextSavedStatus').textContent=saved?'已保存：参考'+saved.referenceDate+' · '+saved.count+'项 · '+money(saved.totalCents)+'元 · '+(saved.registeredAt?'已登记到'+saved.registeredDate:dateBlocked?'未登记，请在顶部选择之后的实际下注日期':'未登记，可登记到'+planDate)+(saved.referenceDate===planDate&&saved.text!==copying.text?'。清单有未保存改动，登记仍使用已保存版本。':''):'尚未保存方案；保存不计入下注或盈亏，确认登记后才按保存金额结算和追回。';
        $('personalPlans').replaceChildren();
        if(!items.length)$('personalPlans').append(empty(report.hiddenCount?'项目已隐藏，勾选“显示隐藏项目”可恢复显示。':'清单暂无项目，可手动增加；实际记录开奖后会按规则计算。'));
        else{
            const table=grid(['奖池','下注项目','每号（元）','总额','操作'],'下一期清单 · 元');
            for(const item of items){
                const tr=el('tr'),name=el('td'),unit=el('td'),input=el('input');tr.dataset.nextId=item.id;tr.dataset.pool=item.pool;name.append(nextDragHandle(tr,item,planDate,items),el('span',item.entry.label));name.title=item.entry.numbers.map(n=>String(n).padStart(2,'0')).join('、');
                if(item.hidden)tr.classList.add('personalHiddenPlan');if(item.recovered)name.append(el('small','已追回 · 默认每号20元'));if(item.hidden)name.append(el('small','已隐藏，不勾选时不复制'));
                input.value=String(item.unitCents/100);input.inputMode='decimal';input.className='personalNextUnit';input.dataset.nextId=item.id;input.setAttribute('aria-label',BetStats.pools[item.pool]+' '+item.entry.label+' 下一期每号金额');
                input.addEventListener('change',async()=>{await change(current=>P.changeNextDraft(current,item.id,input.value,planDate),'下一期每号金额已更新，未修改实际下注。');});
                unit.append(input);const action=el('td'),actions=el('div',undefined,'personalNextActions');actions.append(button(item.hidden?'显示':'隐藏',()=>change(current=>P.hideNextDraft(current,item.id,!item.hidden,planDate),item.hidden?'项目已恢复显示。':'项目已隐藏，可勾选显示隐藏项目查看。')),button('删除',()=>change(current=>P.deleteNextDraft(current,item.id,planDate),'已从下一期清单删除，实际记录保留。'),'dangerButton'));action.append(actions);
                tr.append(el('td',BetStats.pools[item.pool]),name,unit,amount(item.stakeCents),action);table.body.append(tr);
            }
            $('personalPlans').append(table.wrap);
        }
        $('personalPlans').append(el('p','复制合计 '+copying.count+'项 · 总：'+money(copying.totalCents)+'元'+(report.hiddenCount?' · 隐藏'+report.hiddenCount+'项（'+($('personalNextIncludeHidden').checked?'包含在复制中':'不复制')+'）':'')+(report.pendingCount?' · '+report.pendingCount+'项待开奖暂不列入清单':'')+(report.blockedCount?' · '+report.blockedCount+'项无法续算':''),'personalTotal'));
    }
    function trackSaved(id){
        change(current=>{
            const candidate=P.trackingCandidates(current).find(c=>c.ids.includes(id));
            if(!candidate)throw new Error('记录已变化或已纳入追踪，请刷新核对');
            const next=P.trackExisting(current,id);
            if(!confirm(BetStats.pools[candidate.pool]+' · '+candidate.label+'\n将同奖池、同选号的'+candidate.count+'期实际记录纳入累计追踪，合计已结算盈亏'+money(candidate.profitCents)+'元。\n按日期关联，累计盈利后停止。确认？'))return;
            return next;
        },'已纳入累计追亏；下一期金额已更新，原下注金额和开奖结果保持不变。');
    }
    function renderEntries(state){
        $('personalSelectedDate').textContent=date()+' · 特码下注明细';
        const holder=$('personalEntries');holder.replaceChildren();
        const rounds=P.specialOnly(state).rounds.filter(r=>r.date===date()&&P.active(r).length);
        if(!rounds.length){holder.append(empty('所选日期暂无特码记录。'));return;}
        for(const round of rounds){
            const section=el('section',undefined,'personalItem'),table=grid(['下注内容','每号','总下','点水','中（含本金）','盈利（含点水）'],'特码下注明细 · 元');
            section.append(badge(BetStats.pools[round.pool],'pool-'+round.pool),el('p',round.result?'第'+(round.result.drawIssue||round.issue||'—')+'期 · 特码'+String(round.result.special).padStart(2,'0')+' · '+round.result.source:'待开奖：软件中暂无该日期、该奖池的对应记录。','muted'));
            for(const entry of P.active(round)){
                const result=P.profit(round,entry),water=P.rebate(entry.stakeCents,entry.rebateBps??0),net=result?result.profitCents+water:null;
                const tr=el('tr'),name=el('td');name.append(el('strong',entry.label),numbers(entry));
                tr.append(name,amount(entry.unitCents),amount(entry.stakeCents),amount(water),amount(result?result.payoutCents:null),amount(net,net===null?'':profitClass(net)));table.body.append(tr);
            }
            section.append(table.wrap);holder.append(section);
        }
    }
    function renderLegacy(state){
        const rows=state.rounds.flatMap(round=>P.active(round).filter(entry=>entry.type==='singleZodiac').map(entry=>({round,entry})));
        $('personalLegacy').hidden=!rows.length;$('personalLegacyRecords').replaceChildren();
        for(const {round,entry}of rows){const result=P.profit(round,entry);$('personalLegacyRecords').append(el('p',round.date+' · '+BetStats.pools[round.pool]+' · '+entry.label+' · 下注'+money(entry.stakeCents)+'元 · '+(result?'下注盈亏'+money(result.profitCents)+'元':'待开奖')));}
    }
    function viewDay(day){
        const hide=day===date()&&!$('personalSelectedDayDetails').hidden;
        $('personalSelectedDayDetails').hidden=hide;
        $('ledgerDate').value=day;$('ledgerDate').dispatchEvent(new Event('change'));
        if(!hide)$('personalSelectedDayDetails').scrollIntoView?.({behavior:'smooth',block:'nearest'});
    }
    function renderDays(state){
        state=P.specialOnly(state);const days=[...new Set(state.rounds.filter(r=>P.active(r).length).map(r=>r.date))].sort().reverse();
        const table=grid(['日期（点击查看）','项目 / 号码笔数','投入','下注盈亏','预计点水','含水盈亏（已结算）','待结算本金','操作'],'每日汇总 · 元');
        for(const day of days){
            const r=P.summarize(state,day),tr=el('tr');
            const selected=day===date(),expanded=selected&&!$('personalSelectedDayDetails').hidden,dayCell=el('td'),dateButton=button(day,()=>viewDay(day),selected?'primary':'');dateButton.setAttribute('aria-current',selected?'date':'false');dateButton.setAttribute('aria-controls','personalSelectedDayDetails');dateButton.setAttribute('aria-expanded',String(expanded));dayCell.append(dateButton);if(selected)tr.classList.add('is-selected');
            const action=el('td'),actions=el('div',undefined,'actions'),view=button(expanded?'收起':'查看',()=>viewDay(day));view.setAttribute('aria-controls','personalSelectedDayDetails');view.setAttribute('aria-expanded',String(expanded));actions.append(view,button('删除',()=>deleteDate(day),'dangerButton'));action.append(actions);
            tr.append(dayCell,el('td',r.entryCount+'项 / '+r.numberCount+'笔'),amount(r.stakeCents),amount(r.profitCents,profitClass(r.profitCents)),amount(r.rebateCents),amount(r.netProfitCents,profitClass(r.netProfitCents)),amount(r.pendingCents),action);table.body.append(tr);
        }
        $('personalDays').replaceChildren(days.length?table.wrap:empty('还没有每日记录，登记后自动汇总。'));
    }
    function render(){
        try{const state=read();renderSummary(state);renderBreakdown(state);renderPlans(state);renderEntries(state);renderLegacy(state);renderDays(state);$('personalViewDate').textContent='查看 / 记账：'+date();preview();quickPreview();}
        catch(error){message('读取失败，未覆盖数据：'+error.message,true);}
    }
    function show(personal){
        $('personalPanel').hidden=!personal;$('receivingPanel').hidden=personal;
        $('zodiacYear').parentElement.hidden=false;$('zodiacHint').hidden=false;
        $('ledgerDate').parentElement.hidden=false;$('todayButton').hidden=false;
        for(const [id,on]of [['showPersonal',personal],['showReceiving',!personal]]){$(id).classList.toggle('primary',on);$(id).setAttribute('aria-pressed',String(on));}
        if(personal)render();
    }
    function clearQuick(){for(const input of $('personalQuickPools').querySelectorAll('input')){input.value='';input.classList.remove('hasAmount');}quickPreview();}
    function init(){
        for(const [pool,name]of Object.entries(BetStats.pools)){
            const card=el('section',undefined,'personalQuickPool pool-'+pool);card.append(el('h3',name),el('p','每个号码 / 元','muted'));
            for(const names of [['大','小'],['单','双'],['家禽','野兽'],['红波','绿波','蓝波'],['合大','合小'],['合单','合双']]){
                const row=el('div',undefined,'personalQuickRow');
                for(const selection of names){
                    const label=el('label',selection),input=el('input');input.inputMode='decimal';input.placeholder='0';input.dataset.pool=pool;input.dataset.selection=selection;input.setAttribute('aria-label',name+' '+selection+' 每号金额');
                    input.addEventListener('input',()=>{input.classList.toggle('hasAmount',Number(input.value)>0);quickPreview();});label.append(input);row.append(label);
                }card.append(row);
            }
            const foot=el('p',undefined,'personalQuickFooter');foot.id='personalDraft-'+pool;card.append(foot);$('personalQuickPools').append(card);
        }
        const initial=read();openingSnapshot=JSON.stringify(initial.opening||{});
        const table=grid(['历史奖池','以前总下金额','以前下注盈亏（不含水）','以前点水'],'历史补录 · 元');
        for(const [pool,name]of Object.entries(BetStats.pools)){
            const tr=el('tr');tr.append(el('td',name));
            for(const [field,label]of [['stake','总下金额'],['profit','下注盈亏'],['rebate','点水']]){
                const input=el('input');input.inputMode=field==='profit'?'text':'decimal';input.dataset.pool=pool;input.dataset.field=field;input.value=String((initial.opening?.[pool]?.[field+'Cents']||0)/100);input.setAttribute('aria-label',name+' 历史'+label);const cell=el('td');cell.append(input);tr.append(cell);
            }table.body.append(tr);
        }$('personalOpeningFields').append(table.wrap);
    }
    $('showPersonal').addEventListener('click',()=>show(true));$('showReceiving').addEventListener('click',()=>show(false));
    $('personalSpecialImport').addEventListener('click',async()=>{
        const day=BetStats.today();
        const saved=await change(current=>{
            const records=softwareHistory(),proposal=PersonalSpecialImport.prepare(records,day),next=PersonalSpecialImport.append(current,proposal);
            if(!confirm('是否导入今日下注？\n'+day+' · 老澳2026年 · 91期分段\n上期开出，本期下相反 · 亏升中退 · 不翻倍 · 每号上限100元\n参考第'+proposal.sourceIssue+'期（'+proposal.sourceDate+'）\n\n'+proposal.text+'\n\n确认后登记为今日实际下注，按软件当天开奖自动结算。'))return;
            return P.withSoftwareDraws(next,records);
        },'已特殊导入今日老澳下注，按对应日期的软件开奖更新统计。');
        if(saved){$('ledgerDate').value=day;$('ledgerDate').dispatchEvent(new Event('change'));}
    });
    $('personalQuickClear').addEventListener('click',()=>{if(!confirm('只清空上方未登记的金额？已保存记录不变。'))return;clearQuick();});
    $('personalQuickRegister').addEventListener('click',async()=>{
        const values=quickValues(),day=date();
        const saved=await change(current=>{
            const next=P.appendQuickDated(current,values,day),before=P.summarize(current,day),after=P.summarize(next,day);
            if(!confirm(day+' · 登记三个奖池的已填写项目\n本次投入 '+money(after.stakeCents-before.stakeCents)+'元，预计点水 '+money(after.rebateCents-before.rebateCents)+'元。\n确认这些是实际已下的记录？'))return;return next;
        },'本次已登记，未填写的奖池不受影响。');if(saved)clearQuick();
    });
    $('personalBreakdownDay').addEventListener('click',()=>{breakdownScope='day';renderBreakdown(read());});
    $('personalBreakdownAll').addEventListener('click',()=>{breakdownScope='all';renderBreakdown(read());});
    $('personalTotalStake').addEventListener('input',totalsPreview);
    $('personalTotalProfit').addEventListener('input',()=>{
        try{
            const net=P.parseMoney($('personalTotalProfit').value,true),water=P.totalWater(read(),P.parseMoney($('personalTotalStake').value));
            const profit=net-water;if(!Number.isSafeInteger(profit))throw new Error('金额超出安全计算范围');
            totalsProfitCents=profit;$('personalTotalsMessage').className='muted';
            $('personalTotalsMessage').textContent='当前累计下注盈亏（不含点水）：'+money(profit)+'元；总盈亏已包含点水。';
        }catch(error){$('personalTotalsMessage').textContent=error.message;$('personalTotalsMessage').className='error';}
    });
    $('personalTotalsCancel').addEventListener('click',()=>{$('personalTotalsEditor').hidden=true;});
    $('personalTotalsSave').addEventListener('click',async()=>{
        const values={stake:$('personalTotalStake').value,profit:$('personalTotalProfit').value};
        const saved=await change(current=>{
            if(JSON.stringify(current)!==totalsSnapshot)throw new Error('编辑期间账本已变化，请重新点击编辑累计后保存');
            return P.saveTotals(current,values);
        },'累计金额已保存：总点水按特码4%、一肖6%、连肖10%计算，总盈亏已包含点水。');
        if(saved)$('personalTotalsEditor').hidden=true;
        else{$('personalTotalsMessage').textContent=$('personalMessage').textContent;$('personalTotalsMessage').className='error';}
    });
    $('personalOpeningEstimate').addEventListener('click',()=>{
        try{
            const bps=400,inputs=[...$('personalOpeningFields').querySelectorAll('input')];
            const estimates=inputs.filter(i=>i.dataset.field==='stake').map(i=>({pool:i.dataset.pool,cents:P.rebate(P.parseMoney(i.value),bps)}));
            if(!confirm('按已保存的'+bps/100+'%比例，用各奖池历史总下金额估算点水？\n将替换表格里的历史点水草稿，仍需点击保存才记入累计。'))return;
            for(const estimate of estimates)inputs.find(i=>i.dataset.pool===estimate.pool&&i.dataset.field==='rebate').value=String(estimate.cents/100);
            message('历史点水估算已填入草稿，请核对后保存。');
        }catch(error){message(error.message,true);}
    });
    $('personalOpeningSave').addEventListener('click',async()=>{
        const values={};
        for(const input of $('personalOpeningFields').querySelectorAll('input')){values[input.dataset.pool]??={};values[input.dataset.pool][input.dataset.field]=input.value;}
        const saved=await change(current=>{
            if(JSON.stringify(current.opening||{})!==openingSnapshot)throw new Error('历史补录已被其他页面修改，请刷新后核对');
            const next=P.saveOpening(current,values);
            if(!confirm('保存这份历史累计？\n请确保未与本账本已有明细重复。这里替换原期初数，不是再加一遍，也不会生成追亏项目。'))return;
            return next;
        },'历史累计已保存，只并入总计，不影响每日记录和追亏金额。');
        if(saved)openingSnapshot=JSON.stringify(read().opening||{});
    });
    $('personalCopyToday').addEventListener('click',async()=>{
        try{await copyReport(P.exportDayReduced(P.specialOnly(read()),date()),'所选日期下注');}
        catch(error){message('复制失败：'+error.message,true);}
    });
    async function copyNextDraft(){
        try{
            await copyReport(P.nextDraftReport(read(),date(),{includeHidden:$('personalNextIncludeHidden').checked===true}),'下一期清单');
        }catch(error){message('复制失败：'+error.message,true);}
    }
    for(const id of ['personalExportNext','personalCopyNextList'])$(id).addEventListener('click',copyNextDraft);
    for(const id of ['personalNextShowHidden','personalNextIncludeHidden'])$(id).addEventListener('change',render);
    $('personalNextSavePlan').addEventListener('click',()=>{
        const reference=date(),options={includeHidden:$('personalNextIncludeHidden').checked===true,showHidden:$('personalNextShowHidden').checked===true};
        return change(current=>P.saveNextPlan(current,reference,options),'下期方案已保存，尚未登记实际下注。');
    });
    $('personalNextRegisterSaved').addEventListener('click',()=>{
        const targetDate=date();
        return change(current=>{
            const saved=P.savedNextPlan(current);if(!saved)throw new Error('请先保存下期方案');
            const next=P.registerSavedNextPlan(current,saved.id,targetDate);
            if(!confirm('将已保存方案登记为 '+targetDate+' 的实际下注？\n'+saved.text+'\n\n登记采用保存时的项目和每号金额。开奖结果按该日期的软件历史计算，后续追回以这些实际金额为准。'))return;
            return next;
        },'已按保存方案登记实际下注，后续追回按登记金额计算。');
    });
    $('personalNextAddToggle').addEventListener('click',()=>{$('personalNextAddForm').hidden=!$('personalNextAddForm').hidden;if(!$('personalNextAddForm').hidden)$('personalNextText').focus();});
    $('personalNextAddSave').addEventListener('click',async()=>{
        const text=$('personalNextText').value,c={date:date(),pool:$('personalNextPool').value};
        if(await change(current=>P.addNextDraft(current,text,c),'已加入下一期清单，未登记实际下注。')){$('personalNextText').value='';$('personalNextAddForm').hidden=true;}
    });
    $('personalNextReset').addEventListener('click',async()=>{
        const reset=await change(current=>{
            const saved=P.savedNextPlan(current),question=saved?'恢复已保存方案？\n参考'+saved.referenceDate+' · '+saved.count+'项 · '+money(saved.totalCents)+'元。\n当前未保存的增删、金额和排序将被替换，实际下注记录保留。':'重新按实际记录生成下一期清单？本日期手工增加、删除、显示隐藏、金额修改和排序将重置，实际下注记录保留。';
            if(!confirm(question))return;return P.resetNextDraft(current,date());
        },'下一期清单已重置。');
        if(reset){const saved=P.savedNextPlan(read());if(saved){$('personalNextIncludeHidden').checked=saved.includeHidden===true;$('personalNextShowHidden').checked=saved.showHidden===true;message('已恢复保存方案的项目、金额、排序和显示设置，实际下注未改变。');}render();}
    });
    async function deleteDate(selectedDate){
        return change(current=>{
            const next=P.deleteSpecialDate(current,selectedDate),operation=P.lastSpecialDateDeletion(next);
            if(!confirm('删除 '+selectedDate+' 的全部特码记录？\n三个奖池合计'+operation.count+'项，下注'+money(operation.stakeCents)+'元（含已结算及待开奖）。\n连肖、其他日期及手工累计补录保留；盈亏与相关追踪金额会重新计算。\n可使用“撤销最近日期删除”恢复。'))return;
            return next;
        },selectedDate+' 的特码记录已删除，统计及下一期金额已重算。');
    }
    $('personalDeleteDate').addEventListener('click',()=>deleteDate(date()));
    $('personalUndoDeleteDate').addEventListener('click',async()=>{
        await change(current=>{
            const operation=P.lastSpecialDateDeletion(current);if(!operation)throw new Error('没有可撤销的日期删除');
            const next=P.undoSpecialDate(current);
            if(!confirm('恢复 '+operation.date+' 删除的'+operation.count+'项特码记录及对应追踪关系？'))return;
            return next;
        },'已恢复最近删除日期的特码记录。');
    });
    $('personalResetLedger').addEventListener('click',async()=>{
        await change(current=>{
            if(!confirm('确认清空“自己下注”的全部已保存记录、历史补录及累计编辑？\n下一期金额和盈亏统计将归零（包含一肖、连肖个人记录）。\n不影响收单统计。清空前自动备份，可恢复上次清空。'))return;
            localStorage.setItem(P.storageKey+'-before-reset',JSON.stringify(current));
            return P.empty();
        },'自己下注已清空；原记录已备份，可点击恢复上次清空。');
    });
    $('personalUndoReset').addEventListener('click',async()=>{
        await change(()=>{
            const backup=localStorage.getItem(P.storageKey+'-before-reset');
            if(!backup)throw new Error('没有可恢复的清空备份');
            const previous=JSON.parse(backup);
            if(!Array.isArray(previous.rounds))throw new Error('备份格式无效，未修改数据');
            if(!confirm('恢复清空前的自己下注记录？\n这会替换当前个人记录，包括清空后新登记的数据；收单统计不变。'))return;
            return previous;
        },'已恢复上次清空前的自己下注记录。');
    });
    $('personalText').addEventListener('input',preview);
    $('personalExample').addEventListener('click',()=>{if($('personalText').value.trim()&&!confirm('替换未保存的文字？'))return;$('personalText').value='新澳\n大各23\n合数大各23\n合数单各23\n\n老澳\n野兽各23\n合数单各23';preview();});
    $('personalAdd').addEventListener('click',async()=>{
        const text=$('personalText').value,c=context();
        const saved=await change(current=>{
            const rows=specialRows(text,c),next=P.appendSpecialSlip(current,text,c);
            const pools=Object.entries(BetStats.pools).filter(([pool])=>rows.some(row=>row.pool===pool)).map(([pool,name])=>name+'：'+money(rows.filter(row=>row.pool===pool).reduce((sum,row)=>sum+row.stakeCents,0))+'元');
            if(!confirm(c.date+' · 自动识别奖池\n'+pools.join('\n')+'\n共'+rows.length+'项，'+money(rows.reduce((s,r)=>s+r.stakeCents,0))+'元，确认登记实际已下？'))return;return next;
        },'已登记，已按对应日期的软件开奖更新统计。');if(saved){$('personalText').value='';preview();}
    });
    $('personalHideDay').addEventListener('click',()=>{$('personalSelectedDayDetails').hidden=true;render();});
    window.addEventListener('pointermove',nextDragMove);window.addEventListener('pointerup',nextDragEnd);window.addEventListener('pointercancel',nextDragEnd);
    $('ledgerDate').addEventListener('change',render);$('todayButton').addEventListener('click',render);
    window.addEventListener('storage',e=>{if(e.key===null||[P.storageKey,BetStats.drawKey,'Histroymodule',ZodiacHistory.cacheKey].includes(e.key))render();});
    window.addEventListener('focus',()=>{if(!$('personalPanel').hidden)render();});
    window.addEventListener('personal-ledger-updated',()=>{if(!$('personalPanel').hidden)render();});
    window.addEventListener('bet-local-draws-read',()=>{if(!$('personalPanel').hidden)render();});
    window.addEventListener('bet-draws-updated',()=>{if(!$('personalPanel').hidden)render();});
    window.addEventListener('hashchange',()=>{if(location.hash==='#personal')show(true);});
    try{init();render();if(location.hash==='#personal')show(true);}catch(error){message('读取失败，未覆盖数据：'+error.message,true);}
})();
