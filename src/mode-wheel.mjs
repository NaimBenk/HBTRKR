import { icon } from './icons.mjs';
import { reduced, trackDial, dialMomentum, morphPanel } from './motion.mjs';

const labels = {badging:'Salaire',schedule:'Planning',habits:'Habitudes',tasks:'Tâches',notes:'Notes',goals:'Objectifs'};
const symbols = {badging:'clock',schedule:'calendar',habits:'rhythm',tasks:'list',notes:'notes',goals:'summit'};
export { labels as modeLabels, symbols as modeSymbols };

function button(symbol,label){
    const node = document.createElement('button');
    node.type = 'button';
    node.title = label;
    node.setAttribute('aria-label',label);
    node.append(icon(symbol));
    return node;
}

// Both phone wheels settle at the same pace.
export const modeSnap = 72;

export function createDrum(duration=modeSnap){
    const rtl = () => document.documentElement.dir === 'rtl' ? -1 : 1;
    const drum = document.createElement('b');
    drum.className = 'mode-drum';
    drum.setAttribute('aria-hidden','true');
    const viewport = document.createElement('b');
    viewport.className = 'mode-viewport';
    viewport.append(drum);
    for(let i=0;i<3;i++) drum.append(document.createElement('b'));
    let snap, verticalDrum=true;
    function preview(offset,finish=false,vertical=verticalDrum){
        snap?.cancel();
        verticalDrum=vertical;
        drum.classList.toggle('horizontal',!vertical);
        if(reduced.matches) offset=0;
        const previous = drum.style.transform;
        drum.classList.toggle('moving',offset!==0);
        drum.style.transform=vertical ? 'translateY('+(-100*offset)+'%)' : 'translateX('+(100*offset*rtl())+'%)';
        if(finish && previous && previous!==drum.style.transform && !reduced.matches){
            drum.classList.add('moving');
            snap=drum.animate([{transform:previous},{transform:'none'}],{duration,easing:'ease-out'});
            snap.onfinish=()=>drum.classList.remove('moving');
        }
    }
    return {viewport,drum,preview};
}

