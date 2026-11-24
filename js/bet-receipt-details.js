(function (root) {
    'use strict';
    const Stats = typeof module !== 'undefined' && module.exports ? require('./bet-stats.js') : root.BetStats;
    const definitions = [['special','特 · 特码'],['combo','三 · 特碰 / 三中三 / 二中二 / 三中二'],
        ['link','连 · 连肖'],['single','一肖 · 其余11肖及0尾'],['tail','尾 · 当年生肖及1—9尾'],['regular','平 · 平码'],['other','其他玩法']];
    function category(type, values, year) {
        type = Stats.accountCategory(type,values,year);
        if (['triple','tripleTwo','double','specialPair','specialPairAny'].includes(type)) return 'combo';
        return {special:'special',zodiacLink:'link',singleZodiac:'single',tail:'tail',regular:'regular'}[type] || 'other';
    }
    function safe(value) {
        if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < 0n) throw new Error('明细金额过大，无法精确计算');
        return Number(value);
    }
    function summarize(entries) {
        const sum = field => safe(entries.reduce((value,entry)=>value+BigInt(Math.round(entry[field]*100)),0n))/100;
        const summary = {total:sum('amount'),knownHitAmount:sum('knownHitAmount'),knownPayout:sum('knownPayout'),knownRebate:sum('knownRebate'),
            hitAmount:entries.some(entry=>entry.pending) ? null : sum('knownHitAmount'),
            payout:entries.some(entry=>entry.pending || entry.unpriced) ? null : sum('knownPayout'),
            rebate:entries.some(entry=>entry.unpriced) ? null : sum('knownRebate')};
        return {...summary,...profit(summary.total,summary.payout,summary.rebate)};
    }
    function profit(total,payout,rebate) {
        if (payout === null || rebate === null) return {bankerProfit:null,loss:null};
        const cents = BigInt(Math.round(total*100))-BigInt(Math.round(payout*100))-BigInt(Math.round(rebate*100));
        if (cents > BigInt(Number.MAX_SAFE_INTEGER) || cents < -BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('明细盈亏过大，无法精确计算');
        const bankerProfit = Number(cents)/100;
        return {bankerProfit,loss:Math.max(0,-bankerProfit)};
    }
    function report(ledger,date,cache,year,poolFilter=null) {
        const entries = [], buckets = new Map();
        function addBucket(entry,type,values,rule,stake,hit) {
            const key = [entry.pool,['singleZodiac','tail'].includes(type) ? entry.category : type === 'specialPairAny' ? 'specialPair' : type,
                type === 'zodiacLink' ? values.length : '',rule.odds,rule.rebatePercent].join(':');
            for (const [field,rate] of [['knownRebate',rule.rebatePercent],...(hit ? [['knownPayout',Math.round(rule.odds*100)]] : [])]) {
                const id = field+':'+key;
                if (!buckets.has(id)) buckets.set(id,{field,parts:new Map()});
                const parts = buckets.get(id).parts;
                parts.set(entry,(parts.get(entry) || 0n)+BigInt(stake)*BigInt(rate));
            }
        }
        (ledger.textBetSlips || []).forEach((slip,slipIndex)=>{
            if (slip.date !== date || slip.deletedAt) return;
            (slip.rows || []).forEach((row,rowIndex)=>{
                if (row.deletedAt || !Stats.pools[row.pool] || (poolFilter && row.pool !== poolFilter)) return;
                const type = row.type || 'special', rawGroups = row.groups || row.numbers.map(n=>[n]);
                const groups = ['specialPair','specialPairAny'].includes(type) ? rawGroups.filter(([a,b])=>a!==b) : rawGroups;
                const draw = Stats.latestDraw(cache,row.pool), text = String(slip.text || '');
                const entry = {slipIndex,rowIndex,pool:row.pool,type,category:category(type,groups[0],year),label:row.label || type,
                    amount:(row.subtotalCents ?? rawGroups.length*row.unitCents)/100,
                    billedCount:row.billedGroupCount ?? rawGroups.length,
                    line:row.line ?? null,lineEnd:row.lineEnd ?? row.line ?? null,winningGroups:[],
                    text,excerpt:row.line ? text.split(/\r?\n/).slice(row.line-1,row.lineEnd || row.line).join('\n') : '',
                    pending:!draw,unpriced:false,knownHitAmount:0,knownPayout:0,knownRebate:0};
                let hitCents = 0n;
                const winningGroups = new Map();
                for (const values of groups) {
                    const hit = Stats.groupHits(type,values,draw,year), rule = Stats.payoutRule(type,values,row.pool,draw,year);
                    if (hit) {
                        hitCents += BigInt(row.unitCents);
                        const canonical = ['specialPair','specialPairAny'].includes(type) ? values.slice().sort((a,b)=>a-b) : values.slice();
                        const key = JSON.stringify(canonical);
                        const group = winningGroups.get(key) || {values:canonical,cents:0,matchedCount:rule?.matchedCount ?? null};
                        group.cents += row.unitCents; winningGroups.set(key,group);
                    }
                    if (!rule) { entry.unpriced = true; continue; }
                    // 与总账相同：奖池、玩法、赔率分别合计至分。尾差分配回明细，保证明细相加等于总账。
                    addBucket(entry,type,values,rule,row.unitCents,hit);
                }
                const extraCents = Math.round(entry.amount*100)-groups.length*row.unitCents;
                if (extraCents > 0) {
                    const rule = Stats.payoutRule(type,[],row.pool,draw);
                    if (rule) addBucket(entry,type,[],rule,extraCents,false);
                    else entry.unpriced = true;
                }
                entry.knownHitAmount = safe(hitCents)/100;
                entry.winningGroups = [...winningGroups.values()].map(group=>({values:group.values,amount:group.cents/100,matchedCount:group.matchedCount}));
                entries.push(entry);
            });
        });
        for (const {field,parts:bucket} of buckets.values()) {
            const parts = [...bucket].map(([entry,raw])=>({entry,raw,cents:raw/100n}));
            const target = (parts.reduce((sum,part)=>sum+part.raw,0n)+50n)/100n;
            safe(target);
            let remainder = target-parts.reduce((sum,part)=>sum+part.cents,0n);
            parts.sort((a,b)=>Number(b.raw%100n-a.raw%100n));
            for (const part of parts) {
                if (remainder > 0n) { part.cents++; remainder--; }
                part.entry[field] = safe(BigInt(Math.round(part.entry[field]*100))+part.cents)/100;
            }
        }
        for (const entry of entries) {
            entry.hitAmount = entry.pending ? null : entry.knownHitAmount;
            entry.payout = entry.pending || entry.unpriced ? null : entry.knownPayout;
            entry.rebate = entry.unpriced ? null : entry.knownRebate;
            Object.assign(entry,profit(entry.amount,entry.payout,entry.rebate));
        }
        return {date,pool:poolFilter,entries,...summarize(entries),categories:definitions.map(([key,label])=>{
            const rows = entries.filter(entry=>entry.category===key);
            return {key,label,entries:rows,...summarize(rows)};
        }).filter(item=>item.entries.length)};
    }
    function notebook(report) {
        const columns = [['special','特'],['combo','三'],['link','连'],['single','一肖'],
            ...[['tail','尾'],['regular','平'],['other','其他']].filter(([key])=>report.entries.some(entry=>entry.category===key))];
        const slips = new Map();
        for (const entry of report.entries) {
            if (!slips.has(entry.slipIndex)) slips.set(entry.slipIndex,[]);
            slips.get(entry.slipIndex).push(entry);
        }
        const rows = [...slips].map(([slipIndex,entries])=>({slipIndex,cells:columns.map(([key,label])=>{
            const items = entries.filter(entry=>entry.category===key);
            if (!items.length) return null;
            const summary = summarize(items);
            return {slipIndex,category:key,label:label+'合计',entries:items,sourceEntries:entries,text:items[0].text,
                pools:[...new Set(items.map(entry=>entry.pool))],amount:summary.total,...summary,
                pending:items.some(entry=>entry.pending),unpriced:items.some(entry=>entry.unpriced)};
        })}));
        const notebookColumns = columns.map(([key,label],index)=>{
            const entries = report.entries.filter(entry=>entry.category===key);
            return {key,label,items:rows.map(row=>row.cells[index]).filter(Boolean),...summarize(entries),
                pending:entries.some(entry=>entry.pending),unpriced:entries.some(entry=>entry.unpriced)};
        });
        // 各列独立向上排，不再用空白对齐不同玩法；单元格保留自己的原单索引。
        const packedRows = Array.from({length:Math.max(0,...notebookColumns.map(column=>column.items.length))},(_,index)=>({
            cells:notebookColumns.map(column=>column.items[index] || null)
        }));
        return {rows,columns:notebookColumns,packedRows};
    }
    function sourceHighlights(cell) {
        const entries = cell.sourceEntries || cell.entries || [cell];
        const winners = entries.filter(entry=>!entry.pending && entry.knownHitAmount > 0);
        const lineCount = String(cell.text || '').split(/\r?\n/).length, lines = new Set();
        for (const entry of winners) {
            if (!Number.isInteger(entry.line) || entry.line < 1 || entry.line > lineCount) continue;
            const end = Number.isInteger(entry.lineEnd) && entry.lineEnd >= entry.line ? entry.lineEnd : entry.line;
            for (let line=entry.line;line<=Math.min(end,lineCount);line++) lines.add(line);
        }
        return {winners,winningLineNumbers:[...lines].sort((a,b)=>a-b),pending:entries.some(entry=>entry.pending)};
    }
    const api = {report,notebook,sourceHighlights};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.BetReceiptDetails = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
