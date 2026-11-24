(()=>{'use strict';let last='';const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
function render(){try{
 const raw=localStorage.getItem('Histroymodule'),report=NewaoHistoryAudit.inspect(JSON.parse(raw||'null'));
 $('newaoAudit').className='historyAudit '+(report.ok?'auditOk':'auditWarning');$('newaoAuditTitle').textContent=report.summary;
 $('newaoAuditMeta').textContent=report.latest+'。仅检查2026年，按1月1日第1期、每日一期核对；今天未开奖不算缺失。';
 const holder=$('newaoAuditDetails');holder.replaceChildren();
 if(report.issues.length){holder.append(el('summary','查看问题明细（'+report.issues.length+'项）'));const list=el('ul','');for(const item of report.issues)list.append(el('li',item.text));holder.append(list,el('p','可点击“更新”补齐历史；日期不符请先核对，检查不会自动修改数据。'));}holder.hidden=!report.issues.length;
 const signature=JSON.stringify(report);if(signature!==last){last=signature;console.groupCollapsed(report.summary);console.table(report.years);if(report.issues.length)console.table(report.issues.map(r=>({类型:r.type,问题:r.text})));console.groupEnd();}
}catch(error){$('newaoAudit').className='historyAudit auditWarning';$('newaoAuditTitle').textContent='新澳历史检查失败：'+error.message;$('newaoAuditMeta').textContent='原历史未修改，请核对软件保存的数据。';$('newaoAuditDetails').replaceChildren();console.warn('新澳历史检查失败',error);}}
window.addEventListener('DOMContentLoaded',render);window.addEventListener('newao-history-updated',render);window.addEventListener('storage',e=>{if(e.key===null||e.key==='Histroymodule')render();});window.addEventListener('focus',render);
})();