export function bindWheel(root,select,{modes,t,phone,bindDial,centerToday,slideContent}){
    const reel = document.createElement('div');
    reel.className = 'mode-reel';
    reel.setAttribute('aria-hidden','true');
    for(let i=0;i<5;i++) reel.append(document.createElement('span'));
    const previous = button('next',''), next = button('next',''), current = button('list','');
    current.setAttribute('aria-haspopup','true');
    current.setAttribute('aria-expanded','false');
    current.setAttribute('aria-live','polite');
    root.replaceChildren(previous,current,next,reel);
    const menu = document.createElement('div');
    menu.className = 'wheel-menu glass-toolbar';
    menu.popover = 'manual';
    let clickTimer, opened = false;
    const hide = ()=>{
        if(opened) return;
        menu.hidePopover();
        root.classList.remove('is-open');
    };
    const close = ()=>{
        clearTimeout(clickTimer);
        if(!opened) return;
        opened = false;
        menu.inert = true;
        current.setAttribute('aria-expanded','false');
        const morph = morphPanel(menu,root,false,menu.children);
        if(morph) morph.finished.then(hide,hide);
        else hide();
    };
    document.addEventListener('pointerdown',event=>{
        if(!root.contains(event.target) && !menu.contains(event.target)) close();
    });
    document.addEventListener('focusin',event=>{
        if(!root.contains(event.target) && !menu.contains(event.target)) close();
    });
    window.addEventListener('resize',close);
    document.addEventListener('keydown',event=>{
        if(event.key==='Escape' && opened){
            close();
            current.focus({preventScroll:true});
        }
    });
    document.body.append(menu);
    let pointer, ignoreClick = false, lastWheel = 0;
    const rtl = () => document.documentElement.dir === 'rtl' ? -1 : 1;
    const at = delta => {
        const list = modes();
        return list[(list.indexOf(root.dataset.selectedMode)+delta%list.length+list.length)%list.length];
    };
    const label = mode => t(labels[mode]);
    function modeLabel(node,mode,centered){
        if(node.dataset.key!==mode || node.textContent!==label(mode)){
            const text=document.createElement('b');
            text.textContent=label(mode);
            node.className='mode-label';
            node.dataset.key=mode;
            node.replaceChildren(icon(symbols[mode]),text);
        }
        node.toggleAttribute('data-central',centered);
    }
    function distanceTo(mode){
        const list=modes(), from=list.indexOf(root.dataset.selectedMode);
        // The goals page leaves the wheel as soon as it closes.
        if(from<0) return 1;
        const delta=list.indexOf(mode)-from;
        return Math.abs(delta)>list.length/2 ? delta-Math.sign(delta)*list.length : delta;
    }
    const choose = (mode,step=distanceTo(mode),vertical=false) => {
        close();
        select(mode);
        if(step) slideContent(step,vertical);
        current.focus({preventScroll:true});
    };
    const strip = document.createElement('span');
    const modeSpeed = 1.8;
    const {viewport,drum,preview} = createDrum();
    strip.append(viewport);
    // Offset is measured in labels relative to the selected mode. A new click
    // starts from the visible position, even while the previous move is settling.
    let frame, offset=0;
    const columns = ()=>Math.min(3,modes().length);
    function stopTravel(){
        cancelAnimationFrame(frame);
        offset=0;
        root.classList.remove('travelling');
    }
    function paint(position){
        offset=position;
        const axis=rtl(), count=columns();
        const center=count===3 ? 1 : axis===1 ? 0 : 1;
        root.style.setProperty('--label-width',100/count+'%');
        root.classList.add('travelling');
        for(let i=0;i<reel.children.length;i++){
            const item=reel.children[i];
            const index=i-2-Math.round(position);
            const distance=(index+position)*axis;
            const focus=Math.max(0,1-Math.abs(distance));
            modeLabel(item,at(index),focus>=.5);
            item.style.transform='translate3d('+(center+distance)*100+'%,0,0)';
            item.style.setProperty('--focus',focus);
        }
    }
    function settle(from,gliding=false){
        cancelAnimationFrame(frame);
        if(reduced.matches || phone() || Math.abs(from)<.002) return stopTravel();
        const duration=(150+Math.min(1.5,Math.abs(from))*190) / modeSpeed;
        // The new view renders in this same task: count from the first frame it leaves free.
        let start;
        function tick(now){
            start ??= now;
            const progress=(now-start)/duration;
            if(progress>=1 || reduced.matches) return stopTravel();
            const eased=gliding ? 1-(1-progress)**3 : progress*progress*(3-2*progress);
            paint(from*(1-eased));
            frame=requestAnimationFrame(tick);
        }
        paint(from);
        frame=requestAnimationFrame(tick);
    }
    root.renderMode = mode => {
        const direction=distanceTo(mode);
        const changed = root.dataset.selectedMode !== mode;
        root.dataset.selectedMode = mode;
        for(const [item,key] of [[previous,at(-1)],[next,at(1)],[current,mode]]){
            item.setAttribute('aria-label',label(key));
            item.title = label(key);
        }
        if(!phone()){
            const help=t('Clic pour revenir à aujourd’hui, double-clic pour choisir un mode');
            current.title=label(mode)+' · '+help;
            current.setAttribute('aria-description',help);
        } else current.removeAttribute('aria-description');
        previous.hidden = modes().length<3;
        for(const [item,key] of [[previous,at(-1)],[current,mode],[next,at(1)]]){
            item.setAttribute('aria-pressed',String(item===current));
            if(phone() && item===current){
                if(strip.parentElement!==current) current.replaceChildren(strip);
                for(const [i,node] of [...drum.children].entries()){
                    const value=label(at(i-1));
                    if(node.textContent!==value) node.textContent=value;
                }
                if(changed && !root.classList.contains('is-scrubbing') && !reduced.matches){
                    preview(-Math.sign(direction),false,true);
                    preview(0,true);
                }
                continue;
            }
            const text=item.querySelector('.mode-label') || document.createElement('span');
            modeLabel(text,key,item===current);
            if(!text.parentNode) item.replaceChildren(text);
        }
        if(phone() || reduced.matches) stopTravel();
        else if(changed && pointer?.axis!=='x' && root.offsetWidth) settle(offset+direction);
    };
    function open(focus=false){
        const bounds = root.getBoundingClientRect();
        menu.replaceChildren(...modes().map(mode=>{
            const item = button(symbols[mode],label(mode));
            item.dataset.mode = mode;
            item.setAttribute('aria-pressed',String(mode===root.dataset.selectedMode));
            item.append(label(mode));
            item.onclick = ()=>choose(mode);
            return item;
        }));
        opened = true;
        menu.inert = false;
        current.setAttribute('aria-expanded','true');
        menu.style.minWidth = bounds.width+'px';
        if(!menu.matches(':popover-open')) menu.showPopover();
        root.classList.add('is-open');
        // The menu covers its wheel, as the main menu covers its button.
        const top = bounds.top+bounds.height/2 > innerHeight/2 ? bounds.bottom-menu.offsetHeight : bounds.top;
        menu.style.top = Math.max(4,Math.min(innerHeight-menu.offsetHeight-4,top))+'px';
        menu.style.left = Math.max(4,Math.min(innerWidth-menu.offsetWidth-4,bounds.left+(bounds.width-menu.offsetWidth)/2))+'px';
        morphPanel(menu,root,true,menu.children);
        if(focus) menu.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    }
    function keyboard(event){
        const delta = {ArrowLeft:-rtl(),ArrowRight:rtl(),ArrowUp:-1,ArrowDown:1}[event.key];
        if(!delta && !['Home','End'].includes(event.key)) return;
        event.preventDefault();
        const list = modes(), index = list.indexOf(event.target.dataset.mode || root.dataset.selectedMode);
        const mode = delta ? list[(index+delta+list.length)%list.length] : list.at(event.key==='Home'?0:-1);
        if(menu.contains(event.target)) menu.querySelector('[data-mode='+mode+']').focus();
        else choose(mode);
    }
    root.onkeydown = menu.onkeydown = keyboard;
    root.onclick = event=>{
        if(ignoreClick && event.detail) return;
        const target = event.target.closest('button');
        clearTimeout(clickTimer);
        if(phone() || (target===current && !event.detail)){
            opened ? close() : open(true);
        } else if(target===current){
            if(opened) close();
            else if(event.detail===2) open(true);
            else if(event.detail===1) clickTimer=setTimeout(centerToday,320);
        } else if(target){
            const step=target===next ? 1 : -1;
            choose(at(step),step);
        }
    };
    bindDial(root,(step,vertical)=>{
        const mode = at(step);
        if(mode!==root.dataset.selectedMode) choose(mode,vertical ? step : -step,vertical);
    },preview);
    root.onwheel = event=>{
        if(phone() || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        const delta = Math.abs(event.deltaX)>Math.abs(event.deltaY) ? event.deltaX*rtl() : event.deltaY;
        if(!delta || performance.now()-lastWheel<230) return;
        lastWheel = performance.now();
        choose(at(Math.sign(delta)));
    };
    function cancelDrag(){
        if(pointer?.axis==='x') settle(offset);
        pointer=null;
    }
    root.onpointerdown = event=>{
        if(!event.isPrimary || event.button!==0) return;
        ignoreClick = false;
        if(phone()) return;
        clearTimeout(clickTimer);
        pointer = {id:event.pointerId,x:event.clientX,y:event.clientY,step:current.offsetWidth,time:event.timeStamp};
    };
    root.onpointermove = event=>{
        if(pointer?.id!==event.pointerId) return;
        const dx = event.clientX-pointer.x, dy = event.clientY-pointer.y;
        if(!pointer.axis && Math.max(Math.abs(dx),Math.abs(dy))>6){
            pointer.axis = Math.abs(dy)>Math.abs(dx) ? 'y' : 'x';
            root.setPointerCapture(event.pointerId);
            ignoreClick = true;
        }
        if(pointer.axis==='x'){
            if(pointer.origin===undefined){
                cancelAnimationFrame(frame);
                pointer.origin=offset;
            }
            trackDial(pointer,dx*rtl()/pointer.step,event.timeStamp);
            paint(pointer.origin+pointer.position);
            return;
        }
        if(pointer.axis!=='y' || dy>-18) return;
        if(!opened) open();
        if(event.clientY>root.getBoundingClientRect().top-50) return;
        for(const item of menu.children){
            const rect = item.getBoundingClientRect();
            item.classList.toggle('aimed',event.clientX>=rect.left && event.clientX<=rect.right &&
                event.clientY>=rect.top && event.clientY<=rect.bottom);
        }
    };
    root.onpointerup = event=>{
        if(pointer?.id!==event.pointerId) return;
        const dx = event.clientX-pointer.x;
        const axis = pointer.axis;
        if(axis==='x'){
            const position=pointer.origin+dx*rtl()/pointer.step;
            const drift=dialMomentum(pointer,event.timeStamp);
            const step=Math.round(-position-drift);
            const mode=at(step);
            if(mode!==root.dataset.selectedMode) choose(mode,step);
            settle(position+step,drift*(position+step)<0);
        }
        pointer=null;
        if(axis==='y' && opened){
            const item = menu.querySelector('.aimed');
            if(item && event.clientY<root.getBoundingClientRect().top-50) choose(item.dataset.mode);
        }
    };
    root.onlostpointercapture = cancelDrag;
    root.onpointercancel = ()=>{ cancelDrag(); close(); };
}

export function modeOrderControls(checks,preferences,t,save){
    const group = checks[0].parentElement.parentElement;
    for(const input of checks){
        const row = document.createElement('div');
        row.append(input.parentElement);
        for(const [symbol,delta] of [['up',-1],['down',1]]){
            const move = button(symbol,'');
            move.onclick = ()=>{
                const order = preferences.modeOrder.slice();
                const index = order.indexOf(input.value);
                order.splice(index,1);
                order.splice(index+delta,0,input.value);
                save('modeOrder',order);
                move.focus({preventScroll:true});
            };
            row.append(move);
        }
        group.append(row);
    }
    return ()=>{
        const order = preferences.modeOrder;
        for(const [index,mode] of order.entries()){
            const row = checks.find(input=>input.value===mode).parentElement.parentElement;
            group.append(row);
            row.querySelectorAll('button').forEach((item,i)=>{
                item.disabled = i ? index===order.length-1 : index===0;
                item.title = t(i?'Descendre':'Monter')+' · '+t(labels[mode]);
                item.setAttribute('aria-label',item.title);
            });
        }
    };
}
