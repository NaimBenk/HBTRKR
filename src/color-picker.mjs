import { icon } from './icons.mjs';
import { isHex } from './preferences.mjs';

// The site's own colour picker: a field for the shade, a rail for the hue, the code
// and the last colours used. The same one serves the days, the accents and the studio.
const recentKey = 'hbtrk:colors';
const clamp = (value,max = 1)=>Math.min(max,Math.max(0,value));

export function toHsv(hex){
    const [r,g,b] = hex.slice(1).match(/../g).map(part=>parseInt(part,16)/255);
    const max = Math.max(r,g,b), range = max-Math.min(r,g,b);
    const hue = !range ? 0 : max === r ? ((g-b)/range+6)%6 : max === g ? (b-r)/range+2 : (r-g)/range+4;
    return [hue*60,max && range/max,max];
}
export function fromHsv(h,s,v){
    const part = n=>{
        const k = (n+h/60)%6;
        return Math.round((v-v*s*Math.max(0,Math.min(k,4-k,1)))*255).toString(16).padStart(2,'0');
    };
    return '#'+part(5)+part(3)+part(1);
}
function recentColors(){
    try { return JSON.parse(localStorage.getItem(recentKey)).filter(isHex).slice(0,7); } catch { return []; }
}

// The last swatch of a row: every hue until it is used, then the chosen colour itself.
export function customSwatch(value,label){
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'custom-color';
    button.title = label;
    button.setAttribute('aria-label',label);
    button.setAttribute('aria-haspopup','dialog');
    if(isHex(value)){
        button.classList.add('is-used');
        button.style.setProperty('--custom',value);
    }
    return button;
}

// input runs while the colour moves, change once when the panel closes on a new colour.
export function pickColor(anchor,{value,t,input,change}){
    const start = isHex(value) ? value : recentColors()[0] || '#63c99a';
    let [h,s,v] = toHsv(start), current = start, touched = false;
    const make = (tag,className)=>{
        const node = document.createElement(tag);
        node.className = className;
        return node;
    };
    const panel = make('div','choice-panel color-panel');
    panel.popover = 'auto';
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-label',t('Couleur libre'));
    const area = make('div','color-area'), thumb = document.createElement('i');
    area.tabIndex = 0;
    area.setAttribute('role','slider');
    area.setAttribute('aria-label',t('Nuance'));
    area.append(thumb);
    const hue = make('input','color-hue');
    hue.type = 'range';
    hue.name = 'color-hue';
    hue.max = 359;
    hue.setAttribute('aria-label',t('Teinte'));
    const foot = make('div','color-foot'), now = make('i','color-now');
    const code = make('input','app-input');
    code.name = 'color-code';
    code.maxLength = 7;
    code.spellcheck = false;
    code.dir = 'ltr';
    code.setAttribute('aria-label',t('Code couleur'));
    const done = make('button','app-button app-button--primary');
    done.type = 'button';
    done.setAttribute('aria-label',t('Valider'));
    done.append(icon('check'));
    foot.append(now,code,done);
    panel.append(area,hue,foot);
    const recent = recentColors();
    if(recent.length){
        const row = make('div','color-recent');
        row.append(...recent.map(color=>{
            const button = make('button','');
            button.type = 'button';
            button.title = color;
            button.setAttribute('aria-label',color);
            button.style.background = color;
            button.onclick = ()=>{ set(...toHsv(color)); panel.hidePopover(); };
            return button;
        }));
        panel.append(row);
    }
    function paint(){
        panel.style.setProperty('--hue',h);
        panel.style.setProperty('--now',current);
        thumb.style.left = s*100+'%';
        thumb.style.top = (1-v)*100+'%';
        hue.value = Math.round(h);
        if(document.activeElement !== code) code.value = current;
        area.setAttribute('aria-valuetext',current);
        area.setAttribute('aria-valuenow',Math.round(s*100));
    }
    function set(nextH,nextS,nextV){
        [h,s,v] = [nextH,nextS,nextV];
        current = fromHsv(h,s,v);
        touched = true;
        paint();
        input?.(current);
    }
    const follow = event=>{
        const box = area.getBoundingClientRect();
        set(h,clamp((event.clientX-box.left)/box.width),1-clamp((event.clientY-box.top)/box.height));
    };
    area.onpointerdown = event=>{ area.setPointerCapture(event.pointerId); follow(event); };
    area.onpointermove = event=>{ if(area.hasPointerCapture(event.pointerId)) follow(event); };
    area.onkeydown = event=>{
        const step = event.shiftKey ? .1 : .02;
        const [x,y] = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key] || [];
        if(x === undefined) return;
        event.preventDefault();
        set(h,clamp(s+x*step),clamp(v+y*step));
    };
    hue.oninput = ()=>set(+hue.value,s || .6,v || .8);
    code.oninput = ()=>{
        const typed = '#'+code.value.replace(/[^0-9a-f]/gi,'').toLowerCase();
        if(isHex(typed)) set(...toHsv(typed));
    };
    code.onblur = paint;
    done.onclick = ()=>{ touched = true; panel.hidePopover(); };
    panel.onkeydown = event=>{
        // Escape gives the first colour back, Enter keeps the new one.
        if(event.key === 'Escape'){
            event.preventDefault();
            event.stopPropagation();
            if(touched) input?.(isHex(value) ? value : null);
            touched = false;
            panel.hidePopover();
        } else if(event.key === 'Enter' && event.target !== done){
            event.preventDefault();
            panel.hidePopover();
        }
    };
    panel.ontoggle = event=>{
        if(event.newState !== 'closed') return;
        window.removeEventListener('resize',close);
        if(touched){
            try { localStorage.setItem(recentKey,JSON.stringify([current,...recentColors().filter(color=>color !== current)].slice(0,7))); } catch {}
            change?.(current);
        }
        if(anchor.isConnected) anchor.focus({preventScroll:true});
        setTimeout(()=>panel.remove(),200);
    };
    const close = ()=>panel.hidePopover();
    window.addEventListener('resize',close);
    // Beside a full-screen window or inside a dialog, a popover always comes out on top.
    (anchor.closest('dialog') || document.body).append(panel);
    paint();
    panel.showPopover();
    const from = anchor.getBoundingClientRect(), width = panel.offsetWidth, height = panel.offsetHeight;
    // In the top bar of a computer the panel ends where the bar ends.
    const end = anchor.closest('#deskTools')?.getBoundingClientRect().right || innerWidth-12;
    const left = Math.max(12,Math.min(end-width,from.left+from.width/2-width/2));
    const below = from.bottom+8+height < innerHeight-8 || from.top < height+16;
    const top = Math.max(12,Math.min(innerHeight-height-12,below ? from.bottom+8 : from.top-height-8));
    panel.style.left = left+'px';
    panel.style.top = top+'px';
    panel.style.transformOrigin = (from.left+from.width/2-left)+'px '+(below ? '0' : '100%');
    area.focus({preventScroll:true});
    return panel;
}
