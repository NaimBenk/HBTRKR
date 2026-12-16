import test from 'node:test';
import assert from 'node:assert/strict';
import { createLandscapeToggle } from '../src/orientation.mjs';

function fixture(){
    const log = [];
    const page = new EventTarget();
    page.documentElement = {
        async requestFullscreen(){
            log.push('fullscreen');
            page.fullscreenElement = this;
            page.dispatchEvent(new Event('fullscreenchange'));
        }
    };
    page.exitFullscreen = async () => {
        log.push('exit');
        page.fullscreenElement = null;
        page.dispatchEvent(new Event('fullscreenchange'));
    };
    const orientation = {
        async lock(mode){
            log.push(mode);
            if(!page.fullscreenElement) throw new DOMException('Fullscreen required', 'SecurityError');
        },
        unlock(){ log.push('unlock'); }
    };
    const control = createLandscapeToggle({
        page, orientation, onChange:()=>log.push('change'), onUnavailable:()=>log.push('unavailable')
    });
    return { page, orientation, control, log };
}

test('rapid taps start only one rotation and release does not force portrait', async () => {
    const { control, log, orientation } = fixture();
    orientation.lock = async mode => log.push(mode);
    await Promise.all([control.toggle(), control.toggle()]);
    assert.equal(control.locked, true);
    await control.toggle();
    assert.equal(control.locked, false);
    assert.deepEqual(log, ['landscape', 'change', 'unlock', 'change']);
});

test('only exit fullscreen if the landscape toggle requested it', async () => {
    const { control, log, page } = fixture();
    await control.toggle();
    assert.equal(control.locked, true);
    await control.toggle();
    assert.deepEqual(log, ['landscape', 'fullscreen', 'landscape', 'change', 'unlock', 'exit', 'change']);
    page.fullscreenElement = page.documentElement;
    await control.toggle();
    await control.toggle();
    assert.equal(page.fullscreenElement, page.documentElement);
});

test('system exit during or after a rotation restores the title button', async () => {
    for(const during of [false, true]){
        const { control, log, page, orientation } = fixture();
        if(during){
            const lock = orientation.lock;
            orientation.lock = async mode => { await lock(mode); await page.exitFullscreen(); };
        }
        await control.toggle();
        if(!during) await page.exitFullscreen();
        assert.equal(control.locked, false);
        assert.equal(control.pending, false);
        assert.deepEqual(log.slice(-3), ['exit', 'unlock', 'change']);
    }
});

test('unavailable lock never flashes fullscreen and failed retry releases it', async () => {
    const { control, log, page, orientation } = fixture();
    orientation.lock = undefined;
    await control.toggle();
    orientation.lock = async () => { throw new DOMException('Unsupported', 'NotSupportedError'); };
    await control.toggle();
    assert.deepEqual(log, ['unavailable', 'unavailable', 'change']);
    orientation.lock = async () => { throw new DOMException('Denied', 'SecurityError'); };
    await control.toggle();
    assert.equal(control.locked, false);
    assert.equal(page.fullscreenElement, null);
    assert.deepEqual(log.slice(-4), ['fullscreen', 'exit', 'unavailable', 'change']);
});
