import { downloadBlob } from './SettingsPanel.razor.js';

export { openFilePicker } from './SettingsPanel.razor.js';

const moveKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown'];
const gridKeys = [...moveKeys, 'Delete', 'Backspace'];

export function initGrid(grid: HTMLElement, helper: any) {
    // The keys handled by TrackerPanel.razor.cs must not also scroll the grid. Tab still leaves it
    grid.addEventListener('keydown', event => {
        if (gridKeys.includes(event.key))
            event.preventDefault();
    });

    // The keys that move the cursor work without clicking the grid first, except in the fields, which use them
    const onDocumentKeyDown = (event: KeyboardEvent) => {
        if (!grid.isConnected) {
            document.removeEventListener('keydown', onDocumentKeyDown);
            return;
        }

        const target = event.target as HTMLElement;
        if (!moveKeys.includes(event.key) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey
            || grid.contains(target) || target.closest('input, select, textarea'))
            return;

        event.preventDefault();
        grid.focus({ preventScroll: true });
        grid.dispatchEvent(new KeyboardEvent('keydown', { key: event.key, bubbles: true, cancelable: true }));
    };
    document.addEventListener('keydown', onDocumentKeyDown);

    // The wheel and the finger move the pattern by whole rows, so that there is always one on the bar
    let distance = 0;
    const move = (pixels: number) => {
        const rowHeight = grid.querySelector<HTMLElement>('.current')!.offsetHeight;
        distance += pixels;
        const rows = Math.trunc(distance / rowHeight);
        if (rows !== 0) {
            distance -= rows * rowHeight;
            helper.invokeMethod('MoveRows', rows);
        }
    };

    grid.addEventListener('wheel', event => {
        // Zoom, or horizontal scroll
        if (event.ctrlKey || event.shiftKey || event.deltaY === 0)
            return;

        event.preventDefault();
        move(event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * 22);
    }, { passive: false });

    let touchY = 0;
    grid.addEventListener('pointerdown', event => {
        touchY = event.clientY;
        distance = 0;
    });
    grid.addEventListener('pointermove', event => {
        if (event.pointerType !== 'touch' || !event.isPrimary)
            return;

        move(touchY - event.clientY);
        touchY = event.clientY;
    });

    // Also called when the observation starts
    new ResizeObserver(() => centerCurrentRow(grid)).observe(grid);
}

// The pattern moves, not the bar, as in ProTracker.
// Not scrollIntoView: it would also center the grid in the page, on small screens
export function centerCurrentRow(grid: HTMLElement) {
    const row = grid.querySelector('.current');
    const bar = grid.parentElement?.querySelector('.current-bar');
    if (row && bar)
        grid.scrollTop += row.getBoundingClientRect().top - bar.getBoundingClientRect().top;
}

const METER_FALL_MS = 1000; // From the highest level

// VU meters, as in ProTracker: a note raises the meter of its track to its volume, then it falls at a constant speed.
// One velocity per track, 0 when it has no note on the row: its meter keeps falling
export function hitMeters(grid: HTMLElement, velocities: number[]) {
    const meters = grid.querySelectorAll('.track-meter');
    velocities.forEach((velocity, column) => {
        if (velocity === 0)
            return;

        const level = velocity / 127;
        // The last animation started replaces the previous one
        meters[column]?.animate(
            { clipPath: [`inset(${(1 - level) * 100}% 0 0 0)`, 'inset(100% 0 0 0)'] },
            { duration: level * METER_FALL_MS, pseudoElement: '::before' });
    });
}

export function downloadMidi(fileName: string, file: Uint8Array<ArrayBuffer>) {
    downloadBlob(fileName, new Blob([file], { type: 'audio/midi' }));
}
