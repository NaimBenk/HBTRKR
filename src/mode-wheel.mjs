import { icon } from './icons.mjs';
import { reduced, morphPanel, slideBar } from './motion.mjs';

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
const modeSnap = 72;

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

// The wheel answers in the frame of the gesture; the view it asked for is built
// just after, once, even if several modes went by. Heavy pages never hold it back.
function afterPaint(run){
    let frame, timer;
    const cancel = ()=>{ cancelAnimationFrame(frame); clearTimeout(timer); };
    return {
        cancel,
        schedule(delay=0){
            cancel();
            frame = requestAnimationFrame(()=>{ timer = setTimeout(run,delay); });
            // A hidden tab has no frames: do not keep the change waiting.
            if(document.hidden){ cancel(); run(); }
        }
    };
}

export function bindWheel(root,select,{modes,t,phone,bindDial,centerToday,slideContent}){
    const label = mode => t(labels[mode]);
    const current = button('list','');
    current.setAttribute('aria-haspopup','true');
    current.setAttribute('aria-expanded','false');
    current.setAttribute('aria-live','polite');
    const strip = document.createElement('span');
    const {viewport,drum,preview} = createDrum();
    strip.append(viewport);
    current.replaceChildren(strip);
    root.replaceChildren(current);

    // On a computer every mode is in sight, one click away.
    const rail = document.createElement('div');
    rail.className = 'mode-rail';
    rail.setAttribute('role','group');

    const menu = document.createElement('div');
    menu.className = 'wheel-menu glass-toolbar';
    menu.popover = 'manual';
    menu.setAttribute('role','group');
    let opened = false;
    const hide = ()=>{
        if(opened) return;
        menu.hidePopover();
        root.classList.remove('is-open');
    };
    const close = ()=>{
        if(!opened) return;
        opened = false;
        menu.inert = true;
        current.setAttribute('aria-expanded','false');
        const morph = morphPanel(menu,root,false,menu.children);
        if(morph) morph.finished.then(hide,hide);
        else hide();
    };
    const outside = event=>{ if(!root.contains(event.target) && !menu.contains(event.target)) close(); };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    window.addEventListener('resize',close);
    document.addEventListener('keydown',event=>{
        if(event.key==='Escape' && opened){
            close();
            current.focus({preventScroll:true});
        }
    });
    document.body.append(menu);

    const at = delta => {
        const list = modes();
        return list[(list.indexOf(root.dataset.selectedMode)+delta%list.length+list.length)%list.length];
    };
    function distanceTo(mode){
        const list=modes(), from=list.indexOf(root.dataset.selectedMode);
        // The goals page leaves the list as soon as it closes.
        if(from<0) return 1;
        const delta=list.indexOf(mode)-from;
        return Math.abs(delta)>list.length/2 ? delta-Math.sign(delta)*list.length : delta;
    }
    // The rail and the menu are lists read from top to bottom: the page comes from the side of the mode pressed.
    function placeOf(mode){
        const list=modes(), from=list.indexOf(root.dataset.selectedMode);
        return from<0 ? 1 : list.indexOf(mode)-from;
    }
    let shown, travel = 0, vertical = false;
    const content = afterPaint(()=>{
        const mode = root.dataset.selectedMode, step = travel;
        travel = 0;
        if(mode===shown) return;
        shown = mode;
        select(mode);
        if(step) slideContent(step,vertical);
    });
    function choose(mode,step=placeOf(mode),isVertical=true){
        close();
        const again = mode===root.dataset.selectedMode;
        if(!again){
            travel = step;
            vertical = isVertical;
            paint(mode);
        } else if(!phone()){
            slideRail(mode,true);
            return centerToday();
        } else if(shown===mode) return select(mode);
        // While the finger is still turning the wheel, only the mode it rests on is built.
        content.schedule(root.classList.contains('is-scrubbing') ? 60 : 0);
    }
    // The rail is a switch like the others: one bar, which travels.
    let railPlace = -1;
    function slideRail(mode,pressed=false){
        const place = [...rail.children].findIndex(item=>item.dataset.mode===mode), from = railPlace;
        const live = getComputedStyle(rail,'::before').transform;
        railPlace = place;
        rail.style.setProperty('--mode-position',place);
        rail.classList.toggle('is-set',place>=0);
        if(from>=0 && place>=0 && (from!==place || pressed)) slideBar(rail,from,place,true,live,'.2rem');
    }
    // The bar can also be taken and dropped on another mode, as on every other switch.
    let drag = null, dragged = false;
    const drop = ()=>{ drag = null; rail.classList.remove('is-swipe-tracking'); };
    rail.addEventListener('pointerdown',event=>{
        if(!event.isPrimary || event.button!==0) return;
        dragged = false;
        if(railPlace>=0) drag = {id:event.pointerId,x:event.clientX,y:event.clientY,start:railPlace,moving:false};
    });
    rail.addEventListener('pointermove',event=>{
        if(drag?.id!==event.pointerId) return;
        const distance = event.clientY-drag.y, last = rail.children.length-1;
        if(!drag.moving){
            if(Math.abs(distance)<8 || Math.abs(distance)<=Math.abs(event.clientX-drag.x)*1.15) return;
            drag.moving = true;
            rail.setPointerCapture(event.pointerId);
            rail.classList.add('is-swipe-tracking');
        }
        const step = last ? rail.children[1].offsetTop-rail.children[0].offsetTop : 1;
        railPlace = Math.max(0,Math.min(last,drag.start+distance/step));
        rail.style.setProperty('--mode-position',railPlace);
    });
    rail.addEventListener('pointerup',event=>{
        if(drag?.id!==event.pointerId) return;
        dragged = drag.moving;
        drop();
        if(!dragged) return;
        const mode = rail.children[Math.round(railPlace)].dataset.mode;
        if(mode===root.dataset.selectedMode) slideRail(mode);
        else choose(mode);
    });
    rail.addEventListener('pointercancel',()=>{
        const moving = drag?.moving;
        drop();
        if(moving) slideRail(root.dataset.selectedMode);
    });
    rail.addEventListener('click',event=>{
        if(dragged && event.detail){ event.preventDefault(); event.stopPropagation(); }
    },true);
    function paint(mode){
        const direction=distanceTo(mode);
        const changed = root.dataset.selectedMode !== mode;
        root.dataset.selectedMode = mode;
        current.setAttribute('aria-label',label(mode));
        current.title = label(mode);
        for(const [i,node] of [...drum.children].entries()){
            const value=label(at(i-1));
            if(node.textContent!==value) node.textContent=value;
        }
        if(phone() && changed && !root.classList.contains('is-scrubbing') && !reduced.matches){
            preview(-Math.sign(direction),false,true);
            preview(0,true);
        }
        const list = modes();
        if([...rail.children].map(item=>item.dataset.mode+item.title).join()!==list.map(key=>key+label(key)).join()){
            rail.replaceChildren(...list.map(key=>{
                const item = button(symbols[key],label(key));
                item.className = 'rail-button';
                item.dataset.mode = key;
                item.append(label(key));
                item.onclick = ()=>choose(key);
                return item;
            }));
        }
        slideRail(mode);
        for(const item of rail.children) item.setAttribute('aria-pressed',String(item.dataset.mode===mode));
    }
    // Called by the application once its own state is settled: it always has the last word.
    root.renderMode = mode => {
        // A refresh of the view being left must not undo a change on its way.
        if(mode===shown && mode!==root.dataset.selectedMode && travel) return;
        content.cancel();
        travel = 0;
        shown = mode;
        paint(mode);
    };
    function open(focus=false){
        const bounds = root.getBoundingClientRect();
        menu.replaceChildren(...modes().map(mode=>{
            const item = button(symbols[mode],label(mode));
            item.dataset.mode = mode;
            item.setAttribute('aria-pressed',String(mode===root.dataset.selectedMode));
            item.append(label(mode));
            item.onclick = event=>{
                choose(mode);
                if(!event.detail) current.focus({preventScroll:true});
            };
            return item;
        }));
        opened = true;
        menu.inert = false;
        menu.setAttribute('aria-label',root.getAttribute('aria-label') || '');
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
    const rtl = () => document.documentElement.dir === 'rtl' ? -1 : 1;
    function keyboard(event){
        const delta = {ArrowLeft:-rtl(),ArrowRight:rtl(),ArrowUp:-1,ArrowDown:1}[event.key];
        if(!delta && !['Home','End'].includes(event.key)) return;
        event.preventDefault();
        const list = modes(), index = list.indexOf(event.target.dataset.mode || root.dataset.selectedMode);
        const mode = delta ? list[(index+delta+list.length)%list.length] : list.at(event.key==='Home'?0:-1);
        const group = event.currentTarget;
        if(group===root) choose(mode,delta || placeOf(mode),!/Left|Right/.test(event.key));
        else group.querySelector('[data-mode='+mode+']').focus();
    }
    root.onkeydown = menu.onkeydown = rail.onkeydown = keyboard;
    root.onclick = ()=>{ opened ? close() : open(true); };
    bindDial(root,(step,isVertical)=>{
        const mode = at(step);
        if(mode!==root.dataset.selectedMode) choose(mode,isVertical ? step : -step,isVertical);
    },preview);
    root.rail = rail;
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
