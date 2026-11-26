(function (root) {
    "use strict";

    const pools = { 新: "newao", 新澳: "newao", 新奥: "newao", 老: "oldao", 老澳: "oldao", 香: "xianggang", 港: "xianggang", 香港: "xianggang" };
    const poolNames = { newao: "新澳", oldao: "老澳", xianggang: "香港" };
    const moneyPattern = "\\d+(?:\\.\\d{1,2})?";
    const summaryPattern = new RegExp("^(本次下注总金额|特码|特|三|连|肖|尾|平码|平|合计|总计|总额|总金额|总)[:：]?((?:" + moneyPattern + ")(?:[+×*xX](?:" + moneyPattern + "))*)(?:=(" + moneyPattern + "))?元?$");
    const amountPattern = new RegExp("^(.+?)各(" + moneyPattern + ")元?$");
    const animalChars = '鼠牛虎兔龙蛇马羊猴鸡狗猪';
    const animalSelectionPattern = '[' + animalChars + '](?:[-.,，、/\\s]*[' + animalChars + '])*';
    const typeNames = { special: '特码', regular: '平码', zodiacLink: '连肖', triple: '三中三', tripleTwo: '三中二', double: '二中二', specialPair: '特碰（不分方向）', specialPairAny: '复式特碰（不分方向）', singleZodiac: '平特肖（一肖）', tail: '尾数' };
    const combinationTypes = { 二中二:{type:'double',size:2}, 三中三:{type:'triple',size:3}, 三中二:{type:'tripleTwo',size:3} };
    const summaryTypes = { 特:['special'], 特码:['special'], 三:['triple','tripleTwo','double','specialPair','specialPairAny'], 连:['zodiacLink'], 肖:['singleZodiac'], 尾:['tail'], 平:['regular'], 平码:['regular'] };
    const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
    // 不使用正则后行断言，避免旧版 iPhone 在解析脚本时令整个 BetSlip 模块失效。
    function compactNonNumericSpaces(text) {
        return text.replace(/\s+/g, (space, offset) => space.length === 1 && /\d/.test(text.charAt(offset - 1)) && /\d/.test(text.charAt(offset + 1)) ? space : '');
    }
    function normalizeNumericPlay(text, pattern, replacement) {
        return text.replace(pattern, (match, offset) => /\d/.test(text.charAt(offset - 1)) ? match : replacement);
    }
    function splitPairSelections(text) {
        const parts = [], pattern = /[,，]?碰/g;
        let start = 0, match;
        while ((match = pattern.exec(text))) {
            if (text.charAt(match.index + match[0].length - 2) === '特') continue;
            parts.push(text.slice(start, match.index));
            start = pattern.lastIndex;
        }
        parts.push(text.slice(start));
        return parts;
    }
    function defaultZodiacYear() {
        return Number(new Intl.DateTimeFormat('en-US', {timeZone:'Asia/Shanghai',year:'numeric'}).format(new Date()));
    }
    function yearAnimal(year = defaultZodiacYear()) {
        return ['马','蛇','龙','兔','虎','牛','鼠','猪','狗','鸡','猴','羊'][((2026-year)%12+12)%12];
    }
    function accountCategory(type, values = [], year) {
        if (type === 'singleZodiac') return values[0] === yearAnimal(year) ? 'tail' : 'singleZodiac';
        if (type === 'tail') return Number(values[0]) === 0 ? 'singleZodiac' : 'tail';
        return type;
    }
    function zodiacNumbers(animal, year) {
        if (!Number.isInteger(year) || year < 1900 || year > 2200) throw new Error('请设置有效的生肖年份');
        const animals = ['马','蛇','龙','兔','虎','牛','鼠','猪','狗','鸡','猴','羊'];
        return Array.from({length:49}, (_, i) => i + 1).filter(n => animals[((n - 1 + 2026 - year) % 12 + 12) % 12] === animal);
    }
    const sizes = { 二:2, 三:3, 四:4, 五:5, 六:6, 七:7, 八:8, 九:9, 十:10, 十一:11, 十二:12 };
    function combinations(values, size) {
        if (!Number.isInteger(size) || size < 0 || size > values.length) throw new Error('候选数量不足或必带数量超过组合大小');
        const result = [];
        function walk(start, chosen) {
            if (chosen.length === size) { result.push(chosen.slice()); return; }
            for (let i = start; i <= values.length - (size - chosen.length); i++) {
                chosen.push(values[i]); walk(i + 1, chosen); chosen.pop();
            }
        }
        walk(0, []);
        return result;
    }
    function numericList(text) {
        text = text.replace(/\/+$/, '');
        if (!/^\d{1,2}(?:[-.,，、/\s]+\d{1,2})*$/.test(text)) throw new Error('请填写明确的01至49号码列表');
        return expand(text);
    }
    function combinationNumbers(text) {
        // 组合中的“头”仍是明确候选号码集合，不是固定一个号码，也不包含00。
        return text.includes('头') ? expand(text) : text.endsWith('尾') ? numberSelection(text) : numericList(text);
    }
    function numberSelection(text, allowRepeatedTails = false) {
        const tail = text.replace(/\/+尾$/, '尾').match(/^([0-9](?:[-.,，、/\s]+[0-9])*)尾$/);
        if (!tail) return numericList(text);
        const tails = tail[1].split(/[-.,，、/\s]+/).map(Number);
        if (new Set(tails).size !== tails.length && !allowRepeatedTails) throw new Error('选号存在重复尾数，请核对');
        const numbers = Array.from({length:49},(_,i)=>i+1);
        return tails.flatMap(tail => numbers.filter(number => number % 10 === tail)).sort((a,b)=>a-b);
    }
    function zodiacList(text) {
        const list = [...text.replace(/[-.,，、/\s]/g, '')];
        if (!list.length || list.some(value => !animalChars.includes(value))) throw new Error('生肖列表无法识别');
        if (new Set(list).size !== list.length) throw new Error('生肖列表存在重复，请核对');
        return list;
    }
    function groupedRow(type, label, groups, amount) {
        const unitCents = cents(amount);
        if (unitCents <= 0) throw new Error('每组金额须大于0');
        if (!groups.length || groups.length > 20000) throw new Error('组合数量须在1至20000组之间，请拆分录入');
        const subtotalCents = groups.length * unitCents;
        if (!Number.isSafeInteger(subtotalCents)) throw new Error('金额过大');
        return { type, label, groups, numbers: type === 'special' ? groups.map(group => group[0]) : [], unitCents, subtotalCents };
    }
    function specialRows(label, numbers, amount) {
        // 同号追加拆成独立层，每层号码不重复，沿用逐号累计、结算和删除逻辑。
        if (!numbers.length || numbers.length > 20000) throw new Error('号码计费项须在1至20000项之间，请拆分录入');
        const counts = new Map();
        numbers.forEach(number => counts.set(number, (counts.get(number) || 0) + 1));
        const rows = [];
        while (counts.size) {
            const layer = [...counts.keys()].sort((a,b) => a-b);
            const row = groupedRow('special', label + (rows.length ? '（同号追加）' : ''), layer.map(n => [n]), amount);
            if (rows.length) row.repeatAddOn = true;
            rows.push(row);
            for (const number of layer) {
                const left = counts.get(number) - 1;
                if (left) counts.set(number, left); else counts.delete(number);
            }
        }
        return rows;
    }
    function crossPair(first, second, amount, label) {
        const row = groupedRow('specialPair', label, first.flatMap(p => second.map(t => [p, t])), amount);
        // 两批数量相乘计费，交叉同号不列为有效组合。
        row.billedGroupCount = row.groups.length;
        row.overlapNumbers = first.filter(n => second.includes(n));
        row.groups = groupsFor(row);
        return row;
    }
    function normalizeShorthand(line) {
        // 手写合计在调用本函数前已经单独识别；注单里的“=”和“各数”都是单价分隔符。
        line = line.replace(/各数/g, '各').replace(/=/g, '各');
        line = line.replace(new RegExp('(十二|十一|[二三四五六七八九十]|[2-9]|1[012])(?:连肖|连|肖)(各)?(?=' + moneyPattern + ')','g'), '$1连肖各');
        line = line.replace(new RegExp('(三中三|三中二|二中二|特碰)(' + moneyPattern + ')(?=元?$)'), '$1各$2');
        line = line.replace(new RegExp('^((?:特码|特)\\d{1,2})\\((' + moneyPattern + ')\\)元?$'), '$1各$2');
        line = line.replace(new RegExp('各\\((' + moneyPattern + ')\\)(元?)', 'g'), '各$1$2');
        line = line.replace(/特串/g, '特碰');
        // 前置“复特碰号码各5”与后置“号码复特碰各5”同义，不改变两批相碰的计费。
        const leadingPair = line.match(new RegExp('^(?:复式|复)特碰([^各]+?)各(' + moneyPattern + ')元?(.*)$'));
        if (leadingPair) line = leadingPair[1] + '复特碰各' + leadingPair[2] + leadingPair[3];
        line = normalizeNumericPlay(line, /3中2/g, '三中二');
        line = normalizeNumericPlay(normalizeNumericPlay(line, /3中3/g, '三中三'), /2中2/g, '二中二');
        // 头数选组合已明确候选集合，省略“复”时也按其中两/三码组成不重复组合。
        const heads = '[0-4]头(?:[-.,，、/\\s]*[0-4]头)*';
        const tails = '[0-9](?:[-.,，、/\\s]+[0-9])*尾';
        const selectors = '(?:' + heads + '|' + tails + ')';
        line = line.replace(new RegExp('^(' + selectors + ')(三中三|三中二|二中二|特碰)(?=各)'), '$1复$2')
            .replace(new RegExp('^(三中三|三中二|二中二|特碰)(' + selectors + ')(?=各)'), '$2复$1');
        // 【】只包围明确的选号；多组括号由标题块逐组处理，不能去括号后混成复式。
        line = line.replace(/^【([\d\s.,，、/\-]+)】(?=(?:三中三|三中二|二中二)?各)/, '$1')
            .replace(/^(三中三|三中二|二中二)【([\d\s.,，、/\-]+)】(?=各)/, '$1$2');
        line = line.replace(/\s*(三中三|三中二|二中二)\s*/g, '$1');
        line = line.replace(/^平特尾([0-9])/, '$1尾');
        // 只把末尾横线后的金额转成“各”，不改写带“各”的负数或号码内部短横线。
        const price = line.match(new RegExp('^(.+?)([-—–]+)(' + moneyPattern + ')元?$'));
        if (price && !price[1].endsWith('各') && (/[—–]/.test(price[2]) || (price[2].length > 1 && /[\u4e00-\u9fff]/.test(price[1])))) {
            line = price[1] + '各' + price[3];
        }
        line = line.replace(/[—–]/g, '-');
        const decoratedLink = line.match(new RegExp('^(?:平特-*)?([' + animalChars + '\\-]+?)-*(复式|复)?-*(十二|十一|[二三四五六七八九十]|[2-9]|1[012])连(?:肖)?-*(各)-*(' + moneyPattern + ')元?$'));
        if (decoratedLink && !/各-/.test(line)) {
            line = decoratedLink[1].replace(/-/g,'') + (decoratedLink[2] || '') + decoratedLink[3] + '连肖各' + decoratedLink[5];
        }
        // 只清理复式/玩法之间的装饰横线，保留号码分隔符和“各”后的负号。
        line = line.replace(/-*(复式|复)-*(?=三中三|三中二|二中二)/g, '$1')
            .replace(/-+(?=三中三|三中二|二中二)/g, '')
            .replace(/(三中三|三中二|二中二)-+(?=各)/g, '$1');
        line = line.replace(new RegExp('^(?:平特肖|平特一肖|平肖|一肖|平)(' + animalSelectionPattern + ')(?=各|\\d)'), '$1一肖');
        // 用户确认“三友／三有”为3连肖；没写“各”时仅接受恰好一组，避免猜复式金额。
        const threeLink = line.match(new RegExp('^(' + animalSelectionPattern + ')(?:三友|三有|3友|3有)(各)?(?:\\((' + moneyPattern + ')\\)|(' + moneyPattern + '))元?$'));
        if (threeLink) {
            if (!threeLink[2] && zodiacList(threeLink[1]).length !== 3) throw new Error('三友／三有未写“各”时须恰好3个不同生肖；复式请明确写“各”');
            line = threeLink[1] + '三连肖各' + (threeLink[3] || threeLink[4]);
        }
        // 前置连肖：“三肖虎猴鸡100”“三连猴鸡兔各100”转换为同一套连肖规则。
        const trailingLink = line.match(new RegExp('^(' + animalSelectionPattern + ')(十二|十一|[二三四五六七八九十]|[2-9]|1[012])(?:连肖|连|肖)(' + moneyPattern + ')元?$'));
        if (trailingLink) {
            const size = sizes[trailingLink[2]] || Number(trailingLink[2]);
            if (zodiacList(trailingLink[1]).length !== size) throw new Error('后置连肖未写“各”时须恰好为一组，复式请明确写“各”或“复”');
            line = trailingLink[1] + trailingLink[2] + '连肖各' + trailingLink[3];
        }
        const leadingSelection='(?:'+animalSelectionPattern+'拖)?'+animalSelectionPattern+'(?:复式|复)?';
        const leadingLink=line.match(new RegExp('^(复式|复)?(十二|十一|[二三四五六七八九十]|[2-9]|1[012])(?:连肖|连|肖)('+leadingSelection+')(各)?('+moneyPattern+')元?$'));
        if(leadingLink){
            const selection=leadingLink[3],size=sizes[leadingLink[2]]||Number(leadingLink[2]);
            line=selection+(leadingLink[1]&&!/(?:复式|复)$/.test(selection)?'复':'')+leadingLink[2]+'连肖各'+leadingLink[5];
        }
        // “平特”在连肖简写中是前缀，不把它误当作仅平码的规则。
        if (/连(?:肖)?各/.test(line)) {
            line = line.replace(/^平特-*/, '');
            line = line.replace(/-*(十二|十一|[二三四五六七八九十]|\d{1,2})连(?:肖)?(?=各)/g, '$1连肖');
        }
        return line;
    }
    function parseLegacyLine(line, options) {
        const explicitFlatTail = /^平特尾/.test(line);
        const separateLinks = line.replace(/^两(?=连)/,'二').match(new RegExp('^([二三四五2-5])连(?:肖)?([' + animalChars + '/]+)各(' + moneyPattern + ')元?$'));
        if (separateLinks && separateLinks[2].replace(/\/$/,'').includes('/')) {
            const size = sizes[separateLinks[1]] || Number(separateLinks[1]);
            const selections = separateLinks[2].replace(/\/$/,'').split('/');
            if (selections.some(selection => selection.length > 1)) {
                return selections.map(selection => {
                    const animals = zodiacList(selection);
                    if (animals.length !== size) throw new Error('斜线分组的每组须恰好填写' + size + '个不同生肖');
                    return groupedRow('zodiacLink', selection + size + '连肖', [animals], separateLinks[3]);
                });
            }
        }
        line = line.replace(/^两(?=连)/,'二');
        line = normalizeShorthand(line);
        const animalCross = line.match(new RegExp('^(' + animalSelectionPattern + ')碰(' + animalSelectionPattern + ')(?:特碰)?各(' + moneyPattern + ')元?$'));
        if (animalCross) {
            const year = options.zodiacYear ?? defaultZodiacYear();
            const expandAnimals = selection => zodiacList(selection).flatMap(animal=>zodiacNumbers(animal,year));
            return [crossPair(expandAnimals(animalCross[1]),expandAnimals(animalCross[2]),animalCross[3],animalCross[1]+'碰'+animalCross[2]+'特碰（不分方向）')];
        }
        const sharedCross = line.match(new RegExp('^(.+?各' + moneyPattern + '(?:元)?)(?:，|,)?碰(.+?)特碰各(' + moneyPattern + ')元?$'));
        if (sharedCross) {
            const prefixRows = parseLine(sharedCross[1],options);
            const selection = sharedCross[1].match(/^(\d[\d\s.,，、/\-]*)(?=二中二|三中三|三中二|复|复式)/);
            if (!selection) throw new Error('相碰前须明确填写本行的号码候选');
            const numbers = numericList(selection[1]);
            return [...prefixRows,crossPair(numbers,numberSelection(sharedCross[2]),sharedCross[3],selection[1]+'碰'+sharedCross[2]+'特碰（不分方向）')];
        }
        line = line.replace(/^(\d+(?:[-.,，、/\s]+\d+)*拖[0-9尾\-.,，、/\s]*尾)特碰(各.+)$/,'特碰$1$2');
        const regular = line.match(new RegExp('^(独平|平码)(.+?)各(' + moneyPattern + ')元?$'))
            || line.match(new RegExp('^(.+?)(独平|平码)各(' + moneyPattern + ')元?$'));
        if (regular) {
            const leading = /^(独平|平码)/.test(line),alias = leading ? regular[1] : regular[2],selection = leading ? regular[2] : regular[1];
            const row = groupedRow('regular', alias + selection, combinationNumbers(selection).map(n => [n]), regular[3]);
            if (alias === '独平') row.regularAlias = alias;
            return [row];
        }
        const dragPair = line.match(new RegExp('^特碰(.+?)拖(.+?)各(' + moneyPattern + ')元?$'));
        if (dragPair) {
            const anchors = numericList(dragPair[1]);
            const tailText = /^(?:[0-9]尾[-.,，、/\s]*)+$/.test(dragPair[2])
                ? [...dragPair[2].matchAll(/([0-9])尾/g)].map(match=>match[1]).join('/') + '尾' : dragPair[2];
            const tailSelector = tailText.match(/^([0-9](?:[-.,，、/\s]+[0-9])*)尾$/);
            const tails = tailSelector ? tailSelector[1].split(/[-.,，、/\s]+/).map(Number) : [];
            if (new Set(tails).size !== tails.length) throw new Error('拖尾存在重复尾数，请核对');
            const candidates = tailSelector ? Array.from({length:49}, (_,i) => i+1).filter(n => tails.includes(n % 10)) : numericList(dragPair[2]);
            return [crossPair(candidates, anchors, dragPair[3], `特碰${dragPair[1]}拖${dragPair[2]}（不分方向）`)];
        }
        line = line.replace(new RegExp('^(' + animalSelectionPattern + ')特碰(?=各)'), '$1复特碰');
        const anyPair = line.match(new RegExp('^(.+?)(?:复式|复)特碰各(' + moneyPattern + ')元?(?:特码各(' + moneyPattern + ')元?)?$'));
        if (anyPair) {
            const byAnimal = new RegExp('^' + animalSelectionPattern + '$').test(anyPair[1]);
            const year = options.zodiacYear ?? defaultZodiacYear();
            const byHead = /^[0-4]头(?:[-.,，、/\s]*[0-4]头)*$/.test(anyPair[1]);
            const numbers = byAnimal ? zodiacList(anyPair[1]).flatMap(animal => zodiacNumbers(animal, year)).sort((a,b) => a-b) : byHead ? expand(anyPair[1]) : numericList(anyPair[1]);
            const rows = [groupedRow('specialPairAny', anyPair[1] + '复特碰（不分方向）', combinations(numbers, 2), anyPair[2])];
            if (anyPair[3]) rows.push(groupedRow('special', anyPair[1] + '对应特码', numbers.map(n => [n]), anyPair[3]));
            if (byAnimal) rows.forEach(row => { row.zodiacYear = year; row.expandedNumbers = numbers.slice(); });
            return rows;
        }
        line = line.replace(/^(三中三|三中二|二中二)(\d.+?拖.+?)(各.+)$/,'$2$1$3');
        const dragCombo = line.match(/^(\d.*?)拖(.+?)((?:三中三|三中二|二中二|特碰)各.+)$/);
        if (dragCombo) {
            const anchors = numericList(dragCombo[1]);
            const tailText = /^(?:[0-9]尾[-.,，、/\s]*)+$/.test(dragCombo[2])
                ? [...dragCombo[2].matchAll(/([0-9])尾/g)].map(match=>match[1]).join('/') + '尾' : dragCombo[2];
            const tailMatch = tailText.match(/^([0-9](?:[-.,，、/\s]+[0-9])*)尾$/);
            const tails = tailMatch ? tailMatch[1].split(/[-.,，、/\s]+/).map(Number) : [];
            if (new Set(tails).size !== tails.length) throw new Error('拖尾存在重复尾数，请核对');
            const byAnimal = new RegExp('^' + animalSelectionPattern + '$').test(dragCombo[2]);
            const year = options.zodiacYear ?? defaultZodiacYear();
            // 生肖展开后排除固定号；明确号码、尾数仍校验重叠。
            const candidates = byAnimal
                ? zodiacList(dragCombo[2]).flatMap(animal => zodiacNumbers(animal, year)).filter(number => !anchors.includes(number)).sort((a,b) => a-b)
                : tailMatch ? Array.from({length:49},(_,i)=>i+1).filter(n=>tails.includes(n%10)) : combinationNumbers(dragCombo[2]);
            if (!byAnimal && anchors.some(number => candidates.includes(number))) throw new Error('必带号码不能同时出现在拖码里');
            const rates = [...dragCombo[3].matchAll(new RegExp('(三中三|三中二|二中二|特碰)各(' + moneyPattern + ')元?', 'g'))];
            if (!rates.length || rates.map(rate => rate[0]).join('') !== dragCombo[3]) throw new Error('拖码玩法或金额格式无法识别');
            if (byAnimal && rates.some(rate => rate[1] === '特碰')) throw new Error('生肖拖码请明确填写二中二、三中三或三中二');
            return rates.map(rate => {
                const label = dragCombo[1] + '拖' + dragCombo[2] + rate[1];
                // 二中二、特碰：前批每个号码分别与后批配对，不计前批内部组合。
                if (rate[1] === '特碰') return crossPair(anchors, candidates, rate[2], label + '（不分方向）');
                // 三码玩法保留全部固定号；二中二按两批逐一配对。
                if (rate[1] !== '二中二' && anchors.length >= 3) throw new Error(rate[1] + '必带号码须少于3个');
                const groups = rate[1] === '二中二'
                    ? anchors.flatMap(anchor => candidates.map(n => [anchor,n].sort((a,b) => a-b)))
                    : combinations(candidates, 3 - anchors.length).map(group => [...anchors, ...group].sort((a,b) => a-b));
                const row = groupedRow(combinationTypes[rate[1]].type, label, groups, rate[2]);
                if (byAnimal) { row.zodiacYear = year; row.expandedNumbers = candidates.slice(); }
                return row;
            });
        }
        const leadingCombo = line.match(new RegExp('^(复式|复)?(三中三|三中二|二中二)(.+?)各(' + moneyPattern + ')元?$'));
        if (leadingCombo) {
            const numbers = combinationNumbers(leadingCombo[3]);
            const {size,type} = combinationTypes[leadingCombo[2]];
            if (!leadingCombo[1] && numbers.length !== size) throw new Error(`${leadingCombo[2]}单组须填写${size}个号码，多号码组合请加“复”字`);
            return [groupedRow(type, (leadingCombo[1] || '') + leadingCombo[2] + leadingCombo[3], combinations(numbers, size), leadingCombo[4])];
        }
        const trailingCombo = line.match(new RegExp('^(\\d[\\d\\s.,，、/\\-]*)(三中三|三中二|二中二)各(' + moneyPattern + ')元?$'));
        if (trailingCombo) {
            const numbers = numericList(trailingCombo[1]);
            const {size,type} = combinationTypes[trailingCombo[2]];
            if (numbers.length !== size) throw new Error(`${trailingCombo[2]}单组须填写${size}个号码，多号码组合请加“复”字`);
            return [groupedRow(type, trailingCombo[1] + trailingCombo[2], [numbers], trailingCombo[3])];
        }
        const single = line.match(new RegExp('^(' + animalSelectionPattern + ')一肖(各)?(' + moneyPattern + ')元?$'));
        if (single) {
            const animals = zodiacList(single[1]);
            return animals.map(animal => groupedRow('singleZodiac', animal + '一肖', [[animal]], single[3]));
        }
        const tail = line.match(new RegExp('^([0-9])尾(?:各)?(' + moneyPattern + ')元?$'));
        if (tail) {
            if (options.inferSingleSpecialTails && !explicitFlatTail) return specialRows(tail[1] + '尾对应特码', numberSelection(tail[1] + '尾'), tail[2]);
            return [groupedRow('tail', tail[1] + '尾', [[Number(tail[1])]], tail[2])];
        }
        // 多尾省略“特码”有歧义，只在另有特码分类合计、且最终核对一致时展开。
        // 单尾先按上面的平特尾分支处理，整单合计无法核对时才尝试特码展开。
        const specialTails = line.match(new RegExp('^([0-9](?:[-.,，、/\\s]+[0-9])+)(?:/+)?尾各(' + moneyPattern + ')元?$'));
        if (specialTails) {
            if (!options.confirmedSpecialTails) throw new Error('多尾简写请明确写“6/9/尾特码各10”，或另起一行填写准确的“特”分类合计');
            return specialRows(specialTails[1] + '尾对应特码', numberSelection(specialTails[1] + '尾', options.confirmedSpecialRepeats), specialTails[2]);
        }
        // 生肖可与明确号码混写，按展开后的号码逐号计费，不是一肖或连肖。
        const zodiacSpecial = line.match(new RegExp('^(?:特码|特)?([' + animalChars + '0-9\\-.,，、/\\s]+)(?:特码)?各(' + moneyPattern + ')元?$'));
        if (zodiacSpecial && new RegExp('[' + animalChars + ']').test(zodiacSpecial[1])) {
            const animals = zodiacList((zodiacSpecial[1].match(new RegExp('[' + animalChars + ']', 'g')) || []).join(''));
            const explicitTokens = zodiacSpecial[1].match(/\d+/g) || [];
            const explicitNumbers = explicitTokens.length ? expand(explicitTokens.join('-'), options.confirmedSpecialRepeats) : [];
            const year = options.zodiacYear ?? defaultZodiacYear();
            const numbers = [...animals.flatMap(animal => zodiacNumbers(animal, year)), ...explicitNumbers].sort((a, b) => a - b);
            if (new Set(numbers).size !== numbers.length && !options.confirmedSpecialRepeats) throw new Error('生肖与号码存在重复，请核对后拆成不同行录入；确属追加可填写准确的特码手写合计');
            const label = animals.join('') + '对应特码' + (explicitNumbers.length ? '＋' + explicitNumbers.map(n => String(n).padStart(2, '0')).join('-') : '');
            return specialRows(label, numbers, zodiacSpecial[2]).map(row => ({...row, zodiacYear:year, expandedNumbers:row.numbers.slice()}));
        }
        if (new RegExp('^[' + animalChars + ']').test(line)) {
            const match = line.match(/^(.+?)(?=(?:十二|十一|[二三四五六七八九十]|[2-9]|1[012])(?:连)?肖各)(.+)$/);
            if (!match) throw new Error('连肖请写“龙拖马鸡兔羊牛五肖各10”或“龙马鸡三肖各10”');
            const parts = match[1].replace(/(?:复式|复)$/, '').split('拖');
            if (parts.length > 2) throw new Error('一条连肖只能有一个拖字');
            const anchors = parts.length === 2 ? zodiacList(parts[0]) : [];
            const candidates = zodiacList(parts[parts.length - 1]);
            if (anchors.some(value => candidates.includes(value))) throw new Error('必带生肖不能同时出现在拖码里');
            const regex = new RegExp('(十二|十一|[二三四五六七八九十]|[2-9]|1[012])(?:连)?肖各(' + moneyPattern + ')元?', 'g');
            const rates = [...match[2].matchAll(regex)];
            if (!rates.length || rates.map(rate => rate[0]).join('') !== match[2]) throw new Error('连肖组数或金额格式无法识别');
            return rates.map(rate => {
                const size = sizes[rate[1]] || Number(rate[1]);
                if (size <= anchors.length || candidates.length < size-anchors.length) throw new Error(`${rate[1]}连肖选号不足或必带生肖过多：必带${anchors.length}肖、候选${candidates.length}肖，须组成${size}肖`);
                const groups = combinations(candidates, size - anchors.length).map(group => [...anchors, ...group].sort());
                return groupedRow('zodiacLink', match[1] + rate[1] + '连肖', groups, rate[2]);
            });
        }
        // “复…特碰”在同批号码内两两组合；“碰第二批特碰”仍按两批交叉配对。
        const pairParts = splitPairSelections(line);
        if (pairParts.length > 2) throw new Error('每行只支持一组“两批号码相碰”');
        const combo = pairParts[0].match(/^(.+?)(?:复|复式)((?:三中三|三中二|二中二|特碰).+)$/);
        if (combo || pairParts.length === 2) {
            // “号码特码各10复二中二各2”：两种玩法共用选号，但各自计费、独立判中。
            const specialRate = combo && combo[1].match(new RegExp('^(.+?)特码各(' + moneyPattern + ')元?$'));
            const selection = specialRate ? specialRate[1] : combo ? combo[1] : pairParts[0];
            const regular = combo ? combinationNumbers(selection) : numberSelection(selection);
            const rows = [];
            if (specialRate) rows.push(groupedRow('special', selection + '特码', regular.map(n => [n]), specialRate[2]));
            if (combo) {
                const regex = new RegExp('(三中三|三中二|二中二|特碰)(?:各)?(' + moneyPattern + ')元?', 'g');
                const rates = [...combo[2].matchAll(regex)];
                if (!rates.length || rates.map(rate => rate[0]).join('') !== combo[2]) throw new Error('复式玩法或金额格式无法识别');
                rates.forEach(rate => {
                    const {type,size} = rate[1] === '特碰' ? {type:'specialPairAny',size:2} : combinationTypes[rate[1]];
                    const label = selection + '复' + rate[1] + (type === 'specialPairAny' ? '（不分方向）' : '');
                    rows.push(groupedRow(type, label, combinations(regular, size), rate[2]));
                });
            }
            if (pairParts.length === 2) {
                const pair = pairParts[1].match(new RegExp('^(.+?)特碰各(' + moneyPattern + ')元?$'));
                if (!pair) throw new Error('特碰请写“第一批号码碰第二批号码特碰各金额”');
                const special = numberSelection(pair[1]);
                rows.push(crossPair(regular, special, pair[2], regular.join('-') + '碰' + special.join('-') + '（不分方向）'));
            }
            return rows;
        }
        const match = line.match(amountPattern);
        if (!match) throw new Error('请核对玩法及金额格式，每条注单占一行');
        return specialRows(match[1], expand(match[1], options.confirmedSpecialRepeats, options.zodiacYear), match[2]);
    }
    function amountSelection(body) {
        // 金额左边先找玩法，余下内容才是选号；不从金额数字里猜号码。
        const numericPlay = '三中三|三中二|二中二|特碰|特码|独平|平码|特';
        const leading = body.match(new RegExp('^(复式|复)?(' + numericPlay + ')(.*)$'));
        const trailing = body.match(new RegExp('^(.*?)(复式|复)?(' + numericPlay + ')$'));
        if (leading || trailing) {
            const match = leading || trailing;
            return leading
                ? {play:match[2] === '特' ? '特码' : match[2],selection:match[3],compound:!!match[1]}
                : {play:match[3] === '特' ? '特码' : match[3],selection:match[1],compound:!!match[2]};
        }
        const linkSize = '(十二|十一|[二三四五六七八九十]|[2-9]|1[012])';
        const leadingLink = body.match(new RegExp('^(复式|复)?' + linkSize + '(?:连肖|连|肖)(.*)$'));
        const trailingLink = body.match(new RegExp('^(.*?)' + linkSize + '(?:连肖|连|肖)$'));
        if (leadingLink) return {play:'连肖',size:leadingLink[2],selection:leadingLink[3],compound:!!leadingLink[1]};
        if (trailingLink) return {play:'连肖',size:trailingLink[2],selection:trailingLink[1],compound:false};
        const single = body.match(/^(?:平特肖|平特一肖|平肖|一肖|平)(.*)$|^(.*?)一肖$/);
        if (single) return {play:'一肖',selection:single[1] ?? single[2],compound:false};
        const tail = body.match(/^([0-9]?)尾$/);
        if (tail) return {play:'尾',selection:tail[1],compound:false};
        return {play:'特码',selection:body,compound:false};
    }
    function amountSelectionLine(info, selection, amount) {
        const {play} = info;
        if (play === '连肖') return selection + (info.compound && !/(?:复式|复)$/.test(selection) ? '复' : '') + info.size + '连肖各' + amount;
        if (play === '一肖' || play === '尾') return selection + play + '各' + amount;
        if (play === '特码' || play === '平码' || play === '独平') return play + selection + '各' + amount;
        if (play === '特碰') {
            if (selection.includes('拖')) return '特碰' + selection + '各' + amount;
            if (selection.includes('碰')) return selection + '特碰各' + amount;
            return selection.replace(/(?:复式|复)$/, '') + '复特碰各' + amount;
        }
        if (selection.includes('拖')) return selection + play + '各' + amount;
        const clean = selection.replace(/(?:复式|复)$/, '');
        const numbers = combinationNumbers(clean);
        // 多金额共享选号时，按各玩法的组合大小展开。
        const size = combinationTypes[play].size;
        const compound = info.compound || clean !== selection || numbers.length > size;
        return clean + (compound ? '复' : '') + play + '各' + amount;
    }
    function parseLine(line, options) {
        // 完整旧格式优先，保留两批特碰、胆拖等已确认的计费语义。
        try { return parseLegacyLine(line, options); } catch (originalError) {
            const normalized = normalizeShorthand(line);
            const amounts = [...normalized.matchAll(new RegExp('各(' + moneyPattern + ')元?', 'g'))];
            if (amounts.length < 2) throw originalError;
            const rows = [];
            let start = 0, previous = null;
            for (const match of amounts) {
                const body = normalized.slice(start, match.index).replace(/^[,，\s]+|[,，\s]+$/g, '');
                if (!body) throw new Error('每段金额前请写明玩法或选号，不能只写金额');
                const info = amountSelection(body);
                let selection = info.selection;
                if (!selection) {
                    if (!previous) throw new Error('本条没有可沿用的选号，请先填写号码或生肖');
                    const family = info.play === '连肖' || info.play === '一肖' ? 'zodiac' : info.play === '尾' ? 'tail' : 'number';
                    if ((family === 'tail') !== (previous.family === 'tail')) throw new Error('尾数与号码或生肖不能混借，请重新写明本段选号');
                    selection = previous.selection;
                    info.compound ||= previous.compound;
                }
                const family = info.play === '连肖' || info.play === '一肖' ? 'zodiac' : info.play === '尾' ? 'tail' : 'number';
                const segmentOptions = start === 0 && /^平特尾/.test(line)
                    ? {...options, inferSingleSpecialTails:false}
                    : options;
                const segmentRows = parseLegacyLine(amountSelectionLine(info, selection, match[1]), segmentOptions);
                rows.push(...segmentRows);
                previous = {selection,family,compound:info.compound};
                start = match.index + match[0].length;
            }
            if (normalized.slice(start).replace(/[,，\s]/g, '')) throw new Error('末尾有未识别的玩法、金额或文字，请核对整条注单');
            return rows;
        }
    }
    function groupsFor(row) {
        const groups = row.groups || row.numbers.map(n => [n]);
        // 旧记录也按无方向组合读取；不去重收费条目，汇总时才合并相同组合金额。
        return row.type === 'specialPair' || row.type === 'specialPairAny'
            ? groups.filter(([p, t]) => p !== t).map(group => group.slice().sort((a, b) => a - b)) : groups;
    }
    function groupLabel(type, group) {
        const num = n => String(n).padStart(2, '0');
        if (type === 'specialPair' || type === 'specialPairAny') return `${num(group[0])}＋${num(group[1])}（任一特、另一平）`;
        if (type === 'tail') return group[0] + '尾';
        if (type === 'singleZodiac' || type === 'zodiacLink') return group.join('');
        return group.map(num).join('-');
    }
    const predicates = {
        合大: n => Math.floor(n / 10) + n % 10 >= 7,
        合小: n => Math.floor(n / 10) + n % 10 <= 6,
        合单: n => (Math.floor(n / 10) + n % 10) % 2 === 1,
        合双: n => (Math.floor(n / 10) + n % 10) % 2 === 0,
        大: n => n >= 25,
        小: n => n <= 24,
        单: n => n % 2 === 1,
        双: n => n % 2 === 0
    };

    function cents(text) {
        const [whole, fraction = ""] = text.split(".");
        const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
        if (!Number.isSafeInteger(value)) throw new Error("金额过大");
        return value;
    }
    function summaryCents(expression) {
        // 严格匹配后的加法/乘法，先乘后加；用整数分计算，不执行输入内容。
        let total = 0n;
        for (const term of expression.split('+')) {
            let product = 100n, scale = 1n;
            for (const factor of term.split(/[×*xX]/)) {
                product *= BigInt(cents(factor));
                scale *= 100n;
            }
            if (product % scale !== 0n) throw new Error('手写合计的金额精度不能小于分');
            total += product / scale;
            if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('合计金额过大');
        }
        return Number(total);
    }

    function expand(selection, allowRepeatedNumbers = false, zodiacYear = defaultZodiacYear()) {
        let clean = selection.replace(/^(?:特码|特)/, '').replace(/特码/g, "").replace(/合数([大小单双])/g, "合$1").replace(/([大小单双])数/g, '$1').replace(/([大小单双])号/g, '$1').replace(/的/g, "").replace(/\/+$/, '');
        // “2-3-4头”是多个十位的简写，与“2头3头4头”一致。
        const shortHeads = clean.match(/^([0-4](?:[-.,，、/\s]+[0-4])+)头$/);
        if (shortHeads) clean = shortHeads[1].split(/[-.,，、/\s]+/).map(head => head + '头').join('');
        // 明写“特码”才按尾数逐号下注；“9尾各10”仍是原来的平特尾玩法。
        if ((/^(?:特码|特)/.test(selection) || /特码$/.test(selection)) && clean.endsWith('尾')) return numberSelection(clean, allowRepeatedNumbers);
        if (/^\d{1,2}(?:[-.,，、/\s]+\d{1,2})*$/.test(clean)) {
            const numbers = clean.split(/[-.,，、/\s]+/).map(Number);
            if (numbers.some(n => n < 1 || n > 49)) throw new Error("号码必须在01至49之间");
            if (new Set(numbers).size !== numbers.length && !allowRepeatedNumbers) throw new Error("同一行有重复号码，请确认后删除重复项或另起一行；确属追加可填写准确的特码手写合计");
            return numbers.sort((a, b) => a - b);
        }
        // “头”指十位，按对应特码逐号计费；0头不包括不存在的00号。
        if (/^[0-4]头(?:[-.,，、/\s]*[0-4]头)*$/.test(clean)) {
            const heads = [...clean.matchAll(/([0-4])头/g)].map(match => Number(match[1]));
            if (new Set(heads).size !== heads.length) throw new Error('同一条注单有重复头数，请核对');
            return Array.from({length:49},(_,i)=>i+1).filter(n=>heads.includes(Math.floor(n/10)));
        }
        const waves = {
            红波:[1,2,7,8,12,13,18,19,23,24,29,30,34,35,40,45,46],
            绿波:[5,6,11,16,17,21,22,27,28,32,33,38,39,43,44,49],
            蓝波:[3,4,9,10,14,15,20,25,26,31,36,37,41,42,47,48]
        };
        const waveCondition = clean.match(/^([红绿蓝]波(?:[-.,，、/\s]*[红绿蓝]波)*)(合[大小单双]|[大小单双])?(?:数)?$/);
        if (waveCondition) {
            const selected = waveCondition[1].match(/[红绿蓝]波/g);
            if (new Set(selected).size !== selected.length) throw new Error('波色存在重复，请核对或拆行追加');
            return selected.flatMap(name=>waves[name]).filter(n=>!waveCondition[2] || predicates[waveCondition[2]](n)).sort((a,b)=>a-b);
        }
        const tokens = clean.match(/家禽|野兽|合[大小单双]|[大小单双]/g);
        if (!tokens || tokens.join("") !== clean) throw new Error("未识别的条件；支持大小、单双、合数、家禽野兽及其组合，或明确号码列表");
        const domestic=tokens.some(token=>token==='家禽'||token==='野兽')?new Set([...'牛马羊鸡狗猪'].flatMap(animal=>zodiacNumbers(animal,zodiacYear))):null;
        const numbers = Array.from({ length: 49 }, (_, i) => i + 1).filter(n => tokens.every(token => token==='家禽'?domestic.has(n):token==='野兽'?!domestic.has(n):predicates[token](n)));
        if (!numbers.length) throw new Error("条件互相冲突，没有符合条件的号码");
        return numbers;
    }

    function splitStatements(line, options) {
        const parts = [];
        let start = 0;
        for (const match of line.matchAll(/[,，、]/g)) {
            const candidate = line.slice(start, match.index).trim();
            // “复式……，碰……”仍共用前面的候选号码，不能拆开。
            if (/^\s*碰/.test(line.slice(match.index + 1))) continue;
            // “各3，特碰各2”是金额分段，不是另起一条丢掉前面的选号。
            let following = null;
            try { following = normalizeShorthand(line.slice(match.index + 1).trim()).match(/^(.+?)各/); }
            catch (_) { /* 本段格式错误由正式解析报告，不在分隔探测时中断整张注单。 */ }
            if (following && !amountSelection(following[1]).selection) continue;
            let probe = candidate.replace(/^(新澳|新奥|老澳|香港|新|老|香|港)\s*[:：]?\s*/, '');
            probe = compactNonNumericSpaces(probe);
            // “特31,43各5”里的“特31”不能误认作分类合计后拆开。
            let complete = hasOwn(pools, candidate.replace(/[\s:：]/g, ''));
            if (!complete) {
                try { complete = parseLine(probe, options).length > 0; } catch (_) { /* 号码列表中的逗号先保留。 */ }
            }
            if (complete) {
                parts.push(candidate);
                start = match.index + 1;
            }
        }
        const rest = line.slice(start).trim();
        if (rest) parts.push(rest);
        return parts;
    }
    function numberLines(text) {
        const lines = text.split('\n'), result = [];
        // 奖池与组合标题同行时，拆为独立标题但保持后续原文行号不变。
        const inlineTitles = new Map();
        for(let j=0;j<lines.length;j++) {
            const match=lines[j].trim().match(/^(新澳门|老澳门|新澳|新奥|老澳|香港|新|老|香|港)\s*[:：]?\s*((?:复式|复)?(?:三中三|三中二|二中二))\s*$/);
            if(match){inlineTitles.set(j,match[1].replace('新澳门','新澳').replace('老澳门','老澳'));lines[j]=match[2];}
        }
        for(let j=0;j<lines.length;j++) {
            if(!/^\s*\d{1,2}(?:[-.,，、/\s]+\d{1,2})+\s*$/.test(lines[j]))continue;
            let end=j+1;
            while(end<lines.length&&/^\s*\d{1,2}(?:[-.,，、/\s]+\d{1,2})+\s*$/.test(lines[end]))end++;
            const last=(lines[end]||'').trim().match(/^(\d{1,2}(?:[-.,，、/\s]+\d{1,2})+)(三中三|二中二|三中二)各(\d+(?:\.\d{1,2})?)(新|老|香)$/);
            if(!last)continue;
            for(let k=j;k<end;k++)lines[k]=last[4]+last[2]+lines[k].trim()+'各'+last[3];
            lines[end]=last[4]+last[2]+last[1]+'各'+last[3];
            j=end;
        }
        // 同行标题后接首组、次行末尾统一金额及奖池：保持每行独立。
        for (let j=0;j<lines.length;j++) {
            const first=lines[j].trim().match(/^(三中三|三中二|二中二)[,，、]\s*(\d{1,2}(?:[-.,，、/\s]+\d{1,2})+)$/);
            if(!first)continue;
            let end=j+1;
            while(end<lines.length && /^\s*\d{1,2}(?:[-.,，、/\s]+\d{1,2})+\s*$/.test(lines[end]))end++;
            const last=(lines[end]||'').trim().match(/^(\d{1,2}(?:[-.,，、/\s]+\d{1,2})+)各(\d+(?:\.\d{1,2})?)(新|老|香)$/);
            if(!last)continue;
            const rate=last[2],pool=last[3];
            lines[j]=pool+first[1]+first[2]+'各'+rate;
            for(let k=j+1;k<end;k++)lines[k]=pool+first[1]+lines[k].trim()+'各'+rate;
            lines[end]=pool+first[1]+last[1]+'各'+rate;
        }
        const fragment = /^\d{1,2}(?:[-.,，、/\s]+\d{1,2})*\/?$/;
        // 只续接紧邻的纯号码行；遇到空行、奖池或其他玩法立即停止，不能跨单借金额。
        const ending = /^(?:\d[\d.,，、/\s-]*(?:特码)?\s*)?(?:各(?:数)?|=)/;
        for (let i = 0; i < lines.length; i++) {
            const index = i;
            if(inlineTitles.has(i))result.push({raw:inlineTitles.get(i),index:i,endIndex:i});
            let raw = lines[i];
            // 后置玩法金额明确整块按行成组；只跨空行，不跨新的奖池或其他注单。
            const trailingGroup = value => value.trim().match(/^(新澳|新奥|老澳|香港|新|老|香|港)?\s*(\d{1,2}(?:[-~～.,，、/\s]+\d{1,2})+)$/);
            const firstGroup = trailingGroup(raw);
            if (firstGroup) {
                const groups = [{match:firstGroup,index:i}];
                let cursor = i+1, footer = null;
                for (;cursor<lines.length;cursor++) {
                    const next = lines[cursor].trim();
                    if (!next) continue;
                    footer = next.match(/^(三中三|三中二|二中二)\s*各\s*(\d+(?:\.\d{1,2})?)元?$/);
                    if (footer) break;
                    const group = trailingGroup(next);
                    if (!group || group[1]) break;
                    groups.push({match:group,index:cursor});
                }
                if (footer) {
                    for (const group of groups) result.push({raw:(group.match[1] || '')+footer[1]+group.match[2].replace(/[~～]+/g,'-')+'各'+footer[2],index:group.index,endIndex:group.index});
                    i=cursor;
                    continue;
                }
            }
            let title = null;
            try { title = normalizeShorthand(compactNonNumericSpaces(raw)).match(/^(?:复式|复)?(三中三|三中二|二中二)(?:[:：]|各(.+))?$/); }
            catch (_) { /* 标题格式错误由后续正式解析报告。 */ }
            if (title) {
                // 标题中的金额或末行金额共享，每个括号/号码行独立成组，不跨空行或奖池。
                const groups = [];
                let sharedRate = title[2] ? '各' + title[2] : '';
                while (i+1 < lines.length) {
                    const next = lines[i+1].trim().replace(/\((\s*\d{1,2}(?:\s*[-.,，、/]+\s*\d{1,2})+\s*)\)/g,'【$1】');
                    const finalRate = next.match(/^各(?:数)?\s*(\d+(?:\.\d{1,2})?)元?$/);
                    if (groups.length && !title[2] && finalRate) {
                        sharedRate = '各' + finalRate[1];
                        i++;
                        break;
                    }
                    const bracketed = next.match(/^((?:【[\d\s.,，、/\-]+】\s*)+)(?:(各(?:数)?|=)\s*(.+))?$/);
                    const plain = bracketed ? null : next.match(/^(\d{1,2}(?:[-.,，、/\s]+\d{1,2})*\/?)(?:\s*(各(?:数)?|=)\s*(.+))?$/);
                    const match = bracketed || plain;
                    if (!match || (title[2] && match[2])) break;
                    const selections = bracketed ? [...match[1].matchAll(/【([^【】]+)】/g)].map(part => part[1]) : [match[1]];
                    i++;
                    groups.push(...selections.map(selection => ({selection:selection.trim(),index:i,bracketed:!!bracketed})));
                    if (match[2]) { sharedRate = match[2] + match[3]; break; }
                }
                if (!groups.length) result.push({raw,index,endIndex:index});
                for (const group of groups) {
                    const count = group.selection.split(/[-.,，、/\s]+/).filter(Boolean).length;
                    const size = title[1] === '二中二' ? 2 : 3;
                    if (group.bracketed && count !== size) {
                        result.push({raw:'括号内每组'+title[1]+'须恰好'+size+'个号码：'+group.selection,index:group.index,endIndex:group.index});
                        continue;
                    }
                    const prefix = !title[2] && !group.bracketed && count > size ? '复' : '';
                    result.push({raw:prefix+title[1]+group.selection+sharedRate,index:group.index,endIndex:group.index});
                }
                continue;
            }
            if (fragment.test(raw.trim())) {
                while (i+1 < lines.length && fragment.test(lines[i+1].trim())) raw += ' ' + lines[++i].trim();
                if (i+1 < lines.length && ending.test(lines[i+1].trim())) raw += ' ' + lines[++i].trim();
            }
            result.push({raw,index,endIndex:i});
        }
        return result;
    }
    function parse(text, options = {}) {
        const rows = [], errors = [], summaries = [];
        const poolCents = { newao: 0, oldao: 0, xianggang: 0 };
        let pool = "newao";
        let selectedPools = [pool];
        const chars = { 單:'单', 雙:'双', 數:'数', 碼:'码', 龍:'龙', 馬:'马', 雞:'鸡', 豬:'猪', 連:'连', 複:'复', 頭:'头' };
        const normalizedText = String(text).normalize('NFKC').replace(/\r\n?/g,'\n').replace(/\\[ \t]*(?=\n|$)/g,'').replace(/[單雙數碼龍馬雞豬連複頭]/g,value=>chars[value])
            .replace(/买\s*(\d+(?:\.\d{1,2})?)\s*米(?=\s*(?:$|\n|[、,，]))/g,'各$1元')
            .replace(/(\d)\s*一\s*(?=\d)/g,'$1-')
            .replace(/((?:各(?:数)?|三中三|三中二|二中二|特碰)\s*\d+(?:\.\d{1,2})?)\s*米(?=\s*(?:$|\n|[、,，]))/g,'$1元');
        // 只有明确的特码分类手写合计才允许尝试同号追加，最终还须与全部明细逐分核对一致。
        // 没有合计时继续拦截疑似误打重号；组合玩法里的重复候选始终不放行。
        const hasSpecialSummary = normalizedText.split('\n').some(raw => {
            const compact = raw.replace(/\s/g,'');
            if (/^(?:特码|特|平码)?\d+=/.test(compact)) return false;
            const summary = compact.match(summaryPattern);
            if (!summary || !['特','特码'].includes(summary[1])) return false;
            try { const value = summaryCents(summary[2]); return !summary[3] || value === cents(summary[3]); }
            catch (_) { return false; }
        });
        const lineOptions = {...options, confirmedSpecialRepeats:hasSpecialSummary, confirmedSpecialTails:hasSpecialSummary, inferSingleSpecialTails:hasSpecialSummary && options.inferSingleSpecialTails === true};
        numberLines(normalizedText).forEach(({raw,index,endIndex}) => {
            let source = raw.trim().replace(/新澳门/g,'新澳').replace(/老澳门/g,'老澳');
            if (!source) return;
            const sharedLinks = source.match(new RegExp('^([' + animalChars + ']+(?:[,，、][' + animalChars + ']+)+)([二三四五2-5])(?:连肖|连|肖)各(' + moneyPattern + ')(新|老|香)$'));
            if (sharedLinks) {
                const size = sizes[sharedLinks[2]] || Number(sharedLinks[2]);
                const selections = sharedLinks[1].split(/[,，、]/);
                if (selections.some(selection=>selection.length!==size || new Set(selection).size!==size)) {
                    errors.push(`第${index+1}行：每组${size}连肖须恰好${size}个不同生肖\n原文：${raw.trim()}`);
                    return;
                }
                source = selections.map(selection=>selection+sharedLinks[2]+'连肖各'+sharedLinks[3]).join(',');
            }
            const headerWords = source.replace(/新澳门|新澳|新奥/g,'新').replace(/老澳门|老澳/g,'老').replace(/香港|港/g,'香');
            if (!/[0-9]/.test(headerWords) && /^[新老香\s\p{P}\p{S}]+$/u.test(headerWords) && /[新老香]/.test(headerWords)) {
                selectedPools = [...new Set(headerWords.match(/[新老香]/g).map(name=>pools[name]))];
                pool = selectedPools[0];
                return;
            }
            if (/^(?:新老香|三边)\s*[:：]?/.test(source)) {
                selectedPools = ['newao','oldao','xianggang'];
                pool = 'newao';
                source = source.replace(/^(?:新老香|三边)\s*[:：]?\s*/,'');
                if (!source) return;
            }
            const specialLink = source.match(new RegExp('^([二三四五2-5])肖[~～]+([' + animalChars + ']+)[~～]+(' + moneyPattern + ')(新|老|香|新澳|老澳|香港)$'));
            const specialLinkPools = sharedLinks ? [pools[sharedLinks[4]]] : specialLink ? [pools[specialLink[4]]] : null;
            if (specialLink) source = specialLink[1]+'肖'+specialLink[2]+specialLink[3];
            source = source.replace(/(\d)\.(?=三中三|三中二|二中二)/g,'$1');
            if (/^新老\s*[:：]/.test(source)) {
                selectedPools = ['newao','oldao'];
                pool = 'newao';
                source = source.replace(/^新老\s*[:：]\s*/,'');
                if (!source) return;
            }
            // 玩法后的奖池仅作用于本行，不能被逗号拆成新的奖池标题。
            const suffixPools = source.match(new RegExp('^(.+?)(三中三|三中二|二中二|特碰|连肖|一肖|特码|独平|平码)((?:新澳|新奥|老澳|香港|新|老|香|港)(?:[、,，/](?:新澳|新奥|老澳|香港|新|老|香|港))*[、,，/]?)\\s*各\\s*(' + moneyPattern + ')元?$'));
            const rowPools = specialLinkPools || (suffixPools ? [...new Set(suffixPools[3].replace(/[、,，/]+$/,'').split(/[、,，/]/).map(name=>pools[name]))] : null);
            if (suffixPools) source = suffixPools[1] + suffixPools[2] + '各' + suffixPools[4];
            const poolHeader = source.replace(/[\s:：]/g,'').replace(/[,，、/]+$/,'');
            const poolParts = poolHeader.split(/[,，、/]+/);
            if (poolParts.length && poolParts.every(part=>hasOwn(pools,part))) {
                selectedPools = [...new Set(poolParts.map(part=>pools[part]))];
                pool = selectedPools[0];
                return;
            }
            splitStatements(source, lineOptions).forEach(statement => {
                let line = statement;
                let compact = line.replace(/\s/g, "");
                const header = compact.replace(/[:：]$/, "");
                if (hasOwn(pools, header)) { pool = pools[header]; selectedPools = [pool]; return; }
                // 奖池可与首条注单写在同一行；后续行沿用，直到出现下一奖池。
                const inlinePool = line.match(/^(新澳|新奥|老澳|香港|新|老|香|港)\s*[:：]?\s*(.+)$/);
                if (inlinePool) {
                    pool = pools[inlinePool[1]];
                    selectedPools = [pool];
                    line = inlinePool[2];
                    compact = line.replace(/\s/g, '');
                }
                try {
                    const summary = compact.match(summaryPattern);
                    const numberAssignment = /^(?:特码|特|平码)?\d+=/.test(compact);
                    if (summary && !numberAssignment) {
                        const sum = summaryCents(summary[2]);
                        if (!Number.isSafeInteger(sum)) throw new Error("合计金额过大");
                        if (summary[3] && sum !== cents(summary[3])) throw new Error("手写合计等式左右不一致");
                        summaries.push({ line: index + 1, cents: sum, category: summary[1] });
                        return;
                    }
                    // 保留数字之间的空格作为分隔符；中文条件和金额周围允许空格。
                    const normalized = compactNonNumericSpaces(line);
                    const lineRows = parseLine(normalized, lineOptions);
                    const targets = rowPools || selectedPools;
                    const subtotalCents = lineRows.reduce((sum, row) => sum + row.subtotalCents, 0);
                    if (!Number.isSafeInteger(subtotalCents) || targets.some(target=>!Number.isSafeInteger(poolCents[target] + subtotalCents))) throw new Error("金额过大");
                    for (const target of targets) {
                        poolCents[target] += subtotalCents;
                        rows.push(...lineRows.map(row => ({...row, pool:target, line: index + 1, lineEnd:endIndex+1})));
                    }
                } catch (error) { errors.push(`第${index + 1}行：${error.message}\n原文：${raw.trim()}`); }
            });
        });
        const totalCents = Object.values(poolCents).reduce((a, b) => a + b, 0);
        if (!Number.isSafeInteger(totalCents)) errors.push("总金额过大");
        const independentRegular = row => row.type === 'regular' && row.regularAlias === '独平';
        const comboCents = rows.filter(row => summaryTypes.三.includes(row.type) || independentRegular(row)).reduce((sum,row) => sum + row.subtotalCents,0);
        // 独平按平码结算；手写“三”可包含独平，分类核对不重复计费。
        const independentInThree = summaries.some(s => s.category === '三' && (!summaries.some(s => ['平','平码'].includes(s.category)) || s.cents === comboCents));
        summaries.forEach(summary => {
            const types = summaryTypes[summary.category];
            const expected = ['肖','尾'].includes(summary.category)
                ? rows.reduce((sum,row) => sum + (['singleZodiac','tail'].includes(row.type) ? groupsFor(row).filter(values => accountCategory(row.type,values,options.zodiacYear) === types[0]).length * row.unitCents : 0),0)
                : types ? rows.filter(row => independentInThree && independentRegular(row) ? summary.category === '三' : types.includes(row.type)).reduce((sum, row) => sum + row.subtotalCents, 0) : totalCents;
            if (summary.cents !== expected) errors.push(`第${summary.line}行：${summary.category}手写合计${summary.cents / 100}与识别合计${expected / 100}不一致`);
        });
        if (!rows.length && String(text).trim()) errors.push("没有可录入的注单明细");
        // 原玩法无法通过合计时，尝试将省略“特码”的单尾展开，须整单全部校验通过。
        if (errors.length && hasSpecialSummary && !options.inferSingleSpecialTails) {
            const inferred = parse(text, {...options, inferSingleSpecialTails:true});
            if (inferred.valid) return inferred;
        }
        const totals = { newao: poolCents.newao / 100, oldao: poolCents.oldao / 100, xianggang: poolCents.xianggang / 100, total: totalCents / 100 };
        return { rows, errors, totals, fingerprint: fingerprintForRows(rows), checked: summaries.length > 0, valid: rows.length > 0 && errors.length === 0 };
    }
    function fingerprintForRows(rows) {
        // 不同行覆盖相同号码时金额叠加；用各号码最终金额检测重复注单。
        const stakes = {};
        rows.forEach(row => {
            groupsFor(row).forEach(group => {
                const key = row.pool + ":" + (row.type === 'special' ? group[0] : row.type + ':' + group.join(','));
                stakes[key] = (stakes[key] || 0) + row.unitCents;
            });
            (row.overlapNumbers || []).forEach(number => {
                const key = row.pool + ':specialPairCharge:' + number;
                stakes[key] = (stakes[key] || 0) + row.unitCents;
            });
        });
        return JSON.stringify(Object.keys(stakes).sort().map(key => [key, stakes[key]]));
    }

    function appendToLedger(state, text, date, createdAt, options = {}) {
        const parsed = parse(text, options);
        if (!parsed.valid) throw new Error(parsed.errors.join("\n") || "请先填写注单");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("记账日期无效");
        const next = JSON.parse(JSON.stringify(state));
        const days = next.dailyBetTotals && !Array.isArray(next.dailyBetTotals) ? next.dailyBetTotals : {};
        const day = days[date] || {};
        for (const key of ["newao", "oldao", "xianggang", "total"]) {
            day[key] = Math.round(((Number(day[key]) || 0) + parsed.totals[key]) * 100) / 100;
        }
        day.count = (Number(day.count) || 0) + 1;
        days[date] = day;
        next.dailyBetTotals = days;
        next.total = Math.round(((Number(next.total) || 0) + parsed.totals.total) * 100) / 100;
        next.textBetSlips = Array.isArray(next.textBetSlips) ? next.textBetSlips : [];
        next.textBetSlips.push({ date, createdAt, text, rows: parsed.rows, totals: parsed.totals, fingerprint: parsed.fingerprint });
        return next;
    }

    function activeRows(slip) {
        return slip.deletedAt ? [] : (slip.rows || []).filter(row => !row.deletedAt);
    }
    function totalsForRows(rows) {
        const sums = {newao:0,oldao:0,xianggang:0,total:0};
        for (const row of rows) {
            if (!hasOwn(poolNames,row.pool)) throw new Error('注单奖池无效，未修改记录');
            const amount = row.subtotalCents ?? (row.billedGroupCount ?? (row.groups || row.numbers.map(n=>[n])).length) * row.unitCents;
            if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('注单金额无效，未修改记录');
            sums[row.pool] += amount; sums.total += amount;
        }
        if (!Object.values(sums).every(Number.isSafeInteger)) throw new Error('注单金额过大，未修改记录');
        return Object.fromEntries(Object.entries(sums).map(([key,value])=>[key,value/100]));
    }
    function updateDeletedTotals(next, previous, changed) {
        const beforeRows = activeRows(previous), afterRows = activeRows(changed);
        const before = totalsForRows(beforeRows), after = totalsForRows(afterRows);
        changed.totals = after;
        changed.fingerprint = fingerprintForRows(afterRows);
        const slips = next.textBetSlips || [];
        const dateSlips = slips.filter(slip=>slip.date===changed.date);
        const actual = totalsForRows(dateSlips.flatMap(activeRows));
        next.dailyBetTotals = next.dailyBetTotals && !Array.isArray(next.dailyBetTotals) ? next.dailyBetTotals : {};
        const day = next.dailyBetTotals[changed.date] || {};
        for (const key of ['newao','oldao','xianggang','total']) {
            day[key] = typeof day[key] === 'number' ? Math.round((day[key]-before[key]+after[key])*100)/100 : actual[key];
        }
        day.count = typeof day.count === 'number' ? day.count-Number(beforeRows.length>0)+Number(afterRows.length>0) : dateSlips.filter(slip=>activeRows(slip).length>0).length;
        next.dailyBetTotals[changed.date] = day;
        next.total = typeof next.total === 'number' ? Math.round((next.total-before.total+after.total)*100)/100 : totalsForRows(slips.flatMap(activeRows)).total;
    }
    function deleteLedgerEntry(state, selection, deletedAt) {
        const {slipIndex,rowIndex=null,expected} = selection;
        if (!Number.isInteger(slipIndex) || slipIndex < 0) throw new Error('请选择有效的注单');
        const previous = state.textBetSlips?.[slipIndex];
        if (!previous || previous.deletedAt || !activeRows(previous).length) throw new Error('该注单已删除或不存在，请刷新');
        // 数组不删除、不重排；快照校验防止其他页面更新后误删对应索引。
        if (typeof expected !== 'string' || JSON.stringify(previous) !== expected) throw new Error('该注单已在其他页面发生变化，请核对后重试');
        if (rowIndex !== null && (!Number.isInteger(rowIndex) || rowIndex < 0 || !previous.rows?.[rowIndex] || previous.rows[rowIndex].deletedAt)) throw new Error('该明细已删除或不存在');
        if (!deletedAt || Number.isNaN(Date.parse(deletedAt))) throw new Error('删除时间无效');
        const next = JSON.parse(JSON.stringify(state));
        next.deletionHistory = next.deletionHistory || [];
        const id = next.deletionHistory.reduce((max,event)=>Math.max(max,event.id),0)+1;
        const changed = next.textBetSlips[slipIndex];
        const target = rowIndex === null ? changed : changed.rows[rowIndex];
        const amount = rowIndex === null ? totalsForRows(activeRows(changed)).total : totalsForRows([target]).total;
        target.deletedAt = deletedAt;
        target.deletionId = id;
        next.deletionHistory.push({id,date:changed.date,slipIndex,rowIndex,deletedAt,amount});
        updateDeletedTotals(next,previous,changed);
        return next;
    }
    function lastDeletion(state, date) {
        return (state.deletionHistory || []).slice().reverse().find(event=>event.date===date && !event.restoredAt) || null;
    }
    function dateEntries(state,date) {
        return (state.textBetSlips || []).map((slip,slipIndex)=>({slipIndex,slip})).filter(({slip})=>slip.date===date&&activeRows(slip).length);
    }
    function ledgerDateSnapshot(state,date) { return JSON.stringify(dateEntries(state,date)); }
    function clearLedgerDate(state,date,expected,deletedAt) {
        const entries=dateEntries(state,date);
        if(!entries.length)throw new Error('所选日期暂无有效文字注单，无需清空');
        if(typeof expected!=='string'||ledgerDateSnapshot(state,date)!==expected)throw new Error('所选日期注单已变化，请刷新核对后再清空');
        if(!deletedAt||Number.isNaN(Date.parse(deletedAt)))throw new Error('删除时间无效');
        const next=JSON.parse(JSON.stringify(state));next.deletionHistory=next.deletionHistory||[];
        const id=next.deletionHistory.reduce((max,event)=>Math.max(max,event.id),0)+1;
        const amount=totalsForRows(entries.flatMap(({slip})=>activeRows(slip))).total;
        const rowCount=entries.reduce((sum,{slip})=>sum+activeRows(slip).length,0);
        for(const {slipIndex,slip} of entries){const changed=next.textBetSlips[slipIndex];changed.deletedAt=deletedAt;changed.deletionId=id;updateDeletedTotals(next,slip,changed);}
        next.deletionHistory.push({id,kind:'clearDate',date,deletedAt,amount,rowCount,slipCount:entries.length,entries:entries.map(({slipIndex})=>({slipIndex}))});
        return next;
    }
    function batchLedgerSlips(state,selections,date,action,targetDate,at) {
        const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
        if(!validDate(date)||!['delete','move'].includes(action))throw new Error('批量操作无效');
        if(!Array.isArray(selections)||!selections.length||new Set(selections.map(r=>r.slipIndex)).size!==selections.length)throw new Error('请勾选要操作的注单');
        if(!at||Number.isNaN(Date.parse(at)))throw new Error('操作时间无效');
        if(action==='move'){
            const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
            if(!validDate(targetDate)||targetDate>today||targetDate===date)throw new Error('请选择不同的今日或过去日期');
        }
        const entries=selections.map(({slipIndex,expected})=>{
            const slip=state.textBetSlips?.[slipIndex];
            if(!Number.isInteger(slipIndex)||slipIndex<0||!slip||slip.date!==date||!activeRows(slip).length||typeof expected!=='string'||JSON.stringify(slip)!==expected)throw new Error('所选注单已变化，请刷新核对后重新选择');
            return {slipIndex,slip};
        });
        const next=JSON.parse(JSON.stringify(state)),amount=totalsForRows(entries.flatMap(r=>activeRows(r.slip))).total;
        if(action==='delete'){
            next.deletionHistory??=[];const id=next.deletionHistory.reduce((max,r)=>Math.max(max,r.id),0)+1;
            for(const {slipIndex,slip}of entries){const changed=next.textBetSlips[slipIndex];changed.deletedAt=at;changed.deletionId=id;updateDeletedTotals(next,slip,changed);}
            next.deletionHistory.push({id,kind:'batchDelete',date,deletedAt:at,amount,slipCount:entries.length,entries:entries.map(({slipIndex})=>({slipIndex}))});
        }else{
            for(const {slipIndex}of entries){
                next.textBetSlips[slipIndex].date=targetDate;
                // 随整张注单移动仍有效的单条删除历史，允许在目标日期撤销它。
                for(const event of next.deletionHistory||[])if(event.slipIndex===slipIndex&&!event.restoredAt)event.date=targetDate;
            }
            next.dailyBetTotals??={};
            for(const day of [date,targetDate]){
                const before=dateEntries(state,day),after=dateEntries(next,day),oldTotal=totalsForRows(before.flatMap(r=>activeRows(r.slip))),newTotal=totalsForRows(after.flatMap(r=>activeRows(r.slip)));
                const totals={...(next.dailyBetTotals[day]||{})};
                for(const key of ['newao','oldao','xianggang','total'])totals[key]=typeof totals[key]==='number'?Math.round((totals[key]-oldTotal[key]+newTotal[key])*100)/100:newTotal[key];
                totals.count=typeof totals.count==='number'?totals.count-before.length+after.length:after.length;next.dailyBetTotals[day]=totals;
            }
            next.transferHistory??=[];next.transferHistory.push({from:date,to:targetDate,at,amount,entries:entries.map(({slipIndex})=>({slipIndex}))});
        }
        return next;
    }
    function restoreLastDeletion(state, date, expectedId, restoredAt) {
        const event = lastDeletion(state,date);
        if (!event || event.id !== expectedId) throw new Error('删除记录已变化，请核对后重试');
        if(event.kind==='clearDate'||event.kind==='batchDelete'){
            if(!restoredAt||Number.isNaN(Date.parse(restoredAt)))throw new Error('恢复时间无效');
            if(!Array.isArray(event.entries)||!event.entries.length||new Set(event.entries.map(r=>r.slipIndex)).size!==event.entries.length)throw new Error('批量删除记录无效，未修改数据');
            for(const {slipIndex} of event.entries){const slip=state.textBetSlips?.[slipIndex];if(!Number.isInteger(slipIndex)||!slip?.deletedAt||slip.date!==date||slip.deletionId!==event.id)throw new Error('清空记录已变化，无法一次撤销，请核对');}
            const next=JSON.parse(JSON.stringify(state));
            for(const {slipIndex} of event.entries){const previous=state.textBetSlips[slipIndex],changed=next.textBetSlips[slipIndex];delete changed.deletedAt;delete changed.deletionId;updateDeletedTotals(next,previous,changed);}
            next.deletionHistory.find(item=>item.id===event.id).restoredAt=restoredAt;
            return next;
        }
        const previous = state.textBetSlips?.[event.slipIndex];
        const target = event.rowIndex === null ? previous : previous?.rows?.[event.rowIndex];
        if (!target?.deletedAt || target.deletionId !== event.id || (event.rowIndex !== null && previous.deletedAt)) throw new Error('该条记录已变化，无法撤销本次删除');
        if (!restoredAt || Number.isNaN(Date.parse(restoredAt))) throw new Error('恢复时间无效');
        const next = JSON.parse(JSON.stringify(state));
        const changed = next.textBetSlips[event.slipIndex];
        const restored = event.rowIndex === null ? changed : changed.rows[event.rowIndex];
        delete restored.deletedAt;
        delete restored.deletionId;
        next.deletionHistory.find(item=>item.id===event.id).restoredAt = restoredAt;
        updateDeletedTotals(next,previous,changed);
        return next;
    }

    const api = { parse, expand, appendToLedger, poolNames, typeNames, combinations, groupsFor, groupLabel, zodiacNumbers, yearAnimal, accountCategory, fingerprintForRows, activeRows, totalsForRows, deleteLedgerEntry, ledgerDateSnapshot, clearLedgerDate, batchLedgerSlips, lastDeletion, restoreLastDeletion };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.BetSlip = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
