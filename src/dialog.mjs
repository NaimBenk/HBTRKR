import { icon } from './icons.mjs';

// Every window grows out of the control that opened it and returns there, like the
// menu does. The gesture itself is CSS (controls.css); this only says where it starts.
let pressed = null;
function remember(event){
    const control = event.target.closest?.('button,summary,a,label,[role=button]');
    const box = control?.getBoundingClientRect();
    // A drag on the schedule opens its window under the finger, without any button.
    if(box?.width) pressed = {x:box.left+box.width/2,y:box.top+box.height/2,at:performance.now()};
    else if(event.clientX || event.clientY) pressed = {x:event.clientX,y:event.clientY,at:performance.now()};
}
for(const name of ['pointerup','click']) globalThis.document?.addEventListener?.(name,remember,true);

export function popupOrigin(element){
    const from = pressed && performance.now()-pressed.at < 1200 ? pressed : null;
    for(const key of ['x','y']){
        if(from) element.style.setProperty('--pop-'+key,Math.round(from[key])+'px');
        else element.style.removeProperty('--pop-'+key);
    }
}
// The page holds still behind a window. One class instead of a rule that would make the
// browser search the whole page again after every change.
export function syncWindows(){
    document.documentElement.classList.toggle('has-window',!!document.querySelector('dialog[open],[aria-modal="true"].flex,#navPanel[aria-hidden="false"]'));
}
globalThis.document?.addEventListener?.('close',syncWindows,true);
export function openPopup(dialog){
    if(dialog.open) return;
    popupOrigin(dialog);
    dialog.showModal();
    syncWindows();
}
// A window that empties or removes itself waits until it is out of sight.
export const afterClose = run => setTimeout(run,260);

// The site's own question, instead of the browser's. Resolves to true or false.
export function askConfirm({title,text = '',action,cancel,symbol = 'trash',danger = true}){
    const make = (tag,className,label)=>{
        const node = document.createElement(tag);
        if(className) node.className = className;
        if(label) node.textContent = label;
        return node;
    };
    const dialog = make('dialog','glass work-dialog confirm-dialog'+(danger ? ' is-danger' : ''));
    dialog.setAttribute('role','alertdialog');
    dialog.setAttribute('aria-labelledby','confirmTitle');
    const mark = make('div','confirm-mark');
    mark.append(icon(symbol));
    const heading = make('h2','',title);
    heading.id = 'confirmTitle';
    const actions = make('footer');
    const no = make('button','app-button',cancel), yes = make('button','app-button '+(danger ? 'work-danger' : 'app-button--primary'),action);
    no.type = yes.type = 'button';
    actions.append(no,yes);
    dialog.append(mark,heading);
    if(text){
        const body = make('p','frost-muted',text);
        body.id = 'confirmText';
        dialog.setAttribute('aria-describedby','confirmText');
        dialog.append(body);
    }
    dialog.append(actions);
    document.body.append(dialog);
    dismissOutside(dialog);
    return new Promise(resolve=>{
        let answer = false;
        yes.onclick = ()=>{ answer = true; dialog.close(); };
        no.onclick = ()=>dialog.close();
        dialog.addEventListener('close',()=>{ resolve(answer); afterClose(()=>dialog.remove()); },{once:true});
        openPopup(dialog);
        no.focus({preventScroll:true});
    });
}

// Both ends of a click must land outside. Dragging out of an editor keeps it open.
export function dismissOutside(dialog,dismiss=()=>dialog.close()){
    function outside(event){
        if(event.target!==dialog) return false;
        const box=dialog.getBoundingClientRect();
        return event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom;
    }
    let startedOutside=false;
    dialog.onpointerdown=event=>{ startedOutside=outside(event); };
    dialog.onclick=event=>{
        if(startedOutside && outside(event)) dismiss();
        startedOutside=false;
    };
}
