(function(root){'use strict';
const S=typeof module==='object'&&module.exports?require('./bet-stats'):root.BetStats;
const day=86400000,daysInYear=y=>(Date.UTC(y+1,0,1)-Date.UTC(y,0,1))/day;
const dateFor=(year,issue)=>new Date(Date.UTC(year,0,issue)).toISOString().slice(0,10);
function ranges(values){const out=[];for(const n of values){const last=out.at(-1);if(last&&n===last.end+1)last.end=n;else out.push({start:n,end:n});}return out;}
function inspect(main,today=S.today()){
 if(!S.validDate(today))throw Error('检查日期无效');const yearNow=Number(today.slice(0,4)),checkedYear=2026,groups=new Map(),issues=[];
 const modules=main?.[0];for(const module of Object.values(modules&&typeof modules==='object'?modules:{})){
  if(!module||!Array.isArray(module.records))continue;
  const year=Number(module.Year);if(year!==checkedYear)continue;
  if(!groups.has(year))groups.set(year,[]);groups.get(year).push(...module.records);
 }
 if(!groups.has(checkedYear))groups.set(checkedYear,[]);
 const years=[];
 for(const [year,records]of [...groups].sort((a,b)=>b[0]-a[0])){
  if(!records.length&&year!==checkedYear)continue;
  const maxDays=daysInYear(year),seen=new Map();let valid=0;
  for(const row of records){
   const issue=Number(row.issue),date=String(row.time||row.date||'').slice(0,10),numbers=[...(Array.isArray(row.nums)?row.nums:[]),row.te].map(Number);
   if(!/^\d+$/.test(String(row.issue))||!Number.isInteger(issue)||issue<1||issue>maxDays){issues.push({type:'invalid',year,text:year+'年：无效期号 '+String(row.issue)});continue;}
   if(seen.has(issue))issues.push({type:'duplicate',year,issue,text:year+'年第'+issue+'期重复记录'});seen.set(issue,row);
   if(!S.validDate(date)||Number(date.slice(0,4))!==year)issues.push({type:'invalid',year,issue,text:year+'年第'+issue+'期日期无效：'+(date||'未保存日期')});
   else{
    const expected=dateFor(year,issue);
    if(date!==expected)issues.push({type:'date',year,issue,text:year+'年第'+issue+'期：记录日期 '+date+'，按每日一期应为 '+expected});
    if(date>today)issues.push({type:'future',year,issue,text:year+'年第'+issue+'期记录在未来日期 '+date});
   }
   if(numbers.length!==7||numbers.some(n=>!Number.isInteger(n)||n<1||n>49)||new Set(numbers).size!==7)issues.push({type:'numbers',year,issue,text:year+'年第'+issue+'期号码不完整或重复'});else valid++;
  }
  const max=Math.max(0,...seen.keys()),expectedThrough=year<yearNow?maxDays:year===yearNow?Math.max(0,Math.round((Date.parse(today)-Date.UTC(year,0,1))/day)):0;
  // 仅核对2026年：当年截至昨日，年度结束后核对全年；今日可能尚未开奖。
  const through=Math.max(max,expectedThrough),missing=[];for(let n=1;n<=through;n++)if(!seen.has(n))missing.push(n);
  for(const r of ranges(missing))issues.push({type:'missing',year,...r,text:year+'年缺第'+r.start+(r.end===r.start?'':'—'+r.end)+'期（'+dateFor(year,r.start)+(r.end===r.start?'':'—'+dateFor(year,r.end))+'）'});
  years.push({year,count:records.length,valid,unique:seen.size,maxIssue:max,missing:missing.length,latestDate:max?String(seen.get(max).time||seen.get(max).date||'').slice(0,10):null});
 }
 const current=years.find(r=>r.year===checkedYear),totalMissing=years.reduce((s,r)=>s+r.missing,0);
 return {today,ok:issues.length===0,years,issues,totalMissing,summary:issues.length?'新澳2026年历史检查：发现'+issues.length+'项问题'+(totalMissing?'，缺'+totalMissing+'期':'')+'。':'新澳2026年历史检查：日期、期号对应正常，无缺期。',latest:current?.maxIssue?checkedYear+'年 第'+current.maxIssue+'期 · '+current.latestDate:'2026年暂无新澳历史'};
}
const api={inspect,dateFor,daysInYear};if(typeof module==='object'&&module.exports)module.exports=api;else root.NewaoHistoryAudit=api;
})(typeof globalThis!=='undefined'?globalThis:this);
