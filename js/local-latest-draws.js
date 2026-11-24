(()=>{'use strict';
const $=id=>document.getElementById(id),S=BetStats,H=ZodiacHistory;
const read=key=>JSON.parse(localStorage.getItem(key)||'null');
const el=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
function render(){try{
 const cache=read(S.drawKey)||{},historyCache=read(H.cacheKey),history=H.merge(Array.isArray(historyCache?.records)?historyCache.records:[],H.fromMainHistory(read('Histroymodule')).records);
 const selectedDate=$('ledgerDate').value;
 $('localLatestDraws').replaceChildren();
 for(const [pool,name] of Object.entries(S.pools)){
  const poolHistory=history.filter(r=>r.pool===pool).sort((a,b)=>b.year-a.year||Number(b.issue)-Number(a.issue));
  const saved=poolHistory[0],matched=poolHistory.find(r=>r.date===selectedDate);
  const previous=pool==='xianggang'&&!matched&&S.validDate(selectedDate)?poolHistory.filter(r=>r.date<selectedDate).sort((a,b)=>b.date.localeCompare(a.date)||b.year-a.year||Number(b.issue)-Number(a.issue))[0]:null;
  const cached=S.latestDraw(cache,pool);
  // 主页面获取开奖保存的完整结果优先；历史已越过缓存的下一期开奖日期时采用历史。
  const useHistory=saved&&(!cached||(cached.nextDate&&saved.date>=cached.nextDate));
  const draw=matched || previous || (useHistory?saved:cached||saved);
  const row=el('div','', 'localLatestRow');
  row.append(el('span',name,'localLatestMeta'));
  if(draw){
   const sameHistory=matched || previous || (saved&&String(saved.issue)===String(draw.issue)?saved:null);
   const year=sameHistory?.year || Number(S.today().slice(0,4));
   const time=sameHistory?.date || draw.date || '—';
   row.children[0].append(el('small',time+' · 第'+draw.issue+'期','localLatestLabel'));
   draw.numbers.forEach((number,index)=>{
    if(index===6)row.append(el('span','＋','localLatestLabel'));
    const ball=el('span',String(number).padStart(2,'0'),'localLatestBall wave-'+S.wave(number)+(index===6?' is-special':''));
    const animal=S.zodiac(number,year);
    ball.append(el('small',animal,'localLatestAnimal'));
    ball.title=(index===6?'特码':'平码')+' '+String(number).padStart(2,'0')+' '+animal;row.append(ball);
   });
  }else row.append(el('span','—','localLatestLabel'));
  $('localLatestDraws').append(row);
 }
 if(!$('refreshDraws').disabled){$('fetchStatus').className='';$('fetchStatus').textContent='';}
}catch(error){$('fetchStatus').className='error';$('fetchStatus').textContent='读取软件开奖失败：'+error.message;}}
window.addEventListener('storage',e=>{if(e.key===null||[S.drawKey,'Histroymodule',H.cacheKey].includes(e.key))render();});
$('ledgerDate').addEventListener('change',render);$('todayButton').addEventListener('click',render);
window.addEventListener('focus',render);window.addEventListener('bet-local-draws-read',render);window.addEventListener('bet-draws-updated',render);
let pending=null;
$('refreshDraws').addEventListener('click',()=>{
 if(pending)return;
 const button=$('refreshDraws');button.disabled=true;$('fetchStatus').className='';$('fetchStatus').textContent='读取中…';
 const frame=document.createElement('iframe');frame.hidden=true;frame.title='主页开奖同步';
 const finish=errors=>{
  clearTimeout(pending.timer);window.removeEventListener('message',receive);pending=null;frame.remove();button.disabled=false;
  window.dispatchEvent(new Event('bet-local-draws-read'));render();
  $('fetchStatus').className=errors.length?'error':'';$('fetchStatus').textContent=errors.length?'读取失败：'+errors.join('；'):'';
 };
 const receive=event=>{if(event.origin===location.origin&&event.source===frame.contentWindow&&event.data?.type==='numtonum-main-draw-complete')finish(Array.isArray(event.data.errors)?event.data.errors:['主页返回格式异常']);};
 window.addEventListener('message',receive);pending={timer:setTimeout(()=>finish(['主页获取超时，请在主页面检查数据线路']),180000)};
 frame.src='index.html?lotteryBridge=1';document.body.append(frame);
});
render();})();
