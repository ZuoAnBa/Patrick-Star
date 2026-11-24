(function(root){'use strict';
function plan(data){
 if(!data?.blocks?.length)throw Error('当前没有可复制的分段数据');
 const names=data.names.map((name,i)=>({name,i})).filter(({name})=>data.showOpposites||!['小','双','野兽','合小','合双'].includes(name));
 const commands=[],pad=20,labelWidth=110,theoryWidth=130,colWidth=170,width=Math.max(880,pad*2+labelWidth+theoryWidth+data.blocks.length*colWidth);
 const text=(text,x,y,size=14,color='#20344b',bold=false)=>commands.push({kind:'text',text:String(text),x,y,size,color,bold});
 const rect=(x,y,width,height,fill='#ffffff',stroke='#dce4ef')=>commands.push({kind:'rect',x,y,width,height,fill,stroke});
 const pct=(hits,count)=>(100*hits/count).toFixed(1)+'%';
 text(data.pool+' · '+data.year+'年特码分段开出率',pad,18,22,undefined,true);
 text('每'+data.step+'期分段 · 软件历史截至 '+data.latest.date+' 第'+data.latest.issue+'期',pad,52,13,'#62758a');
 let y=82;rect(pad,y,labelWidth,88,'#edf3fb');rect(pad+labelWidth,y,theoryWidth,88,'#edf3fb');
 text('特码条件',pad+10,y+15,15,undefined,true);text(data.year+'理论基准',pad+labelWidth+10,y+15,14,undefined,true);
 data.blocks.forEach((b,i)=>{const x=pad+labelWidth+theoryWidth+i*colWidth;rect(x,y,colWidth,88,'#edf3fb');text(b.label,x+10,y+9,14,undefined,true);text(b.count+'期'+(b.partial?' · 未满或缺期':''),x+10,y+32,12,'#62758a');text(b.from,x+10,y+51,12,'#62758a');text('至 '+b.to,x+10,y+67,12,'#62758a');});
 y+=88;
 for(const {name,i} of names){rect(pad,y,labelWidth,48);text(name,pad+10,y+15,15,undefined,true);rect(pad+labelWidth,y,theoryWidth,48);text(pct(data.theory[i],49),pad+labelWidth+10,y+15,14,'#62758a');data.blocks.forEach((b,j)=>{const x=pad+labelWidth+theoryWidth+j*colWidth;rect(x,y,colWidth,48);text(pct(b.hits[i],b.count),x+10,y+5,16,undefined,true);text(b.hits[i]+'次 / '+b.count+'期',x+10,y+28,12,'#62758a');});y+=48;}
 text('来源：软件已保存历史；按当年实际期号正序分段。',pad,y+14,12,'#62758a');
 text('历史开出率不是下一期预测概率；本图仅含开出率，不含收益回测。',pad,y+35,12,'#62758a');
 return {width,height:y+74,commands};
}
const api={plan};if(typeof module==='object'&&module.exports)module.exports=api;else root.CategoryFrequencyImage=api;
})(typeof globalThis!=='undefined'?globalThis:this);
