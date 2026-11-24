(function(root){
    'use strict';
    const ink='#20344b',red='#bc2836',muted='#62758a',amber='#976020';
    const money=value=>Number(value).toLocaleString('zh-CN',{maximumFractionDigits:2});
    const font=(size,bold)=>`${bold ? 'bold ' : ''}${size}px "Microsoft YaHei",system-ui,sans-serif`;
    const estimate=(text,size)=>Array.from(text).reduce((sum,c)=>sum+size*(c.charCodeAt(0)>255 ? 1 : .6),0);
    function wrap(text,width,size,measure=estimate){
        const lines=[];
        for(const paragraph of String(text).split(/\r?\n/)){
            let line='';
            for(const char of paragraph){
                if(line && measure(line+char,size)>width){lines.push(line);line='';}
                line+=char;
            }
            lines.push(line);
        }
        return lines;
    }
    function builder(width,measure){
        const commands=[];
        const rect=(x,y,width,height,fill,stroke)=>commands.push({kind:'rect',x,y,width,height,fill,stroke});
        const text=(value,x,y,size=16,color=ink,bold=false)=>commands.push({kind:'text',text:String(value),x,y,size,color,bold});
        const paragraph=(value,x,y,maxWidth,size=16,color=ink,bold=false)=>{
            const lines=wrap(value,maxWidth,size,measure);
            for(const line of lines){text(line,x,y,size,color,bold);y+=size+7;}
            return y;
        };
        return {commands,rect,text,paragraph,width};
    }
    function tokens(cell,key,total=false){
        if(!cell)return [];
        const result=[{text:money(total ? cell.total : cell.amount),color:ink}];
        const payout=['combo','link','single'].includes(key);
        if(payout && cell.payout>0)result.push({text:'赔'+money(cell.payout),color:red});
        if(!payout && cell.knownHitAmount>0)result.push({text:'中'+money(cell.knownHitAmount),color:red});
        if(cell.pending)result.push({text:'待开奖',color:amber});
        else if(payout && cell.payout===null)result.push({text:'待核算',color:amber});
        return result;
    }
    function notebookPlan(book,title,measure=estimate,finance=null){
        const b=builder(Math.max(880,book.columns.length*175+40),measure),pad=20,width=b.width-40,colWidth=width/book.columns.length;
        let y=24;
        y=b.paragraph(title,pad,y,width,22,ink,true)+5;
        if(finance){
            const fields=[['应赔给别人（含本金）','payout'],['应返给别人（返水）','rebate'],['收单净盈亏','bankerProfit']];
            const gap=8,boxWidth=(width-gap*2)/3,height=fields.some(([,field])=>finance[field]===null) ? 98 : 80;
            fields.forEach(([label,field],index)=>{
                const x=pad+index*(boxWidth+gap),value=finance[field];
                b.rect(x,y,boxWidth,height,'#f4f7fb','#dce4ef');
                b.text(label,x+12,y+10,14,muted);
                b.text(value===null ? '待核算' : money(value)+' 元',x+12,y+36,23,value===null ? amber : field==='bankerProfit' ? value<0 ? red : '#237546' : ink,true);
                if(value===null && field!=='bankerProfit'){
                    const known=finance[field==='payout' ? 'knownPayout' : 'knownRebate'];
                    if(Number.isFinite(known))b.text('已知 '+money(known)+' 元',x+12,y+72,12,muted);
                }
            });y+=height+12;
        }
        y=b.paragraph('三、连、一肖“赔”为应赔（含本金、不含点水）；特“中”为命中本金。按最近一期对照。',pad,y,width,13,muted)+10;
        b.rect(pad,y,width,40,'#edf3fb','#dce4ef');
        book.columns.forEach((column,index)=>b.text(column.label,pad+index*colWidth+12,y+10,18,ink,true)); y+=40;
        function row(cells,total){
            const layouts=cells.map((cell,index)=>{
                const lines=[[]]; let used=0;
                for(const token of tokens(cell,book.columns[index].key,total)){
                    const size=measure(token.text,16)+10;
                    if(used && used+size>colWidth-20){lines.push([]);used=0;}
                    lines[lines.length-1].push({...token,offset:used});used+=size;
                }
                return lines;
            });
            const height=Math.max(34,Math.max(...layouts.map(lines=>lines.length))*24+12)+(total ? 20 : 0);
            layouts.forEach((lines,index)=>{
                const x=pad+index*colWidth;
                b.rect(x,y,colWidth,height,total ? '#f4f7fb' : '#ffffff','#dce4ef');
                if(total)b.text('合计',x+10,y+5,12,muted);
                lines.forEach((line,lineIndex)=>line.forEach(token=>b.text(token.text,x+10+token.offset,y+8+lineIndex*24+(total ? 18 : 0),16,token.color,total||token.color===red)));
            });y+=height;
        }
        for(const item of book.packedRows)row(item.cells,false);
        book.columns.forEach((column,index)=>{
            const x=pad+index*colWidth;
            b.rect(x,y,colWidth,114,'#f4f7fb','#dce4ef');
            b.text('合计',x+10,y+5,12,muted);
            b.text(money(column.total)+' − '+(column.rebate===null ? '待核算' : money(column.rebate)),x+10,y+25,16,ink,true);
            const payout='− '+(column.payout===null ? column.pending ? '待开奖' : '待核算' : money(column.payout));
            b.text(payout,x+colWidth-10-measure(payout,16),y+49,16,red,true);
            b.rect(x+10,y+75,colWidth-20,1,muted);
            const result=column.bankerProfit===null ? '待核算' : money(column.bankerProfit);
            b.text(result,x+colWidth-10-measure(result,17),y+84,17,column.bankerProfit===null ? amber : column.bankerProfit<0 ? red : '#237546',true);
        });
        y+=114;
        return {...b,height:y+20};
    }
    function sourcePlan(data,measure=estimate){
        const b=builder(800,measure),pad=20,width=760;
        let y=24;
        y=b.paragraph(data.title,pad,y,width,22,ink,true)+5;
        y=b.paragraph(data.meta,pad,y,width,14,muted)+5;
        y=b.paragraph(data.summary,pad,y,width,16)+10;
        y=b.paragraph('命中项目（本单有效记录）',pad,y,width,17,ink,true)+5;
        if(!data.winners.length)y=b.paragraph(data.pending ? '暂无已知命中，部分注单待开奖。' : '本单未命中。',pad,y,width,14,muted)+5;
        for(const winner of data.winners){
            const start=y,index=b.commands.length;
            y=b.paragraph(winner.title,pad+10,y+8,width-20,15,red,true);
            y=b.paragraph(winner.summary,pad+10,y,width-20,14);
            for(const group of winner.groups)y=b.paragraph(group,pad+10,y,width-20,14,red);
            y+=5;
            b.commands.splice(index,0,{kind:'rect',x:pad,y:start,width,height:y-start,fill:'#fff7f7',stroke:'#efc5c9'}); y+=8;
        }
        y=b.paragraph('原文（高亮行有命中，具体玩法以上方明细为准；按最近一期对照）',pad,y,width,13,muted)+6;
        const winning=new Set(data.winningLineNumbers);
        String(data.text || '此记录未保留录入文字。').split(/\r?\n/).forEach((line,index)=>{
            const lines=wrap(line,width-20,16,measure),height=lines.length*23+8;
            b.rect(pad,y,width,height,winning.has(index+1) ? '#ffe3e6' : '#f4f7fb');
            lines.forEach((part,i)=>b.text(part,pad+10,y+4+i*23,16,winning.has(index+1) ? red : ink,winning.has(index+1)));y+=height;
        });
        return {...b,height:y+20};
    }
    function pngBlob(makePlan,env=root){
        return new Promise((resolve,reject)=>{
            try{
                const canvas=env.document.createElement('canvas'),context=canvas.getContext('2d');
                if(!context)throw new Error('浏览器无法生成图片');
                const measure=(text,size)=>{context.font=font(size,false);return context.measureText(text).width;};
                const plan=makePlan(measure),scale=Math.min(2,16384/Math.max(plan.width,plan.height),Math.sqrt(16000000/(plan.width*plan.height)));
                if(!Number.isFinite(scale)||scale<1)throw new Error('记录太多，图片尺寸超出限制，请按奖池分开复制');
                canvas.width=Math.ceil(plan.width*scale);canvas.height=Math.ceil(plan.height*scale);
                context.scale(scale,scale);context.fillStyle='#ffffff';context.fillRect(0,0,plan.width,plan.height);context.textBaseline='top';
                for(const command of plan.commands){
                    if(command.kind==='rect'){
                        context.fillStyle=command.fill;context.fillRect(command.x,command.y,command.width,command.height);
                        if(command.stroke){context.strokeStyle=command.stroke;context.strokeRect(command.x,command.y,command.width,command.height);}
                    }else{
                        context.font=font(command.size,command.bold);context.fillStyle=command.color;context.fillText(command.text,command.x,command.y);
                    }
                }
                canvas.toBlob(blob=>blob ? resolve(blob) : reject(new Error('生成图片失败，请重试')),'image/png');
            }catch(error){reject(error);}
        });
    }
    async function copyPng(makePlan,env=root){
        const blobPromise=pngBlob(makePlan,env);blobPromise.catch(()=>{});
        let reason='unsupported';
        if(env.isSecureContext===false)reason='insecure';
        else if(env.navigator?.clipboard?.write && env.ClipboardItem){
            try{
                // 在点击事件内立即发起写入；图片编码通过Promise提供，保留移动端的用户手势。
                await env.navigator.clipboard.write([new env.ClipboardItem({'image/png':blobPromise})]);
                return {copied:true,blob:await blobPromise};
            }catch(error){reason=error.name==='NotAllowedError' ? 'denied' : 'unsupported';}
        }
        return {copied:false,blob:await blobPromise,reason};
    }
    const api={wrap,tokens,notebookPlan,sourcePlan,pngBlob,copyPng};
    if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BetReceiptImage=api;
})(typeof globalThis!=='undefined' ? globalThis : this);
