(function (root) {
    'use strict';
    const Slip = typeof module === 'object' && module.exports ? require('./bet-slip.js') : root.BetSlip;
    const Stats = typeof module === 'object' && module.exports ? require('./bet-stats.js') : root.BetStats;
    const storageKey = 'numToNum-personal-bets-v1';
    const empty = () => ({version:1, sequence:0, rounds:[], audit:[]});
    const clone = state => {
        if (!state || state.version !== 1 || !Number.isSafeInteger(state.sequence) || state.sequence < 0 || !Array.isArray(state.rounds) || !Array.isArray(state.audit)) throw new Error('个人账本格式不正确，未覆盖原数据');
        return JSON.parse(JSON.stringify(state));
    };
    function safe(value) {
        if (!Number.isSafeInteger(value) || value < 0) throw new Error('金额超出安全计算范围');
        return value;
    }
    const sum = values => values.reduce((a,b) => safe(a+b),0);
    const active = round => round.entries.filter(entry => !entry.cancelledAt);
    const issueNumber = value => {
        if (!/^\d{1,10}$/.test(String(value).trim()) || Number(value) < 1) throw new Error('请填写实际下注期号（纯数字），不要填下一期预告日期');
        return String(Number(value));
    };
    function context(input) {
        if (!Stats.pools[input.pool]) throw new Error('请选择奖池');
        if (!Stats.validDate(input.date) || input.date > Stats.today()) throw new Error('请选择今日或过去的实际下注日期');
        return {pool:input.pool, date:input.date, issue:input.issue == null || input.issue === '' ? null : issueNumber(input.issue)};
    }
    const key = c => c.issue ? `${c.date.slice(0,4)}:${c.pool}:${c.issue}` : `day:${c.date}:${c.pool}`;
    const isZodiac = entry => ['singleZodiac','zodiacLink'].includes(entry.type);
    const numbersKey = entry => isZodiac(entry) ? entry.type+':'+entry.groups.map(g=>g.slice().sort().join('')).sort().join('|') : entry.numbers.join(',');
    const entryCount = entry => isZodiac(entry) ? entry.groups.length : entry.numbers.length;
    const entryRate = (state,entry) => isZodiac(entry) ? entry.rebateBps : 400;
    function parsedRows(text, input) {
        const c = context(input);
        const result = Slip.parse(`${Stats.pools[c.pool]}\n${text}`,{zodiacYear:Number(c.date.slice(0,4))});
        if (!result.valid) throw new Error(result.errors.join('\n') || '请填写下注文字');
        if (result.rows.some(row => !['special','singleZodiac','zodiacLink'].includes(row.type))) throw new Error('自己下注只支持普通特码、平特一肖和2至5连肖，其他组合玩法请到收单统计');
        if (result.rows.some(row => row.type==='zodiacLink' && row.groups.some(group=>group.length<2||group.length>5))) throw new Error('自己下注连肖仅支持已设置赔率的2至5连肖');
        if (result.rows.some(row => row.pool !== c.pool)) throw new Error('每次只登记所选奖池，请将其他奖池分开录入');
        const rows = result.rows.map(row => {
            const common={label:row.label,numbers:row.numbers.slice().sort((a,b)=>a-b),unitCents:row.unitCents,
                stakeCents:safe(row.subtotalCents),source:text,zodiacYear:Number(c.date.slice(0,4))};
            if(row.type==='special')return common; // 兼容原有纯特码账本结构。
            const rules=row.groups.map(group=>Stats.payoutRule(row.type,group,c.pool,null,common.zodiacYear));
            return {...common,type:row.type,groups:row.groups.map(group=>group.slice()),rules,
                rebateBps:rules[0].rebatePercent*100,historical:true};
        });
        if (new Set(rows.map(numbersKey)).size !== rows.length) throw new Error('本次有完全相同的选号项目，请合并或分别核对');
        sum(rows.map(row=>row.stakeCents));
        return rows;
    }
    function roundFor(state,c,allowSettled=false) {
        const dated = state.rounds.filter(r=>r.date===c.date && r.pool===c.pool);
        if (!c.issue && dated.length>1) throw new Error('该日有多份旧期号记录，请先核对旧记录；为避免混账，本日不能新增');
        let round = !c.issue && dated.length===1 ? dated[0] : state.rounds.find(r=>r.id===key(c));
        if (round && round.date !== c.date) throw new Error('该奖池、年份和期号已有其他日期记录，请核对期号及日期');
        if (round?.result&&!allowSettled) throw new Error('这一期已结算，不能再录入；如需修正请先撤销该期结算');
        if (!round) { round={...c,id:key(c),entries:[],result:null}; state.rounds.push(round); }
        return round;
    }
    function allEntries(state) {
        return state.rounds.flatMap(round=>active(round).map(entry=>({round,entry})));
    }
    function profit(round,entry) {
        if (!round.result) return null;
        if(isZodiac(entry)){
            if(!Array.isArray(round.result.numbers)||round.result.numbers.length!==7)throw new Error('一肖和连肖需要完整7个开奖号码，不能只用特码结算');
            const present=new Set(round.result.numbers.map(n=>Stats.zodiac(n,entry.zodiacYear)));
            const payoutCents=sum(entry.groups.map((group,i)=>{
                if(!group.every(animal=>present.has(animal)))return 0;
                const odds=entry.rules?.[i]?.odds;
                if(!Number.isFinite(odds)||odds<=0)throw new Error('生肖玩法赔率快照缺失，请核对账本');
                return safe(Number((BigInt(entry.unitCents)*BigInt(Math.round(odds*100))+50n)/100n));
            }));
            return {payoutCents,profitCents:payoutCents-entry.stakeCents};
        }
        const payoutCents = entry.numbers.includes(round.result.special) ? safe(entry.unitCents*47) : 0;
        return {payoutCents,profitCents:payoutCents-entry.stakeCents};
    }
    function nextPlan(round,entry,state=null,index=null) {
        const result=profit(round,entry);
        if(isZodiac(entry))return {status:result?'recorded':'pending',cumulativeProfitCents:result?.profitCents??0,lastProfitCents:result?.profitCents??null,settledCount:result?1:0,lossCents:result?Math.max(0,-result.profitCents):0};
        let item={round,entry},payoutCents=0,settledStakeCents=0,settledCount=0;
        const seen=new Set(),chainId=entry.chainId||entry.id;
        if(state)index??=new Map(allEntries(state).map(item=>[item.entry.id,item]));
        while(item){
            const current=item.entry;
            if(seen.has(current.id))throw new Error('项目续记关系循环，请核对账本');
            seen.add(current.id);
            if(item.round.pool!==round.pool||(current.chainId||current.id)!==chainId)throw new Error('项目续记关系不一致，请核对账本');
            const actual=profit(item.round,current);
            if(actual){payoutCents=safe(payoutCents+actual.payoutCents);settledStakeCents=safe(settledStakeCents+current.stakeCents);settledCount++;}
            if(!current.parentId)break;
            if(!state)throw new Error('计算累计追亏需要完整账本');
            const parent=index.get(current.parentId);
            if(!parent||parent.round.date>=item.round.date||!parent.round.result)throw new Error('项目上期记录缺失或未结算，请核对账本');
            item=parent;
        }
        const cumulativeProfitCents=payoutCents-settledStakeCents,lossCents=Math.max(0,-cumulativeProfitCents);
        const progress={cumulativeProfitCents,lastProfitCents:result?.profitCents??null,settledCount,lossCents};
        if(!result)return {status:'pending',...progress};
        if(cumulativeProfitCents>0)return {status:'stopped',...progress,unitCents:0,stakeCents:0};
        const count=entry.numbers.length;
        if(count>=47)return {status:'blocked',...progress};
        // 取满足“命中后累计盈利>0”的最小整元单价，累计追亏不计返水。
        const divisor=BigInt((47-count)*100),yuan=BigInt(lossCents)/divisor+1n;
        const unitCents=safe(Number(yuan*100n)),stakeCents=safe(unitCents*count);
        const hitProfitCents=safe(unitCents*(47-count));
        return {status:'continue',...progress,unitCents,stakeCents,hitProfitCents,
            hitCumulativeProfitCents:signed(cumulativeProfitCents+hitProfitCents),
            missCumulativeProfitCents:signed(cumulativeProfitCents-stakeCents)};
    }
    function tips(state) {
        const entries = allEntries(state).filter(({entry})=>!entry.historical&&!isZodiac(entry));
        const followed = new Set(entries.map(({entry})=>entry.parentId).filter(Boolean));
        const index=new Map(entries.map(item=>[item.entry.id,item]));
        return entries.filter(({entry})=>!followed.has(entry.id)).map(({round,entry})=>({round,entry,plan:nextPlan(round,entry,state,index)}));
    }
    function trackingCandidates(state) {
        const groups=new Map();
        for(const item of allEntries(state)){
            if(isZodiac(item.entry))continue;
            const key=item.round.pool+':'+numbersKey(item.entry);
            if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);
        }
        return [...groups.values()].filter(items=>items.some(i=>i.entry.historical)).map(items=>{
            items.sort((a,b)=>a.round.date.localeCompare(b.round.date));
            const selected=items.find(i=>i.entry.historical),settled=items.filter(i=>i.round.result);
            const payout=sum(settled.map(i=>profit(i.round,i.entry).payoutCents));
            return {id:selected.entry.id,ids:items.map(i=>i.entry.id),pool:selected.round.pool,label:selected.entry.label,
                fromDate:items[0].round.date,toDate:items.at(-1).round.date,count:items.length,
                untrackedCount:items.filter(i=>i.entry.historical).length,pendingCount:items.length-settled.length,
                profitCents:payout-sum(settled.map(i=>i.entry.stakeCents))};
        });
    }
    function trackExisting(state,id,now=new Date().toISOString()) {
        const next=clone(state),entries=allEntries(next),selected=entries.find(i=>i.entry.id===id&&i.entry.historical);
        if(!selected||isZodiac(selected.entry))throw new Error('该记录不存在、已删除或不支持纳入特码追踪，请刷新核对');
        const items=entries.filter(i=>i.round.pool===selected.round.pool&&numbersKey(i.entry)===numbersKey(selected.entry));
        items.sort((a,b)=>a.round.date.localeCompare(b.round.date));
        for(let i=0;i<items.length;i++){
            if(i&&items[i-1].round.date===items[i].round.date)throw new Error('同日存在多份相同选号，请先核对，无法自动关联');
            if(i<items.length-1&&!items[i].round.result)throw new Error('较早日期还有未结算记录，请先确认特码并结算后再纳入追亏');
        }
        const before=items.map(({entry})=>({id:entry.id,chainId:entry.chainId,parentId:entry.parentId,historical:entry.historical}));
        let previous=null,rootId=null,balance=0;
        for(const item of items){
            if(!previous||balance>0){rootId=item.entry.id;previous=null;balance=0;}
            item.entry.chainId=rootId;item.entry.parentId=previous?.entry.id||null;item.entry.historical=false;
            const actual=profit(item.round,item.entry);if(actual)balance=signed(balance+actual.profitCents);
            previous=item;
        }
        const after=items.map(({entry})=>({id:entry.id,chainId:entry.chainId,parentId:entry.parentId,historical:entry.historical}));
        next.audit.push({action:'track-existing',id,pool:selected.round.pool,before,after,at:now});
        totals(next);tips(next);return next;
    }
    function append(state,text,input,now=new Date().toISOString()) {
        return appendRows(state,parsedRows(text,input),context(input),now);
    }
    function actualResult(value,needsFull=false){
        if(Array.isArray(value)){
            const numbers=value.slice();
            if(numbers.length!==7||numbers.some(n=>!Number.isInteger(n)||n<1||n>49)||new Set(numbers).size!==7)throw new Error('请按6个平码＋1个特码填写7个不同的01至49号码');
            return {special:numbers[6],numbers};
        }
        if(!Number.isInteger(value)||value<1||value>49)throw new Error('特码必须是01至49之间的整数');
        if(needsFull)throw new Error('一肖和连肖必须填写全部7个开奖号码，不能只填特码');
        return {special:value};
    }
    function parseDrawText(text,needsFull=false){
        const tokens=String(text).normalize('NFKC').trim().split(/[-.,，、/+\s]+/).filter(Boolean);
        if(tokens.some(token=>!/^\d{1,2}$/.test(token)))throw new Error('开奖号码只填数字，以空格、逗号或短横线分隔，最后一个是特码');
        const value=tokens.length===1?Number(tokens[0]):tokens.map(Number);
        actualResult(value,needsFull);return value;
    }
    function appendHistorical(state,text,input,special,now=new Date().toISOString()) {
        const c=context(input),rows=parsedRows(text,input),next=clone(state);
        const round=roundFor(next,c,true);
        const actual=actualResult(special,rows.some(isZodiac)||active(round).some(isZodiac));
        if(round.result&&(round.result.special!==actual.special||(actual.numbers&&JSON.stringify(round.result.numbers)!==JSON.stringify(actual.numbers))))throw new Error('该日奖池已保存其他特码或完整结果，请先核对或撤销原结算，不能覆盖');
        if(rows.some(row=>active(round).some(entry=>numbersKey(entry)===numbersKey(row))))throw new Error('该日已有相同选号项目，请核对，避免重复补录');
        const parents=new Map();
        if(input.track){
            const live=tips(next).filter(item=>item.round.pool===c.pool&&['pending','continue','blocked'].includes(item.plan.status));
            for(const row of rows){
                if(isZodiac(row))continue;
                const matches=live.filter(item=>numbersKey(item.entry)===numbersKey(row));
                if(!matches.length)continue;
                if(matches.length!==1||matches[0].round.date>=c.date||!matches[0].round.result||matches[0].plan.status!=='continue')throw new Error('相同选号已有正在跟进的更晚、未结算或无法续算项目，请按日期顺序补录或取消追踪选项');
                parents.set(numbersKey(row),matches[0].entry);
            }
        }
        const ids=[];
        for(const row of rows){
            const id=String(++next.sequence);ids.push(id);
            const parent=parents.get(numbersKey(row));
            round.entries.push({...row,id,chainId:parent?.chainId||id,parentId:parent?.id||null,createdAt:now,rebateBps:entryRate(next,row),historical:isZodiac(row)||!input.track});
        }
        if(!round.result){
            round.result={...actual,source:'往期手动补录',settledAt:now,odds:47,rebate:0};
            next.audit.push({action:'settle',roundId:round.id,result:{...round.result},at:now});
        }
        next.audit.push({action:'history',roundId:round.id,entryIds:ids,special,track:!!input.track,at:now});
        totals(next);return next;
    }
    function appendRows(state,rows,c,now) {
        const next=clone(state);
        const live=tips(next).filter(item=>item.round.pool===c.pool && ['pending','continue','blocked'].includes(item.plan.status));
        const duplicate=rows.find(row=>live.some(item=>numbersKey(item.entry)===numbersKey(row)));
        if (duplicate) throw new Error(`${duplicate.label}已有未结束记录，请在下一期金额区续记，避免断开追踪`);
        const round=roundFor(next,c);
        for (const row of rows) {
            const id=String(++next.sequence);
            if(active(round).some(entry=>numbersKey(entry)===numbersKey(row)))throw new Error('该日已有相同项目，请核对，避免重复登记');
            round.entries.push({...row,id,chainId:id,parentId:null,createdAt:now,rebateBps:entryRate(next,row)});
        }
        totals(next); // 保存前检查含历史补录和累计修正在内的金额安全范围。
        return next;
    }
    function continueEntry(state,id,input,now=new Date().toISOString()) {
        const c=context(input), next=clone(state);
        const previous=tips(next).find(item=>item.entry.id===id);
        if (!previous || previous.plan.status!=='continue') throw new Error('该项已续记、已停止或尚未结算，请刷新核对');
        if (c.pool!==previous.round.pool || c.date<=previous.round.date ||
            (c.issue && previous.round.issue && c.date.slice(0,4)===previous.round.date.slice(0,4) && Number(c.issue)<=Number(previous.round.issue))) throw new Error('续记必须是同一奖池、之后日期及之后期号');
        // 延续的是已保存号码，不静默按新年份重排生肖。
        const round=roundFor(next,c), entry=previous.entry;
        round.entries.push({...entry,id:String(++next.sequence),parentId:entry.id,createdAt:now,
            unitCents:previous.plan.unitCents,stakeCents:previous.plan.stakeCents,rebateBps:400});
        totals(next);
        return next;
    }
    function settle(state,roundId,special,source='手动核对',now=new Date().toISOString()) {
        const next=clone(state), round=next.rounds.find(r=>r.id===roundId);
        if (!round || !active(round).length || round.result) throw new Error('该期不存在、已结算或没有有效记录，请刷新核对');
        const actual=actualResult(special,active(round).some(isZodiac));
        round.result={...actual,source,settledAt:now,odds:47,rebate:0};
        totals(next);
        next.audit.push({action:'settle',roundId,result:{...round.result},at:now});
        return next;
    }
    function undoSettlement(state,roundId,now=new Date().toISOString()) {
        const next=clone(state), round=next.rounds.find(r=>r.id===roundId);
        if (!round?.result) throw new Error('该期尚未结算');
        const ids=new Set(active(round).map(e=>e.id));
        if (allEntries(next).some(({entry})=>ids.has(entry.parentId))) throw new Error('该期已有续记，请先从最后一期撤销结算并删除续记，再修正本期');
        next.audit.push({action:'undo-settle',roundId,result:round.result,at:now}); round.result=null;
        totals(next);
        return next;
    }
    function cancel(state,id,now=new Date().toISOString()) {
        const next=clone(state), item=allEntries(next).find(({entry})=>entry.id===id);
        if (!item || item.round.result) throw new Error('仅可删除未结算条目；已结算请先撤销结算');
        if (allEntries(next).some(({entry})=>entry.parentId===id)) throw new Error('该条目已有续记，不能删除');
        item.entry.cancelledAt=now; next.audit.push({action:'cancel',id,at:now});
        totals(next);
        return next;
    }
    function summarize(state,date=null) {
        const entries=allEntries(state).filter(({round})=>!date || round.date===date);
        const settled=entries.filter(({round})=>round.result);
        const stakeCents=sum(entries.map(({entry})=>entry.stakeCents));
        const settledStakeCents=sum(settled.map(({entry})=>entry.stakeCents));
        const payoutCents=sum(settled.map(({round,entry})=>profit(round,entry).payoutCents));
        const rebateCents=sum(entries.map(({entry})=>rebate(entry.stakeCents,entry.rebateBps??0)));
        const settledRebateCents=sum(settled.map(({entry})=>rebate(entry.stakeCents,entry.rebateBps??0)));
        return {stakeCents,settledStakeCents,payoutCents,profitCents:payoutCents-settledStakeCents,
            rebateCents,settledRebateCents,netProfitCents:signed(payoutCents-settledStakeCents+settledRebateCents),
            pendingCents:stakeCents-settledStakeCents,numberCount:sum(entries.map(({entry})=>entryCount(entry))),entryCount:entries.length};
    }
    function signed(value) {if(!Number.isSafeInteger(value))throw new Error('金额超出安全计算范围');return value;}
    function parseMoney(value,allowNegative=false) {
        const text=String(value??'').trim()||'0';
        if(!(allowNegative?/^-?\d+(?:\.\d{1,2})?$/:/^\d+(?:\.\d{1,2})?$/).test(text))throw new Error('金额请填数字，最多两位小数；亏损可在盈亏栏填负数');
        const negative=text.startsWith('-'),parts=text.replace('-','').split('.');
        const cents=safe(Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0')));
        return negative?-cents:cents;
    }
    const rate = state => state.rebateBps??0;
    function rebate(stakeCents,bps) {
        safe(stakeCents);if(!Number.isInteger(bps)||bps<0||bps>10000)throw new Error('点水比例须在0%至100%之间');
        return safe(Number((BigInt(stakeCents)*BigInt(bps)+5000n)/10000n));
    }
    function saveRate(state,percent,now=new Date().toISOString()) {
        if(String(percent??'').trim()===''){
            const next=clone(state);next.audit.push({action:'rate',before:rate(next),after:null,at:now});delete next.rebateBps;return next;
        }
        const bps=parseMoney(percent);rebate(0,bps);
        const next=clone(state);next.audit.push({action:'rate',before:rate(next),after:bps,at:now});next.rebateBps=bps;return next;
    }
    const quickCategories=['大','小','单','双','家禽','野兽','红波','绿波','蓝波','合大','合小','合单','合双'];
    const breakdownGroups=[
        {key:'size',label:'大小',selections:['大','小']},
        {key:'parity',label:'单双',selections:['单','双']},
        {key:'sumSize',label:'合数大小',selections:['合大','合小']},
        {key:'sumParity',label:'合数单双',selections:['合单','合双']},
        {key:'animal',label:'家禽野兽',selections:['家禽','野兽']},
        {key:'wave',label:'红绿蓝波',selections:['红波','绿波','蓝波']},
        {key:'other',label:'其他特码',selections:[]},
        {key:'singleZodiac',label:'平特一肖',selections:[]},
        {key:'zodiacLink',label:'连肖',selections:[]}
    ];
    function breakdown(state,date=null) {
        const items=allEntries(state).filter(({round})=>!date||round.date===date).map(item=>{
            const selection=item.entry.selection||String(item.entry.label).trim().replace(/^合数/,'合');
            const group=isZodiac(item.entry)?breakdownGroups.find(g=>g.key===item.entry.type):breakdownGroups.find(g=>g.selections.includes(selection))||breakdownGroups.find(g=>g.key==='other');
            return {...item,group:group.key,label:group.key==='other'?item.entry.label:selection};
        });
        const aggregate=rows=>{
            const settled=rows.filter(({round})=>round.result);
            const stakeCents=sum(rows.map(({entry})=>entry.stakeCents));
            const settledStakeCents=sum(settled.map(({entry})=>entry.stakeCents));
            const payoutCents=sum(settled.map(({round,entry})=>profit(round,entry).payoutCents));
            return {stakeCents,settledStakeCents,payoutCents,profitCents:payoutCents-settledStakeCents,
                pendingCents:stakeCents-settledStakeCents,entryCount:rows.length,settledCount:settled.length};
        };
        const row=(pool,label,entries)=>({pool,label,total:aggregate(entries),groups:breakdownGroups.map(group=>{
            const rows=entries.filter(i=>i.group===group.key);
            return {...group,...aggregate(rows),parts:[...new Set(rows.map(i=>i.label))].map(label=>({label,...aggregate(rows.filter(i=>i.label===label))}))};
        })});
        return {date,rows:[...Object.entries(Stats.pools).map(([pool,label])=>row(pool,label,items.filter(i=>i.round.pool===pool))),row(null,'总计',items)]};
    }
    function categoryNumbers(name,year) {
        const all=Array.from({length:49},(_,i)=>i+1),colors={'红波':'red','绿波':'green','蓝波':'blue'};
        if(colors[name])return all.filter(n=>Stats.wave(n)===colors[name]);
        if(name==='家禽'||name==='野兽')return all.filter(n=>['牛','马','羊','鸡','狗','猪'].includes(Stats.zodiac(n,year))===(name==='家禽'));
        if(!quickCategories.includes(name))throw new Error('不支持的快捷分类');
        return Slip.expand(name);
    }
    function quickRows(values,input) {
        const c=context(input),year=Number(c.date.slice(0,4)),rows=[];
        for(const name of quickCategories) {
            const unitCents=parseMoney(values[name]??'');if(!unitCents)continue;
            const numbers=categoryNumbers(name,year);
            rows.push({label:name,selection:name,numbers,unitCents,stakeCents:safe(numbers.length*unitCents),zodiacYear:year,source:`${name}各${unitCents/100}`});
        }
        return rows;
    }
    function appendQuick(state,valuesByPool,date,now=new Date().toISOString()) {
        let next=clone(state),count=0;
        for(const pool of Object.keys(Stats.pools)) {
            const c=context({pool,date}),rows=quickRows(valuesByPool[pool]||{},c);
            if(rows.length){next=appendRows(next,rows,c,now);count+=rows.length;}
        }
        if(!count)throw new Error('请至少填写一项大于0的每号金额');
        return next;
    }
    function saveOpening(state,values,now=new Date().toISOString()) {
        const next=clone(state),opening={};
        for(const pool of Object.keys(Stats.pools)) {
            const input=values[pool]||{};
            const stakeCents=parseMoney(input.stake),profitCents=parseMoney(input.profit,true),rebateCents=parseMoney(input.rebate);
            if(profitCents < -stakeCents)throw new Error(`${Stats.pools[pool]}：历史亏损不能超过历史投入，请核对是否填反`);
            opening[pool]={stakeCents,profitCents,rebateCents};
        }
        next.audit.push({action:'opening',before:next.opening||{},after:opening,at:now});next.opening=opening;
        totals(next);return next;
    }
    function cumulative(state) {
        const r=summarize(state),opening=Object.values(state.opening||{});
        const openingStake=sum(opening.map(o=>o.stakeCents)),openingRebate=sum(opening.map(o=>o.rebateCents));
        const openingProfit=opening.reduce((s,o)=>signed(s+o.profitCents),0);
        return {...r,stakeCents:safe(r.stakeCents+openingStake),profitCents:signed(r.profitCents+openingProfit),
            rebateCents:safe(r.rebateCents+openingRebate),settledRebateCents:safe(r.settledRebateCents+openingRebate),
            netProfitCents:signed(r.netProfitCents+openingProfit+openingRebate),openingStake,openingProfit,openingRebate};
    }
    function totals(state) {
        const base=cumulative(state),adjustment=state.totalAdjustment||{};
        const stakeCents=safe(base.stakeCents+signed(adjustment.stakeCents??0));
        const rebateCents=totalWater(state,stakeCents);
        const profitCents=signed(base.profitCents+signed(adjustment.profitCents??0));
        return {...base,stakeCents,profitCents,rebateCents,netProfitCents:signed(profitCents+rebateCents)};
    }
    function totalWater(state,stakeCents){
        const zodiac=allEntries(state).map(i=>i.entry).filter(isZodiac),zodiacStake=sum(zodiac.map(e=>e.stakeCents));
        if(stakeCents<zodiacStake)throw new Error('累计总下不能小于已录入的一肖和连肖金额');
        return safe(rebate(stakeCents-zodiacStake,400)+sum(zodiac.map(e=>rebate(e.stakeCents,e.rebateBps))));
    }
    function saveTotals(state,values,now=new Date().toISOString()) {
        const next=clone(state),base=cumulative(next);
        const stakeCents=parseMoney(values.stake);
        const adjustment={...next.totalAdjustment,stakeCents:signed(stakeCents-base.stakeCents)};
        if(values.profit!==undefined){
            const netProfitCents=parseMoney(values.profit,true);
            adjustment.profitCents=signed(netProfitCents-totalWater(next,stakeCents)-base.profitCents);
        }
        next.audit.push({action:'totals',before:next.totalAdjustment||{},after:adjustment,at:now});
        next.totalAdjustment=adjustment;totals(next);return next;
    }
    function exportAmount(value) {
        const cents=BigInt(safe(value)),fraction=String(cents%100n).padStart(2,'0').replace(/0+$/,'');
        return String(cents/100n)+(fraction?'.'+fraction:'');
    }
    function exportLine(entry,unitCents,year=null) {
        if(isZodiac(entry))return entry.groups.map(group=>group.join('')+(entry.type==='singleZodiac'?'一肖':group.length+'连肖')+'各'+exportAmount(unitCents)).join('\n');
        const selection=entry.selection||String(entry.label).trim().replace(/^合数/,'合');
        let label=entry.numbers.map(n=>String(n).padStart(2,'0')).join('-')+'特码';
        if(quickCategories.includes(selection)&& (year!==null||!['家禽','野兽'].includes(selection))){
            const expected=categoryNumbers(selection,year??entry.zodiacYear);
            const saved=entry.numbers.slice().sort((a,b)=>a-b);
            if(expected.length===saved.length&&expected.every((n,i)=>n===saved[i]))label=selection.replace(/^合/,'合数');
        }
        return label+'各'+exportAmount(unitCents);
    }
    function exportDay(state,date=Stats.today()) {
        if(!Stats.validDate(date))throw new Error('请选择有效日期');
        const entries=allEntries(state).filter(({round})=>round.date===date),lines=[];
        const totalCents=sum(entries.map(({entry})=>entry.stakeCents));
        for(const [pool,name]of Object.entries(Stats.pools)){
            const rows=entries.filter(({round})=>round.pool===pool);if(!rows.length)continue;
            if(lines.length)lines.push('');
            lines.push(name,...rows.map(({entry})=>exportLine(entry,entry.unitCents,Number(date.slice(0,4)))));
        }
        if(entries.length)lines.push('','总：'+exportAmount(totalCents)+'元');
        return {date,text:lines.join('\n'),totalCents,count:entries.length};
    }
    function exportDayReduced(state,date=Stats.today()) {
        if(!Stats.validDate(date))throw new Error('请选择有效日期');
        const entries=allEntries(state).filter(({round,entry})=>round.date===date&&!isZodiac(entry)),lines=[],deductions=[];
        let totalCents=0,count=0;
        for(const [pool,name]of Object.entries(Stats.pools)){
            const rows=entries.filter(({round})=>round.pool===pool);if(!rows.length)continue;
            const amounts=Array(49).fill(0);
            for(const {entry}of rows)for(const n of entry.numbers)amounts[n-1]=safe(amounts[n-1]+entry.unitCents);
            const minimum=Math.min(...amounts);
            if(lines.length)lines.push('');lines.push(name);
            if(minimum>0){
                const groups=new Map();
                amounts.forEach((value,index)=>{const remaining=value-minimum;if(remaining>0){if(!groups.has(remaining))groups.set(remaining,[]);groups.get(remaining).push(index+1);}});
                for(const [unitCents,numbers]of groups){lines.push(exportLine({numbers,label:'号码'},unitCents));totalCents=safe(totalCents+safe(unitCents*numbers.length));count++;}
                deductions.push({pool,perNumberCents:minimum,savedCents:safe(minimum*49)});
            }else{
                lines.push(...rows.map(({entry})=>exportLine(entry,entry.unitCents,Number(date.slice(0,4)))));
                totalCents=safe(totalCents+sum(rows.map(({entry})=>entry.stakeCents)));count+=rows.length;
            }
        }
        if(entries.length)lines.push('','总：'+exportAmount(totalCents)+'元');
        return {date,text:lines.join('\n'),totalCents,count,sourceCount:entries.length,originalTotalCents:sum(entries.map(({entry})=>entry.stakeCents)),deductions,savedCents:sum(deductions.map(r=>r.savedCents))};
    }
    function exportNext(state) {
        const latest=tips(state),items=latest.filter(i=>i.plan.status==='continue');
        const totalCents=sum(items.map(i=>i.plan.stakeCents));
        const rebateCents=sum(items.map(i=>rebate(i.plan.stakeCents,rate(state))));
        const lines=[];
        for(const [pool,name]of Object.entries(Stats.pools)) {
            const rows=items.filter(i=>i.round.pool===pool);if(!rows.length)continue;
            if(lines.length)lines.push('');
            lines.push(name,...rows.map(i=>exportLine(i.entry,i.plan.unitCents)));
        }
        if(items.length)lines.push('','总：'+exportAmount(totalCents)+'元');
        return {text:lines.join('\n'),totalCents,rebateCents,count:items.length,pendingCount:latest.filter(i=>i.plan.status==='pending').length,blockedCount:latest.filter(i=>i.plan.status==='blocked').length};
    }
    function nextDraftReport(state,date=Stats.today(),options={}){
        if(!Stats.validDate(date))throw new Error('请选择有效日期');
        const scoped=specialOnly(state);scoped.rounds=scoped.rounds.filter(round=>round.date<=date);
        const newest=new Map();for(const item of tips(scoped)){const key=item.round.pool+':'+numbersKey(item.entry),previous=newest.get(key);if(!previous||item.round.date>previous.round.date||(item.round.date===previous.round.date&&Number(item.entry.id)>Number(previous.entry.id)))newest.set(key,item);}
        const latest=[...newest.values()],draft=state.nextDrafts?.[date]||{},removed=new Set(draft.removed||[]),hidden=new Set(draft.hidden||[]),shown=new Set(draft.shown||[]);
        const items=latest.filter(i=>!draft.restoredPlanId&&['continue','stopped'].includes(i.plan.status)).map(i=>({id:'auto:'+i.entry.id,pool:i.round.pool,entry:i.entry,unitCents:i.plan.status==='stopped'?2000:i.plan.unitCents,recovered:i.plan.status==='stopped',automatic:true})).filter(i=>!removed.has(i.id));
        for(const item of draft.added||[]){const duplicate=items.findIndex(i=>i.automatic&&i.pool===item.pool&&numbersKey(i.entry)===numbersKey(item.entry));if(duplicate>=0)items.splice(duplicate,1);items.push({...item,automatic:false,unitCents:item.entry.unitCents});}
        const poolOrder=Object.keys(Stats.pools),order=new Map((draft.order||[]).map((id,index)=>[id,index]));items.sort((a,b)=>poolOrder.indexOf(a.pool)-poolOrder.indexOf(b.pool)||((order.get(a.id)??Number.MAX_SAFE_INTEGER)-(order.get(b.id)??Number.MAX_SAFE_INTEGER)));
        for(const item of items){item.unitCents=draft.units?.[item.id]??item.unitCents;if(!Number.isSafeInteger(item.unitCents)||item.unitCents<=0)throw new Error('清单每号金额须大于0');item.stakeCents=safe(item.unitCents*item.entry.numbers.length);item.hidden=hidden.has(item.id)||(item.recovered&&!shown.has(item.id));}
        const exported=options.includeHidden===true?items:items.filter(item=>!item.hidden);
        const totalCents=sum(exported.map(i=>i.stakeCents)),rebateCents=sum(exported.map(i=>rebate(i.stakeCents,400))),lines=[];
        for(const [pool,name]of Object.entries(Stats.pools)){const group=exported.filter(i=>i.pool===pool);if(!group.length)continue;if(lines.length)lines.push('');lines.push(name,...group.map(i=>exportLine(i.entry,i.unitCents,Number(date.slice(0,4)))));}
        if(exported.length)lines.push('','总：'+exportAmount(totalCents)+'元');
        return {date,items:exported,allItems:items,hiddenCount:items.filter(i=>i.hidden).length,visibleCount:items.filter(i=>!i.hidden).length,text:lines.join('\n'),totalCents,rebateCents,count:exported.length,pendingCount:latest.filter(i=>i.plan.status==='pending').length,blockedCount:latest.filter(i=>i.plan.status==='blocked').length};
    }
    function editableNextDraft(next,date){next.nextDrafts??={};return next.nextDrafts[date]??=( {sequence:0,added:[],removed:[],units:{}} );}
    function addNextDraft(state,text,input,now=new Date().toISOString()){
        const c=context(input),rows=parsedRows(text,input);if(rows.some(isZodiac))throw new Error('下一期清单只支持特码');
        const before=nextDraftReport(state,c.date),next=clone(state),draft=editableNextDraft(next,c.date);
        for(const row of rows){if(before.allItems.some(item=>item.pool===c.pool&&numbersKey(item.entry)===numbersKey(row)))throw new Error('相同项目已在清单，请显示该项目后修改每号金额');draft.added.push({id:'manual:'+String(++draft.sequence),pool:c.pool,entry:row});}
        next.audit.push({action:'next-draft-add',date:c.date,at:now});nextDraftReport(next,c.date);return next;
    }
    function changeNextDraft(state,id,value,date,now=new Date().toISOString()){
        const report=nextDraftReport(state,date);if(!report.allItems.some(i=>i.id===id))throw new Error('清单项目已变化，请刷新');
        const unitCents=parseMoney(value);if(!unitCents)throw new Error('每号金额须大于0');const next=clone(state);editableNextDraft(next,date).units[id]=unitCents;
        next.audit.push({action:'next-draft-amount',date,id,at:now});nextDraftReport(next,date);return next;
    }
    function deleteNextDraft(state,id,date,now=new Date().toISOString()){
        const item=nextDraftReport(state,date).allItems.find(i=>i.id===id);if(!item)throw new Error('清单项目已变化，请刷新');
        const next=clone(state),draft=editableNextDraft(next,date);if(item.automatic)draft.removed.push(id);else draft.added=draft.added.filter(i=>i.id!==id);delete draft.units[id];
        next.audit.push({action:'next-draft-delete',date,id,at:now});return next;
    }
    function hideNextDraft(state,id,hide,date,now=new Date().toISOString()){
        if(typeof hide!=='boolean')throw new Error('显示状态无效');if(!nextDraftReport(state,date).allItems.some(i=>i.id===id))throw new Error('清单项目已变化，请刷新');
        const next=clone(state),draft=editableNextDraft(next,date),hidden=new Set(draft.hidden||[]),shown=new Set(draft.shown||[]);if(hide){hidden.add(id);shown.delete(id);}else{hidden.delete(id);shown.add(id);}draft.hidden=[...hidden];draft.shown=[...shown];
        next.audit.push({action:'next-draft-visibility',date,id,hidden:hide,at:now});return next;
    }
    function moveNextDraft(state,id,targetId,after,date,now=new Date().toISOString()){
        if(typeof after!=='boolean')throw new Error('排序方向无效');
        const items=nextDraftReport(state,date).allItems,source=items.find(i=>i.id===id),target=items.find(i=>i.id===targetId);
        if(!source||!target)throw new Error('清单项目已变化，请刷新');if(source.pool!==target.pool)throw new Error('请在同一奖池内拖动，奖池保持新澳、老澳、香港顺序');
        const next=clone(state);if(id===targetId)return next;
        const order=items.map(i=>i.id).filter(value=>value!==id),position=order.indexOf(targetId)+(after?1:0);order.splice(position,0,id);editableNextDraft(next,date).order=order;
        next.audit.push({action:'next-draft-order',date,id,targetId,after,at:now});return next;
    }
    function resetNextDraft(state,date,now=new Date().toISOString()){
        if(!Stats.validDate(date))throw new Error('请选择有效日期');const next=clone(state),saved=savedNextPlan(next);
        if(saved){
            const added=saved.items.map((item,index)=>({id:'manual:'+(index+1),pool:item.pool,entry:JSON.parse(JSON.stringify(item.entry)),recovered:item.recovered===true}));
            next.nextDrafts??={};next.nextDrafts[date]={sequence:added.length,added,removed:[],units:{},restoredPlanId:saved.id,order:added.map(item=>item.id),hidden:added.filter((item,index)=>saved.items[index].hidden===true).map(item=>item.id),shown:added.filter((item,index)=>saved.items[index].hidden!==true).map(item=>item.id)};
        }else if(next.nextDrafts)delete next.nextDrafts[date];
        next.audit.push({action:'next-draft-reset',date,planId:saved?.id||null,at:now});nextDraftReport(next,date,{includeHidden:true});return next;
    }
    function savedNextPlan(state){return (state.savedNextPlans||[]).find(plan=>plan.id===state.activeSavedNextPlanId)||null;}
    function saveNextPlan(state,date=Stats.today(),options={},now=new Date().toISOString()){
        const report=nextDraftReport(state,date,options);if(!report.count)throw new Error('没有可保存的项目；隐藏项目需勾选包含后保存');
        const next=clone(state),source=new Map(allEntries(state).map(item=>[item.entry.id,item])),serial=safe((next.savedNextPlanSequence||0)+1);next.savedNextPlanSequence=serial;
        const items=report.items.map(item=>{const original=item.automatic?source.get(item.entry.id):null;return {pool:item.pool,sourceEntryId:original?.entry.id||null,sourceDate:original?.round.date||null,hidden:item.hidden===true,recovered:item.recovered===true,entry:{label:item.entry.label,selection:item.entry.selection,numbers:item.entry.numbers.slice(),zodiacYear:item.entry.zodiacYear,unitCents:item.unitCents,stakeCents:item.stakeCents,source:exportLine(item.entry,item.unitCents,Number(date.slice(0,4)))}};});
        const plan={id:'saved-next:'+serial,referenceDate:date,savedAt:now,includeHidden:options.includeHidden===true,showHidden:options.showHidden===true,items,count:items.length,totalCents:report.totalCents,text:report.text};
        next.savedNextPlans??=[];next.savedNextPlans.push(plan);next.activeSavedNextPlanId=plan.id;next.audit.push({action:'save-next-plan',planId:plan.id,date,at:now});return next;
    }
    function registerSavedNextPlan(state,planId,date,now=new Date().toISOString()){
        const next=clone(state),plan=(next.savedNextPlans||[]).find(item=>item.id===planId);if(!plan)throw new Error('请先保存下期方案');if(plan.registeredAt)throw new Error('这份方案已登记，请勿重复登记');
        context({pool:'newao',date});if(date<plan.referenceDate)throw new Error('登记日期不能早于方案参考日期');
        const entries=allEntries(next),latest=tips(next);
        for(const item of plan.items){
            if(item.sourceEntryId){const original=entries.find(i=>i.entry.id===item.sourceEntryId);if(!original)throw new Error('方案来源记录已删除，请重新保存方案');if(date<=original.round.date)throw new Error('这是下一期方案，请在顶部选择晚于'+original.round.date+'的实际下注日期');
                if(entries.some(i=>i.entry.parentId===item.sourceEntryId))throw new Error('方案保存后该项目已续记，请核对后重新保存方案');}
            if(latest.some(i=>i.round.pool===item.pool&&i.round.date<date&&numbersKey(i.entry)===numbersKey(item.entry)&&i.plan.status==='pending'))throw new Error('同项目上期尚未开奖，请读取对应开奖后再登记方案');
            if(!Number.isSafeInteger(item.entry.unitCents)||item.entry.unitCents<=0||item.entry.stakeCents!==safe(item.entry.unitCents*item.entry.numbers.length))throw new Error('保存方案金额无效，请重新保存');
        }
        let result=next;
        for(const pool of Object.keys(Stats.pools)){const rows=plan.items.filter(item=>item.pool===pool).map(item=>item.entry);if(rows.length)result=appendDatedRows(result,rows,context({pool,date}),now);}
        const saved=result.savedNextPlans.find(item=>item.id===planId);saved.registeredAt=now;saved.registeredDate=date;result.audit.push({action:'register-saved-next-plan',planId,date,at:now});return result;
    }
    function withSoftwareDraws(state,records) {
        const next=clone(state),byDay=new Map();
        for(const record of records){
            const k=record.pool+':'+record.date;
            if(!byDay.has(k))byDay.set(k,[]);byDay.get(k).push(record);
        }
        for(const round of next.rounds){
            const candidates=byDay.get(round.pool+':'+round.date)||[];
            const draw=round.issue?candidates.find(r=>Number(r.issue)===Number(round.issue)):candidates.length===1?candidates[0]:null;
            if(draw){
                const actual=actualResult(draw.numbers,true);
                round.result={...actual,source:'软件历史自动结算',software:true,drawIssue:String(draw.issue),settledAt:draw.date,odds:47,rebate:0};
            }else if(round.result?.software)round.result=null;
        }
        totals(next);return next;
    }
    function specialOnly(state){
        const next=clone(state);
        for(const round of next.rounds)round.entries=round.entries.filter(entry=>!isZodiac(entry));
        return next;
    }
    function specialDateSignature(state){
        return JSON.stringify(state.rounds.map(round=>({id:round.id,date:round.date,pool:round.pool,entries:round.entries.filter(entry=>!isZodiac(entry)).map(entry=>Object.fromEntries(Object.keys(entry).sort().map(key=>[key,entry[key]])))})).filter(round=>round.entries.length));
    }
    function lastSpecialDateDeletion(state){return state.audit.filter(item=>item.action==='delete-special-date'&&!item.undoneAt).at(-1)||null;}
    function canUndoSpecialDate(state){const item=lastSpecialDateDeletion(state);return !!item&&item.afterSignature===specialDateSignature(state);}
    function deleteSpecialDate(state,date,now=new Date().toISOString()){
        if(!Stats.validDate(date))throw new Error('请选择有效的删除日期');
        const next=clone(state),items=allEntries(next).filter(({entry})=>!isZodiac(entry)),targets=items.filter(({round})=>round.date===date);
        if(!targets.length)throw new Error('所选日期没有可删除的特码记录');
        const removedIds=new Set(targets.map(i=>i.entry.id)),index=new Map(items.map(i=>[i.entry.id,i.entry])),memo=new Map(),visiting=new Set();
        const linkage=entry=>Object.fromEntries(['parentId','chainId'].filter(key=>Object.hasOwn(entry,key)).map(key=>[key,entry[key]]));
        function resolve(entry){
            if(memo.has(entry.id))return memo.get(entry.id);if(visiting.has(entry.id))throw new Error('追踪关系循环，无法删除日期');visiting.add(entry.id);
            let parentId=entry.parentId||null;const skipped=new Set();
            while(removedIds.has(parentId)){if(skipped.has(parentId))throw new Error('追踪关系循环，无法删除日期');skipped.add(parentId);parentId=index.get(parentId)?.parentId||null;}
            const parent=parentId?index.get(parentId):null,previous=parent?resolve(parent):null;
            const affected=parentId!==(entry.parentId||null)||!!previous?.affected||removedIds.has(entry.chainId);
            const result={parentId,chainId:affected?(previous?.chainId||entry.id):(entry.chainId||entry.id),affected};memo.set(entry.id,result);visiting.delete(entry.id);return result;
        }
        const changedLinks=[];
        for(const {entry}of items.filter(i=>!removedIds.has(i.entry.id))){const resolved=resolve(entry);if(resolved.affected){const before=linkage(entry),after={parentId:resolved.parentId,chainId:resolved.chainId};if(JSON.stringify(before)!==JSON.stringify(after)){changedLinks.push({id:entry.id,before,after});}}}
        const removed=targets.map(({entry})=>({id:entry.id,hadCancelledAt:Object.hasOwn(entry,'cancelledAt'),cancelledAt:entry.cancelledAt??null}));
        for(const {entry}of targets)entry.cancelledAt=now;
        for(const item of changedLinks)Object.assign(index.get(item.id),item.after);
        next.audit.push({action:'delete-special-date',date,removed,changedLinks,count:targets.length,stakeCents:sum(targets.map(i=>i.entry.stakeCents)),afterSignature:specialDateSignature(next),at:now});
        totals(next);tips(next);return next;
    }
    function undoSpecialDate(state,now=new Date().toISOString()){
        const next=clone(state),item=lastSpecialDateDeletion(next);if(!item)throw new Error('没有可撤销的日期删除');
        if(!canUndoSpecialDate(next))throw new Error('删除后特码记录已变化，请先核对；为避免覆盖新记录，暂不能直接撤销');
        const entries=new Map(next.rounds.flatMap(round=>round.entries.map(entry=>[entry.id,entry])));
        for(const removed of item.removed){const entry=entries.get(removed.id);if(!entry)throw new Error('被删记录缺失，无法恢复');if(removed.hadCancelledAt)entry.cancelledAt=removed.cancelledAt;else delete entry.cancelledAt;}
        for(const link of item.changedLinks){const entry=entries.get(link.id);if(!entry)throw new Error('追踪记录缺失，无法恢复');for(const key of ['parentId','chainId']){if(Object.hasOwn(link.before,key))entry[key]=link.before[key];else delete entry[key];}}
        item.undoneAt=now;next.audit.push({action:'undo-special-date',date:item.date,deleteAt:item.at,at:now});totals(next);tips(next);return next;
    }
    function linksOnly(state){
        const next=clone(state);
        for(const round of next.rounds)round.entries=round.entries.filter(entry=>entry.type==='zodiacLink');
        return next;
    }
    function parsedLinks(text,input){
        const rows=parsedRows(text,input);
        if(rows.some(row=>row.type!=='zodiacLink'))throw new Error('当前为连肖专区，只支持2至5连肖，请将特码或一肖分开录入');
        return rows;
    }
    function singleOnly(state){
        const next=clone(state);for(const round of next.rounds)round.entries=round.entries.filter(entry=>entry.type==='singleZodiac');return next;
    }
    function parsedSingles(text,input){
        const rows=parsedRows(text,input);
        if(rows.some(row=>row.type!=='singleZodiac'))throw new Error('当前为一肖专区，请明确写一肖、平特肖或平肖；特码和连肖请到对应专区');
        return rows;
    }
    function appendZodiacDated(state,rows,c,label,action,now){
        const next=clone(state),round=roundFor(next,c,true);
        if(round.result&&(!Array.isArray(round.result.numbers)||round.result.numbers.length!==7))throw new Error('该日只有手填特码，请先读取软件完整7码，再登记'+label);
        for(const row of rows){
            if(active(round).some(entry=>numbersKey(entry)===numbersKey(row)))throw new Error('所选日期已有相同'+label+'组合，请核对避免重复登记');
            const id=String(++next.sequence);
            round.entries.push({...row,id,chainId:id,parentId:null,createdAt:now,historical:true});
        }
        next.audit.push({action,roundId:round.id,at:now});totals(next);return next;
    }
    function appendLinksDated(state,text,input,now=new Date().toISOString()){
        return appendZodiacDated(state,parsedLinks(text,input),context(input),'连肖','link-date-entry',now);
    }
    function appendSinglesDated(state,text,input,now=new Date().toISOString()){
        return appendZodiacDated(state,parsedSingles(text,input),context(input),'一肖','single-date-entry',now);
    }
    function appendDatedRows(state,rows,c,now){
        const next=clone(state),round=roundFor(next,c,true);
        if(rows.some(isZodiac))throw new Error('当前为特码专区，请仅录入特码下注');
        const previous=tips(next).filter(i=>i.round.pool===c.pool&&i.round.date<c.date&&i.plan.status==='continue');
        for(const row of rows){
            if(active(round).some(entry=>numbersKey(entry)===numbersKey(row)))throw new Error('所选日期已有相同项目，请核对避免重复登记');
            const matches=previous.filter(i=>numbersKey(i.entry)===numbersKey(row));
            const parent=matches.length===1?matches[0].entry:null,id=String(++next.sequence);
            round.entries.push({...row,id,chainId:parent?.chainId||id,parentId:parent?.id||null,createdAt:now,rebateBps:400});
        }
        next.audit.push({action:'date-entry',roundId:round.id,at:now});totals(next);return next;
    }
    function appendDated(state,text,input,now=new Date().toISOString()){
        return appendDatedRows(state,parsedRows(text,input),context(input),now);
    }
    function parsedSpecialSlip(text,input){
        const c=context({pool:'newao',date:input.date}),year=Number(c.date.slice(0,4)),parsed=Slip.parse(text,{zodiacYear:year});
        if(!parsed.valid)throw new Error(parsed.errors.join('\n')||'请填写下注文字');
        if(parsed.rows.some(row=>row.type!=='special'))throw new Error('当前为特码专区，请仅录入特码下注');
        const rows=parsed.rows.map(row=>({pool:row.pool,label:row.label,numbers:row.numbers.slice().sort((a,b)=>a-b),unitCents:row.unitCents,stakeCents:safe(row.subtotalCents),source:text,zodiacYear:year}));
        if(new Set(rows.map(row=>row.pool+':'+numbersKey(row))).size!==rows.length)throw new Error('同一奖池有完全相同的选号项目，请合并或分别核对');
        sum(rows.map(row=>row.stakeCents));return rows;
    }
    function appendSpecialSlip(state,text,input,now=new Date().toISOString()){
        const rows=parsedSpecialSlip(text,input);let next=clone(state);
        for(const pool of Object.keys(Stats.pools)){
            const entries=rows.filter(row=>row.pool===pool).map(({pool,...entry})=>entry);
            if(entries.length)next=appendDatedRows(next,entries,context({pool,date:input.date}),now);
        }
        return next;
    }
    function appendQuickDated(state,values,date,now=new Date().toISOString()){
        let next=clone(state),count=0;
        for(const pool of Object.keys(Stats.pools)){
            const c=context({pool,date}),rows=quickRows(values[pool]||{},c);
            if(rows.length){next=appendDatedRows(next,rows,c,now);count+=rows.length;}
        }
        if(!count)throw new Error('请至少填写一项下注金额');return next;
    }
    const api={singleOnly,parsedSingles,appendSinglesDated,savedNextPlan,saveNextPlan,registerSavedNextPlan,moveNextDraft,hideNextDraft,parsedSpecialSlip,appendSpecialSlip,nextDraftReport,addNextDraft,changeNextDraft,deleteNextDraft,resetNextDraft,deleteSpecialDate,undoSpecialDate,canUndoSpecialDate,lastSpecialDateDeletion,linksOnly,parsedLinks,appendLinksDated,withSoftwareDraws,specialOnly,appendDated,appendQuickDated,storageKey,empty,parsedRows,append,appendHistorical,continueEntry,settle,undoSettlement,cancel,active,profit,nextPlan,tips,trackingCandidates,trackExisting,summarize,isZodiac,entryCount,totalWater,parseDrawText,
        parseMoney,rate,rebate,saveRate,quickCategories,breakdownGroups,breakdown,categoryNumbers,quickRows,appendQuick,saveOpening,cumulative,totals,saveTotals,exportDay,exportDayReduced,exportNext};
    if (typeof module==='object' && module.exports) module.exports=api;
    else root.PersonalBets=api;
})(typeof globalThis!=='undefined'?globalThis:this);
