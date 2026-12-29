// The hours written in a task: « Travail 14h00 - 21h20 », « Dentiste à 9h », « Call 2:30 pm ».
// The planning reads them from the name and writes them back there: no second copy to keep in step.
const clock = /(\d{1,2})(?:(?:[hH]([0-5]\d)|\s[hH]\s([0-5]\d)|\s?[hH]|:([0-5]\d))(?:\s?([apAP])\.?[mM]\b)?|\s?([apAP])\.?[mM]\b)(?![\p{L}\d]|[:/]\d)/uy;
const bare = /(\d{1,2})(?=\s?[-–]|\s(?:à|a|to|إلى|الى)\s)/uy;
const between = /\s*[-–—→>]\s*|\s+(?:à|a|to|until|till|hasta|jusqu['’]à|إلى|الى|حتى)\s+/iuy;
const announced = /(?:^|[\s(])(?:à|a|vers|dès|@|at|from|around|las|partir de|الساعة)\s*$/iu;
const lasting = /(?:^|\s)(?:pendant|durant|en|for|during|durante|x|\+|environ)\s*$|\+$/iu;
const amount = /^\s*(?:de|d['’]|of|par|per|por|من)(?:\s|(?<=['’]))/iu;
const linking = /(?:^|\s)(?:à partir de|a las|à|a|de|vers|dès|@|at|from|around|الساعة|من)\s*$/iu;
const hour = 60, day = 1440;

const read = (pattern,text,index)=>{ pattern.lastIndex = index; return pattern.exec(text); };
function token(text,index){
    const found = read(clock,text,index);
    if(!found) return null;
    const [all,digits,joined,spaced,colon,late,only] = found;
    const half = (late || only)?.toLowerCase(), minutes = joined ?? spaced ?? colon;
    return {length:all.length,digits,half,minutes:minutes!==undefined,mark:half ? 'half' : colon!==undefined ? ':' : 'h',
        colon:colon!==undefined,value:toMinutes(Number(digits),Number(minutes || 0),half)};
}
function toMinutes(hours,minutes,half){
    if(half) return hours>=1 && hours<=12 ? (hours%12+(half==='p' ? 12 : 0))*hour+minutes : null;
    return hours<24 ? hours*hour+minutes : hours===24 && !minutes ? day : null;
}
// Without a word before it, « 2h » is how long something takes rather than when it starts.
const vague = digits=>!digits.startsWith('0') && Number(digits)<6;

function rangeAt(text,index){
    let first = token(text,index), size = first?.length;
    if(!first){
        const start = read(bare,text,index);
        if(!start) return null;
        first = {digits:start[1],loose:true};
        size = start[0].length;
    }
    const link = read(between,text,index+size);
    const last = link && token(text,index+size+link[0].length);
    if(!last) return null;
    if(first.loose || (last.half && !first.half)) first.value = toMinutes(Number(first.digits),first.value ? first.value%hour : 0,last.half);
    if(first.loose && !last.half && vague(first.digits) && !announced.test(text.slice(0,index)) && !/(?:^|\s)de\s*$/iu.test(text.slice(0,index))) return null;
    if(first.value==null || last.value===null || first.value===day || first.value%day===last.value%day) return null;
    return {index,length:size+link[0].length+last.length,start:first.value,end:last.value%day,single:false,join:link[0],style:style(first.loose ? last : first,last)};
}
function singleAt(text,index){
    const found = token(text,index);
    if(!found || found.value===null || found.value===day) return null;
    const before = text.slice(0,index);
    if(!announced.test(before) && (lasting.test(before) || amount.test(text.slice(index+found.length)) || !found.half && vague(found.digits))) return null;
    return {index,length:found.length,start:found.value,end:(found.value+hour)%day,single:true,join:' - ',style:style(found,found)};
}
function style(first,last){
    const minutes = first.minutes || last.minutes;
    const short = [first,last].find(({digits})=>Number(digits)<10);
    return {mark:last.mark,colon:last.colon,minutes,pad:short ? short.digits.startsWith('0') : minutes};
}

// The first range wins over a lone hour: « RDV 9h, travail 14h - 18h » is the work.
export function readTime(text){
    let lone = null;
    for(let index=0;index<text.length;index++){
        if(!/\d/.test(text[index])) continue;
        const previous = text[index-1];
        if(!previous || !/[\p{L}\d:.,/€$#]/u.test(previous)){
            const range = rangeAt(text,index);
            if(range) return range;
            lone ??= singleAt(text,index);
        }
        while(/\d/.test(text[index+1] || '')) index++;
    }
    return lone;
}

function write(minutes,{mark,colon,minutes:always,pad}){
    const value = minutes%day, rest = String(value%hour).padStart(2,'0');
    let hours = Math.floor(value/hour);
    const half = mark==='half' ? (hours<12 ? ' am' : ' pm') : '';
    if(half) hours = hours%12 || 12;
    const text = pad && !half ? String(hours).padStart(2,'0') : String(hours);
    if(half) return text+(always || value%hour ? ':'+rest : '')+half;
    return text+(colon ? ':'+rest : 'h'+(always || value%hour ? rest : ''));
}
// Same words, new hours, written the way they were. Without hours the mention goes away.
export function writeTime(text,time){
    const found = readTime(text);
    if(!found) return text;
    let before = text.slice(0,found.index), after = text.slice(found.index+found.length);
    if(time){
        if(time.start===found.start && time.end===found.end) return text;
        const lone = found.single && (time.end-time.start+day)%day===hour;
        return before+write(time.start,found.style)+(lone ? '' : found.join+write(time.end,found.style))+after;
    }
    if(/\(\s*$/.test(before) && /^\s*\)/.test(after)){ before = before.replace(/\(\s*$/,''); after = after.replace(/^\s*\)/,''); }
    before = before.replace(linking,'').replace(/[\s:;,@·|–—-]+$/u,'');
    if(!before) after = after.replace(/^[\s:;,·|–—-]+/u,'');
    else if(!/^[,;]/.test(after)) after = after.replace(/^[^\S\n]*[:·|–—-]*[^\S\n]*/u,'');
    return (before+(before && after && !/^[\n,;.!?)]/.test(after) ? ' ' : '')+after).trim();
}
