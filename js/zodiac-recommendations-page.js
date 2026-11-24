(() => {
    'use strict';
    const H=ZodiacHistory,$=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
    const games={newao:'am',oldao:'oldam',xianggang:'xg'},percent=n=>(n*100).toFixed(2)+'%';
    let records=[],reports=new Map(),loaded=false,busy=false,seedPromise=null,reloadPending=false;
    let checked={};
    const refreshInterval=5*60*1000;
    let mainSnapshot=null,mainCount=0,mainSkipped=0;
    const day=()=>BetStats.today(),pool=()=>$('zodiacRecPool').value;
    function status(text,error=false){$('zodiacRecStatus').textContent=text;$('zodiacRecStatus').className=error?'error':'muted';}
    function mainHistory(){
        try{return H.fromMainHistory(JSON.parse(localStorage.getItem('Histroymodule')||'null'));}
        catch{return {records:[],skipped:0};}
    }
    function syncMainHistory(){
        const source=mainHistory(),snapshot=JSON.stringify(source.records);
        mainCount=source.records.length;mainSkipped=source.skipped;
        if(snapshot===mainSnapshot)return false;
        mainSnapshot=snapshot;records=H.merge(records,source.records);reports.clear();return true;
    }
    async function seed(){
        if(seedPromise)return seedPromise;
        seedPromise=(async()=>{
            let cached={};try{cached=JSON.parse(localStorage.getItem(H.cacheKey)||'{}');}catch{}
            let local=[];
            try{const response=await fetch('data/zodiac-history-seed.json?v=1.19.0',{cache:'no-cache'});if(!response.ok)throw new Error('HTTP '+response.status);const data=await response.json();local=H.merge(data.records);}
            catch(error){if(!cached.records?.length&&!mainHistory().records.length)throw new Error('无法读取内置历史，请导入已导出的CSV：'+error.message);}
            records=H.merge(local,Array.isArray(cached.records)?cached.records:[]);checked=cached.checked||{};loaded=true;mainSnapshot=null;syncMainHistory();reports.clear();
        })().catch(error=>{seedPromise=null;throw error;});return seedPromise;
    }
    async function request(url){
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
        try{const response=await fetch(url,{cache:'no-store',signal:controller.signal});if(!response.ok)throw new Error('HTTP '+response.status);return await response.json();}
        finally{clearTimeout(timer);}
    }
    async function remoteHistory(p,year){
        const route=new URLSearchParams(location.search).get('dataMode')==='public'?'public-auto':localStorage.getItem('numToNum-data-route-v2')||'local-first';
        const remote=`https://kj.9bkj.com:1888/kj?g=${games[p]}&y=${year}&t=${Date.now()}`;
        const proxies={mirror:t=>'https://corsmirror.onrender.com/v1/cors?url='+encodeURIComponent(t),render:t=>'https://corsproxy-8uo5.onrender.com/?url='+encodeURIComponent(t),bridge:t=>'https://api.cors.syrins.tech/?url='+encodeURIComponent(t)};
        const ids=['mirror','render'].includes(route)?[route]:Object.keys(proxies),urls=ids.map(id=>proxies[id](remote)),errors=[];
        if(route==='local-first'&&/^https?:$/.test(location.protocol))urls.unshift(`/api/lottery/history?g=${games[p]}&year=${year}&t=${Date.now()}`);
        for(const url of urls){try{return H.fromApi(await request(url),p,year);}catch(error){errors.push(error.name==='AbortError'?'超时':error.message);}}
        throw new Error('本机/所选代理均未取到完整历史（'+errors.join('；')+'）');
    }
    function report(){const key=pool()+':'+day();if(!reports.has(key))reports.set(key,H.analyze(records,pool(),day(),{includeSameDay:true}));return reports.get(key);}
    function stale(r){return r.ageDays===null||r.ageDays>(r.pool==='xianggang'?10:3);}
    function addDraft(pick,r){
        try{
            if(busy)throw new Error('正在核对最新开奖，请更新完成后再选择参考');
            if(syncMainHistory()||report()!==r){render();throw new Error('历史已更新，已重新计算下一期参考，请重新选择');}
            if(stale(r))throw new Error('历史数据过旧，请先更新或导入最新CSV，再使用今日参考');
            if(day()!==r.asOf)throw new Error('日期已变化，请重新更新参考');
            const cents=PersonalBets.parseMoney($('zodiacRecAmount').value);if(!cents)throw new Error('请先填写每组金额');
            const input=$('personalText'),selected=$('personalPool'),line=pick.animals.join('')+(pick.size===1?'一肖':pick.size+'连肖')+'各'+cents/100;
            if(input.value.trim()&&selected.value!==r.pool){if(!confirm('录入草稿属于另一个奖池，是否替换为'+BetStats.pools[r.pool]+'的参考？'))return;input.value='';}
            selected.value=r.pool;input.value+=(input.value.trim()?'\n':'')+line;
            input.closest('details').open=true;input.dispatchEvent(new Event('input',{bubbles:true}));input.scrollIntoView({block:'center'});
            status('已加入录入草稿，尚未保存。请核对金额并点击“确认登记新项目”；不会自动下注。');
        }catch(error){status(error.message,true);}
    }
    function render(){
        if(!loaded)return;
        const r=report(),size=Number($('zodiacRecPlay').value),play=r.plays.find(item=>item.size===size),holder=$('zodiacRecResults');holder.replaceChildren();
        $('zodiacRecMeta').textContent=BetStats.pools[r.pool]+' · '+r.count+'期 · '+(r.from||'—')+'至'+(r.latest||'—')+' · 最新已纳入：'+(r.latestIssue?'第'+r.latestIssue+'期':'—')+' · 参考最新完整开奖之后的下一期（含当天已完成开奖），全部7码参与。'+(mainCount?' 已合并同一网站主页面历史。':'')+(mainSkipped?' 首页有'+mainSkipped+'条日期或号码不完整，未纳入。':'');
        if(!r.enough){holder.append(el('p','本奖池不足60期完整历史，不生成排序；请更新历史或导入CSV。','personalEmpty'));return;}
        const warning=stale(r)?'历史截至'+r.latest+'，距参考日'+r.ageDays+'天：下面仅为历史演示，不是今日推荐，加入草稿已禁用。':'这是历史排序参考，不是下一期真实中奖率或盈利保证。连续未中不会让下一期“更该开”。';
        holder.append(el('p',warning,stale(r)?'error':'muted'));
        const scroll=el('div',undefined,'personalTableScroll'),table=el('table',undefined,'personalDataTable zodiacRecTable'),head=el('thead'),tr=el('tr'),body=el('tbody');
        for(const label of ['历史排序 / 生肖','近30期出现','近90期出现','长期出现','随机理论基准','返还倍数','操作']){const th=el('th',label);th.scope='col';tr.append(th);}head.append(tr);table.append(el('caption',BetStats.pools[r.pool]+' '+play.label+'历史参考，频率不是预测概率'),head,body);
        play.picks.forEach((pick,index)=>{
            const row=el('tr'),name=el('td');name.append(el('small','参考 '+(index+1)),el('strong',pick.animals.join('')+' · '+play.label));row.append(name);
            for(const sample of [pick.recent30,pick.recent90,pick.long]){const cell=el('td');cell.append(el('strong',sample.hits+'/'+sample.count),el('small',percent(sample.hits/sample.count)));row.append(cell);}
            const baseline=el('td',percent(pick.baseline));baseline.title='假设49个号码等概率、不放回抽取7个，按'+r.year+'年生肖号码数量精确计算，不使用历史热度。';row.append(baseline,el('td',pick.odds+'倍（含本）'));
            const action=el('td'),button=el('button','加入录入草稿');button.disabled=stale(r);button.addEventListener('click',()=>addDraft(pick,r));action.append(button);row.append(action);body.append(row);
        });scroll.append(table);holder.append(scroll);
        const t=play.backtest;
        holder.append(el('p',t.count?'逐期向前回测：最近'+t.count+'期，每期只用此前数据选本玩法排序第1组；命中'+t.hits+'期（'+percent(t.hitRate)+'），对应理论基准均值'+percent(t.baseline)+'。每期固定1元，按当前赔率、不含点水，回报率'+percent(t.roi)+'。这不是上面某一组的胜率，也不代表3组一起下注的结果。':'可回测期数不足，暂不展示回测胜率。','zodiacRecBacktest'));
    }
    async function refresh(force=false){
        if(busy)return;busy=true;$('zodiacRecRefresh').disabled=true;
        const p=pool();
        try{
            await seed();syncMainHistory();render();
            const last=checked[p];
            if(!force&&typeof last==='number'&&Date.now()-last>=0&&Date.now()-last<refreshInterval){status('已合并主页面历史并重新检查下一期参考；接口每5分钟核对一次，刚开奖可点“更新本奖池历史”立即核对。');return;}
            const years=records.filter(r=>r.pool===p).map(r=>r.year),current=Number(day().slice(0,4)),from=Math.min(current,years.length?Math.max(...years):2023);
            let next=records,skipped=0;
            for(let year=from;year<=current;year++){status('正在更新'+BetStats.pools[p]+year+'年历史，本机失败会按首页线路切换代理…');const batch=await remoteHistory(p,year);next=H.merge(next,batch.records);skipped+=batch.skipped;}
            // 请求期间首页仍可能新增一期，保留这部分记录，不被较早的请求快照覆盖。
            next=H.merge(records,next);
            const nextChecked={...checked,[p]:Date.now()};
            localStorage.setItem(H.cacheKey,JSON.stringify({version:1,records:next,checked:nextChecked}));
            records=next;checked=nextChecked;reports.clear();syncMainHistory();render();
            status('已核对'+BetStats.pools[p]+'最新历史并重新计算下一期参考。'+(skipped?'已跳过'+skipped+'条占位或不完整记录。':'')+'包含当天已完成开奖，不会写入个人账本。');
        }catch(error){if(loaded)render();status('更新未完成：'+error.message+'。已保留原历史，可改用CSV导入。',true);}
        finally{
            busy=false;$('zodiacRecRefresh').disabled=false;
            if(reloadPending){reloadPending=false;loaded=false;seedPromise=null;reports.clear();if(!$('personalPanel').hidden)refresh();}
            else if(pool()!==p){if(loaded)render();refresh();}
        }
    }
    $('zodiacRecRefresh').addEventListener('click',()=>refresh(true));
    $('zodiacRecPool').addEventListener('change',()=>{if(loaded)render();refresh();});
    $('zodiacRecPlay').addEventListener('change',()=>{try{render();}catch(error){status(error.message,true);}});
    $('zodiacRecImport').addEventListener('change',async event=>{
        const file=event.target.files?.[0];if(!file)return;
        if(busy){event.target.value='';status('历史更新中，请结束后再导入',true);return;}
        busy=true;$('zodiacRecRefresh').disabled=true;
        try{
            if(file.size>10*1024*1024)throw new Error('CSV请控制在10MB以内');
            const incoming=H.parseCsv(await file.text());
            try{await seed();}catch{loaded=true;records=[];}
            const merged=H.merge(records,incoming);
            const serialized=JSON.stringify({version:1,records:merged,checked});localStorage.setItem(H.cacheKey,serialized);
            records=merged;reports.clear();render();status('已导入'+incoming.length+'期历史，按奖池、年份、期号去重；没有导入个人下注记录。');
        }catch(error){status('未导入，原历史保留：'+error.message,true);}
        finally{event.target.value='';busy=false;$('zodiacRecRefresh').disabled=false;}
    });
    $('showPersonal').addEventListener('click',()=>refresh());
    window.addEventListener('focus',()=>{if(!$('personalPanel').hidden)refresh();});
    window.addEventListener('storage',event=>{
        if(event.key===H.cacheKey||event.key===null){
            if(busy){reloadPending=true;return;}
            loaded=false;seedPromise=null;reports.clear();if(!$('personalPanel').hidden)refresh();
        }
        else if(event.key==='Histroymodule'&&loaded){syncMainHistory();if(!$('personalPanel').hidden){render();status('主页面历史已更新，已纳入最新完整开奖并重新计算下一期参考。');}}
    });
    // 页面保持打开时也会检查；同日开奖后不再被“今日已更新”缓存挡住。
    setInterval(()=>{if(!$('personalPanel').hidden&&!busy)refresh();},60000);
})();
