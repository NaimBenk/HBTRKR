import { WRITER_VERSION, equal, habitId, isCheck, changesBetween, inverseChanges, applyChanges, clone } from './sync-model.mjs';
import { checkStorage, encodeDocument } from './firestore-storage.mjs';
import { retryDelay } from './sync-errors.mjs';

// Every unacknowledged batch has its own immutable localStorage key. Two tabs
// cannot overwrite one another's queue; only the server acknowledgement removes it.
export class SyncClient {
    constructor({ uid, storage, send, normalize, onView, onStatus, onConflict, online = () => true, id = () => crypto.randomUUID() }){
        Object.assign(this, { storage, send, normalize, onView, onStatus, onConflict, online, id });
        this.prefix = `hbtrk:sync:v3:${encodeURIComponent(uid)}:`;
        this.stream = id();
        this.sequence = 0;
        this.journal = new Map();
        this.histories = new Map();
        this.remote = null;
        this.view = null;
        this.serverConfirmed = false;
        this.stopped = false;
        this.retryAttempt = 0;
        this.readError = null;
        this.writeError = null;
        const cached = this.read('cache-v4') ?? this.read('cache');
        if(cached) this.receive(cached, false);
    }
    read(suffix){
        const raw = this.storage.getItem(this.prefix + suffix);
        if(!raw) return null;
        // Never silently discard a corrupt pending batch or cache.
        return JSON.parse(raw);
    }
    write(suffix, value){
        const text = JSON.stringify(value);
        this.storage.setItem(this.prefix + suffix, text);
        return text;
    }
    removeAcknowledged(keys){
        for(const key of [keys].flat()){
            this.storage.removeItem(key);
            this.journal.delete(key);
        }
    }
    batches(){
        const groups = new Map(), pending=new Map();
        for(let i = 0; i < this.storage.length; i++){
            const key = this.storage.key(i);
            // Older tabs must never acknowledge or remove a new operation.
            // Still replay legacy journals through the field-level conflict checks.
            if(!key?.startsWith(this.prefix + 'op4:') && !key?.startsWith(this.prefix + 'op:')) continue;
            const batch = this.journal.get(key) ?? JSON.parse(this.storage.getItem(key));
            if(!batch || !Array.isArray(batch.changes) || !batch.stream || !Number.isInteger(batch.sequence)) throw new Error('invalid-local-operation');
            if(![this.prefix+'op:'+batch.id,this.prefix+'op4:'+batch.id].includes(key)) throw new Error('invalid-local-operation');
            if(!batch.storageKey) Object.defineProperty(batch,'storageKey',{value:key});
            pending.set(key,batch);
            if(!groups.has(batch.stream)) groups.set(batch.stream, []);
            groups.get(batch.stream).push(batch);
        }
        this.journal=pending;
        for(const group of groups.values()) group.sort((a,b) => a.sequence-b.sequence);
        const result = [];
        while(groups.size){
            const group = [...groups.values()].sort((a,b) => a[0].createdAt-b[0].createdAt || a[0].id.localeCompare(b[0].id))[0];
            const batch = group.shift();
            result.push(batch);
            if(!group.length) groups.delete(batch.stream);
        }
        return result;
    }
    history(key='undo'){
        const raw=this.storage.getItem(this.prefix+key);
        if(!raw) return [];
        const cached=this.histories.get(key);
        if(cached?.raw===raw) return cached.items;
        const items=JSON.parse(raw);
        this.histories.set(key,{raw,items});
        return items;
    }
    savedConflicts(){
        const entries = this.read('conflicts') || [];
        const unique = new Map(entries.map(entry => [
            entry.batch?.id ? 'batch:' + entry.batch.id : 'undo:' + JSON.stringify(entry), entry
        ]));
        return [...unique.values()];
    }
    storeHistory(history,key='undo'){
        history = history.slice(-20);
        while(history.length && JSON.stringify(history).length > 250000) history.shift();
        this.write(key, history);
    }
    status(){
        if(this.stopped) return;
        if(!this.online()) this.onStatus('offline');
        else if(this.readError || this.writeError) this.onStatus('error', this.readError || this.writeError);
        else if(this.journal.size) this.onStatus('saving');
        else this.onStatus(this.savedConflicts().length ? 'conflict' : this.serverConfirmed ? 'saved' : 'loading');
    }
    failRead(error){
        if(this.stopped) return;
        this.readError = error;
        this.status();
    }
    receive(remote, confirmed = true, acknowledgedKey = null){
        if(this.stopped) return;
        if(confirmed) this.readError = null;
        // The listener and the transaction can deliver the same revision in
        // either order. Never deduplicate against an unverified local cache.
        if(confirmed && this.verifiedRevision != null && remote._rev === this.verifiedRevision
            && remote._writerVersion === WRITER_VERSION){
            if(acknowledgedKey){
                this.removeAcknowledged(acknowledgedKey);
                this.rebase();
            } else this.status();
            return;
        }
        if(this.remote && (remote._rev || 0) < (this.remote._rev || 0)){
            // The acknowledgement can arrive after a newer live snapshot. The
            // queue may have shrunk meanwhile; remove its optimistic overlay.
            if(acknowledgedKey) this.removeAcknowledged(acknowledgedKey);
            this.rebase();
            return;
        }
        const incoming = this.normalize(remote);
        if(remote._writerVersion === WRITER_VERSION) incoming._writerVersion = WRITER_VERSION;
        // A pre-upgrade writer can still reach a project until its rules have
        // been published. Keep the last confirmed state for explicit recovery.
        const downgraded = this.remote?._writerVersion === WRITER_VERSION && !remote._writerVersion;
        if(downgraded && !confirmed){ this.rebase(); return; }
        if(downgraded && incoming._rev > this.remote._rev){
            const saved = this.savedConflicts();
            if(!saved.some(entry => entry.writerRevision === this.remote._rev)){
                const conflicts = [{reason:'writer-downgrade',before:this.remote}];
                this.write('conflicts',[...saved,{writerRevision:this.remote._rev,conflicts}].slice(-20));
                this.onConflict(conflicts);
            }
        }
        // Deleting the last note leaves an explicit {} or []. Preserve a
        // recovery copy if a full-document writer drops either field instead.
        if(!downgraded && confirmed && this.remote && incoming._rev > this.remote._rev){
            const conflicts = [];
            for(const field of ['monthlyNotes','permanentNotes','temporaryNotes']){
                if(incoming[field] === undefined && this.remote[field] && Object.keys(this.remote[field]).length){
                    conflicts.push({table:'notes',reason:'notes-omitted',field,before:this.remote[field]});
                }
            }
            if(conflicts.length){
                const saved = this.savedConflicts();
                const revision = this.remote._rev;
                if(!saved.some(entry=>entry.notesRevision === revision)){
                    this.write('conflicts', [...saved, { notesRevision:revision, conflicts }].slice(-20));
                    this.onConflict(conflicts);
                }
            }
        }
        this.remote = incoming;
        this.verifiedRevision = null;
        this.serverConfirmed ||= confirmed;
        if(confirmed){
            // Cache is disposable; failure to cache must not lose a pending operation.
            try {
                if((this.read('cache-v4')?._rev || 0) <= (this.remote._rev || 0)) {
                    // The wire format, without the defaults every reader restores.
                    this.cacheSize = new TextEncoder().encode(this.write('cache-v4',encodeDocument(this.remote))).length;
                    this.storage.removeItem(this.prefix+'cache');
                }
                if(remote._writerVersion === WRITER_VERSION) this.verifiedRevision = remote._rev;
            } catch { this.onStatus('error', 'Le stockage local est plein. Exporte une sauvegarde.'); }
        }
        // Publish the confirmed state before dropping the shared optimistic
        // edit. Other tabs can observe either storage event independently.
        if(acknowledgedKey) this.removeAcknowledged(acknowledgedKey);
        this.rebase();
    }
    rebase(){
        if(!this.remote || this.stopped) return;
        let view = this.remote;
        let checks=[];
        const replay=()=>{
            if(!checks.length) return;
            view=applyChanges(view,checks,{optimistic:true}).data;
            checks=[];
        };
        for(const batch of this.batches()){
            if(batch.changes.length===1 && isCheck(batch.changes[0])) checks.push(batch.changes[0]);
            else {
                replay();
                view=applyChanges(view,batch.changes,{optimistic:true}).data;
            }
        }
        replay();
        const changed = !this.view || (!equal({...this.view,_rev:view._rev,_writerVersion:view._writerVersion},
            {...view,_writerVersion:view._writerVersion}) && changesBetween(this.view,view).length>0);
        this.view = view;
        if(changed) this.onView(clone(view));
        this.status();
    }
    // Called only by the two single-checkbox handlers. Keep the durable change
    // identical to changesBetween without normalizing unrelated years of data.
    singleCheck(after,hint){
        if(hint.task){
            const index=this.view.tasks.findIndex(t=>t.id===hint.task);
            const old=this.view.tasks[index], task=after.tasks[index];
            if(!old || !task || !equal({...old,status:task.status},task) ||
                !['pending','done','skipped'].includes(task.status)) return;
            const tasks=this.view.tasks.slice();
            tasks[index]={...old,status:task.status};
            return {normalized:{...this.view,tasks},change:{kind:'field',table:'tasks',id:old.id,
                field:'status',before:old.status,after:task.status}};
        }
        const {name,date}=hint;
        const habit=this.view.habits.find(h=>h.name===name);
        if(!habit || !date) return;
        const previous=this.view.completions[date] || {};
        const current=after.completions[date] || {};
        const before=Object.hasOwn(previous,name)?previous[name]:null;
        const value=Object.hasOwn(current,name)?current[name]:null;
        if(value!==null && value!=='done') return;
        const day={...previous};
        if(value===null) delete day[name];
        else Object.defineProperty(day,name,{value,enumerable:true,configurable:true,writable:true});
        if(!equal(day,current)) return;
        const completions={...this.view.completions};
        if(Object.keys(day).length) completions[date]=day;
        else delete completions[date];
        return {normalized:{...this.view,completions},change:{kind:'value',table:'completions',
            id:JSON.stringify([date,habitId(habit)]),before,after:value}};
    }
    record(after, { undoable = true, restoring = false, check, normalized:ready = false } = {}){
        if(!this.view || this.stopped) throw new Error('sync-not-ready');
        const quick=check && this.singleCheck(after,check);
        const normalized = quick?.normalized ?? (ready ? after : this.normalize(after));
        const changes = quick ? (quick.change.before===quick.change.after ? [] : [quick.change]) : changesBetween(this.view, normalized);
        if(!changes.length) return false;
        // Measuring every year costs more than the check itself: only near the limit.
        if(!quick || !(this.cacheSize < 800000)) checkStorage(this.view,normalized);
        if(restoring) changes.forEach(change => { if(change.kind === 'add') change.restore = true; });
        const batch = { id:this.id(), stream:this.stream, sequence:++this.sequence, createdAt:Date.now(), changes };
        // Synchronous durability BEFORE advancing the baseline or starting network I/O.
        const key=this.prefix+'op4:'+batch.id;
        const serialized=JSON.stringify(batch);
        this.storage.setItem(key,serialized);
        const immutable=JSON.parse(serialized);
        Object.defineProperty(immutable,'storageKey',{value:key});
        this.journal.set(key,immutable);
        if(undoable){
            try {
                this.storage.removeItem(this.prefix+'redo');
                this.storeHistory([...this.history(),{id:batch.id,changes:inverseChanges(changes)}]);
            }
            catch { /* Undo storage is optional; the durable pending write is not. */ }
        }
        this.view = normalized;
        this.lastChanges = changes;
        this.status();
        return true;
    }
    undo(){ return this.restoreHistory('undo','redo'); }
    redo(){ return this.restoreHistory('redo','undo'); }
    restoreHistory(from,to){
        const history = this.history(from), last = history.at(-1);
        if(!last || !this.view || this.stopped) return false;
        const before = this.view;
        const result = applyChanges(before,last.changes);
        if(result.conflicts.length){
            this.write('conflicts',[...this.savedConflicts(),{[from]:last,conflicts:result.conflicts}].slice(-20));
        }
        // Only replay the changes we actually reversed, never a full snapshot.
        const applied = this.record(result.data,{undoable:false,restoring:true,normalized:true});
        this.storeHistory(history.slice(0,-1),from);
        if(applied){
            const changes = inverseChanges(this.lastChanges);
            try { this.storeHistory([...this.history(to),{id:last.id,changes}],to); }
            catch { /* The edit is durable even if there is no space for more history. */ }
            this.onView(clone(this.view));
        }
        if(result.conflicts.length) this.onConflict(result.conflicts);
        this.status();
        return applied;
    }
    flush(){
        if(this.stopped) return Promise.resolve(false);
        if(this.inFlight) return this.inFlight;
        clearTimeout(this.retryTimer);
        // Without a sender the session is still being confirmed: the journal waits.
        if(!this.online() || !this.send){ this.status(); return Promise.resolve(false); }
        this.inFlight = this.drain().finally(() => { this.inFlight = null; this.status(); });
        return this.inFlight;
    }
    async drain(){
        try {
            while(!this.stopped){
                const pending=this.batches();
                if(!pending.length) break;
                const batch=pending[0];
                this.status();
                const watchdog = setTimeout(() => {
                    if(!this.stopped) this.onStatus(this.online() ? 'error' : 'offline', 'Le serveur tarde à répondre. Les changements restent enregistrés sur cet appareil.');
                }, 15000);
                let result;
                try { result = await this.send(batch,pending.slice(1,20)); }
                finally { clearTimeout(watchdog); }
                if(this.stopped) return false;
                this.writeError = null;
                // Capture competing edits before rebasing the optimistic UI.
                if(result.conflicts.length){
                    const saved = this.savedConflicts();
                    if(!saved.some(entry => entry.batch?.id === batch.id)){
                        this.write('conflicts', [...saved, { batch, conflicts:result.conflicts }].slice(-20));
                        this.onConflict(result.conflicts);
                    }
                }
                const acknowledged=pending.slice(0,result.accepted || 1).map(item=>item.storageKey);
                this.receive(result.data,true,acknowledged);
            }
            this.retryAttempt = 0;
            this.status();
            return true;
        } catch(error){
            if(this.stopped) return false;
            this.writeError = error;
            this.status();
            this.retryTimer = setTimeout(() => this.flush(), retryDelay(error,this.retryAttempt++));
            return false;
        }
    }
    stop(){ this.stopped = true; clearTimeout(this.retryTimer); }
}
