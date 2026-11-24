(()=>{'use strict';
const el = id => document.getElementById(id);

        let zodiacNumbers = {};
        const selectedZodiacs = new Set();

        const dailyPoolConfig = {
            "新澳": { pool:"newao", strategy:"cold60", method:"近60期低频排序" },
            "老澳": { pool:"oldao", strategy:"exp120", method:"120期衰减频率" },
            "香港": { pool:"xianggang", strategy:"longHot", method:"长期频率排序" }
        };
        let pools = {}, localHistory = [], headSelectionKey = '', headSelectionManual = false;
        const selectedYear = () => Number(el("year").value) || Number(BetStats.today().slice(0,4));
        const recoveryStoreKey = "daily24Recovery-v1";
        const recoveryBaseCents = 2000;
        const recoveryNumberCount = 24;
        const recoveryGrossMultiple = 47;
        const redWave = new Set([1,2,7,8,12,13,18,19,23,24,29,30,34,35,40,45,46]);
        const greenWave = new Set([5,6,11,16,17,21,22,27,28,32,33,38,39,43,44,49]);
        const animalOrder = ["马","蛇","龙","兔","虎","牛","鼠","猪","狗","鸡","猴","羊"];

        function money(value) {
            const sign = value > 0 ? "+" : "";
            return sign + value.toFixed(2) + "元";
        }

        function localDateKey() {
            const now = new Date();
            return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        }

        function loadRecoveryState() {
            const empty = { "新澳": [], "老澳": [], "香港": [] };
            try {
                const saved = JSON.parse(localStorage.getItem(recoveryStoreKey) || "null");
                if (!saved) return empty;
                for (const poolName of Object.keys(empty)) {
                    if (!Array.isArray(saved[poolName])) saved[poolName] = [];
                }
                return saved;
            } catch {
                return empty;
            }
        }

        let recoveryState = loadRecoveryState();

        function recoveryLevelFromRecords(records) {
            let level = 1;
            for (const record of records) {
                level = record.result === "未中" ? level + 1 : Math.max(1, level - 1);
            }
            return level;
        }

        function recoveryStakeAtLevel(level) {
            let cents = recoveryBaseCents;
            for (let index = 1; index < level; index++) {
                cents = Math.ceil(cents * recoveryNumberCount / (recoveryGrossMultiple - recoveryNumberCount));
            }
            return cents;
        }

        function formatCents(cents, signed = false) {
            const prefix = signed && cents > 0 ? "+" : "";
            return prefix + (cents / 100).toFixed(2) + "元";
        }

        function saveRecoveryState() {
            localStorage.setItem(recoveryStoreKey, JSON.stringify(recoveryState));
        }

        function renderRecovery() {
            const poolName = el("recoveryPool").value;
            const records = recoveryState[poolName] || [];
            const level = recoveryLevelFromRecords(records);
            const stakeCents = recoveryStakeAtLevel(level);
            const totalCents = stakeCents * recoveryNumberCount;
            const hitProfitCents = stakeCents * (recoveryGrossMultiple - recoveryNumberCount);
            const cumulativeCents = records.reduce((sum, record) => sum + record.profitCents, 0);

            el("recoveryLevel").textContent = `第${level}档`;
            el("recoveryStake").textContent = formatCents(stakeCents);
            el("recoveryTotal").textContent = formatCents(totalCents);
            el("recoveryHitProfit").textContent = formatCents(hitProfitCents, true);
            el("recoveryCumulative").textContent = formatCents(cumulativeCents, true);
            el("recoveryCumulative").className = "value " + (cumulativeCents >= 0 ? "positive" : "negative");
            el("undoRecovery").disabled = records.length === 0;

            if (level === 1) {
                el("recoveryRule").innerHTML = `当前为基础档：24个号码每个20元，总下注480元。命中净赚460元，未中亏480元。`;
            } else {
                const previousStake = recoveryStakeAtLevel(level - 1);
                const previousLoss = previousStake * recoveryNumberCount;
                el("recoveryRule").innerHTML = `上一档未中损失 ${formatCents(previousLoss)}。本档每码 ${formatCents(stakeCents)}，若命中净赚 ${formatCents(hitProfitCents)}，可以补回上一期损失；命中后下一期退回第${level - 1}档。`;
            }

            const visible = records.slice(-10).reverse();
            el("recoveryRows").innerHTML = visible.length ? visible.map(record => `
                <tr>
                    <td>${record.time}</td><td>${record.result}</td><td>第${record.level}档</td>
                    <td class="number-cell">${formatCents(record.stakeCents)}</td>
                    <td class="number-cell">${formatCents(record.totalCents)}</td>
                    <td class="number-cell ${record.profitCents >= 0 ? "positive" : "negative"}">${formatCents(record.profitCents, true)}</td>
                </tr>`).join("") : `<tr><td colspan="6" class="empty-history">还没有记录</td></tr>`;
        }

        function recordRecoveryResult(isWin) {
            const poolName = el("recoveryPool").value;
            const records = recoveryState[poolName];
            const level = recoveryLevelFromRecords(records);
            const stakeCents = recoveryStakeAtLevel(level);
            const totalCents = stakeCents * recoveryNumberCount;
            const profitCents = isWin
                ? stakeCents * (recoveryGrossMultiple - recoveryNumberCount)
                : -totalCents;
            records.push({
                time: new Date().toLocaleString("zh-CN", { hour12: false }),
                result: isWin ? "命中" : "未中",
                level, stakeCents, totalCents, profitCents
            });
            saveRecoveryState();
            renderRecovery();
        }

        function animalFor(number, year = 2026) {
            const offset = 2026 - year;
            return animalOrder[((number - 1 + offset) % 12 + 12) % 12];
        }

        function waveClass(number) {
            if (redWave.has(number)) return "wave-red";
            if (greenWave.has(number)) return "wave-green";
            return "wave-blue";
        }

        function renderDailyPredictions(results, cached = false) {
            const cards = Object.entries(dailyPoolConfig).map(([poolName, config]) => {
                const result = results[poolName];
                if (!result || result.error) {
                    return `<div class="prediction-card"><h3>${poolName}</h3><p class="status">软件历史：${result?.error || "没有数据"}</p></div>`;
                }
                const numberHtml = result.numbers.map(number =>
                    `<div class="pick-number ${waveClass(number)}"><strong>${String(number).padStart(2, "0")}</strong><small>${animalFor(number, result.year)}</small></div>`
                ).join("");
                return `<article class="prediction-card">
                    <h3>${poolName}<span>24/49 · 48.98%</span></h3>
                    <div class="prediction-numbers">${numberHtml}</div>
                    <p class="prediction-meta">规则：${config.method}</p>
                    <p class="prediction-meta">${result.year}年第${result.issue}期之后的排序${result.short?" · 少于120期，仅展示低样本排序":""}</p>
                    <p class="prediction-meta">最新数据：${result.latestDate || "日期未知"}，共 ${result.sample.toLocaleString("zh-CN")} 期</p>
                </article>`;
            }).join("");
            el("predictionGrid").innerHTML = cards;
            const time = new Date(results.generatedAt || Date.now()).toLocaleString("zh-CN", { hour12: false });
            el("predictionStatus").className = "prediction-status";
            el("predictionStatus").textContent = `已读取软件历史（截至所选年份），计算时间：${time}`;
        }

        function updateDailyPredictions() {
            try {
                const cached=JSON.parse(localStorage.getItem(ZodiacHistory.cacheKey)||"null");
                localHistory=ZodiacHistory.merge(Array.isArray(cached?.records)?cached.records:[],ZodiacHistory.fromMainHistory(JSON.parse(localStorage.getItem("Histroymodule")||"null")).records);
                const year=selectedYear(),results={generatedAt:Date.now()};
                for(const [name,config] of Object.entries(dailyPoolConfig)){
                    pools[name]=ProbabilityStats.report(localHistory,config.pool,year);
                    const history=localHistory.filter(r=>r.pool===config.pool&&r.year<=year).sort((a,b)=>a.year-b.year||Number(a.issue)-Number(b.issue));
                    const latest=history.at(-1);
                    results[name]=latest?{numbers:ProbabilityStats.rank(history,config.strategy),sample:history.length,latestDate:latest.date,year:latest.year,issue:latest.issue,short:history.length<120}:{error:"暂无软件历史"};
                }
                zodiacNumbers=Object.fromEntries([..."鼠牛虎兔龙蛇马羊猴鸡狗猪"].map(animal=>[animal,BetSlip.zodiacNumbers(animal,year)]));
                selectedZodiacs.clear();renderZodiacs();setNumberCount(el("numberCount").value||10);
                el("zodiacYearLabel").textContent="按 "+year+" 年生肖选择号码";
                el("backtestYearLabel").textContent=year+" 年24个特码策略逐期回测";
                renderDailyPredictions(results);
                render(BetStats.pools[el("pool").value]);
            } catch(error) {
                el("predictionStatus").className="prediction-status error";
                el("predictionStatus").textContent="软件历史读取失败："+error.message;
                for(const id of ["predictionGrid","candidates","chart","backtestRows","correlationRows","categoryNotes","range","intervalNote"])el(id).replaceChildren();
                for(const id of ["sample","chiP","logLoss"])el(id).textContent="—";
                el("specialHeadSummary").textContent="软件历史读取失败，暂无头数统计";
                el("specialHeadLatest").textContent="";
                el("specialHeadCards").replaceChildren();el("specialHeadTable").replaceChildren();
                el("headReplaySummary").textContent="软件历史读取失败，暂无回测结果";
                for(const id of ["headReplayComparison","headReplayMetrics","headReplayHeads","headReplayDetails","headReplayLevels"])el(id).replaceChildren();
                el("headWindowSummary").textContent="软件历史读取失败，暂无窗口验证结果";
                for(const id of ["headWindowValidation","headWindowTrain","headWindowDetails"])el(id).replaceChildren();
            }
        }

        function setNumberCount(value, clearZodiac = true) {
            const count = Math.max(1, Math.min(49, Math.round(Number(value) || 1)));
            el("numberCount").value = count;
            el("numberCountInput").value = count;
            el("numberCountText").textContent = count;
            if (clearZodiac) {
                selectedZodiacs.clear();
                document.querySelectorAll(".zodiac").forEach(button => button.classList.remove("selected"));
                el("zodiacSummary").textContent = "固定选择 " + count + " 个不同号码。";
            }
            updateCalculator();
        }

        function updateCalculator() {
            const count = Number(el("numberCount").value);
            const stake = Math.max(0.01, Number(el("stakePerNumber").value) || 1);
            const returnMultiple = el("payoutMode").value === "gross" ? 47 : 48;
            const total = count * stake;
            const hitNet = returnMultiple * stake - total;
            const missNet = -total;
            const hitChance = count / 49;
            const profitChance = hitNet > 0 ? hitChance : 0;
            const expected = hitChance * hitNet + (1 - hitChance) * missNet;
            const expectedRate = expected / total * 100;

            el("profitProbability").textContent = (profitChance * 100).toFixed(2) + "%";
            el("totalStake").textContent = total.toFixed(2) + "元";
            el("hitProfit").textContent = money(hitNet);
            el("missLoss").textContent = money(missNet);
            el("expectedProfit").textContent = money(expected);
            el("lossRate").textContent = expectedRate.toFixed(2) + "%";
            el("hitProfit").className = "value " + (hitNet > 0 ? "positive" : "negative");

            const uncovered = 49 - count;
            if (hitNet > 0) {
                el("calcExplain").innerHTML = `覆盖 ${count} 个号码时，本期有 <strong>${count}/49</strong> 的机会净盈利 ${money(hitNet)}；另外 ${uncovered}/49 的情况会损失 ${total.toFixed(2)} 元。提高命中率只是把收益变小、把少数失败变成大亏，不能消除负期望。`;
            } else {
                el("calcExplain").innerHTML = `覆盖 ${count} 个号码时，即使中奖也为 ${money(hitNet)}，所以真正盈利概率是 0。不要把“必中奖”误当成“必盈利”。`;
            }
        }

        function renderZodiacs() {
            el("zodiacGrid").innerHTML = Object.entries(zodiacNumbers).map(([animal, numbers]) =>
                `<button type="button" class="zodiac" data-animal="${animal}">${animal}（${numbers.length}码）</button>`
            ).join("") + `<button type="button" class="clear-zodiac">清空</button>`;

            el("zodiacGrid").onclick = event => {
                const button = event.target.closest("button");
                if (!button) return;
                if (button.classList.contains("clear-zodiac")) {
                    selectedZodiacs.clear();
                    document.querySelectorAll(".zodiac").forEach(item => item.classList.remove("selected"));
                    el("zodiacSummary").textContent = "尚未选择生肖。";
                    setNumberCount(1, false);
                    return;
                }
                const animal = button.dataset.animal;
                if (!animal) return;
                if (selectedZodiacs.has(animal)) {
                    selectedZodiacs.delete(animal);
                    button.classList.remove("selected");
                } else {
                    selectedZodiacs.add(animal);
                    button.classList.add("selected");
                }

                const numbers = [...new Set([...selectedZodiacs].flatMap(item => zodiacNumbers[item]))].sort((a, b) => a - b);
                if (numbers.length === 0) {
                    el("zodiacSummary").textContent = "尚未选择生肖。";
                    setNumberCount(1, false);
                } else {
                    setNumberCount(numbers.length, false);
                    el("zodiacSummary").textContent = `已选：${[...selectedZodiacs].join("、")}；共 ${numbers.length} 个号码：${numbers.join("、")}`;
                }
            };
        }

        function renderHeadTransitions() {
            const data = pools[BetStats.pools[el("pool").value]].headTransitions;
            const key = data.pool + ':' + data.year;
            if (headSelectionKey !== key) headSelectionManual = false;
            if (!headSelectionManual) el("previousSpecialHead").value = String(data.latest?.head ?? 0);
            headSelectionKey = key;
            const selected = Number(el("previousSpecialHead").value), row = data.rows[selected];
            const pct = value => value === null ? '—' : (value * 100).toFixed(2) + '%';
            el("specialHeadLatest").textContent = data.latest
                ? `所选年份最新：${data.latest.date} · 第${data.latest.issue}期 · 特码${String(data.latest.number).padStart(2,'0')}（${data.latest.head}头）`
                : '所选年份暂无软件历史';
            el("specialHeadSummary").textContent = `${BetStats.pools[data.pool]} ${data.year}年 · ${data.count}期记录 / ${data.pairs}对相邻开奖 · 上期开${selected}头后有下期开奖的样本${row.total}次` +
                (data.skippedGaps ? ` · 跳过${data.skippedGaps}处期号缺口` : '') + (row.total ? '' : ' · 暂无可计算样本');
            el("specialHeadCards").innerHTML = row.rates.map((rate,head) => `<div class="head-transition-card"><span>下期开${head}头</span><strong>${pct(rate)}</strong><small>${row.counts[head]}次 / ${row.total}次</small><small>随机基准 ${pct(data.baseline[head])}</small></div>`).join('');
            el("specialHeadTable").innerHTML = `<table><thead><tr><th scope="col">上期 → 下期</th>${data.baseline.map((_,head)=>`<th scope="col">${head}头</th>`).join('')}<th scope="col">有效样本</th></tr></thead><tbody>` +
                data.rows.map(r=>`<tr${r.head===selected?' class="head-transition-selected"':''}><th scope="row">上期开${r.head}头</th>${r.rates.map((rate,head)=>`<td><strong>${pct(rate)}</strong><small>${r.counts[head]}次 / ${r.total}次</small></td>`).join('')}<td>${r.total}次</td></tr>`).join('') +
                `<tr><th scope="row">随机理论基准</th>${data.baseline.map(rate=>`<td>${pct(rate)}</td>`).join('')}<td>49码</td></tr></tbody></table>`;
        }

        function renderHeadReplayComparison(pool) {
            const fmt = n => n.toLocaleString('zh-CN',{maximumFractionDigits:2});
            const moneyCell = n => `<td class="${n<0?'negative':n>0?'positive':''}">${fmt(n)}</td>`;
            const results = pool.headReplays;
            el("headReplayComparison").innerHTML = '<table><thead><tr><th>选头方法</th><th>金额方式</th><th>下注期数</th><th>命中率</th><th>总下注</th><th>不含水盈亏</th><th>点水</th><th>含水盈亏</th><th>最高每号</th></tr></thead><tbody>' +
                results.map(r=>`<tr><th>概率${r.strategy==='low'?'最低':'最高'}的${r.headCount===3?'三个':'两个'}头</th><td>${r.stakeMode==='fixed'?'固定20元':'独立升退档 · 上限200元'}</td><td>${r.count}</td><td>${r.rate===null?'—':(r.rate*100).toFixed(2)+'%'}</td><td>${fmt(r.stake)}</td>${moneyCell(r.profit)}<td>${fmt(r.rebate)}</td>${moneyCell(r.net)}<td>${r.maxUnit}</td></tr>`).join('') + '</tbody></table>';
            const strategy=el("headReplayStrategy").value==='low'?'low':'high',stakeMode=el("headReplayStakeMode").value==='fixed'?'fixed':'ladder';
            const headCount=el("headReplayHeadCount").value==='3'?3:2;
            renderHeadReplay(results.find(r=>r.strategy===strategy&&r.stakeMode===stakeMode&&r.headCount===headCount));
        }

        function renderHeadReplay(data) {
            const fmt = n => n.toLocaleString('zh-CN',{maximumFractionDigits:2});
            const profitCell = n => `<td class="${n<0?'negative':n>0?'positive':''}">${fmt(n)}</td>`;
            el("headReplaySummary").textContent = `${BetStats.pools[data.pool]} ${data.year}年 · ${data.strategy==='low'?'低概率':'高概率'}${data.headCount===3?'三头':'两头'} · ${data.stakeMode==='fixed'?'每号固定20元':'独立升退档'} · 实际下注${data.count}期 · 命中${data.hits}期（${data.rate===null?'—':(data.rate*100).toFixed(2)+'%'}）` +
                (data.count?` · 第${data.firstIssue}—${data.lastIssue}期`:' · 暂无可下注样本') + ` · 观察${data.observations}期 / 缺上期跳过${data.skippedGaps}期`;
            el("headReplayMetrics").innerHTML = [['总下注',data.stake],['中奖返还（含本金）',data.payout],['盈亏（不含点水）',data.profit],['点水',data.rebate],['总盈亏（含点水）',data.net],['最高实际每号',data.maxUnit]].map(([label,value])=>`<div class="head-replay-metric"><span>${label}</span><strong class="${label.includes('盈亏')?(value<0?'negative':value>0?'positive':''):''}">${fmt(value)}元</strong></div>`).join('');
            el("headReplayHeads").innerHTML = '<table><thead><tr><th>独立头数</th><th>下注期数</th><th>命中期数</th><th>总下注</th><th>中奖返还</th><th>盈亏</th><th>点水</th><th>含水盈亏</th><th>最高每号</th><th>保留档位金额</th></tr></thead><tbody>' +
                data.heads.map(h=>`<tr><th>${h.head}头（${h.head===0?9:10}码）</th><td>${h.count}</td><td>${h.hits}</td><td>${fmt(h.stake)}</td><td>${fmt(h.payout)}</td>${profitCell(h.profit)}<td>${fmt(h.rebate)}</td>${profitCell(h.net)}<td>${h.maxUnit}</td><td>${h.nextUnit}</td></tr>`).join('') + '</tbody></table>';
            el("headReplayDetails").innerHTML = '<table><thead><tr><th>期号 / 日期</th><th>上期特码</th><th>参考样本</th><th>所选头 · 历史比例 · 每号金额</th><th>实际特码</th><th>总下注</th><th>中奖返还</th><th>本期盈亏</th><th>累计盈亏</th><th>累计含水盈亏</th></tr></thead><tbody>' +
                data.details.map(d=>`<tr><th>第${d.issue}期<small>${d.date}</small></th><td>${d.previousNumber===null?'—':String(d.previousNumber).padStart(2,'0')+'（'+d.previousHead+'头）'}</td><td>${d.sample}次</td><td>${d.bets.length?d.bets.map(b=>`${b.head}头 · ${(b.rate*100).toFixed(2)}% · 各${b.unit}元${b.hit?' · 中':''}<small>结算后保留每号${b.nextUnit}元</small>`).join('<br>'):d.status==='gap'?'缺少上一期，跳过':'无转移样本，观察'}</td><td>${String(d.number).padStart(2,'0')}（${d.actualHead}头）</td><td>${fmt(d.stake)}</td><td>${fmt(d.payout)}</td>${profitCell(d.profit)}${profitCell(d.cumulativeProfit)}${profitCell(d.cumulativeNet)}</tr>`).join('') + '</tbody></table>';
            el("headReplayLevels").textContent = data.stakeMode==='fixed'?'每期每号固定20元，输赢均保持20元。':data.levels.join(' → ') + '元；到200元后未中仍保持200元，命中退回上一档。';
        }

        function renderHeadWindowStudy(data) {
            const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2}),pct=n=>n===null?'—':(n*100).toFixed(2)+'%';
            const label=r=>`${r.window?'近'+r.window+'期':'全年累计'} · ${r.strategy==='low'?'低':'高'}概率 · ${r.headCount}头`;
            const cell=n=>`<td class="${n<0?'negative':n>0?'positive':''}">${fmt(n)}</td>`;
            const columns='<th>实际下注</th><th>命中率</th><th>随机覆盖基准</th><th>总下注</th><th>不含水盈亏</th><th>点水</th><th>含水盈亏</th><th>最长连续未中</th><th>最大回撤</th>';
            const cells=s=>`<td>${s.count}期</td><td>${pct(s.rate)}</td><td>${pct(s.baselineRate)}</td><td>${fmt(s.stake)}</td>${cell(s.profit)}<td>${fmt(s.rebate)}</td>${cell(s.net)}<td>${s.maxLossRun}期</td><td>${fmt(s.maxDrawdown)}</td>`;
            for(const id of ["headWindowValidation","headWindowTrain","headWindowDetails"])el(id).replaceChildren();
            if(!data.rows.length){el("headWindowSummary").textContent=`${BetStats.pools[data.pool]} ${data.year}年 · 现有${data.count}条历史，至少30条后进行70/30划分与筛选。`;return;}
            el("headWindowTrain").innerHTML='<table><thead><tr><th>训练段组合</th>'+columns+'<th>筛选状态</th></tr></thead><tbody>'+data.rows.map(r=>`<tr${r.id===data.selected?.id?' class="head-transition-selected"':''}><th>${label(r)}</th>${cells(r.train)}<td>${r.id===data.selected?.id?'训练入选':r.eligible?'参与比较':'训练下注不足20期'}</td></tr>`).join('')+'</tbody></table>';
            if(!data.selected){el("headWindowSummary").textContent=`${BetStats.pools[data.pool]} ${data.year}年 · 训练段第${data.trainRange.from}—${data.trainRange.to}期，尚无组合实际下注达到20期，暂不选方法。`;return;}
            const chosen=data.selected;
            el("headWindowSummary").textContent=`${BetStats.pools[data.pool]} ${data.year}年 · 训练段第${data.trainRange.from}—${data.trainRange.to}期 / 验证段第${data.validationRange.from}—${data.validationRange.to}期 · 仅按训练成绩入选：${label(chosen)} · 验证含水盈亏${fmt(chosen.validation.net)}元`+(chosen.validation.count<10?' · 验证下注不足10期，样本不足':'');
            el("headWindowValidation").innerHTML='<table><thead><tr><th>入选方法对照</th>'+columns+'</tr></thead><tbody><tr><th>前70% · 训练</th>'+cells(chosen.train)+'</tr><tr><th>后30% · 验证</th>'+cells(chosen.validation)+'</tr></tbody></table>';
            let balance=0;
            el("headWindowDetails").innerHTML='<table><thead><tr><th>验证期号 / 日期</th><th>上期头数</th><th>当时参考样本</th><th>所选头 / 每号20元</th><th>实际特码</th><th>总下注</th><th>返还</th><th>本期盈亏</th><th>验证段累计含水盈亏</th></tr></thead><tbody>'+data.validationDetails.map(d=>{
                balance+=Math.round((d.profit+d.rebate)*100);
                return `<tr><th>第${d.issue}期<small>${d.date}</small></th><td>${d.previousHead===null?'—':d.previousHead+'头'}</td><td>${d.sample}次</td><td>${d.bets.length?d.bets.map(b=>`${b.head}头（${pct(b.rate)}）${b.hit?'中':''}`).join('、'):d.status==='gap'?'缺少上期，跳过':'无转移样本，观察'}</td><td>${String(d.number).padStart(2,'0')}</td><td>${fmt(d.stake)}</td><td>${fmt(d.payout)}</td>${cell(d.profit)}${cell(balance/100)}</tr>`;
            }).join('')+'</tbody></table>';
        }

        function render(poolName) {
            const pool = pools[poolName];
            renderHeadTransitions();
            renderHeadReplayComparison(pool);
            renderHeadWindowStudy(pool.headWindowStudy);
            el("sample").textContent = pool.sample.toLocaleString("zh-CN");
            el("chiP").textContent = (pool.chiP===null?"—":pool.chiP.toFixed(3));
            el("logLoss").textContent = (pool.logLoss===null?"—":(pool.logLoss>0?"+":"")+pool.logLoss.toFixed(3));
            el("poolName").textContent = poolName;
            el("judgePool").textContent = poolName;
            el("range").textContent = pool.range;
            el("intervalNote").textContent = pool.interval;

            el("candidates").innerHTML = (pool.sample?pool.candidates:[]).map(([number, probability]) => `
                <div class="candidate">
                    <div class="number">${String(number).padStart(2, "0")}</div>
                    <div class="probability">${probability.toFixed(2)}%</div>
                </div>`).join("");

            el("chart").innerHTML = pool.backtests.map(([label, rate]) => `
                <div class="bar-row">
                    <div class="bar-label">${label}</div>
                    <div class="track" title="${rate.toFixed(2)}%">
                        <div class="fill" style="width:${Math.min(rate, 100)}%"></div>
                        <div class="baseline" style="left:${pool.baseline*100}%" title="随机基准 ${(pool.baseline*100).toFixed(2)}%"></div>
                    </div>
                    <div class="bar-value">${rate.toFixed(2)}%</div>
                </div>`).join("");

            el("backtestRows").innerHTML = pool.backtests.map(([label, rate, hits, p]) => `
                <tr><td>${label}</td><td class="number-cell">${hits}</td><td class="number-cell">${rate.toFixed(2)}%</td><td class="number-cell">${p===null?"—":p.toFixed(3)}</td><td class="status">${p===null?"历史不足":p*pool.backtests.length<0.05?"校正后历史信号，仍需独立验证":"暂无校正后统计证据"}</td></tr>`).join("");

            el("correlationRows").innerHTML = pool.correlations.map(([years, value]) => `
                <tr><td>${years}</td><td class="number-cell">${value===null?"—":value.toFixed(3)}</td><td>${value===null?"频次无变化，无法计算":Math.abs(value)<0.2?"很弱":Math.abs(value)<0.4?"弱":"存在历史相关"}</td></tr>`).join("");

            el("categoryNotes").innerHTML = pool.notes.map(note => `<li>${note}</li>`).join("");
        }

        el("numberCount").addEventListener("input", event => setNumberCount(event.target.value));
        el("previousSpecialHead").addEventListener("change", () => { headSelectionManual = true; renderHeadTransitions(); });
        el("headReplayStrategy").addEventListener("change", () => renderHeadReplayComparison(pools[BetStats.pools[el("pool").value]]));
        el("headReplayStakeMode").addEventListener("change", () => renderHeadReplayComparison(pools[BetStats.pools[el("pool").value]]));
        el("headReplayHeadCount").addEventListener("change", () => renderHeadReplayComparison(pools[BetStats.pools[el("pool").value]]));
        el("numberCountInput").addEventListener("input", event => setNumberCount(event.target.value));
        el("stakePerNumber").addEventListener("input", updateCalculator);
        el("payoutMode").addEventListener("change", updateCalculator);
        el("refreshPrediction").addEventListener("click", () => el("reload").click());
        el("recoveryPool").addEventListener("change", renderRecovery);
        el("recordWin").addEventListener("click", () => recordRecoveryResult(true));
        el("recordLoss").addEventListener("click", () => recordRecoveryResult(false));
        el("undoRecovery").addEventListener("click", () => {
            const poolName = el("recoveryPool").value;
            recoveryState[poolName].pop();
            saveRecoveryState();
            renderRecovery();
        });
        document.querySelectorAll(".quick").forEach(button => {
            button.addEventListener("click", () => setNumberCount(button.dataset.count));
        });

        updateCalculator();
        renderRecovery();
        for(const id of ["pool","year","reload"])el(id).addEventListener(id==="reload"?"click":"change",updateDailyPredictions);
        window.addEventListener("storage",event=>{if(event.key===null||["Histroymodule",ZodiacHistory.cacheKey].includes(event.key))updateDailyPredictions();});
        window.addEventListener("focus",updateDailyPredictions);
        updateDailyPredictions();
})();
