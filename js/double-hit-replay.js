(function(root){
    'use strict';
    const H=typeof module==='object'&&module.exports?require('./zodiac-history.js'):root.ZodiacHistory;
    const labels={hot:'热20码',cold:'冷20码',mix:'冷10＋热10',keepHot:'保留上期6码＋热14',keepCold:'保留上期6码＋冷14',avoidHot:'避开上期6码选热20',avoidCold:'避开上期6码选冷20'};
    const rules=[5,10,20,30,60,90].flatMap(window=>Object.keys(labels).map(mode=>({id:mode+window,window,mode,label:'近'+window+'期 · '+labels[mode]})));
    const key=r=>r.pool+':'+r.year+':'+r.issue;
    function history(raw,pool,year){return H.merge(raw).filter(r=>r.pool===pool&&r.year===Number(year));}
    function select(records,index,ruleId){
        const rule=rules.find(r=>r.id===ruleId);if(!rule||index<90||index>=records.length)throw new Error('请选择有效策略，且目标前至少有90条完整历史');
        const counts=Array(50).fill(0);for(const r of records.slice(index-rule.window,index))for(const n of r.numbers.slice(0,6))counts[n]++;
        const nums=Array.from({length:49},(_,j)=>j+1),hot=nums.slice().sort((a,b)=>counts[b]-counts[a]||a-b),cold=nums.slice().sort((a,b)=>counts[a]-counts[b]||a-b);
        const prior=records[index-1].numbers.slice(0,6),used=new Set(prior);let picks;
        if(rule.mode==='hot')picks=hot.slice(0,20);
        if(rule.mode==='cold')picks=cold.slice(0,20);
        if(rule.mode==='mix'){const low=cold.slice(0,10),taken=new Set(low);picks=[...low,...hot.filter(n=>!taken.has(n)).slice(0,10)];}
        if(rule.mode==='keepHot'||rule.mode==='keepCold')picks=[...prior,...(rule.mode==='keepHot'?hot:cold).filter(n=>!used.has(n)).slice(0,14)];
        if(rule.mode==='avoidHot'||rule.mode==='avoidCold')picks=(rule.mode==='avoidHot'?hot:cold).filter(n=>!used.has(n)).slice(0,20);
        return picks.sort((a,b)=>a-b);
    }
    function create(raw,options={}){
        const pool=options.pool||'newao',year=Number(options.year||2026),ruleId=options.ruleId||'cold30',moneyMode=options.moneyMode||'updown';
        if(!rules.some(r=>r.id===ruleId)||!['updown','fixed'].includes(moneyMode))throw new Error('策略或金额规则无效');
        const records=history(raw,pool,year),index=options.startKey?records.findIndex(r=>key(r)===options.startKey):90;
        if(index<90||index>=records.length)throw new Error('起始期前须有90条同奖池、同年份完整记录，请更新或导入历史');
        return {version:1,records,config:{pool,year,ruleId,moneyMode,startKey:key(records[index])},index,startIndex:index,unit:1,pending:null,log:[]};
    }
    function predict(state){
        if(state.pending)throw new Error('请先结算当前预测，不能重复生成');
        if(state.index>=state.records.length)throw new Error('已到最新完整开奖，没有下一条可回放的历史');
        const rule=rules.find(r=>r.id===state.config.ruleId),record=state.records[state.index],prior=state.records[state.index-1],from=state.records[state.index-rule.window];
        const pending={key:key(record),issue:record.issue,date:record.date,picks:select(state.records,state.index,rule.id),unit:state.unit,stake:190*state.unit,
            from:{issue:from.issue,date:from.date},through:{issue:prior.issue,date:prior.date},window:rule.window};
        return {...state,pending};
    }
    function settle(state){
        if(!state.pending)throw new Error('请先生成当期预测，再揭晓开奖');
        const record=state.records[state.index],p=state.pending;if(key(record)!==p.key)throw new Error('历史快照与预测不一致，请重新开始');
        const matched=record.numbers.slice(0,6).filter(n=>p.picks.includes(n)),groups=matched.length<2?0:matched.length*(matched.length-1)/2,payout=groups*65*p.unit,profit=payout-p.stake;
        const nextUnit=state.config.moneyMode==='fixed'?1:groups>0?Math.max(1,p.unit-1):p.unit+1;
        const balance=(state.log.at(-1)?.balance||0)+profit;
        if(![p.stake,payout,balance,nextUnit].every(Number.isSafeInteger))throw new Error('金额超出安全范围，请停止回放');
        const row={...p,numbers:record.numbers.slice(),matched,groups,payout,profit,balance,nextUnit};
        return {...state,index:state.index+1,pending:null,unit:nextUnit,log:[...state.log,row]};
    }
    function summary(state){
        let stake=0,payout=0,peak=0,maxDrawdown=0,winning=0,hitPeriods=0,maxUnit=1;
        for(const r of state.log){stake+=r.stake;payout+=r.payout;peak=Math.max(peak,r.balance);maxDrawdown=Math.max(maxDrawdown,peak-r.balance);winning+=Number(r.profit>0);hitPeriods+=Number(r.groups>0);maxUnit=Math.max(maxUnit,r.unit);}
        return {count:state.log.length,stake,payout,profit:payout-stake,maxDrawdown,winning,hitPeriods,maxUnit,nextUnit:state.unit,pendingStake:state.pending?.stake||0};
    }
    function serialize(state){return {version:1,records:state.records,config:state.config,count:state.log.length,pending:!!state.pending};}
    function restore(saved){
        if(saved?.version!==1||!Array.isArray(saved.records)||!Number.isInteger(saved.count)||saved.count<0)throw new Error('回放存档无效');
        let state=create(saved.records,saved.config);if(saved.count>state.records.length-state.index)throw new Error('回放存档期数无效');
        for(let i=0;i<saved.count;i++)state=settle(predict(state));
        if(saved.pending)state=predict(state);return state;
    }
    const api={rules,key,history,select,create,predict,settle,summary,serialize,restore};
    if(typeof module==='object'&&module.exports)module.exports=api;else root.DoubleHitReplay=api;
})(typeof globalThis!=='undefined'?globalThis:this);
