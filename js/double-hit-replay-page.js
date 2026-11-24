(() => {
    'use strict';
    const R=DoubleHitReplay,H=ZodiacHistory,S=BetStats,$=id=>document.getElementById(id);
    const sessionKey='numToNum-double-hit-replay-v1',historyKey='numToNum-double-hit-history-v1',games={newao:'am',oldao:'oldam',xianggang:'xg'};
    const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
    const money=n=>n.toLocaleString('zh-CN')+'元',percent=n=>(n*100).toFixed(1)+'%',sign=n=>n<0?'loss':n>0?'profit':'';
    let records=[],state=null,busy=false,dirty=false;
    const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}};
    function status(text,error=false){$('replayStatus').textContent=text;$('replayStatus').className=error?'loss':'';}
    function save(){try{if(state)localStorage.setItem(sessionKey,JSON.stringify(R.serialize(state)));}catch{status('回测已计算，但浏览器无法保存进度；刷新可能丢失本次回放。',true);}}
    function options(select,items,value){select.replaceChildren(...items.map(item=>{const option=node('option',item.label);option.value=item.value;return option;}));if(items.some(i=>i.value===value))select.value=value;}
    function populateYears(preferred=$('replayYear').value){
        const years=[...new Set([Number(S.today().slice(0,4)),...records.filter(r=>r.pool===$('replayPool').value).map(r=>r.year)])].sort((a,b)=>b-a);
        options($('replayYear'),years.map(y=>({value:String(y),label:String(y)+'年'})),String(preferred||2026));
    }
    function populateStarts(preferred=$('replayStart').value){
        const rows=R.history(records,$('replayPool').value,$('replayYear').value),eligible=rows.slice(90);
        options($('replayStart'),eligible.map(r=>({value:R.key(r),label:r.year+'年第'+r.issue+'期 · '+r.date})),preferred);
        $('replayHistory').textContent=rows.length?S.pools[$('replayPool').value]+' · '+rows.length+'条完整历史 · '+rows[0].date+' 至 '+rows.at(-1).date+'（第'+rows.at(-1).issue+'期） · 前90条预热，最早可从'+(eligible[0]?'第'+eligible[0].issue+'期开始':'暂无可回放期，请补充历史'):'该奖池年份暂无历史，请更新或导入CSV。';
    }
    function controls(){
        for(const id of ['replayPool','replayYear','replayRule','replayMoney','replayStart','replayImport','replayRefresh'])$(id).disabled=busy;
        $('replayRestart').disabled=busy||!$('replayStart').value;
        $('replayPredict').disabled=busy||dirty||!state||!!state.pending||state.index>=state.records.length;
        $('replaySettle').disabled=busy||dirty||!state||!state.pending;
    }
    function balls(values,target,year,matched=[]){
        target.replaceChildren(...values.map(n=>{const item=node('div',undefined,'number'+(matched.includes(n)?' hit':''));item.append(node('span',String(n).padStart(2,'0'),'ball wave-'+S.wave(n)),node('small',S.zodiac(n,year)));return item;}));
    }
    function draw(values,target){
        target.replaceChildren();values.forEach((n,i)=>{if(i===6)target.append(node('span','特码（不参与）','muted'));target.append(node('span',String(n).padStart(2,'0'),'ball'+(i===6?' special':'')));});
    }
    function render(){
        controls();if(!state)return;
        const first=state.records[state.startIndex],latest=state.records.at(-1),target=state.records[state.index],rule=R.rules.find(r=>r.id===state.config.ruleId),report=R.summary(state),last=state.log.at(-1),p=state.pending;
        $('replayTitle').textContent=p?'已生成第'+p.issue+'期预测，等待揭晓':target?'待预测：'+target.year+'年第'+target.issue+'期':'已到本次快照最新第'+latest.issue+'期';
        $('replayProgress').textContent='已结算 '+report.count+' / '+(state.records.length-state.startIndex)+' 期';
        const gaps=state.records.slice(1).filter((r,i)=>Number(r.issue)!==Number(state.records[i].issue)+1).length;
        $('replayScope').textContent='本次统计从 '+first.year+'年第'+first.issue+'期（'+first.date+'）开始 · '+S.pools[state.config.pool]+' · '+rule.label+' · '+(state.config.moneyMode==='updown'?'不中＋1 / 中任意一组－1 / 最低1元':'固定每组1元')+' · 快照截至第'+latest.issue+'期（'+latest.date+'）'+(gaps?' · 注意：历史存在'+gaps+'处期号不连续，仅按现有完整记录计算。':'');
        $('replayPredict').textContent=state.log.length?'预测下一期20码':'生成起始期预测';
        const shown=p||last;
        $('replayPrediction').hidden=!shown;$('replayEmpty').hidden=!!shown;
        if(shown){
            $('replayBasis').textContent='第'+shown.issue+'期20码 · 仅使用此前'+shown.window+'条：第'+shown.from.issue+'期（'+shown.from.date+'）至第'+shown.through.issue+'期（'+shown.through.date+'）'+(!p?' · 下方为已结算结果':' · 尚未揭晓本期开奖');
            balls(shown.picks,$('replayPicks'),state.config.year,p?[]:last.matched);
            $('replayStake').textContent='190组 × 每组'+money(shown.unit)+' ＝ '+money(shown.stake)+'；中k个所选号，返还 C(k,2) × 65 × 每组金额。';
        }
        $('replayResult').hidden=!!p||!last;
        if(last&&!p){$('replayResultTitle').textContent='第'+last.issue+'期实际开奖（'+last.date+'）';draw(last.numbers,$('replayDraw'));
            $('replayResultText').textContent='选中'+last.matched.length+'个平码（'+(last.matched.map(n=>String(n).padStart(2,'0')).join('、')||'无')+'）→ 中'+last.groups+'组 · 返还'+money(last.payout)+' · 本期盈亏'+money(last.profit)+' · 下期每组'+money(last.nextUnit)+'。';$('replayResultText').className=sign(last.profit);}
        const metrics=[['已结算下注',money(report.stake)],['返还（含本金）',money(report.payout)],['累计净盈亏',money(report.profit),sign(report.profit)],['最大回撤',money(report.maxDrawdown),'loss'],['整期盈利比例',report.count?report.winning+'/'+report.count+' · '+percent(report.winning/report.count):'尚未结算'],['至少中一组',report.count?report.hitPeriods+'/'+report.count+' · '+percent(report.hitPeriods/report.count):'尚未结算'],['最高每组金额',money(report.maxUnit)],['下期每组 / 待揭晓成本',p?money(p.unit)+' / '+money(p.stake):money(report.nextUnit)+' / 未生成']];
        $('replayMetrics').replaceChildren(...metrics.map(([label,value,cls])=>{const item=node('div',label,'metric');item.append(node('strong',value,cls));return item;}));
        $('replayCaption').textContent='从第'+first.issue+'期开始 · 已结算'+report.count+'期 · 不含未揭晓预测金额';
        $('replayRows').replaceChildren(...state.log.map((r,index)=>{
            const tr=node('tr'),firstCell=node('td','第'+r.issue+'期');firstCell.append(node('small',r.date));tr.append(firstCell);
            for(const [value,cls] of [[money(r.unit)], [r.matched.length+'个'],[r.groups+'组'],[money(r.stake)],[money(r.payout)],[money(r.profit),sign(r.profit)],[money(r.balance),sign(r.balance)],[money(r.nextUnit)]])tr.append(node('td',value,cls));
            const td=node('td'),button=node('button','查看');button.dataset.index=String(index);td.append(button);tr.append(td);return tr;
        }));
    }
    function start(confirmReset=true){
        if(confirmReset&&state&&(state.log.length||state.pending)&&!confirm('将清空本页模拟进度并从所选期重算。不会删除真实账本，是否继续？'))return;
        try{state=R.create(records,{pool:$('replayPool').value,year:$('replayYear').value,ruleId:$('replayRule').value,moneyMode:$('replayMoney').value,startKey:$('replayStart').value});dirty=false;save();render();status('已从第'+state.records[state.index].issue+'期准备回放。先生成20码，再点击揭晓结算。');}
        catch(error){status(error.message,true);controls();}
    }
    function changed(repopulate=false){if(repopulate)populateStarts('');dirty=!!state;controls();status('设置已变更，点击“从所选期重新开始”后采用；原回放统计尚未改动。');}
    function mergeMain(){try{records=H.merge(records,H.fromMainHistory(read('Histroymodule')).records);}catch{}}
    async function request(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);try{const r=await fetch(url,{cache:'no-store',signal:controller.signal});if(!r.ok)throw new Error('HTTP '+r.status);return await r.json();}finally{clearTimeout(timer);}}
    async function refresh(quiet=false){
        if(busy)return;busy=true;controls();const pool=$('replayPool').value,year=Number($('replayYear').value),startKey=$('replayStart').value;
        try{
            const route=new URLSearchParams(location.search).get('dataMode')==='public'?'public-auto':localStorage.getItem('numToNum-data-route-v2')||'local-first';
            const source='https://kj.9bkj.com:1888/kj?g='+games[pool]+'&y='+year+'&t='+Date.now();
            const proxies={mirror:'https://corsmirror.onrender.com/v1/cors?url=',render:'https://corsproxy-8uo5.onrender.com/?url=',bridge:'https://api.cors.syrins.tech/?url='};
            const urls=(proxies[route]?[route]:Object.keys(proxies)).map(id=>proxies[id]+encodeURIComponent(source));
            if(route==='local-first'&&/^https?:$/.test(location.protocol))urls.unshift('/api/lottery/history?g='+games[pool]+'&year='+year+'&t='+Date.now());
            let batch=null;const errors=[];
            for(let i=0;i<urls.length;i++){
                status('正在核对'+S.pools[pool]+year+'年历史，线路'+(i+1)+'/'+urls.length+'；失败会尝试下一线路…');
                try{batch=H.fromApi(await request(urls[i]),pool,year);break;}catch(error){errors.push(error.name==='AbortError'?'超时':error.message);}
            }
            if(!batch)throw new Error('所有所选线路均失败：'+errors.join('；'));
            mergeMain();records=H.merge(records,batch.records);
            try{localStorage.setItem(historyKey,JSON.stringify({version:1,records}));}catch{}
            populateYears(String(year));populateStarts(startKey);
            status('已载入'+S.pools[pool]+year+'年'+batch.records.length+'期完整开奖'+(batch.skipped?'，跳过'+batch.skipped+'条不完整记录':'')+'。'+(state?'当前回放仍使用原快照；需重新开始才采用更新。':''));
        }catch(error){status('更新未完成，保留已有历史：'+error.message+'。可导入CSV。',true);}
        finally{busy=false;controls();if(!quiet&&!state&&$('replayStart').value)start(false);}
    }
    $('replayRestart').addEventListener('click',()=>start());
    $('replayPredict').addEventListener('click',()=>{try{if(dirty)throw new Error('请先按新设置重新开始');state=R.predict(state);save();render();status('预测已锁定，尚未计入盈亏。点击揭晓后结算，不能重复结算同一期。');}catch(error){status(error.message,true);}});
    $('replaySettle').addEventListener('click',()=>{try{if(dirty)throw new Error('请先按新设置重新开始');state=R.settle(state);save();render();status('本期已结算。'+(state.index<state.records.length?'可点击“预测下一期20码”继续。':'已到快照最新期；更新历史后可重新开始查看。'));}catch(error){status(error.message,true);}});
    $('replayPool').addEventListener('change',()=>{populateYears();changed(true);});
    $('replayYear').addEventListener('change',()=>changed(true));
    for(const id of ['replayRule','replayMoney','replayStart'])$(id).addEventListener('change',()=>changed());
    $('replayRefresh').addEventListener('click',()=>refresh());
    $('replayImport').addEventListener('change',async event=>{
        const file=event.target.files?.[0];if(!file)return;if(busy)return;busy=true;controls();
        try{if(file.size>10*1024*1024)throw new Error('CSV请控制在10MB以内');const incoming=H.parseCsv(await file.text());records=H.merge(records,incoming);try{localStorage.setItem(historyKey,JSON.stringify({version:1,records}));}catch{}populateYears();populateStarts();status('已导入'+incoming.length+'期，未修改当前回放；重新开始后采用。');}
        catch(error){status('导入失败，原回放保留：'+error.message,true);}finally{event.target.value='';busy=false;controls();if(!state&&$('replayStart').value)start(false);}
    });
    $('replayRows').addEventListener('click',event=>{
        const button=event.target.closest('button[data-index]');if(!button||!state)return;const r=state.log[Number(button.dataset.index)];if(!r)return;
        $('replayDetailTitle').textContent='第'+r.issue+'期 · 当时已锁定的20码';const body=$('replayDetailBody'),numbers=node('div',undefined,'numbers'),actual=node('div',undefined,'draw');
        balls(r.picks,numbers,state.config.year,r.matched);draw(r.numbers,actual);
        body.replaceChildren(node('p','选号仅用第'+r.from.issue+'至'+r.through.issue+'期历史，红框为本期命中的所选号。'),numbers,node('h3','实际开奖'),actual,node('p','中'+r.matched.length+'个平码、'+r.groups+'组，返还'+money(r.payout)+'，净盈亏'+money(r.profit)+'。',sign(r.profit)));$('replayDialog').showModal();
    });
    $('replayDetailClose').addEventListener('click',()=>$('replayDialog').close());
    window.addEventListener('storage',event=>{if(['Histroymodule',H.cacheKey].includes(event.key))status('其他页面历史已变化；本次回放快照不变。可更新历史并重新开始。');});
    async function init(){
        busy=true;controls();
        for(const window of [5,10,20,30,60,90]){const group=node('optgroup');group.label='近'+window+'期';for(const r of R.rules.filter(r=>r.window===window)){const option=node('option',r.label);option.value=r.id;group.append(option);}$('replayRule').append(group);}$('replayRule').value='cold30';
        try{const response=await fetch('data/zodiac-history-seed.json?v=1.19.0',{cache:'no-cache'});if(!response.ok)throw new Error('HTTP '+response.status);records=H.merge((await response.json()).records);}catch(error){status('内置历史暂不可用，将尝试缓存或导入：'+error.message,true);}
        for(const storageKey of [H.cacheKey,historyKey]){try{const data=read(storageKey);if(Array.isArray(data?.records))records=H.merge(records,data.records);}catch{}}
        mergeMain();populateYears('2026');populateStarts('');
        const saved=read(sessionKey);
        if(saved){try{state=R.restore(saved);records=H.merge(state.records,records);$('replayPool').value=state.config.pool;populateYears(String(state.config.year));$('replayRule').value=state.config.ruleId;$('replayMoney').value=state.config.moneyMode;populateStarts(state.config.startKey);status('已恢复本页模拟进度，累计已结算'+state.log.length+'期；仍采用原历史快照。');}catch(error){status('旧回放存档无法恢复：'+error.message+'；真实账本未改动。',true);}}
        busy=false;
        if(!state&&$('replayYear').value){await refresh(true);const updateMessage=$('replayStatus').textContent,failed=$('replayStatus').className==='loss';if($('replayStart').value){start(false);if(failed)status(updateMessage+' 已用现有历史准备回放。',true);}}
        if(state)render();else{status('至少需要同奖池同年份91条完整历史，请更新历史或导入CSV。',true);controls();}
    }
    init().catch(error=>{busy=false;controls();status('初始化失败：'+error.message,true);});
})();
