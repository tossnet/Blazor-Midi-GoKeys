const moveKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown'];
const gridKeys = [...moveKeys, 'Delete', 'Backspace'];
export function initGrid(grid, helper) {
    grid.addEventListener('keydown', event => {
        if (gridKeys.includes(event.key))
            event.preventDefault();
    });
    const onDocumentKeyDown = (event) => {
        if (!grid.isConnected) {
            document.removeEventListener('keydown', onDocumentKeyDown);
            return;
        }
        const target = event.target;
        if (!moveKeys.includes(event.key) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey
            || grid.contains(target) || target.closest('input, select, textarea'))
            return;
        event.preventDefault();
        grid.focus({ preventScroll: true });
        grid.dispatchEvent(new KeyboardEvent('keydown', { key: event.key, bubbles: true, cancelable: true }));
    };
    document.addEventListener('keydown', onDocumentKeyDown);
    let distance = 0;
    const move = (pixels) => {
        const rowHeight = grid.querySelector('.current').offsetHeight;
        distance += pixels;
        const rows = Math.trunc(distance / rowHeight);
        if (rows !== 0) {
            distance -= rows * rowHeight;
            helper.invokeMethod('MoveRows', rows);
        }
    };
    grid.addEventListener('wheel', event => {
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
    new ResizeObserver(() => centerCurrentRow(grid)).observe(grid);
}
export function centerCurrentRow(grid) {
    const row = grid.querySelector('.current');
    const bar = grid.parentElement?.querySelector('.current-bar');
    if (row && bar)
        grid.scrollTop += row.getBoundingClientRect().top - bar.getBoundingClientRect().top;
}
const METER_FALL_MS = 1000;
export function hitMeters(grid, velocities) {
    const meters = grid.querySelectorAll('.track-meter');
    velocities.forEach((velocity, column) => {
        if (velocity === 0)
            return;
        const level = velocity / 127;
        meters[column]?.animate({ clipPath: [`inset(${(1 - level) * 100}% 0 0 0)`, 'inset(100% 0 0 0)'] }, { duration: level * METER_FALL_MS, pseudoElement: '::before' });
    });
}
