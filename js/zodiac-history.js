(function(root){
    'use strict';
    const Stats=typeof module==='object'&&module.exports?require('./bet-stats.js'):root.BetStats;
    const Slip=typeof module==='object'&&module.exports?require('./bet-slip.js'):root.BetSlip;
    const animals=[...'鼠牛虎兔龙蛇马羊猴鸡狗猪'];
    const cacheKey='numToNum-zodiac-history-v1';
    function normalize(record){
        const year=Number(record.year),issue=String(record.issue??'');
        if(!Stats.pools[record.pool]||!Number.isInteger(year)||year<2023||year>2200||!/^\d{1,10}$/.test(issue)||Number(issue)<1||!Stats.validDate(record.date)||Number(record.date.slice(0,4))!==year)throw new Error('历史奖池、年份、期号或日期无效');
        const numbers=Array.isArray(record.numbers)?record.numbers.map(n=>/^(?:0?[1-9]|[1-4][0-9])$/.test(String(n))?Number(n):NaN):[];
        if(numbers.length!==7||numbers.some(n=>!Number.isInteger(n))||new Set(numbers).size!==7)throw new Error('历史开奖必须为7个不同的01至49号码');
        return {pool:record.pool,year,issue:String(Number(issue)),date:record.date,numbers};
    }
    function merge(...batches){
        const records=new Map();
        for(const batch of batches)for(const item of batch){const r=normalize(item);records.set(r.pool+':'+r.year+':'+r.issue,r);}
        return [...records.values()].sort((a,b)=>a.date.localeCompare(b.date)||Number(a.issue)-Number(b.issue)||a.pool.localeCompare(b.pool));
    }
    function csvCells(line){
        const cells=[];let cell='',quoted=false;
        for(let i=0;i<line.length;i++){
            const c=line[i];
            if(c==='"'){if(quoted&&line[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
            else if(c===','&&!quoted){cells.push(cell);cell='';}else cell+=c;
        }
        if(quoted)throw new Error('CSV引号没有闭合');cells.push(cell);return cells;
    }
    function parseCsv(text){
        const lines=String(text).replace(/^\uFEFF/,'').split(/\r?\n/).filter(s=>s.trim()),header=csvCells(lines.shift()||'');
        const columns=['彩种','年份','期数','日期','平码1','平码2','平码3','平码4','平码5','平码6','特码'].map(name=>header.indexOf(name));
        if(columns.some(i=>i<0))throw new Error('请导入原导出格式的历史CSV，需包含奖池、日期、6个平码和特码');
        const records=lines.map((line,index)=>{
            try{const row=csvCells(line),values=columns.map(i=>row[i]),pool=Object.keys(Stats.pools).find(p=>Stats.pools[p]===values[0]);
                return normalize({pool,year:values[1],issue:values[2],date:values[3],numbers:values.slice(4)});
            }catch(error){throw new Error('CSV第'+(index+2)+'行：'+error.message);}
        });
        if(!records.length)throw new Error('CSV没有历史开奖');
        const seen=new Map();for(const r of records){const key=r.pool+':'+r.year+':'+r.issue;if(seen.has(key)&&JSON.stringify(seen.get(key))!==JSON.stringify(r))throw new Error('CSV内同一期有不同结果，请先核对：'+Stats.pools[r.pool]+r.year+'年第'+r.issue+'期');seen.set(key,r);}
        return merge(records);
    }
    function fromApi(json,pool,year){
        if(!Array.isArray(json?.data))throw new Error('历史接口格式不正确');
        const records=[];let skipped=0;
        for(const row of json.data){
            if(!row.num){skipped++;continue;}
            try{records.push(normalize({pool,year,issue:row.qishu,date:String(row.date||'').slice(0,10),numbers:String(row.num).split(',')}));}
            catch{skipped++;}
        }
        if(!records.length)throw new Error('接口没有完整且带实际日期的历史开奖');
        return {records:merge(records),skipped};
    }
    function fromMainHistory(data){
        const records=[];let skipped=0;
        for(const [mode,pool] of ['newao','oldao','xianggang'].entries()){
            const modules=data?.[mode];
            if(!modules||typeof modules!=='object')continue;
            for(const history of Object.values(modules)){
                if(!Array.isArray(history?.records))continue;
                for(const row of history.records){
                    try{
                        // 首页的 Year 标记所属年份；不把“下一期开奖时间”或数组下标当实际开奖日期。
                        const date=String(row.time||row.date||'').slice(0,10);
                        records.push(normalize({pool,year:history.Year,issue:row.issue,date,numbers:[...(Array.isArray(row.nums)?row.nums:[]),row.te]}));
                    }catch{skipped++;}
                }
            }
        }
        return {records:merge(records),skipped};
    }
    function choose(n,k){if(n<k||k<0)return 0;let value=1;for(let i=1;i<=k;i++)value=value*(n-i+1)/i;return value;}
    const probabilityCache=new Map();
    function theoretical(group,year){
        if(!Number.isInteger(year)||year<1900||year>2200||group.length<1||group.length>5||new Set(group).size!==group.length||group.some(a=>!animals.includes(a)))throw new Error('请选择1至5个不同生肖及有效年份');
        const counts=group.map(animal=>Slip.zodiacNumbers(animal,year).length),key=counts.slice().sort().join(',');
        if(probabilityCache.has(key))return probabilityCache.get(key);
        let result=0;
        for(let mask=0;mask<(1<<counts.length);mask++){
            let removed=0,bits=0;for(let j=0;j<counts.length;j++)if(mask&(1<<j)){removed+=counts[j];bits++;}
            result+=(bits%2?-1:1)*choose(49-removed,7)/choose(49,7);
        }
        result=Math.max(0,Math.min(1,result));probabilityCache.set(key,result);return result;
    }
    const maskFor=group=>group.reduce((mask,a)=>mask|(1<<animals.indexOf(a)),0);
    const candidates=Array.from({length:5},(_,i)=>Slip.combinations(animals,i+1).map(group=>({group,size:i+1,mask:maskFor(group)}))).flat();
    const odds=group=>Stats.payoutRule(group.length===1?'singleZodiac':'zodiacLink',group,'newao').odds;
    function analyze(raw,pool,asOf=Stats.today(),options={}){
        if(!Stats.pools[pool]||!Stats.validDate(asOf))throw new Error('请选择有效奖池和参考日期');
        // 实时参考预测“最新完整开奖之后的一期”；历史回测默认仍严格排除参考日。
        const includeSameDay=options.includeSameDay===true;
        const history=merge(raw).filter(r=>r.pool===pool&&(r.date<asOf||(includeSameDay&&r.date===asOf))),year=Number(asOf.slice(0,4));
        const baseByYear=new Map(),baseline=y=>{
            if(!baseByYear.has(y))baseByYear.set(y,candidates.map(c=>theoretical(c.group,y)));
            return baseByYear.get(y);
        };
        const n=candidates.length,all=new Float64Array(n),recent30=new Float64Array(n),recent90=new Float64Array(n),expected=new Float64Array(n),exp30=new Float64Array(n),exp90=new Float64Array(n);
        const masks=history.map(r=>maskFor([...new Set(r.numbers.map(number=>Stats.zodiac(number,r.year)))]));
        const tests=Array.from({length:5},()=>({count:0,hits:0,payout:0,baseline:0}));
        const score=(j,count,base)=>base+0.5*(0.5*(recent30[j]-exp30[j])/Math.min(count,30)+0.3*(recent90[j]-exp90[j])/Math.min(count,90)+0.2*(all[j]-expected[j])/count);
        for(let i=0;i<history.length;i++){
            const bases=baseline(history[i].year);
            // 逐期向前：排名只用该期开奖前的记录，不把答案带回训练。
            if(i>=60&&i>=history.length-90){
                const best=Array(5).fill(null);
                for(let j=0;j<n;j++){const c=candidates[j],value=score(j,i,bases[j]),old=best[c.size-1];if(!old||value>old.value||(value===old.value&&c.mask<candidates[old.j].mask))best[c.size-1]={j,value};}
                for(let k=0;k<5;k++){const j=best[k].j,c=candidates[j],hit=(masks[i]&c.mask)===c.mask,t=tests[k];t.count++;t.hits+=Number(hit);t.payout+=hit?odds(c.group):0;t.baseline+=bases[j];}
            }
            const old30=i>=30?baseline(history[i-30].year):null,old90=i>=90?baseline(history[i-90].year):null;
            for(let j=0;j<n;j++){
                const c=candidates[j],hit=Number((masks[i]&c.mask)===c.mask);
                all[j]+=hit;recent30[j]+=hit;recent90[j]+=hit;expected[j]+=bases[j];exp30[j]+=bases[j];exp90[j]+=bases[j];
                if(old30){recent30[j]-=Number((masks[i-30]&c.mask)===c.mask);exp30[j]-=old30[j];}
                if(old90){recent90[j]-=Number((masks[i-90]&c.mask)===c.mask);exp90[j]-=old90[j];}
            }
        }
        const bases=baseline(year),count=history.length;
        const plays=Array.from({length:5},(_,i)=>{
            const size=i+1,t=tests[i];
            const ranked=count<60?[]:candidates.map((c,j)=>({...c,j})).filter(c=>c.size===size).map(c=>({
                animals:c.group.slice(),size,score:score(c.j,count,bases[c.j]),baseline:bases[c.j],odds:odds(c.group),
                recent30:{hits:recent30[c.j],count:Math.min(count,30)},recent90:{hits:recent90[c.j],count:Math.min(count,90)},long:{hits:all[c.j],count}
            })).sort((a,b)=>b.score-a.score||maskFor(a.animals)-maskFor(b.animals)).slice(0,3);
            return {size,label:size===1?'平特一肖':size+'连肖',picks:ranked,backtest:{...t,roi:t.count?t.payout/t.count-1:null,hitRate:t.count?t.hits/t.count:null,baseline:t.count?t.baseline/t.count:null}};
        });
        return {pool,asOf,year,count,from:history[0]?.date||null,latest:history.at(-1)?.date||null,latestIssue:history.at(-1)?.issue||null,
            enough:count>=60,ageDays:count?Math.round((Date.parse(asOf)-Date.parse(history.at(-1).date))/86400000):null,plays};
    }
    const api={animals,cacheKey,normalize,merge,parseCsv,fromApi,fromMainHistory,theoretical,analyze};
    if(typeof module==='object'&&module.exports)module.exports=api;else root.ZodiacHistory=api;
})(typeof globalThis!=='undefined'?globalThis:this);
